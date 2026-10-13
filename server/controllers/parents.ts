import { Response } from 'express';
import { db } from '../db.js';
import { sqliteDb, DEMO_USER_IDS } from '../database.js';
import { AuthRequest } from '../middleware/auth.js';

export const getChildren = async (req: AuthRequest, res: Response) => {
    const parent = req.user!;

    if (DEMO_USER_IDS.has(parent.id)) {
        const childIds = parent.childrenIds && parent.childrenIds.length > 0
            ? parent.childrenIds
            : ['student_1'];

        const children = childIds
            .map((childId) => db.users.find((user) => user.id === childId))
            .filter(Boolean)
            .map((child) => {
                const childClasses = db.classes
                    .filter((classroom) => classroom.studentIds.includes(child!.id))
                    .map((classroom) => ({
                        id: classroom.id,
                        name: classroom.name,
                        subject: classroom.subject,
                    }));

                return {
                    id: child!.id,
                    name: child!.name,
                    grade: (child as any).level ?? null,
                    classes: childClasses,
                };
            });

        res.json(children);
        return;
    }

    // Real path
    const childrenRows = await sqliteDb.prepare(`
        SELECT u.id, u.name, u.email
        FROM parent_children pc
        JOIN users u ON u.id = pc.child_id
        WHERE pc.parent_id = ?
    `).all(parent.id) as Array<{ id: string; name: string; email: string }>;

    const response = await Promise.all(childrenRows.map(async (child) => {
            const classes = await sqliteDb.prepare(`
            SELECT c.id, c.name, c.subject
            FROM enrollments e
            JOIN classes c ON c.id = e.class_id
            WHERE e.student_id = ? AND e.status = 'active'
        `).all(child.id) as Array<{ id: string; name: string; subject: string }>;

            return {
                id: child.id,
                name: child.name,
                email: child.email,
                classes,
            };
        }));

    res.json(response);
};

export const getChildSummary = async (req: AuthRequest, res: Response) => {
  const parent = req.user!;
  const childId = req.params.id;

  // Demo path: existing logic unchanged
  if (DEMO_USER_IDS.has(parent.id)) {
    if (!parent.childrenIds || !parent.childrenIds.includes(childId)) {
        res.status(403).json({ error: 'Not authorized to view this child' });
        return;
    }

    const child = db.users.find(u => u.id === childId);
    if (!child) {
        res.status(404).json({ error: 'Child not found' });
        return;
    }

    const attempts = db.assignmentAttempts.filter(a => a.studentId === childId);

    // 1. Upcoming assignments
    const upcoming = attempts
        .filter(a => a.status !== 'submitted')
        .map(atm => {
            const assignment = db.assignments.find(a => a.id === atm.assignmentId);
            const classroom = db.classes.find(c => c.id === assignment?.classroomId);

            let displayStatus = 'On track';
            if (atm.status === 'in_progress') displayStatus = 'In Progress';
            if (atm.status === 'overdue') displayStatus = 'Overdue';

            return {
                id: atm.id,
                title: assignment?.title || 'Unknown Assignment',
                subject: classroom?.name || 'Unknown Subject',
                dueDate: assignment?.dueDate ? `Due ${assignment.dueDate}` : 'No Date',
                status: displayStatus,
                missionType: assignment?.missionType,
                difficulty: assignment?.difficulty,
                rewardXp: assignment?.reward?.xp,
                rewardBadge: assignment?.reward?.badge,
                rewardLabel: assignment?.reward?.label,
            };
        });

    // 2. Recent activities (submitted attempts)
    const recentActivity = attempts
        .filter(a => a.status === 'submitted')
        .map(atm => {
            const assignment = db.assignments.find(a => a.id === atm.assignmentId);
            const classroom = db.classes.find(c => c.id === assignment?.classroomId);

            let scoreStr = undefined;
            let playDate = new Date(atm.updatedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

            if (atm.bestAttemptId) {
                const gs = db.gameSessions.find(g => g.id === atm.bestAttemptId);
                if (gs) {
                    scoreStr = Math.round(gs.accuracy * 100) + '%';
                    playDate = new Date(gs.playedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
                }
            }

            return {
                id: atm.id,
                title: assignment?.title || 'Unknown Assignment',
                subject: classroom?.name || 'Unknown Class',
                tag: 'Quiz',
                type: assignment?.gamePackId ? 'GamePack' : 'Assignment',
                score: scoreStr,
                date: playDate,
                status: 'Completed',
                missionType: assignment?.missionType,
                difficulty: assignment?.difficulty,
                rewardXp: assignment?.reward?.xp,
                rewardBadge: assignment?.reward?.badge,
                rewardLabel: assignment?.reward?.label,
            };
        });

    // 3. Weak Topics
    const childSessions = db.gameSessions.filter(gs => gs.studentId === childId);
    const weakTopicCounts: Record<string, number> = {};
    let totalQuestionsAnswered = 0;
    let correctQuestions = 0;

    childSessions.forEach(gs => {
        if (gs.results) {
            gs.results.forEach(res => {
                totalQuestionsAnswered++;
                if (res.isCorrect) {
                    correctQuestions++;
                } else if (res.topicTag) {
                    weakTopicCounts[res.topicTag] = (weakTopicCounts[res.topicTag] || 0) + 1;
                }
            });
        }
    });

    const weakTopics = Object.entries(weakTopicCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(entry => entry[0]);

    // 4. Summary stats
    const avgScore = totalQuestionsAnswered > 0
        ? Math.round((correctQuestions / totalQuestionsAnswered) * 100) + '%'
        : 'N/A';

    const stats = [
        { label: 'Assignments due soon', value: upcoming.length.toString(), iconName: 'FileText', trend: 'neutral' },
        { label: 'Recently completed', value: recentActivity.length.toString(), iconName: 'Gamepad2', trend: 'up' },
        { label: 'Average recent score', value: avgScore, iconName: 'TrendingUp', trend: 'neutral' },
    ];

    // 5. Subject scores
    const subjectAccuracyMap: Record<string, { total: number; count: number }> = {};
    attempts.forEach(atm => {
        if (!atm.bestAttemptId) return;
        const assignment = db.assignments.find(a => a.id === atm.assignmentId);
        const classroom = db.classes.find(c => c.id === assignment?.classroomId);
        if (!classroom) return;
        const gs = db.gameSessions.find(g => g.id === atm.bestAttemptId);
        if (!gs) return;

        const subjectName = classroom.name;
        if (!subjectAccuracyMap[subjectName]) {
            subjectAccuracyMap[subjectName] = { total: 0, count: 0 };
        }
        subjectAccuracyMap[subjectName].total += gs.accuracy * 100;
        subjectAccuracyMap[subjectName].count += 1;
    });

    const subjectScores = Object.entries(subjectAccuracyMap).map(([name, { total, count }]) => ({
        name,
        score: Math.round(total / count),
    }));

    return res.json({
        child: { id: child.id, name: child.name, score: (child as any).score || 0, streak: (child as any).streak || 0 },
        stats,
        upcoming,
        recentActivity,
        weakTopics,
        subjectScores,
    });
  }

  // Real path
  // Verify parent-child link
  const link = await sqliteDb.prepare(
      `SELECT 1 FROM parent_children WHERE parent_id = ? AND child_id = ?`
    ).get(parent.id, childId);

  if (!link) {
    return res.status(403).json({ error: 'Not authorized to view this child' });
  }

  const child = await sqliteDb.prepare(
      `SELECT id, name FROM users WHERE id = ?`
    ).get(childId) as any;

  if (!child) {
    return res.status(404).json({ error: 'Child not found' });
  }

  const now = new Date();

  // Upcoming: published assignments with not_started or in_progress attempt
  const upcomingRaw = await sqliteDb.prepare(`
    SELECT 
      aa.id, a.title, c.name as subject,
      a.due_date, aa.status,
      a.mission_type, a.difficulty, a.reward_xp, a.reward_badge, a.reward_label
    FROM assignment_attempts aa
    JOIN assignments a ON a.id = aa.assignment_id
    JOIN classes c ON c.id = a.class_id
    WHERE aa.student_id = ? 
      AND aa.status != 'submitted'
      AND a.status = 'published'
    ORDER BY a.due_date ASC
    LIMIT 10
  `).all(childId) as any[];

  // Recent activity: submitted attempts
  const recentActivityRaw = await sqliteDb.prepare(`
    SELECT 
      aa.id, a.title, c.name as subject,
      aa.score, aa.submitted_at, aa.status,
      a.mission_type, a.difficulty, a.reward_xp, a.reward_badge, a.reward_label
    FROM assignment_attempts aa
    JOIN assignments a ON a.id = aa.assignment_id
    JOIN classes c ON c.id = a.class_id
    WHERE aa.student_id = ? AND aa.status = 'submitted'
    ORDER BY aa.submitted_at DESC
    LIMIT 10
  `).all(childId) as any[];

  // Weak Topics
  const childSessions = await sqliteDb.prepare(`
      SELECT results FROM game_sessions WHERE student_id = ? AND score_verified = TRUE ORDER BY played_at DESC LIMIT 20
  `).all(childId) as any[];

  const topicStats: Record<string, { correct: number, total: number }> = {};
  childSessions.forEach(gs => {
      try {
          const results = JSON.parse(gs.results || '[]');
          results.forEach((r: any) => {
              if (r.topicTag) {
                  if (!topicStats[r.topicTag]) topicStats[r.topicTag] = { correct: 0, total: 0 };
                  topicStats[r.topicTag].total++;
                  if (r.isCorrect) topicStats[r.topicTag].correct++;
              }
          });
      } catch (e) {
          console.error('Error parsing child session results:', e);
      }
  });

  const weakTopics = Object.entries(topicStats)
      .map(([topic, stats]) => ({ topic, score: (stats.correct / stats.total) * 100 }))
      .filter(t => t.score < 70)
      .sort((a, b) => a.score - b.score)
      .slice(0, 3)
      .map(entry => entry.topic);

  // Subject Scores
  const subjectScoresRaw = await sqliteDb.prepare(`
      SELECT c.id, c.name, AVG(gs.score) as score
      FROM game_sessions gs
      JOIN classes c ON c.id = gs.class_id
      WHERE gs.student_id = ? AND gs.score_verified = TRUE
      GROUP BY c.id, c.name
  `).all(childId) as any[];

  const summaryStats = [
    { 
      label: 'Assignments due soon', 
      value: upcomingRaw.length.toString(), 
      iconName: 'FileText', 
      trend: 'neutral' 
    },
    { 
      label: 'Recently completed', 
      value: recentActivityRaw.length.toString(), 
      iconName: 'Gamepad2', 
      trend: 'up' 
    },
    { 
      label: 'Average recent score', 
      value: recentActivityRaw.length > 0
        ? Math.round(
            recentActivityRaw.reduce((s: number, r: any) => s + (r.score || 0), 0) 
            / recentActivityRaw.filter((r: any) => r.score !== null).length
          ) + '%'
        : 'N/A',
      iconName: 'TrendingUp', 
      trend: 'neutral' 
    },
  ];

  res.json({
    child: { id: child.id, name: child.name, score: 0, streak: 0 },
    stats: summaryStats,
    upcoming: upcomingRaw.map(r => ({
      id: r.id,
      title: r.title,
      subject: r.subject,
      dueDate: new Date(r.due_date) < now ? 'Overdue' : `Due ${r.due_date}`,
      status: new Date(r.due_date) < now ? 'Overdue' : 'On track',
      missionType: r.mission_type || undefined,
      difficulty: r.difficulty || undefined,
      rewardXp: r.reward_xp !== null ? r.reward_xp : undefined,
      rewardBadge: r.reward_badge || undefined,
      rewardLabel: r.reward_label || undefined,
    })),
    recentActivity: recentActivityRaw.map(r => ({
      id: r.id,
      title: r.title,
      subject: r.subject,
      tag: 'Assignment',
      type: 'Assignment',
      score: r.score !== null ? r.score + '%' : undefined,
      date: r.submitted_at 
        ? new Date(r.submitted_at).toLocaleDateString('en-GB', 
            { day: 'numeric', month: 'short', year: 'numeric' })
        : 'Unknown',
      status: 'Completed',
      missionType: r.mission_type || undefined,
      difficulty: r.difficulty || undefined,
      rewardXp: r.reward_xp !== null ? r.reward_xp : undefined,
      rewardBadge: r.reward_badge || undefined,
      rewardLabel: r.reward_label || undefined,
    })),
    weakTopics,
    subjectScores: subjectScoresRaw.map(s => ({
      name: s.name,
      score: Math.round(s.score)
    })),
  });
};


export const getChildClasses = async (req: AuthRequest, res: Response) => {
    const parent = req.user!;
    const childId = req.params.id;

    if (!parent.childrenIds || !parent.childrenIds.includes(childId)) {
        res.status(403).json({ error: 'Not authorized to view this child' });
        return;
    }

    if (DEMO_USER_IDS.has(parent.id)) {
        const myClasses = db.classes.filter(c => c.studentIds.includes(childId));
        return res.json(myClasses.map(c => {
            const teacher = db.users.find(u => u.id === c.teacherId);
            return {
                id: c.id,
                name: c.name,
                subject: (c as any).subject ?? 'General',
                teacherName: teacher?.name || 'Unknown',
                joinCode: c.joinCode,
                enrolledAt: new Date().toISOString()
            };
        }));
    }

    const rows = await sqliteDb.prepare(`
        SELECT c.*, u.name as teacher_name, e.joined_at
        FROM classes c
        JOIN enrollments e ON c.id = e.class_id
        JOIN users u ON c.teacher_id = u.id
        WHERE e.student_id = ? AND e.status = 'active'
    `).all(childId) as any[];

    res.json(rows.map(r => ({
        id: r.id,
        name: r.name,
        subject: r.subject,
        teacherName: r.teacher_name,
        joinCode: r.join_code,
        enrolledAt: r.joined_at
    })));
};

export const sendNudge = (req: AuthRequest, res: Response): any => {
    const parent = req.user!;
    const { studentId, message } = req.body;

    if (!studentId || !message || typeof message !== 'string') {
        return res.status(400).json({ error: 'Missing studentId or message' });
    }

    if (!parent.childrenIds?.includes(studentId)) {
        return res.status(403).json({ error: 'Not authorized for this student' });
    }

    const newNudge = {
        id: `nudge_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
        parentId: parent.id,
        studentId,
        message,
        read: false,
        createdAt: new Date().toISOString()
    };

    db.parentNudges.push(newNudge);
    res.json(newNudge);
};

type ParentConversationRow = {
    id: string;
    parent_id: string;
    child_id: string | null;
    title: string | null;
    created_at: string;
    updated_at: string;
    last_message_at: string | null;
};

type ParentConversationMessageRow = {
    id: string;
    conversation_id: string;
    role: 'user' | 'assistant' | 'system';
    content: string;
    intent: string | null;
    source: string | null;
    metadata_json: string | null;
    created_at: string;
};

const createId = (prefix: string) => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

const getOwnedParentConversation = async (parentId: string, conversationId: string): Promise<ParentConversationRow | undefined> => {
    const rawId = String(conversationId ?? '').trim();
    const cleanId = rawId.replace(/^(copilot|tcv|scv|pcv)_/i, '');
    const candidates = [
        rawId,
        cleanId,
        `tcv_${cleanId}`,
        `copilot_${cleanId}`,
        `scv_${cleanId}`,
        `pcv_${cleanId}`
    ];
    return await sqliteDb.prepare(
        `SELECT * FROM parent_conversations WHERE id IN (?, ?, ?, ?, ?, ?) AND parent_id = ?`
    ).get(...candidates, parentId) as ParentConversationRow | undefined;
};

export const listParentCopilotConversations = async (req: AuthRequest, res: Response) => {
    const parentId = req.user!.id;
    try {
        const rows = await sqliteDb.prepare(
            `SELECT * FROM parent_conversations WHERE parent_id = ? ORDER BY updated_at DESC`
        ).all(parentId) as ParentConversationRow[];
        res.json(rows.map(r => ({
            id: r.id,
            parentId: r.parent_id,
            childId: r.child_id,
            title: r.title,
            createdAt: r.created_at,
            updatedAt: r.updated_at,
            lastMessageAt: r.last_message_at,
        })));
    } catch (error) {
        console.error('Error listing parent copilot conversations:', error);
        res.status(500).json({ error: 'Failed to list parent conversations' });
    }
};

export const createParentCopilotConversation = async (req: AuthRequest, res: Response) => {
    const parentId = req.user!.id;
    const { childId, title } = req.body ?? {};
    try {
        const now = new Date().toISOString();
        const id = createId('pcv');
        const userCustomTitle = title && typeof title === 'string' && title.trim() && title.trim() !== 'New Chat' ? title.trim() : null;
        const finalTitle = userCustomTitle || 'Parent Copilot Chat';

        await sqliteDb.prepare(
            `INSERT INTO parent_conversations (id, parent_id, child_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`
        ).run(id, parentId, childId ?? null, finalTitle, now, now);

        res.status(201).json({
            id,
            parentId,
            childId: childId ?? null,
            title: finalTitle,
            createdAt: now,
            updatedAt: now,
            lastMessageAt: null,
        });
    } catch (error) {
        console.error('Error creating parent copilot conversation:', error);
        res.status(201).json({
            id: 'temp-' + Date.now(),
            title: 'New Conversation',
            messages: []
        });
    }
};

export const listParentCopilotMessages = async (req: AuthRequest, res: Response) => {
    const parentId = req.user!.id;
    const rawId = req.params.id || (req.params as any).threadId || '';
    const cleanId = rawId.replace(/^(copilot|tcv|scv|pcv)_/i, '');
    try {
        let conversation = await getOwnedParentConversation(parentId, rawId);
        if (!conversation) {
            return res.json([]);
        }
        const rows = await sqliteDb.prepare(
            `SELECT * FROM parent_conversation_messages WHERE conversation_id = ? ORDER BY created_at ASC`
        ).all(conversation.id) as ParentConversationMessageRow[];
        res.json(rows.map(r => ({
            id: r.id,
            conversationId: r.conversation_id,
            role: r.role,
            content: r.content,
            intent: r.intent,
            source: r.source,
            metadata: r.metadata_json ? JSON.parse(r.metadata_json) : null,
            createdAt: r.created_at,
        })));
    } catch (error) {
        console.error('Error listing parent copilot messages:', error);
        res.status(500).json({ error: 'Failed to list parent messages' });
    }
};

export const appendParentCopilotMessage = async (req: AuthRequest, res: Response) => {
    const parentId = req.user!.id;
    const rawId = req.params.id || (req.params as any).threadId || '';
    const cleanId = rawId.replace(/^(copilot|tcv|scv|pcv)_/i, '');

    const content = req.body?.content || req.body?.text || req.body?.message || req.body?.prompt || ' ';
    const rawRole = req.body?.role || 'assistant';
    const role = ['user', 'assistant', 'system'].includes(rawRole) ? rawRole : 'assistant';
    const { intent, source, metadata } = req.body ?? {};

    try {
        const now = new Date().toISOString();
        let conversation = await getOwnedParentConversation(parentId, rawId);

        let targetConvId = conversation?.id;
        if (!targetConvId) {
            targetConvId = rawId || createId('pcv');
            const reqTitle = req.body?.title || req.body?.threadContext?.label;
            const userCustomTitle = reqTitle && typeof reqTitle === 'string' && reqTitle.trim() && reqTitle.trim() !== 'New Chat' ? reqTitle.trim() : null;
            const initialTitle = userCustomTitle || 'Parent Copilot Chat';

            await sqliteDb.prepare(
                `INSERT INTO parent_conversations (id, parent_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`
            ).run(targetConvId, parentId, initialTitle, now, now);
        }

        const id = createId('pcm');
        const metadataJson = metadata ? JSON.stringify(metadata) : null;

        await sqliteDb.prepare(
            `INSERT INTO parent_conversation_messages (id, conversation_id, role, content, intent, source, metadata_json, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(id, targetConvId, role, typeof content === 'string' ? content : String(content), intent ?? null, source ?? null, metadataJson, now);

        await sqliteDb.prepare(
            `UPDATE parent_conversations SET updated_at = ?, last_message_at = ? WHERE id = ?`
        ).run(now, now, targetConvId);

        const created = await sqliteDb.prepare(`SELECT * FROM parent_conversation_messages WHERE id = ?`).get(id) as ParentConversationMessageRow;
        res.status(201).json({
            id: created.id,
            conversationId: created.conversation_id,
            role: created.role,
            content: created.content,
            intent: created.intent,
            source: created.source,
            metadata: created.metadata_json ? JSON.parse(created.metadata_json) : null,
            createdAt: created.created_at,
        });
    } catch (error) {
        console.error('Error appending parent copilot message:', error);
        res.status(500).json({ error: 'Failed to append parent conversation message' });
    }
};

// ── updateParentCopilotConversationTitle ───────────────────────────────────────
// Parent conversations are local-only by design (no server persistence for titles).
// This handler is a defensive stub so the route exists and always returns 200,
// making the endpoint forward-compatible if server-side persistence is added later.
export const updateParentCopilotConversationTitle = async (req: AuthRequest, res: Response) => {
    const { title } = req.body ?? {};

    if (!title || typeof title !== 'string' || !title.trim()) {
        return res.status(400).json({ error: 'title is required and must be a non-empty string' });
    }

    // Parent threads are local-only — always succeed without DB write
    return res.json({ success: true, localOnly: true });
};

// ── Dinner Table Briefing Generator ───────────────────────────────────────────

export const generateDinnerTableBriefing = async (req: AuthRequest, res: Response) => {
    try {
        const parentId = req.user!.id;
        const { childId } = req.body as { childId?: string };

        if (!childId || typeof childId !== 'string') {
            return res.status(400).json({ error: 'childId is required' });
        }

        const isDemo = DEMO_USER_IDS.has(parentId);

        // Gather child's recent academic context
        let childContext = '';

        if (isDemo) {
            const child = db.users.find(u => u.id === childId);
            const childName = child?.name || 'Your child';

            const childClasses = db.classes
                .filter(c => c.studentIds?.includes(childId))
                .map(c => c.name);

            const attempts = db.assignmentAttempts
                ?.filter((a: any) => a.studentId === childId && a.status === 'submitted')
                ?.slice(-5) || [];

            childContext = [
                `Child: ${childName}`,
                `Classes: ${childClasses.join(', ') || 'Not enrolled in any classes'}`,
                `Recent assignment scores: ${attempts.map((a: any) => `${a.score ?? 'N/A'}%`).join(', ') || 'No recent submissions'}`,
            ].join('\n');
        } else {
            // Verify parent-child relationship
            const link = await sqliteDb.prepare(
                `SELECT 1 FROM parent_children WHERE parent_id = ? AND child_id = ?`
            ).get(parentId, childId);

            if (!link) {
                return res.status(403).json({ error: 'Not authorized to view this child' });
            }

            const child = await sqliteDb.prepare(`SELECT name FROM users WHERE id = ?`).get(childId) as { name: string } | undefined;
            const childName = child?.name || 'Your child';

            const classes = await sqliteDb.prepare(
                `SELECT c.name, c.subject FROM enrollments e JOIN classes c ON c.id = e.class_id WHERE e.student_id = ? AND e.status = 'active'`
            ).all(childId) as Array<{ name: string; subject: string }>;

            const recentScores = await sqliteDb.prepare(
                `SELECT topic, score, total_questions FROM assessment_submissions WHERE student_id = ? ORDER BY created_at DESC LIMIT 5`
            ).all(childId) as Array<{ topic: string; score: number; total_questions: number }>;

            const recentAttempts = await sqliteDb.prepare(
                `SELECT a.title, aa.score FROM assignment_attempts aa JOIN assignments a ON a.id = aa.assignment_id WHERE aa.student_id = ? AND aa.status = 'submitted' ORDER BY aa.updated_at DESC LIMIT 5`
            ).all(childId) as Array<{ title: string; score: number }>;

            childContext = [
                `Child: ${childName}`,
                `Classes: ${classes.map(c => `${c.name} (${c.subject})`).join(', ') || 'None'}`,
                `Recent quiz scores: ${recentScores.map(s => `${s.topic}: ${s.score}/${s.total_questions}`).join('; ') || 'No data'}`,
                `Recent assignment scores: ${recentAttempts.map(a => `"${a.title}": ${a.score}%`).join('; ') || 'No data'}`,
            ].join('\n');
        }

        // Call LLM to generate the briefing
        const { callModel } = await import('../llm/eloraLlmClient.js');

        const systemPrompt = [
            'You are a warm, supportive education assistant helping parents engage with their child\'s learning.',
            'Based on the academic data provided, create a "Dinner Table Briefing" — a set of natural, encouraging conversation starters',
            'that help parents talk about school in a positive, non-pressuring way.',
            '',
            'IMPORTANT: Return ONLY a valid JSON object with exactly these keys:',
            '  "briefing" (string) — a warm 2-3 sentence summary of how the child is doing, written for a parent',
            '  "highlights" (array of strings) — 2-3 positive things to celebrate or acknowledge',
            '  "conversationStarters" (array of strings) — 3-4 natural dinner-table questions the parent can ask',
            '',
            'Language must be warm, non-technical, encouraging, and never shame or pressure the child.',
            'Translate percentages and scores into plain language (e.g., "doing really well" vs "scored 85%").',
        ].join('\n');

        const userPrompt = `Child's academic data:\n${childContext}\n\nGenerate a Dinner Table Briefing now.`;

        let rawOutput: string;
        try {
            rawOutput = await callModel({
                agentName: 'teacher-intervention',
                messages: [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: userPrompt },
                ],
                temperature: 0.7,
                maxTokens: 4096,
                complexity: 'fast',
            });
        } catch (llmError) {
            console.error('[parent/dinner-briefing] LLM call failed:', llmError);
            rawOutput = JSON.stringify({
                briefing: "Your child has been working steadily this week. There are some great moments to celebrate and a few areas where a little encouragement could go a long way!",
                highlights: [
                    "They've been consistently turning in their work",
                    "Showing effort across multiple subjects",
                ],
                conversationStarters: [
                    "What was the most interesting thing you learned at school today?",
                    "Is there anything from class this week that surprised you?",
                    "What's something you feel proud of from this week?",
                    "Is there anything you'd like help with before next week?",
                ],
            });
        }

        // Parse response
        let parsed: any;
        try {
            const cleaned = rawOutput.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
            parsed = JSON.parse(cleaned);
        } catch {
            parsed = {
                briefing: rawOutput,
                highlights: ['Consistent effort this week'],
                conversationStarters: ['What did you learn at school today?'],
            };
        }

        res.json({
            briefing: parsed.briefing || rawOutput,
            highlights: Array.isArray(parsed.highlights) ? parsed.highlights : ['Consistent effort this week'],
            conversationStarters: Array.isArray(parsed.conversationStarters) ? parsed.conversationStarters : ['What did you learn at school today?'],
        });
    } catch (error: any) {
        console.error('[parent/dinner-briefing] Unexpected error:', error);
        res.status(500).json({ error: error.message || 'Failed to generate dinner table briefing' });
    }
};


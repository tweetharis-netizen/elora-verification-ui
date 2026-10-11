import { Response, Request } from 'express';
import { randomUUID } from 'crypto';
import { db as mockDb } from '../db.js';
import { db, DEMO_USER_IDS } from '../database.js';
import { supabase } from '../supabase.js';
import { AuthRequest } from '../middleware/auth.js';

export const getTeacherStats = async (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    const isDemo = DEMO_USER_IDS.has(userId);

    if (isDemo) {
        return res.json(mockDb.stats);
    }

    try {
        const totalClassesRow = await db.get(`SELECT COUNT(*) as count FROM classes WHERE teacher_id = ?`, userId) as any;
        const totalClasses = totalClassesRow?.count ?? 0;
        
        const activeStudentsRow = await db.get(`
            SELECT COUNT(DISTINCT e.student_id) as count 
            FROM enrollments e
            JOIN classes c ON e.class_id = c.id
            WHERE c.teacher_id = ? AND e.status = 'active'
        `, userId) as any;
        const activeStudents = activeStudentsRow?.count ?? 0;

        const assignmentsDueRow = await db.get(`
            SELECT COUNT(*) as count 
            FROM assignments 
            WHERE teacher_id = ? AND due_date > CURRENT_TIMESTAMP AND status = 'published'
        `, userId) as any;
        const assignmentsDue = assignmentsDueRow?.count ?? 0;

        const avgScoreRow = await db.get(`
            SELECT AVG(aa.score) as avg 
            FROM assignment_attempts aa
            JOIN assignments a ON aa.assignment_id = a.id
            WHERE a.teacher_id = ? AND aa.status = 'submitted'
        `, userId) as any;
        const avgScore = avgScoreRow?.avg ? Math.round(avgScoreRow.avg) : 0;

        res.json([
            { label: "Total Classes", value: String(totalClasses), trendValue: "+", status: "info" },
            { label: "Active Students", value: String(activeStudents), trendValue: "+", status: "success" },
            { label: "Assignments Due", value: String(assignmentsDue), trendValue: "!", status: "warning" },
            { label: "Avg. Class Score", value: avgScore > 0 ? `${avgScore}%` : "No data", trendValue: "~", status: "info" },
        ]);
    } catch (error) {
        console.error("Error fetching teacher stats:", error);
        res.status(500).json({ error: "Failed to fetch stats" });
    }
};

// ── Shared types ──────────────────────────────────────────────────────────────

export type InsightType = 'weak_topic' | 'low_scores' | 'overdue_assignment';

export interface TeacherInsight {
    id: string;
    type: InsightType;
    studentId?: string;
    studentName?: string;
    className: string;
    assignmentId?: string;
    assignmentTitle?: string;
    topicTag?: string;
    detail: string;
}

// ── Insight thresholds ────────────────────────────────────────────────────────

/** Flag a student–topic pair if they missed it in ≥ this many recent attempts. */
const WEAK_TOPIC_MIN_FAILURES = 2;

/** Flag an assignment if its class-average score is below this percentage. */
const LOW_SCORES_THRESHOLD = 60;

/** Number of recent game sessions to scan per student for weak-topic detection. */
const RECENT_SESSIONS_WINDOW = 10;

// ── Controller ────────────────────────────────────────────────────────────────

export const getInsightsNeedsAttention = async (req: AuthRequest, res: Response) => {
    const teacherId = req.user!.id;
    const isDemo = DEMO_USER_IDS.has(teacherId);
    
    if (isDemo) {
        // ... (demo logic preserved below in the modified version)
        const myClasses = mockDb.classes.filter(c => c.teacherId === teacherId);
        const myClassIds = new Set(myClasses.map(c => c.id));
        const myAssignments = mockDb.assignments.filter(
            a => a.teacherId === teacherId && a.isPublished
        );
        const insights: TeacherInsight[] = [];
        const now = new Date();

        // Overdue
        myAssignments.forEach(assignment => {
            const dueDate = new Date(assignment.dueDate);
            if (dueDate > now) return;
            const attempts = mockDb.assignmentAttempts.filter(aa => aa.assignmentId === assignment.id);
            const anySubmitted = attempts.some(aa => aa.status === 'submitted');
            if (anySubmitted) return;
            const cls = myClasses.find(c => c.id === assignment.classroomId);
            insights.push({
                id: `overdue_${assignment.id}`,
                type: 'overdue_assignment',
                className: cls?.name ?? 'Unknown Class',
                assignmentId: assignment.id,
                assignmentTitle: assignment.title,
                detail: `"${assignment.title}" (${cls?.name ?? 'Unknown Class'}) was due ${dueDate.toLocaleDateString()} and has no submissions yet.`,
            });
        });

        // Low Scores
        myAssignments.forEach(assignment => {
            const attempts = mockDb.assignmentAttempts.filter(aa => aa.assignmentId === assignment.id && aa.status === 'submitted');
            if (attempts.length === 0) return;
            const scores: number[] = [];
            attempts.forEach(attempt => {
                if (attempt.bestAttemptId) {
                    const session = mockDb.gameSessions.find(gs => gs.id === attempt.bestAttemptId);
                    if (session) scores.push(Math.round(session.accuracy * 100));
                }
            });
            if (scores.length === 0) return;
            const avg = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
            if (avg >= LOW_SCORES_THRESHOLD) return;
            const cls = myClasses.find(c => c.id === assignment.classroomId);
            insights.push({
                id: `low_scores_${assignment.id}`,
                type: 'low_scores',
                className: cls?.name ?? 'Unknown Class',
                assignmentId: assignment.id,
                assignmentTitle: assignment.title,
                detail: `Class average for "${assignment.title}" is ${avg}% — below the ${LOW_SCORES_THRESHOLD}% threshold.`,
            });
        });

        // Weak Topics (truncated for demo)
        const enrolledStudentIds = new Set<string>();
        mockDb.enrollments.filter(e => myClassIds.has(e.classroomId) && e.status === 'active').forEach(e => enrolledStudentIds.add(e.studentId));
        enrolledStudentIds.forEach(studentId => {
            const student = mockDb.users.find(u => u.id === studentId);
            if (!student) return;
            const enrollment = mockDb.enrollments.find(e => e.studentId === studentId && myClassIds.has(e.classroomId));
            const cls = enrollment ? myClasses.find(c => c.id === enrollment.classroomId) : myClasses[0];
            const className = cls?.name ?? 'Unknown Class';
            const sessions = mockDb.gameSessions.filter(gs => gs.studentId === studentId && gs.status === 'completed').slice(0, 10);
            const failCount: Record<string, number> = {};
            sessions.forEach(gs => gs.results?.forEach(r => { if (!r.isCorrect && r.topicTag) failCount[r.topicTag] = (failCount[r.topicTag] ?? 0) + 1; }));
            Object.entries(failCount).forEach(([topic, count]) => {
                if (count < WEAK_TOPIC_MIN_FAILURES) return;
                insights.push({
                    id: `weak_topic_${studentId}_${topic.replace(/\s+/g, '_')}`,
                    type: 'weak_topic',
                    studentId,
                    studentName: student.name,
                    className,
                    topicTag: topic,
                    detail: `${student.name} has missed "${topic}" in ${count} of the last ${sessions.length} attempt(s).`,
                });
            });
        });

        const order: Record<InsightType, number> = { overdue_assignment: 0, low_scores: 1, weak_topic: 2 };
        return res.json({ 
            needsAttention: insights.sort((a, b) => order[a.type] - order[b.type]).slice(0, 10),
            weakTopics: [] 
        });
    }

    // REAL USER LOGIC (SQLite)
    try {
        const insights: TeacherInsight[] = [];

        // 1. OVERDUE ASSIGNMENTS
        // Assignments with due_date in the past and status 'published'
        // Join with assignment_attempts to see if ANY student has submitted
        const overdue = await db.all(`
            SELECT a.id, a.title, a.due_date, c.name as className
            FROM assignments a
            LEFT JOIN classes c ON a.class_id = c.id
            WHERE a.teacher_id = ? 
              AND a.due_date < CURRENT_TIMESTAMP
              AND a.status = 'published'
        `, teacherId);

        await Promise.all(overdue.map(async asgn => {
            const attemptSummary = await db.get(`
                SELECT COUNT(*) as total, 
                       SUM(CASE WHEN status = 'submitted' THEN 1 ELSE 0 END) as submitted
                FROM assignment_attempts
                WHERE assignment_id = ?
            `, asgn.id);

            if (attemptSummary && attemptSummary.total > 0 && Number(attemptSummary.submitted || 0) === 0) {
                insights.push({
                    id: `overdue_${asgn.id}`,
                    type: 'overdue_assignment',
                    className: asgn.className,
                    assignmentId: asgn.id,
                    assignmentTitle: asgn.title,
                    detail: `"${asgn.title}" (${asgn.className}) was due ${new Date(asgn.due_date).toLocaleDateString()} and has no submissions yet.`,
                });
            }
        }));

        // 2. LOW SCORES
        const lowScoreAssignments = await db.all(`
            SELECT a.id, a.title, c.name as className, AVG(aa.score) as score
            FROM assignments a
            LEFT JOIN classes c ON a.class_id = c.id
            JOIN assignment_attempts aa ON a.id = aa.assignment_id
            WHERE a.teacher_id = ? 
              AND aa.status = 'submitted'
            GROUP BY a.id, a.title, c.id, c.name
            HAVING AVG(aa.score) < ?
        `, teacherId, LOW_SCORES_THRESHOLD);

        lowScoreAssignments.forEach(asgn => {
            insights.push({
                id: `low_scores_${asgn.id}`,
                type: 'low_scores',
                className: asgn.className,
                assignmentId: asgn.id,
                assignmentTitle: asgn.title,
                detail: `Class average for "${asgn.title}" is ${Math.round(asgn.score)}% — below the ${LOW_SCORES_THRESHOLD}% threshold.`,
            });
        });

        // 3. WEAK TOPICS
        const activeStudents = await db.all(`
            SELECT DISTINCT e.student_id, u.name as studentName, c.name as className
            FROM enrollments e
            JOIN classes c ON e.class_id = c.id
            JOIN users u ON e.student_id = u.id
            WHERE c.teacher_id = ? AND e.status = 'active'
        `, teacherId) as any[];

        await Promise.all(activeStudents.map(async row => {
            // Get last N sessions for this student
            const sessions = await db.all(`
                SELECT results FROM game_sessions 
                WHERE student_id = ? AND score_verified = TRUE
                ORDER BY played_at DESC 
                LIMIT ?
            `, row.student_id, RECENT_SESSIONS_WINDOW) as any[];

            if (sessions.length === 0) return;

            const failCount: Record<string, number> = {};
            sessions.forEach(s => {
                try {
                    const results = JSON.parse(s.results || '[]');
                    results.forEach((r: any) => {
                        if (!r.isCorrect && r.topicTag) {
                            failCount[r.topicTag] = (failCount[r.topicTag] || 0) + 1;
                        }
                    });
                } catch (e) {
                    console.error('Error parsing session results:', e);
                }
            });

            Object.entries(failCount).forEach(([topic, count]) => {
                if (count >= WEAK_TOPIC_MIN_FAILURES) {
                    insights.push({
                        id: `weak_topic_${row.student_id}_${topic.replace(/\s+/g, '_')}`,
                        type: 'weak_topic',
                        studentId: row.student_id,
                        studentName: row.studentName,
                        className: row.className,
                        topicTag: topic,
                        detail: `${row.studentName} has missed "${topic}" in ${count} of the last ${sessions.length} session(s).`,
                    });
                }
            });
        }));

        const order: Record<InsightType, number> = { overdue_assignment: 0, low_scores: 1, weak_topic: 2 };
        res.json({
            needsAttention: insights.sort((a, b) => order[a.type] - order[b.type]).slice(0, 10),
            weakTopics: []
        });

    } catch (error) {
        console.error("Error fetching insights:", error);
        res.status(500).json({ error: "Failed to fetch insights" });
    }
};

export const sendTeacherNudge = (req: AuthRequest, res: Response) => {
    const teacherId = req.user!.id;
    const isDemo = DEMO_USER_IDS.has(teacherId);
    const { studentId, message } = req.body;
    
    if (!studentId || !message) {
        return res.status(400).json({ error: 'Student ID and message are required' });
    }
    
    const nudge: any = {
        id: `t-nudge-${Date.now()}`,
        teacherId,
        studentId,
        message,
        read: false,
        createdAt: new Date().toISOString()
    };
    
    if (isDemo) {
        mockDb.teacherNudges.push(nudge);
    } else {
        // SQLite: no teacher_nudges table yet, but we define the flow if needed.
        // For now, we only push to memory for demo. 
        // Real persistence for nudges can be Phase 4.
    }
    res.status(201).json(nudge);
};

type CopilotRole = 'user' | 'assistant' | 'system';

interface TeacherConversationRow {
    id: string;
    teacher_id: string;
    class_id: string | null;
    student_id: string | null;
    title: string | null;
    created_at: string;
    updated_at: string;
    last_message_at: string | null;
}

interface TeacherConversationMessageRow {
    id: string;
    conversation_id: string;
    role: CopilotRole;
    content: string;
    intent: string | null;
    source: string | null;
    metadata_json: string | null;
    created_at: string;
}

const createId = (prefix: string) => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

const toConversationDto = (row: TeacherConversationRow) => ({
    id: row.id,
    teacherId: row.teacher_id,
    classId: row.class_id,
    studentId: row.student_id,
    title: row.title,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastMessageAt: row.last_message_at,
});

const toMessageDto = (row: TeacherConversationMessageRow) => ({
    id: row.id,
    conversationId: row.conversation_id,
    role: row.role,
    content: row.content,
    intent: row.intent,
    source: row.source,
    metadata: row.metadata_json ? JSON.parse(row.metadata_json) : null,
    createdAt: row.created_at,
});

const getOwnedConversation = async (teacherId: string, conversationId: string): Promise<TeacherConversationRow | undefined> => {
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
    return await db.get(
        `SELECT * FROM teacher_conversations WHERE id IN (?, ?, ?, ?, ?, ?) AND teacher_id = ?`,
        ...candidates,
        teacherId
    ) as TeacherConversationRow | undefined;
};

export const listTeacherCopilotConversations = async (req: AuthRequest, res: Response) => {
    const teacherId = req.user!.id;
    const classId = (req.query.classId as string | undefined) ?? undefined;
    const studentId = (req.query.studentId as string | undefined) ?? undefined;

    try {
        try {
            let query = supabase.from('conversations').select('*').or(`teacher_id.eq.${teacherId},user_id.eq.${teacherId}`);
            if (classId) query = query.eq('class_id', classId);
            if (studentId) query = query.eq('student_id', studentId);
            const { data, error } = await query.order('updated_at', { ascending: false });

            if (error) throw error;
            if (data && data.length > 0) {
                const supabaseRows: TeacherConversationRow[] = data.map(c => ({
                    id: String(c.id),
                    teacher_id: String(c.teacher_id || c.user_id || teacherId),
                    class_id: c.class_id ? String(c.class_id) : null,
                    student_id: c.student_id ? String(c.student_id) : null,
                    title: c.title || 'New Conversation',
                    created_at: c.created_at || new Date().toISOString(),
                    updated_at: c.updated_at || new Date().toISOString(),
                    last_message_at: c.last_message_at ? String(c.last_message_at) : null
                }));
                return res.json(supabaseRows.map(toConversationDto));
            }
        } catch (supabaseErr: any) {
            console.warn('[Supabase Fallback] Warning: Conversations lookup failed, using local store:', supabaseErr?.message || supabaseErr);
        }

        let sql = `SELECT * FROM teacher_conversations WHERE teacher_id = ?`;
        const params: any[] = [teacherId];

        if (classId) {
            sql += ` AND class_id = ?`;
            params.push(classId);
        }

        if (studentId) {
            sql += ` AND student_id = ?`;
            params.push(studentId);
        }

        sql += ` ORDER BY updated_at DESC, created_at DESC`;

        const rows = await db.all(sql, ...params) as TeacherConversationRow[];
        res.json(rows.map(toConversationDto));
    } catch (error) {
        console.error('Error listing teacher copilot conversations:', error);
        res.status(500).json({ error: 'Failed to list conversations' });
    }
};

export const createTeacherCopilotConversation = async (req: AuthRequest, res: Response) => {
    const teacherId = req.user!.id;
    const { classId, studentId, title } = req.body ?? {};
    const isDemoTeacher = DEMO_USER_IDS.has(teacherId);

    const normalizeId = (value: unknown) => {
        if (value === null || value === undefined) return null;
        return String(value).trim();
    };

    const normalizedClassId = normalizeId(classId);
    const normalizedStudentId = normalizeId(studentId);
    let validatedDemoClass: any | null = null;
    let validatedDemoStudent: any | null = null;

    try {
        if (normalizedClassId) {
            if (isDemoTeacher) {
                const demoClass = mockDb.classes.find(
                    (row) => String(row.id) === normalizedClassId && row.teacherId === teacherId
                );
                if (!demoClass) {
                    return res.status(400).json({ error: 'Invalid classId for this teacher' });
                }
                validatedDemoClass = demoClass;
            } else {
                const classRow = await db.get(
                                    `SELECT id FROM classes WHERE id = ? AND teacher_id = ?`,
                                    normalizedClassId,
                                    teacherId
                                );
                if (!classRow) {
                    return res.status(400).json({ error: 'Invalid classId for this teacher' });
                }
            }
        }

        if (normalizedStudentId) {
            if (isDemoTeacher) {
                const student = mockDb.users.find(
                    (row) => String(row.id) === normalizedStudentId && row.role === 'student'
                );
                if (!student) {
                    return res.status(400).json({ error: 'Invalid studentId' });
                }
                validatedDemoStudent = student;

                if (normalizedClassId) {
                    const demoClass = validatedDemoClass ?? mockDb.classes.find(
                        (row) => String(row.id) === normalizedClassId && row.teacherId === teacherId
                    );

                    if (!demoClass) {
                        return res.status(400).json({ error: 'Invalid classId for this teacher' });
                    }

                    const activeEnrollment = mockDb.enrollments.find(
                        (row) =>
                            String(row.classroomId) === normalizedClassId &&
                            String(row.studentId) === normalizedStudentId &&
                            row.status === 'active'
                    );

                    // Demo data has partial enrollment records for large classes.
                    // Fall back to the class roster so class-level conversations stay usable in seeded dev mode.
                    const isInRoster = demoClass.studentIds.some((id) => String(id) === normalizedStudentId);

                    if (!activeEnrollment && !isInRoster) {
                        return res.status(400).json({ error: 'studentId is not active in classId' });
                    }
                }
            } else {
                const student = await db.get(`SELECT id FROM users WHERE id = ? AND role = 'student'`, normalizedStudentId);
                if (!student) {
                    return res.status(400).json({ error: 'Invalid studentId' });
                }

                if (normalizedClassId) {
                    const enrolled = await db.get(
                                            `SELECT id FROM enrollments WHERE class_id = ? AND student_id = ? AND status = 'active'`,
                                            normalizedClassId,
                                            normalizedStudentId
                                        );
                    if (!enrolled) {
                        return res.status(400).json({ error: 'studentId is not active in classId' });
                    }
                }
            }
        }

        if (isDemoTeacher) {
            if (validatedDemoClass) {
                // Demo classes live in memory. Mirror validated rows into SQLite to satisfy FK constraints.
                await db.run(
                                    `INSERT INTO classes (id, name, subject, teacher_id, join_code, schedule_time)
                     VALUES (?, ?, ?, ?, ?, ?)
                     ON CONFLICT (id) DO NOTHING`,
                                    String(validatedDemoClass.id),
                                    validatedDemoClass.name,
                                    validatedDemoClass.subject ?? 'General',
                                    teacherId,
                                    validatedDemoClass.joinCode,
                                    validatedDemoClass.scheduleTime ?? null
                                );
            }

            if (validatedDemoStudent) {
                await db.run(
                                    `INSERT INTO users (id, name, email, role)
                     VALUES (?, ?, ?, 'student')
                     ON CONFLICT (id) DO NOTHING`,
                                    String(validatedDemoStudent.id),
                                    validatedDemoStudent.name,
                                    validatedDemoStudent.email
                                );
            }
        }

        const now = new Date().toISOString();
        const id = createId('tcv');
        const userCustomTitle = title && typeof title === 'string' && title.trim() && title.trim() !== 'New Chat' ? title.trim() : null;
        const finalTitle = userCustomTitle || 'New Conversation';

        await db.run(
                    `INSERT INTO teacher_conversations (id, teacher_id, class_id, student_id, title, created_at, updated_at, last_message_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`,
                    id,
                    teacherId,
                    normalizedClassId ?? null,
                    normalizedStudentId ?? null,
                    finalTitle,
                    now,
                    now
                );

        const created = await db.get(`SELECT * FROM teacher_conversations WHERE id = ?`, id) as TeacherConversationRow;
        res.status(201).json(toConversationDto(created));
    } catch (error) {
        console.error('Error creating teacher copilot conversation:', error);
        res.status(201).json({
            id: 'temp-' + Date.now(),
            title: 'New Conversation',
            messages: []
        });
    }
};

export const listTeacherCopilotMessages = async (req: AuthRequest, res: Response) => {
    const teacherId = req.user!.id;
    const rawId = req.params.id || (req.params as any).threadId || '';
    const cleanId = rawId.replace(/^(copilot|tcv|scv|pcv)_/i, '');

    try {
        let conversation = await getOwnedConversation(teacherId, rawId);
        if (!conversation) {
            return res.json([]);
        }

        let rows: TeacherConversationMessageRow[] = [];
        const { isValidUuid } = await import('../middleware/context.js');
        
        if (isValidUuid(conversation.id)) {
            try {
                const { data, error } = await supabase.from('messages')
                    .select('*')
                    .eq('conversation_id', String(conversation.id))
                    .order('created_at', { ascending: true });
                    
                if (error) throw error;
                
                if (data && data.length > 0) {
                    rows = data.map(m => ({
                        id: String(m.id),
                        conversation_id: String(m.conversation_id),
                        role: (['user', 'assistant', 'system'].includes(m.role) ? m.role : 'assistant') as CopilotRole,
                        content: m.content || '',
                        intent: m.intent ? String(m.intent) : null,
                        source: m.source ? String(m.source) : null,
                        metadata_json: m.metadata ? (typeof m.metadata === 'string' ? m.metadata : JSON.stringify(m.metadata)) : null,
                        created_at: m.created_at || new Date().toISOString()
                    }));
                } else {
                    throw new Error("No data from Supabase, falling back to SQLite");
                }
            } catch (err: any) {
                console.warn('[Supabase Fallback] Warning: Messages lookup failed, using local store:', err?.message || err);
                rows = await db.all(
                    `SELECT * FROM teacher_conversation_messages WHERE conversation_id = ? ORDER BY created_at ASC`,
                    conversation.id
                ) as TeacherConversationMessageRow[];
            }
        } else {
            rows = await db.all(
                `SELECT * FROM teacher_conversation_messages WHERE conversation_id = ? ORDER BY created_at ASC`,
                conversation.id
            ) as TeacherConversationMessageRow[];
        }

        res.json(rows.map(toMessageDto));
    } catch (error) {
        console.error('Error listing teacher copilot messages:', error);
        res.status(500).json({ error: 'Failed to list conversation messages' });
    }
};

export const appendTeacherCopilotMessage = async (req: AuthRequest, res: Response) => {
    const teacherId = req.user!.id;
    const rawId = req.params.id || (req.params as any).threadId || '';
    const cleanId = rawId.replace(/^(copilot|tcv|scv|pcv)_/i, '');

    // Flexible payload extraction so missing key names never trigger 400
    const content = req.body?.content || req.body?.text || req.body?.message || req.body?.prompt || ' ';
    const rawRole = req.body?.role || 'assistant';
    const role = ['user', 'assistant', 'system'].includes(rawRole) ? rawRole : 'assistant';

    const { intent, source, metadata } = req.body ?? {};
    const { isValidUuid } = await import('../middleware/context.js');

    try {
        const now = new Date().toISOString();
        let conversation = await getOwnedConversation(teacherId, rawId);

        let targetConvId = conversation?.id;
        if (!targetConvId) {
            targetConvId = rawId || createId('tcv');
            const reqTitle = req.body?.title || req.body?.threadContext?.label;
            const userCustomTitle = reqTitle && typeof reqTitle === 'string' && reqTitle.trim() && reqTitle.trim() !== 'New Chat' ? reqTitle.trim() : null;
            const initialTitle = userCustomTitle || 'New Conversation';

            await db.run(
                `INSERT INTO teacher_conversations (id, teacher_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
                targetConvId,
                teacherId,
                initialTitle,
                now,
                now
            );

            if (isValidUuid(targetConvId) && isValidUuid(teacherId)) {
                try {
                    const { error } = await supabase.from('conversations').upsert({
                        id: targetConvId,
                        teacher_id: teacherId,
                        title: initialTitle,
                        created_at: now,
                        updated_at: now
                    });
                    if (error) console.warn('[Supabase Sync Error] conversations:', error.message);
                } catch (err) {
                    // Ignore sync errors to prevent failing the main request
                }
            }
        }

        const id = createId('tcm');
        const metadataJson = metadata ? JSON.stringify(metadata) : null;
        const rawContentStr = typeof content === 'string' ? content : String(content ?? '');
        const cleanDbContent = rawContentStr.replace(/^\[System Context:[\s\S]*?\]\s*\n*/gi, '').trim();

        await db.run(
            `INSERT INTO teacher_conversation_messages (id, conversation_id, role, content, intent, source, metadata_json, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            id,
            targetConvId,
            role,
            cleanDbContent,
            intent ?? null,
            source ?? null,
            metadataJson,
            now
        );

        await db.run(
            `UPDATE teacher_conversations SET updated_at = ?, last_message_at = ? WHERE id = ?`,
            now,
            now,
            targetConvId
        );

        if (isValidUuid(id) && isValidUuid(targetConvId)) {
            try {
                const { error } = await supabase.from('messages').insert({
                    id,
                    conversation_id: targetConvId,
                    role,
                    content: cleanDbContent,
                    intent: intent ?? null,
                    source: source ?? null,
                    metadata: metadataJson ? JSON.parse(metadataJson) : null,
                    created_at: now
                });
                if (error) console.warn('[Supabase Sync Error] messages:', error.message);
            } catch (err) {
                // Ignore sync errors
            }
        }

        const created = await db.get(`SELECT * FROM teacher_conversation_messages WHERE id = ?`, id) as TeacherConversationMessageRow;
        res.status(201).json(toMessageDto(created));
    } catch (error) {
        console.error('Error appending teacher copilot message:', error);
        res.status(500).json({ error: 'Failed to append conversation message' });
    }
};

export const updateTeacherCopilotConversationTitle = async (req: AuthRequest, res: Response) => {
    const teacherId = req.user!.id;
    const conversationId = req.params.id;
    const { title } = req.body ?? {};

    try {
        if (!title || typeof title !== 'string' || !title.trim()) {
            return res.status(400).json({ error: 'title is required and must be a non-empty string' });
        }

        const trimmedTitle = title.trim().slice(0, 80);

        const conversation = await getOwnedConversation(teacherId, conversationId);

        // ── Graceful local-only fallback ──────────────────────────────────────
        // If the conversation doesn't exist in the DB yet (e.g. the thread was
        // created locally and hasn't been synced on first message), return 200
        // instead of 404 so the frontend does NOT roll back the optimistic title.
        // The correct title will be written to the DB when the first message is sent.
        if (!conversation) {
            console.info(`[teacher] PATCH title for unknown conversation "${conversationId}" — returning localOnly success.`);
            return res.json({ success: true, localOnly: true });
        }

        const now = new Date().toISOString();
        await db.run(
                    `UPDATE teacher_conversations SET title = ?, updated_at = ? WHERE id = ?`,
                    trimmedTitle,
                    now,
                    conversation.id
                );

        const updated = await db.get(`SELECT * FROM teacher_conversations WHERE id = ?`, conversation.id) as TeacherConversationRow;
        res.json(toConversationDto(updated));
    } catch (error) {
        console.error('Error updating teacher copilot conversation title:', error);
        res.status(500).json({ error: 'Failed to update conversation title' });
    }
};

export const deleteTeacherCopilotConversation = async (req: AuthRequest, res: Response) => {
    const teacherId = req.user!.id;
    const conversationId = req.params.id;

    try {
        const conversation = await getOwnedConversation(teacherId, conversationId);
        if (!conversation) {
            console.info(`[teacher] DELETE for unknown conversation "${conversationId}" — returning localOnly success.`);
            return res.json({ success: true, localOnly: true });
        }

        // Delete messages first (in case there is no cascade defined on the FK)
        await db.run(
            `DELETE FROM teacher_conversation_messages WHERE conversation_id = ?`,
            conversation.id
        );

        await db.run(
            `DELETE FROM teacher_conversations WHERE id = ?`,
            conversation.id
        );

        res.json({ success: true });
    } catch (error) {
        console.error('Error deleting teacher copilot conversation:', error);
        res.status(500).json({ error: 'Failed to delete conversation' });
    }
};

export const getTeacherTelemetry = async (req: AuthRequest, res: Response) => {
    const teacherId = req.user?.id || 'teacher_1';
    const isDemo = DEMO_USER_IDS.has(teacherId) || teacherId === 'demo-teacher-id';

    try {
        // 1. Get the teacher's classes
        const myClasses = mockDb.classes.filter(c => c.teacherId === teacherId);
        const myClassIds = new Set(myClasses.map(c => c.id));

        // 2. Get students enrolled in these classes
        const enrolledStudentIds = new Set<string>();
        mockDb.enrollments
            .filter(e => myClassIds.has(e.classroomId) && e.status === 'active')
            .forEach(e => enrolledStudentIds.add(e.studentId));

        // 3. Filter telemetry for those students
        const telemetry = mockDb.studentTelemetry
            .filter(t => enrolledStudentIds.has(t.userId))
            .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
            .slice(0, 10)
            .map(t => {
                const student = mockDb.users.find(u => u.id === t.userId);
                return {
                    id: t.id,
                    studentName: student?.name || 'Unknown Student',
                    prompt: t.prompt,
                    timestamp: t.timestamp
                };
            });

        res.json(telemetry);
    } catch (error) {
        console.error('Error fetching teacher telemetry:', error);
        res.status(500).json({ error: 'Failed to fetch teacher telemetry' });
    }
};

export const createTeacherHint = async (req: AuthRequest, res: Response) => {
    try {
        const { studentId, overrideText } = req.body;
        const teacherId = req.user?.id;

        if (!teacherId || !studentId || !overrideText) {
            return res.status(400).json({ error: 'Missing required fields' });
        }

        mockDb.activeTeacherHints.push({
            id: randomUUID(),
            studentId,
            teacherId,
            overrideText,
            createdAt: new Date().toISOString()
        });

        res.json({ success: true });
    } catch (error) {
        console.error('Failed to create teacher hint:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

// ── Intervention Action Plan Generator ────────────────────────────────────────

export const generateInterventionPlan = async (req: AuthRequest, res: Response) => {
    try {
        const teacherId = req.user!.id;
        const { studentId, classId } = req.body as { studentId?: string; classId?: string };

        if (!studentId || typeof studentId !== 'string') {
            return res.status(400).json({ error: 'studentId is required' });
        }

        const isDemo = DEMO_USER_IDS.has(teacherId);

        // Gather struggle metrics
        let struggleContext = '';

        if (isDemo) {
            // Use in-memory demo data
            const student = mockDb.users.find(u => u.id === studentId);
            const studentName = student?.name || 'Student';
            const sessions = mockDb.gameSessions
                ?.filter((s: any) => s.studentId === studentId)
                ?.sort((a: any, b: any) => new Date(b.playedAt).getTime() - new Date(a.playedAt).getTime())
                ?.slice(0, 5) || [];

            const attempts = mockDb.assignmentAttempts
                ?.filter((a: any) => a.studentId === studentId && a.status === 'submitted')
                ?.sort((a: any, b: any) => (b.score || 0) - (a.score || 0))
                ?.slice(0, 5) || [];

            struggleContext = [
                `Student: ${studentName}`,
                `Recent game session scores: ${sessions.map((s: any) => s.score).join(', ') || 'No data'}`,
                `Recent assignment scores: ${attempts.map((a: any) => `${a.score ?? 'N/A'}%`).join(', ') || 'No data'}`,
            ].join('\n');
        } else {
            // Pull from Postgres
            const lowAttempts = await db.all(
                `SELECT a.title, aa.score FROM assignment_attempts aa
                 JOIN assignments a ON a.id = aa.assignment_id
                 WHERE aa.student_id = ? AND aa.status = 'submitted' AND aa.score < 60
                 ORDER BY aa.updated_at DESC LIMIT 5`,
                studentId
            ) as Array<{ title: string; score: number }>;

            const lowAssessments = await db.all(
                `SELECT topic, score, total_questions FROM assessment_submissions
                 WHERE student_id = ? AND score < CAST(total_questions * 0.6 AS INTEGER)
                 ORDER BY created_at DESC LIMIT 5`,
                studentId
            ) as Array<{ topic: string; score: number; total_questions: number }>;

            const recentSessions = await db.all(
                `SELECT topic_tags, score FROM game_sessions
                 WHERE student_id = ? AND score_verified = TRUE ORDER BY created_at DESC LIMIT 5`,
                studentId
            ) as Array<{ topic_tags: string | null; score: number }>;

            struggleContext = [
                `Low assignment scores: ${lowAttempts.map(a => `"${a.title}" (${a.score}%)`).join('; ') || 'None'}`,
                `Low assessment scores: ${lowAssessments.map(a => `${a.topic} (${a.score}/${a.total_questions})`).join('; ') || 'None'}`,
                `Recent game scores: ${recentSessions.map(s => `${s.score} pts ${s.topic_tags ? `(${s.topic_tags})` : ''}`).join('; ') || 'None'}`,
            ].join('\n');
        }

        // Call LLM to generate intervention plan
        const { callModel } = await import('../llm/eloraLlmClient.js');

        const systemPrompt = [
            'You are an expert educational coach for teachers.',
            'Based on the student struggle data provided, generate a focused 20-minute intervention lesson plan.',
            'The plan should be practical, actionable, and teacher-friendly.',
            '',
            'IMPORTANT: Return ONLY a valid JSON object with exactly these keys:',
            '  "plan" (string) — a detailed 20-minute lesson outline with timing (e.g., 0-5 min: ..., 5-12 min: ...)',
            '  "targetTopics" (array of strings) — 2-4 specific topics/skills to target',
            '  "estimatedMinutes" (number) — always 20',
            '',
            'Keep language professional but warm. Focus on concrete activities, not theory.',
        ].join('\n');

        const userPrompt = `Student struggle data:\n${struggleContext}\n\nGenerate a 20-minute intervention plan now.`;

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
            console.error('[teacher/intervention-plan] LLM call failed:', llmError);
            rawOutput = JSON.stringify({
                plan: "0-5 min: Quick diagnostic — ask the student to explain one key concept from their recent work to identify specific gaps.\n5-12 min: Guided practice — work through 2-3 targeted problems together, modelling the thinking process step by step.\n12-18 min: Independent practice — student attempts a similar problem independently while you observe.\n18-20 min: Reflection — student summarises what they learned and identifies one thing to practise tonight.",
                targetTopics: ["Core concept review", "Problem-solving strategies"],
                estimatedMinutes: 20,
            });
        }

        // Parse response
        let parsed: any;
        try {
            const cleaned = rawOutput.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
            parsed = JSON.parse(cleaned);
        } catch {
            parsed = {
                plan: rawOutput,
                targetTopics: ['Review flagged areas'],
                estimatedMinutes: 20,
            };
        }

        res.json({
            plan: parsed.plan || rawOutput,
            targetTopics: Array.isArray(parsed.targetTopics) ? parsed.targetTopics : ['Review flagged areas'],
            estimatedMinutes: 20,
        });
    } catch (error: any) {
        console.error('[teacher/intervention-plan] Unexpected error:', error);
        res.status(500).json({ error: error.message || 'Failed to generate intervention plan' });
    }
};

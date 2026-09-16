import { Router } from 'express';
import { randomUUID } from 'crypto';
import { db, withTransaction } from '../database.js';
import { db as memoryDb } from '../db.js';
import { isValidUuid } from '../middleware/context.js';
import { requireAuth, requireRole, type AuthRequest } from '../middleware/auth.js';
import { getTeacherDashboardAnalytics, submitAssignment, submitAssignmentAttempt } from '../controllers/assignments.js';
import { canTeacherManageAssignment, isTeacherInClass } from '../services/classroomAuth.js';

const router = Router();

// student submits a quiz-based assignment attempt
router.post('/attempt/:attemptId/submit', requireAuth, requireRole('student'), submitAssignmentAttempt);

// student submits an assignment
router.post('/:id/submit', requireAuth, requireRole('student'), submitAssignment);

// GET /analytics - Teacher Dashboard Analytics
router.get('/analytics', requireAuth, requireRole('teacher'), getTeacherDashboardAnalytics);

// GET / - Fetch all assignments (optionally filtered by ?classId=)
router.get('/', requireAuth, async (req: AuthRequest, res) => {
    try {
        const { classId, role, studentId, userId } = req.query as { classId?: string; role?: string; studentId?: string; userId?: string };
        const userRole = req.user?.role || role;
        const effectiveUserId = req.user?.id || userId || studentId || 'student_1';

        if (userRole === 'student') {
            let query = `
                SELECT a.*, c.name as class_name, t.name as teacher_name, 
                       s.status as student_submission_status,
                       aa.id as attempt_id,
                       COALESCE(aa.status, s.status, 'not_started') as attempt_status,
                       COALESCE(aa.score, s.score) as score
                FROM assignments a
                JOIN enrollments e ON a.class_id = e.class_id AND e.student_id = ? AND e.status = 'active'
                LEFT JOIN classes c ON a.class_id = c.id
                LEFT JOIN users t ON a.teacher_id = t.id
                LEFT JOIN submissions s ON a.id = s.assignment_id AND s.student_id = ?
                LEFT JOIN assignment_attempts aa ON a.id = aa.assignment_id AND aa.student_id = ?
                WHERE a.status = 'published'
            `;
            const dbParams: any[] = [effectiveUserId, effectiveUserId, effectiveUserId];

            if (classId) {
                query += ` AND a.class_id = ?`;
                dbParams.push(classId);
            }

            query += ` ORDER BY a.created_at DESC`;

            const rawStream = await db.all(query, ...dbParams);
            console.log('[GET /api/assignments student]', { userRole, effectiveUserId, classId, count: (rawStream || []).length });

            const stream = (rawStream || []).map((row: any) => {
                let parsedQuestions = [];
                try {
                    if (row.questions) {
                        parsedQuestions = typeof row.questions === 'string' ? JSON.parse(row.questions) : (row.questions || []);
                    }
                } catch (e) {
                    console.error('Failed to parse questions for assignment', row.id, e);
                }

                let parsedRubric = row.rubric;
                try {
                    if (row.rubric && typeof row.rubric === 'string' && (row.rubric.startsWith('{') || row.rubric.startsWith('['))) {
                        parsedRubric = JSON.parse(row.rubric);
                    }
                } catch (e) {
                    // preserve string
                }

                return {
                    ...row,
                    questions: parsedQuestions,
                    rubric: parsedRubric,
                    revision: Number(row.revision ?? 1),
                    updatedAt: row.updated_at || row.created_at || new Date().toISOString()
                };
            });

            return res.status(200).json({ success: true, data: stream });
        }

        const effectiveTeacherId = (req as any).user?.id || (req.headers['x-user-id'] as string) || userId;
        let rows;
        if (classId) {
            // When filtering by classId, all teachers in that class can see all assignments in the class
            rows = await db.all(`SELECT * FROM assignments WHERE (class_id = ? OR class_id IS NULL) ORDER BY created_at DESC`, classId);
        } else {
            rows = (userRole === 'teacher' && effectiveTeacherId)
                ? await db.all(`
                    SELECT * FROM assignments 
                    WHERE (teacher_id = ? OR teacher_id IS NULL)
                       OR class_id IN (
                           SELECT id FROM classes WHERE teacher_id = ?
                           UNION
                           SELECT e.class_id FROM enrollments e JOIN users u ON e.student_id = u.id WHERE u.role = 'teacher' AND e.student_id = ? AND e.status = 'active'
                       )
                    ORDER BY created_at DESC
                `, effectiveTeacherId, effectiveTeacherId, effectiveTeacherId)
                : await db.all(`SELECT * FROM assignments ORDER BY created_at DESC`);
        }

        const assignments = rows.map(row => {
            let parsedQuestions = [];
            try {
                if (row.questions) {
                    parsedQuestions = typeof row.questions === 'string' ? JSON.parse(row.questions) : (row.questions || []);
                }
            } catch (e) {
                console.error('Failed to parse questions for assignment', row.id, e);
            }
            return {
                ...row,
                questions: parsedQuestions,
                revision: Number(row.revision ?? 1),
                status: (row.status === 'published' || row.status === 'draft') ? row.status : 'draft',
                updatedAt: row.updated_at || row.created_at || new Date().toISOString()
            };
        });
        res.status(200).json({ success: true, data: assignments });
    } catch (error: any) {
        console.error('[DB] Error fetching assignments:', error);
        res.status(500).json({ success: false, error: 'Internal server error fetching assignments' });
    }
});

// GET /:id/results - Fetch assignment results for teacher
router.get('/:id/results', requireAuth, async (req: AuthRequest, res) => {
    try {
        const { id } = req.params;
        const authenticatedUserId = req.user?.id;
        if (!authenticatedUserId) {
            return res.status(401).json({ success: false, error: 'Authentication required' });
        }

        let assignment: any = await db.get(`SELECT a.*, c.name as class_name FROM assignments a LEFT JOIN classes c ON a.class_id = c.id WHERE a.id = ?`, id);
        if (!assignment) {
            const memAssignment = (memoryDb as any).assignments?.find((a: any) => a.id === id);
            if (!memAssignment) {
                return res.status(404).json({ success: false, error: 'Assignment not found' });
            }
            const memClass = (memoryDb as any).classes?.find((c: any) => c.id === memAssignment.classroomId);
            assignment = {
                id: memAssignment.id,
                title: memAssignment.title,
                class_name: memClass?.name || 'Unknown Class',
                due_date: memAssignment.dueDate,
                teacher_id: memAssignment.teacherId
            };
        }

        const canManage = await canTeacherManageAssignment(authenticatedUserId, assignment);
        if (!canManage) {
            return res.status(403).json({
                success: false,
                error: 'FORBIDDEN',
                message: "Forbidden: You do not have permission to view another teacher's assignment results."
            });
        }

        let submissions: any[] = [];
        try {
            submissions = await db.all(`
                SELECT s.*, u.name as student_name 
                FROM submissions s 
                LEFT JOIN users u ON s.student_id = u.id 
                WHERE s.assignment_id = ?
            `, id);
        } catch {
            submissions = [];
        }

        const studentScores = (submissions || []).map((sub: any) => ({
            studentId: sub.student_id,
            studentName: sub.student_name || 'Student',
            status: sub.status || 'submitted',
            score: sub.score ?? null,
            updatedAt: sub.updated_at || sub.created_at || new Date().toISOString()
        }));

        res.status(200).json({
            success: true,
            assignment: {
                id: assignment.id,
                title: assignment.title,
                className: assignment.class_name || 'Class',
                dueDate: assignment.due_date || assignment.dueDate || new Date().toISOString()
            },
            studentScores,
            students: studentScores,
            weakTopics: []
        });
    } catch (error: any) {
        console.error('[DB] Error fetching assignment results:', error);
        res.status(500).json({ success: false, error: 'Internal server error fetching assignment results' });
    }
});

// GET /:id - Fetch a single assignment by ID
router.get('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const assignment = await db.get(
            `SELECT a.*, c.name as class_name 
             FROM assignments a 
             LEFT JOIN classes c ON a.class_id = c.id 
             WHERE a.id = ?`,
            id
        );
        
        if (!assignment) {
            return res.status(404).json({ success: false, error: 'Assignment not found' });
        }

        // Check ownership if user header/token is present and assignment is a draft
        const headerUserId = (req as any).user?.id || (req.headers['x-user-id'] as string | undefined);
        if (assignment.status === 'draft' && headerUserId) {
            const canManage = await canTeacherManageAssignment(headerUserId, assignment);
            if (!canManage) {
                return res.status(403).json({
                    success: false,
                    error: 'FORBIDDEN',
                    message: "Forbidden: You do not have permission to view another teacher's draft assignment."
                });
            }
        }
        
        let parsedQuestions = [];
        try {
            if (assignment.questions) {
                parsedQuestions = typeof assignment.questions === 'string' ? JSON.parse(assignment.questions) : (assignment.questions || []);
            }
        } catch (e) {
            console.error('Failed to parse questions for assignment', assignment.id, e);
        }
        
        const result = {
            ...assignment,
            className: assignment.class_name || 'General Class',
            questions: parsedQuestions,
            revision: Number(assignment.revision ?? 1),
            updatedAt: assignment.updated_at || assignment.created_at || new Date().toISOString()
        };
        
        res.status(200).json({ success: true, ...result, data: result });
    } catch (error: any) {
        console.error('[DB] Error fetching assignment by ID:', error);
        res.status(500).json({ success: false, error: 'Internal server error fetching assignment' });
    }
});

// POST / - Create a new assignment
router.post('/', requireAuth, async (req: AuthRequest, res) => {
    console.log('[Assignment Gen] 1. Request received');
    try {
        const dueDate = req.body.dueDate || req.body.due_date || null;
        const { title, description, rubric, class_id, classId, targetClassId, classroomId, questions, reward_xp, rewardXp, reward_badge, rewardBadge, reward, assignment_mode, assignmentMode, artifact_html, artifactHtml, status } = req.body;
        const id = req.body.id || randomUUID();
        // AUTHORIZATION SOURCE OF TRUTH:
        // Teacher ID is derived strictly from the authenticated server identity (req.user).
        // Any teacher_id or teacherId supplied in request body / params is ignored.
        const authenticatedUserId = req.user?.id;
        const { normalizeUserId } = await import('../middleware/context.js');
        const finalTeacherId = normalizeUserId(authenticatedUserId);
        if (!finalTeacherId || finalTeacherId === '00000000-0000-0000-0000-000000000000') {
            return res.status(401).json({ success: false, error: 'Authentication required. Invalid teacher ID.' });
        }

        const classIdToSave = class_id || classId || targetClassId || classroomId || null;
        if (!classIdToSave || typeof classIdToSave !== 'string' || classIdToSave.trim().length === 0) {
            return res.status(400).json({ success: false, error: 'class_id is required for classroom assignments.' });
        }
        const finalClassId = classIdToSave.trim();

        const { isTeacherInClass } = await import('../services/classroomAuth.js');
        const isAuthorized = await isTeacherInClass(finalTeacherId, finalClassId);
        if (!isAuthorized) {
            return res.status(403).json({ success: false, error: 'Forbidden: You are not authorized to create assignments in this class.' });
        }

        const finalTitle = title || 'Untitled Assignment';
        const finalDueDate = dueDate || new Date(Date.now() + 86400000).toISOString();
        const finalMode = assignment_mode || assignmentMode || 'standard';
        const finalArtifact = artifact_html || artifactHtml || null;
        const isExplicitPublish = req.body.publish === true || req.body.status === 'published' || status === 'published';
        const finalStatus = isExplicitPublish ? 'published' : 'draft';
        
        const finalRewardXp = reward_xp ?? rewardXp ?? (reward && typeof reward.xp === 'number' ? reward.xp : 100);
        const finalRewardBadge = reward_badge ?? rewardBadge ?? (reward && typeof reward.badge === 'string' ? reward.badge : 'Scholar');
        
        console.log('[Assignment Gen] 2. Parsing questions payload');
        let parsedQuestions = questions;
        if (typeof questions === 'string') {
            try {
                parsedQuestions = JSON.parse(questions);
            } catch (e) {
                console.error('[Assignment Gen] Questions parse warning:', e);
                parsedQuestions = [];
            }
        }
        console.log('[Assignment Gen] 3. Parsed successfully');

        // Self-healing: Ensure teacher exists for foreign key constraints
        try {
            await db.prepare(`
                INSERT INTO users (id, name, email, role) 
                VALUES (?, 'Elora Teacher', ?, 'teacher')
                ON CONFLICT (id) DO NOTHING
            `).run(finalTeacherId, `teacher_${finalTeacherId}@elora.com`);
        } catch (e) {
            console.warn('[Self-Healing DB] Warning on FK record creation:', e);
        }
        
        await db.run(
            `INSERT INTO assignments (id, teacher_id, title, description, rubric, due_date, class_id, questions, reward_xp, reward_badge, status, assignment_mode, artifact_html, revision, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
            id, finalTeacherId, finalTitle, description ?? null, rubric ?? null, finalDueDate, finalClassId, typeof parsedQuestions === 'string' ? parsedQuestions : JSON.stringify(parsedQuestions || []), finalRewardXp, finalRewardBadge, finalStatus, finalMode, finalArtifact ?? null
        );

        console.info('[Assignment Created]', {
            authenticatedTeacherId: finalTeacherId,
            validatedClassId: finalClassId,
            createdAssignmentId: id,
            title: finalTitle
        });

        console.log('[Assignment Gen] 4. DB Insert successful');
        
        const newAssignment = await db.get(`SELECT * FROM assignments WHERE id = ?`, id);
        const result = {
            ...newAssignment,
            questions: parsedQuestions,
            revision: 1,
            updatedAt: newAssignment?.updated_at || newAssignment?.created_at || new Date().toISOString()
        };
        res.status(201).json({ success: true, ...result, data: result, revision: 1 });
    } catch (error: any) {
        console.error('[Assignment Gen FATAL ERROR]:', error);
        console.error('[Assignment Generation/Insert Error]:', error);
        console.error("[DB INSERT ERROR] Failed to create assignment:", error);
        res.status(500).json({ success: false, error: "Failed to create assignment", details: error instanceof Error ? error.message : "Unknown DB Error" });
    }
});

// PUT /:id - Update an existing assignment with optimistic concurrency control
router.put('/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
        const { id } = req.params;
        const {
            title,
            description,
            rubric,
            due_date,
            dueDate,
            questions,
            artifact_html,
            artifactHtml,
            assignment_mode,
            assignmentMode,
            status,
            expectedRevision,
            expected_revision,
            class_id,
            classId,
            targetClassId,
            classroomId,
            reward_xp,
            rewardXp,
            reward_badge,
            rewardBadge,
            reward,
        } = req.body;

        // AUTHORIZATION SOURCE OF TRUTH:
        // Teacher ID is derived strictly from the authenticated server identity (req.user).
        // Any teacher_id or teacherId supplied in request body / params is ignored.
        const authenticatedUserId = req.user?.id;
        if (!authenticatedUserId) {
            return res.status(401).json({ success: false, error: 'Authentication required. Missing teacher ID.' });
        }
        const finalTeacherId = authenticatedUserId;

        const effectiveDueDate = due_date || dueDate;
        const effectiveArtifactHtml = artifact_html ?? artifactHtml;
        const effectiveAssignmentMode = assignment_mode || assignmentMode;
        const effectiveStatus = (status === 'draft' || status === 'published') ? status : null;
        const reqRevision = expectedRevision !== undefined ? expectedRevision : expected_revision;

        const classIdToSave = class_id || classId || targetClassId || classroomId;
        const effectiveClassId = (classIdToSave !== undefined && classIdToSave !== null && typeof classIdToSave === 'string' && classIdToSave.trim().length > 0)
            ? classIdToSave.trim()
            : null;

        const finalRewardXp = reward_xp ?? rewardXp ?? (reward && typeof reward.xp === 'number' ? reward.xp : null);
        const finalRewardBadge = reward_badge ?? rewardBadge ?? (reward && typeof reward.badge === 'string' ? reward.badge : null);

        // 1. Pre-check assignment existence & teacher authorization
        const existing = await db.get(`SELECT id, revision, updated_at, created_at, teacher_id, class_id, title FROM assignments WHERE id = ?`, id);
        if (!existing) {
            return res.status(404).json({ success: false, error: 'Assignment not found' });
        }

        const canManage = await canTeacherManageAssignment(finalTeacherId, existing);
        if (!canManage) {
            return res.status(403).json({
                success: false,
                error: 'FORBIDDEN',
                message: 'Forbidden: You do not have permission to modify another teacher\'s assignment.'
            });
        }

        // 2. Enforce expectedRevision requirement (No public force bypass allowed)
        if (
            reqRevision === undefined ||
            reqRevision === null ||
            typeof Number(reqRevision) !== 'number' ||
            isNaN(Number(reqRevision)) ||
            Number(reqRevision) < 1
        ) {
            return res.status(400).json({
                success: false,
                error: 'BAD_REQUEST',
                message: 'expectedRevision is required for optimistic concurrency control.'
            });
        }
        const clientRevision = Number(reqRevision);

        const currentServerRevision = Number(existing.revision ?? 1);

        // Pre-check revision conflict (early rejection optimization before DB lock)
        if (clientRevision !== currentServerRevision) {
            return res.status(409).json({
                success: false,
                error: 'CONFLICT',
                code: 'VERSION_CONFLICT',
                message: `Assignment update conflict: client expected revision ${clientRevision}, but current server revision is ${currentServerRevision}.`,
                conflict: {
                    id,
                    clientRevision,
                    currentServerRevision,
                    currentServerUpdatedAt: existing.updated_at || existing.created_at || new Date().toISOString()
                }
            });
        }

        // Self-healing: Ensure teacher and class exist for foreign key constraints
        try {
            await db.prepare(`
                INSERT INTO users (id, name, email, role) 
                VALUES (?, 'Elora Teacher', ?, 'teacher')
                ON CONFLICT (id) DO NOTHING
            `).run(finalTeacherId, `teacher_${finalTeacherId}@elora.com`);

            if (effectiveClassId) {
                await db.prepare(`
                    INSERT INTO classes (id, teacher_id, name, join_code) 
                    VALUES (?, ?, 'Target Class', ?)
                    ON CONFLICT (id) DO NOTHING
                `).run(effectiveClassId, finalTeacherId, `JC_${effectiveClassId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || 'CLASS'}`);
            }
        } catch (e) {
            console.warn('[Self-Healing DB] Warning on FK record creation:', e);
        }

        // 3. Format questions & rubric JSON
        let formattedQuestions: string | null = null;
        if (questions !== undefined) {
            formattedQuestions = typeof questions === 'string' ? questions : JSON.stringify(questions);
        }

        let formattedRubric: string | null = null;
        if (rubric !== undefined) {
            formattedRubric = typeof rubric === 'object' ? JSON.stringify(rubric) : rubric;
        }

        // 4. Atomic conditional update at query level:
        // Database update itself is the sole concurrency authority.
        const updateResult = await db.run(`
            UPDATE assignments
            SET title = COALESCE(?, title),
                description = COALESCE(?, description),
                status = COALESCE(?, status),
                rubric = COALESCE(?, rubric),
                due_date = COALESCE(?, due_date),
                questions = COALESCE(?, questions),
                artifact_html = COALESCE(?, artifact_html),
                assignment_mode = COALESCE(?, assignment_mode),
                class_id = COALESCE(?, class_id),
                reward_xp = COALESCE(?, reward_xp),
                reward_badge = COALESCE(?, reward_badge),
                teacher_id = COALESCE(teacher_id, ?),
                revision = COALESCE(revision, 1) + 1,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND (revision = ? OR (revision IS NULL AND ? = 1))
        `,
            title !== undefined ? title : null,
            description !== undefined ? description : null,
            effectiveStatus,
            formattedRubric,
            effectiveDueDate || null,
            formattedQuestions,
            effectiveArtifactHtml !== undefined ? effectiveArtifactHtml : null,
            effectiveAssignmentMode || null,
            effectiveClassId,
            finalRewardXp,
            finalRewardBadge,
            finalTeacherId,
            id,
            clientRevision,
            clientRevision
        );

        // 5. Verify affected-row semantics: If changes === 0, race condition or auth error occurred
        if (!updateResult || (typeof updateResult.changes === 'number' && updateResult.changes === 0)) {
            const refreshed = await db.get(`SELECT id, teacher_id, class_id, revision, updated_at, created_at FROM assignments WHERE id = ?`, id);
            if (!refreshed) {
                return res.status(404).json({ success: false, error: 'Assignment not found' });
            }
            const canManageRefreshed = await canTeacherManageAssignment(finalTeacherId, refreshed);
            if (!canManageRefreshed) {
                return res.status(403).json({
                    success: false,
                    error: 'FORBIDDEN',
                    message: 'Forbidden: You do not have permission to modify another teacher\'s assignment.'
                });
            }
            const latestRev = Number(refreshed.revision ?? (currentServerRevision + 1));
            return res.status(409).json({
                success: false,
                error: 'CONFLICT',
                code: 'VERSION_CONFLICT',
                message: `Assignment update conflict: concurrency collision. Server revision is now ${latestRev}.`,
                conflict: {
                    id,
                    clientRevision,
                    currentServerRevision: latestRev,
                    currentServerUpdatedAt: refreshed.updated_at || refreshed.created_at || new Date().toISOString()
                }
            });
        }

        const updatedAssignment = await db.get(`SELECT * FROM assignments WHERE id = ?`, id);
        let parsedQuestions = [];
        try {
            if (updatedAssignment?.questions) {
                parsedQuestions = typeof updatedAssignment.questions === 'string' ? JSON.parse(updatedAssignment.questions) : updatedAssignment.questions;
            }
        } catch {
            parsedQuestions = [];
        }

        const resultData = {
            ...updatedAssignment,
            questions: parsedQuestions,
            revision: Number(updatedAssignment?.revision ?? (currentServerRevision + 1)),
            updatedAt: updatedAssignment?.updated_at || new Date().toISOString(),
        };

        res.status(200).json({
            success: true,
            ...resultData,
            data: resultData,
            revision: resultData.revision
        });
    } catch (error: any) {
        console.error('[DB] Error updating assignment:', error);
        res.status(500).json({
            success: false,
            error: error instanceof Error ? error.message : 'Internal server error updating assignment',
            details: error instanceof Error ? error.stack || error.message : String(error)
        });
    }
});

async function safeRun(query: string, ...params: any[]) {
    try {
        await db.run(query, ...params);
    } catch (err: any) {
        const msg = err?.message || String(err);
        if (msg.includes('no such table') || msg.includes('does not exist') || msg.includes('no such column')) {
            return;
        }
        throw err;
    }
}

// Helper to safely cascade-delete all related records across both SQLite and Postgres
async function cascadeDeleteAssignmentRecords(id: string, teacherId?: string) {
    // 1. Unlink game sessions (preserves student game play history while avoiding FK constraints)
    await safeRun(`UPDATE game_sessions SET assignment_id = NULL WHERE assignment_id = ?`, id);
    // 2. Cascade delete submission answers for submissions linked to this assignment (if table exists)
    await safeRun(`DELETE FROM submission_answers WHERE submission_id IN (SELECT id FROM submissions WHERE assignment_id = ?)`, id);
    // 3. Delete submissions (if table exists)
    await safeRun(`DELETE FROM submissions WHERE assignment_id = ?`, id);
    // 4. Delete student attempts (if table exists)
    await safeRun(`DELETE FROM assignment_attempts WHERE assignment_id = ?`, id);
    // 5. Delete task-objective junctions (if table exists)
    await safeRun(`DELETE FROM assignment_task_objectives WHERE assignment_id = ?`, id);
    // 6. Delete tasks (if table exists)
    await safeRun(`DELETE FROM assignment_tasks WHERE assignment_id = ?`, id);
    // 7. Delete objectives (if table exists)
    await safeRun(`DELETE FROM assignment_objectives WHERE assignment_id = ?`, id);
    // 8. Delete attachments (if table exists)
    await safeRun(`DELETE FROM assignment_attachments WHERE assignment_id = ?`, id);
    // 9. Delete assignment record itself (authoritatively restricted by teacher_id when provided)
    if (teacherId) {
        return await db.run(`DELETE FROM assignments WHERE id = ? AND (teacher_id = ? OR teacher_id IS NULL)`, id, teacherId);
    }
    return await db.run(`DELETE FROM assignments WHERE id = ?`, id);
}

// POST /bulk-delete - Delete multiple assignments (strictly enforces ownership atomically)
router.post('/bulk-delete', requireAuth, requireRole('teacher'), async (req: AuthRequest, res) => {
    try {
        const { ids } = req.body;
        if (!Array.isArray(ids) || ids.length === 0) {
            return res.status(400).json({
                success: false,
                error: 'BAD_REQUEST',
                message: 'ids array is required and must not be empty'
            });
        }
        const authenticatedUserId = req.user?.id;
        if (!authenticatedUserId) {
            return res.status(401).json({
                success: false,
                error: 'UNAUTHORIZED',
                message: 'Authentication required. Missing teacher ID.'
            });
        }
        const finalTeacherId = authenticatedUserId;

        const uniqueIds = Array.from(new Set(ids.filter(id => typeof id === 'string' && id.trim()).map(id => id.trim())));
        const deletedIds: string[] = [];
        const failedIds: string[] = [];
        const errors: Array<{ id: string; error: string; message: string }> = [];
        const toDeleteIds: string[] = [];

        for (const id of uniqueIds) {
            const existing = await db.get(`SELECT id, teacher_id, class_id FROM assignments WHERE id = ?`, id);
            if (!existing) {
                // If not found, it is already deleted or never existed. Count as removed so UI stays clean.
                deletedIds.push(id);
                continue;
            }
            const canManage = await canTeacherManageAssignment(finalTeacherId, existing);
            if (!canManage) {
                failedIds.push(id);
                errors.push({
                    id,
                    error: 'FORBIDDEN',
                    message: "Forbidden: You do not have permission to delete another teacher's assignment."
                });
            } else {
                toDeleteIds.push(id);
            }
        }

        if (toDeleteIds.length > 0) {
            await withTransaction(async () => {
                for (const id of toDeleteIds) {
                    await cascadeDeleteAssignmentRecords(id);
                }
            });
            // Authoritative verification: ensure each row was truly deleted
            for (const id of toDeleteIds) {
                const stillExists = await db.get(`SELECT id FROM assignments WHERE id = ?`, id);
                if (!stillExists) {
                    deletedIds.push(id);
                } else {
                    failedIds.push(id);
                    errors.push({
                        id,
                        error: 'DELETE_FAILED',
                        message: 'Database failed to delete assignment record'
                    });
                }
            }
        }

        return res.status(200).json({
            success: true,
            message: `Successfully processed deletion for ${deletedIds.length} assignment(s)`,
            deletedCount: deletedIds.length,
            deletedIds,
            failedIds,
            errors: errors.length > 0 ? errors : undefined
        });
    } catch (error: any) {
        console.error('[DB] Error bulk deleting assignments:', error);
        return res.status(500).json({
            success: false,
            error: 'DATABASE_ERROR',
            message: error instanceof Error ? error.message : 'Internal server error bulk deleting assignments',
            details: error instanceof Error ? error.stack || error.message : String(error)
        });
    }
});

// DELETE /:id - Delete an assignment by ID (strictly enforces ownership)
router.delete('/:id', requireAuth, requireRole('teacher'), async (req: AuthRequest, res) => {
    try {
        const rawId = req.params.id;
        const id = decodeURIComponent(rawId || '').trim();
        const authenticatedUserId = req.user?.id;
        if (!authenticatedUserId) {
            return res.status(401).json({
                success: false,
                error: 'UNAUTHORIZED',
                message: 'Authentication required. Missing teacher ID.'
            });
        }
        const finalTeacherId = authenticatedUserId;

        const existing = await db.get(`SELECT id, teacher_id, class_id FROM assignments WHERE id = ?`, id);
        if (!existing) {
            return res.status(404).json({
                success: false,
                error: 'NOT_FOUND',
                message: 'Assignment not found or already deleted',
                alreadyDeleted: true,
                id
            });
        }

        const isMember = existing.class_id ? await isTeacherInClass(finalTeacherId, existing.class_id) : false;
        const canManage = await canTeacherManageAssignment(finalTeacherId, existing);

        console.info('[Assignment Delete] Authorization decision', {
            endpoint: `DELETE /api/assignments/${id}`,
            authenticatedTeacherId: finalTeacherId,
            actualAssignmentTeacherId: existing.teacher_id,
            actualAssignmentClassId: existing.class_id,
            classroomMembership: isMember,
            authorizationDecision: canManage ? 'ALLOWED' : 'DENIED'
        });

        if (!canManage) {
            return res.status(403).json({
                success: false,
                error: 'FORBIDDEN',
                message: "Forbidden: You do not have permission to delete another teacher's assignment."
            });
        }

        await withTransaction(async () => {
            await cascadeDeleteAssignmentRecords(id);
        });

        // Authoritative verification: ensure DB row is truly deleted
        const remaining = await db.get(`SELECT id FROM assignments WHERE id = ?`, id);
        if (remaining) {
            return res.status(500).json({
                success: false,
                error: 'DELETE_FAILED',
                message: 'Database failed to delete assignment record'
            });
        }

        return res.status(200).json({
            success: true,
            message: 'Assignment deleted successfully',
            id
        });
    } catch (error: any) {
        console.error('[DB] Error deleting assignment:', error);
        return res.status(500).json({
            success: false,
            error: 'DATABASE_ERROR',
            message: error instanceof Error ? error.message : 'Internal server error deleting assignment',
            details: error instanceof Error ? error.stack || error.message : String(error)
        });
    }
});

export default router;


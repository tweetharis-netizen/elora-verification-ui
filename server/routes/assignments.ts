import { Router } from 'express';
import { randomUUID } from 'crypto';
import { db } from '../database.js';
import { isValidUuid, normalizeUserId } from '../middleware/context.js';

const router = Router();

// GET / - Fetch all assignments (optionally filtered by ?classId=)
router.get('/', async (req, res) => {
    try {
        const { classId, role, studentId, userId } = req.query as { classId?: string; role?: string; studentId?: string; userId?: string };
        const userRole = role || (req as any).user?.role;
        const effectiveUserId = userId || studentId || (req as any).user?.id || 'student_1';

        if (userRole === 'student') {
            // STEP 2: Self-Healing Stream Engine for Students
            if (isValidUuid(effectiveUserId)) {
                try {
                    await db.prepare("INSERT INTO users (id, name, email, role) VALUES (?, 'Demo Student', 'student@elora.com', 'student') ON CONFLICT (id) DO NOTHING").run(effectiveUserId);
                    await db.prepare("INSERT INTO enrollments (student_id, class_id) SELECT ?, id FROM classes ON CONFLICT DO NOTHING").run(effectiveUserId);
                } catch (e) {
                    console.warn("[Self-Healing DB] Warning on student enrollment:", e);
                }
            }

            let query = `
                SELECT a.*, c.name as class_name, t.name as teacher_name, s.status as student_submission_status
                FROM assignments a
                LEFT JOIN classes c ON a.class_id = c.id
                LEFT JOIN users t ON a.teacher_id = t.id
                LEFT JOIN submissions s ON a.id = s.assignment_id AND s.student_id = ?
                WHERE a.status = 'published'
            `;
            const dbParams: any[] = [effectiveUserId];

            if (classId) {
                query += ` AND (a.class_id = ? OR a.class_id IS NULL)`;
                dbParams.push(classId);
            }

            query += ` ORDER BY a.created_at DESC`;

            const rawStream = await db.prepare(query).all(...dbParams);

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
                    rubric: parsedRubric
                };
            });

            return res.status(200).json({ success: true, data: stream });
        }

        const rows = classId
            ? await db.all(`SELECT * FROM assignments WHERE (class_id = ? OR class_id IS NULL) ORDER BY created_at DESC`, classId)
            : await db.all(`SELECT * FROM assignments ORDER BY created_at DESC`);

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
                questions: parsedQuestions
            };
        });
        res.status(200).json({ success: true, data: assignments });
    } catch (error: any) {
        console.error('[DB] Error fetching assignments:', error);
        res.status(500).json({ success: false, error: 'Internal server error fetching assignments' });
    }
});

// GET /:id - Fetch a single assignment by ID
router.get('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const assignment = await db.get(`SELECT * FROM assignments WHERE id = ?`, id);
        
        if (!assignment) {
            return res.status(404).json({ success: false, error: 'Assignment not found' });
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
            questions: parsedQuestions
        };
        
        res.status(200).json({ success: true, data: result });
    } catch (error: any) {
        console.error('[DB] Error fetching assignment by ID:', error);
        res.status(500).json({ success: false, error: 'Internal server error fetching assignment' });
    }
});

// POST / - Create a new assignment
router.post('/', async (req, res) => {
    console.log('[Assignment Gen] 1. Request received');
    try {
        const dueDate = req.body.dueDate || req.body.due_date || null;
        const { teacher_id, teacherId, title, description, rubric, class_id, classId, targetClassId, classroomId, questions, reward_xp, rewardXp, reward_badge, rewardBadge, reward } = req.body;
        const id = randomUUID();
        const classIdToSave = class_id || classId || targetClassId || classroomId || req.body.class_id || req.body.classId || null;
        const finalClassId = (classIdToSave && isValidUuid(classIdToSave)) ? classIdToSave : null;
        const rawTeacherId = teacher_id || teacherId || (req as any).user?.id;
        const finalTeacherId = normalizeUserId(rawTeacherId);
        if (!finalTeacherId) {
            return res.status(401).json({ error: 'Authentication required. Missing teacher ID.' });
        }
        const finalTitle = title || 'Untitled Assignment';
        const finalDueDate = dueDate || new Date(Date.now() + 86400000).toISOString();
        
        const finalRewardXp = reward_xp ?? rewardXp ?? (reward && typeof reward.xp === 'number' ? reward.xp : 100);
        const finalRewardBadge = reward_badge ?? rewardBadge ?? (reward && typeof reward.badge === 'string' ? reward.badge : 'Scholar');
        
        console.log('[Assignment Gen] 2. LLM response received');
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

        // Self-healing: Ensure teacher and class exist for foreign key constraints
        try {
            await db.prepare(`
                INSERT INTO users (id, name, email, role) 
                VALUES (?, 'Elora Teacher', ?, 'teacher')
                ON CONFLICT (id) DO NOTHING
            `).run(finalTeacherId, `teacher_${finalTeacherId}@elora.com`);

            if (finalClassId && isValidUuid(finalClassId)) {
                await db.prepare(`
                    INSERT INTO classes (id, teacher_id, name, join_code) 
                    VALUES (?, ?, 'Target Class', ?)
                    ON CONFLICT (id) DO NOTHING
                `).run(finalClassId, finalTeacherId, `JC_${finalClassId.slice(0, 8)}`);
            }
        } catch (e) {
            console.warn('[Self-Healing DB] Warning on FK record creation:', e);
        }
        
        await db.run(
            `INSERT INTO assignments (id, teacher_id, title, description, rubric, due_date, class_id, questions, reward_xp, reward_badge, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published')`,
            id, finalTeacherId, finalTitle, description, rubric, finalDueDate, finalClassId, typeof parsedQuestions === 'string' ? parsedQuestions : JSON.stringify(parsedQuestions || []), finalRewardXp, finalRewardBadge
        );

        console.log('[Assignment Gen] 4. DB Insert successful');
        
        const newAssignment = await db.get(`SELECT * FROM assignments WHERE id = ?`, id);
        res.status(201).json({ success: true, data: newAssignment });
    } catch (error: any) {
        console.error('[Assignment Gen FATAL ERROR]:', error);
        console.error('[Assignment Generation/Insert Error]:', error);
        console.error("[DB INSERT ERROR] Failed to create assignment:", error);
        res.status(500).json({ success: false, error: "Failed to create assignment", details: error instanceof Error ? error.message : "Unknown DB Error" });
    }
});

// PUT /:id - Update an existing assignment
router.put('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const { teacher_id, title, description, rubric, due_date } = req.body;
        
        await db.run(
            `UPDATE assignments SET teacher_id = ?, title = ?, description = ?, rubric = ?, due_date = ? WHERE id = ?`,
            teacher_id, title, description, rubric, due_date, id
        );
        
        const updatedAssignment = await db.get(`SELECT * FROM assignments WHERE id = ?`, id);
        if (!updatedAssignment) {
            return res.status(404).json({ success: false, error: 'Assignment not found' });
        }
        
        res.status(200).json({ success: true, data: updatedAssignment });
    } catch (error: any) {
        console.error('[DB] Error updating assignment:', error);
        res.status(500).json({ success: false, error: 'Internal server error updating assignment' });
    }
});

// DELETE /:id - Delete an assignment by ID
router.delete('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        await db.run(`DELETE FROM assignments WHERE id = ?`, id);
        res.status(200).json({ success: true, message: 'Assignment deleted successfully' });
    } catch (error: any) {
        console.error('[DB] Error deleting assignment:', error);
        res.status(500).json({ success: false, error: 'Internal server error deleting assignment' });
    }
});

export default router;

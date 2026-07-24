import { Router } from 'express';
import { randomUUID } from 'crypto';
import { db } from '../database.js';

const router = Router();

// GET / - Fetch all assignments (optionally filtered by ?classId=)
router.get('/', async (req, res) => {
    try {
        const { classId } = req.query as { classId?: string };

        const rows = classId
            ? await db.all(`SELECT * FROM assignments WHERE class_id = ? ORDER BY created_at DESC`, classId)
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
    try {
        const { teacher_id, teacherId, title, description, rubric, due_date, dueDate, class_id, classId, questions, reward_xp, rewardXp, reward_badge, rewardBadge, reward } = req.body;
        const id = randomUUID();
        const finalClassId = class_id || classId || 'General Class';
        const finalTeacherId = teacher_id || teacherId || 'demo-teacher-id';
        const finalTitle = title || 'Untitled Assignment';
        const finalDueDate = due_date || dueDate || new Date(Date.now() + 86400000).toISOString();
        
        const finalRewardXp = reward_xp ?? rewardXp ?? (reward && typeof reward.xp === 'number' ? reward.xp : 100);
        const finalRewardBadge = reward_badge ?? rewardBadge ?? (reward && typeof reward.badge === 'string' ? reward.badge : 'Scholar');
        
        // Self-healing: Ensure teacher and class exist for foreign key constraints
        try {
            db.prepare(`
                INSERT OR IGNORE INTO users (id, name, email, role) 
                VALUES (?, 'Elora Teacher', ?, 'teacher')
            `).run(finalTeacherId, `teacher_${finalTeacherId}@elora.com`);

            if (finalClassId) {
                db.prepare(`
                    INSERT OR IGNORE INTO classes (id, teacher_id, name, join_code) 
                    VALUES (?, ?, 'Target Class', ?)
                `).run(finalClassId, finalTeacherId, `JC_${finalClassId}`);
            }
        } catch (e) {
            console.warn('[Self-Healing DB] Warning on FK record creation:', e);
        }
        
        await db.run(
            `INSERT INTO assignments (id, teacher_id, title, description, rubric, due_date, class_id, questions, reward_xp, reward_badge) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            id, finalTeacherId, finalTitle, description, rubric, finalDueDate, finalClassId, typeof questions === 'string' ? questions : JSON.stringify(questions || []), finalRewardXp, finalRewardBadge
        );
        
        const newAssignment = await db.get(`SELECT * FROM assignments WHERE id = ?`, id);
        res.status(201).json({ success: true, data: newAssignment });
    } catch (error: any) {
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

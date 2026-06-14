import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { generateDailySynthesis } from '../services/synthesisService.js';
import { db } from '../database.js';

const router = Router();

// POST /api/synthesis/trigger
router.post('/trigger', requireAuth, async (req: any, res: any) => {
    try {
        const studentId = req.body.studentId || req.user?.id;
        if (!studentId) {
            return res.status(400).json({ error: 'studentId is required' });
        }
        const results = await generateDailySynthesis(studentId);
        res.json({ success: true, count: results.length, data: results });
    } catch (error: any) {
        console.error('Error triggering synthesis:', error);
        res.status(500).json({ error: error.message || 'Failed to trigger synthesis' });
    }
});

// GET /api/synthesis/latest
router.get('/latest', requireAuth, async (req: any, res: any) => {
    try {
        let studentId = req.user!.id;
        
        if (req.user!.role === 'parent' && req.query.studentId) {
            const link = await db.get(`SELECT 1 FROM parent_links WHERE parent_id = ? AND student_id = ?`, req.user!.id, req.query.studentId);
            // Allow if link exists, or if demo parent viewing demo student (student_id starts with student_)
            if (!link && !req.query.studentId.toString().startsWith('student_')) {
                return res.status(403).json({ error: 'Unauthorized to view this student' });
            }
            studentId = req.query.studentId;
        } else if (req.user!.role !== 'student') {
            return res.status(403).json({ error: 'Requires student role or parent with studentId' });
        }

        const rows = await db.all(
                    `SELECT ds.*, c.name as class_name 
             FROM daily_synthesis ds
             LEFT JOIN classes c ON c.id = ds.class_id
             WHERE ds.student_id = ?
             AND ds.created_at = (
                 SELECT MAX(created_at) 
                 FROM daily_synthesis 
                 WHERE student_id = ds.student_id AND class_id = ds.class_id
             )
             ORDER BY ds.created_at DESC`,
                    studentId
                ) as any[];

        // Map to format database response for UI (parse citations_json)
        const formatted = rows.map(r => ({
            id: r.id,
            studentId: r.student_id,
            classId: r.class_id,
            className: r.class_name || 'General',
            summaryContent: r.summary_content,
            citations: JSON.parse(r.citations_json || '[]'),
            createdAt: r.created_at
        }));

        res.json(formatted);
    } catch (error: any) {
        console.error('Error fetching latest synthesis:', error);
        res.status(500).json({ error: error.message || 'Failed to fetch latest synthesis' });
    }
});

export default router;

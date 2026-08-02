import { Router, Request, Response } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { generateDailySynthesis } from '../services/dailySynthesis.js';
import { supabase } from '../supabase.js';

const router = Router();

// POST /api/synthesis/generate
router.post('/generate', requireAuth, async (req: Request, res: Response): Promise<void> => {
    try {
        const studentId = req.body.studentId || (req as any).user?.id;
        if (!studentId) {
            res.status(400).json({ error: 'studentId is required' });
            return;
        }

        const summary = await generateDailySynthesis(studentId);
        res.json({ success: true, summary });
    } catch (error: any) {
        console.error('Error generating synthesis:', error);
        res.status(500).json({ error: error.message || 'Failed to generate synthesis' });
    }
});

// GET /api/synthesis/:studentId
router.get('/:studentId', requireAuth, async (req: Request, res: Response): Promise<void> => {
    try {
        const { studentId } = req.params;
        const requestingUser = (req as any).user;

        if (requestingUser.role === 'student' && requestingUser.id !== studentId) {
            res.status(403).json({ error: 'Unauthorized to view this student synthesis' });
            return;
        }

        const { data, error } = await supabase
            .from('daily_synthesis')
            .select('*')
            .eq('student_id', studentId)
            .order('created_at', { ascending: false })
            .limit(1);

        if (error) {
            throw error;
        }

        res.json(data && data.length > 0 ? data[0] : null);
    } catch (error: any) {
        console.error('Error fetching synthesis:', error);
        res.status(500).json({ error: error.message || 'Failed to fetch synthesis' });
    }
});

export default router;

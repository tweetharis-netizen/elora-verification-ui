import { Router, Request, Response } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { checkAndTriggerIntervention, alertEmitter } from '../services/alertService.js';
import { supabase } from '../supabase.js';

const router = Router();

// POST /api/alerts/trigger
router.post('/trigger', requireAuth, async (req: Request, res: Response): Promise<void> => {
    try {
        const studentId = req.body.studentId || (req as any).user?.id;
        if (!studentId) {
            res.status(400).json({ error: 'studentId is required' });
            return;
        }

        const result = await checkAndTriggerIntervention(studentId);
        res.json({ success: true, result });
    } catch (error: any) {
        console.error('Error triggering intervention alert:', error);
        res.status(500).json({ error: error.message || 'Failed to trigger intervention alert' });
    }
});

// GET /api/alerts/stream
// Subscribe to SSE alerts
router.get('/stream', requireAuth, (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    const listener = (alertPayload: any) => {
        res.write(`data: ${JSON.stringify(alertPayload)}\n\n`);
    };

    alertEmitter.on('new_alert', listener);

    req.on('close', () => {
        alertEmitter.off('new_alert', listener);
    });
});

// GET /api/alerts/:studentId
router.get('/:studentId', requireAuth, async (req: Request, res: Response): Promise<void> => {
    try {
        const { studentId } = req.params;
        const requestingUser = (req as any).user;

        // Ensure student can only fetch their own alerts unless they are teacher/admin
        if (requestingUser.role === 'student' && requestingUser.id !== studentId) {
            res.status(403).json({ error: 'Unauthorized to view this student alerts' });
            return;
        }

        const { data, error } = await supabase
            .from('alerts')
            .select('*')
            .eq('student_id', studentId)
            .eq('status', 'active')
            .order('created_at', { ascending: false });

        if (error) {
            throw error;
        }

        res.json(data || []);
    } catch (error: any) {
        console.error('Error fetching alerts:', error);
        res.status(500).json({ error: error.message || 'Failed to fetch alerts' });
    }
});

export default router;

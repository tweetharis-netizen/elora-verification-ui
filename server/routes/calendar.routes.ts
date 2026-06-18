import { Router, Request, Response } from 'express';
import { getCalendarEvents, updateCalendarEvent, createCalendarEvent, deleteCalendarEvent } from '../controllers/calendar.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { isDemoContext } from '../middleware/context.js';

const router = Router();

router.get('/', requireAuth, getCalendarEvents);

router.patch('/:id', requireAuth, async (req: Request, res: Response) => {
    const userId = (req as any).user?.id || req.headers['x-user-id'] as string;
    const eventId = req.params.id;
    const isDemo = isDemoContext(req);
    
    if (!userId || !eventId) {
        return res.status(400).json({ error: 'Missing userId or eventId' });
    }

    try {
        const updatedEvent = await updateCalendarEvent(userId, eventId, req.body, isDemo);
        if (updatedEvent) {
            return res.json(updatedEvent);
        } else {
            return res.status(404).json({ error: 'Event not found or could not be updated' });
        }
    } catch (e: any) {
        return res.status(500).json({ error: 'Internal Server Error', details: e.message });
    }
});

router.post('/create', requireAuth, async (req: Request, res: Response) => {
    const userId = (req as any).user?.id || req.headers['x-user-id'] as string;
    const isDemo = isDemoContext(req);
    const { title, date, eventType } = req.body;
    
    if (!userId || !title || !date || !eventType) {
        return res.status(400).json({ error: 'Missing required fields' });
    }

    try {
        const newEvent = await createCalendarEvent(userId, title, date, eventType, isDemo);
        if (newEvent) {
            return res.status(201).json(newEvent);
        } else {
            return res.status(500).json({ error: 'Could not create event' });
        }
    } catch (e: any) {
        return res.status(500).json({ error: 'Internal Server Error', details: e.message });
    }
});

router.put('/update/:id', requireAuth, async (req: Request, res: Response) => {
    const userId = (req as any).user?.id || req.headers['x-user-id'] as string;
    const eventId = req.params.id;
    const isDemo = isDemoContext(req);
    
    if (!userId || !eventId) {
        return res.status(400).json({ error: 'Missing userId or eventId' });
    }

    try {
        const updatedEvent = await updateCalendarEvent(userId, eventId, req.body, isDemo);
        if (updatedEvent) {
            return res.json(updatedEvent);
        } else {
            return res.status(404).json({ error: 'Event not found or could not be updated' });
        }
    } catch (e: any) {
        return res.status(500).json({ error: 'Internal Server Error', details: e.message });
    }
});

router.delete('/delete/:id', requireAuth, async (req: Request, res: Response) => {
    const userId = (req as any).user?.id || req.headers['x-user-id'] as string;
    const eventId = req.params.id;
    const isDemo = isDemoContext(req);
    
    if (!userId || !eventId) {
        return res.status(400).json({ error: 'Missing userId or eventId' });
    }

    try {
        const success = await deleteCalendarEvent(userId, eventId, isDemo);
        if (success) {
            return res.json({ success: true });
        } else {
            return res.status(404).json({ error: 'Event not found or could not be deleted' });
        }
    } catch (e: any) {
        return res.status(500).json({ error: 'Internal Server Error', details: e.message });
    }
});

export default router;

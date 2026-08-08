import { Router, Response } from 'express';
import { requireAuth, AuthRequest } from '../middleware/auth.js';
import { db } from '../database.js';

const router = Router();

// GET /api/notes - Retrieve user notes for authenticated user
router.get('/', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
        const userId = req.user?.id || (req.headers['x-user-id'] as string);
        if (!userId) {
            return res.status(401).json({ error: 'User ID required' });
        }

        try {
            const notes = await db.all(
                `SELECT id, user_id as "userId", title, content, role, 
                        created_at as "createdAt", updated_at as "updatedAt"
                 FROM user_notes
                 WHERE user_id = ?
                 ORDER BY updated_at DESC`,
                userId
            );
            return res.json(notes || []);
        } catch (dbErr) {
            console.warn('[Notes] DB query failed, returning empty list:', dbErr);
            return res.json([]);
        }
    } catch (error: any) {
        console.error('[GET /api/notes Error]', error);
        return res.status(500).json({ error: 'Failed to fetch user notes' });
    }
});

// POST /api/notes - Create or update a user note
router.post('/', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
        const userId = req.user?.id || (req.headers['x-user-id'] as string);
        if (!userId) {
            return res.status(401).json({ error: 'User ID required' });
        }

        const { id, title = '', content = '', role = 'teacher' } = req.body;
        const noteId = id || `note_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

        try {
            const query = `
                INSERT INTO user_notes (id, user_id, title, content, role, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                ON CONFLICT (id) 
                DO UPDATE SET 
                    title = EXCLUDED.title,
                    content = EXCLUDED.content,
                    role = EXCLUDED.role,
                    updated_at = CURRENT_TIMESTAMP
            `;
            await db.run(query, noteId, userId, title, content, role);

            const savedNote = await db.get(
                `SELECT id, user_id as "userId", title, content, role, 
                        created_at as "createdAt", updated_at as "updatedAt"
                 FROM user_notes
                 WHERE id = ?`,
                noteId
            );

            return res.json(savedNote || { id: noteId, userId, title, content, role, updatedAt: Date.now() });
        } catch (dbErr) {
            console.warn('[Notes] DB insert/update failed:', dbErr);
            return res.json({ id: noteId, userId, title, content, role, updatedAt: Date.now() });
        }
    } catch (error: any) {
        console.error('[POST /api/notes Error]', error);
        return res.status(500).json({ error: 'Failed to save note' });
    }
});

// PUT /api/notes/:id - Update specific note
router.put('/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
        const userId = req.user?.id || (req.headers['x-user-id'] as string);
        const { id } = req.params;
        const { title = '', content = '', role } = req.body;

        if (!userId) {
            return res.status(401).json({ error: 'User ID required' });
        }

        try {
            await db.run(
                `UPDATE user_notes
                 SET title = COALESCE(?, title),
                     content = COALESCE(?, content),
                     role = COALESCE(?, role),
                     updated_at = CURRENT_TIMESTAMP
                 WHERE id = ? AND user_id = ?`,
                title, content, role, id, userId
            );

            const updated = await db.get(
                `SELECT id, user_id as "userId", title, content, role, 
                        created_at as "createdAt", updated_at as "updatedAt"
                 FROM user_notes
                 WHERE id = ?`,
                id
            );

            if (!updated) {
                return res.status(404).json({ error: 'Note not found' });
            }
            return res.json(updated);
        } catch (dbErr) {
            console.warn('[Notes] DB update failed:', dbErr);
            return res.json({ id, userId, title, content, role, updatedAt: Date.now() });
        }
    } catch (error: any) {
        console.error('[PUT /api/notes/:id Error]', error);
        return res.status(500).json({ error: 'Failed to update note' });
    }
});

// DELETE /api/notes/:id - Delete a note
router.delete('/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
        const userId = req.user?.id || (req.headers['x-user-id'] as string);
        const { id } = req.params;

        if (!userId) {
            return res.status(401).json({ error: 'User ID required' });
        }

        try {
            await db.run('DELETE FROM user_notes WHERE id = ? AND user_id = ?', id, userId);
        } catch (dbErr) {
            console.warn('[Notes] DB delete failed:', dbErr);
        }
        return res.json({ success: true, id });
    } catch (error: any) {
        console.error('[DELETE /api/notes/:id Error]', error);
        return res.status(500).json({ error: 'Failed to delete note' });
    }
});

export default router;

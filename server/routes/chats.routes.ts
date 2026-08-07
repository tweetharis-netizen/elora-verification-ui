import { Router, Response } from 'express';
import { requireAuth } from '../middleware/auth.js';
import type { AuthRequest } from '../middleware/auth.js';
import { db } from '../database.js';

const router = Router();

// DELETE /api/chats/:id — universal chat session deletion endpoint
router.delete('/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    const userId = req.user?.id;
    const conversationId = req.params.id;

    if (!userId || !conversationId) {
        return res.status(400).json({ error: 'User ID and conversation ID are required' });
    }

    try {
        // Attempt deletion across student conversation tables
        await db.run(
            `DELETE FROM student_conversation_messages WHERE conversation_id = ?`,
            conversationId
        ).catch(() => {});
        await db.run(
            `DELETE FROM student_conversations WHERE id = ? AND student_id = ?`,
            conversationId,
            userId
        ).catch(() => {});

        // Attempt deletion across teacher conversation tables
        await db.run(
            `DELETE FROM teacher_conversation_messages WHERE conversation_id = ?`,
            conversationId
        ).catch(() => {});
        await db.run(
            `DELETE FROM teacher_conversations WHERE id = ? AND teacher_id = ?`,
            conversationId,
            userId
        ).catch(() => {});

        // Attempt deletion across parent conversation tables
        await db.run(
            `DELETE FROM parent_conversation_messages WHERE conversation_id = ?`,
            conversationId
        ).catch(() => {});
        await db.run(
            `DELETE FROM parent_conversations WHERE id = ? AND parent_id = ?`,
            conversationId,
            userId
        ).catch(() => {});

        return res.status(200).json({ success: true, message: 'Chat session deleted successfully' });
    } catch (error) {
        console.error('[DELETE /api/chats/:id Error]', error);
        return res.status(500).json({ error: 'Failed to delete chat session' });
    }
});

export default router;

import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
    getChildren,
    getChildSummary,
    getChildClasses,
    sendNudge,
    listParentCopilotConversations,
    createParentCopilotConversation,
    listParentCopilotMessages,
    appendParentCopilotMessage,
    updateParentCopilotConversationTitle,
    generateDinnerTableBriefing,
} from '../controllers/parents.js';

const router = Router();

// /api/parent
router.get('/children', requireAuth, requireRole('parent'), getChildren);
router.get('/children/:id/summary', requireAuth, requireRole('parent'), getChildSummary);
router.get('/children/:id/classes', requireAuth, requireRole('parent'), getChildClasses);
router.post('/nudges', requireAuth, requireRole('parent'), sendNudge);
router.post('/dinner-briefing', requireAuth, requireRole('parent'), generateDinnerTableBriefing);
router.get('/copilot/conversations', requireAuth, requireRole('parent'), listParentCopilotConversations);
router.post('/copilot/conversations', requireAuth, requireRole('parent'), createParentCopilotConversation);
router.patch('/copilot/conversations/:id', requireAuth, requireRole('parent'), updateParentCopilotConversationTitle);
router.get('/copilot/conversations/:id/messages', requireAuth, requireRole('parent'), listParentCopilotMessages);
router.post('/copilot/conversations/:id/messages', requireAuth, requireRole('parent'), appendParentCopilotMessage);
router.get('/copilot_:id/messages', requireAuth, requireRole('parent'), listParentCopilotMessages);
router.post('/copilot_:id/messages', requireAuth, requireRole('parent'), appendParentCopilotMessage);
router.get('/copilot/:id/messages', requireAuth, requireRole('parent'), listParentCopilotMessages);
router.post('/copilot/:id/messages', requireAuth, requireRole('parent'), appendParentCopilotMessage);

export default router;

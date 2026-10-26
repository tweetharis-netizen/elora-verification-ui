import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
	getTeacherStats,
	getInsightsNeedsAttention,
	sendTeacherNudge,
	listTeacherCopilotConversations,
	createTeacherCopilotConversation,
	listTeacherCopilotMessages,
	appendTeacherCopilotMessage,
	updateTeacherCopilotConversationTitle,
	deleteTeacherCopilotConversation,
	getTeacherTelemetry,
	createTeacherHint,
	generateInterventionPlan,
} from '../controllers/teacher.js';
import { getClasses as getTeacherClasses } from '../controllers/classes.js';

const router = Router();

router.get('/stats', requireAuth, requireRole('teacher'), getTeacherStats);
router.get('/classes', requireAuth, requireRole('teacher'), getTeacherClasses);
router.get('/insights/needs-attention', requireAuth, requireRole('teacher'), getInsightsNeedsAttention);
router.get('/telemetry', requireAuth, requireRole('teacher'), getTeacherTelemetry);
router.post('/intervene', requireAuth, requireRole('teacher'), createTeacherHint);
router.post('/intervention-plan', requireAuth, requireRole('teacher'), generateInterventionPlan);
router.post('/nudges', requireAuth, requireRole('teacher'), sendTeacherNudge);
router.get('/copilot/conversations', requireAuth, requireRole('teacher'), listTeacherCopilotConversations);
router.post('/copilot/conversations', requireAuth, requireRole('teacher'), createTeacherCopilotConversation);
router.patch('/copilot/conversations/:id', requireAuth, requireRole('teacher'), updateTeacherCopilotConversationTitle);
router.delete('/copilot/conversations/:id', requireAuth, requireRole('teacher'), deleteTeacherCopilotConversation);
router.get('/copilot/conversations/:id/messages', requireAuth, requireRole('teacher'), listTeacherCopilotMessages);
router.post('/copilot/conversations/:id/messages', requireAuth, requireRole('teacher'), appendTeacherCopilotMessage);
router.get('/copilot_:id/messages', requireAuth, requireRole('teacher'), listTeacherCopilotMessages);
router.post('/copilot_:id/messages', requireAuth, requireRole('teacher'), appendTeacherCopilotMessage);
router.get('/copilot/:id/messages', requireAuth, requireRole('teacher'), listTeacherCopilotMessages);
router.post('/copilot/:id/messages', requireAuth, requireRole('teacher'), appendTeacherCopilotMessage);

export default router;

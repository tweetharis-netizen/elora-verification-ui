import { Router } from 'express';
import { submitCopilotFeedbackHandler, postCopilotMessageHandler, postCopilotRetrieveHandler } from '../controllers/copilotFeedback.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.post('/feedback', requireAuth, submitCopilotFeedbackHandler);
router.post('/message', postCopilotMessageHandler);
router.post('/retrieve', postCopilotRetrieveHandler);

export default router;

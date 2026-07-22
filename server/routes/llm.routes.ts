import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { postUseCaseLLMHandler, postEmbedLLMHandler } from '../controllers/llm.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

const copilotLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 15,
    message: { error: "Too many requests to the logic engine. Please wait a moment." }
});

// POST /api/llm/embed
router.post('/embed', postEmbedLLMHandler);

// POST /api/llm/:useCase
router.post('/:useCase', requireAuth, copilotLimiter, postUseCaseLLMHandler);

export default router;


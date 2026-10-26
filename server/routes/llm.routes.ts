import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { postUseCaseLLMHandler, postEmbedLLMHandler, getLlmStatusHandler, getLlmTelemetryHandler } from '../controllers/llm.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

const copilotLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 15,
    message: { error: "Too many requests to the logic engine. Please wait a moment." }
});

// GET /api/llm/status (Public check for client key detection pipeline)
router.get('/status', getLlmStatusHandler);

// GET /api/llm/telemetry (Diagnostics telemetry buffer)
router.get('/telemetry', requireAuth, requireRole('teacher'), getLlmTelemetryHandler);

// POST /api/llm/embed
router.post('/embed', requireAuth, requireRole('teacher'), postEmbedLLMHandler);

// POST /api/llm/:useCase
router.post('/:useCase', requireAuth, copilotLimiter, postUseCaseLLMHandler);

export default router;


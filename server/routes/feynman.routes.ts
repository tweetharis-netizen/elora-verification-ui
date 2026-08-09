// server/routes/feynman.routes.ts
// ─────────────────────────────────────────────────────────────────────────────
// Feynman Voice Coach evaluation endpoint:
//   POST /api/feynman/evaluate — takes student verbal explanation transcript,
//                                 analyzes it via LLM, identifies gaps, and
//                                 auto-generates FSRS flashcards for weak areas.
// ─────────────────────────────────────────────────────────────────────────────

import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { evaluateExplanation } from '../controllers/feynman.js';

const router = Router();

// ── POST /api/feynman/evaluate ────────────────────────────────────────────────

router.post('/evaluate', requireAuth, requireRole('student'), evaluateExplanation);

export default router;

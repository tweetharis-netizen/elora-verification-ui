import { Router } from 'express';
import { generateQuestHandler, getQuestsHandler } from '../controllers/quest.controller.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

// GET /api/quests
// Fetches all Prism Quests
router.get('/', requireAuth, getQuestsHandler);

// POST /api/quests/generate
// Generates a new Prism Quest
router.post('/generate', requireAuth, generateQuestHandler);

export default router;

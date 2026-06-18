import { Router } from 'express';
import { generateQuestHandler, getQuestsHandler } from '../controllers/quest.controller.js';

const router = Router();

// GET /api/quests
// Fetches all Prism Quests
router.get('/', getQuestsHandler);

// POST /api/quests/generate
// Generates a new Prism Quest
router.post('/generate', generateQuestHandler);

export default router;

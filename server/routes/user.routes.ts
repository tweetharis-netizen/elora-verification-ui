import { Router } from 'express';
import { getUserInsightsHandler } from '../controllers/user.controller.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/insights', requireAuth, getUserInsightsHandler);

export default router;

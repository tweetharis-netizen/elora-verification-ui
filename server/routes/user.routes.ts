import { Router } from 'express';
import {
    getUserInsightsHandler,
    getUserProfileHandler,
    updateUserProfileHandler
} from '../controllers/user.controller.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/insights', requireAuth, getUserInsightsHandler);
router.get('/profile', requireAuth, getUserProfileHandler);
router.patch('/profile', requireAuth, updateUserProfileHandler);

export default router;


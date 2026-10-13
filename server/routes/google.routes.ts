import express from 'express';
import { generateAuthUrl, handleCallback } from '../controllers/googleClassroom.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = express.Router();

// OAuth start must be initiated by the authenticated teacher whose integration
// will receive the resulting credentials. The callback validates signed state.
router.get('/', requireAuth, requireRole('teacher'), generateAuthUrl);
router.post('/start', requireAuth, requireRole('teacher'), generateAuthUrl);

// Google must be able to call the callback without a bearer token. Its signed,
// expiring state token is validated by handleCallback before credentials are saved.
router.get('/callback', handleCallback);

export default router;

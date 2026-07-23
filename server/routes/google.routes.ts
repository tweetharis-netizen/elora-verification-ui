import express from 'express';
import { generateAuthUrl, handleCallback } from '../controllers/googleClassroom.js';

const router = express.Router();

// GET /api/auth/google          → kick off the OAuth consent flow
router.get('/', generateAuthUrl);

// GET /api/auth/google/callback → handle the redirect from Google
router.get('/callback', handleCallback);

export default router;

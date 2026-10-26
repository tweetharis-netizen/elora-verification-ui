import express from 'express';
import { getRepositoryFile, getPullRequestDiff, getRepositoryIssues } from '../controllers/github.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = express.Router();

router.get('/content/:owner/:repo/:path(*)', requireAuth, requireRole('teacher'), getRepositoryFile);
router.get('/review/:owner/:repo/:pullNumber', requireAuth, requireRole('teacher'), getPullRequestDiff);
router.get('/issues/:owner/:repo', requireAuth, requireRole('teacher'), getRepositoryIssues);

export default router;

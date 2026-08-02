import express from 'express';
import { getRepositoryFile, getPullRequestDiff, getRepositoryIssues } from '../controllers/github.js';

const router = express.Router();

router.get('/content/:owner/:repo/:path(*)', getRepositoryFile);
router.get('/review/:owner/:repo/:pullNumber', getPullRequestDiff);
router.get('/issues/:owner/:repo', getRepositoryIssues);

export default router;

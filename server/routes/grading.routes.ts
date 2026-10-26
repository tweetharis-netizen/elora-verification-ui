import { Router, Request, Response } from 'express';
import { evaluatePullRequest } from '../services/prGrader.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.post('/evaluate-pr', requireAuth, requireRole('teacher'), async (req: Request, res: Response): Promise<void> => {
  try {
    const { owner, repo, pullNumber, rubric, studentId, assignmentId } = req.body;

    if (!owner || !repo || !pullNumber || !rubric || !studentId || !assignmentId) {
      res.status(400).json({ error: 'Missing required parameters' });
      return;
    }

    const result = await evaluatePullRequest(
      owner,
      repo,
      Number(pullNumber),
      rubric,
      studentId,
      assignmentId
    );

    res.json(result);
  } catch (error) {
    console.error('[grading.routes] /evaluate-pr error:', error);
    res.status(500).json({ error: 'Internal server error evaluating pull request' });
  }
});

export default router;

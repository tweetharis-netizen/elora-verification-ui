import { Request, Response } from 'express';
import { fetchRepositoryFile, fetchPullRequestDiff, listRepositoryIssues } from '../services/githubService.js';

export const getRepositoryFile = async (req: Request, res: Response): Promise<void> => {
  try {
    const { owner, repo, path } = req.params;
    const { ref } = req.query;
    
    if (!owner || !repo || !path) {
      res.status(400).json({ error: 'Missing required parameters: owner, repo, path' });
      return;
    }

    const file = await fetchRepositoryFile(owner, repo, path, ref as string | undefined);
    res.status(200).json(file);
  } catch (error: any) {
    console.error('[GitHub Controller] getRepositoryFile error:', error);
    const status = error.message.includes('not found') ? 404 : 500;
    res.status(status).json({ error: error.message });
  }
};

export const getPullRequestDiff = async (req: Request, res: Response): Promise<void> => {
  try {
    const { owner, repo, pullNumber } = req.params;
    
    if (!owner || !repo || !pullNumber) {
      res.status(400).json({ error: 'Missing required parameters: owner, repo, pullNumber' });
      return;
    }

    const diff = await fetchPullRequestDiff(owner, repo, parseInt(pullNumber, 10));
    res.status(200).send(diff); // Sending diff as plain text
  } catch (error: any) {
    console.error('[GitHub Controller] getPullRequestDiff error:', error);
    const status = error.message.includes('not found') ? 404 : 500;
    res.status(status).json({ error: error.message });
  }
};

export const getRepositoryIssues = async (req: Request, res: Response): Promise<void> => {
  try {
    const { owner, repo } = req.params;
    
    if (!owner || !repo) {
      res.status(400).json({ error: 'Missing required parameters: owner, repo' });
      return;
    }

    const issues = await listRepositoryIssues(owner, repo);
    res.status(200).json(issues);
  } catch (error: any) {
    console.error('[GitHub Controller] getRepositoryIssues error:', error);
    res.status(500).json({ error: error.message });
  }
};

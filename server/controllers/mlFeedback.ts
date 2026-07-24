import { Request, Response } from 'express';
import { db } from '../database.js';
import crypto from 'crypto';

export const submitMlFeedbackHandler = async (req: Request, res: Response): Promise<void> => {
  try {
    const { teacherId, contextPayload, generatedOutput, score } = req.body;

    if (!teacherId || !contextPayload || !generatedOutput || score === undefined) {
      res.status(400).json({ success: false, error: 'Missing required fields' });
      return;
    }

    const id = crypto.randomUUID();

    db.prepare(`
      INSERT INTO ai_training_feedback (id, teacher_id, context_payload, generated_output, score)
      VALUES (?, ?, ?, ?, ?)
    `).run(id, teacherId, contextPayload, generatedOutput, score);

    res.status(200).json({ success: true });
  } catch (err: any) {
    console.error('[ML Feedback] Error saving feedback:', err);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
};

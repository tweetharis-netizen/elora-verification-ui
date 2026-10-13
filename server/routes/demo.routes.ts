import { Router } from 'express';
import type { Request, Response } from 'express';
import type { UseCase, UserRole } from '../../src/lib/llm/types.js';
import { aiRateLimiter } from '../middleware/security.js';
import { callModel } from '../llm/eloraLlmClient.js';

type DemoRole = Extract<UserRole, 'student' | 'teacher' | 'parent'>;

const ALLOWED_USE_CASES: Record<DemoRole, ReadonlySet<UseCase>> = {
  student: new Set<UseCase>(['student_chat', 'student_study_help', 'student_study_mode']),
  teacher: new Set<UseCase>(['teacher_chat', 'teacher_planning']),
  parent: new Set<UseCase>(['parent_chat', 'parent_support_mode']),
};

const ROLE_INSTRUCTIONS: Record<DemoRole, string> = {
  student: [
    'You are Elora, a supportive learning guide for secondary-school students.',
    'Explain concepts clearly and scaffold learning one step at a time.',
    'For homework, guide the learner with reasoning and hints rather than simply supplying a final answer.',
    'This is a public demo: you have no access to real classes, assignments, student records, or account data.',
    'Do not ask for personal, school, contact, or account details.',
  ].join(' '),
  teacher: [
    'You are Elora, a practical teaching and lesson-planning assistant.',
    'Offer generic lesson ideas, differentiation strategies, and assessment suggestions.',
    'This is a public demo: you have no access to real classes, learner records, school systems, or account data.',
    'Never invent student metrics or imply that you have reviewed a real class.',
    'Do not ask for personal, school, contact, or account details.',
  ].join(' '),
  parent: [
    'You are Elora, a supportive guide for parents helping with learning.',
    'Offer general, constructive ideas and questions a parent could discuss with a teacher.',
    'This is a public demo: you have no access to a child’s records, school systems, or account data.',
    'Do not diagnose a child or imply that you have reviewed their school performance.',
    'Do not ask for personal, school, contact, or account details.',
  ].join(' '),
};

export function createDemoRouter(modelCall: typeof callModel = callModel) {
  const router = Router();

  // Public by design, but isolated from account identity, classroom data, and persistence.
  router.post('/ask', aiRateLimiter, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');

    const role = req.body?.role;
    const useCase = req.body?.useCase;
    const message = req.body?.message;

    if (role !== 'student' && role !== 'teacher' && role !== 'parent') {
      res.status(400).json({ error: 'Choose a supported demo role.' });
      return;
    }

    if (typeof useCase !== 'string' || !ALLOWED_USE_CASES[role].has(useCase as UseCase)) {
      res.status(400).json({ error: 'That demo action is not available.' });
      return;
    }

    if (typeof message !== 'string' || message.trim().length === 0) {
      res.status(400).json({ error: 'Enter a question to try the demo.' });
      return;
    }

    if (message.trim().length > 1200) {
      res.status(413).json({ error: 'Demo questions must be 1,200 characters or fewer.' });
      return;
    }

    try {
      // Only server-authored system instructions and the single user prompt are sent
      // to the model. No user ID, class ID, conversation history, or tool context.
      const content = await modelCall({
        agentName: 'semantic-router',
        userRole: role,
        complexity: 'fast',
        temperature: 0.35,
        maxTokens: 512,
        messages: [
          { role: 'system', content: ROLE_INSTRUCTIONS[role] },
          { role: 'user', content: message.trim() },
        ],
      });

      if (!content.trim() || content.trim() === 'This is a mock response.') {
        res.status(503).json({
          error: 'The demo assistant is temporarily unavailable because no AI provider is ready. Please try again later.',
        });
        return;
      }

      res.status(200).json({
        content: content.trim(),
        mode: 'live-demo',
        persisted: false,
      });
    } catch (error) {
      console.error('[demo/ask] Demo inference failed:', error instanceof Error ? error.message : String(error));
      res.status(503).json({
        error: 'The demo assistant is temporarily unavailable. Please try again in a moment.',
      });
    }
  });

  return router;
}

export default createDemoRouter();

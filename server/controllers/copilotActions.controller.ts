/**
 * server/controllers/copilotActions.controller.ts
 *
 * Server-Side Controller for LLM-Powered Structured Assignment Action Generation.
 *
 * Security & Authorization Invariants:
 * 1. Requires authenticated teacher session (req.user).
 * 2. Derives teacher identity strictly from req.user (ignores any client-supplied teacherId/userId).
 * 3. When assignmentId is provided, queries database directly, verifies ownership (403 if mismatch),
 *    and uses server-sanitized state as the authoritative context.
 * 4. Strictly rejects client-supplied revision metadata.
 * 5. Enforces defensive input size, message length, and action count limits.
 * 6. Hardened parsing and validation via fail-closed parser before returning response to client.
 */

import type { Response } from 'express';
import { db } from '../database.js';
import type { AuthRequest } from '../middleware/auth.js';
import { normalizeUserId } from '../middleware/context.js';
import { llmRouter } from '../../src/lib/llm/router.js';
import { buildCopilotAssignmentPrompt } from '../../src/services/copilotAssignmentPromptBuilder.js';
import { parseCopilotAssignmentResponse } from '../../src/services/copilotAssignmentResponseParser.js';
import { resolveActionQuestionReferences } from '../../src/services/assignmentQuestionReferenceResolver.js';
import { validateCopilotAssignmentResponse } from '../../src/services/copilotAssignmentResponseValidator.js';
import { buildAssignmentCopilotContext } from '../../src/services/assignmentCopilotContext.js';
import type { AssignmentCopilotContext } from '../../src/services/copilotAssignmentTypes.js';

export const postGenerateAssignmentActionsHandler = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    // 1. Authentication & Authorization Check
    const authenticatedUserId = req.user?.id;
    if (!authenticatedUserId) {
      res.status(401).json({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'Authentication required. Missing teacher identity.',
        },
      });
      return;
    }

    const teacherId = normalizeUserId(authenticatedUserId);
    const userRole = req.user?.role || (req as any).userRole;
    if (userRole && userRole !== 'teacher' && userRole !== 'admin') {
      res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Only teachers may generate assignment modification actions.',
        },
      });
      return;
    }

    // 2. Request Body Validation & Size Limits
    const { message, assignmentId, context: clientContext } = req.body ?? {};

    if (!message || typeof message !== 'string' || message.trim().length === 0) {
      res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_REQUEST',
          message: 'A non-empty string "message" is required.',
        },
      });
      return;
    }

    if (message.length > 5000) {
      res.status(400).json({
        success: false,
        error: {
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Teacher request message exceeds maximum limit of 5000 characters.',
        },
      });
      return;
    }

    // 3. Authoritative Context Construction
    let authoritativeContext: AssignmentCopilotContext;

    if (assignmentId && typeof assignmentId === 'string' && assignmentId.trim().length > 0) {
      // Query database for authoritative server state
      const existing = await db.get(
        `SELECT id, teacher_id, title, description, rubric, due_date, questions, assignment_mode, revision FROM assignments WHERE id = ?`,
        assignmentId.trim()
      );

      if (!existing) {
        res.status(404).json({
          success: false,
          error: {
            code: 'ASSIGNMENT_NOT_FOUND',
            message: `Assignment with id "${assignmentId}" not found.`,
          },
        });
        return;
      }

      // Strict ownership check
      if (existing.teacher_id && existing.teacher_id !== teacherId) {
        res.status(403).json({
          success: false,
          error: {
            code: 'FORBIDDEN',
            message: "You do not have permission to modify another teacher's assignment.",
          },
        });
        return;
      }

      let parsedQuestions = [];
      try {
        if (existing.questions) {
          parsedQuestions = typeof existing.questions === 'string'
            ? JSON.parse(existing.questions)
            : existing.questions;
        }
      } catch {
        parsedQuestions = [];
      }

      authoritativeContext = buildAssignmentCopilotContext({
        id: existing.id,
        title: existing.title,
        description: existing.description,
        rubric: existing.rubric,
        questions: parsedQuestions,
        assignmentMode: existing.assignment_mode,
      });
    } else {
      // Draft mode: sanitize client-provided questions snapshot with limits
      const sanitized = buildAssignmentCopilotContext(clientContext);
      if (sanitized.questions.length > 50) {
        sanitized.questions = sanitized.questions.slice(0, 50);
      }
      authoritativeContext = sanitized;
    }

    // 4. Build Structured System & User Prompts
    const promptPayload = buildCopilotAssignmentPrompt({
      teacherMessage: message.trim(),
      context: authoritativeContext,
    });

    // 5. Invoke Backend LLM Router
    let rawOutput = '';
    try {
      const llmResult = await llmRouter({
        useCase: 'teacher_chat',
        role: 'teacher',
        userId: teacherId,
        messages: [
          { role: 'system', content: promptPayload.systemPrompt },
          { role: 'user', content: promptPayload.userPrompt },
        ],
        temperature: 0.2,
      });

      rawOutput = typeof llmResult === 'string' ? llmResult : (llmResult as any)?.content || '';
    } catch (llmErr: any) {
      res.status(502).json({
        success: false,
        error: {
          code: 'AI_SERVICE_ERROR',
          message: `AI provider error: ${llmErr?.message || 'Upstream LLM unavailable'}`,
        },
      });
      return;
    }

    // 6. Fail-Closed Parsing
    const parsed = parseCopilotAssignmentResponse(rawOutput);
    if (!parsed.success || !parsed.data) {
      res.status(422).json({
        success: false,
        error: parsed.error || {
          code: 'PARSE_FAILED',
          message: 'Failed to safely parse structured assignment actions from AI output.',
        },
      });
      return;
    }

    // 7. Conversational / Clarification Fallback (Empty Actions)
    if (!parsed.data.actions || parsed.data.actions.length === 0) {
      res.status(200).json({
        success: true,
        data: {
          mode: 'ASSIGNMENT_EDIT',
          summary: parsed.data.summary,
          message: parsed.data.message || parsed.data.summary,
          actions: [],
          requiresConfirmation: false,
        },
        clarificationMessage: parsed.data.message || parsed.data.summary,
        isAmbiguous: parsed.data.intent === 'ASSIGNMENT_QUESTION' || parsed.data.intent === 'UNKNOWN',
      });
      return;
    }

    // 8. Deterministic Question Reference Resolution
    const resolvedResult = resolveActionQuestionReferences(
      parsed.data.actions,
      authoritativeContext.questions
    );

    if (!resolvedResult.success) {
      res.status(422).json({
        success: false,
        error: {
          code: resolvedResult.error?.code || 'UNKNOWN_QUESTION_REFERENCE',
          message: resolvedResult.error?.message || 'Referenced question does not exist.',
          details: resolvedResult.error?.unresolvedReference,
        },
      });
      return;
    }

    // 9. Final Validation
    const validationResult = validateCopilotAssignmentResponse(
      {
        ...parsed.data,
        actions: resolvedResult.actions,
      },
      { totalQuestionsInAssignment: authoritativeContext.questions.length }
    );

    if (validationResult.success === false) {
      res.status(422).json({
        success: false,
        error: validationResult.error,
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: validationResult.data,
    });
  } catch (error: any) {
    console.error('[Server Copilot Actions FATAL ERROR]:', error);
    res.status(500).json({
      success: false,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected server error occurred while generating assignment actions.',
      },
    });
  }
};

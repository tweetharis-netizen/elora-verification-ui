/**
 * src/services/copilotAssignmentActionGenerationService.ts
 *
 * Structured Assignment Action Generation Service for Copilot.
 * Connects teacher natural language requests to structured AssignmentActions.
 *
 * Responsibilities:
 * 1. Sanitizes inputs and validates context snapshot.
 * 2. Constructs strict JSON prompt using copilotAssignmentPromptBuilder.
 * 3. Invokes Copilot / LLM endpoint with abort signal support.
 * 4. Parses raw LLM response using copilotAssignmentResponseParser (fail-closed, prototype pollution safe).
 * 5. Resolves ordinal question references via assignmentQuestionReferenceResolver.
 * 6. Validates actions via copilotAssignmentResponseValidator.
 * 7. Returns strongly-typed result without leaking raw model text or mutating state.
 */

import type { AssignmentCopilotContext, CopilotAssignmentEditResponse, CopilotGoal } from './copilotAssignmentTypes';
import type { CopilotConversationMemory } from './copilotConversationMemory';
import { buildCopilotAssignmentPrompt } from './copilotAssignmentPromptBuilder';
import { parseCopilotAssignmentResponse } from './copilotAssignmentResponseParser';
import { resolveActionQuestionReferences } from './assignmentQuestionReferenceResolver';
import { runActionFirewall } from './copilotActionFirewall';
import { validateCopilotAssignmentResponse } from './copilotAssignmentResponseValidator';
import { callEloraCopilot } from '../lib/api/eloraCopilotClient';

export interface GenerateAssignmentActionsInput {
  message: string;
  context: AssignmentCopilotContext;
  assignmentId?: string | null;
  signal?: AbortSignal;
  /** Optional: NLU resolver interpretation to surface in the proposal and pass to the prompt */
  nluInterpretation?: string;
  /** Optional: 1-based position of the question the teacher is currently working with */
  activeQuestionPosition?: number | null;
  /** Optional: multi-turn conversation memory */
  conversationMemory?: CopilotConversationMemory | null;
  /** Optional: structured goal resolved by NLU */
  resolvedGoal?: CopilotGoal | null;
  /** Optional: confidence score from NLU */
  nluConfidence?: 'high' | 'medium' | 'low';
  customLlmCaller?: (payload: { systemPrompt: string; userPrompt: string; signal?: AbortSignal }) => Promise<string>;
}

export interface GenerateAssignmentActionsResult {
  success: boolean;
  response?: CopilotAssignmentEditResponse;
  clarificationMessage?: string;
  isAmbiguous?: boolean;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
}

/**
 * Generates structured assignment actions from a teacher's natural language request.
 */
export async function generateAssignmentActions(
  input: GenerateAssignmentActionsInput
): Promise<GenerateAssignmentActionsResult> {
  const {
    message,
    context,
    signal,
    customLlmCaller,
    nluInterpretation,
    activeQuestionPosition,
    conversationMemory,
    resolvedGoal,
    nluConfidence,
  } = input;

  if (!message || typeof message !== 'string' || message.trim().length === 0) {
    return {
      success: false,
      error: {
        code: 'EMPTY_MESSAGE',
        message: 'Teacher request message must be a non-empty string.',
      },
    };
  }

  if (!context || typeof context !== 'object' || !Array.isArray(context.questions)) {
    return {
      success: false,
      error: {
        code: 'INVALID_CONTEXT',
        message: 'A valid AssignmentCopilotContext is required.',
      },
    };
  }

  // 0. Defensive Semantic Firewall (No LLM call)
  const cleanMsg = message.trim().toLowerCase();
  const isGibberish = cleanMsg.length < 3 || /^(asdf|test|blah|wtf)/i.test(cleanMsg) || /^[^a-zA-Z0-9]+$/.test(cleanMsg);
  if (isGibberish) {
    return {
      success: true,
      clarificationMessage: 'I didn\'t quite catch that. Could you please clarify what you\'d like to do with the assignment?',
      isAmbiguous: true,
      response: {
        mode: 'ASSIGNMENT_EDIT',
        summary: 'Clarification needed',
        message: 'I didn\'t quite catch that. Could you please clarify what you\'d like to do with the assignment?',
        actions: [],
        requiresConfirmation: false,
      }
    };
  }

  if (nluConfidence === 'low') {
    return {
      success: true,
      clarificationMessage: 'I wasn\'t quite sure what you meant. Could you clarify what you\'d like to change?',
      isAmbiguous: true,
      response: {
        mode: 'ASSIGNMENT_EDIT',
        summary: 'Clarification needed',
        message: 'I wasn\'t quite sure what you meant. Could you clarify what you\'d like to change?',
        interpretation: nluInterpretation,
        actions: [],
        requiresConfirmation: false,
      }
    };
  }

  // 1. Build prompt payload (with NLU context, memory, and resolved goal if available)
  const { systemPrompt, userPrompt } = buildCopilotAssignmentPrompt({
    teacherMessage: message.trim(),
    context,
    nluInterpretation,
    activeQuestionPosition,
    conversationMemory,
    resolvedGoal,
  });

  // 2. Call LLM
  let rawResponse = '';
  try {
    if (customLlmCaller) {
      rawResponse = await customLlmCaller({ systemPrompt, userPrompt, signal });
    } else {
      rawResponse = await callEloraCopilot({
        role: 'teacher',
        useCase: 'teacher_chat',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        signal,
      });
    }
  } catch (llmErr: any) {
    if (llmErr?.name === 'AbortError' || signal?.aborted) {
      return {
        success: false,
        error: {
          code: 'ABORTED',
          message: 'Assignment action generation was cancelled.',
        },
      };
    }

    return {
      success: false,
      error: {
        code: 'LLM_ERROR',
        message: `AI service request failed: ${llmErr?.message || 'Unknown network error'}`,
      },
    };
  }

  // 3. Safe, fail-closed parse of raw response
  const parseResult = parseCopilotAssignmentResponse(rawResponse);
  if (!parseResult.success || !parseResult.data) {
    return {
      success: false,
      error: parseResult.error || {
        code: 'PARSE_FAILED',
        message: 'Could not safely parse structured assignment actions from AI output.',
      },
    };
  }

  const parsedData = parseResult.data;

  // 4. Handle conversational / clarification replies (e.g. empty actions)
  if (!parsedData.actions || parsedData.actions.length === 0) {
    return {
      success: true,
      response: {
        mode: 'ASSIGNMENT_EDIT',
        summary: parsedData.summary || 'I need a bit more detail before modifying the assignment.',
        message: parsedData.message || parsedData.summary || 'I need a bit more detail before modifying the assignment.',
        interpretation: nluInterpretation || parsedData.interpretation,
        actions: [],
        requiresConfirmation: false,
      },
      clarificationMessage: parsedData.message || parsedData.summary,
      isAmbiguous: parsedData.intent === 'ASSIGNMENT_QUESTION' || parsedData.intent === 'UNKNOWN',
    };
  }

  // 4b. Auto-bind pronoun targets if actions lack questionId but resolvedGoal has target
  if (resolvedGoal?.targetQuestionIds && resolvedGoal.targetQuestionIds.length > 0) {
    const singleTargetId = resolvedGoal.targetQuestionIds[0];
    for (const act of parsedData.actions) {
      if (
        (act.type === 'UPDATE_QUESTION' || act.type === 'REPLACE_QUESTION' || act.type === 'DELETE_QUESTION') &&
        (!act.questionId || act.questionId === 'it' || act.questionId === 'that' || act.questionId === 'current')
      ) {
        act.questionId = singleTargetId;
      }
    }
  }

  // 5. Deterministically resolve question references & ordinals
  const resolvedResult = resolveActionQuestionReferences(parsedData.actions, context.questions);
  if (!resolvedResult.success) {
    return {
      success: false,
      error: {
        code: resolvedResult.error?.code || 'UNKNOWN_QUESTION_REFERENCE',
        message: resolvedResult.error?.message || 'Proposed actions reference a question ID that does not exist in this assignment.',
        details: resolvedResult.error?.unresolvedReference,
      },
    };
  }

  // 5.5 Validate resolved response BEFORE Action Firewall
  const validationResult = validateCopilotAssignmentResponse(
    {
      ...parsedData,
      actions: resolvedResult.actions,
    },
    { totalQuestionsInAssignment: context.questions.length }
  );

  if (validationResult.success === false) {
    return {
      success: false,
      error: {
        code: validationResult.error.code,
        message: validationResult.error.message,
        details: validationResult.error.details,
      },
    };
  }

  // 6. Run Action Firewall (Semantic Safety Layer)
  const firewallResult = runActionFirewall({
    actions: resolvedResult.actions,
    questions: context.questions,
    resolvedGoal,
  });

  if (firewallResult.pass === false) {
    return {
      success: false,
      error: {
        code: firewallResult.code,
        message: firewallResult.reason,
      },
    };
  }

  return {
    success: true,
    response: {
      ...validationResult.data,
      // Carry forward the NLU interpretation for display in the proposal UI
      interpretation: nluInterpretation || validationResult.data.interpretation,
    },
  };
}

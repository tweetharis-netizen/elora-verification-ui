/**
 * src/services/assignmentQuestionReferenceResolver.ts
 *
 * Deterministic Question Reference Resolver for Assignment Copilot.
 * Converts natural language, ordinal, and informal question references into
 * authoritative, stable question IDs before reaching the Assignment Action Engine.
 *
 * Guarantees:
 * 1. Resolves ordinals ("question 2", "q2", "the second question", "the last question").
 * 2. Resolves question index strings ("2", "question-2", "Q3") produced by LLMs.
 * 3. Resolves range selections ("questions 2 through 4") and categorical filters ("all multiple choice").
 * 4. Fails safely and deterministically if a target reference is ambiguous or nonexistent.
 * 5. Strictly immutable: does not modify input questions or action objects.
 */

import type { GeneratedQuestion } from './assignmentGenerator';
import type { AssignmentAction } from './assignmentActionTypes';

export interface ResolvedQuestionTarget {
  questionId: string;
  index: number;
  question: GeneratedQuestion;
}

export interface ResolveActionsResult {
  success: boolean;
  actions: AssignmentAction[];
  error?: {
    code: string;
    message: string;
    unresolvedReference?: string;
  };
}

const ORDINAL_WORDS: Record<string, number> = {
  first: 0,
  '1st': 0,
  second: 1,
  '2nd': 1,
  third: 2,
  '3rd': 2,
  fourth: 3,
  '4th': 3,
  fifth: 4,
  '5th': 4,
  sixth: 5,
  '6th': 5,
  seventh: 6,
  '7th': 6,
  eighth: 7,
  '8th': 7,
  ninth: 8,
  '9th': 8,
  tenth: 9,
  '10th': 9,
};

/**
 * Resolves a natural language query or informal question reference string to an authoritative question ID.
 *
 * Examples:
 * - "q_123" (exact ID match) -> "q_123"
 * - "question 2" or "q2" or "2" -> ID of 2nd question (index 1)
 * - "the last question" -> ID of last question
 * - "the first question" -> ID of 1st question
 */
export function resolveQuestionReference(
  reference: string,
  questions: GeneratedQuestion[]
): ResolvedQuestionTarget | null {
  if (!reference || typeof reference !== 'string' || !Array.isArray(questions) || questions.length === 0) {
    return null;
  }

  const trimmed = reference.trim();
  const lower = trimmed.toLowerCase();

  // 1. Direct ID match
  const directIdx = questions.findIndex((q) => q && q.id === trimmed);
  if (directIdx !== -1) {
    return {
      questionId: questions[directIdx].id,
      index: directIdx,
      question: questions[directIdx],
    };
  }

  // Also check case-insensitive direct ID match
  const directLowerIdx = questions.findIndex((q) => q && String(q.id).toLowerCase() === lower);
  if (directLowerIdx !== -1) {
    return {
      questionId: questions[directLowerIdx].id,
      index: directLowerIdx,
      question: questions[directLowerIdx],
    };
  }

  // 2. "Last" / "Final" question
  if (
    lower === 'last' ||
    lower === 'final' ||
    lower === 'the last question' ||
    lower === 'the final question' ||
    lower === 'last question' ||
    lower === 'final question'
  ) {
    const lastIdx = questions.length - 1;
    return {
      questionId: questions[lastIdx].id,
      index: lastIdx,
      question: questions[lastIdx],
    };
  }

  // 3. "Penultimate" / "Second to last" question
  if (
    lower === 'penultimate' ||
    lower === 'second to last' ||
    lower === 'second to last question' ||
    lower === 'the second to last question'
  ) {
    if (questions.length >= 2) {
      const penIdx = questions.length - 2;
      return {
        questionId: questions[penIdx].id,
        index: penIdx,
        question: questions[penIdx],
      };
    }
  }

  // 4. Ordinal word matches ("first", "second", "third", etc.)
  for (const [word, idx] of Object.entries(ORDINAL_WORDS)) {
    const pattern = new RegExp(`^(the\\s+)?${word}(\\s+question)?$`, 'i');
    if (pattern.test(lower)) {
      if (idx >= 0 && idx < questions.length) {
        return {
          questionId: questions[idx].id,
          index: idx,
          question: questions[idx],
        };
      }
    }
  }

  // 5. Numeric index patterns: "2", "question 2", "question-2", "q2", "q-2", "question #2", "#2"
  const numericMatch = lower.match(/^(?:question[\s_-]*|q[\s_-]*|#\s*)?(\d+)$/i);
  if (numericMatch) {
    const num = parseInt(numericMatch[1], 10);
    const zeroBasedIdx = num - 1;
    if (zeroBasedIdx >= 0 && zeroBasedIdx < questions.length) {
      return {
        questionId: questions[zeroBasedIdx].id,
        index: zeroBasedIdx,
        question: questions[zeroBasedIdx],
      };
    }
  }

  return null;
}

/**
 * Extracts question targets from natural language phrases (such as "make question 2 harder").
 */
export function extractQuestionReferencesFromText(
  text: string,
  questions: GeneratedQuestion[]
): ResolvedQuestionTarget[] {
  if (!text || typeof text !== 'string' || !Array.isArray(questions) || questions.length === 0) {
    return [];
  }

  const targets: ResolvedQuestionTarget[] = [];
  const addedIds = new Set<string>();

  // Helper to safely add
  const addTarget = (target: ResolvedQuestionTarget | null) => {
    if (target && !addedIds.has(target.questionId)) {
      targets.push(target);
      addedIds.add(target.questionId);
    }
  };

  // Check for "questions X through Y" or "questions X to Y" or "questions X-Y"
  const rangeMatch = text.match(/\bquestions?\s+(\d+)\s*(?:to|through|-)\s*(\d+)\b/i);
  if (rangeMatch) {
    const start = parseInt(rangeMatch[1], 10);
    const end = parseInt(rangeMatch[2], 10);
    const min = Math.min(start, end);
    const max = Math.max(start, end);

    for (let i = min; i <= max; i++) {
      const idx = i - 1;
      if (idx >= 0 && idx < questions.length) {
        addTarget({
          questionId: questions[idx].id,
          index: idx,
          question: questions[idx],
        });
      }
    }
  }

  // Check for "all multiple choice questions" / "all mcqs"
  if (/\ball\s+(?:multiple\s*choice|mcq|mcqs)\s*(?:questions?)?\b/i.test(text)) {
    questions.forEach((q, idx) => {
      const isMcq = q.type === 'multiple_choice' || q.type === 'mcq' || (Array.isArray(q.options) && q.options.length > 0);
      if (isMcq) {
        addTarget({ questionId: q.id, index: idx, question: q });
      }
    });
  }

  // Check for "all open ended questions" / "all short answer questions"
  if (/\ball\s+(?:open\s*ended|short\s*answer|free\s*response)\s*(?:questions?)?\b/i.test(text)) {
    questions.forEach((q, idx) => {
      const isMcq = q.type === 'multiple_choice' || q.type === 'mcq' || (Array.isArray(q.options) && q.options.length > 0);
      if (!isMcq) {
        addTarget({ questionId: q.id, index: idx, question: q });
      }
    });
  }

  // Check for "all questions"
  if (/\ball\s+questions\b/i.test(text) && !/\ball\s+(?:multiple\s*choice|mcq|open\s*ended)/i.test(text)) {
    questions.forEach((q, idx) => {
      addTarget({ questionId: q.id, index: idx, question: q });
    });
  }

  // Individual ordinal mentions: "question 2", "q3", "#1"
  const singleRegex = /\b(?:question|q|#)\s*(\d+)\b/gi;
  let match: RegExpExecArray | null;
  while ((match = singleRegex.exec(text)) !== null) {
    const num = parseInt(match[1], 10);
    const idx = num - 1;
    if (idx >= 0 && idx < questions.length) {
      addTarget({ questionId: questions[idx].id, index: idx, question: questions[idx] });
    }
  }

  // Ordinal word mentions: "the second question", "the last question"
  if (/\b(?:the\s+)?last\s+question\b/i.test(text) || /\bfinal\s+question\b/i.test(text)) {
    addTarget(resolveQuestionReference('last', questions));
  }

  for (const [word] of Object.entries(ORDINAL_WORDS)) {
    const regex = new RegExp(`\\b(?:the\\s+)?${word}\\s+question\\b`, 'i');
    if (regex.test(text)) {
      addTarget(resolveQuestionReference(word, questions));
    }
  }

  return targets;
}

/**
 * Validates and normalizes question IDs within structured AssignmentAction payloads.
 * If the model output informal references like "question-2" or "2", this resolver
 * deterministically maps them to the authoritative question ID in current assignment state.
 */
export function resolveActionQuestionReferences(
  actions: AssignmentAction[],
  questions: GeneratedQuestion[]
): ResolveActionsResult {
  if (!Array.isArray(actions)) {
    return {
      success: false,
      actions: [],
      error: {
        code: 'INVALID_ACTIONS_ARRAY',
        message: 'Actions must be a valid array.',
      },
    };
  }

  const existingIds = new Set(questions.map((q) => q.id));
  const resolvedActions: AssignmentAction[] = [];

  for (let i = 0; i < actions.length; i++) {
    const action = actions[i];
    if (!action || typeof action !== 'object') {
      return {
        success: false,
        actions: [],
        error: {
          code: 'MALFORMED_ACTION',
          message: `Action at index ${i} is not a valid object.`,
        },
      };
    }

    switch (action.type) {
      case 'UPDATE_QUESTION':
      case 'REPLACE_QUESTION':
      case 'DELETE_QUESTION': {
        const rawQId = String(action.questionId || '').trim();
        if (!rawQId) {
          return {
            success: false,
            actions: [],
            error: {
              code: 'MISSING_QUESTION_ID',
              message: `Action ${action.type} at index ${i} requires a questionId.`,
            },
          };
        }

        // Try exact match first
        if (existingIds.has(rawQId)) {
          resolvedActions.push(action);
          break;
        }

        // Try ordinal or fuzzy resolution
        const resolved = resolveQuestionReference(rawQId, questions);
        if (resolved && existingIds.has(resolved.questionId)) {
          // Clone action with authoritative ID
          resolvedActions.push({
            ...action,
            questionId: resolved.questionId,
          } as AssignmentAction);
          break;
        }

        return {
          success: false,
          actions: [],
          error: {
            code: 'QUESTION_NOT_FOUND',
            message: `Question reference "${rawQId}" at action index ${i} could not be resolved to any existing question in this assignment.`,
            unresolvedReference: rawQId,
          },
        };
      }

      case 'REORDER_QUESTIONS': {
        if (!Array.isArray(action.questionIds)) {
          return {
            success: false,
            actions: [],
            error: {
              code: 'INVALID_REORDER',
              message: `REORDER_QUESTIONS at index ${i} requires a questionIds array.`,
            },
          };
        }

        const resolvedIds: string[] = [];
        for (const rawId of action.questionIds) {
          const trimmed = String(rawId || '').trim();
          if (existingIds.has(trimmed)) {
            resolvedIds.push(trimmed);
            continue;
          }

          const resolved = resolveQuestionReference(trimmed, questions);
          if (resolved && existingIds.has(resolved.questionId)) {
            resolvedIds.push(resolved.questionId);
            continue;
          }

          return {
            success: false,
            actions: [],
            error: {
              code: 'UNKNOWN_QUESTION_ID',
              message: `Question reference "${trimmed}" in reorder list at action index ${i} does not exist in assignment.`,
              unresolvedReference: trimmed,
            },
          };
        }

        resolvedActions.push({
          ...action,
          questionIds: resolvedIds,
        });
        break;
      }

      case 'ADD_QUESTION':
      case 'UPDATE_ASSIGNMENT_METADATA':
      case 'UPDATE_RUBRIC':
      default: {
        resolvedActions.push(action);
        break;
      }
    }
  }

  return {
    success: true,
    actions: resolvedActions,
  };
}

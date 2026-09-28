/**
 * src/services/assignmentActionEngine.ts
 *
 * Deterministic, pure Assignment Action Engine for the Copilot architecture.
 * Safely applies structured actions to in-memory assignment state without:
 * - Mutating inputs (currentAssignment or action)
 * - Invoking backend database / network APIs
 * - Reading / writing localStorage
 * - Modifying OCC revision numbers, timestamps, IDs, or teacher authorization fields
 * - Duplicating question normalization logic (strictly reuses questionNormalizer)
 */

import {
  normalizeGeneratedQuestion,
  mergeNormalizedQuestion,
  generateQuestionId,
} from '../utils/questionNormalizer';
import type {
  AssignmentAction,
  AssignmentActionResult,
  BatchAssignmentActionResult,
  AssignmentState,
} from './assignmentActionTypes';

/** Explicit whitelist of assignment metadata fields that Copilot actions are permitted to update */
const ALLOWED_METADATA_FIELDS = new Set<string>([
  'title',
  'description',
  'subject',
  'subjectName',
  'level',
  'difficulty',
  'dueDate',
  'learningObjectives',
  'assignmentMode',
  'reward_xp',
  'reward_badge',
  'rewardXp',
  'rewardBadge',
  'topic',
]);

/** Explicit blacklist of critical identity, concurrency, and ownership fields that must never be altered */
const FORBIDDEN_METADATA_FIELDS = new Set<string>([
  'id',
  '_id',
  'revision',
  'expectedRevision',
  'expected_revision',
  'teacherId',
  'teacher_id',
  'userId',
  'user_id',
  'studentId',
  'student_id',
  'createdAt',
  'created_at',
  'updatedAt',
  'updated_at',
  'version',
  'baseRevision',
]);

/**
 * Pure reducer function that applies a single structured AssignmentAction to current assignment state.
 *
 * Invariants:
 * 1. Deep immutability: currentAssignment and action are never mutated.
 * 2. ID stability: Question identity is preserved across updates, replacements, and reorders.
 * 3. Normalization: All added, updated, or replaced questions pass through questionNormalizer.
 * 4. Isolation: OCC revisions, timestamps, ownership, and assignment IDs are preserved.
 * 5. Safe errors: Malformed actions or nonexistent references return controlled failure objects.
 */
export function applyAssignmentAction<T extends AssignmentState = AssignmentState>(
  currentAssignment: T,
  action: AssignmentAction
): AssignmentActionResult<T> {
  // 1. Guard against invalid inputs
  if (currentAssignment == null || typeof currentAssignment !== 'object') {
    return {
      success: false,
      error: {
        code: 'INVALID_ASSIGNMENT',
        message: 'currentAssignment must be a valid non-null object.',
      },
    };
  }

  if (action == null || typeof action !== 'object' || typeof action.type !== 'string') {
    return {
      success: false,
      error: {
        code: 'INVALID_ACTION',
        message: 'Action must be a valid object with a string "type" property.',
      },
    };
  }

  const existingQuestions = Array.isArray(currentAssignment.questions)
    ? currentAssignment.questions
    : [];

  switch (action.type) {
    // ── 1. ADD_QUESTION ──────────────────────────────────────────────────────────
    case 'ADD_QUESTION': {
      if (action.question == null || (typeof action.question !== 'object' && typeof action.question !== 'string')) {
        return {
          success: false,
          error: {
            code: 'INVALID_ACTION',
            message: 'ADD_QUESTION requires a valid question object or definition.',
          },
        };
      }

      // Normalize through existing normalization pipeline
      let normalized = normalizeGeneratedQuestion(action.question);

      // Check for collision with existing questions in this assignment
      const existingIdSet = new Set(existingQuestions.map((q) => q.id));
      const hasIdInInput = typeof action.question === 'object' && action.question !== null && 'id' in action.question && Boolean(action.question.id);

      if (!hasIdInInput || existingIdSet.has(normalized.id)) {
        // If ID was missing or collided with existing question, generate unique ID
        let uniqueId = generateQuestionId();
        while (existingIdSet.has(uniqueId)) {
          uniqueId = generateQuestionId();
        }
        normalized = { ...normalized, id: uniqueId };
      }

      // Safe insertion at index or append
      const newQuestions = [...existingQuestions];
      if (
        typeof action.index === 'number' &&
        Number.isInteger(action.index) &&
        action.index >= 0 &&
        action.index <= existingQuestions.length
      ) {
        newQuestions.splice(action.index, 0, normalized);
      } else {
        newQuestions.push(normalized);
      }

      const updatedAssignment: T = {
        ...currentAssignment,
        questions: newQuestions,
      };

      return {
        success: true,
        assignment: updatedAssignment,
        action,
        changedQuestionIds: [normalized.id],
      };
    }

    // ── 2. UPDATE_QUESTION ───────────────────────────────────────────────────────
    case 'UPDATE_QUESTION': {
      if (!action.questionId || typeof action.questionId !== 'string') {
        return {
          success: false,
          error: {
            code: 'INVALID_ACTION',
            message: 'UPDATE_QUESTION requires a non-empty string questionId.',
          },
        };
      }

      if (action.changes == null || typeof action.changes !== 'object') {
        return {
          success: false,
          error: {
            code: 'INVALID_ACTION',
            message: 'UPDATE_QUESTION requires a valid changes object.',
          },
        };
      }

      const targetIndex = existingQuestions.findIndex((q) => q.id === action.questionId);
      if (targetIndex === -1) {
        return {
          success: false,
          error: {
            code: 'QUESTION_NOT_FOUND',
            message: `Question with id "${action.questionId}" not found in assignment.`,
          },
        };
      }

      const existingQ = existingQuestions[targetIndex];
      // Defensive merge through existing normalization pipeline (strictly preserves existing ID)
      const updatedQ = mergeNormalizedQuestion(existingQ, action.changes);

      const newQuestions = [...existingQuestions];
      newQuestions[targetIndex] = updatedQ;

      const updatedAssignment: T = {
        ...currentAssignment,
        questions: newQuestions,
      };

      return {
        success: true,
        assignment: updatedAssignment,
        action,
        changedQuestionIds: [action.questionId],
      };
    }

    // ── 3. REPLACE_QUESTION ──────────────────────────────────────────────────────
    case 'REPLACE_QUESTION': {
      if (!action.questionId || typeof action.questionId !== 'string') {
        return {
          success: false,
          error: {
            code: 'INVALID_ACTION',
            message: 'REPLACE_QUESTION requires a non-empty string questionId.',
          },
        };
      }

      if (action.question == null || (typeof action.question !== 'object' && typeof action.question !== 'string')) {
        return {
          success: false,
          error: {
            code: 'INVALID_ACTION',
            message: 'REPLACE_QUESTION requires a valid replacement question payload.',
          },
        };
      }

      const targetIndex = existingQuestions.findIndex((q) => q.id === action.questionId);
      if (targetIndex === -1) {
        return {
          success: false,
          error: {
            code: 'QUESTION_NOT_FOUND',
            message: `Question with id "${action.questionId}" not found in assignment.`,
          },
        };
      }

      // Replacement question inherits authoritative existing question ID
      const rawReplacement = typeof action.question === 'object' && action.question !== null
        ? { ...action.question, id: action.questionId }
        : action.question;

      const replacementQ = normalizeGeneratedQuestion(rawReplacement, { id: action.questionId });

      const newQuestions = [...existingQuestions];
      newQuestions[targetIndex] = replacementQ;

      const updatedAssignment: T = {
        ...currentAssignment,
        questions: newQuestions,
      };

      return {
        success: true,
        assignment: updatedAssignment,
        action,
        changedQuestionIds: [action.questionId],
      };
    }

    // ── 4. DELETE_QUESTION ───────────────────────────────────────────────────────
    case 'DELETE_QUESTION': {
      if (!action.questionId || typeof action.questionId !== 'string') {
        return {
          success: false,
          error: {
            code: 'INVALID_ACTION',
            message: 'DELETE_QUESTION requires a non-empty string questionId.',
          },
        };
      }

      const targetIndex = existingQuestions.findIndex((q) => q.id === action.questionId);
      if (targetIndex === -1) {
        return {
          success: false,
          error: {
            code: 'QUESTION_NOT_FOUND',
            message: `Question with id "${action.questionId}" not found in assignment.`,
          },
        };
      }

      const newQuestions = existingQuestions.filter((q) => q.id !== action.questionId);

      const updatedAssignment: T = {
        ...currentAssignment,
        questions: newQuestions,
      };

      return {
        success: true,
        assignment: updatedAssignment,
        action,
        changedQuestionIds: [action.questionId],
      };
    }

    // ── 5. REORDER_QUESTIONS ─────────────────────────────────────────────────────
    case 'REORDER_QUESTIONS': {
      if (!Array.isArray(action.questionIds)) {
        return {
          success: false,
          error: {
            code: 'INVALID_REORDER',
            message: 'REORDER_QUESTIONS requires an array of question IDs.',
          },
        };
      }

      if (action.questionIds.length !== existingQuestions.length) {
        return {
          success: false,
          error: {
            code: 'INVALID_REORDER',
            message: `Reorder list count (${action.questionIds.length}) does not match existing question count (${existingQuestions.length}).`,
          },
        };
      }

      // Check for duplicate IDs in reorder array
      const idSet = new Set<string>();
      for (const id of action.questionIds) {
        if (typeof id !== 'string' || id.trim().length === 0) {
          return {
            success: false,
            error: {
              code: 'INVALID_REORDER',
              message: 'Question IDs in reorder list must be non-empty strings.',
            },
          };
        }
        if (idSet.has(id)) {
          return {
            success: false,
            error: {
              code: 'DUPLICATE_QUESTION_ID',
              message: `Duplicate question ID "${id}" detected in reorder list.`,
            },
          };
        }
        idSet.add(id);
      }

      // Index existing questions by ID
      const questionMap = new Map(existingQuestions.map((q) => [q.id, q]));

      // Verify all requested IDs exist in current assignment
      for (const id of action.questionIds) {
        if (!questionMap.has(id)) {
          return {
            success: false,
            error: {
              code: 'UNKNOWN_QUESTION_ID',
              message: `Question ID "${id}" in reorder list does not exist in assignment.`,
            },
          };
        }
      }

      // Build reordered questions array
      const newQuestions = action.questionIds.map((id) => questionMap.get(id)!);

      const updatedAssignment: T = {
        ...currentAssignment,
        questions: newQuestions,
      };

      return {
        success: true,
        assignment: updatedAssignment,
        action,
        changedQuestionIds: [...action.questionIds],
      };
    }

    // ── 6. UPDATE_ASSIGNMENT_METADATA ────────────────────────────────────────────
    case 'UPDATE_ASSIGNMENT_METADATA': {
      if (action.changes == null || typeof action.changes !== 'object' || Array.isArray(action.changes)) {
        return {
          success: false,
          error: {
            code: 'INVALID_METADATA_FIELD',
            message: 'UPDATE_ASSIGNMENT_METADATA requires a valid changes object.',
          },
        };
      }

      const keys = Object.keys(action.changes);
      for (const key of keys) {
        if (FORBIDDEN_METADATA_FIELDS.has(key)) {
          return {
            success: false,
            error: {
              code: 'INVALID_METADATA_FIELD',
              message: `Cannot modify immutable, concurrency, or ownership field "${key}".`,
            },
          };
        }
        if (!ALLOWED_METADATA_FIELDS.has(key)) {
          return {
            success: false,
            error: {
              code: 'INVALID_METADATA_FIELD',
              message: `Unrecognized or unauthorized metadata field "${key}".`,
            },
          };
        }
      }

      const updatedAssignment = { ...currentAssignment };
      const changes = action.changes;

      if ('title' in changes) {
        updatedAssignment.title = String(changes.title ?? '');
      }
      if ('description' in changes) {
        updatedAssignment.description = String(changes.description ?? '');
      }
      if ('subject' in changes) {
        updatedAssignment.subject = String(changes.subject ?? '');
        updatedAssignment.subjectName = String(changes.subject ?? '');
      }
      if ('subjectName' in changes) {
        updatedAssignment.subjectName = String(changes.subjectName ?? '');
        if (!('subject' in changes)) {
          updatedAssignment.subject = String(changes.subjectName ?? '');
        }
      }
      if ('level' in changes) {
        updatedAssignment.level = changes.level !== undefined ? String(changes.level) : undefined;
      }
      if ('difficulty' in changes) {
        updatedAssignment.difficulty = changes.difficulty !== undefined ? String(changes.difficulty) : undefined;
      }
      if ('dueDate' in changes) {
        updatedAssignment.dueDate = changes.dueDate !== undefined ? (changes.dueDate as string | null) : null;
      }
      if ('learningObjectives' in changes) {
        updatedAssignment.learningObjectives = Array.isArray(changes.learningObjectives)
          ? [...changes.learningObjectives]
          : [];
      }
      if ('assignmentMode' in changes) {
        updatedAssignment.assignmentMode = changes.assignmentMode;
      }
      if ('reward_xp' in changes) {
        updatedAssignment.reward_xp = typeof changes.reward_xp === 'number' ? changes.reward_xp : undefined;
      }
      if ('reward_badge' in changes) {
        updatedAssignment.reward_badge = changes.reward_badge !== undefined ? String(changes.reward_badge) : undefined;
      }
      if ('rewardXp' in changes) {
        updatedAssignment.rewardXp = typeof changes.rewardXp === 'number' ? changes.rewardXp : undefined;
      }
      if ('rewardBadge' in changes) {
        updatedAssignment.rewardBadge = changes.rewardBadge !== undefined ? String(changes.rewardBadge) : undefined;
      }
      if ('topic' in changes) {
        updatedAssignment.topic = changes.topic !== undefined ? String(changes.topic) : undefined;
      }

      // Guarantee strict preservation of identity, revision, and ownership
      updatedAssignment.id = currentAssignment.id;
      updatedAssignment.revision = currentAssignment.revision;
      updatedAssignment.updatedAt = currentAssignment.updatedAt;
      updatedAssignment.createdAt = currentAssignment.createdAt;
      updatedAssignment.teacherId = currentAssignment.teacherId;
      updatedAssignment.teacher_id = currentAssignment.teacher_id;

      return {
        success: true,
        assignment: updatedAssignment as T,
        action,
      };
    }

    // ── 7. UPDATE_RUBRIC ─────────────────────────────────────────────────────────
    case 'UPDATE_RUBRIC': {
      const updatedAssignment = {
        ...currentAssignment,
        rubric: action.rubric,
      };

      if (typeof action.rubric === 'string') {
        updatedAssignment.rubricCriteria = action.rubric;
      }

      // Guarantee strict preservation of identity, revision, and ownership
      updatedAssignment.id = currentAssignment.id;
      updatedAssignment.revision = currentAssignment.revision;
      updatedAssignment.updatedAt = currentAssignment.updatedAt;
      updatedAssignment.createdAt = currentAssignment.createdAt;
      updatedAssignment.teacherId = currentAssignment.teacherId;
      updatedAssignment.teacher_id = currentAssignment.teacher_id;

      return {
        success: true,
        assignment: updatedAssignment as T,
        action,
      };
    }

    // ── 8. UPDATE_ARTIFACT ───────────────────────────────────────────────────────
    case 'UPDATE_ARTIFACT': {
      if (typeof action.artifactHtml !== 'string') {
        return {
          success: false,
          error: {
            code: 'INVALID_ACTION',
            message: 'UPDATE_ARTIFACT requires a string artifactHtml.',
          },
        };
      }

      const updatedAssignment = {
        ...currentAssignment,
        artifactHtml: action.artifactHtml,
        artifact_html: action.artifactHtml,
      };

      // Guarantee strict preservation of identity, revision, and ownership
      updatedAssignment.id = currentAssignment.id;
      updatedAssignment.revision = currentAssignment.revision;
      updatedAssignment.updatedAt = currentAssignment.updatedAt;
      updatedAssignment.createdAt = currentAssignment.createdAt;
      updatedAssignment.teacherId = currentAssignment.teacherId;
      updatedAssignment.teacher_id = currentAssignment.teacher_id;

      return {
        success: true,
        assignment: updatedAssignment as T,
        action,
      };
    }

    default: {
      const unknownAction = action as { type: string };
      return {
        success: false,
        error: {
          code: 'INVALID_ACTION',
          message: `Unsupported action type: "${unknownAction.type}".`,
        },
      };
    }
  }
}

/**
 * Pure reducer function that applies a batch of AssignmentActions sequentially.
 * Stops on the first failure and returns the error along with count of applied actions.
 */
export function applyAssignmentActions<T extends AssignmentState = AssignmentState>(
  currentAssignment: T,
  actions: AssignmentAction[]
): BatchAssignmentActionResult<T> {
  if (!Array.isArray(actions)) {
    return {
      success: false,
      error: {
        code: 'INVALID_ACTION',
        message: 'Actions parameter must be an array of AssignmentActions.',
      },
      appliedCount: 0,
    };
  }

  let state = currentAssignment;
  const changedIds: string[] = [];
  let lastAction: AssignmentAction | undefined;

  for (let i = 0; i < actions.length; i++) {
    const action = actions[i];
    const result = applyAssignmentAction<T>(state, action);
    if (!result.success) {
      const failure = result as { success: false; error: { code: string; message: string } };
      return {
        success: false,
        error: failure.error,
        appliedCount: i,
      };
    }
    state = result.assignment;
    lastAction = action;
    if (result.changedQuestionIds) {
      changedIds.push(...result.changedQuestionIds);
    }
  }

  return {
    success: true,
    assignment: state,
    action: lastAction || ({ type: 'UPDATE_ASSIGNMENT_METADATA', changes: {} } as AssignmentAction),
    changedQuestionIds: Array.from(new Set(changedIds)),
    appliedCount: actions.length,
  };
}

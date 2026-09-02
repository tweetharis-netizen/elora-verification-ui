/**
 * src/services/copilotAssignmentResponseValidator.ts
 *
 * Runtime schema and security validator for AI-generated assignment edit responses.
 * Guarantees:
 * 1. Mode/intent is strictly "ASSIGNMENT_EDIT".
 * 2. Summary or message is a non-empty descriptive string.
 * 3. Actions is a valid array of recognized AssignmentAction payloads (max 20).
 * 4. Strictly forbids modification or presence of security/concurrency/ownership fields.
 * 5. Flags high-impact deletions (> 3 questions or > 30% of assignment questions).
 * 6. Returns structured failure results for any malformed or unauthorized proposal.
 */

import type {
  AssignmentAction,
  AssignmentActionErrorCode,
} from './assignmentActionTypes';
import type {
  CopilotAssignmentEditResponse,
  CopilotResponseValidationResult,
} from './copilotAssignmentTypes';
import { MAX_ACTIONS_PER_REQUEST, MAX_MESSAGE_LENGTH } from './copilotAssignmentResponseParser';

/** Forbidden identity, security, ownership, and concurrency fields */
const FORBIDDEN_FIELDS = new Set<string>([
  'id',
  '_id',
  'assignmentId',
  'teacherId',
  'teacher_id',
  'userId',
  'user_id',
  'studentId',
  'student_id',
  'revision',
  'expectedRevision',
  'expected_revision',
  'updatedAt',
  'updated_at',
  'createdAt',
  'created_at',
  'version',
  'baseRevision',
]);

/** Supported action type names */
const SUPPORTED_ACTION_TYPES = new Set<string>([
  'ADD_QUESTION',
  'UPDATE_QUESTION',
  'REPLACE_QUESTION',
  'DELETE_QUESTION',
  'REORDER_QUESTIONS',
  'UPDATE_ASSIGNMENT_METADATA',
  'UPDATE_RUBRIC',
]);

export interface ValidationOptions {
  totalQuestionsInAssignment?: number;
}

/**
 * Validates a raw response object from Copilot proposing assignment edits.
 */
export function validateCopilotAssignmentResponse(
  raw: unknown,
  options?: ValidationOptions
): CopilotResponseValidationResult {
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      success: false,
      error: {
        code: 'INVALID_PAYLOAD_STRUCTURE',
        message: 'Copilot response must be a non-null object.',
      },
    };
  }

  const obj = raw as Record<string, unknown>;

  // Check forbidden fields at root
  for (const forbiddenKey of FORBIDDEN_FIELDS) {
    if (forbiddenKey in obj && obj[forbiddenKey] !== undefined) {
      return {
        success: false,
        error: {
          code: 'FORBIDDEN_FIELD_MUTATION',
          message: `Copilot edit response attempts to set forbidden root field "${forbiddenKey}".`,
        },
      };
    }
  }

  // 1. Validate Mode / Intent
  const modeVal = obj.mode || obj.intent;
  if (modeVal !== 'ASSIGNMENT_EDIT') {
    return {
      success: false,
      error: {
        code: 'INVALID_MODE',
        message: `Expected mode to be "ASSIGNMENT_EDIT", received "${String(modeVal)}".`,
      },
    };
  }

  // 2. Validate Summary / Message
  const summaryVal = obj.summary || obj.message;
  if (typeof summaryVal !== 'string' || summaryVal.trim().length === 0) {
    return {
      success: false,
      error: {
        code: 'MISSING_SUMMARY',
        message: 'Copilot edit response must contain a non-empty summary string.',
      },
    };
  }

  if (summaryVal.length > MAX_MESSAGE_LENGTH) {
    return {
      success: false,
      error: {
        code: 'MESSAGE_TOO_LONG',
        message: `Copilot summary exceeds maximum allowed length (${MAX_MESSAGE_LENGTH} characters).`,
      },
    };
  }

  // 3. Validate Actions Array
  if (!Array.isArray(obj.actions) || obj.actions.length === 0) {
    return {
      success: false,
      error: {
        code: 'EMPTY_ACTIONS',
        message: 'Copilot edit response must contain a non-empty "actions" array.',
      },
    };
  }

  if (obj.actions.length > MAX_ACTIONS_PER_REQUEST) {
    return {
      success: false,
      error: {
        code: 'ACTION_COUNT_EXCEEDED',
        message: `Action count (${obj.actions.length}) exceeds maximum limit (${MAX_ACTIONS_PER_REQUEST}).`,
      },
    };
  }

  // 4. Validate Each Action Payload
  const validatedActions: AssignmentAction[] = [];
  let deleteActionCount = 0;

  for (let i = 0; i < obj.actions.length; i++) {
    const rawAction = obj.actions[i];
    if (rawAction == null || typeof rawAction !== 'object' || Array.isArray(rawAction)) {
      return {
        success: false,
        error: {
          code: 'MALFORMED_ACTION',
          message: `Action at index ${i} is not a valid object.`,
        },
      };
    }

    const actionObj = rawAction as Record<string, unknown>;
    const actionType = actionObj.type;

    if (typeof actionType !== 'string' || !SUPPORTED_ACTION_TYPES.has(actionType)) {
      return {
        success: false,
        error: {
          code: 'UNSUPPORTED_ACTION_TYPE',
          message: `Action at index ${i} has unsupported type "${String(actionType)}".`,
        },
      };
    }

    switch (actionType) {
      case 'ADD_QUESTION': {
        if (
          actionObj.question == null ||
          (typeof actionObj.question !== 'object' && typeof actionObj.question !== 'string')
        ) {
          return {
            success: false,
            error: {
              code: 'MALFORMED_ADD_QUESTION',
              message: `ADD_QUESTION at index ${i} requires a valid question object or string.`,
            },
          };
        }
        if (actionObj.index !== undefined && actionObj.index !== null) {
          if (typeof actionObj.index !== 'number' || !Number.isInteger(actionObj.index) || actionObj.index < 0) {
            return {
              success: false,
              error: {
                code: 'INVALID_INDEX',
                message: `ADD_QUESTION at index ${i} has invalid index property.`,
              },
            };
          }
        }
        validatedActions.push(rawAction as AssignmentAction);
        break;
      }

      case 'UPDATE_QUESTION': {
        if (typeof actionObj.questionId !== 'string' || actionObj.questionId.trim().length === 0) {
          return {
            success: false,
            error: {
              code: 'MISSING_QUESTION_ID',
              message: `UPDATE_QUESTION at index ${i} requires a non-empty questionId string.`,
            },
          };
        }
        if (actionObj.changes == null || typeof actionObj.changes !== 'object' || Array.isArray(actionObj.changes)) {
          return {
            success: false,
            error: {
              code: 'MALFORMED_CHANGES',
              message: `UPDATE_QUESTION at index ${i} requires a valid changes object.`,
            },
          };
        }
        // Guard against forbidden fields inside question changes
        const changesObj = actionObj.changes as Record<string, unknown>;
        for (const key of Object.keys(changesObj)) {
          if (FORBIDDEN_FIELDS.has(key)) {
            return {
              success: false,
              error: {
                code: 'FORBIDDEN_FIELD_MUTATION',
                message: `UPDATE_QUESTION at index ${i} attempts to modify forbidden field "${key}".`,
              },
            };
          }
        }
        validatedActions.push(rawAction as AssignmentAction);
        break;
      }

      case 'REPLACE_QUESTION': {
        if (typeof actionObj.questionId !== 'string' || actionObj.questionId.trim().length === 0) {
          return {
            success: false,
            error: {
              code: 'MISSING_QUESTION_ID',
              message: `REPLACE_QUESTION at index ${i} requires a non-empty questionId string.`,
            },
          };
        }
        if (
          actionObj.question == null ||
          (typeof actionObj.question !== 'object' && typeof actionObj.question !== 'string')
        ) {
          return {
            success: false,
            error: {
              code: 'MALFORMED_REPLACE_QUESTION',
              message: `REPLACE_QUESTION at index ${i} requires a valid replacement question payload.`,
            },
          };
        }
        validatedActions.push(rawAction as AssignmentAction);
        break;
      }

      case 'DELETE_QUESTION': {
        if (typeof actionObj.questionId !== 'string' || actionObj.questionId.trim().length === 0) {
          return {
            success: false,
            error: {
              code: 'MISSING_QUESTION_ID',
              message: `DELETE_QUESTION at index ${i} requires a non-empty questionId string.`,
            },
          };
        }
        deleteActionCount++;
        validatedActions.push(rawAction as AssignmentAction);
        break;
      }

      case 'REORDER_QUESTIONS': {
        if (!Array.isArray(actionObj.questionIds) || actionObj.questionIds.length === 0) {
          return {
            success: false,
            error: {
              code: 'MALFORMED_REORDER',
              message: `REORDER_QUESTIONS at index ${i} requires a non-empty questionIds array.`,
            },
          };
        }
        for (const qId of actionObj.questionIds) {
          if (typeof qId !== 'string' || qId.trim().length === 0) {
            return {
              success: false,
              error: {
                code: 'MALFORMED_REORDER',
                message: `REORDER_QUESTIONS at index ${i} contains an invalid or empty question ID.`,
              },
            };
          }
        }
        validatedActions.push(rawAction as AssignmentAction);
        break;
      }

      case 'UPDATE_ASSIGNMENT_METADATA': {
        if (actionObj.changes == null || typeof actionObj.changes !== 'object' || Array.isArray(actionObj.changes)) {
          return {
            success: false,
            error: {
              code: 'MALFORMED_METADATA_CHANGES',
              message: `UPDATE_ASSIGNMENT_METADATA at index ${i} requires a valid changes object.`,
            },
          };
        }
        const metaChanges = actionObj.changes as Record<string, unknown>;
        for (const key of Object.keys(metaChanges)) {
          if (FORBIDDEN_FIELDS.has(key)) {
            return {
              success: false,
              error: {
                code: 'FORBIDDEN_METADATA_MUTATION',
                message: `UPDATE_ASSIGNMENT_METADATA at index ${i} attempts to modify forbidden field "${key}".`,
              },
            };
          }
        }
        validatedActions.push(rawAction as AssignmentAction);
        break;
      }

      case 'UPDATE_RUBRIC': {
        if (actionObj.rubric === undefined) {
          return {
            success: false,
            error: {
              code: 'MALFORMED_RUBRIC',
              message: `UPDATE_RUBRIC at index ${i} requires a defined rubric value.`,
            },
          };
        }
        validatedActions.push(rawAction as AssignmentAction);
        break;
      }
    }
  }

  // Destructive action safeguard: Flag if > 3 deletions or > 30% of assignment questions
  const totalQ = options?.totalQuestionsInAssignment;
  const isHighImpactDeletion =
    deleteActionCount > 3 ||
    (typeof totalQ === 'number' && totalQ > 0 && deleteActionCount / totalQ > 0.3);

  const confidence = typeof obj.confidence === 'number' && Number.isFinite(obj.confidence)
    ? obj.confidence
    : undefined;

  const requiresConfirmation = typeof obj.requiresConfirmation === 'boolean'
    ? obj.requiresConfirmation
    : true;

  const summary = (typeof obj.summary === 'string' && obj.summary.trim()) ||
    (typeof obj.message === 'string' && obj.message.trim()) ||
    'Proposed assignment modifications';

  return {
    success: true,
    data: {
      mode: 'ASSIGNMENT_EDIT',
      summary,
      message: summary,
      actions: validatedActions,
      confidence,
      requiresConfirmation,
      requiresHighImpactConfirmation: isHighImpactDeletion || obj.requiresHighImpactConfirmation === true,
    },
  };
}

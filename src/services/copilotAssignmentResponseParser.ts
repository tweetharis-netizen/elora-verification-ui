/**
 * src/services/copilotAssignmentResponseParser.ts
 *
 * Hardened, fail-closed parser for AI-generated assignment edit responses.
 *
 * Security & Defense Controls:
 * 1. Prototype Pollution Defense: Recursively rejects/strips "__proto__", "constructor", "prototype".
 * 2. Strict Root Type Enforcement: Roots must be non-null, non-array Record objects.
 * 3. Payload & String Length Limits: Enforces MAX_ACTIONS_PER_REQUEST, MAX_MESSAGE_LENGTH, MAX_ACTION_STRING_LENGTH.
 * 4. Forbidden Field Detection: Rejects payloads attempting to mutate id, revision, teacherId, userId, or timestamps.
 * 5. Safe JSON Parsing: Isolates JSON boundaries from LLM markdown fences or ambient text.
 * 6. Fail-closed: Returns structured error results on any violation rather than silently coercing unsafe input.
 */

import type { CopilotAssignmentEditResponse } from './copilotAssignmentTypes';
import type { AssignmentAction } from './assignmentActionTypes';

export const MAX_ACTIONS_PER_REQUEST = 20;
export const MAX_MESSAGE_LENGTH = 5000;
export const MAX_ACTION_STRING_LENGTH = 10000;
export const MAX_TOTAL_RAW_RESPONSE_LENGTH = 100000;

export interface ParsedCopilotResponseResult {
  success: boolean;
  data?: CopilotAssignmentEditResponse & {
    intent?: string;
    message?: string;
  };
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
}

const FORBIDDEN_IDENTITY_KEYS = new Set<string>([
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

const PROTOTYPE_POLLUTION_KEYS = new Set<string>([
  '__proto__',
  'constructor',
  'prototype',
]);

/**
 * Checks an object recursively for prototype pollution keys and oversized strings.
 */
function scanObjectSecurity(obj: unknown, depth = 0): { secure: boolean; reason?: string } {
  if (depth > 20) {
    return { secure: false, reason: 'Payload nesting exceeds maximum permitted depth (20).' };
  }

  if (obj === null || typeof obj !== 'object') {
    if (typeof obj === 'string' && obj.length > MAX_ACTION_STRING_LENGTH) {
      return { secure: false, reason: `String field exceeds maximum length (${MAX_ACTION_STRING_LENGTH} chars).` };
    }
    return { secure: true };
  }

  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) {
      const check = scanObjectSecurity(obj[i], depth + 1);
      if (!check.secure) return check;
    }
    return { secure: true };
  }

  const record = obj as Record<string, unknown>;
  const keys = Object.keys(record);

  for (const key of keys) {
    if (PROTOTYPE_POLLUTION_KEYS.has(key)) {
      return { secure: false, reason: `Prototype pollution key "${key}" detected in payload.` };
    }

    const val = record[key];
    const check = scanObjectSecurity(val, depth + 1);
    if (!check.secure) return check;
  }

  return { secure: true };
}

/**
 * Safely extracts a JSON substring from raw LLM output text.
 */
export function extractJsonFromRawText(rawText: string): string | null {
  if (!rawText || typeof rawText !== 'string') {
    return null;
  }

  const trimmed = rawText.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_TOTAL_RAW_RESPONSE_LENGTH) {
    return null;
  }

  // 1. Try markdown code blocks: ```json ... ``` or ```assignment ... ```
  const codeBlockMatch = trimmed.match(/```(?:json|assignment)?\s*([\s\S]*?)```/i);
  if (codeBlockMatch && codeBlockMatch[1]) {
    const candidate = codeBlockMatch[1].trim();
    if (candidate.startsWith('{') && candidate.endsWith('}')) {
      return candidate;
    }
  }

  // 2. Direct JSON object boundaries
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');

  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.substring(firstBrace, lastBrace + 1).trim();
  }

  return null;
}

/**
 * Parses and hardens a raw LLM response string into a typed CopilotAssignmentEditResponse.
 */
export function parseCopilotAssignmentResponse(rawResponse: unknown): ParsedCopilotResponseResult {
  if (rawResponse == null) {
    return {
      success: false,
      error: {
        code: 'EMPTY_RESPONSE',
        message: 'Received empty response from AI service.',
      },
    };
  }

  let parsedObj: any = null;

  if (typeof rawResponse === 'object') {
    parsedObj = rawResponse;
  } else if (typeof rawResponse === 'string') {
    const jsonStr = extractJsonFromRawText(rawResponse);
    if (!jsonStr) {
      return {
        success: false,
        error: {
          code: 'INVALID_JSON',
          message: 'AI response did not contain valid JSON boundaries.',
        },
      };
    }

    try {
      parsedObj = JSON.parse(jsonStr);
    } catch (err: any) {
      return {
        success: false,
        error: {
          code: 'MALFORMED_JSON',
          message: `Failed to parse JSON from AI response: ${err?.message || 'Syntax error'}`,
        },
      };
    }
  } else {
    return {
      success: false,
      error: {
        code: 'INVALID_TYPE',
        message: 'AI response must be a JSON string or object.',
      },
    };
  }

  // Root validation
  if (!parsedObj || typeof parsedObj !== 'object' || Array.isArray(parsedObj)) {
    return {
      success: false,
      error: {
        code: 'INVALID_ROOT_TYPE',
        message: 'Parsed AI response root must be a JSON object.',
      },
    };
  }

  // Prototype pollution and string length security scan
  const secCheck = scanObjectSecurity(parsedObj);
  if (!secCheck.secure) {
    return {
      success: false,
      error: {
        code: 'SECURITY_VIOLATION',
        message: `Security validation failed: ${secCheck.reason}`,
      },
    };
  }

  // Check for forbidden root fields
  for (const forbiddenKey of FORBIDDEN_IDENTITY_KEYS) {
    if (forbiddenKey in parsedObj && parsedObj[forbiddenKey] !== undefined) {
      return {
        success: false,
        error: {
          code: 'FORBIDDEN_FIELD_MUTATION',
          message: `AI response attempts to mutate forbidden root field "${forbiddenKey}".`,
        },
      };
    }
  }

  const rawSummary = parsedObj.summary || parsedObj.message || '';
  const summaryStr = typeof rawSummary === 'string' ? rawSummary.trim() : '';

  if (summaryStr.length > MAX_MESSAGE_LENGTH) {
    return {
      success: false,
      error: {
        code: 'MESSAGE_TOO_LONG',
        message: `AI explanation exceeds maximum allowed length (${MAX_MESSAGE_LENGTH} characters).`,
      },
    };
  }

  // Actions array validation
  const rawActions = parsedObj.actions;
  if (rawActions !== undefined && !Array.isArray(rawActions)) {
    return {
      success: false,
      error: {
        code: 'INVALID_ACTIONS_ARRAY',
        message: 'Actions property must be an array.',
      },
    };
  }

  const actions: AssignmentAction[] = Array.isArray(rawActions) ? rawActions : [];

  if (actions.length > MAX_ACTIONS_PER_REQUEST) {
    return {
      success: false,
      error: {
        code: 'ACTION_COUNT_EXCEEDED',
        message: `Proposed ${actions.length} actions, exceeding the maximum limit of ${MAX_ACTIONS_PER_REQUEST} actions per request.`,
      },
    };
  }

  const intent = parsedObj.intent || (actions.length > 0 ? 'ASSIGNMENT_EDIT' : 'ASSIGNMENT_QUESTION');
  const mode = 'ASSIGNMENT_EDIT';
  const requiresConfirmation = typeof parsedObj.requiresConfirmation === 'boolean'
    ? parsedObj.requiresConfirmation
    : true;
  const confidence = typeof parsedObj.confidence === 'number' && Number.isFinite(parsedObj.confidence)
    ? parsedObj.confidence
    : undefined;

  return {
    success: true,
    data: {
      mode,
      intent,
      summary: summaryStr || (actions.length > 0 ? 'Proposed assignment modifications' : 'I am ready to assist with your assignment.'),
      message: summaryStr || (actions.length > 0 ? 'Proposed assignment modifications' : 'I am ready to assist with your assignment.'),
      actions,
      confidence,
      requiresConfirmation,
    },
  };
}

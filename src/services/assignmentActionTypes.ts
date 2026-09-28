/**
 * src/services/assignmentActionTypes.ts
 *
 * Strongly-typed action definitions and error contracts for the Assignment Action Engine.
 * Supports structured, deterministic proposals from Copilot / AI agents to modify
 * in-memory assignment state safely.
 */

import type { GeneratedQuestion } from './assignmentGenerator';
import type { AssignmentMode } from '../types/assignmentTypes';

/** Action 1: Add a new question to the assignment */
export interface AddQuestionAction {
  type: 'ADD_QUESTION';
  question: Partial<GeneratedQuestion> | Record<string, unknown>;
  index?: number;
  reason?: string;
}

/** Action 2: Update specific fields of an existing question by stable ID */
export interface UpdateQuestionAction {
  type: 'UPDATE_QUESTION';
  questionId: string;
  changes: Partial<GeneratedQuestion> | Record<string, unknown>;
  reason?: string;
}

/** Action 3: Replace an entire existing question while preserving its authoritative ID */
export interface ReplaceQuestionAction {
  type: 'REPLACE_QUESTION';
  questionId: string;
  question: Partial<GeneratedQuestion> | Record<string, unknown>;
  reason?: string;
}

/** Action 4: Delete a question by its stable ID */
export interface DeleteQuestionAction {
  type: 'DELETE_QUESTION';
  questionId: string;
  reason?: string;
}

/** Action 5: Reorder the questions list according to an array of existing question IDs */
export interface ReorderQuestionsAction {
  type: 'REORDER_QUESTIONS';
  questionIds: string[];
  reason?: string;
}

/** Allowed metadata change fields */
export interface AssignmentMetadataChanges {
  title?: string;
  description?: string;
  subject?: string;
  subjectName?: string;
  level?: string;
  difficulty?: string;
  dueDate?: string | null;
  learningObjectives?: string[];
  assignmentMode?: AssignmentMode;
  reward_xp?: number;
  reward_badge?: string;
  rewardXp?: number;
  rewardBadge?: string;
  topic?: string;
  [key: string]: unknown;
}

/** Action 6: Update assignment-level metadata (restricted to whitelisted fields) */
export interface UpdateAssignmentMetadataAction {
  type: 'UPDATE_ASSIGNMENT_METADATA';
  changes: AssignmentMetadataChanges;
  reason?: string;
}

/** Action 7: Update assignment rubric */
export interface UpdateRubricAction {
  type: 'UPDATE_RUBRIC';
  rubric: unknown;
  reason?: string;
}

/** Action 8: Update game or interactive artifact */
export interface UpdateArtifactAction {
  type: 'UPDATE_ARTIFACT';
  artifactHtml: string;
  reason?: string;
}

/** Discriminated union of all supported assignment actions */
export type AssignmentAction =
  | AddQuestionAction
  | UpdateQuestionAction
  | ReplaceQuestionAction
  | DeleteQuestionAction
  | ReorderQuestionsAction
  | UpdateAssignmentMetadataAction
  | UpdateRubricAction
  | UpdateArtifactAction;

/** Standardized error codes for controlled engine failures */
export type AssignmentActionErrorCode =
  | 'INVALID_ACTION'
  | 'INVALID_ASSIGNMENT'
  | 'QUESTION_NOT_FOUND'
  | 'DUPLICATE_QUESTION_ID'
  | 'UNKNOWN_QUESTION_ID'
  | 'INVALID_REORDER'
  | 'INVALID_METADATA_FIELD';

/** Structured result returned by applyAssignmentAction */
export type AssignmentActionResult<T = any> =
  | {
      success: true;
      assignment: T;
      action: AssignmentAction;
      changedQuestionIds?: string[];
    }
  | {
      success: false;
      error: {
        code: AssignmentActionErrorCode | string;
        message: string;
      };
    };

/** Structured result returned by applyAssignmentActions (batch) */
export type BatchAssignmentActionResult<T = any> =
  | {
      success: true;
      assignment: T;
      action: AssignmentAction;
      changedQuestionIds?: string[];
      appliedCount: number;
    }
  | {
      success: false;
      error: {
        code: AssignmentActionErrorCode | string;
        message: string;
      };
      appliedCount: number;
    };

/** Generic assignment state representation */
export interface AssignmentState {
  id?: string;
  title?: string;
  description?: string;
  subject?: string;
  subjectName?: string;
  level?: string;
  difficulty?: string;
  dueDate?: string | null;
  questions?: GeneratedQuestion[];
  rubric?: unknown;
  rubricCriteria?: string;
  learningObjectives?: string[];
  assignmentMode?: AssignmentMode | string;
  reward_xp?: number;
  reward_badge?: string;
  rewardXp?: number;
  rewardBadge?: string;
  topic?: string;
  revision?: number;
  updatedAt?: string | number;
  createdAt?: string | number;
  teacherId?: string;
  teacher_id?: string;
  [key: string]: unknown;
}

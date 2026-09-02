/**
 * src/services/copilotAssignmentTypes.ts
 *
 * Types for Phase B & C: Copilot Assignment Editing & Action Generation Architecture.
 * Defines intent classification, AI edit response contracts, context snapshots,
 * edit proposals, preview metrics, history/undo entries, and structured error/result types.
 */

import type { AssignmentAction } from './assignmentActionTypes';
import type { GeneratedQuestion } from './assignmentGenerator';
import type { CanonicalAssignmentRecord } from '../types/assignmentTypes';

/** Intent classification for user messages directed to Copilot */
export type CopilotIntent =
  | 'CHAT'
  | 'ASSIGNMENT_EDIT'
  | 'ASSIGNMENT_GENERATION'
  | 'ASSIGNMENT_QUESTION'
  | 'UNKNOWN';

/** Structured response from Copilot when proposing assignment modifications */
export interface CopilotAssignmentEditResponse {
  mode: 'ASSIGNMENT_EDIT';
  intent?: CopilotIntent;
  summary: string;
  message?: string;
  actions: AssignmentAction[];
  confidence?: number;
  requiresConfirmation: boolean;
  requiresHighImpactConfirmation?: boolean;
}

/** Standard Copilot assignment action response contract (Phase B) */
export interface CopilotAssignmentActionResponse {
  mode?: 'ASSIGNMENT_EDIT';
  intent?: CopilotIntent;
  message?: string;
  summary: string;
  actions: AssignmentAction[];
  requiresConfirmation: boolean;
  requiresHighImpactConfirmation?: boolean;
  confidence?: number;
}

/** Computed diff metrics and change counters for proposed actions */
export interface AssignmentActionPreviewMetrics {
  additions: number;
  deletions: number;
  updates: number;
  replacements: number;
  reorders: number;
  totalActions: number;
  affectedQuestionIds: string[];
  metadataChanges: string[];
  descriptions: string[];
}

/** Sanitized context snapshot passed to Copilot (free of auth tokens and owner IDs) */
export interface AssignmentCopilotContext {
  assignmentId: string | null;
  title?: string;
  description?: string;
  subject?: string;
  level?: string;
  assignmentMode?: string;
  questions: GeneratedQuestion[];
  rubric?: unknown;
}

/** In-memory proposal presented to teacher for review and approval */
export interface AssignmentEditProposal {
  id: string;
  createdAt: number;
  summary: string;
  actions: AssignmentAction[];
  before: CanonicalAssignmentRecord;
  after: CanonicalAssignmentRecord;
  status: 'pending' | 'approved' | 'rejected';
  requiresHighImpactConfirmation?: boolean;
  previewMetrics?: AssignmentActionPreviewMetrics;
}

/** Snapshot entry stored in local undo history stack */
export interface AssignmentEditHistoryEntry {
  id: string;
  timestamp: number;
  summary: string;
  actions: AssignmentAction[];
  beforeSnapshot: CanonicalAssignmentRecord;
  afterSnapshot: CanonicalAssignmentRecord;
}

/** Result of validating a raw Copilot edit response */
export type CopilotResponseValidationResult =
  | {
      success: true;
      data: CopilotAssignmentEditResponse;
    }
  | {
      success: false;
      error: {
        code: string;
        message: string;
        details?: unknown;
      };
    };

/** Result of generating an AssignmentEditProposal */
export type AssignmentEditProposalResult =
  | {
      success: true;
      proposal: AssignmentEditProposal;
    }
  | {
      success: false;
      error: {
        code: string;
        message: string;
        details?: unknown;
      };
    };

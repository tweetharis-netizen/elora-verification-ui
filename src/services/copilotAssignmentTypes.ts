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
  /** Optional: how Elora interpreted the request (shown in UI at medium confidence) */
  interpretation?: string;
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
  interpretation?: string;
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
  assignmentTitle?: string;
  description?: string;
  assignmentDescription?: string;
  subject?: string;
  level?: string;
  assignmentMode?: string;
  mode?: string;
  gameTemplate?: string;
  /** Self-contained HTML5 artifact string or document for gamified/hybrid assignments */
  artifactHtml?: string | null;
  /** Optional document text if the assignment is based on a reading */
  documentText?: string | null;
  questions: GeneratedQuestion[];
  rubric?: unknown;
  /** Optional: learning objectives for the assignment */
  learningObjectives?: string[];
  /** Optional: topic / intent string */
  topic?: string;
  /** Optional: estimated duration in minutes */
  estimatedDurationMinutes?: number;
  /** Optional: difficulty distribution summary */
  difficultyDistribution?: {
    easy: number;
    medium: number;
    hard: number;
    unknown: number;
  };
  /** Optional: difficulty setting */
  difficulty?: string;
  /** Optional: reward gamified fields */
  rewardXp?: number;
  rewardBadge?: string;
  reward_xp?: number;
  reward_badge?: string;
  /** Optional: question-level flags for richer analysis */
  questionFlags?: {
    missingExplanations: number;
    missingAnswers: number;
    multipleChoiceCount: number;
    openEndedCount: number;
  };

  // ── V2.3 Smart Context Fields ─────────────────────────────────────────────

  /**
   * V2.3: The question the teacher is actively focused on (from the editor selection).
   * When set, the LLM receives a prominent ACTIVE QUESTION section in the prompt
   * so it can target modifications without guessing from ambiguous pronouns.
   */
  selectedQuestion?: {
    /** Stable question ID (from GeneratedQuestion.id) */
    id: string;
    /** 1-based display position in the assignment */
    position: number;
    /** Question text (truncated to 200 chars if needed) */
    text: string;
  };

  /**
   * V2.3: Lightweight "what just happened" hint for the LLM.
   * Populated from the last Copilot turn in the current session.
   * Distinct from CopilotConversationMemory (which is richer and handles multi-turn tracking).
   * This is a simpler, directly-serializable hint used in context snapshots.
   */
  recentCopilotContext?: {
    /** The teacher's previous message in this Copilot session */
    lastUserMessage?: string;
    /** Copilot's last one-sentence summary of what it changed */
    lastCopilotSummary?: string;
  };

  /**
   * V2.3: Assignment progress snapshot for gamified / hybrid assignments.
   * Enables Copilot to make XP/badge-aware suggestions.
   */
  assignmentProgress?: {
    /** Total XP points available in this assignment */
    totalPoints: number;
    /** How many questions a student has already answered (optional, only for student-visible context) */
    answeredCount?: number;
  };

  // ── Concept Awareness & Pedagogical Context Fields ─────────────────────────

  /** Target concepts associated with this assignment or its questions/objectives */
  targetConcepts?: string[];
  /** Question-to-concept mapping / annotations (question ID or label -> concept names) */
  conceptMapping?: Record<string, string[]>;
  /** Concept coverage summary: covered concepts vs weak/missing concepts */
  conceptCoverage?: {
    covered: string[];
    weakOrMissing: string[];
  };
  /** Known misconceptions targeted or identified in this topic/assignment */
  misconceptions?: string[];
  /** Compact findings from the review engine relevant to concept and quality */
  relevantFindings?: Array<{
    title: string;
    affectedQuestionLabels?: string[];
    category?: string;
  }>;
  /** Recent concept-related repairs or improvements made in this session */
  recentRepairs?: string[];
  /** Authorized aggregate student learning signals (teacher-only: e.g. class alert concepts, struggle topics) */
  studentSignals?: {
    classAlertConcepts?: string[];
    repeatedStruggles?: string[];
  };
}

/** In-memory proposal presented to teacher for review and approval */
export interface AssignmentEditProposal {
  id: string;
  createdAt: number;
  timestamp?: number;
  summary: string;
  /** Optional: how Elora interpreted the request */
  interpretation?: string;
  actions: AssignmentAction[];
  before: CanonicalAssignmentRecord;
  after: CanonicalAssignmentRecord;
  status: 'pending' | 'approved' | 'rejected';
  requiresHighImpactConfirmation?: boolean;
  previewMetrics?: AssignmentActionPreviewMetrics;
  /** Revision counter of the assignment when this proposal was created (used to detect staleness) */
  assignmentRevisionAtCreation?: number;
}

export type CopilotProposal = AssignmentEditProposal;

/** Snapshot entry stored in local undo history stack */
export interface AssignmentEditHistoryEntry {
  id: string;
  timestamp: number;
  summary: string;
  actions: AssignmentAction[];
  beforeSnapshot: CanonicalAssignmentRecord;
  afterSnapshot: CanonicalAssignmentRecord;
}

/** Structured Goal representation extracted from user input */
export interface CopilotGoal {
  requestType: 'CHANGE' | 'ANALYZE' | 'EXPLAIN' | 'CLARIFY' | 'UNDO' | 'CHAT';
  scope: 'QUESTION' | 'ASSIGNMENT' | 'PREVIOUS_ACTION';
  targetQuestionIds: string[] | null;
  referenceType: 'EXPLICIT' | 'PRONOUN' | 'ORDINAL' | 'RELATIVE' | 'ALL' | 'FIX_EVERYTHING';
  constraints?: string[];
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

// ── Action Firewall ───────────────────────────────────────────────────────────

export type FirewallRejectionCode =
  | 'NO_OP_ACTION'
  | 'UNKNOWN_QUESTION_TARGET'
  | 'SCOPE_VIOLATION'
  | 'CONTRADICTORY_ACTIONS'
  | 'EXCESSIVE_ACTIONS'
  | 'INVALID_METADATA_MUTATION'
  | 'CONSTRAINT_VIOLATION';

export type ActionFirewallResult =
  | {
      pass: true;
      actions: AssignmentAction[];
    }
  | {
      pass: false;
      reason: string;
      code: FirewallRejectionCode;
    };

// ── NLU Intent Resolution ─────────────────────────────────────────────────────

/**
 * Discriminated union returned by the NLU intent resolver.
 * Drives routing in the Copilot submit pipeline.
 */
export type NluIntentResolution =
  | {
      /** Clear edit request with sufficient context to generate actions. */
      status: 'edit';
      /** 'high': route immediately. 'medium': route + show interpretation. 'low': ask for clarification. */
      confidence: 'high' | 'medium' | 'low';
      /** Optional: what Elora understood (surfaced in proposal at medium confidence) */
      interpretation?: string;
      /** Optional: resolved structured goal */
      goal?: CopilotGoal;
    }
  | {
      /** Request is ambiguous — need more information before acting. */
      status: 'clarification_needed';
      /** The question to ask the teacher. */
      question: string;
      /** 2–4 contextual chips to pre-fill the input. */
      chips: string[];
    }
  | {
      /** Teacher wants to review / analyse the assignment (not edit). */
      status: 'analysis';
      /** Specific type of analysis requested. */
      analysisType: 'review' | 'find_weak' | 'check_coverage' | 'general' | 'repetition' | 'prioritize' | 'compare' | 'concept_alignment';
      /** Optional: specific questions being analyzed */
      targetQuestionIds?: string[];
      /** Optional: specific concept being queried or analyzed */
      concept?: string;
      /** Optional: pedagogical explanation or description of the analysis */
      explanation?: string;
    }
  | {
      /** Request maps to something Elora cannot do from Copilot. */
      status: 'unsupported';
      /** Graceful explanation of the limitation + what Elora CAN do. */
      explanation: string;
    }
  | {
      /** General pedagogical conversation — no assignment mutation. */
      status: 'chat';
    }
  | {
      /** Teacher explicitly asked to undo recent change */
      status: 'undo';
    }
  | {
      /** Teacher asks what was changed / why */
      status: 'explain';
      targetQuestionIds?: string[];
    }
  | {
      /** Teacher corrects a previous reference (e.g. "No, I meant Q5") */
      status: 'correction';
      targetQuestionIds?: string[];
      correctedInstruction?: string;
    };

// ── Feedback / Analysis Path ──────────────────────────────────────────────────

/**
 * Result from the assignment feedback / analysis service.
 * narrativeMessage is always present; proposal is only present when the
 * analysis produces actionable, safe-to-propose improvements.
 */
export interface CopilotFeedbackResult {
  /** Human-readable narrative response to show in the chat stream. */
  narrativeMessage: string;
  /** Optional: structured proposal if the analysis found actionable improvements. */
  proposal?: AssignmentEditProposal;
  /** Optional: quick-action chips to offer after the narrative. */
  suggestedChips?: string[];
  /** Optional: structured review result from the review engine */
  reviewResult?: unknown;
}

// ── Personalization Foundation ────────────────────────────────────────────────

/**
 * Optional personalization foundation for teacher preferences.
 * Explicit in-conversation instructions always override these preferences.
 */
export interface TeacherPreferences {
  typicalAssignmentLength?: number;
  preferredQuestionMix?: 'mcq_only' | 'open_ended_only' | 'balanced';
  preferredDifficultyBalance?: 'accessible' | 'balanced' | 'rigorous';
  preferredCognitiveDemand?: 'recall' | 'application' | 'mixed';
  preferApplicationQuestions?: boolean;
}

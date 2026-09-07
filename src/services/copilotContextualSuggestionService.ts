/**
 * src/services/copilotContextualSuggestionService.ts
 *
 * Contextual Suggestion Chip Service for Assignment Studio Copilot.
 *
 * Generates dynamic, context-aware suggestion chips based on:
 * - The current assignment state (questions, type distribution, flags)
 * - Whether a specific question is selected
 * - Quick analysis findings from the Intelligence Engine
 *
 * Guarantees:
 * - Purely synchronous and deterministic — no LLM calls, no network
 * - Returns a stable array of 3-6 suggestion strings
 * - Safe with empty or malformed input
 * - Never mutates input
 */

import type { AssignmentCopilotContext } from './copilotAssignmentTypes';
import type { AssignmentIntelligenceReport } from './assignmentIntelligenceTypes';
import type { GeneratedQuestion } from './assignmentGenerator';

export interface GetContextualSuggestionsOptions {
  context: AssignmentCopilotContext;
  /** 1-based active question index, or null/undefined if no question selected */
  activeQuestionPosition?: number | null;
  /** Optional pre-computed analysis report to derive smarter chips */
  analysisReport?: AssignmentIntelligenceReport | null;
  /** Assignment mode determines gamified vs standard chips */
  assignmentMode?: string;
  /** Maximum number of chips to return */
  maxChips?: number;
  /** Whether a proposal is currently open awaiting teacher approval */
  hasPendingProposal?: boolean;
  /** Whether a structured review was recently performed */
  hasActiveReview?: boolean;
  /** Target label for recommended fix (e.g. "Q4") */
  recommendedTargetLabel?: string | null;
}

/**
 * Generates contextual suggestion chips for the Copilot input area.
 * These chips appear below the input and suggest natural language requests
 * the teacher might want to make.
 */
export function getContextualSuggestions(options: GetContextualSuggestionsOptions): string[] {
  const {
    context,
    activeQuestionPosition,
    analysisReport,
    assignmentMode,
    maxChips = 5,
    hasPendingProposal,
    hasActiveReview,
    recommendedTargetLabel,
  } = options;

  // ── 1. Proposal Active State ────────────────────────────────────────────────
  if (hasPendingProposal) {
    return ['Apply changes', 'Reject proposal', 'Tweak changes'].slice(0, maxChips);
  }

  const isGamified = assignmentMode === 'gamified';
  const questions = context.questions || [];
  const qCount = questions.length;

  // ── 2. Question selected ────────────────────────────────────────────────────
  if (activeQuestionPosition != null && activeQuestionPosition > 0 && activeQuestionPosition <= qCount) {
    const qPos = activeQuestionPosition;
    const q = questions[qPos - 1];

    return buildQuestionChips(q, qPos, qCount).slice(0, maxChips);
  }

  // ── 3. Active Review State ──────────────────────────────────────────────────
  if (hasActiveReview) {
    const reviewChips: string[] = [];
    if (recommendedTargetLabel) {
      reviewChips.push(`Fix ${recommendedTargetLabel}`);
    }
    reviewChips.push('Fix biggest issue');
    reviewChips.push('Review assignment');
    reviewChips.push('Balance difficulty');
    return reviewChips.slice(0, maxChips);
  }

  // ── 4. Assignment-level chips ───────────────────────────────────────────────
  if (isGamified) {
    return buildGamifiedChips().slice(0, maxChips);
  }

  return buildAssignmentChips(context, questions, analysisReport).slice(0, maxChips);
}

// ── Question-Level Chips ──────────────────────────────────────────────────────

function buildQuestionChips(
  q: GeneratedQuestion,
  pos: number,
  totalCount: number
): string[] {
  const isMcq = q.type === 'multiple_choice' || q.type === 'mcq' ||
    (Array.isArray(q.options) && q.options.length > 0);

  const chips: string[] = [
    `Make Q${pos} easier`,
    `Make Q${pos} harder`,
  ];

  if (isMcq) {
    chips.push(`Improve distractors on Q${pos}`);
    chips.push(`Improve wording on Q${pos}`);
  } else {
    chips.push(`Change Q${pos} to multiple choice`);
    chips.push(`Improve wording on Q${pos}`);
  }

  chips.push('Make easier', 'Make harder', 'Improve wording', 'Improve answers');

  return chips;
}

// ── Assignment-Level Chips ────────────────────────────────────────────────────

function buildAssignmentChips(
  context: AssignmentCopilotContext,
  questions: GeneratedQuestion[],
  report?: AssignmentIntelligenceReport | null
): string[] {
  if (questions.length === 0) {
    return [
      'Add 5 multiple choice questions',
      'Add 3 open-ended questions',
      'Add a title',
    ];
  }

  const chips: string[] = [
    'Review my assignment',
  ];

  const flags = context.questionFlags;
  if (flags) {
    if (flags.missingExplanations > 0) {
      chips.push('Add explanations to all questions');
    }
    if (flags.missingAnswers > 0) {
      chips.push('Fill in missing correct answers');
    }
  }

  chips.push(
    'Review assignment',
    'Fix biggest issue',
    'Improve questions',
    'Balance difficulty',
  );

  return chips;
}

// ── Gamified Chips ────────────────────────────────────────────────────────────

function buildGamifiedChips(): string[] {
  return [
    'Make the game harder',
    'Make harder',
    'Adjust scoring',
    'Improve feedback',
    'Change mechanic',
  ];
}

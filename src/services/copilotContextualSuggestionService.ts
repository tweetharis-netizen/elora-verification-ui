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
    maxChips = 6,
  } = options;

  const isGamified = assignmentMode === 'gamified';
  const questions = context.questions || [];
  const qCount = questions.length;

  // ── Question selected ────────────────────────────────────────────────────────
  if (activeQuestionPosition != null && activeQuestionPosition > 0 && activeQuestionPosition <= qCount) {
    const qPos = activeQuestionPosition;
    const q = questions[qPos - 1];

    return buildQuestionChips(q, qPos, qCount).slice(0, maxChips);
  }

  // ── Assignment-level chips ───────────────────────────────────────────────────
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
  const chips: string[] = [];
  const isMcq = q.type === 'multiple_choice' || q.type === 'mcq' ||
    (Array.isArray(q.options) && q.options.length > 0);

  // Core edit chips for any question type
  chips.push(`Make Q${pos} easier`);
  chips.push(`Make Q${pos} harder`);
  chips.push(`Improve wording on Q${pos}`);

  if (isMcq) {
    // MCQ-specific
    const hasOptions = Array.isArray(q.options) && q.options.length > 0;
    if (!hasOptions || (q.options ?? []).some(o => !o || String(o).trim().length === 0)) {
      chips.push(`Add answer choices to Q${pos}`);
    } else {
      chips.push(`Improve distractors on Q${pos}`);
      chips.push(`Make distractors less obvious on Q${pos}`);
    }
    if (!q.hint) chips.push(`Add a hint to Q${pos}`);
    chips.push(`Change Q${pos} to open-ended`);
  } else {
    // Open-ended specific
    chips.push(`Add a model answer to Q${pos}`);
    chips.push(`Change Q${pos} to multiple choice`);
    if (!q.rubricCriteria) chips.push(`Add rubric criteria to Q${pos}`);
  }

  if (!q.reasoning) chips.push(`Add an explanation to Q${pos}`);

  // Structural chips
  if (pos > 1) chips.push(`Move Q${pos} before Q${pos - 1}`);
  chips.push(`Create a similar question to Q${pos}`);
  chips.push(`Replace Q${pos} entirely`);
  if (totalCount > 1) chips.push(`Delete Q${pos}`);

  return chips;
}

// ── Assignment-Level Chips ────────────────────────────────────────────────────

function buildAssignmentChips(
  context: AssignmentCopilotContext,
  questions: GeneratedQuestion[],
  report?: AssignmentIntelligenceReport | null
): string[] {
  const chips: string[] = [];
  const flags = context.questionFlags;

  // Always-available high-value chips
  chips.push('Review my assignment');

  if (questions.length === 0) {
    chips.push('Add 5 multiple choice questions');
    chips.push('Add 3 open-ended questions');
    chips.push('Add a title');
    return chips;
  }

  // Analysis-driven chips (highest priority)
  if (report) {
    const warnings = report.findings.filter(f => f.severity === 'warning');
    const suggestions = report.findings.filter(f => f.severity === 'suggestion');

    for (const w of warnings.slice(0, 2)) {
      if (w.recommendation) {
        // Convert recommendation to an action chip (trim if long)
        const chip = w.recommendation.length > 50
          ? w.recommendation.substring(0, 47) + '...'
          : w.recommendation;
        chips.push(chip);
      }
    }

    if (suggestions.some(s => s.analyzer === 'DIFFICULTY')) {
      chips.push('Balance the difficulty');
    }
    if (suggestions.some(s => s.analyzer === 'VARIETY')) {
      chips.push('Add more variety to question types');
    }
    if (report.dimensions.structuralQuality.score < 70) {
      chips.push('Fix structural issues');
    }
  }

  // Flag-driven chips
  if (flags) {
    if (flags.missingExplanations > 0) {
      chips.push(`Add explanations to all questions`);
    }
    if (flags.missingAnswers > 0) {
      chips.push('Fill in missing correct answers');
    }
    if (flags.multipleChoiceCount > 0 && flags.openEndedCount === 0) {
      chips.push('Add an open-ended question');
    }
    if (flags.openEndedCount > 0 && flags.multipleChoiceCount === 0) {
      chips.push('Add some multiple choice questions');
    }
  }

  // General useful chips
  const qCount = questions.length;
  chips.push('Make all questions harder');
  chips.push('Make all questions easier');
  chips.push(`Add 2 more questions about ${context.topic || context.subject || 'this topic'}`);

  if (!context.title) chips.push('Add a title');
  if (!context.description) chips.push('Add instructions');

  chips.push(`Make this suitable for ${context.level || 'Year 8'}`);
  chips.push('Fix repetitive questions');

  if (qCount > 5) {
    chips.push(`Delete the weakest question`);
  }

  return chips;
}

// ── Gamified Chips ────────────────────────────────────────────────────────────

function buildGamifiedChips(): string[] {
  return [
    'Make the game harder',
    'Simplify gameplay',
    'Change scoring system',
    'Turn this into a sorting game',
    'Add timer and lives',
    'Change interaction to drag and drop',
    'Review my assignment',
  ];
}

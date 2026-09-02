/**
 * src/services/assignmentTimeAnalyzer.ts
 *
 * Phase D: Time Fit Analyzer
 *
 * Estimates assignment completion time deterministically using per-type heuristics,
 * then compares against the teacher's target duration.
 *
 * PURE FUNCTION: No mutations, no side effects, no API calls.
 *
 * Heuristic baseline (chosen conservatively to reflect median student performance):
 *   multiple_choice : 1 minute per question
 *   short_answer    : 2 minutes per question
 *   open_ended      : 4 minutes per question
 *   unknown/other   : 2 minutes per question (safe conservative default)
 *
 * These heuristics are also consistent with the DIFFICULTY_META suggestedMinutes
 * already present in the repository (15/30/45 min for warm_up/challenge/boss).
 *
 * Scoring:
 *   - No target duration set: 70 (info — cannot assess fit without a target)
 *   - Within 20% of target: 95 (excellent fit)
 *   - Within 40% of target: 80 (good fit, minor suggestion)
 *   - Within 60% of target: 60 (noticeable mismatch, suggestion)
 *   - > 60% off target: 35 (significant mismatch, warning)
 *
 * Score is always clamped to [0, 100].
 */

import type {
  AssignmentAnalyzer,
  AnalyzerResult,
  AssignmentAnalysisContext,
  IntelligenceFinding,
} from './assignmentIntelligenceTypes';
import type { SupportedQuestionType } from '../utils/questionNormalizer';
import { clampScore, buildFindingId } from './assignmentIntelligenceHelpers';

// ── Time Heuristics ───────────────────────────────────────────────────────────

/**
 * Baseline minutes per question by type.
 * These are deterministic constants — never derived from LLMs or external calls.
 */
export const MINUTES_PER_QUESTION_TYPE: Readonly<Record<SupportedQuestionType, number>> = {
  multiple_choice: 1,
  short_answer: 2,
  open_ended: 4,
} as const;

/** Default minutes per question for unrecognized types (conservative estimate). */
const DEFAULT_MINUTES_PER_QUESTION = 2;

// ── Score Thresholds ──────────────────────────────────────────────────────────

const THRESHOLD_EXCELLENT  = 0.20; // ≤20% off: excellent fit
const THRESHOLD_GOOD       = 0.40; // ≤40% off: good fit
const THRESHOLD_MODERATE   = 0.60; // ≤60% off: noticeable mismatch

const SCORE_EXCELLENT  = 95;
const SCORE_GOOD       = 80;
const SCORE_MODERATE   = 60;
const SCORE_POOR       = 35;
const SCORE_NO_TARGET  = 70;

// ── Helpers ───────────────────────────────────────────────────────────────────

function getMinutesForType(type: SupportedQuestionType): number {
  return MINUTES_PER_QUESTION_TYPE[type] ?? DEFAULT_MINUTES_PER_QUESTION;
}

function formatMinutes(minutes: number): string {
  if (minutes < 1) return 'less than 1 minute';
  if (minutes === 1) return '1 minute';
  return `${minutes} minutes`;
}

// ── Analyzer ──────────────────────────────────────────────────────────────────

/**
 * Time fit analyzer.
 * Estimates total completion time and compares to teacher's target duration.
 */
export const timeAnalyzer: AssignmentAnalyzer = (
  context: AssignmentAnalysisContext
): AnalyzerResult => {
  const findings: IntelligenceFinding[] = [];
  const { normalizedQuestions, questionCount, estimatedDurationMinutes } = context;

  // ── Estimate total minutes ────────────────────────────────────────────────
  let estimatedMinutes = 0;
  for (const q of normalizedQuestions) {
    estimatedMinutes += getMinutesForType(q.type);
  }

  // Always emit the estimation finding (informational)
  if (questionCount > 0) {
    const typeBreakdown = buildTypeBreakdown(normalizedQuestions.map((q) => q.type));

    findings.push({
      id: buildFindingId('TIME', 'ESTIMATED_DURATION'),
      analyzer: 'TIME',
      severity: 'info',
      title: `Estimated completion time: ${formatMinutes(estimatedMinutes)}`,
      description:
        `Based on question type heuristics (MCQ: 1 min, Short Answer: 2 min, Open-Ended: 4 min), ` +
        `this assignment is estimated to take ${formatMinutes(estimatedMinutes)}. ` +
        `Breakdown: ${typeBreakdown}.`,
      affectedQuestionIds: Object.freeze([]),
    });
  }

  // ── Case 1: No target duration ────────────────────────────────────────────
  if (
    estimatedDurationMinutes === undefined ||
    estimatedDurationMinutes === null ||
    typeof estimatedDurationMinutes !== 'number' ||
    !Number.isFinite(estimatedDurationMinutes)
  ) {
    if (questionCount === 0) {
      return {
        dimension: {
          score: SCORE_NO_TARGET,
          summary: 'No questions and no target duration — time fit not assessable.',
          findings: Object.freeze([...findings]),
        },
      };
    }

    findings.push({
      id: buildFindingId('TIME', 'NO_TARGET_DURATION'),
      analyzer: 'TIME',
      severity: 'info',
      title: 'No target duration set',
      description:
        'This assignment does not have an estimated duration set. ' +
        'Without a target, it is not possible to assess whether the assignment fits within a lesson period.',
      affectedQuestionIds: Object.freeze([]),
      recommendation: `Consider setting a target duration. Based on question types, ${formatMinutes(estimatedMinutes)} is estimated.`,
    });

    return {
      dimension: {
        score: SCORE_NO_TARGET,
        summary: `Estimated ${formatMinutes(estimatedMinutes)} — no target duration to compare against.`,
        findings: Object.freeze([...findings]),
      },
    };
  }

  // ── Case 2: Target duration available ────────────────────────────────────
  const target = Math.max(0, Math.round(estimatedDurationMinutes));

  if (target === 0) {
    findings.push({
      id: buildFindingId('TIME', 'ZERO_TARGET_DURATION'),
      analyzer: 'TIME',
      severity: 'suggestion',
      title: 'Target duration is zero',
      description:
        'The assigned target duration is 0 minutes, which is not meaningful. ' +
        `Based on question types, the estimated completion time is ${formatMinutes(estimatedMinutes)}.`,
      affectedQuestionIds: Object.freeze([]),
      recommendation: `Set a realistic target duration (estimated: ${formatMinutes(estimatedMinutes)}).`,
    });

    return {
      dimension: {
        score: SCORE_MODERATE,
        summary: `Target duration is 0 — estimated ${formatMinutes(estimatedMinutes)}.`,
        findings: Object.freeze([...findings]),
      },
    };
  }

  // Calculate deviation ratio
  const deviation = Math.abs(estimatedMinutes - target);
  const deviationRatio = deviation / target;

  let score: number;
  let deviationFinding: IntelligenceFinding | null = null;

  if (deviationRatio <= THRESHOLD_EXCELLENT) {
    score = SCORE_EXCELLENT;
    // No finding needed — good fit
  } else if (deviationRatio <= THRESHOLD_GOOD) {
    score = SCORE_GOOD;
    deviationFinding = {
      id: buildFindingId('TIME', 'MINOR_MISMATCH'),
      analyzer: 'TIME',
      severity: 'info',
      title: `Estimated time is close to target`,
      description: buildMismatchDescription(estimatedMinutes, target, deviationRatio),
      affectedQuestionIds: Object.freeze([]),
      recommendation: buildMismatchRecommendation(estimatedMinutes, target),
    };
  } else if (deviationRatio <= THRESHOLD_MODERATE) {
    score = SCORE_MODERATE;
    deviationFinding = {
      id: buildFindingId('TIME', 'MODERATE_MISMATCH'),
      analyzer: 'TIME',
      severity: 'suggestion',
      title: `Estimated time differs noticeably from target`,
      description: buildMismatchDescription(estimatedMinutes, target, deviationRatio),
      affectedQuestionIds: Object.freeze([]),
      recommendation: buildMismatchRecommendation(estimatedMinutes, target),
    };
  } else {
    score = SCORE_POOR;
    deviationFinding = {
      id: buildFindingId('TIME', 'SIGNIFICANT_MISMATCH'),
      analyzer: 'TIME',
      severity: 'warning',
      title: `Significant time mismatch — estimated vs target`,
      description: buildMismatchDescription(estimatedMinutes, target, deviationRatio),
      affectedQuestionIds: Object.freeze([]),
      recommendation: buildMismatchRecommendation(estimatedMinutes, target),
    };
  }

  if (deviationFinding) {
    findings.push(deviationFinding);
  }

  const pctDiff = Math.round(deviationRatio * 100);
  const direction = estimatedMinutes > target ? 'longer' : 'shorter';
  const summary =
    deviationRatio <= THRESHOLD_EXCELLENT
      ? `Estimated ${formatMinutes(estimatedMinutes)} vs target ${formatMinutes(target)} — excellent fit.`
      : `Estimated ${formatMinutes(estimatedMinutes)} vs target ${formatMinutes(target)} — ${pctDiff}% ${direction} than target.`;

  return {
    dimension: {
      score: clampScore(score),
      summary,
      findings: Object.freeze([...findings]),
    },
  };
};

// ── Helper Functions ──────────────────────────────────────────────────────────

function buildTypeBreakdown(types: readonly SupportedQuestionType[]): string {
  const counts = new Map<SupportedQuestionType, number>();
  for (const type of types) {
    counts.set(type, (counts.get(type) ?? 0) + 1);
  }
  const parts: string[] = [];
  for (const [type, count] of counts.entries()) {
    const mins = getMinutesForType(type);
    const typeLabel =
      type === 'multiple_choice' ? 'MCQ' :
      type === 'short_answer' ? 'Short Answer' :
      type === 'open_ended' ? 'Open-Ended' : type;
    parts.push(`${count}× ${typeLabel} (${count * mins} min)`);
  }
  return parts.join(', ');
}

function buildMismatchDescription(
  estimated: number,
  target: number,
  deviationRatio: number
): string {
  const pct = Math.round(deviationRatio * 100);
  const direction = estimated > target ? 'longer' : 'shorter';
  return (
    `The estimated completion time (${formatMinutes(estimated)}) is ${pct}% ${direction} ` +
    `than the target duration (${formatMinutes(target)}). ` +
    (estimated > target
      ? 'Students may not have enough time to complete all questions.'
      : 'The assignment may feel very brief relative to the time allocated.')
  );
}

function buildMismatchRecommendation(estimated: number, target: number): string {
  if (estimated > target) {
    return `To fit within ${formatMinutes(target)}, consider reducing the number of open-ended or short-answer questions, or increasing the target duration.`;
  } else {
    return `To better fill ${formatMinutes(target)}, consider adding more questions or switching some multiple-choice questions to open-ended format.`;
  }
}

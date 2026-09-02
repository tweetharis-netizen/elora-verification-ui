/**
 * src/services/assignmentVarietyAnalyzer.ts
 *
 * Phase D: Question Variety Analyzer
 *
 * Analyzes the distribution of question types to detect:
 * - Over-reliance on a single question format
 * - Good diversity of assessment formats
 * - Size-aware scoring (small assignments are not penalized unfairly)
 *
 * PURE FUNCTION: No mutations, no side effects, no API calls.
 * REUSES: normalizeQuestionType (via pre-normalized context) for canonical type classification.
 *
 * Scoring Philosophy:
 *   - A single-question assignment should score high (100) — diversity doesn't apply.
 *   - Small assignments (≤3 questions) have relaxed thresholds.
 *   - Large assignments (10+) are held to stricter diversity standards.
 *   - The dominant type percentage drives the scoring curve.
 */

import type {
  AssignmentAnalyzer,
  AnalyzerResult,
  AssignmentAnalysisContext,
  IntelligenceFinding,
} from './assignmentIntelligenceTypes';
import type { SupportedQuestionType } from '../utils/questionNormalizer';
import { clampScore, buildFindingId } from './assignmentIntelligenceHelpers';

// ── Type Display Names ────────────────────────────────────────────────────────

const TYPE_DISPLAY: Record<SupportedQuestionType, string> = {
  multiple_choice: 'Multiple Choice',
  short_answer: 'Short Answer',
  open_ended: 'Open-Ended',
};

// ── Variety Thresholds (size-aware) ──────────────────────────────────────────

interface VarietyThreshold {
  /** Minimum number of questions for this tier to apply */
  minQuestions: number;
  /**
   * If the dominant type percentage exceeds this value,
   * a finding is produced.
   */
  warningThreshold: number;
  /**
   * Score when dominant percentage is at the threshold boundary.
   * Score scales linearly above/below.
   */
  baseScore: number;
  /**
   * Severity of the finding produced when threshold is exceeded.
   */
  severity: 'warning' | 'suggestion';
}

/**
 * Tiers are checked from highest minQuestions down.
 * The first tier whose minQuestions ≤ questionCount is used.
 */
const VARIETY_TIERS: readonly VarietyThreshold[] = [
  { minQuestions: 10, warningThreshold: 0.90, baseScore: 40,  severity: 'warning'    },
  { minQuestions: 10, warningThreshold: 0.70, baseScore: 65,  severity: 'suggestion' },
  { minQuestions: 4,  warningThreshold: 0.85, baseScore: 60,  severity: 'suggestion' },
  { minQuestions: 0,  warningThreshold: 1.01, baseScore: 100, severity: 'suggestion' }, // never triggers
];

// ── Analyzer ──────────────────────────────────────────────────────────────────

/**
 * Question variety analyzer.
 * Returns score [0–100] and findings describing type distribution.
 */
export const varietyAnalyzer: AssignmentAnalyzer = (
  context: AssignmentAnalysisContext
): AnalyzerResult => {
  const findings: IntelligenceFinding[] = [];
  const { normalizedQuestions, questionCount } = context;

  // ── Trivial cases ─────────────────────────────────────────────────────────

  if (questionCount === 0) {
    return {
      dimension: {
        score: 100,
        summary: 'No questions to analyze for variety.',
        findings: Object.freeze([]),
      },
    };
  }

  if (questionCount === 1) {
    const singleType = normalizedQuestions[0].type;
    return {
      dimension: {
        score: 100,
        summary: `Single-question assignment — variety scoring not applicable (${TYPE_DISPLAY[singleType] ?? singleType}).`,
        findings: Object.freeze([]),
      },
    };
  }

  // ── Build type distribution ───────────────────────────────────────────────

  const typeCounts = new Map<SupportedQuestionType, number>();
  for (const q of normalizedQuestions) {
    typeCounts.set(q.type, (typeCounts.get(q.type) ?? 0) + 1);
  }

  const typeEntries = Array.from(typeCounts.entries()).sort((a, b) => b[1] - a[1]);
  const uniqueTypeCount = typeEntries.length;

  // Dominant type
  const [dominantType, dominantCount] = typeEntries[0];
  const dominantPct = dominantCount / questionCount;

  // ── Select threshold tier ─────────────────────────────────────────────────

  // Find highest applicable tier
  let activeTier: VarietyThreshold = VARIETY_TIERS[VARIETY_TIERS.length - 1];
  for (const tier of VARIETY_TIERS) {
    if (questionCount >= tier.minQuestions) {
      activeTier = tier;
      break;
    }
  }

  // ── Compute score ─────────────────────────────────────────────────────────

  let score: number;
  let issueFound = false;

  if (uniqueTypeCount === 1 && questionCount > 3) {
    // All questions are the same type and there are enough for it to matter
    // Check which tier we're in
    if (questionCount >= 10) {
      // 10+ questions, 100% one type — use the strict tier
      score = 40;
      issueFound = true;
      activeTier = { minQuestions: 10, warningThreshold: 1.0, baseScore: 40, severity: 'warning' };
    } else {
      // 4–9 questions, 100% one type
      score = 60;
      issueFound = true;
      activeTier = { minQuestions: 4, warningThreshold: 1.0, baseScore: 60, severity: 'suggestion' };
    }
  } else if (dominantPct >= activeTier.warningThreshold) {
    issueFound = true;
    // Linearly scale from baseScore upward as dominantPct decreases from 1.0 to threshold
    const range = 1.0 - activeTier.warningThreshold;
    const excess = dominantPct - activeTier.warningThreshold;
    const severity = range > 0 ? excess / range : 1.0;
    score = Math.round(activeTier.baseScore + (100 - activeTier.baseScore) * (1 - severity));
  } else {
    // Good distribution — compute a bonus score based on type diversity
    // More unique types = better score (up to 100)
    const diversityBonus = Math.min(uniqueTypeCount - 1, 2) * 5; // up to +10
    score = Math.min(100, 85 + diversityBonus);
    issueFound = false;
  }

  score = clampScore(score);

  // ── Build findings ────────────────────────────────────────────────────────

  // Always emit an info finding with distribution data
  const distributionLines = typeEntries.map(
    ([type, count]) =>
      `${TYPE_DISPLAY[type] ?? type}: ${count} (${Math.round((count / questionCount) * 100)}%)`
  );

  findings.push({
    id: buildFindingId('VARIETY', 'TYPE_DISTRIBUTION'),
    analyzer: 'VARIETY',
    severity: 'info',
    title: 'Question type distribution',
    description: `Distribution across ${questionCount} questions: ${distributionLines.join(', ')}.`,
    affectedQuestionIds: Object.freeze([]),
  });

  if (issueFound) {
    const dominantPctDisplay = Math.round(dominantPct * 100);
    const dominantTypeName = TYPE_DISPLAY[dominantType] ?? dominantType;

    const isWarning = activeTier.severity === 'warning';

    findings.push({
      id: buildFindingId('VARIETY', 'LOW_VARIETY'),
      analyzer: 'VARIETY',
      severity: activeTier.severity,
      title: isWarning
        ? `Very high concentration of ${dominantTypeName} questions`
        : `${dominantTypeName} questions dominate this assignment`,
      description:
        `${dominantCount} of ${questionCount} questions (${dominantPctDisplay}%) are ${dominantTypeName}. ` +
        (isWarning
          ? 'Heavy dependence on a single format may limit the assessment of different skills and reduce engagement.'
          : 'Consider mixing in other question types to assess a broader range of skills.'),
      affectedQuestionIds: Object.freeze(
        normalizedQuestions
          .filter((q) => q.type === dominantType)
          .map((q) => q.id)
      ),
      recommendation:
        uniqueTypeCount === 1
          ? `Add ${questionCount <= 5 ? 'at least one' : 'a few'} Short Answer or Open-Ended question${questionCount <= 5 ? '' : 's'} to diversify the assessment.`
          : `Consider increasing the proportion of ${typeEntries
              .filter(([t]) => t !== dominantType)
              .map(([t]) => TYPE_DISPLAY[t] ?? t)
              .join(' and ')} questions.`,
    });
  }

  // ── Summary ───────────────────────────────────────────────────────────────

  const summary =
    uniqueTypeCount === 1
      ? `All ${questionCount} questions are ${TYPE_DISPLAY[dominantType] ?? dominantType} — no type variety.`
      : `${uniqueTypeCount} question types across ${questionCount} questions (dominant: ${TYPE_DISPLAY[dominantType] ?? dominantType} at ${Math.round(dominantPct * 100)}%).`;

  return {
    dimension: {
      score,
      summary,
      findings: Object.freeze([...findings]),
    },
  };
};

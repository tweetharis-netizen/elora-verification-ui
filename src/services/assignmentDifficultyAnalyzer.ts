/**
 * src/services/assignmentDifficultyAnalyzer.ts
 *
 * Phase D: Difficulty Balance Analyzer
 *
 * Analyzes assignment-level difficulty metadata.
 *
 * IMPORTANT ARCHITECTURAL NOTE:
 * GeneratedQuestion has NO per-question difficulty field.
 * The only difficulty data available is the assignment-level `difficulty` string
 * (e.g., "easy", "warm_up", "Intermediate", "Advanced").
 *
 * Therefore:
 * - This analyzer works ONLY with assignment-level metadata.
 * - It will NOT infer difficulty from question content.
 * - It will NOT call any LLM or external service.
 * - Per-question difficulty jump detection is honestly documented as not available.
 *
 * PURE FUNCTION: No mutations, no side effects, no API calls.
 *
 * Scoring:
 *   - 100: Assignment has difficulty metadata AND it maps to a canonical tier.
 *   - 75:  Assignment has difficulty metadata but uses a non-canonical string.
 *   - 50:  No difficulty metadata provided.
 *
 * The score reflects metadata completeness, not actual question difficulty.
 * This is honest and explainable.
 */

import type {
  AssignmentAnalyzer,
  AnalyzerResult,
  AssignmentAnalysisContext,
  IntelligenceFinding,
} from './assignmentIntelligenceTypes';
import { clampScore, buildFindingId } from './assignmentIntelligenceHelpers';

// ── Canonical Difficulty Mapping ──────────────────────────────────────────────

/**
 * Maps known difficulty strings (case-insensitive) to canonical tiers.
 * These are the exact values used in DIFFICULTY_META (assignmentWizardTypes.ts)
 * plus common free-form strings teachers may use.
 *
 * No inference — only explicit, safe deterministic mapping.
 */
const DIFFICULTY_CANONICAL_MAP: ReadonlyMap<string, 'easy' | 'medium' | 'hard'> = new Map([
  // DIFFICULTY_META canonical tiers
  ['warm_up', 'easy'],
  ['challenge', 'medium'],
  ['boss', 'hard'],

  // Common free-form strings
  ['easy', 'easy'],
  ['beginner', 'easy'],
  ['foundational', 'easy'],
  ['basic', 'easy'],
  ['introductory', 'easy'],
  ['low', 'easy'],

  ['medium', 'medium'],
  ['intermediate', 'medium'],
  ['moderate', 'medium'],
  ['average', 'medium'],
  ['standard', 'medium'],

  ['hard', 'hard'],
  ['difficult', 'hard'],
  ['advanced', 'hard'],
  ['extension', 'hard'],
  ['high', 'hard'],
  ['challenging', 'hard'],
  ['complex', 'hard'],
]);

/** Canonical tier display labels */
const CANONICAL_TIER_LABELS: Record<'easy' | 'medium' | 'hard', string> = {
  easy: 'Easy (Warm-up)',
  medium: 'Medium (Challenge)',
  hard: 'Hard (Boss)',
};

// ── Analyzer ──────────────────────────────────────────────────────────────────

/**
 * Difficulty analyzer.
 * Works exclusively from assignment-level difficulty metadata.
 * Never invents or infers difficulty data.
 */
export const difficultyAnalyzer: AssignmentAnalyzer = (
  context: AssignmentAnalysisContext
): AnalyzerResult => {
  const findings: IntelligenceFinding[] = [];
  const { difficulty, questionCount } = context;

  // ── Case 1: No questions ──────────────────────────────────────────────────
  if (questionCount === 0) {
    return {
      dimension: {
        score: 50,
        summary: 'No questions to assess for difficulty.',
        findings: Object.freeze([]),
      },
    };
  }

  // ── Case 2: No difficulty metadata ───────────────────────────────────────
  if (!difficulty || difficulty.trim().length === 0) {
    findings.push({
      id: buildFindingId('DIFFICULTY', 'NO_DIFFICULTY_METADATA'),
      analyzer: 'DIFFICULTY',
      severity: 'info',
      title: 'No difficulty level set',
      description:
        'This assignment does not have a difficulty level specified. ' +
        'Setting a difficulty level helps students calibrate effort and helps teachers plan scaffolding.',
      affectedQuestionIds: Object.freeze([]),
      recommendation:
        'Set a difficulty level (Warm-up, Challenge, or Boss) in the assignment settings.',
    });

    findings.push({
      id: buildFindingId('DIFFICULTY', 'PER_QUESTION_NOT_AVAILABLE'),
      analyzer: 'DIFFICULTY',
      severity: 'info',
      title: 'Per-question difficulty data not available',
      description:
        'Individual question difficulty is not tracked at the question level in this system. ' +
        'Difficulty progression analysis (e.g., easy → hard ordering) is not available.',
      affectedQuestionIds: Object.freeze([]),
    });

    return {
      dimension: {
        score: 50,
        summary: 'No difficulty level set — difficulty analysis limited.',
        findings: Object.freeze([...findings]),
      },
    };
  }

  // ── Case 3: Difficulty metadata present ──────────────────────────────────
  const normalizedDifficulty = difficulty.trim().toLowerCase();
  const canonicalTier = DIFFICULTY_CANONICAL_MAP.get(normalizedDifficulty);

  let score: number;

  if (canonicalTier) {
    // Maps to a canonical tier — excellent metadata quality
    score = 100;

    findings.push({
      id: buildFindingId('DIFFICULTY', 'CANONICAL_DIFFICULTY_SET'),
      analyzer: 'DIFFICULTY',
      severity: 'info',
      title: `Difficulty set: ${CANONICAL_TIER_LABELS[canonicalTier]}`,
      description:
        `This assignment is marked as ${CANONICAL_TIER_LABELS[canonicalTier]} (input: "${difficulty.trim()}", ` +
        `canonical tier: ${canonicalTier}). This provides clear expectations for students and teachers.`,
      affectedQuestionIds: Object.freeze([]),
    });
  } else {
    // Difficulty is set but doesn't map to a recognized canonical tier
    score = 75;

    findings.push({
      id: buildFindingId('DIFFICULTY', 'NON_CANONICAL_DIFFICULTY'),
      analyzer: 'DIFFICULTY',
      severity: 'info',
      title: `Difficulty set: "${difficulty.trim()}"`,
      description:
        `This assignment has difficulty "${difficulty.trim()}" which does not map to a canonical tier ` +
        `(Warm-up / Challenge / Boss). The difficulty is recognized but cannot be classified further.`,
      affectedQuestionIds: Object.freeze([]),
      recommendation:
        'Consider using a standard difficulty tier (Warm-up, Challenge, or Boss) for consistency.',
    });
  }

  // Always note per-question limitation
  findings.push({
    id: buildFindingId('DIFFICULTY', 'PER_QUESTION_NOT_AVAILABLE'),
    analyzer: 'DIFFICULTY',
    severity: 'info',
    title: 'Per-question difficulty data not available',
    description:
      'Individual question difficulty is not tracked at the question level in this system. ' +
      'Difficulty progression analysis (e.g., easy → hard ordering within the question list) is not available.',
    affectedQuestionIds: Object.freeze([]),
  });

  const summary = canonicalTier
    ? `Assignment difficulty: ${CANONICAL_TIER_LABELS[canonicalTier]}.`
    : `Assignment difficulty: "${difficulty.trim()}" (non-standard format).`;

  return {
    dimension: {
      score: clampScore(score),
      summary,
      findings: Object.freeze([...findings]),
    },
  };
};

/**
 * src/services/assignmentIntelligenceService.ts
 *
 * Phase D: Assignment Intelligence Engine — Orchestrator
 *
 * Exposes:
 *   analyzeAssignment(assignment, options?) → AssignmentIntelligenceReport
 *
 * Pipeline:
 *   1. Safely extract and validate input (never throws on malformed input)
 *   2. Build immutable AssignmentAnalysisContext from the input
 *   3. Run all four deterministic analyzers in defined order
 *   4. Aggregate and sort findings across all dimensions
 *   5. Compute explainable weighted overall score
 *   6. Return frozen AssignmentIntelligenceReport
 *
 * Invariants:
 *   - Input assignment is NEVER mutated
 *   - Input questions array is NEVER mutated
 *   - Individual questions are NEVER mutated
 *   - Options arrays are NEVER mutated
 *   - Safe with null, undefined, and completely malformed input
 *   - Deterministic: same input (+ same clock) → same output
 *   - Stable finding order: warning → suggestion → info, then STRUCTURAL → VARIETY → DIFFICULTY → TIME
 *
 * PURE MODULE: No React, no API calls, no LLMs, no localStorage, no database.
 *
 * Scoring Weights (documented for full explainability):
 *   structuralQuality : 35%  — most critical; broken questions undermine the whole assignment
 *   timeFit           : 25%  — teacher planning accuracy is critical for class management
 *   variety           : 20%  — important but focused assignments are acceptable
 *   difficultyBalance : 20%  — limited by absence of per-question difficulty data
 *
 * Formula:
 *   overallScore = round(
 *     structuralScore  × 0.35 +
 *     varietyScore     × 0.20 +
 *     difficultyScore  × 0.20 +
 *     timeFitScore     × 0.25
 *   )
 *   Clamped to [0, 100].
 */

import { normalizeQuestionType } from '../utils/questionNormalizer';
import type {
  AssignmentIntelligenceReport,
  AssignmentAnalysisContext,
  IntelligenceFinding,
  IntelligenceAnalysisOptions,
  NormalizedQuestionForAnalysis,
} from './assignmentIntelligenceTypes';
import { SCORE_WEIGHTS } from './assignmentIntelligenceTypes';
import { clampScore, compareFindingsForSort } from './assignmentIntelligenceHelpers';
import { structuralAnalyzer } from './assignmentStructuralAnalyzer';
import { varietyAnalyzer } from './assignmentVarietyAnalyzer';
import { difficultyAnalyzer } from './assignmentDifficultyAnalyzer';
import { timeAnalyzer } from './assignmentTimeAnalyzer';

// Re-export helpers and constants so consumers can access everything from this module
export { SCORE_WEIGHTS } from './assignmentIntelligenceTypes';
export { clampScore, buildFindingId } from './assignmentIntelligenceHelpers';

/** Engine version string */
export const ENGINE_VERSION = '1.0.0';

// ── Context Builder ───────────────────────────────────────────────────────────

/**
 * Safely extracts a normalized question from an unknown raw question object.
 * Never throws. Never mutates the input.
 * Returns null if the question is completely unusable.
 */
function extractNormalizedQuestion(raw: unknown): NormalizedQuestionForAnalysis | null {
  if (raw == null || typeof raw !== 'object') {
    return null;
  }

  const q = raw as Record<string, unknown>;

  // ID: must be a non-empty string
  const rawId = q['id'];
  const id =
    typeof rawId === 'string' && rawId.trim().length > 0
      ? rawId.trim()
      : null;

  if (!id) {
    // Cannot analyze a question without an ID — skip it
    return null;
  }

  // Question text
  const rawText = q['questionText'] ?? q['question'] ?? q['prompt'] ?? q['text'] ?? q['stem'];
  const questionText =
    typeof rawText === 'string' ? rawText.trim() : '';

  // Options: safely extract strings from any array shape, never mutate source
  let options: readonly string[] = Object.freeze([]);
  const rawOptions = q['options'];
  if (Array.isArray(rawOptions)) {
    const extracted: string[] = [];
    for (const o of rawOptions) {
      if (typeof o === 'string') {
        extracted.push(o);
      } else if (typeof o === 'object' && o !== null) {
        // Handle object-style options (e.g., {text: 'foo', isCorrect: false})
        const obj = o as Record<string, unknown>;
        const str =
          typeof obj['text'] === 'string' ? obj['text'] :
          typeof obj['label'] === 'string' ? obj['label'] :
          typeof obj['value'] === 'string' ? obj['value'] :
          '';
        if (str.length > 0) extracted.push(str);
      }
    }
    options = Object.freeze(extracted);
  }

  // Type: use normalizeQuestionType from the existing utility (no duplication)
  const rawType = q['type'];
  const type = normalizeQuestionType(rawType, options.length > 0);

  // hasCorrectAnswer: true if correctAnswer is a non-empty string OR correctOptionIndex is a valid number
  const rawCorrectAnswer = q['correctAnswer'];
  const rawCorrectIndex = q['correctOptionIndex'];
  const hasCorrectAnswer =
    (typeof rawCorrectAnswer === 'string' && rawCorrectAnswer.trim().length > 0) ||
    (typeof rawCorrectIndex === 'number' && Number.isFinite(rawCorrectIndex) && rawCorrectIndex >= 0);

  // hasRubric: true if rubricCriteria or rubric is a non-empty, non-default string
  const rawRubric = q['rubricCriteria'] ?? q['rubric'];
  const rubricStr = typeof rawRubric === 'string' ? rawRubric.trim() : '';
  const DEFAULT_RUBRIC = 'Demonstrates understanding of core concepts.';
  const hasRubric = rubricStr.length > 0 && rubricStr !== DEFAULT_RUBRIC;

  return Object.freeze({
    id,
    questionText,
    type,
    options,
    hasCorrectAnswer,
    hasOptions: options.length > 0,
    hasRubric,
  } satisfies NormalizedQuestionForAnalysis);
}

/**
 * Builds an immutable AssignmentAnalysisContext from any input object.
 * Never throws. Never mutates the input.
 * Handles null, undefined, primitive, and malformed inputs gracefully.
 */
function buildContext(assignment: unknown): AssignmentAnalysisContext {
  if (assignment == null || typeof assignment !== 'object') {
    return Object.freeze({
      assignmentId: undefined,
      questionCount: 0,
      normalizedQuestions: Object.freeze([] as NormalizedQuestionForAnalysis[]),
      difficulty: undefined,
      estimatedDurationMinutes: undefined,
    });
  }

  const a = assignment as Record<string, unknown>;

  // Assignment ID
  const rawId = a['id'];
  const assignmentId =
    typeof rawId === 'string' && rawId.trim().length > 0
      ? rawId.trim()
      : undefined;

  // Questions: safely read array without mutating source
  const rawQuestions = a['questions'];
  const questionsArray: unknown[] = Array.isArray(rawQuestions) ? rawQuestions : [];

  // Extract normalized questions (filter nulls from malformed entries)
  const normalizedQuestions: NormalizedQuestionForAnalysis[] = [];
  for (const raw of questionsArray) {
    const extracted = extractNormalizedQuestion(raw);
    if (extracted !== null) {
      normalizedQuestions.push(extracted);
    }
  }

  // Difficulty: free-form string from assignment-level metadata
  const rawDifficulty = a['difficulty'];
  const difficulty =
    typeof rawDifficulty === 'string' && rawDifficulty.trim().length > 0
      ? rawDifficulty.trim()
      : undefined;

  // estimatedDurationMinutes: accept several common field names (duck-typing)
  let estimatedDurationMinutes: number | undefined = undefined;
  const rawDuration =
    a['estimatedDurationMinutes'] ??
    a['estimatedDuration'] ??
    a['durationMinutes'];

  if (typeof rawDuration === 'number' && Number.isFinite(rawDuration) && rawDuration >= 0) {
    estimatedDurationMinutes = rawDuration;
  }

  return Object.freeze({
    assignmentId,
    questionCount: normalizedQuestions.length,
    normalizedQuestions: Object.freeze(normalizedQuestions),
    difficulty,
    estimatedDurationMinutes,
  });
}

// ── Main Entry Point ──────────────────────────────────────────────────────────

/**
 * Analyzes an assignment and returns an AssignmentIntelligenceReport.
 *
 * @param assignment - Any object representing an assignment.
 *   Accepts AssignmentState, CanonicalAssignmentRecord, AssignmentDraft, or any
 *   unknown shape. Malformed input produces a valid (low-score) report, not an error.
 *
 * @param options - Optional configuration.
 *   `clock`: Injectable timestamp function for deterministic testing.
 *   Defaults to `() => new Date().toISOString()`.
 *
 * @returns AssignmentIntelligenceReport — pure data, safe to JSON-serialize.
 *
 * GUARANTEE: The input `assignment` object is never mutated by this function.
 */
export function analyzeAssignment(
  assignment: unknown,
  options?: IntelligenceAnalysisOptions
): AssignmentIntelligenceReport {
  // 1. Build immutable context from input (no mutations to assignment)
  const context = buildContext(assignment);

  // 2. Run all four analyzers (each is a pure function)
  const structuralResult = structuralAnalyzer(context);
  const varietyResult    = varietyAnalyzer(context);
  const difficultyResult = difficultyAnalyzer(context);
  const timeResult       = timeAnalyzer(context);

  // 3. Extract and clamp dimension scores
  const structuralScore = clampScore(structuralResult.dimension.score);
  const varietyScore    = clampScore(varietyResult.dimension.score);
  const difficultyScore = clampScore(difficultyResult.dimension.score);
  const timeFitScore    = clampScore(timeResult.dimension.score);

  // 4. Compute explainable weighted overall score
  //    Weights documented in SCORE_WEIGHTS constant (assignmentIntelligenceTypes.ts)
  const rawOverall =
    structuralScore * SCORE_WEIGHTS.structuralQuality +
    varietyScore    * SCORE_WEIGHTS.variety           +
    difficultyScore * SCORE_WEIGHTS.difficultyBalance +
    timeFitScore    * SCORE_WEIGHTS.timeFit;

  const overallScore = clampScore(rawOverall);

  // 5. Aggregate all findings and sort deterministically
  //    Stable order: warning → suggestion → info, then STRUCTURAL → VARIETY → DIFFICULTY → TIME, then ID
  const allFindings: IntelligenceFinding[] = [
    ...structuralResult.dimension.findings,
    ...varietyResult.dimension.findings,
    ...difficultyResult.dimension.findings,
    ...timeResult.dimension.findings,
  ];
  const sortedFindings = [...allFindings].sort(compareFindingsForSort);

  // 6. Generate timestamp (injectable clock for deterministic testing)
  const clock = options?.clock ?? (() => new Date().toISOString());
  const generatedAt = clock();

  // 7. Build and return immutable report
  return Object.freeze({
    assignmentId: context.assignmentId,
    overallScore,
    dimensions: Object.freeze({
      structuralQuality: Object.freeze(structuralResult.dimension),
      variety:           Object.freeze(varietyResult.dimension),
      difficultyBalance: Object.freeze(difficultyResult.dimension),
      timeFit:           Object.freeze(timeResult.dimension),
    }),
    findings: Object.freeze(sortedFindings),
    generatedAt,
    version: ENGINE_VERSION,
  } satisfies AssignmentIntelligenceReport);
}

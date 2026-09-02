/**
 * src/services/assignmentIntelligenceTypes.ts
 *
 * Phase D: Assignment Intelligence Engine — Core Type Contracts
 *
 * All types are pure data contracts. No React, no API calls, no side effects.
 *
 * Architecture:
 *   Assignment (any shape)
 *       ↓
 *   analyzeAssignment(assignment, options?)
 *       ↓
 *   AssignmentIntelligenceReport
 */

import type { SupportedQuestionType } from '../utils/questionNormalizer';

// ── Severity & Analyzer Classification ───────────────────────────────────────

/**
 * Severity level of a finding produced by an analyzer.
 *
 * - 'info'       : Informational; not a problem, just context.
 * - 'suggestion' : A moderate concern that could be improved.
 * - 'warning'    : A significant structural or quality problem.
 */
export type IntelligenceSeverity = 'info' | 'suggestion' | 'warning';

/**
 * Which analyzer produced a given finding.
 */
export type IntelligenceAnalyzerType =
  | 'STRUCTURAL'
  | 'VARIETY'
  | 'DIFFICULTY'
  | 'TIME';

// ── Finding ───────────────────────────────────────────────────────────────────

/**
 * A single explainable finding produced by an analyzer.
 * Findings are immutable value objects — never mutated after creation.
 */
export interface IntelligenceFinding {
  /** Stable, unique ID for this finding class. Used by consumers to deduplicate or filter. */
  readonly id: string;

  /** Which analyzer produced this finding. */
  readonly analyzer: IntelligenceAnalyzerType;

  /** Severity classification. */
  readonly severity: IntelligenceSeverity;

  /** Short human-readable title (suitable for UI cards). */
  readonly title: string;

  /** Detailed explanation of the issue or observation. */
  readonly description: string;

  /**
   * Question IDs affected by this finding.
   * Empty/absent if the finding is assignment-level rather than question-level.
   */
  readonly affectedQuestionIds?: readonly string[];

  /**
   * Actionable recommendation for the teacher.
   * Optional — some informational findings have no specific recommendation.
   */
  readonly recommendation?: string;
}

// ── Dimension ─────────────────────────────────────────────────────────────────

/**
 * Result of one analysis dimension.
 * Score is strictly 0–100 (clamped, never outside this range).
 */
export interface IntelligenceDimension {
  /** Computed quality score for this dimension. Always 0–100. */
  readonly score: number;

  /** One-sentence plain-language summary of this dimension's result. */
  readonly summary: string;

  /** All findings produced by this dimension's analyzer (may be empty). */
  readonly findings: readonly IntelligenceFinding[];
}

// ── Report ────────────────────────────────────────────────────────────────────

/**
 * Complete intelligence report for one assignment.
 *
 * This is the authoritative output of the Assignment Intelligence Engine.
 * It is pure data — no methods, no circular references.
 * Safe for JSON serialization.
 *
 * Reusable by:
 * - Assignment Health UI
 * - Copilot intelligence context
 * - Teacher recommendations
 * - Analytics systems
 */
export interface AssignmentIntelligenceReport {
  /** The assignment's ID, if present in the input. */
  readonly assignmentId?: string;

  /**
   * Weighted overall score across all dimensions. Always 0–100.
   *
   * Weights (documented here for full explainability):
   *   structuralQuality : 35%
   *   variety           : 20%
   *   difficultyBalance : 20%
   *   timeFit           : 25%
   */
  readonly overallScore: number;

  /** Per-dimension scores and findings. */
  readonly dimensions: {
    readonly structuralQuality: IntelligenceDimension;
    readonly variety: IntelligenceDimension;
    readonly difficultyBalance: IntelligenceDimension;
    readonly timeFit: IntelligenceDimension;
  };

  /**
   * All findings across all dimensions, deduplicated and ordered by:
   * 1. Severity (warning → suggestion → info)
   * 2. Analyzer (STRUCTURAL → VARIETY → DIFFICULTY → TIME)
   * 3. Finding ID (stable alphabetical sort within same severity+analyzer)
   */
  readonly findings: readonly IntelligenceFinding[];

  /** ISO 8601 timestamp of when this report was generated. */
  readonly generatedAt: string;

  /**
   * Schema version of this report format.
   * Increment when the shape changes incompatibly.
   */
  readonly version: string;
}

// ── Analyzer Context ──────────────────────────────────────────────────────────

/**
 * Per-question representation used internally by all analyzers.
 * Extracted from the raw assignment input without mutating it.
 */
export interface NormalizedQuestionForAnalysis {
  readonly id: string;
  readonly questionText: string;
  readonly type: SupportedQuestionType;
  readonly options: readonly string[];
  readonly hasCorrectAnswer: boolean;
  readonly hasOptions: boolean;
  readonly hasRubric: boolean;
}

/**
 * Immutable analysis context passed to every analyzer.
 * Built once by the orchestrator; never mutated by analyzers.
 */
export interface AssignmentAnalysisContext {
  readonly assignmentId?: string;
  readonly questionCount: number;
  readonly normalizedQuestions: readonly NormalizedQuestionForAnalysis[];

  /**
   * Assignment-level difficulty string (free-form, e.g. "easy", "warm_up", "Intermediate").
   * May be absent.
   */
  readonly difficulty?: string;

  /**
   * Teacher-specified target duration in minutes.
   * Read from `estimatedDurationMinutes` field on the input object, if present.
   * May be absent when not set by teacher.
   */
  readonly estimatedDurationMinutes?: number;
}

/**
 * Return value of a single analyzer.
 * Each analyzer produces exactly one IntelligenceDimension.
 */
export interface AnalyzerResult {
  readonly dimension: IntelligenceDimension;
}

/**
 * Functional interface for an analyzer.
 * All analyzers are pure functions: given the same context, always produce the same result.
 */
export type AssignmentAnalyzer = (context: AssignmentAnalysisContext) => AnalyzerResult;

// ── Analysis Options ──────────────────────────────────────────────────────────

/**
 * Options for `analyzeAssignment`.
 * All optional — the engine works with defaults.
 */
export interface IntelligenceAnalysisOptions {
  /**
   * Injectable clock function for deterministic testing.
   * Defaults to `() => new Date().toISOString()`.
   *
   * Pass `() => '2024-01-01T00:00:00.000Z'` in tests to freeze `generatedAt`.
   */
  clock?: () => string;
}

// ── Score Weights (exported for documentation / testing) ──────────────────────

/**
 * Official scoring weights for the overall score formula.
 * These are exported so tests can verify explainability.
 *
 * overallScore = round(
 *   structuralQuality × SCORE_WEIGHTS.structuralQuality +
 *   variety           × SCORE_WEIGHTS.variety +
 *   difficultyBalance × SCORE_WEIGHTS.difficultyBalance +
 *   timeFit           × SCORE_WEIGHTS.timeFit
 * )
 */
export const SCORE_WEIGHTS = {
  structuralQuality: 0.35,
  variety: 0.20,
  difficultyBalance: 0.20,
  timeFit: 0.25,
} as const;

/** Engine version. Increment when report schema changes incompatibly. */
export const INTELLIGENCE_ENGINE_VERSION = '1.0.0' as const;

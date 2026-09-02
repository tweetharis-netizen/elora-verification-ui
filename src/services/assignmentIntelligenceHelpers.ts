/**
 * src/services/assignmentIntelligenceHelpers.ts
 *
 * Phase D: Shared internal utility functions for the Assignment Intelligence Engine.
 *
 * These are extracted to a separate module to avoid circular dependencies between:
 *   assignmentIntelligenceService.ts → analyzers → assignmentIntelligenceService.ts
 *
 * PURE FUNCTIONS. No side effects. No imports from other engine modules.
 */

import type {
  IntelligenceSeverity,
  IntelligenceAnalyzerType,
  IntelligenceFinding,
} from './assignmentIntelligenceTypes';

/**
 * Clamps a score to the [0, 100] range and rounds to nearest integer.
 * All dimension scores and the overall score MUST pass through this.
 */
export function clampScore(score: number): number {
  if (!Number.isFinite(score)) return 0;
  return Math.min(100, Math.max(0, Math.round(score)));
}

/**
 * Builds a stable, unique finding ID string.
 * Format: "ANALYZER_TYPE:FINDING_KEY"
 * Example: "STRUCTURAL:MISSING_QUESTION_TEXT"
 */
export function buildFindingId(
  analyzer: IntelligenceAnalyzerType,
  key: string
): string {
  return `${analyzer}:${key}`;
}

// ── Severity & Analyzer Ordering ──────────────────────────────────────────────

export const SEVERITY_ORDER: Readonly<Record<IntelligenceSeverity, number>> = {
  warning:    0,
  suggestion: 1,
  info:       2,
} as const;

export const ANALYZER_ORDER: Readonly<Record<IntelligenceAnalyzerType, number>> = {
  STRUCTURAL: 0,
  VARIETY:    1,
  DIFFICULTY: 2,
  TIME:       3,
} as const;

/**
 * Deterministic sort comparator for findings.
 * Order: warning → suggestion → info, then by analyzer, then by finding ID.
 */
export function compareFindingsForSort(
  a: IntelligenceFinding,
  b: IntelligenceFinding
): number {
  const severityDiff = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
  if (severityDiff !== 0) return severityDiff;

  const analyzerDiff = ANALYZER_ORDER[a.analyzer] - ANALYZER_ORDER[b.analyzer];
  if (analyzerDiff !== 0) return analyzerDiff;

  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

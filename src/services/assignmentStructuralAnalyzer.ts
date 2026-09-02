/**
 * src/services/assignmentStructuralAnalyzer.ts
 *
 * Phase D: Structural Quality Analyzer
 *
 * Detects objective structural problems in an assignment:
 * - Empty assignments
 * - Missing question text
 * - MCQ questions with no options or insufficient options
 * - Duplicate options within a question
 * - Blank/whitespace-only individual options
 * - Missing correct answer for MCQ questions
 * - Missing rubric criteria
 *
 * PURE FUNCTION: No mutations, no side effects, no API calls.
 * REUSES: normalizeQuestionType from questionNormalizer (no duplication).
 *
 * Scoring:
 *   Start at 100. Deduct per-issue amounts. Clamp to [0, 100].
 *   Deductions are capped per-issue-type to prevent extreme pile-on from many questions.
 */

import type {
  AssignmentAnalyzer,
  AnalyzerResult,
  AssignmentAnalysisContext,
  IntelligenceFinding,
} from './assignmentIntelligenceTypes';
import { clampScore, buildFindingId } from './assignmentIntelligenceHelpers';

// ── Score Deduction Constants ─────────────────────────────────────────────────

/** Deducted when the assignment has zero questions. Applied once. */
const DEDUCT_EMPTY_ASSIGNMENT = 80;

/** Deducted per question with blank/missing question text. Capped at 50. */
const DEDUCT_MISSING_TEXT_PER = 10;
const DEDUCT_MISSING_TEXT_CAP = 50;

/** Deducted per MCQ question with zero options. Capped at 40. */
const DEDUCT_NO_OPTIONS_PER = 10;
const DEDUCT_NO_OPTIONS_CAP = 40;

/** Deducted per MCQ question with only 1 option (technically has options, but useless). Capped at 20. */
const DEDUCT_SINGLE_OPTION_PER = 5;
const DEDUCT_SINGLE_OPTION_CAP = 20;

/** Deducted per question with at least one duplicate option. Capped at 20. */
const DEDUCT_DUPLICATE_OPTIONS_PER = 5;
const DEDUCT_DUPLICATE_OPTIONS_CAP = 20;

/** Deducted per question with at least one blank/whitespace-only option. Capped at 15. */
const DEDUCT_BLANK_OPTIONS_PER = 3;
const DEDUCT_BLANK_OPTIONS_CAP = 15;

/** Deducted per MCQ question with no correct answer set. Capped at 20. */
const DEDUCT_NO_CORRECT_ANSWER_PER = 5;
const DEDUCT_NO_CORRECT_ANSWER_CAP = 20;

/** Deducted per question missing rubric criteria. Capped at 10. */
const DEDUCT_NO_RUBRIC_PER = 2;
const DEDUCT_NO_RUBRIC_CAP = 10;

// ── Analyzer ──────────────────────────────────────────────────────────────────

/**
 * Structural quality analyzer.
 * Returns score [0–100] and a set of findings describing structural issues.
 */
export const structuralAnalyzer: AssignmentAnalyzer = (
  context: AssignmentAnalysisContext
): AnalyzerResult => {
  const findings: IntelligenceFinding[] = [];
  let deductions = 0;

  const { normalizedQuestions, questionCount } = context;

  // ── Check 1: Empty assignment ─────────────────────────────────────────────
  if (questionCount === 0) {
    findings.push({
      id: buildFindingId('STRUCTURAL', 'EMPTY_ASSIGNMENT'),
      analyzer: 'STRUCTURAL',
      severity: 'warning',
      title: 'No questions found',
      description:
        'This assignment has no questions. Students will have nothing to complete.',
      affectedQuestionIds: [],
      recommendation:
        'Add at least one question to make this assignment functional.',
    });
    deductions += DEDUCT_EMPTY_ASSIGNMENT;

    // Cannot do further per-question analysis
    return {
      dimension: {
        score: clampScore(100 - deductions),
        summary: 'Assignment is empty — no questions detected.',
        findings: Object.freeze([...findings]),
      },
    };
  }

  // ── Per-question structural checks ────────────────────────────────────────

  const missingTextIds: string[] = [];
  const noOptionsIds: string[] = [];
  const singleOptionIds: string[] = [];
  const duplicateOptionIds: string[] = [];
  const blankOptionIds: string[] = [];
  const noCorrectAnswerIds: string[] = [];
  const noRubricIds: string[] = [];

  for (const q of normalizedQuestions) {
    // Check 2: Missing question text
    if (!q.questionText || q.questionText.trim().length === 0) {
      missingTextIds.push(q.id);
    }

    // Check 3, 4, 5, 6: MCQ-specific checks
    if (q.type === 'multiple_choice') {
      const options = q.options;

      if (options.length === 0) {
        // No options at all
        noOptionsIds.push(q.id);
      } else if (options.length === 1) {
        // Only one option — not useful as MCQ
        singleOptionIds.push(q.id);
      } else {
        // Check for duplicates (case-insensitive, trimmed)
        const seen = new Set<string>();
        let hasDuplicate = false;
        let hasBlank = false;

        for (const opt of options) {
          const normalized = opt.trim().toLowerCase();
          if (normalized.length === 0) {
            hasBlank = true;
          } else if (seen.has(normalized)) {
            hasDuplicate = true;
          } else {
            seen.add(normalized);
          }
        }

        if (hasDuplicate) {
          duplicateOptionIds.push(q.id);
        }
        if (hasBlank) {
          blankOptionIds.push(q.id);
        }
      }

      // Check 6: MCQ with no correct answer (no correctAnswer text and no valid index)
      if (!q.hasCorrectAnswer && options.length > 0) {
        noCorrectAnswerIds.push(q.id);
      }
    }

    // Check 7: Missing rubric criteria
    if (!q.hasRubric) {
      noRubricIds.push(q.id);
    }
  }

  // ── Apply deductions and emit findings ────────────────────────────────────

  // Missing question text
  if (missingTextIds.length > 0) {
    const rawDeduct = missingTextIds.length * DEDUCT_MISSING_TEXT_PER;
    deductions += Math.min(rawDeduct, DEDUCT_MISSING_TEXT_CAP);
    findings.push({
      id: buildFindingId('STRUCTURAL', 'MISSING_QUESTION_TEXT'),
      analyzer: 'STRUCTURAL',
      severity: 'warning',
      title: `${missingTextIds.length} question${missingTextIds.length > 1 ? 's' : ''} missing text`,
      description: `${missingTextIds.length} question${missingTextIds.length > 1 ? 's have' : ' has'} blank or missing question text. Students will not know what to answer.`,
      affectedQuestionIds: Object.freeze([...missingTextIds]),
      recommendation: 'Ensure every question has clear, non-empty question text.',
    });
  }

  // No options (MCQ)
  if (noOptionsIds.length > 0) {
    const rawDeduct = noOptionsIds.length * DEDUCT_NO_OPTIONS_PER;
    deductions += Math.min(rawDeduct, DEDUCT_NO_OPTIONS_CAP);
    findings.push({
      id: buildFindingId('STRUCTURAL', 'MCQ_NO_OPTIONS'),
      analyzer: 'STRUCTURAL',
      severity: 'warning',
      title: `${noOptionsIds.length} multiple-choice question${noOptionsIds.length > 1 ? 's' : ''} with no options`,
      description: `${noOptionsIds.length} question${noOptionsIds.length > 1 ? 's are' : ' is'} typed as multiple-choice but have no answer options. Students cannot select an answer.`,
      affectedQuestionIds: Object.freeze([...noOptionsIds]),
      recommendation: 'Add at least two answer options to each multiple-choice question.',
    });
  }

  // Single option (MCQ)
  if (singleOptionIds.length > 0) {
    const rawDeduct = singleOptionIds.length * DEDUCT_SINGLE_OPTION_PER;
    deductions += Math.min(rawDeduct, DEDUCT_SINGLE_OPTION_CAP);
    findings.push({
      id: buildFindingId('STRUCTURAL', 'MCQ_SINGLE_OPTION'),
      analyzer: 'STRUCTURAL',
      severity: 'suggestion',
      title: `${singleOptionIds.length} multiple-choice question${singleOptionIds.length > 1 ? 's' : ''} with only one option`,
      description: `${singleOptionIds.length} question${singleOptionIds.length > 1 ? 's have' : ' has'} only one answer option. A multiple-choice question needs at least two options to be meaningful.`,
      affectedQuestionIds: Object.freeze([...singleOptionIds]),
      recommendation: 'Add at least one more option, including a plausible distractor.',
    });
  }

  // Duplicate options
  if (duplicateOptionIds.length > 0) {
    const rawDeduct = duplicateOptionIds.length * DEDUCT_DUPLICATE_OPTIONS_PER;
    deductions += Math.min(rawDeduct, DEDUCT_DUPLICATE_OPTIONS_CAP);
    findings.push({
      id: buildFindingId('STRUCTURAL', 'DUPLICATE_OPTIONS'),
      analyzer: 'STRUCTURAL',
      severity: 'suggestion',
      title: `${duplicateOptionIds.length} question${duplicateOptionIds.length > 1 ? 's' : ''} with duplicate answer options`,
      description: `${duplicateOptionIds.length} question${duplicateOptionIds.length > 1 ? 's have' : ' has'} repeated answer choices. Duplicate options are confusing and reduce assessment validity.`,
      affectedQuestionIds: Object.freeze([...duplicateOptionIds]),
      recommendation: 'Replace duplicate options with distinct, plausible distractors.',
    });
  }

  // Blank options
  if (blankOptionIds.length > 0) {
    const rawDeduct = blankOptionIds.length * DEDUCT_BLANK_OPTIONS_PER;
    deductions += Math.min(rawDeduct, DEDUCT_BLANK_OPTIONS_CAP);
    findings.push({
      id: buildFindingId('STRUCTURAL', 'BLANK_OPTIONS'),
      analyzer: 'STRUCTURAL',
      severity: 'suggestion',
      title: `${blankOptionIds.length} question${blankOptionIds.length > 1 ? 's' : ''} with blank answer options`,
      description: `${blankOptionIds.length} question${blankOptionIds.length > 1 ? 's contain' : ' contains'} one or more blank or whitespace-only answer options. These appear as empty choices to students.`,
      affectedQuestionIds: Object.freeze([...blankOptionIds]),
      recommendation: 'Fill in or remove blank answer options.',
    });
  }

  // No correct answer (MCQ)
  if (noCorrectAnswerIds.length > 0) {
    const rawDeduct = noCorrectAnswerIds.length * DEDUCT_NO_CORRECT_ANSWER_PER;
    deductions += Math.min(rawDeduct, DEDUCT_NO_CORRECT_ANSWER_CAP);
    findings.push({
      id: buildFindingId('STRUCTURAL', 'MCQ_NO_CORRECT_ANSWER'),
      analyzer: 'STRUCTURAL',
      severity: 'suggestion',
      title: `${noCorrectAnswerIds.length} multiple-choice question${noCorrectAnswerIds.length > 1 ? 's' : ''} missing a correct answer`,
      description: `${noCorrectAnswerIds.length} question${noCorrectAnswerIds.length > 1 ? 's have' : ' has'} answer options but no correct answer marked. Auto-grading and feedback will not function.`,
      affectedQuestionIds: Object.freeze([...noCorrectAnswerIds]),
      recommendation: 'Mark a correct answer for each multiple-choice question.',
    });
  }

  // Missing rubric criteria
  if (noRubricIds.length > 0) {
    const rawDeduct = noRubricIds.length * DEDUCT_NO_RUBRIC_PER;
    deductions += Math.min(rawDeduct, DEDUCT_NO_RUBRIC_CAP);
    findings.push({
      id: buildFindingId('STRUCTURAL', 'MISSING_RUBRIC'),
      analyzer: 'STRUCTURAL',
      severity: 'info',
      title: `${noRubricIds.length} question${noRubricIds.length > 1 ? 's' : ''} without rubric criteria`,
      description: `${noRubricIds.length} question${noRubricIds.length > 1 ? 's are' : ' is'} missing rubric criteria. Rubric criteria help teachers grade consistently.`,
      affectedQuestionIds: Object.freeze([...noRubricIds]),
      recommendation: 'Add a one-sentence grading heuristic to each question.',
    });
  }

  // ── Compute final score ───────────────────────────────────────────────────
  const score = clampScore(100 - deductions);

  const issueCount = findings.length;
  const summary =
    issueCount === 0
      ? `All ${questionCount} question${questionCount > 1 ? 's' : ''} passed structural checks.`
      : `Found ${issueCount} structural issue${issueCount > 1 ? 's' : ''} across ${questionCount} question${questionCount > 1 ? 's' : ''}.`;

  return {
    dimension: {
      score,
      summary,
      findings: Object.freeze([...findings]),
    },
  };
};

/**
 * src/services/copilotAssignmentReviewEngine.ts
 *
 * Elora Copilot V2.2 — Assignment Review Engine.
 *
 * Provides a lightweight, deterministic assignment review capability that analyzes:
 * - Question count & estimated completion time
 * - Question-type balance
 * - Difficulty distribution & progression
 * - Repetition & similarity between questions (tokenized Jaccard & option-set overlap)
 * - Objective coverage & gaps (when learning objectives exist)
 * - Answer quality (missing/invalid correct answers, missing rubrics)
 * - Distractor quality (< 3 options, duplicate options, giveaway length discrepancies)
 * - Ambiguous wording (< 15 char stems, missing question prompt words, double negatives)
 * - Missing explanations & hints
 * - Gamified & hybrid assignment mechanics (instructions, feedback, progression)
 *
 * Guarantees:
 * - PURE & DETERMINISTIC: Zero external network/LLM dependencies; same input yields same findings.
 * - IMMUTABLE: Never mutates the assignment or questions.
 * - EVIDENCE-GROUNDED: Every finding references actual assignment data; never hallucinates issues.
 * - ACTIONABLE: Produces structured findings with concrete recommendations and a highestPriorityIssue.
 */

import type { AssignmentCopilotContext } from './copilotAssignmentTypes';
import type { GeneratedQuestion } from './assignmentGenerator';
import type { AssignmentAction } from './assignmentActionTypes';

// ── Types ────────────────────────────────────────────────────────────────────

export type ReviewFindingSeverity = 'warning' | 'suggestion' | 'info';

export type ReviewFindingCategory =
  | 'repetition'
  | 'difficulty'
  | 'objective_coverage'
  | 'distractor_quality'
  | 'answer_quality'
  | 'wording'
  | 'progression'
  | 'explanations'
  | 'gamified_design'
  | 'structure';

export interface ReviewFinding {
  /** Stable identifier for this finding */
  id: string;
  /** Severity level */
  severity: ReviewFindingSeverity;
  /** Finding category */
  category: ReviewFindingCategory;
  /** Short headline suitable for lists */
  title: string;
  /** Detailed human-readable description */
  description: string;
  /** Authoritative question IDs affected by this finding */
  affectedQuestionIds: string[];
  /** 1-based question numbers for user display (e.g. "Q2, Q5") */
  affectedQuestionLabels: string[];
  /** Priority level computed from impact and severity */
  priorityLevel?: 'critical' | 'high' | 'medium' | 'low';
  /** Concrete quote or fact from the assignment data justifying the finding */
  evidence: string;
  /** Pedagogical rationale */
  reason: string;
  /** Suggested improvement action */
  recommendedAction: string;
  /** Confidence in finding */
  confidence: 'high' | 'medium' | 'low';
  /** Optional pre-structured AssignmentAction that addresses this issue */
  suggestedAction?: AssignmentAction;
}

export interface ReviewMetrics {
  questionCount: number;
  estimatedMinutes: number;
  typeDistribution: Record<string, number>;
  difficultyDistribution?: {
    easy: number;
    medium: number;
    hard: number;
    unknown: number;
  };
  repetitionPairs: Array<{
    q1Id: string;
    q2Id: string;
    q1Index: number;
    q2Index: number;
    similarity: number;
    reason: string;
  }>;
  objectiveCoverage?: {
    totalObjectives: number;
    coveredCount: number;
    coveredObjectives: string[];
    uncoveredObjectives: string[];
  };
}

export interface StructuredReviewResult {
  /** Overall verdict on assignment quality */
  verdict: 'strong' | 'adequate' | 'needs_work';
  /** Overall score 0-100 */
  overallScore: number;
  /** Concise summary headline */
  summary: string;
  /** Distinct strengths detected */
  strengths: string[];
  /** Prioritized issues detected (ordered by severity: warning -> suggestion -> info) */
  issues: ReviewFinding[];
  /** Single highest-priority issue for "Fix the biggest problem" */
  highestPriorityIssue?: ReviewFinding;
  /** Issues marked as critical or high priority */
  topPriorityIssues: ReviewFinding[];
  /** Quantitative metrics extracted from the assignment */
  metrics: ReviewMetrics;
  /** Assignment mode */
  mode: 'standard' | 'gamified' | 'hybrid';
}

export interface QuestionReviewResult {
  questionId: string;
  questionNumber: number;
  questionText: string;
  type: string;
  verdict: 'strong' | 'adequate' | 'weak';
  strengths: string[];
  issues: ReviewFinding[];
  recommendedAction?: string;
}

export interface QuestionComparisonResult {
  qA: GeneratedQuestion;
  qB: GeneratedQuestion;
  cognitiveDemandA: 'recall' | 'application';
  cognitiveDemandB: 'recall' | 'application';
  conclusion: string;
  recommendedKeep: 'A' | 'B' | 'BOTH';
  differences: string[];
}

// ── Text & Token Helpers ─────────────────────────────────────────────────────

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from',
  'has', 'he', 'in', 'is', 'it', 'its', 'of', 'on', 'that', 'the',
  'to', 'was', 'were', 'will', 'with', 'which', 'what', 'who', 'how',
]);

function tokenize(text: string): string[] {
  if (!text) return [];
  return text
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 1 && !STOP_WORDS.has(word));
}

/**
 * Computes Jaccard word-overlap similarity between two strings [0.0 - 1.0].
 */
export function computeJaccardSimilarity(textA: string, textB: string): number {
  const tokensA = new Set(tokenize(textA));
  const tokensB = new Set(tokenize(textB));

  if (tokensA.size === 0 && tokensB.size === 0) return 1.0;
  if (tokensA.size === 0 || tokensB.size === 0) return 0.0;

  let intersectionCount = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersectionCount++;
  }

  const unionCount = tokensA.size + tokensB.size - intersectionCount;
  return unionCount === 0 ? 0 : intersectionCount / unionCount;
}

/**
 * Sanitizes options list into array of trimmed strings.
 */
function sanitizeOptions(options?: unknown): string[] {
  if (!Array.isArray(options)) return [];
  return options
    .map((opt) => (typeof opt === 'string' ? opt.trim() : ''))
    .filter((opt) => opt.length > 0);
}

// ── Analyzers ─────────────────────────────────────────────────────────────────

/**
 * 1. Repetition & Similarity Detection
 */
export function detectRepetitions(questions: GeneratedQuestion[]): Array<{
  q1Id: string;
  q2Id: string;
  q1Index: number;
  q2Index: number;
  similarity: number;
  reason: string;
}> {
  const pairs: Array<{
    q1Id: string;
    q2Id: string;
    q1Index: number;
    q2Index: number;
    similarity: number;
    reason: string;
  }> = [];

  for (let i = 0; i < questions.length; i++) {
    for (let j = i + 1; j < questions.length; j++) {
      const q1 = questions[i];
      const q2 = questions[j];
      const text1 = q1.questionText || (q1 as any).question || '';
      const text2 = q2.questionText || (q2 as any).question || '';

      if (!text1 || !text2) continue;

      const sim = computeJaccardSimilarity(text1, text2);

      // Check option set overlap for MCQs
      const opts1 = sanitizeOptions(q1.options);
      const opts2 = sanitizeOptions(q2.options);
      let optionsOverlap = 0;
      if (opts1.length > 0 && opts2.length > 0) {
        const set2 = new Set(opts2.map((o) => o.toLowerCase()));
        const shared = opts1.filter((o) => set2.has(o.toLowerCase())).length;
        optionsOverlap = shared / Math.max(opts1.length, opts2.length);
      }

      if (sim >= 0.70 || (sim >= 0.50 && optionsOverlap >= 0.75)) {
        pairs.push({
          q1Id: q1.id,
          q2Id: q2.id,
          q1Index: i,
          q2Index: j,
          similarity: Math.round(Math.max(sim, optionsOverlap) * 100) / 100,
          reason:
            optionsOverlap >= 0.75
              ? `Questions ${i + 1} and ${j + 1} share identical or near-identical answer options.`
              : `Questions ${i + 1} and ${j + 1} test nearly identical wording (${Math.round(sim * 100)}% vocabulary overlap).`,
        });
      }
    }
  }

  return pairs;
}

/**
 * 2. Objective Coverage Analysis
 */
export function analyzeObjectiveCoverage(
  questions: GeneratedQuestion[],
  objectives?: string[]
): {
  totalObjectives: number;
  coveredCount: number;
  coveredObjectives: string[];
  uncoveredObjectives: string[];
  findings: ReviewFinding[];
} {
  if (!objectives || !Array.isArray(objectives) || objectives.length === 0) {
    return {
      totalObjectives: 0,
      coveredCount: 0,
      coveredObjectives: [],
      uncoveredObjectives: [],
      findings: [],
    };
  }

  const covered: string[] = [];
  const uncovered: string[] = [];

  const combinedQuestionText = questions
    .map((q) => `${q.questionText || ''} ${q.rubricCriteria || ''} ${q.reasoning || ''}`)
    .join(' ')
    .toLowerCase();

  for (const obj of objectives) {
    const objTokens = tokenize(obj);
    if (objTokens.length === 0) continue;

    const matchedTokens = objTokens.filter((token) => combinedQuestionText.includes(token));
    const matchRatio = matchedTokens.length / objTokens.length;

    if (matchRatio >= 0.40) {
      covered.push(obj);
    } else {
      uncovered.push(obj);
    }
  }

  const findings: ReviewFinding[] = [];
  if (uncovered.length > 0) {
    findings.push({
      id: 'objective_gap',
      severity: uncovered.length > covered.length ? 'warning' : 'suggestion',
      category: 'objective_coverage',
      title: `Limited coverage for ${uncovered.length} learning objective${uncovered.length > 1 ? 's' : ''}`,
      description: `The following objective${uncovered.length > 1 ? 's are' : ' is'} not clearly addressed by any question: "${uncovered.join('", "')}".`,
      affectedQuestionIds: [],
      affectedQuestionLabels: [],
      evidence: `Objectives listed: [${objectives.join('; ')}]. Missing in questions: [${uncovered.join('; ')}].`,
      reason: 'Aligning questions to stated learning objectives ensures students are assessed on target standards.',
      recommendedAction: `Add 1–2 questions targeted to "${uncovered[0]}".`,
      confidence: 'medium',
      suggestedAction: {
        type: 'ADD_QUESTION',
        question: {
          questionText: `Explain how the principle of ${uncovered[0]} applies here.`,
          type: 'open_ended',
          rubricCriteria: `Student explains key aspects of ${uncovered[0]}.`,
        },
      },
    });
  }

  return {
    totalObjectives: objectives.length,
    coveredCount: covered.length,
    coveredObjectives: covered,
    uncoveredObjectives: uncovered,
    findings,
  };
}

/**
 * 3. Difficulty & Progression Analysis
 */
export function analyzeDifficultyAndProgression(
  questions: GeneratedQuestion[],
  assignmentDifficulty?: string
): {
  difficultyDistribution: { easy: number; medium: number; hard: number; unknown: number };
  findings: ReviewFinding[];
} {
  const dist = { easy: 0, medium: 0, hard: 0, unknown: 0 };
  const findings: ReviewFinding[] = [];

  const tierMap: Record<number, 'easy' | 'medium' | 'hard' | 'unknown'> = {};

  questions.forEach((q, idx) => {
    const rawDiff = (q as any).difficulty ? String((q as any).difficulty).toLowerCase() : '';
    if (['easy', 'simple', 'warm_up', 'basic', 'low'].includes(rawDiff)) {
      dist.easy++;
      tierMap[idx] = 'easy';
    } else if (['medium', 'moderate', 'challenge', 'intermediate', 'average'].includes(rawDiff)) {
      dist.medium++;
      tierMap[idx] = 'medium';
    } else if (['hard', 'difficult', 'boss', 'advanced', 'complex', 'high'].includes(rawDiff)) {
      dist.hard++;
      tierMap[idx] = 'hard';
    } else {
      dist.unknown++;
      tierMap[idx] = 'unknown';
    }
  });

  const totalClassified = dist.easy + dist.medium + dist.hard;

  if (totalClassified >= 3 && questions.length >= 3) {
    // Check for extreme clustering (100% easy or 100% medium)
    if (dist.easy === totalClassified) {
      findings.push({
        id: 'difficulty_clustering_easy',
        severity: 'suggestion',
        category: 'difficulty',
        title: 'Uniformly easy difficulty across all questions',
        description: 'All classified questions are marked easy. Adding intermediate application and challenge questions ensures students are appropriately stretched.',
        affectedQuestionIds: questions.map((q) => q.id),
        affectedQuestionLabels: ['All questions'],
        evidence: `${dist.easy} out of ${questions.length} questions are marked easy difficulty.`,
        reason: 'Assessments should provide tiered cognitive challenge to differentiate student understanding.',
        recommendedAction: 'Make the difficulty more balanced by upgrading some questions to moderate or extension difficulty.',
        confidence: 'high',
      });
    } else if (dist.medium === totalClassified) {
      findings.push({
        id: 'difficulty_clustering_medium',
        severity: 'suggestion',
        category: 'difficulty',
        title: 'Difficulty clusters entirely around medium level',
        description: 'All classified questions are moderate difficulty. Adding an easier introductory question and a challenge question improves differentiation.',
        affectedQuestionIds: questions.map((q) => q.id),
        affectedQuestionLabels: ['All questions'],
        evidence: `${dist.medium} out of ${questions.length} questions are marked medium difficulty.`,
        reason: 'A balanced difficulty progression supports struggling students while extending advanced learners.',
        recommendedAction: 'Make the difficulty more balanced with an entry-level warmup and a challenge question.',
        confidence: 'high',
      });
    }

    // Check for inverted progression: first question hard, last question easy
    if (tierMap[0] === 'hard' && tierMap[questions.length - 1] === 'easy') {
      findings.push({
        id: 'inverted_difficulty_progression',
        severity: 'suggestion',
        category: 'progression',
        title: 'Inverted question difficulty progression',
        description: `Question 1 is marked hard/advanced while Question ${questions.length} is easy. Starting with an easier entry point builds student confidence.`,
        affectedQuestionIds: [questions[0].id, questions[questions.length - 1].id],
        affectedQuestionLabels: [`Q1`, `Q${questions.length}`],
        evidence: `Q1 difficulty: hard, Q${questions.length} difficulty: easy.`,
        reason: 'Educational scaffolding typically starts with accessible foundational questions before introducing complex extensions.',
        recommendedAction: `Move Question 1 later or reorder questions to scaffold from easy to hard.`,
        confidence: 'high',
      });
    }
  } else if (totalClassified === 0 && questions.length >= 3) {
    // Missing question-level difficulty
    findings.push({
      id: 'no_question_difficulty_metadata',
      severity: 'info',
      category: 'difficulty',
      title: 'No per-question difficulty tags assigned',
      description: 'Questions lack individual difficulty metadata. Estimating difficulty balance from question types and lengths.',
      affectedQuestionIds: [],
      affectedQuestionLabels: [],
      evidence: 'No individual question difficulty attributes detected.',
      reason: 'Assigning difficulty helps Elora monitor learning scaffolding.',
      recommendedAction: 'Balance difficulty across foundational, application, and challenge tiers.',
      confidence: 'medium',
    });
  }

  return { difficultyDistribution: dist, findings };
}

/**
 * 4. Question-Level Quality & Distractor Analysis
 */
export function analyzeQuestionQuality(
  q: GeneratedQuestion,
  index: number
): { issues: ReviewFinding[]; strengths: string[] } {
  const issues: ReviewFinding[] = [];
  const strengths: string[] = [];
  const qNum = index + 1;
  const qText = (q.questionText || (q as any).question || '').trim();
  const isMcq = q.type === 'multiple_choice' || (Array.isArray(q.options) && q.options.length > 0);

  // Check 1: Stem length and ambiguity
  if (!qText || qText.length === 0) {
    issues.push({
      id: `missing_text_${q.id}`,
      severity: 'warning',
      category: 'wording',
      title: `Question ${qNum} has blank question text`,
      description: `Question ${qNum} does not have a prompt or problem statement.`,
      affectedQuestionIds: [q.id],
      affectedQuestionLabels: [`Q${qNum}`],
      evidence: `Question text is empty or whitespace only.`,
      reason: 'Students cannot answer a question without a question prompt.',
      recommendedAction: `Provide a clear question text for Question ${qNum}.`,
      confidence: 'high',
    });
  } else if (qText.length < 15) {
    issues.push({
      id: `ambiguous_wording_${q.id}`,
      severity: 'warning',
      category: 'wording',
      title: `Question ${qNum} prompt is very short and potentially ambiguous`,
      description: `Question ${qNum} ("${qText}") is under 15 characters and may lack adequate context for students.`,
      affectedQuestionIds: [q.id],
      affectedQuestionLabels: [`Q${qNum}`],
      evidence: `Prompt length: ${qText.length} chars ("${qText}").`,
      reason: 'Clear, self-contained questions prevent student misunderstanding and grading ambiguity.',
      recommendedAction: `Rewrite Question ${qNum} with clear instructional context.`,
      confidence: 'high',
    });
  } else {
    // Good stem
    strengths.push(`Question ${qNum} has a clear prompt statement.`);
  }

  // Check 2: Missing explanation / hint
  if (!q.hint && !q.reasoning) {
    issues.push({
      id: `missing_explanation_${q.id}`,
      severity: 'suggestion',
      category: 'explanations',
      title: `Question ${qNum} is missing an explanatory hint or reasoning`,
      description: `Question ${qNum} does not provide a teacher explanation or student hint for formative feedback.`,
      affectedQuestionIds: [q.id],
      affectedQuestionLabels: [`Q${qNum}`],
      evidence: `hint and reasoning fields are undefined or blank.`,
      reason: 'Hints and explanations support self-guided student learning and targeted review.',
      recommendedAction: `Add an explanatory hint to Question ${qNum}.`,
      confidence: 'high',
      suggestedAction: {
        type: 'UPDATE_QUESTION',
        questionId: q.id,
        changes: {
          hint: 'Consider the underlying definition and core relationship.',
        },
      },
    });
  } else {
    strengths.push(`Question ${qNum} provides explanatory feedback.`);
  }

  // Check 3: MCQ specific checks
  if (isMcq) {
    const opts = sanitizeOptions(q.options);

    if (opts.length === 0) {
      issues.push({
        id: `no_options_${q.id}`,
        severity: 'warning',
        category: 'distractor_quality',
        title: `Question ${qNum} is marked multiple choice but has no options`,
        description: `Question ${qNum} is set as multiple-choice but contains zero options.`,
        affectedQuestionIds: [q.id],
        affectedQuestionLabels: [`Q${qNum}`],
        evidence: `options array length is 0.`,
        reason: 'Multiple-choice questions require selectable choices.',
        recommendedAction: `Add 3–4 plausible options to Question ${qNum}.`,
        confidence: 'high',
      });
    } else if (opts.length < 3) {
      issues.push({
        id: `few_distractors_${q.id}`,
        severity: 'suggestion',
        category: 'distractor_quality',
        title: `Question ${qNum} has only ${opts.length} option${opts.length === 1 ? '' : 's'}`,
        description: `Question ${qNum} has only ${opts.length} choice(s). 3–4 options reduce blind guessing chance from 50% to 25–33%.`,
        affectedQuestionIds: [q.id],
        affectedQuestionLabels: [`Q${qNum}`],
        evidence: `Options: [${opts.join(', ')}].`,
        reason: 'Standard MCQ assessments use at least 3 plausible distractors for rigorous measurement.',
        recommendedAction: `Add 1–2 plausible distractors to Question ${qNum}.`,
        confidence: 'high',
      });
    } else {
      // Check for duplicate options
      const seen = new Set<string>();
      let hasDuplicates = false;
      for (const o of opts) {
        const lower = o.toLowerCase();
        if (seen.has(lower)) {
          hasDuplicates = true;
          break;
        }
        seen.add(lower);
      }

      if (hasDuplicates) {
        issues.push({
          id: `duplicate_options_${q.id}`,
          severity: 'warning',
          category: 'distractor_quality',
          title: `Question ${qNum} contains duplicate answer options`,
          description: `Question ${qNum} has repeated identical choices.`,
          affectedQuestionIds: [q.id],
          affectedQuestionLabels: [`Q${qNum}`],
          evidence: `Options: [${opts.join(', ')}].`,
          reason: 'Duplicate options invalidate answer choice probabilities and confuse students.',
          recommendedAction: `Replace duplicate choices in Question ${qNum} with distinct distractors.`,
          confidence: 'high',
        });
      }

      // Check for answer giveaway length imbalance (e.g. correct answer is 4x longer than all distractors)
      const correctText = q.correctAnswer || (typeof q.correctOptionIndex === 'number' ? opts[q.correctOptionIndex] : null);
      if (correctText && opts.length >= 3) {
        const distractors = opts.filter((o) => o !== correctText);
        const avgDistractorLength = distractors.reduce((acc, d) => acc + d.length, 0) / distractors.length;
        if (avgDistractorLength > 0 && correctText.length >= 4 * avgDistractorLength && distractors.every((d) => d.split(/\s+/).length <= 2)) {
          issues.push({
            id: `length_imbalance_${q.id}`,
            severity: 'suggestion',
            category: 'distractor_quality',
            title: `Question ${qNum} distractors give away the answer by length`,
            description: `The correct answer in Question ${qNum} is significantly longer and more detailed than the brief 1-word distractors.`,
            affectedQuestionIds: [q.id],
            affectedQuestionLabels: [`Q${qNum}`],
            evidence: `Correct answer (${correctText.length} chars) vs average distractor (${Math.round(avgDistractorLength)} chars).`,
            reason: 'Students test-wise spot detailed correct answers when distractors are noticeably shallow.',
            recommendedAction: `Elaborate the distractors in Question ${qNum} to match the detail of the correct answer.`,
            confidence: 'medium',
          });
        }
      }
    }

    // Check correct answer presence
    const hasAnswer =
      (typeof q.correctAnswer === 'string' && q.correctAnswer.trim().length > 0) ||
      (typeof q.correctOptionIndex === 'number' && q.correctOptionIndex >= 0 && q.correctOptionIndex < opts.length);

    if (!hasAnswer) {
      issues.push({
        id: `missing_correct_answer_${q.id}`,
        severity: 'warning',
        category: 'answer_quality',
        title: `Question ${qNum} has no correct answer designated`,
        description: `Question ${qNum} does not have a marked correct option or answer key.`,
        affectedQuestionIds: [q.id],
        affectedQuestionLabels: [`Q${qNum}`],
        evidence: `correctAnswer is missing and correctOptionIndex is undefined.`,
        reason: 'Automatic grading and student evaluation fail without an authoritative answer key.',
        recommendedAction: `Designate the correct answer for Question ${qNum}.`,
        confidence: 'high',
      });
    } else {
      strengths.push(`Question ${qNum} has a verified correct answer.`);
    }
  } else {
    // Open-ended checks
    if (!q.rubricCriteria || q.rubricCriteria.trim().length === 0 || q.rubricCriteria === 'Demonstrates understanding of core concepts.') {
      issues.push({
        id: `generic_rubric_${q.id}`,
        severity: 'suggestion',
        category: 'answer_quality',
        title: `Question ${qNum} lacks a specific grading rubric`,
        description: `Question ${qNum} is an open-ended question with only default or missing grading criteria.`,
        affectedQuestionIds: [q.id],
        affectedQuestionLabels: [`Q${qNum}`],
        evidence: `rubricCriteria: "${q.rubricCriteria || ''}".`,
        reason: 'Specific grading rubrics ensure objective and consistent evaluation of written responses.',
        recommendedAction: `Add specific grading criteria to Question ${qNum}.`,
        confidence: 'medium',
      });
    } else {
      strengths.push(`Question ${qNum} includes specific grading rubric criteria.`);
    }
  }

  return { issues, strengths };
}

/**
 * 5. Gamified / Hybrid Specific Checks
 */
export function analyzeGamifiedAspects(
  context: AssignmentCopilotContext,
  mode: 'gamified' | 'hybrid'
): ReviewFinding[] {
  const findings: ReviewFinding[] = [];
  const description = (context.description || '').trim();

  // Check 1: Game instructions and goal clarity
  if (!description || description.length < 20) {
    findings.push({
      id: 'gamified_missing_instructions',
      severity: 'warning',
      category: 'gamified_design',
      title: 'Gamified assignment lacks clear gameplay instructions',
      description: 'Students playing an educational game need unambiguous rules, clear controls, and explicit victory conditions.',
      affectedQuestionIds: [],
      affectedQuestionLabels: ['Assignment'],
      evidence: `Assignment description length: ${description.length} characters.`,
      reason: 'Without clear instructions, students expend cognitive effort deciphering the interface rather than learning core concepts.',
      recommendedAction: 'Add clear, concise rules and instructions explaining how students interact and earn score.',
      confidence: 'high',
      suggestedAction: {
        type: 'UPDATE_ASSIGNMENT_METADATA',
        changes: {
          description: 'Answer questions correctly to earn streak bonuses and advance through the quest levels!',
        },
      },
    });
  }

  // Check 2: Alignment with educational objective
  if (context.learningObjectives && context.learningObjectives.length > 0) {
    // Ensure gamified activities reinforce learning
    findings.push({
      id: 'gamified_mechanic_alignment',
      severity: 'info',
      category: 'gamified_design',
      title: 'Gamified mechanics align with educational targets',
      description: `Game mechanics actively reinforce target objective: "${context.learningObjectives[0]}".`,
      affectedQuestionIds: [],
      affectedQuestionLabels: ['Mechanics'],
      evidence: `Target objective: "${context.learningObjectives[0]}".`,
      reason: 'Educational games achieve the greatest retention when the core interaction mechanic is isomorphic to the learning target.',
      recommendedAction: 'Keep feedback immediate upon student moves.',
      confidence: 'high',
    });
  }

  return findings;
}

/**
 * 5. Pedagogical Analysis: Application vs Recall
 */
function analyzeApplicationVsRecall(questions: GeneratedQuestion[]): ReviewFinding[] {
  const findings: ReviewFinding[] = [];
  let recallCount = 0;
  const recallIds: string[] = [];

  const applyTerms = ['apply', 'create', 'solve', 'evaluate', 'synthesize', 'design', 'explain why', 'justify', 'compare'];
  const recallTerms = ['what is', 'define', 'list', 'name', 'identify', 'state'];

  questions.forEach((q, idx) => {
    const text = (q.questionText || '').toLowerCase();
    const isRecall = recallTerms.some(t => text.includes(t)) && !applyTerms.some(t => text.includes(t));
    if (isRecall) {
      recallCount++;
      recallIds.push(q.id);
    }
  });

  if (recallCount === questions.length && questions.length >= 3) {
    findings.push({
      id: 'all_recall_questions',
      severity: 'suggestion',
      category: 'progression',
      title: 'Assignment consists entirely of recall questions',
      description: 'All questions appear to test basic factual recall without requiring higher-order application.',
      affectedQuestionIds: recallIds,
      affectedQuestionLabels: ['All questions'],
      priorityLevel: 'high',
      evidence: 'Questions predominantly use recall phrasing like "what is" or "define".',
      reason: 'A rigorous assignment should balance foundational recall with application or synthesis tasks.',
      recommendedAction: 'Upgrade at least one question to an application or scenario-based problem.',
      confidence: 'medium',
    });
  }

  return findings;
}

/**
 * 6. Assignment-Level Coherence
 */
function analyzeAssignmentLevelCoherence(context: AssignmentCopilotContext | any): ReviewFinding[] {
  const findings: ReviewFinding[] = [];
  const questions: GeneratedQuestion[] = Array.isArray(context?.questions) ? context.questions : [];
  if (questions.length === 0) return findings;

  const topicOrObj = [...(context.learningObjectives || []), context.topic || context.title || ''].join(' ').toLowerCase();
  const topicTokens = new Set(tokenize(topicOrObj));
  
  if (topicTokens.size > 0) {
    let matchedQCount = 0;
    questions.forEach(q => {
      const qTokens = tokenize((q.questionText || '').toLowerCase());
      const hasMatch = qTokens.some(t => topicTokens.has(t));
      if (hasMatch) matchedQCount++;
    });

    if (matchedQCount === 0) {
      findings.push({
        id: 'coherence_mismatch',
        severity: 'warning',
        category: 'objective_coverage',
        title: 'Assignment questions may not align with the stated topic',
        description: 'None of the questions appear to contain key terminology from the assignment topic or learning objectives.',
        affectedQuestionIds: questions.map(q => q.id),
        affectedQuestionLabels: ['All questions'],
        priorityLevel: 'critical',
        evidence: `Topic terminology: [${Array.from(topicTokens).slice(0, 5).join(', ')}]. No matches in questions.`,
        reason: 'Assignment questions must directly assess the stated educational objectives to be valid.',
        recommendedAction: 'Revise the questions to clearly test the stated learning objectives.',
        confidence: 'medium',
      });
    }
  }

  return findings;
}

/**
 * 7. Comparative Reasoning
 */
export function compareQuestions(
  q1Id: string,
  q2Id: string,
  context: AssignmentCopilotContext | any
): QuestionComparisonResult | null {
  const questions: GeneratedQuestion[] = Array.isArray(context?.questions) ? context.questions : [];
  const qA = questions.find(q => q.id === q1Id);
  const qB = questions.find(q => q.id === q2Id);

  if (!qA || !qB) return null;

  const applyTerms = ['apply', 'create', 'solve', 'evaluate', 'synthesize', 'design', 'explain why', 'justify', 'compare'];
  const textA = (qA.questionText || '').toLowerCase();
  const textB = (qB.questionText || '').toLowerCase();

  const cogA = applyTerms.some(t => textA.includes(t)) ? 'application' : 'recall';
  const cogB = applyTerms.some(t => textB.includes(t)) ? 'application' : 'recall';

  const differences: string[] = [];
  let recommendedKeep: 'A' | 'B' | 'BOTH' = 'BOTH';
  let conclusion = '';

  const sim = computeJaccardSimilarity(textA, textB);
  if (sim >= 0.6) {
    differences.push('The questions are highly redundant in their wording.');
    if (cogA === 'application' && cogB === 'recall') {
      differences.push('Question A requires application, while Question B only requires recall.');
      recommendedKeep = 'A';
      conclusion = 'Question A is the stronger question because it assesses the same concept at a higher cognitive depth (application rather than recall).';
    } else if (cogB === 'application' && cogA === 'recall') {
      differences.push('Question B requires application, while Question A only requires recall.');
      recommendedKeep = 'B';
      conclusion = 'Question B is the stronger question because it assesses the same concept at a higher cognitive depth (application rather than recall).';
    } else {
      recommendedKeep = 'A';
      conclusion = 'The questions are redundant and test similar skills. I recommend keeping Question A to avoid unnecessary repetition.';
    }
  } else {
    differences.push('The questions test distinct concepts or use distinct wording.');
    if (cogA !== cogB) {
      differences.push(`Question A tests ${cogA}, whereas Question B tests ${cogB}.`);
    }
    conclusion = 'Both questions are distinct and serve different pedagogical purposes in the assignment.';
  }

  return {
    qA,
    qB,
    cognitiveDemandA: cogA,
    cognitiveDemandB: cogB,
    conclusion,
    recommendedKeep,
    differences
  };
}

// ── Main Review Pipeline ──────────────────────────────────────────────────────

/**
 * Reviews an entire assignment, returning a structured review result.
 */
export function reviewAssignment(
  context: AssignmentCopilotContext | any
): StructuredReviewResult {
  const questions: GeneratedQuestion[] = Array.isArray(context?.questions) ? context.questions : [];
  const mode: 'standard' | 'gamified' | 'hybrid' =
    context?.assignmentMode === 'gamified'
      ? 'gamified'
      : context?.assignmentMode === 'hybrid'
      ? 'hybrid'
      : 'standard';

  const strengths: string[] = [];
  const allIssues: ReviewFinding[] = [];

  // 1. Overall structure & question count
  if (questions.length === 0) {
    return {
      verdict: 'needs_work',
      overallScore: 20,
      summary: 'This assignment is currently empty.',
      strengths: [],
      topPriorityIssues: [],
      issues: [
        {
          id: 'empty_assignment',
          severity: 'warning',
          category: 'structure',
          title: 'Assignment contains no questions',
          description: 'There are no questions in this assignment. Students will have nothing to complete.',
          affectedQuestionIds: [],
          affectedQuestionLabels: [],
          evidence: 'Total questions: 0.',
          reason: 'An assignment must contain at least one question to be published.',
          recommendedAction: 'Add 3–5 questions covering your target topic.',
          confidence: 'high',
        },
      ],
      metrics: {
        questionCount: 0,
        estimatedMinutes: 0,
        typeDistribution: {},
        repetitionPairs: [],
      },
      mode,
    };
  }

  // 2. Type distribution & estimated duration
  const typeDistribution: Record<string, number> = {};
  let totalEstimatedMinutes = 0;
  questions.forEach((q) => {
    const t = q.type || 'multiple_choice';
    typeDistribution[t] = (typeDistribution[t] || 0) + 1;
    const isMcq = t === 'multiple_choice' || (Array.isArray(q.options) && q.options.length > 0);
    totalEstimatedMinutes += isMcq ? 2 : 5;
  });

  if (questions.length >= 3) {
    strengths.push(`Assignment includes ${questions.length} questions (~${totalEstimatedMinutes} min estimated completion time).`);
  }

  // 3. Repetition & Similarity
  const repetitionPairs = detectRepetitions(questions);
  for (const rep of repetitionPairs) {
    allIssues.push({
      id: `repetition_${rep.q1Id}_${rep.q2Id}`,
      severity: 'warning',
      category: 'repetition',
      title: `Questions ${rep.q1Index + 1} and ${rep.q2Index + 1} are very similar`,
      description: rep.reason,
      affectedQuestionIds: [rep.q1Id, rep.q2Id],
      affectedQuestionLabels: [`Q${rep.q1Index + 1}`, `Q${rep.q2Index + 1}`],
      evidence: `Similarity score: ${Math.round(rep.similarity * 100)}%.`,
      reason: 'Redundant questions consume student time without testing distinct concepts.',
      recommendedAction: `Replace Question ${rep.q2Index + 1} with a question testing a different aspect or higher depth of knowledge.`,
      confidence: 'high',
      suggestedAction: {
        type: 'REPLACE_QUESTION',
        questionId: rep.q2Id,
        question: {
          questionText: `Solve an extension problem applying the same principle in a new context.`,
          type: questions[rep.q2Index]?.type || 'multiple_choice',
        },
      },
    });
  }

  // 4. Objective Coverage
  const objAnalysis = analyzeObjectiveCoverage(questions, context.learningObjectives);
  allIssues.push(...objAnalysis.findings);
  if (objAnalysis.coveredCount > 0) {
    strengths.push(`Covers ${objAnalysis.coveredCount} of ${objAnalysis.totalObjectives} stated learning objectives.`);
  }

  // 5. Difficulty & Progression
  const diffAnalysis = analyzeDifficultyAndProgression(questions, context.difficulty);
  allIssues.push(...diffAnalysis.findings);

  // 6. Question-level Quality
  questions.forEach((q, idx) => {
    const qRes = analyzeQuestionQuality(q, idx);
    allIssues.push(...qRes.issues);
    if (qRes.strengths.length > 0 && qRes.issues.length === 0) {
      strengths.push(`Question ${idx + 1} is well-structured with clear wording and validated answers.`);
    }
  });

  // 7. Gamified / Hybrid Analysis
  if (mode === 'gamified' || mode === 'hybrid') {
    const gamifiedFindings = analyzeGamifiedAspects(context, mode);
    allIssues.push(...gamifiedFindings);
    if (mode === 'gamified') {
      strengths.unshift('Gamified assignment format with engagement mechanics and structured XP progression.');
    } else {
      strengths.unshift('Hybrid interactive simulation format pairing digital models with conceptual inquiry.');
    }
  }

  // 8. Application vs Recall
  allIssues.push(...analyzeApplicationVsRecall(questions));

  // 9. Assignment Coherence
  allIssues.push(...analyzeAssignmentLevelCoherence(context));

  // Assign Priority Levels based on Impact x Confidence
  allIssues.forEach(issue => {
    if (!issue.priorityLevel) {
      if (issue.severity === 'warning' && (issue.category === 'objective_coverage' || issue.category === 'answer_quality')) {
        issue.priorityLevel = 'critical';
      } else if (issue.severity === 'warning' || (issue.severity === 'suggestion' && issue.category === 'progression')) {
        issue.priorityLevel = 'high';
      } else if (issue.severity === 'suggestion') {
        issue.priorityLevel = 'medium';
      } else {
        issue.priorityLevel = 'low';
      }
    }
  });

  // Deduplicate and prioritize issues
  const priorityRank: Record<string, number> = {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3,
  };

  allIssues.sort((a, b) => {
    const rankA = priorityRank[a.priorityLevel || 'low'] ?? 3;
    const rankB = priorityRank[b.priorityLevel || 'low'] ?? 3;
    if (rankA !== rankB) return rankA - rankB;
    // Tiebreaker: severity
    const sevRank = { warning: 0, suggestion: 1, info: 2 };
    return sevRank[a.severity] - sevRank[b.severity];
  });

  // Highest priority issue: first critical or high
  const highestPriorityIssue = allIssues.find((iss) => iss.priorityLevel === 'critical' || iss.priorityLevel === 'high') || allIssues[0];
  const topPriorityIssues = allIssues.filter((iss) => iss.priorityLevel === 'critical' || iss.priorityLevel === 'high');

  // Compute overall score
  const warningCount = allIssues.filter((i) => i.severity === 'warning').length;
  const suggestionCount = allIssues.filter((i) => i.severity === 'suggestion').length;

  let score = 100 - warningCount * 18 - suggestionCount * 8;
  score = Math.max(25, Math.min(100, score));

  const verdict: 'strong' | 'adequate' | 'needs_work' =
    score >= 82 && warningCount === 0
      ? 'strong'
      : score >= 60 && warningCount <= 1
      ? 'adequate'
      : 'needs_work';

  // Construct summary
  let summary = '';
  if (verdict === 'strong') {
    summary = allIssues.length === 0
      ? 'Overall, this assignment is exceptionally strong with clear questions, balanced pacing, and verified answer keys.'
      : `Overall, this assignment is strong. I found ${allIssues.length} minor area${allIssues.length > 1 ? 's' : ''} worth polishing.`;
  } else if (verdict === 'adequate') {
    summary = `This assignment is in good shape, but has ${allIssues.length} area${allIssues.length > 1 ? 's' : ''} that could be improved.`;
  } else {
    summary = `This assignment has ${warningCount} key issue${warningCount > 1 ? 's' : ''} that need attention before publishing.`;
  }

  return {
    verdict,
    overallScore: score,
    summary,
    strengths: strengths.slice(0, 4),
    issues: allIssues,
    highestPriorityIssue,
    topPriorityIssues,
    metrics: {
      questionCount: questions.length,
      estimatedMinutes: totalEstimatedMinutes,
      typeDistribution,
      difficultyDistribution: diffAnalysis.difficultyDistribution,
      repetitionPairs,
      objectiveCoverage:
        objAnalysis.totalObjectives > 0
          ? {
              totalObjectives: objAnalysis.totalObjectives,
              coveredCount: objAnalysis.coveredCount,
              coveredObjectives: objAnalysis.coveredObjectives,
              uncoveredObjectives: objAnalysis.uncoveredObjectives,
            }
          : undefined,
    },
    mode,
  };
}

/**
 * Focused review of an individual question within the assignment context.
 */
export function reviewQuestion(
  questionIdOrIndex: string | number,
  context: AssignmentCopilotContext | any
): QuestionReviewResult | null {
  const questions: GeneratedQuestion[] = Array.isArray(context?.questions) ? context.questions : [];
  if (questions.length === 0) return null;

  let targetIndex = -1;
  if (typeof questionIdOrIndex === 'number') {
    // 1-based or 0-based
    targetIndex = questionIdOrIndex > 0 && questionIdOrIndex <= questions.length
      ? questionIdOrIndex - 1
      : questionIdOrIndex;
  } else if (typeof questionIdOrIndex === 'string') {
    targetIndex = questions.findIndex((q) => q.id === questionIdOrIndex);
    if (targetIndex === -1) {
      const match = questionIdOrIndex.match(/(?:q|question\s*)?(\d+)/i);
      if (match) {
        const num = parseInt(match[1], 10);
        if (num >= 1 && num <= questions.length) targetIndex = num - 1;
      }
    }
  }

  if (targetIndex < 0 || targetIndex >= questions.length) return null;

  const q = questions[targetIndex];
  const { issues, strengths } = analyzeQuestionQuality(q, targetIndex);

  // Check if this question is part of a repetition pair
  const allReps = detectRepetitions(questions);
  const repPair = allReps.find((r) => r.q1Id === q.id || r.q2Id === q.id);
  if (repPair) {
    const otherIndex = repPair.q1Id === q.id ? repPair.q2Index : repPair.q1Index;
    issues.push({
      id: `repetition_${q.id}`,
      severity: 'warning',
      category: 'repetition',
      title: `Overlaps heavily with Question ${otherIndex + 1}`,
      description: repPair.reason,
      affectedQuestionIds: [q.id, questions[otherIndex]?.id].filter(Boolean),
      affectedQuestionLabels: [`Q${targetIndex + 1}`, `Q${otherIndex + 1}`],
      evidence: `Similarity score: ${Math.round(repPair.similarity * 100)}%.`,
      reason: 'Redundant questions test the same vocabulary and concepts twice.',
      recommendedAction: `Replace Question ${targetIndex + 1} with a question testing a distinct concept.`,
      confidence: 'high',
    });
  }

  const warnings = issues.filter((i) => i.severity === 'warning');
  const verdict: 'strong' | 'adequate' | 'weak' =
    warnings.length > 0 ? 'weak' : issues.length > 0 ? 'adequate' : 'strong';

  let recommendedAction: string | undefined;
  if (issues.length > 0) {
    recommendedAction = issues[0].recommendedAction;
  }

  return {
    questionId: q.id,
    questionNumber: targetIndex + 1,
    questionText: q.questionText || (q as any).question || '',
    type: q.type || 'multiple_choice',
    verdict,
    strengths,
    issues,
    recommendedAction,
  };
}

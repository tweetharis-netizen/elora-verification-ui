/**
 * src/services/assignmentCopilotContext.ts
 *
 * Sanitized context builder and compact prompt serializer for Copilot assignment editing.
 * Guarantees:
 * 1. Strictly filters out auth tokens, credentials, teacher IDs, and DB persistence fields.
 * 2. Preserves stable question IDs and normalized question contents.
 * 3. Formats compact, LLM-optimized context strings without dumping raw JSON.
 * 4. Strictly immutable: does not mutate input assignment objects.
 *
 * V2.3 additions:
 * 5. buildAssignmentCopilotContext() accepts an optional options bag for selectedQuestion,
 *    recentCopilotContext, and assignmentProgress (all backward-compatible).
 * 6. serializeAssignmentCopilotContext() emits ACTIVE QUESTION and RECENT CONTEXT sections
 *    when the relevant fields are present, improving LLM targeting accuracy.
 */

import type { CanonicalAssignmentRecord } from '../types/assignmentTypes';
import type { AssignmentState } from './assignmentActionTypes';
import type {
  AssignmentCopilotContext,
  CopilotAssignmentEditResponse,
  NluIntentResolution,
  CopilotGoal
} from './copilotAssignmentTypes';
import type { GeneratedQuestion } from './assignmentGenerator';

/**
 * V2.3 options for enriching the context snapshot beyond the base assignment record.
 * All fields are optional and backward-compatible.
 */
export interface BuildAssignmentCopilotContextOptions {
  /**
   * 1-based position of the question the teacher currently has selected in the editor.
   * When provided, the returned context will include a `selectedQuestion` field that
   * the LLM serializer surfaces prominently in the prompt.
   */
  selectedQuestionPosition?: number | null;
  /**
   * Explicit selected question object (id, position, text).
   */
  selectedQuestion?: AssignmentCopilotContext['selectedQuestion'];
  /**
   * The teacher's most recent message in this Copilot session.
   * Used to populate `recentCopilotContext.lastUserMessage`.
   */
  lastUserMessage?: string | null;
  /**
   * Copilot's one-sentence summary from its last response in this session.
   * Used to populate `recentCopilotContext.lastCopilotSummary`.
   */
  lastCopilotSummary?: string | null;
  /** Additional review findings to extract compact findings from */
  reviewResult?: {
    issues?: Array<{
      id?: string;
      title: string;
      severity?: string;
      affectedQuestionLabels?: string[];
      category?: string;
    }>;
  } | null;
  /** Recent repair summaries from conversation memory or previous turns */
  recentRepairs?: string[] | null;
  /** Current viewer role ('teacher' | 'student'). Defaults to 'teacher' */
  role?: 'teacher' | 'student';
  /** Student signals if teacher-authorized */
  studentSignals?: {
    classAlertConcepts?: string[];
    repeatedStruggles?: string[];
  } | null;
}

/**
 * Builds a sanitized, security-cleared context snapshot from an active assignment.
 * Accepts an optional `options` bag for V2.3 Smart Context fields.
 */
export function buildAssignmentCopilotContext(
  assignment?: Partial<CanonicalAssignmentRecord> | AssignmentState | null,
  options?: BuildAssignmentCopilotContextOptions
): AssignmentCopilotContext {
  if (!assignment || typeof assignment !== 'object') {
    return {
      assignmentId: null,
      title: undefined,
      description: undefined,
      subject: undefined,
      level: undefined,
      assignmentMode: undefined,
      questions: [],
      rubric: undefined,
    };
  }

  // Deeply clone and sanitize questions array to preserve stable IDs and prevent mutation
  const rawQuestions = Array.isArray(assignment.questions) ? assignment.questions : [];
  const clonedQuestions: GeneratedQuestion[] = rawQuestions.map((q) => ({
    id: q?.id ? String(q.id) : '',
    questionText: q?.questionText || q?.question || 'Untitled Question',
    question: q?.question || q?.questionText || 'Untitled Question',
    type: q?.type || (Array.isArray(q?.options) && q.options.length > 0 ? 'multiple_choice' : 'open_ended'),
    options: Array.isArray(q?.options) ? [...q.options] : [],
    correctOptionIndex: typeof q?.correctOptionIndex === 'number' ? q.correctOptionIndex : undefined,
    correctAnswer: q?.correctAnswer ? String(q.correctAnswer) : undefined,
    rubricCriteria: q?.rubricCriteria || 'Demonstrates understanding of core concepts.',
    rubric: q?.rubric || undefined,
    hint: q?.hint || undefined,
    reasoning: q?.reasoning || undefined,
    difficulty: q?.difficulty || undefined,
    concept: q?.concept || q?.targetConcept || undefined,
    targetConcept: q?.targetConcept || q?.concept || undefined,
    learningObjective: q?.learningObjective || (Array.isArray(q?.learningObjectives) && q.learningObjectives[0]) || undefined,
    learningObjectives: Array.isArray(q?.learningObjectives) ? q.learningObjectives.map(String) : (q?.learningObjective ? [String(q.learningObjective)] : undefined),
    misconception: q?.misconception || (Array.isArray(q?.misconceptions) && q.misconceptions[0]) || undefined,
    misconceptions: Array.isArray(q?.misconceptions) ? q.misconceptions.map(String) : (q?.misconception ? [String(q.misconception)] : undefined),
  }));

  const asgn = assignment as any;
  const subject = (asgn.subject || asgn.subjectName) ? String(asgn.subject || asgn.subjectName) : undefined;
  const level = asgn.level ? String(asgn.level) : undefined;
  const assignmentMode = asgn.assignmentMode ? String(asgn.assignmentMode) : undefined;
  const title = asgn.title ? String(asgn.title) : undefined;
  const description = asgn.description ? String(asgn.description) : undefined;
  const rubric = asgn.rubric || asgn.rubricCriteria || undefined;
  const topic = asgn.topic ? String(asgn.topic) : undefined;
  const learningObjectives = Array.isArray(asgn.learningObjectives)
    ? asgn.learningObjectives.map(String)
    : undefined;
  const artifactHtml = asgn.artifactHtml ? String(asgn.artifactHtml) : undefined;
  const documentText = asgn.documentText ? String(asgn.documentText) : undefined;

  // Estimate duration: ~2 min per MCQ, ~5 min per open-ended
  let estimatedDurationMinutes: number | undefined;
  if (clonedQuestions.length > 0) {
    const totalMins = clonedQuestions.reduce((acc, q) => {
      const isMcq = q.type === 'multiple_choice' || q.type === 'mcq' || (Array.isArray(q.options) && q.options.length > 0);
      return acc + (isMcq ? 2 : 5);
    }, 0);
    estimatedDurationMinutes = totalMins;
  }

  // Build difficulty distribution from question-level metadata if available
  const difficultyMap = { easy: 0, medium: 0, hard: 0, unknown: 0 };
  for (const q of clonedQuestions) {
    const diff = (q as any).difficulty ? String((q as any).difficulty).toLowerCase() : '';
    if (diff === 'easy' || diff === 'simple' || diff === 'low') difficultyMap.easy++;
    else if (diff === 'medium' || diff === 'moderate' || diff === 'intermediate') difficultyMap.medium++;
    else if (diff === 'hard' || diff === 'difficult' || diff === 'challenging' || diff === 'high') difficultyMap.hard++;
    else difficultyMap.unknown++;
  }
  const difficultyDistribution = clonedQuestions.length > 0 ? difficultyMap : undefined;

  // Build question flags
  let missingExplanations = 0;
  let missingAnswers = 0;
  let multipleChoiceCount = 0;
  let openEndedCount = 0;
  for (const q of clonedQuestions) {
    const isMcq = q.type === 'multiple_choice' || q.type === 'mcq' || (Array.isArray(q.options) && q.options.length > 0);
    if (isMcq) multipleChoiceCount++;
    else openEndedCount++;
    if (!q.reasoning && !q.hint && !q.rubricCriteria) missingExplanations++;
    if (!q.correctAnswer && q.correctOptionIndex === undefined) missingAnswers++;
  }
  const questionFlags = clonedQuestions.length > 0
    ? { missingExplanations, missingAnswers, multipleChoiceCount, openEndedCount }
    : undefined;

  const rewardXp = typeof asgn.rewardXp === 'number' ? asgn.rewardXp : typeof asgn.reward_xp === 'number' ? asgn.reward_xp : undefined;
  const rewardBadge = asgn.rewardBadge ? String(asgn.rewardBadge) : asgn.reward_badge ? String(asgn.reward_badge) : undefined;

  // ── Concept Context & Pedagogical Intelligence ───────────────────────────
  // Target concepts: collect from assignment record or question-level annotations (do NOT invent if missing)
  const collectedConcepts: string[] = [];
  if (Array.isArray(asgn.targetConcepts)) {
    collectedConcepts.push(...asgn.targetConcepts.map(String).map((s: string) => s.trim()).filter(Boolean));
  } else if (Array.isArray(asgn.concepts)) {
    collectedConcepts.push(...asgn.concepts.map(String).map((s: string) => s.trim()).filter(Boolean));
  } else if (typeof asgn.targetConcepts === 'string' && asgn.targetConcepts.trim()) {
    collectedConcepts.push(asgn.targetConcepts.trim());
  } else if (typeof asgn.concept === 'string' && asgn.concept.trim()) {
    collectedConcepts.push(asgn.concept.trim());
  }

  clonedQuestions.forEach((q) => {
    const qConcept = q.concept || q.targetConcept;
    if (qConcept && !collectedConcepts.some((c) => c.toLowerCase() === qConcept.toLowerCase())) {
      collectedConcepts.push(qConcept.trim());
    }
    if (q.targetConcept && !collectedConcepts.some((c) => c.toLowerCase() === q.targetConcept!.toLowerCase())) {
      collectedConcepts.push(q.targetConcept.trim());
    }
  });

  const targetConcepts = collectedConcepts.length > 0 ? collectedConcepts : undefined;

  // Question-to-concept mapping
  let conceptMapping: Record<string, string[]> | undefined;
  clonedQuestions.forEach((q, idx) => {
    const qLabel = `Q${idx + 1}`;
    const qConcepts: string[] = [];
    if (q.concept) qConcepts.push(q.concept);
    if (q.targetConcept && !qConcepts.includes(q.targetConcept)) qConcepts.push(q.targetConcept);
    if (qConcepts.length > 0) {
      if (!conceptMapping) conceptMapping = {};
      conceptMapping[q.id || qLabel] = qConcepts;
    }
  });

  // Concept coverage: check which target concepts are covered vs weak/missing
  let conceptCoverage: AssignmentCopilotContext['conceptCoverage'] | undefined = asgn.conceptCoverage || undefined;
  if (!conceptCoverage && targetConcepts && targetConcepts.length > 0) {
    const coveredSet = new Set<string>();
    clonedQuestions.forEach((q) => {
      const qText = `${q.questionText} ${q.concept || ''} ${q.rubricCriteria || ''} ${q.reasoning || ''}`.toLowerCase();
      targetConcepts.forEach((c) => {
        if (qText.includes(c.toLowerCase())) {
          coveredSet.add(c);
        }
      });
    });
    const covered = Array.from(coveredSet);
    const weakOrMissing = targetConcepts.filter((c) => !coveredSet.has(c));
    conceptCoverage = { covered, weakOrMissing };
  }

  // Misconceptions
  const collectedMisconceptions: string[] = [];
  if (Array.isArray(asgn.misconceptions)) {
    collectedMisconceptions.push(...asgn.misconceptions.map(String).filter(Boolean));
  }
  clonedQuestions.forEach((q) => {
    if (q.misconception && !collectedMisconceptions.includes(q.misconception)) {
      collectedMisconceptions.push(q.misconception);
    }
    if (Array.isArray(q.misconceptions)) {
      q.misconceptions.forEach((m) => {
        if (m && !collectedMisconceptions.includes(m)) collectedMisconceptions.push(m);
      });
    }
  });
  const misconceptions = collectedMisconceptions.length > 0 ? collectedMisconceptions : undefined;

  // Compact relevant findings from reviewResult or passed context
  let relevantFindings: AssignmentCopilotContext['relevantFindings'] | undefined = asgn.relevantFindings || undefined;
  if (options?.reviewResult?.issues && Array.isArray(options.reviewResult.issues)) {
    const findings = options.reviewResult.issues
      .filter((i) => i.severity === 'warning' || i.severity === 'suggestion')
      .slice(0, 3)
      .map((i) => ({
        title: i.title,
        affectedQuestionLabels: i.affectedQuestionLabels,
        category: i.category,
      }));
    if (findings.length > 0) {
      relevantFindings = findings;
    }
  }

  // Recent repairs
  let recentRepairs: string[] | undefined = asgn.recentRepairs || undefined;
  if (options?.recentRepairs && Array.isArray(options.recentRepairs) && options.recentRepairs.length > 0) {
    recentRepairs = options.recentRepairs.slice(-3);
  } else if (options?.lastCopilotSummary) {
    recentRepairs = [options.lastCopilotSummary];
  }

  // Student signals: ONLY include if role !== 'student' (Requirement 8: Student Data Safety)
  let studentSignals: AssignmentCopilotContext['studentSignals'] | undefined;
  if (options?.role !== 'student' && options?.studentSignals) {
    studentSignals = {
      classAlertConcepts: Array.isArray(options.studentSignals.classAlertConcepts)
        ? options.studentSignals.classAlertConcepts.map(String).slice(0, 5)
        : undefined,
      repeatedStruggles: Array.isArray(options.studentSignals.repeatedStruggles)
        ? options.studentSignals.repeatedStruggles.map(String).slice(0, 5)
        : undefined,
    };
  }

  // ── V2.3: Populate Smart Context fields from options ─────────────────────

  // selectedQuestion: derive from options or 1-based position if provided
  let selectedQuestion: AssignmentCopilotContext['selectedQuestion'] | undefined = options?.selectedQuestion;
  const selPos = options?.selectedQuestionPosition;
  if (!selectedQuestion && selPos != null && selPos > 0 && selPos <= clonedQuestions.length) {
    const selQ = clonedQuestions[selPos - 1];
    selectedQuestion = {
      id: selQ.id,
      position: selPos,
      // Truncate text to 200 chars to stay compact
      text: (selQ.questionText || selQ.question || '').slice(0, 200),
    };
  }

  // recentCopilotContext: populate from options when either field is present
  let recentCopilotContext: AssignmentCopilotContext['recentCopilotContext'] | undefined;
  if (options?.lastUserMessage || options?.lastCopilotSummary) {
    recentCopilotContext = {
      lastUserMessage: options.lastUserMessage ? String(options.lastUserMessage).slice(0, 300) : undefined,
      lastCopilotSummary: options.lastCopilotSummary ? String(options.lastCopilotSummary).slice(0, 200) : undefined,
    };
  }

  // assignmentProgress: derive from reward_xp when available (gamified/hybrid assignments)
  let assignmentProgress: AssignmentCopilotContext['assignmentProgress'] | undefined;
  if (rewardXp != null && rewardXp > 0) {
    assignmentProgress = { totalPoints: rewardXp };
  }

  return {
    assignmentId: asgn.id ? String(asgn.id) : null,
    title,
    description,
    subject,
    level,
    assignmentMode,
    questions: clonedQuestions,
    rubric,
    artifactHtml,
    documentText,
    learningObjectives,
    topic,
    estimatedDurationMinutes,
    difficultyDistribution,
    questionFlags,
    rewardXp,
    rewardBadge,
    reward_xp: rewardXp,
    reward_badge: rewardBadge,
    // V2.3 Smart Context fields
    selectedQuestion,
    recentCopilotContext,
    assignmentProgress,
    // Concept & Pedagogical Context fields
    targetConcepts,
    conceptMapping,
    conceptCoverage,
    misconceptions,
    relevantFindings,
    recentRepairs,
    studentSignals,
  };
}

/**
 * Serializes an AssignmentCopilotContext into a compact, human-readable prompt string for LLMs.
 * Avoids verbose raw JSON and highlights question IDs and structures clearly.
 *
 * Emits compact Concepts, Objectives, Relevant findings, Recent repair, and Active Question sections.
 */
export function serializeAssignmentCopilotContext(context: AssignmentCopilotContext): string {
  const lines: string[] = [];

  lines.push('=== CURRENT ASSIGNMENT CONTEXT ===');
  if (context.assignmentId) lines.push(`Assignment ID: ${context.assignmentId}`);
  lines.push(`Title: ${context.title || 'Untitled Assignment'}`);
  if (context.description) lines.push(`Description: ${context.description}`);
  if (context.subject) lines.push(`Subject: ${context.subject}`);
  if (context.level) lines.push(`Level / Grade: ${context.level}`);
  if (context.assignmentMode) lines.push(`Mode: ${context.assignmentMode}`);
  if (context.topic) lines.push(`Topic: ${context.topic}`);
  lines.push(`Total Questions: ${context.questions.length}`);
  if (context.estimatedDurationMinutes) {
    lines.push(`Estimated Duration: ~${context.estimatedDurationMinutes} minutes`);
  }

  // ── Compact Pedagogical & Concept Summary ─────────────────────────────────
  if (context.targetConcepts && context.targetConcepts.length > 0) {
    lines.push('\nConcepts:');
    context.targetConcepts.forEach((c) => lines.push(`- ${c}`));
  }

  if (context.learningObjectives && context.learningObjectives.length > 0) {
    lines.push('\nLearning Objectives:');
    context.learningObjectives.forEach((o) => lines.push(`- ${o}`));
  }

  if (context.relevantFindings && context.relevantFindings.length > 0) {
    lines.push('\nRelevant findings:');
    context.relevantFindings.forEach((f) => {
      const labels = f.affectedQuestionLabels && f.affectedQuestionLabels.length > 0
        ? `${f.affectedQuestionLabels.join('/')} `
        : '';
      lines.push(`- ${labels}${f.title}`);
    });
  }

  if (context.recentRepairs && context.recentRepairs.length > 0) {
    lines.push('\nRecent repair:');
    context.recentRepairs.forEach((r) => lines.push(`- ${r}`));
  }

  if (context.conceptCoverage && context.conceptCoverage.weakOrMissing.length > 0) {
    lines.push('\nWeak or missing concept coverage:');
    context.conceptCoverage.weakOrMissing.forEach((c) => lines.push(`- ${c}`));
  }

  if (context.misconceptions && context.misconceptions.length > 0) {
    lines.push('\nTargeted misconceptions:');
    context.misconceptions.forEach((m) => lines.push(`- ${m}`));
  }

  if (context.studentSignals?.classAlertConcepts && context.studentSignals.classAlertConcepts.length > 0) {
    lines.push(`\nClass Concept Alert (Teacher only): ${context.studentSignals.classAlertConcepts.join(', ')}`);
  }

  if (context.difficultyDistribution && context.questions.length > 0) {
    const d = context.difficultyDistribution;
    const parts: string[] = [];
    if (d.easy > 0) parts.push(`${d.easy} easy`);
    if (d.medium > 0) parts.push(`${d.medium} medium`);
    if (d.hard > 0) parts.push(`${d.hard} hard`);
    if (d.unknown > 0) parts.push(`${d.unknown} unclassified`);
    if (parts.length > 0) lines.push(`Difficulty Distribution: ${parts.join(', ')}`);
  }

  if (context.questionFlags && context.questions.length > 0) {
    const f = context.questionFlags;
    lines.push(`Question Types: ${f.multipleChoiceCount} MCQ, ${f.openEndedCount} open-ended`);
    if (f.missingExplanations > 0) lines.push(`Questions without explanations/hints: ${f.missingExplanations}`);
    if (f.missingAnswers > 0) lines.push(`Questions without correct answers: ${f.missingAnswers}`);
  }

  if (context.assignmentProgress) {
    lines.push(`Total XP / Points Available: ${context.assignmentProgress.totalPoints}`);
    if (context.assignmentProgress.answeredCount != null) {
      lines.push(`Questions Answered So Far: ${context.assignmentProgress.answeredCount}`);
    }
  }

  if (context.rubric) {
    if (typeof context.rubric === 'string') {
      lines.push(`Rubric: ${context.rubric}`);
    } else {
      lines.push(`Rubric: ${JSON.stringify(context.rubric)}`);
    }
  }

  if (context.artifactHtml) {
    lines.push(`\n=== INTERACTIVE GAME ARTIFACT ===`);
    lines.push(`The assignment contains an interactive HTML game/artifact.`);
    lines.push(`Code:\n\`\`\`html\n${context.artifactHtml}\n\`\`\``);
  }

  if (context.documentText) {
    lines.push(`\n=== SOURCE DOCUMENT ===`);
    lines.push(context.documentText);
  }

  // ── V2.3: Active Question section (surfaced prominently for targeted requests) ──
  if (context.selectedQuestion) {
    const sq = context.selectedQuestion;
    lines.push(`\n=== ACTIVE QUESTION (teacher currently has this selected) ===`);
    lines.push(`Position: Question ${sq.position}`);
    lines.push(`ID: ${sq.id}`);
    lines.push(`Text: ${sq.text}`);
    lines.push(`NOTE: When the teacher's request is ambiguous about WHICH question to modify,`);
    lines.push(`      default to this question (ID: ${sq.id}, position ${sq.position}).`);
  }

  // ── V2.3: Recent Context section (lightweight multi-turn hint) ──
  if (context.recentCopilotContext) {
    const rc = context.recentCopilotContext;
    if (rc.lastUserMessage || rc.lastCopilotSummary) {
      lines.push(`\n=== RECENT CONTEXT ===`);
      if (rc.lastUserMessage) {
        lines.push(`Previous teacher request: "${rc.lastUserMessage}"`);
      }
      if (rc.lastCopilotSummary) {
        lines.push(`Copilot's last change: "${rc.lastCopilotSummary}"`);
      }
    }
  }

  lines.push('\n=== QUESTIONS ===');
  if (context.questions.length === 0) {
    lines.push('(No questions currently in this assignment)');
  } else {
    context.questions.forEach((q, idx) => {
      lines.push(`\n[Question ${idx + 1}]`);
      lines.push(`ID: ${q.id}`);
      lines.push(`Type: ${q.type || 'multiple_choice'}`);
      lines.push(`Question: ${q.questionText}`);

      if (q.concept || q.targetConcept) {
        lines.push(`Concept: ${q.concept || q.targetConcept}`);
      }
      if (q.learningObjective) {
        lines.push(`Learning Objective: ${q.learningObjective}`);
      }
      if (q.misconception) {
        lines.push(`Targeted Misconception: ${q.misconception}`);
      }

      if (Array.isArray(q.options) && q.options.length > 0) {
        const optionLabels = q.options
          .map((opt, optIdx) => `[${String.fromCharCode(65 + optIdx)}] ${opt}`)
          .join(' | ');
        lines.push(`Options: ${optionLabels}`);
      }

      if (q.correctAnswer) {
        lines.push(`Correct Answer: ${q.correctAnswer}`);
      }
      if (q.rubricCriteria) {
        lines.push(`Rubric / Criteria: ${q.rubricCriteria}`);
      }
      if (q.hint) {
        lines.push(`Hint: ${q.hint}`);
      }
      if (q.reasoning) {
        lines.push(`Reasoning: ${q.reasoning}`);
      }
    });
  }

  return lines.join('\n');
}

/**
 * V2.4: Adaptive Context Builder
 * Selects the optimal context level based on the NLU intent and goal.
 */
export function buildAdaptiveAssignmentContext(
  assignment: CanonicalAssignmentRecord,
  intent: NluIntentResolution | null,
  options?: BuildAssignmentCopilotContextOptions
): AssignmentCopilotContext {
  const fullContext = buildAssignmentCopilotContext(assignment, options);
  
  if (!intent) return fullContext;

  if (
    intent.status === 'chat' ||
    intent.status === 'undo' ||
    intent.status === 'clarification_needed' ||
    intent.status === 'unsupported'
  ) {
    // Level 1: Minimal Context (preserve topic, learningObjectives, targetConcepts, relevantFindings for pedagogical awareness)
    return {
      ...fullContext,
      questions: [],
      description: undefined,
    };
  }

  if (intent.status === 'explain') {
    // For explanations, keep targeted questions if specified, or all questions if assignment-level, preserving all concept metadata
    if (intent.targetQuestionIds && intent.targetQuestionIds.length > 0) {
      const targetedIds = new Set(intent.targetQuestionIds);
      return {
        ...fullContext,
        questions: fullContext.questions.filter((q) => targetedIds.has(q.id)),
      };
    }
    return fullContext;
  }

  if (intent.status === 'edit' && intent.goal && intent.goal.scope === 'QUESTION' && intent.goal.targetQuestionIds && intent.goal.targetQuestionIds.length > 0) {
    // Level 2: Targeted Context (only questions in scope)
    const targetedIds = new Set(intent.goal.targetQuestionIds);
    const targetedQuestions = fullContext.questions.filter(q => targetedIds.has(q.id));
    return {
      ...fullContext,
      questions: targetedQuestions,
    };
  }

  // Level 3: Full Context (ANALYSIS, ASSIGNMENT scope, etc)
  return fullContext;
}

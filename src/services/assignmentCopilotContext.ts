/**
 * src/services/assignmentCopilotContext.ts
 *
 * Sanitized context builder and compact prompt serializer for Copilot assignment editing.
 * Guarantees:
 * 1. Strictly filters out auth tokens, credentials, teacher IDs, and DB persistence fields.
 * 2. Preserves stable question IDs and normalized question contents.
 * 3. Formats compact, LLM-optimized context strings without dumping raw JSON.
 * 4. Strictly immutable: does not mutate input assignment objects.
 */

import type { CanonicalAssignmentRecord } from '../types/assignmentTypes';
import type { AssignmentState } from './assignmentActionTypes';
import type { AssignmentCopilotContext } from './copilotAssignmentTypes';
import type { GeneratedQuestion } from './assignmentGenerator';

/**
 * Builds a sanitized, security-cleared context snapshot from an active assignment.
 */
export function buildAssignmentCopilotContext(
  assignment?: Partial<CanonicalAssignmentRecord> | AssignmentState | null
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

  return {
    assignmentId: asgn.id ? String(asgn.id) : null,
    title,
    description,
    subject,
    level,
    assignmentMode,
    questions: clonedQuestions,
    rubric,
    learningObjectives,
    topic,
    estimatedDurationMinutes,
    difficultyDistribution,
    questionFlags,
  };
}

/**
 * Serializes an AssignmentCopilotContext into a compact, human-readable prompt string for LLMs.
 * Avoids verbose raw JSON and highlights question IDs and structures clearly.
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
  if (context.learningObjectives && context.learningObjectives.length > 0) {
    lines.push(`Learning Objectives: ${context.learningObjectives.join(' | ')}`);
  }
  lines.push(`Total Questions: ${context.questions.length}`);
  if (context.estimatedDurationMinutes) {
    lines.push(`Estimated Duration: ~${context.estimatedDurationMinutes} minutes`);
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

  if (context.rubric) {
    if (typeof context.rubric === 'string') {
      lines.push(`Rubric: ${context.rubric}`);
    } else {
      lines.push(`Rubric: ${JSON.stringify(context.rubric)}`);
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

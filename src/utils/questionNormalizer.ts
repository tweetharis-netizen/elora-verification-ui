/**
 * src/utils/questionNormalizer.ts
 *
 * Centralized defensive normalization layer for AI/Copilot generated questions.
 * Validates, repairs, and sanitizes incoming question data from LLM responses,
 * streaming chunks, Copilot single/batch updates, and gamified quality passes.
 *
 * Guarantees:
 * 1. Safe React child rendering (no malformed objects reaching JSX).
 * 2. ID stability (preserves application IDs during updates, prefers application IDs over AI IDs).
 * 3. Exact merge semantics:
 *    - undefined = field omitted in update -> preserve existing value
 *    - null = intentional clear (e.g. clear hint, reasoning, rubric, or empty options)
 *    - explicit value = update (including intentional [] empty arrays or updated strings)
 * 4. Safe options conversion (strings, object arrays, key-value maps, stringified JSON arrays).
 */

import { safeExtractString, safeNormalizeOptions } from '../components/ui/LibraryMCQ';
import type { GeneratedQuestion } from '../services/assignmentGenerator';

export type SupportedQuestionType = 'multiple_choice' | 'open_ended' | 'short_answer';

export interface RawQuestionInput {
  id?: unknown;
  questionText?: unknown;
  question?: unknown;
  prompt?: unknown;
  text?: unknown;
  stem?: unknown;
  type?: unknown;
  options?: unknown;
  choices?: unknown;
  answers?: unknown;
  correctAnswer?: unknown;
  answer?: unknown;
  correctOptionIndex?: unknown;
  correctIndex?: unknown;
  points?: unknown;
  rubricCriteria?: unknown;
  rubric_criteria?: unknown;
  criteria?: unknown;
  rubric?: unknown;
  hint?: unknown;
  hints?: unknown;
  reasoning?: unknown;
  explanation?: unknown;
  rationale?: unknown;
  [key: string]: unknown;
}

/** Generates a collision-resistant unique ID when missing */
export function generateQuestionId(prefix: string = 'q'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/** Normalizes question type to one of the supported variants */
export function normalizeQuestionType(rawType: unknown, hasOptions: boolean = true): SupportedQuestionType {
  const str = safeExtractString(rawType).toLowerCase().trim();
  if (str.includes('open') || str.includes('free') || str.includes('essay')) {
    return 'open_ended';
  }
  if (str.includes('short') || str.includes('fill')) {
    return 'short_answer';
  }
  if (str.includes('multiple') || str.includes('mcq') || str.includes('choice')) {
    return 'multiple_choice';
  }
  // Default to multiple_choice if options exist, otherwise open_ended
  return hasOptions ? 'multiple_choice' : 'open_ended';
}

/**
 * Normalizes a single generated question payload into a complete, safe GeneratedQuestion.
 * Preserves existing question data when fields are missing or omitted in the raw update.
 */
export function normalizeGeneratedQuestion(
  raw: unknown,
  existing?: Partial<GeneratedQuestion> | null
): GeneratedQuestion {
  if (raw == null && existing) {
    return {
      id: existing.id || generateQuestionId(),
      questionText: existing.questionText || existing.question || 'Untitled Question',
      question: existing.question || existing.questionText || 'Untitled Question',
      type: existing.type || (Array.isArray(existing.options) && existing.options.length > 0 ? 'multiple_choice' : 'open_ended'),
      options: Array.isArray(existing.options) ? [...existing.options] : [],
      correctAnswer: existing.correctAnswer || '',
      correctOptionIndex: typeof existing.correctOptionIndex === 'number' ? existing.correctOptionIndex : 0,
      rubricCriteria: existing.rubricCriteria || 'Demonstrates understanding of core concepts.',
      rubric: existing.rubric,
      hint: existing.hint || undefined,
      reasoning: existing.reasoning || undefined,
    };
  }

  const rawObj: RawQuestionInput = (typeof raw === 'object' && raw !== null)
    ? (raw as RawQuestionInput)
    : { questionText: typeof raw === 'string' ? raw : '' };

  // 1. Stable ID resolution: Prefer existing application-generated ID over AI hallucinated IDs
  let id = '';
  if (existing?.id) {
    id = existing.id;
  } else if (rawObj.id !== undefined && rawObj.id !== null) {
    const extractedId = safeExtractString(rawObj.id).trim();
    if (extractedId.length > 0) {
      id = extractedId;
    }
  }
  if (!id) {
    id = generateQuestionId();
  }

  // 2. Question Text resolution with common aliases
  let questionText = safeExtractString(
    rawObj.questionText ?? rawObj.question ?? rawObj.prompt ?? rawObj.text ?? rawObj.stem
  ).trim();

  if (!questionText && existing) {
    questionText = existing.questionText || existing.question || '';
  }
  if (!questionText) {
    questionText = 'Untitled Question';
  }

  // 3. Options normalization
  let options: string[] = [];
  const rawOptions = rawObj.options ?? rawObj.choices ?? rawObj.answers;
  if (rawOptions !== undefined && rawOptions !== null) {
    options = safeNormalizeOptions(rawOptions);
  } else if (existing?.options && Array.isArray(existing.options)) {
    options = safeNormalizeOptions(existing.options);
  }

  // 4. Type normalization
  const hasOptions = options.length > 0;
  const rawType = rawObj.type ?? existing?.type;
  const type = normalizeQuestionType(rawType, hasOptions);

  // 5. Correct Answer normalization
  let correctAnswer = safeExtractString(rawObj.correctAnswer ?? rawObj.answer).trim();
  if (!correctAnswer && existing?.correctAnswer) {
    correctAnswer = existing.correctAnswer.trim();
  }

  // 6. Correct Option Index normalization
  let correctOptionIndex = 0;
  const rawIdx = rawObj.correctOptionIndex ?? rawObj.correctIndex;
  if (typeof rawIdx === 'number' && Number.isFinite(rawIdx) && rawIdx >= 0) {
    correctOptionIndex = Math.floor(rawIdx);
  } else if (typeof rawIdx === 'string' && /^\d+$/.test(rawIdx.trim())) {
    correctOptionIndex = parseInt(rawIdx.trim(), 10);
  } else if (typeof existing?.correctOptionIndex === 'number' && Number.isFinite(existing.correctOptionIndex) && existing.correctOptionIndex >= 0) {
    correctOptionIndex = existing.correctOptionIndex;
  } else if (correctAnswer && options.length > 0) {
    const matchIdx = options.indexOf(correctAnswer);
    if (matchIdx !== -1) {
      correctOptionIndex = matchIdx;
    }
  }

  // Guard correctOptionIndex against bounds if options exist
  if (options.length > 0) {
    if (correctOptionIndex >= options.length) {
      correctOptionIndex = Math.max(0, options.length - 1);
    }
    // If correctAnswer wasn't explicitly provided, sync from options
    if (!correctAnswer && options[correctOptionIndex]) {
      correctAnswer = options[correctOptionIndex];
    }
  }

  // 7. Rubric & Rubric Criteria
  const rawRubricCriteria = rawObj.rubricCriteria !== undefined
    ? safeExtractString(rawObj.rubricCriteria).trim()
    : (rawObj.rubric_criteria !== undefined ? safeExtractString(rawObj.rubric_criteria).trim() : (rawObj.criteria !== undefined ? safeExtractString(rawObj.criteria).trim() : undefined));

  const rawRubric = rawObj.rubric !== undefined ? safeExtractString(rawObj.rubric).trim() : undefined;

  let rubricCriteria = rawRubricCriteria !== undefined ? rawRubricCriteria : (existing?.rubricCriteria ?? '');
  let rubric = rawRubric !== undefined ? rawRubric : (existing?.rubric ?? undefined);

  if (!rubricCriteria && rubric) {
    rubricCriteria = rubric;
  }
  if (!rubric && rubricCriteria) {
    rubric = rubricCriteria;
  }

  // 8. Hint & Reasoning
  const rawHint = (rawObj.hint !== undefined ? rawObj.hint : rawObj.hints);
  const hint = rawHint !== undefined ? safeExtractString(rawHint).trim() : (existing?.hint ?? undefined);

  const rawReasoning = (rawObj.reasoning !== undefined ? rawObj.reasoning : (rawObj.explanation !== undefined ? rawObj.explanation : rawObj.rationale));
  const reasoning = rawReasoning !== undefined ? safeExtractString(rawReasoning).trim() : (existing?.reasoning ?? undefined);

  return {
    id,
    questionText,
    question: questionText,
    type,
    options,
    correctOptionIndex,
    correctAnswer,
    rubricCriteria: rubricCriteria || 'Demonstrates understanding of core concepts.',
    rubric: rubric || undefined,
    hint: hint || undefined,
    reasoning: reasoning || undefined,
  };
}

/**
 * Normalizes an array or collection of generated questions.
 * Handles strings (attempting JSON parse), objects containing questions arrays, and raw arrays.
 */
export function normalizeGeneratedQuestions(
  raw: unknown,
  existingList?: GeneratedQuestion[] | null
): GeneratedQuestion[] {
  if (!raw) {
    return existingList ? [...existingList] : [];
  }

  let questionArray: unknown[] = [];

  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          questionArray = parsed;
        } else if (parsed && typeof parsed === 'object') {
          if (Array.isArray(parsed.updatedQuestions)) {
            questionArray = parsed.updatedQuestions;
          } else if (Array.isArray(parsed.questions)) {
            questionArray = parsed.questions;
          }
        }
      } catch {
        return existingList ? [...existingList] : [];
      }
    }
  } else if (Array.isArray(raw)) {
    questionArray = raw;
  } else if (typeof raw === 'object' && raw !== null) {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.updatedQuestions)) {
      questionArray = obj.updatedQuestions;
    } else if (Array.isArray(obj.questions)) {
      questionArray = obj.questions;
    }
  }

  if (questionArray.length === 0) {
    return existingList ? [...existingList] : [];
  }

  return questionArray.map((item, index) => {
    const existing = existingList && existingList[index] ? existingList[index] : null;
    return normalizeGeneratedQuestion(item, existing);
  });
}

/**
 * Safely merges a partial AI update into an existing valid question.
 * Strictly preserves existing question ID and untouched fields.
 *
 * Merge Semantics:
 * - undefined: Field omitted -> preserve existing value.
 * - null: Intentional clear -> reset/clear field.
 * - explicit value: Update field with incoming value.
 * - intentional empty array ([]) for options -> updates options to [].
 */
export function mergeNormalizedQuestion(
  existing: GeneratedQuestion,
  incomingUpdate: unknown
): GeneratedQuestion {
  if (incomingUpdate == null || typeof incomingUpdate !== 'object') {
    return existing;
  }

  const raw = incomingUpdate as RawQuestionInput;

  // 1. Question text update
  const rawQText = raw.questionText ?? raw.question ?? raw.prompt ?? raw.text ?? raw.stem;
  let newQuestionText = existing.questionText;
  if (rawQText !== undefined && rawQText !== null) {
    const extracted = safeExtractString(rawQText).trim();
    if (extracted.length > 0) {
      newQuestionText = extracted;
    }
  }

  // 2. Options update: Distinguish undefined (preserve) vs null (clear) vs explicit array (update)
  let newOptions = existing.options ? [...existing.options] : [];
  const rawOptions = raw.options !== undefined ? raw.options : (raw.choices !== undefined ? raw.choices : raw.answers);
  if (rawOptions === null) {
    newOptions = [];
  } else if (rawOptions !== undefined) {
    newOptions = safeNormalizeOptions(rawOptions);
  }

  // 3. Type update
  const rawType = raw.type;
  const newType = rawType !== undefined && rawType !== null
    ? normalizeQuestionType(rawType, newOptions.length > 0)
    : (existing.type || (newOptions.length > 0 ? 'multiple_choice' : 'open_ended'));

  // 4. Correct answer update
  const rawAns = raw.correctAnswer !== undefined ? raw.correctAnswer : raw.answer;
  let newCorrectAnswer = existing.correctAnswer || '';
  if (rawAns === null) {
    newCorrectAnswer = '';
  } else if (rawAns !== undefined) {
    newCorrectAnswer = safeExtractString(rawAns).trim();
  }

  // 5. Correct option index update
  let newCorrectOptionIndex = existing.correctOptionIndex ?? 0;
  const rawIdx = raw.correctOptionIndex !== undefined ? raw.correctOptionIndex : raw.correctIndex;
  if (rawIdx === null) {
    newCorrectOptionIndex = 0;
  } else if (typeof rawIdx === 'number' && Number.isFinite(rawIdx) && rawIdx >= 0) {
    newCorrectOptionIndex = Math.floor(rawIdx);
  } else if (typeof rawIdx === 'string' && /^\d+$/.test(rawIdx.trim())) {
    newCorrectOptionIndex = parseInt(rawIdx.trim(), 10);
  } else if (newCorrectAnswer && newOptions.length > 0) {
    const match = newOptions.indexOf(newCorrectAnswer);
    if (match !== -1) {
      newCorrectOptionIndex = match;
    }
  }

  if (newOptions.length > 0 && newCorrectOptionIndex >= newOptions.length) {
    newCorrectOptionIndex = Math.max(0, newOptions.length - 1);
  }

  // 6. Rubric & Rubric Criteria update
  const rawRubricCriteria = raw.rubricCriteria !== undefined ? raw.rubricCriteria : (raw.rubric_criteria !== undefined ? raw.rubric_criteria : raw.criteria);
  let newRubricCriteria = existing.rubricCriteria;
  if (rawRubricCriteria === null) {
    newRubricCriteria = '';
  } else if (rawRubricCriteria !== undefined) {
    newRubricCriteria = safeExtractString(rawRubricCriteria).trim();
  }

  let newRubric = existing.rubric;
  if (raw.rubric === null) {
    newRubric = undefined;
  } else if (raw.rubric !== undefined) {
    newRubric = safeExtractString(raw.rubric).trim() || undefined;
  }

  // 7. Hint update
  const rawHint = raw.hint !== undefined ? raw.hint : raw.hints;
  let newHint = existing.hint;
  if (rawHint === null) {
    newHint = undefined;
  } else if (rawHint !== undefined) {
    newHint = safeExtractString(rawHint).trim() || undefined;
  }

  // 8. Reasoning update
  const rawReasoning = raw.reasoning !== undefined ? raw.reasoning : (raw.explanation !== undefined ? raw.explanation : raw.rationale);
  let newReasoning = existing.reasoning;
  if (rawReasoning === null) {
    newReasoning = undefined;
  } else if (rawReasoning !== undefined) {
    newReasoning = safeExtractString(rawReasoning).trim() || undefined;
  }

  return {
    ...existing,
    id: existing.id, // Strictly preserve existing application ID
    questionText: newQuestionText || existing.questionText,
    question: newQuestionText || existing.question || existing.questionText,
    type: newType,
    options: newOptions,
    correctOptionIndex: newCorrectOptionIndex,
    correctAnswer: newCorrectAnswer,
    rubricCriteria: newRubricCriteria || existing.rubricCriteria || 'Demonstrates understanding of core concepts.',
    rubric: newRubric,
    hint: newHint,
    reasoning: newReasoning,
  };
}


/**
 * scripts/test-question-normalizer-regression.mts
 * Comprehensive test suite for questionNormalizer utility.
 * Validates normalization, edge cases, ID stability, alias handling, and partial merging.
 */

import {
  normalizeGeneratedQuestion,
  normalizeGeneratedQuestions,
  mergeNormalizedQuestion,
  normalizeQuestionType
} from '../src/utils/questionNormalizer.js';
import type { GeneratedQuestion } from '../src/services/assignmentGenerator.js';

let passed = 0;
let failed = 0;

function assert(condition: boolean, msg: string) {
  if (!condition) {
    console.error(`  ❌ FAILED: ${msg}`);
    failed++;
    throw new Error(msg);
  } else {
    console.log(`  ✓ ${msg}`);
    passed++;
  }
}

console.log('🧪 =======================================================');
console.log('   QUESTION NORMALIZATION REGRESSION & STABILITY SUITE');
console.log('=======================================================\n');

// ── Test 1: Null/Undefined / Minimal Input ──
console.log('📋 Test 1: Null/Undefined and Minimal Inputs');
{
  const q1 = normalizeGeneratedQuestion(null);
  assert(typeof q1.id === 'string' && q1.id.length > 0, 'Generates valid ID on null input');
  assert(q1.questionText === 'Untitled Question', 'Provides default questionText on null input');
  assert(Array.isArray(q1.options) && q1.options.length === 0, 'Provides empty array for options');
  assert(q1.type === 'open_ended', 'Defaults to open_ended when no options provided');

  const existing: GeneratedQuestion = {
    id: 'existing-id-123',
    questionText: 'What is photosynthesis?',
    question: 'What is photosynthesis?',
    type: 'multiple_choice',
    options: ['Process A', 'Process B'],
    correctOptionIndex: 0,
    correctAnswer: 'Process A',
    rubricCriteria: 'Clear explanation',
    hint: 'Think about plants',
    reasoning: 'Sunlight converted to energy'
  };

  const q2 = normalizeGeneratedQuestion(null, existing);
  assert(q2.id === 'existing-id-123', 'Preserves existing ID when raw input is null');
  assert(q2.questionText === 'What is photosynthesis?', 'Preserves existing questionText');
  assert(q2.options?.length === 2, 'Preserves existing options array');
}

// ── Test 2: Aliases for Question Text ──
console.log('\n📋 Test 2: Question Text Aliases (prompt, stem, question, text)');
{
  const qPrompt = normalizeGeneratedQuestion({ prompt: 'Solve for x: 2x + 4 = 10' });
  assert(qPrompt.questionText === 'Solve for x: 2x + 4 = 10', 'Recognizes "prompt" alias');

  const qStem = normalizeGeneratedQuestion({ stem: 'Which organelle is powerhouse?' });
  assert(qStem.questionText === 'Which organelle is powerhouse?', 'Recognizes "stem" alias');

  const qObj = normalizeGeneratedQuestion({ questionText: { text: 'Nested object text' } });
  assert(qObj.questionText === 'Nested object text', 'Extracts string from nested object questionText');
}

// ── Test 3: Complex / Malformed Options Normalization ──
console.log('\n📋 Test 3: Complex / Malformed Options Normalization');
{
  // Array of objects
  const qObjOpts = normalizeGeneratedQuestion({
    questionText: 'Pick one',
    options: [
      { text: 'Option A', isCorrect: false },
      { label: 'Option B', value: 'B-val' },
      { value: 'Option C' },
      'Option D',
      '',
      '   '
    ]
  });
  assert(qObjOpts.options?.length === 4, 'Filters out blank options from array');
  assert(qObjOpts.options?.[0] === 'Option A', 'Extracts text from object option');
  assert(qObjOpts.options?.[3] === 'Option D', 'Preserves plain string option');

  // Stringified JSON array options
  const qJsonOpts = normalizeGeneratedQuestion({
    questionText: 'Stringified JSON options',
    options: '["Option Alpha", "Option Beta", "Option Gamma"]'
  });
  assert(qJsonOpts.options?.length === 3, 'Parses stringified JSON options array');
  assert(qJsonOpts.options?.[0] === 'Option Alpha', 'Correctly extracts parsed string option');

  // Key-value dictionary options
  const qMapOpts = normalizeGeneratedQuestion({
    questionText: 'Dictionary options',
    options: { a: 'First', b: 'Second', c: 'Third' }
  });
  assert(qMapOpts.options?.length === 3, 'Converts dictionary options to string array');
}

// ── Test 4: Correct Option Index and Correct Answer Synchronization ──
console.log('\n📋 Test 4: Correct Option Index & Answer Synchronization');
{
  const qSync = normalizeGeneratedQuestion({
    questionText: 'Identify the capital',
    options: ['Paris', 'London', 'Berlin', 'Rome'],
    correctAnswer: 'Berlin'
  });
  assert(qSync.correctOptionIndex === 2, 'Matches correctOptionIndex from correctAnswer string');

  const qBounds = normalizeGeneratedQuestion({
    questionText: 'Bounds check',
    options: ['A', 'B'],
    correctOptionIndex: 99
  });
  assert(qBounds.correctOptionIndex === 1, 'Clamps out-of-bounds correctOptionIndex to valid index');
  assert(qBounds.correctAnswer === 'B', 'Derives correctAnswer from clamped index');
}

// ── Test 5: Partial Merge Safety (mergeNormalizedQuestion) ──
console.log('\n📋 Test 5: Partial Merge Safety with mergeNormalizedQuestion');
{
  const original: GeneratedQuestion = {
    id: 'stable-question-id-456',
    questionText: 'Original question text?',
    question: 'Original question text?',
    type: 'multiple_choice',
    options: ['Original A', 'Original B', 'Original C'],
    correctOptionIndex: 1,
    correctAnswer: 'Original B',
    rubricCriteria: 'Must explain properly',
    hint: 'Original Hint',
    reasoning: 'Original Reasoning'
  };

  // AI sends a partial update with ONLY a tweaked questionText
  const update1 = { questionText: 'Revised and improved question text?' };
  const merged1 = mergeNormalizedQuestion(original, update1);

  assert(merged1.id === 'stable-question-id-456', 'Strictly preserves original question ID');
  assert(merged1.questionText === 'Revised and improved question text?', 'Updates questionText');
  assert(merged1.options?.length === 3, 'Preserves all original options during partial update');
  assert(merged1.options?.[0] === 'Original A', 'Preserves option content');
  assert(merged1.correctOptionIndex === 1, 'Preserves original correctOptionIndex');
  assert(merged1.correctAnswer === 'Original B', 'Preserves original correctAnswer');
  assert(merged1.rubricCriteria === 'Must explain properly', 'Preserves rubricCriteria');
  assert(merged1.hint === 'Original Hint', 'Preserves hint');
  assert(merged1.reasoning === 'Original Reasoning', 'Preserves reasoning');
}

// ── Test 6: Array Normalization (normalizeGeneratedQuestions) ──
console.log('\n📋 Test 6: Array Normalization from various wrapper shapes');
{
  // Raw array
  const list1 = normalizeGeneratedQuestions([
    { questionText: 'Q1', options: ['A', 'B'] },
    { questionText: 'Q2', options: ['C', 'D'] }
  ]);
  assert(list1.length === 2, 'Normalizes raw array of questions');
  assert(list1[0].questionText === 'Q1', 'Preserves Q1');

  // Object wrapper with updatedQuestions
  const list2 = normalizeGeneratedQuestions({
    updatedQuestions: [
      { prompt: 'Q from updatedQuestions', options: ['X', 'Y'] }
    ]
  });
  assert(list2.length === 1, 'Extracts questions from updatedQuestions wrapper');
  assert(list2[0].questionText === 'Q from updatedQuestions', 'Normalizes prompt alias');

  // Stringified JSON payload
  const list3 = normalizeGeneratedQuestions(
    JSON.stringify([{ questionText: 'Parsed from JSON string', options: ['1', '2'] }])
  );
  assert(list3.length === 1, 'Extracts questions from JSON string payload');
}

console.log('\n────────────────────────────────────────────────────────────');
console.log(`Question Normalizer suite: ${passed} passed, ${failed} failed`);
console.log('────────────────────────────────────────────────────────────\n');

if (failed > 0) {
  process.exit(1);
}

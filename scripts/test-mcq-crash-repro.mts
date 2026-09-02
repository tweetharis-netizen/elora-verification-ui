/**
 * scripts/test-mcq-crash-repro.mts
 *
 * Targeted reproduction script for the LibraryMCQ production crash.
 * Simulates all data shapes that can arrive from the gamified/hybrid
 * Copilot streaming + refinement flows, including partial streaming states.
 *
 * This script attempts to reproduce the exact crash BEFORE the fix,
 * then verifies the fix resolves it.
 */

import React from 'react';
import { renderToString } from 'react-dom/server';
import { LibraryMCQ, safeExtractString, safeNormalizeOptions } from '../src/components/ui/LibraryMCQ';

let passed = 0;
let failed = 0;
const failures: string[] = [];

function assert(condition: boolean, message: string): void {
  if (condition) {
    console.log(`  ✓ ${message}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    failed++;
    failures.push(message);
  }
}

function tryRender(props: any, label: string): string | null {
  try {
    const html = renderToString(React.createElement(LibraryMCQ, props));
    return html;
  } catch (e: any) {
    assert(false, `CRASHED [${label}]: ${e.message}`);
    return null;
  }
}

console.log('\n🔍 =======================================================');
console.log('   TARGETED LIBARYMCQ CRASH REPRODUCTION SUITE');
console.log('   Simulating real production Copilot data shapes');
console.log('=======================================================\n');

// ── UNIT TESTS: safeExtractString ────────────────────────────────────────────

console.log('📋 Unit: safeExtractString edge cases');

// Circular-ref-like deeply nested object
const nestedObj = { level1: { level2: { level3: 'deep' } } };
const r1 = safeExtractString(nestedObj);
assert(typeof r1 === 'string', `safeExtractString handles deeply nested object → "${r1}"`);

// Array passed as string (LLM stringified array)
const r2 = safeExtractString(['A', 'B', 'C'] as any);
assert(typeof r2 === 'string', `safeExtractString handles array input → "${r2}"`);

// Boolean false
const r3 = safeExtractString(false as any);
assert(r3 === 'false', `safeExtractString(false) → "false"`);

// Number 0
const r4 = safeExtractString(0 as any);
assert(r4 === '0', `safeExtractString(0) → "0"`);

// ── UNIT TESTS: safeNormalizeOptions ─────────────────────────────────────────

console.log('\n📋 Unit: safeNormalizeOptions edge cases');

// Gamified artifact question options with nested arrays
const gamifiedOpts = [
  ['Choice A', true],
  ['Choice B', false],
  ['Choice C', false],
] as any;
const g1 = safeNormalizeOptions(gamifiedOpts);
assert(Array.isArray(g1), `safeNormalizeOptions handles array-of-arrays → ${JSON.stringify(g1)}`);
assert(g1.every((o: any) => typeof o === 'string'), 'All normalized options are strings');

// LLM returns options as a JSON string
const g2 = safeNormalizeOptions('["A", "B", "C"]' as any);
assert(Array.isArray(g2), `safeNormalizeOptions handles stringified array → ${JSON.stringify(g2)}`);

// Options with explicit null entries mid-array
const g3 = safeNormalizeOptions([null, 'Option A', undefined, 0, false, 'Option B'] as any);
assert(Array.isArray(g3), `safeNormalizeOptions handles mixed null/falsy entries`);
assert(g3.every((o: any) => typeof o === 'string'), 'All entries normalized to strings');

// Options is a number (extremely malformed)
const g4 = safeNormalizeOptions(42 as any);
assert(Array.isArray(g4) && g4.length === 0, `safeNormalizeOptions(42) → []`);

// ── CRASH REPRO: Gamified Copilot updatedQuestions shapes ────────────────────

console.log('\n📋 Repro: Gamified Copilot question update shapes');

// Shape 1: Gamified question with options as array of objects (most common gamified LLM output)
const shape1 = tryRender({
  question: 'What is the main function of mitochondria?',
  options: [
    { text: 'Energy production', isCorrect: true, points: 10 },
    { text: 'Protein synthesis', isCorrect: false, points: 0 },
    { text: 'DNA replication', isCorrect: false, points: 0 },
    { text: 'Cell division', isCorrect: false, points: 0 },
  ] as any,
  onSelect: () => {},
  role: 'teacher' as const,
}, 'Gamified options with isCorrect/points objects');
if (shape1) {
  assert(shape1.includes('Energy production'), 'Gamified options-as-objects: text correctly extracted');
}

// Shape 2: Question from gamified repair pass with correctAnswer as object
const shape2 = tryRender({
  question: 'Which process releases energy in cells?',
  options: ['Photosynthesis', 'Cellular respiration', 'Osmosis', 'Diffusion'],
  correctAnswer: { text: 'Cellular respiration', explanation: 'ATP production' } as any,
  status: 'checked' as const,
  correctOptionIndex: 1,
  onSelect: () => {},
  role: 'student' as const,
}, 'Correct answer as object shape');
if (shape2) {
  assert(typeof shape2 === 'string', 'Correct answer as object: rendered without crash');
}

// Shape 3: Gamified question where options is a plain object (map format)
const shape3 = tryRender({
  question: 'Select the right answer:',
  options: {
    A: 'First choice',
    B: 'Second choice',
    C: 'Third choice',
    D: 'Fourth choice',
  } as any,
  onSelect: () => {},
  role: 'teacher' as const,
  selectedIndex: null,
}, 'Options as plain object (gamified map format)');
if (shape3) {
  assert(shape3.includes('First choice'), 'Object options: values correctly rendered');
}

// Shape 4: Question with options as a stringified JSON array (LLM pre-parse failure)
const shape4 = tryRender({
  question: 'Multiple choice question:',
  options: '["Choice A", "Choice B", "Choice C"]' as any,
  onSelect: () => {},
  role: 'teacher' as const,
}, 'Options as stringified JSON array');
if (shape4) {
  assert(typeof shape4 === 'string', 'Stringified array options: rendered without crash');
}

// Shape 5: Partial streaming state — question object (not string) directly passed
// This simulates a ParsedQuestion arriving with questionText as raw object mid-stream
const shape5 = tryRender({
  question: { questionText: 'What is ATP?', type: 'multiple_choice' } as any,
  options: ['A molecule', 'A cell', 'A gene', 'A protein'],
  onSelect: () => {},
  role: 'teacher' as const,
}, 'Question as full ParsedQuestion object (streaming transitional state)');
if (shape5) {
  assert(typeof shape5 === 'string', 'ParsedQuestion-as-question: rendered without crash');
}

// Shape 6: Gamified mode — question is a game event object (leaked from gamified artifact)
// This is the most dangerous scenario: gamified artifact questions have different schemas
const shape6 = tryRender({
  question: {
    id: 'game-q-1',
    event_type: 'quiz_question',
    prompt: 'Which planet is closest to the sun?',
    choices: [
      { id: 'a', text: 'Mercury', correct: true },
      { id: 'b', text: 'Venus', correct: false },
    ],
  } as any,
  options: null as any,
  onSelect: () => {},
  role: 'teacher' as const,
  isAuthoring: true,
}, 'Gamified game event object leaked into standard MCQ render');
if (shape6) {
  assert(typeof shape6 === 'string', 'Gamified event object: rendered without crash');
}

// Shape 7: Assignment refinement replaces question with incomplete/partial object
// This happens when Copilot only partially fills in an updated question
const shape7 = tryRender({
  question: 'Partially formed question text',
  options: [undefined, null, '', 'Valid Option D'] as any,
  correctOptionIndex: undefined,
  correctIndex: undefined,
  correctAnswer: undefined,
  status: 'checked' as const,
  onSelect: () => {},
  role: 'student' as const,
}, 'Partially undefined options with checked status');
if (shape7) {
  assert(typeof shape7 === 'string', 'Partial checked state with undefined options: rendered without crash');
}

// Shape 8: options array contains React-incompatible nested objects 
// (the most common "Objects are not valid as a React child" crash trigger)
const shape8 = tryRender({
  question: 'Dangerous nested object options:',
  options: [
    { label: 'A', choices: ['sub1', 'sub2'], meta: { points: 5 } },
    { value: 'B', nested: { deep: { deeper: 'text' } } },
  ] as any,
  onSelect: () => {},
  role: 'teacher' as const,
}, 'Options with deeply nested objects (Objects not valid as React child trigger)');
if (shape8) {
  assert(typeof shape8 === 'string', 'Nested object options: rendered without crash');
  // These objects should be safely normalized to strings
  const normalized = safeNormalizeOptions([
    { label: 'A', choices: ['sub1', 'sub2'], meta: { points: 5 } },
    { value: 'B', nested: { deep: { deeper: 'text' } } },
  ]);
  assert(normalized.every((o: any) => typeof o === 'string'), 
    'Nested objects normalized to strings, never passed as React children');
}

// Shape 9: Question arrives with options as an array of arrays (gamified multi-select)
const shape9 = tryRender({
  question: 'Array of arrays options:',
  options: [['A', true], ['B', false], ['C', false]] as any,
  onSelect: () => {},
  role: 'teacher' as const,
}, 'Options as array-of-tuples');
if (shape9) {
  assert(typeof shape9 === 'string', 'Array-of-tuple options: rendered without crash');
}

// Shape 10: The exact "gamified artifact questions leak into standard MCQ" scenario
// When gamified mode's repair pass streams questions that have non-standard option format
// and they get merged into the standard questions state via setQuestions
const leakedGamifiedQuestion = {
  id: 'gamified-leaked-q',
  questionText: null,            // null questionText from gamified
  type: 'gamified_choice',       // non-standard type
  options: [                     // gamified options format
    { text: 'Option A', points: 10, isCorrect: true, animation: 'bounce' },
    { text: 'Option B', points: 0, isCorrect: false, animation: 'shake' },
    { text: 'Option C', points: 5, isCorrect: false, animation: 'none' },
  ],
  correctAnswer: null,
  correctOptionIndex: null as any,
  hint: null as any,
  rubricCriteria: undefined,
};

const shape10 = tryRender({
  question: leakedGamifiedQuestion.questionText,
  options: leakedGamifiedQuestion.options as any,
  correctOptionIndex: leakedGamifiedQuestion.correctOptionIndex,
  correctAnswer: leakedGamifiedQuestion.correctAnswer as any,
  hint: leakedGamifiedQuestion.hint,
  onSelect: () => {},
  role: 'teacher' as const,
  isAuthoring: true,
  status: 'idle' as const,
}, 'Leaked gamified question with null questionText and gamified options');
if (shape10) {
  assert(typeof shape10 === 'string', 'Leaked gamified question: rendered without crash in authoring mode');
  const normalized = safeNormalizeOptions(leakedGamifiedQuestion.options);
  assert(normalized.every((o: any) => typeof o === 'string'), 
    'Gamified options with animations/points normalized to plain strings');
  assert(normalized[0] === 'Option A', `First gamified option correctly extracted: "${normalized[0]}"`);
}

// Shape 11: hint is an array (e.g. from a gamified multi-hint format)
const shape11 = tryRender({
  question: 'Hint array test',
  options: ['A', 'B', 'C'],
  onSelect: () => {},
  role: 'student' as const,
  isAuthoring: false,
  hint: ['Hint 1: Think about X', 'Hint 2: Consider Y'] as any,
}, 'hint is an array of strings');
if (shape11) {
  assert(typeof shape11 === 'string', 'Array hint: rendered without crash in student mode');
}

// Shape 12: question is an empty string (common during streaming before text arrives)
const shape12 = tryRender({
  question: '',
  options: [],
  onSelect: () => {},
  role: 'teacher' as const,
  isAuthoring: true,
}, 'Empty string question during streaming');
if (shape12) {
  assert(!shape12.includes('<p class'), 'Empty question: no question paragraph rendered');
  assert(typeof shape12 === 'string', 'Empty question authoring mode: rendered without crash');
}

// ── SUMMARY ────────────────────────────────────────────────────────────────────
console.log('\n────────────────────────────────────────────────────────────');
console.log(`Targeted crash reproduction suite: ${passed} passed, ${failed} failed`);
if (failures.length > 0) {
  console.log('\nFailed assertions:');
  failures.forEach(f => console.log(`  - ${f}`));
}
console.log('────────────────────────────────────────────────────────────\n');

if (failed > 0) {
  process.exit(1);
} else {
  process.exit(0);
}

/**
 * scripts/test-library-mcq-crash-regression.mts
 *
 * Deterministic reproduction and regression test suite for LibraryMCQ.
 * Tests all malformed, partial, streaming, undefined, and object-shaped props
 * that can cause React runtime crashes in Assignment Studio and Deep Focus View.
 */

import React from 'react';
import { renderToString } from 'react-dom/server';
import { LibraryMCQ } from '../src/components/ui/LibraryMCQ';

let passed = 0;
let failed = 0;

function assert(condition: boolean, message: string): void {
  if (condition) {
    console.log(`  ✓ ${message}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    failed++;
  }
}

console.log('\n🛡️ =======================================================');
console.log('   LIBRARY MCQ RUNTIME CRASH REPRODUCTION & DEFENSE SUITE');
console.log('=======================================================\n');

// ── Test 1: Completely Null/Undefined Props ───────────────────────────────────
console.log('📋 Test 1: Null/Undefined Props');
try {
  const html = renderToString(
    React.createElement(LibraryMCQ, {
      question: undefined as any,
      options: undefined as any,
      onSelect: undefined as any,
    })
  );
  assert(typeof html === 'string', 'Rendered without crash with undefined question & options');
} catch (e: any) {
  assert(false, `Crashed with undefined question & options: ${e.message}`);
}

// ── Test 2: Object-Shaped Question (e.g. { text: "..." }) ─────────────────────
console.log('\n📋 Test 2: Object-Shaped Question');
try {
  const html = renderToString(
    React.createElement(LibraryMCQ, {
      question: { text: 'What is **photosynthesis**?' } as any,
      options: ['Option A', 'Option B'],
      onSelect: () => {},
    })
  );
  assert(html.includes('photosynthesis'), 'Safely unwrapped and rendered object-shaped question');
} catch (e: any) {
  assert(false, `Crashed with object-shaped question: ${e.message}`);
}

// ── Test 3: Object-Shaped Options Array (e.g. [{ text: "..." }]) ───────────────
console.log('\n📋 Test 3: Object-Shaped Options Array');
try {
  const html = renderToString(
    React.createElement(LibraryMCQ, {
      question: 'Select the right choice:',
      options: [
        { text: 'Chlorophyll absorbs light', isCorrect: true } as any,
        { text: 'Mitochondria absorb light', isCorrect: false } as any,
        { label: 'C', value: 'Ribosomes absorb light' } as any,
      ],
      onSelect: () => {},
      status: 'checked',
      correctOptionIndex: 0,
    })
  );
  assert(html.includes('Chlorophyll absorbs light'), 'Safely normalized options array containing objects');
  assert(html.includes('Correct Answer: Chlorophyll absorbs light'), 'Correct answer badge rendered string without Object React child error');
} catch (e: any) {
  assert(false, `Crashed with object-shaped options: ${e.message}`);
}

// ── Test 4: Object-Shaped Options Map (e.g. { "A": "...", "B": "..." }) ────────
console.log('\n📋 Test 4: Key-Value Map Options');
try {
  const html = renderToString(
    React.createElement(LibraryMCQ, {
      question: 'Key-value map test:',
      options: { A: 'Alpha choice', B: 'Beta choice' } as any,
      onSelect: () => {},
    })
  );
  assert(html.includes('Alpha choice') && html.includes('Beta choice'), 'Safely handled dictionary/map options');
} catch (e: any) {
  assert(false, `Crashed with dictionary options: ${e.message}`);
}

// ── Test 5: Incomplete / Streaming Transitional States ─────────────────────────
console.log('\n📋 Test 5: Incomplete / Streaming Transitional States');
try {
  const html1 = renderToString(
    React.createElement(LibraryMCQ, {
      question: '',
      options: [],
      onSelect: () => {},
      isAuthoring: true,
      role: 'teacher',
      hint: '',
    })
  );
  assert(!html1.includes('placeholder="Type your answer here..."'), 'Authoring mode with empty options does NOT render student open-ended textarea');

  const html2 = renderToString(
    React.createElement(LibraryMCQ, {
      question: 'Incomplete streaming question',
      options: ['Option 1', null as any, undefined as any, 123 as any],
      onSelect: () => {},
    })
  );
  assert(html2.includes('Option 1'), 'Safely rendered options containing null, undefined, or numbers');
} catch (e: any) {
  assert(false, `Crashed during streaming transitional state: ${e.message}`);
}

// ── Test 6: Object-Shaped Hint, Explanation & Reasoning ────────────────────────
console.log('\n📋 Test 6: Object-Shaped Hint, Explanation & Reasoning');
try {
  const html = renderToString(
    React.createElement(LibraryMCQ, {
      question: 'Hint test',
      options: ['A', 'B'],
      onSelect: () => {},
      hint: { text: 'Think about light absorption' } as any,
      explanation: { content: 'Detailed explanation here' } as any,
      reasoning: { steps: ['Step 1', 'Step 2'] } as any,
      isAuthoring: true,
    })
  );
  assert(html.includes('Think about light absorption'), 'Safely handled object-shaped hint in authoring mode');
} catch (e: any) {
  assert(false, `Crashed with object-shaped hint: ${e.message}`);
}

// ── Test 7: Out-of-Bounds or Invalid Correct Indices ───────────────────────────
console.log('\n📋 Test 7: Out-of-Bounds or Invalid Correct Indices');
try {
  const html = renderToString(
    React.createElement(LibraryMCQ, {
      question: 'Index test',
      options: ['A', 'B', 'C'],
      onSelect: () => {},
      status: 'checked',
      correctOptionIndex: 99 as any,
      correctIndex: -5 as any,
      correctAnswer: { text: 'A' } as any,
    })
  );
  assert(typeof html === 'string', 'Safely handled out-of-bounds indices and object correctAnswer');
} catch (e: any) {
  assert(false, `Crashed with out-of-bounds indices: ${e.message}`);
}

// ── Test 8: Malformed Progress and Step Indicators ─────────────────────────────
console.log('\n📋 Test 8: Malformed Progress & Step Indicators');
try {
  const html = renderToString(
    React.createElement(LibraryMCQ, {
      question: 'Progress test',
      options: ['A', 'B'],
      onSelect: () => {},
      currentStep: '1 of 5' as any,
      totalSteps: '5' as any,
      progressPercentage: NaN as any,
    })
  );
  assert(typeof html === 'string', 'Safely handled non-number/NaN progress values');
} catch (e: any) {
  assert(false, `Crashed with malformed progress values: ${e.message}`);
}

// ── Test 9: Socratic Hint Reveal in Student Mode ───────────────────────────────
console.log('\n📋 Test 9: Socratic Hint Reveal in Student Mode');
try {
  const html = renderToString(
    React.createElement(LibraryMCQ, {
      question: 'Photosynthesis Question',
      options: ['Option A', 'Option B'],
      onSelect: () => {},
      isAuthoring: false,
      role: 'student',
      hint: 'Remember what chloroplasts do',
    })
  );
  assert(html.includes('Need a hint?'), 'Rendered Socratic hint toggle button for student');
} catch (e: any) {
  assert(false, `Crashed in student mode with hint: ${e.message}`);
}

// ── Test 10: Pure Open-Ended Question in Student Mode ──────────────────────────
console.log('\n📋 Test 10: Pure Open-Ended Question in Student Mode');
try {
  const html = renderToString(
    React.createElement(LibraryMCQ, {
      question: 'Explain the light-dependent reactions in your own words.',
      options: [],
      textValue: 'Water is split into oxygen...',
      onTextChange: () => {},
      isAuthoring: false,
      role: 'student',
    })
  );
  assert(html.includes('Water is split into oxygen...'), 'Rendered open-ended textarea for student mode when textValue is provided');
} catch (e: any) {
  assert(false, `Crashed in open-ended student mode: ${e.message}`);
}

// ── Test 11: Stringified JSON Array in Options Prop ───────────────────────────
console.log('\n📋 Test 11: Stringified JSON Array in Options Prop');
try {
  const html = renderToString(
    React.createElement(LibraryMCQ, {
      question: 'Which of the following is correct?',
      options: '["Option One", "Option Two", "Option Three"]' as any,
      onSelect: () => {},
      isAuthoring: true,
      role: 'teacher',
    })
  );
  assert(html.includes('Option One') && html.includes('Option Two'), 'Successfully unpacked and rendered stringified JSON options array');
} catch (e: any) {
  assert(false, `Crashed with stringified JSON options array: ${e.message}`);
}

// ── Test 12: Empty & Whitespace-only Options Filtering ─────────────────────────
console.log('\n📋 Test 12: Empty & Whitespace-only Options Filtering');
try {
  const html = renderToString(
    React.createElement(LibraryMCQ, {
      question: 'Testing empty options filtering',
      options: ['Valid Option A', '', '   ', 'Valid Option B', null, undefined] as any,
      onSelect: () => {},
      isAuthoring: true,
      role: 'teacher',
    })
  );
  assert(html.includes('Valid Option A') && html.includes('Valid Option B'), 'Rendered valid options while safely filtering out blanks');
} catch (e: any) {
  assert(false, `Crashed filtering empty/whitespace options: ${e.message}`);
}

// ── SUMMARY ────────────────────────────────────────────────────────────────────
console.log('\n────────────────────────────────────────────────────────────');
console.log(`LibraryMCQ Crash Defense suite: ${passed} passed, ${failed} failed`);
console.log('────────────────────────────────────────────────────────────\n');

if (failed > 0) {
  process.exit(1);
} else {
  process.exit(0);
}


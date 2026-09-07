#!/usr/env node
/**
 * scripts/test-copilot-v24-firewall.mts
 *
 * Elora Copilot V2.4 — Action Firewall & Semantic Safety Layer Test Suite
 *
 * Covers:
 * 1. Deduplication (merging duplicate actions for same target)
 * 2. Contradiction rejection (update + delete same question)
 * 3. Scope enforcement (blocking edits outside target targetQuestionIds)
 * 4. Target existence (blocking edits for non-existent IDs)
 * 5. Metadata protection (blocking metadata edits when scope is QUESTION)
 * 6. Action count limit (blocking > 20 actions)
 * 7. No-op removal (stripping empty updates)
 */

import assert from 'node:assert/strict';
import { runActionFirewall } from '../src/services/copilotActionFirewall.js';
import type { AssignmentAction } from '../src/services/assignmentActionTypes.js';
import type { GeneratedQuestion } from '../src/services/assignmentGenerator.js';
import type { CopilotGoal } from '../src/services/copilotAssignmentTypes.js';

console.log('🧪 Testing Elora Copilot V2.4 — Action Firewall\n');

// ── Shared Test Data ─────────────────────────────────────────────────────────

const sampleQuestions: GeneratedQuestion[] = [
  {
    id: 'q1',
    type: 'multiple_choice',
    questionText: 'What is 2+2?',
    options: ['3', '4', '5'],
    correctAnswer: '4',
    correctOptionIndex: 1
  },
  {
    id: 'q2',
    type: 'multiple_choice',
    questionText: 'Capital of France?',
    options: ['Paris', 'Rome'],
    correctAnswer: 'Paris',
    correctOptionIndex: 0
  }
];

let testsPassed = 0;
let testsFailed = 0;

function runTest(name: string, fn: () => void) {
  try {
    fn();
    console.log(`✅ ${name}`);
    testsPassed++;
  } catch (error: any) {
    console.error(`❌ ${name}`);
    console.error(error.message);
    testsFailed++;
  }
}

// ── Test Cases ───────────────────────────────────────────────────────────────

runTest('1. Passes valid, in-scope actions', () => {
  const actions: AssignmentAction[] = [
    { type: 'UPDATE_QUESTION', questionId: 'q1', changes: { questionText: 'What is 2 + 2?' } }
  ];
  const goal: CopilotGoal = { requestType: 'CHANGE', scope: 'QUESTION', targetQuestionIds: ['q1'], referenceType: 'EXPLICIT' };
  
  const result = runActionFirewall({ actions, questions: sampleQuestions, resolvedGoal: goal });
  
  assert.equal(result.pass, true);
  if (result.pass) {
    assert.equal(result.actions.length, 1);
  }
});

runTest('2. Removes no-op updates', () => {
  const actions: AssignmentAction[] = [
    { type: 'UPDATE_QUESTION', questionId: 'q1', changes: {} },
    { type: 'UPDATE_QUESTION', questionId: 'q2', changes: { questionText: 'Updated' } }
  ];
  
  const result = runActionFirewall({ actions, questions: sampleQuestions });
  
  assert.equal(result.pass, true);
  if (result.pass) {
    assert.equal(result.actions.length, 1);
    assert.equal((result.actions[0] as any).questionId, 'q2');
  }
});

runTest('3. Blocks updates to non-existent questions', () => {
  const actions: AssignmentAction[] = [
    { type: 'UPDATE_QUESTION', questionId: 'q-fake', changes: { questionText: 'Updated' } }
  ];
  
  const result = runActionFirewall({ actions, questions: sampleQuestions });
  
  assert.equal(result.pass, false);
  if (!result.pass) {
    assert.equal(result.code, 'UNKNOWN_QUESTION_TARGET');
  }
});

runTest('4. Deduplicates multiple updates to the same question', () => {
  const actions: AssignmentAction[] = [
    { type: 'UPDATE_QUESTION', questionId: 'q1', changes: { hint: 'Hint 1' } },
    { type: 'UPDATE_QUESTION', questionId: 'q1', changes: { hint: 'Hint 2' } }
  ];
  
  const result = runActionFirewall({ actions, questions: sampleQuestions });
  
  assert.equal(result.pass, true);
  if (result.pass) {
    assert.equal(result.actions.length, 1);
    assert.equal((result.actions[0] as any).changes.hint, 'Hint 2');
  }
});

runTest('5. Rejects contradictory update + delete', () => {
  const actions: AssignmentAction[] = [
    { type: 'UPDATE_QUESTION', questionId: 'q1', changes: { hint: 'Hint 1' } },
    { type: 'DELETE_QUESTION', questionId: 'q1' }
  ];
  
  const result = runActionFirewall({ actions, questions: sampleQuestions });
  
  assert.equal(result.pass, false);
  if (!result.pass) {
    assert.equal(result.code, 'CONTRADICTORY_ACTIONS');
  }
});

runTest('6. Blocks out-of-scope question modification', () => {
  const actions: AssignmentAction[] = [
    { type: 'UPDATE_QUESTION', questionId: 'q2', changes: { questionText: 'Updated' } }
  ];
  const goal: CopilotGoal = { requestType: 'CHANGE', scope: 'QUESTION', targetQuestionIds: ['q1'], referenceType: 'EXPLICIT' };
  
  const result = runActionFirewall({ actions, questions: sampleQuestions, resolvedGoal: goal });
  
  assert.equal(result.pass, false);
  if (!result.pass) {
    assert.equal(result.code, 'SCOPE_VIOLATION');
  }
});

runTest('7. Blocks metadata mutation when scope is QUESTION', () => {
  const actions: AssignmentAction[] = [
    { type: 'UPDATE_QUESTION', questionId: 'q1', changes: { questionText: 'Updated' } },
    { type: 'UPDATE_ASSIGNMENT_METADATA', changes: { title: 'Hacked Title' } }
  ];
  const goal: CopilotGoal = { requestType: 'CHANGE', scope: 'QUESTION', targetQuestionIds: ['q1'], referenceType: 'EXPLICIT' };
  
  const result = runActionFirewall({ actions, questions: sampleQuestions, resolvedGoal: goal });
  
  assert.equal(result.pass, false);
  if (!result.pass) {
    assert.equal(result.code, 'INVALID_METADATA_MUTATION');
  }
});

runTest('8. Rejects > 20 actions', () => {
  const actions: AssignmentAction[] = Array.from({ length: 21 }, (_, i) => ({
    type: 'DELETE_QUESTION', questionId: `q${i}`
  }));
  
  const result = runActionFirewall({ actions, questions: sampleQuestions });
  
  assert.equal(result.pass, false);
  if (!result.pass) {
    assert.equal(result.code, 'EXCESSIVE_ACTIONS');
  }
});

console.log(`\nResults: ${testsPassed} passed, ${testsFailed} failed.`);
if (testsFailed > 0) {
  process.exit(1);
}

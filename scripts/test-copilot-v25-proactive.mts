#!/usr/env node
/**
 * scripts/test-copilot-v25-proactive.mts
 *
 * Elora Copilot V2.5 — Proactive Reasoning & Constraint Preservation Tests
 */

import assert from 'node:assert/strict';
import { runActionFirewall } from '../src/services/copilotActionFirewall.js';
import type { AssignmentAction } from '../src/services/assignmentActionTypes.js';
import type { GeneratedQuestion } from '../src/services/assignmentGenerator.js';
import type { CopilotGoal } from '../src/services/copilotAssignmentTypes.js';

console.log('🧪 Testing Elora Copilot V2.5 — Constraint Preservation Firewall\n');

// ── Shared Test Data ─────────────────────────────────────────────────────────

const sampleQuestions: GeneratedQuestion[] = [
  {
    id: 'q1',
    type: 'multiple_choice',
    questionText: 'What is 2+2?',
    options: ['3', '4', '5'],
    correctAnswer: '4',
    correctOptionIndex: 1,
    learningObjective: 'Addition'
  },
  {
    id: 'q2',
    type: 'multiple_choice',
    questionText: 'Capital of France?',
    options: ['Paris', 'Rome'],
    correctAnswer: 'Paris',
    correctOptionIndex: 0,
    learningObjective: 'Geography'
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

runTest('1. Blocks changing correct answer when constrained to preserve answers', () => {
  const actions: AssignmentAction[] = [
    { type: 'UPDATE_QUESTION', questionId: 'q1', changes: { correctAnswer: '5', correctOptionIndex: 2 } }
  ];
  const goal: CopilotGoal = { 
    requestType: 'CHANGE', 
    scope: 'QUESTION', 
    targetQuestionIds: ['q1'], 
    referenceType: 'EXPLICIT',
    constraints: ['preserve answers']
  };
  
  const result = runActionFirewall({ actions, questions: sampleQuestions, resolvedGoal: goal });
  
  assert.equal(result.pass, false);
  if (!result.pass) {
    assert.equal(result.code, 'CONSTRAINT_VIOLATION');
  }
});

runTest('2. Blocks changing options when constrained to preserve answers', () => {
  const actions: AssignmentAction[] = [
    { type: 'UPDATE_QUESTION', questionId: 'q1', changes: { options: ['1', '2', '4'] } }
  ];
  const goal: CopilotGoal = { 
    requestType: 'CHANGE', 
    scope: 'QUESTION', 
    targetQuestionIds: ['q1'], 
    referenceType: 'EXPLICIT',
    constraints: ['keep the key']
  };
  
  const result = runActionFirewall({ actions, questions: sampleQuestions, resolvedGoal: goal });
  
  assert.equal(result.pass, false);
  if (!result.pass) {
    assert.equal(result.code, 'CONSTRAINT_VIOLATION');
  }
});

runTest('3. Allows changing wording when constrained to preserve answers', () => {
  const actions: AssignmentAction[] = [
    { type: 'UPDATE_QUESTION', questionId: 'q1', changes: { questionText: 'What is two plus two?' } }
  ];
  const goal: CopilotGoal = { 
    requestType: 'CHANGE', 
    scope: 'QUESTION', 
    targetQuestionIds: ['q1'], 
    referenceType: 'EXPLICIT',
    constraints: ['preserve answers']
  };
  
  const result = runActionFirewall({ actions, questions: sampleQuestions, resolvedGoal: goal });
  
  assert.equal(result.pass, true);
});

runTest('4. Blocks deleting questions when preserving objectives', () => {
  const actions: AssignmentAction[] = [
    { type: 'DELETE_QUESTION', questionId: 'q2' }
  ];
  const goal: CopilotGoal = { 
    requestType: 'CHANGE', 
    scope: 'ASSIGNMENT', 
    targetQuestionIds: null, 
    referenceType: 'ALL',
    constraints: ['preserve objectives']
  };
  
  const result = runActionFirewall({ actions, questions: sampleQuestions, resolvedGoal: goal });
  
  assert.equal(result.pass, false);
  if (!result.pass) {
    assert.equal(result.code, 'CONSTRAINT_VIOLATION');
  }
});

runTest('5. Blocks changing topic when preserving objectives', () => {
  const actions: AssignmentAction[] = [
    { type: 'UPDATE_QUESTION', questionId: 'q2', changes: { learningObjective: 'History' } }
  ];
  const goal: CopilotGoal = { 
    requestType: 'CHANGE', 
    scope: 'QUESTION', 
    targetQuestionIds: ['q2'], 
    referenceType: 'EXPLICIT',
    constraints: ['do not change topic']
  };
  
  const result = runActionFirewall({ actions, questions: sampleQuestions, resolvedGoal: goal });
  
  assert.equal(result.pass, false);
  if (!result.pass) {
    assert.equal(result.code, 'CONSTRAINT_VIOLATION');
  }
});

console.log(`\nResults: ${testsPassed} passed, ${testsFailed} failed.`);
if (testsFailed > 0) {
  process.exit(1);
}

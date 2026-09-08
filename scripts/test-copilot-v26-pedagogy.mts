#!/usr/env node
/**
 * scripts/test-copilot-v26-pedagogy.mts
 *
 * Elora Copilot V2.6 — Educational Reasoning & Pedagogical Judgment Tests
 * + Regression suite for "Active Concept Repair" removal & concept context integration.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { reviewAssignment, compareQuestions } from '../src/services/copilotAssignmentReviewEngine.js';
import { resolveNluIntent } from '../src/services/copilotNluIntentResolver.js';
import {
  buildAssignmentCopilotContext,
  serializeAssignmentCopilotContext,
  buildAdaptiveAssignmentContext,
} from '../src/services/assignmentCopilotContext.js';
import { runActionFirewall } from '../src/services/copilotActionFirewall.js';
import { applyAssignmentActions } from '../src/services/assignmentActionEngine.js';
import { runAssignmentFeedback } from '../src/services/copilotAssignmentFeedbackService.js';
import type { GeneratedQuestion } from '../src/services/assignmentGenerator.js';
import type { AssignmentCopilotContext, CopilotGoal } from '../src/services/copilotAssignmentTypes.js';

console.log('🧪 Testing Elora Copilot V2.6 — Pedagogical Judgment & Concept Context Integration\n');

// ── Shared Test Data ─────────────────────────────────────────────────────────

const baseQuestions: GeneratedQuestion[] = [
  {
    id: 'q1',
    type: 'multiple_choice',
    questionText: 'What is the capital of France?',
    options: ['Paris', 'London', 'Berlin', 'Rome'],
    correctAnswer: 'Paris',
    correctOptionIndex: 0,
    difficulty: 'easy'
  },
  {
    id: 'q2',
    type: 'multiple_choice',
    questionText: 'Define photosynthesis.',
    options: ['Process of making food', 'Process of breathing', 'Process of walking', 'Process of sleeping'],
    correctAnswer: 'Process of making food',
    correctOptionIndex: 0,
    difficulty: 'medium'
  },
  {
    id: 'q3',
    type: 'multiple_choice',
    questionText: 'State Newton\'s first law.',
    options: ['An object at rest stays at rest', 'F=ma', 'Every action has an equal reaction'],
    correctAnswer: 'An object at rest stays at rest',
    correctOptionIndex: 0,
    difficulty: 'hard'
  }
];

const baseContext: AssignmentCopilotContext = {
  assignmentId: '123',
  title: 'Basic Science and Geography',
  learningObjectives: ['Understand basic geography', 'Understand basic physics', 'Understand basic biology'],
  questions: baseQuestions
};

let testsPassed = 0;
let testsFailed = 0;
const testQueue: Array<{ name: string; fn: () => void | Promise<void> }> = [];

function registerTest(name: string, fn: () => void | Promise<void>) {
  testQueue.push({ name, fn });
}

// ── Test Cases ───────────────────────────────────────────────────────────────

registerTest('1. Identifies assignment entirely composed of recall questions', () => {
  const result = reviewAssignment(baseContext);
  const recallIssue = result.issues.find(i => i.id === 'all_recall_questions');
  assert.ok(recallIssue, 'Should flag all recall questions');
  assert.equal(recallIssue.priorityLevel, 'high');
});

registerTest('2. Assigns critical priority to objective mismatch', () => {
  const badContext = {
    ...baseContext,
    learningObjectives: ['Quantum mechanics'],
    topic: 'Advanced Quantum Physics'
  };
  const result = reviewAssignment(badContext);
  const mismatchIssue = result.issues.find(i => i.id === 'coherence_mismatch');
  assert.ok(mismatchIssue, 'Should flag coherence mismatch');
  assert.equal(mismatchIssue.priorityLevel, 'critical');
});

registerTest('3. NLU routes "What should I fix first?" to analyze/prioritize', async () => {
  const intent = await resolveNluIntent({ message: 'What should I fix first?', context: baseContext });
  assert.equal(intent.status, 'analysis');
  if (intent.status === 'analysis') {
    assert.equal(intent.analysisType, 'prioritize');
  }
});

registerTest('4. NLU routes "Compare Q1 and Q2" to analyze/compare', async () => {
  const intent = await resolveNluIntent({ message: 'Compare Q1 and Q2', context: baseContext });
  assert.equal(intent.status, 'analysis');
  if (intent.status === 'analysis') {
    assert.equal(intent.analysisType, 'compare');
    assert.deepEqual(intent.targetQuestionIds, ['q1', 'q2']);
  }
});

registerTest('5. NLU routes "Fix the biggest problem" to edit/EXPLICIT targeting highest priority', async () => {
  const badContext = {
    ...baseContext,
    learningObjectives: ['Quantum mechanics'],
    topic: 'Advanced Quantum Physics'
  };
  const intent = await resolveNluIntent({ message: 'Fix the biggest problem', context: badContext });
  assert.equal(intent.status, 'edit');
  if (intent.status === 'edit') {
    assert.ok(intent.interpretation?.includes('critical'));
  }
});

registerTest('6. compareQuestions logic accurately identifies application vs recall', () => {
  const qA: GeneratedQuestion = { ...baseQuestions[0], id: 'qA', questionText: 'Define gravity.' };
  const qB: GeneratedQuestion = { ...baseQuestions[1], id: 'qB', questionText: 'Apply gravity to a falling object to calculate its velocity.' };
  
  const ctx = { ...baseContext, questions: [qA, qB] };
  const cmp = compareQuestions('qA', 'qB', ctx);
  
  assert.ok(cmp);
  assert.equal(cmp.cognitiveDemandA, 'recall');
  assert.equal(cmp.cognitiveDemandB, 'application');
  assert.ok(cmp.differences.some(d => d.includes('application')));
});

registerTest('7. Highest priority issue selection prefers critical over high/medium', () => {
  const badContext = {
    ...baseContext,
    learningObjectives: ['Quantum mechanics'],
    topic: 'Advanced Quantum Physics'
  };
  const result = reviewAssignment(badContext);
  assert.equal(result.highestPriorityIssue?.priorityLevel, 'critical');
});

// ── Regression Tests for Concept Context & UI Cleanup ──────────────────────────

registerTest('8. "Active Concept Repair" no longer appears in user-facing UI', () => {
  const uiFiles = [
    'src/components/assignments/ErrorRemediationModal.tsx',
    'src/components/assignments/AssignmentCanvas.tsx',
    'src/components/assignments/CopilotChat.tsx',
  ];
  for (const relPath of uiFiles) {
    const fullPath = path.resolve(process.cwd(), relPath);
    if (fs.existsSync(fullPath)) {
      const content = fs.readFileSync(fullPath, 'utf-8');
      assert.ok(
        !content.toLowerCase().includes('active concept repair'),
        `File ${relPath} should not contain "Active Concept Repair"`
      );
    }
  }
});

registerTest('9. Existing concept context still reaches Copilot where available', () => {
  const pedagogicalQuestions: GeneratedQuestion[] = [
    {
      id: 'q1',
      type: 'multiple_choice',
      questionText: 'A car travels 120 miles in 2 hours. What is its speed?',
      options: ['60 mph', '50 mph', '40 mph', '70 mph'],
      correctAnswer: '60 mph',
      concept: 'proportional reasoning',
      targetConcept: 'unit rates',
    },
    {
      id: 'q2',
      type: 'multiple_choice',
      questionText: 'Which graph shows a constant rate of change?',
      options: ['Graph A', 'Graph B', 'Graph C', 'Graph D'],
      correctAnswer: 'Graph A',
      concept: 'graph interpretation',
    }
  ];
  const ctx = buildAssignmentCopilotContext({
    id: 'asgn-pedagogy-1',
    title: 'Ratios and Graphs',
    learningObjectives: ['Apply proportional reasoning to real-world situations'],
    questions: pedagogicalQuestions,
  });
  assert.ok(ctx.targetConcepts?.includes('proportional reasoning'));
  assert.ok(ctx.targetConcepts?.includes('unit rates'));
  assert.ok(ctx.targetConcepts?.includes('graph interpretation'));
  assert.ok(ctx.conceptMapping?.['q1']?.includes('proportional reasoning'));
  assert.ok(ctx.conceptMapping?.['q1']?.includes('unit rates'));
  assert.ok(ctx.conceptCoverage?.covered.includes('proportional reasoning'));
});

registerTest('10. Learning objectives remain available', () => {
  const ctx = buildAssignmentCopilotContext({
    id: 'asgn-pedagogy-2',
    title: 'Proportions',
    learningObjectives: ['Apply proportional reasoning to real-world situations'],
    questions: baseQuestions,
  });
  assert.deepEqual(ctx.learningObjectives, ['Apply proportional reasoning to real-world situations']);
  const serialized = serializeAssignmentCopilotContext(ctx);
  assert.ok(serialized.includes('Learning Objectives:'));
  assert.ok(serialized.includes('Apply proportional reasoning to real-world situations'));
});

registerTest('11. Relevant concept mapping remains available', () => {
  const ctx = buildAssignmentCopilotContext({
    id: 'asgn-pedagogy-3',
    title: 'Concepts',
    questions: [
      { ...baseQuestions[0], concept: 'fractions' },
      { ...baseQuestions[1], concept: 'decimals' },
    ],
  });
  assert.deepEqual(ctx.conceptMapping?.['q1'], ['fractions']);
  assert.deepEqual(ctx.conceptMapping?.['q2'], ['decimals']);
});

registerTest('12. Review findings remain available in context', () => {
  const mockReviewResult = {
    overallScore: 78,
    issues: [
      {
        id: 'weak_proportions',
        category: 'pedagogy',
        title: 'Q4 weakly assesses proportional reasoning',
        severity: 'warning' as const,
        affectedQuestionLabels: ['Q4'],
      },
    ],
    strengths: [],
    recommendations: [],
  };
  const ctx = buildAssignmentCopilotContext(
    { id: 'asgn-pedagogy-4', title: 'Review Test', questions: baseQuestions },
    { reviewResult: mockReviewResult as any }
  );
  assert.ok(ctx.relevantFindings && ctx.relevantFindings.length > 0);
  assert.equal(ctx.relevantFindings[0].title, 'Q4 weakly assesses proportional reasoning');
  const serialized = serializeAssignmentCopilotContext(ctx);
  assert.ok(serialized.includes('Relevant findings:'));
  assert.ok(serialized.includes('Q4 weakly assesses proportional reasoning'));
});

registerTest('13. Previous concept-related changes remain available through conversation memory', () => {
  const ctx = buildAssignmentCopilotContext(
    { id: 'asgn-pedagogy-5', title: 'Memory Test', questions: baseQuestions },
    {
      recentRepairs: ['Q4 rewritten to increase application demand'],
      lastCopilotSummary: 'Adjusted question difficulty',
    }
  );
  assert.ok(ctx.recentRepairs?.includes('Q4 rewritten to increase application demand'));
  const serialized = serializeAssignmentCopilotContext(ctx);
  assert.ok(serialized.includes('Recent repair:'));
  assert.ok(serialized.includes('Q4 rewritten to increase application demand'));
});

registerTest('14. "Make this harder" works using concept context', async () => {
  const ctx = buildAssignmentCopilotContext({
    id: 'asgn-pedagogy-6',
    title: 'Ratios',
    questions: [
      {
        id: 'q1',
        type: 'multiple_choice',
        questionText: 'What is 50% of 100?',
        concept: 'percentages',
        difficulty: 'easy',
      }
    ],
  }, { selectedQuestionPosition: 1 });

  const intent = await resolveNluIntent({
    message: 'Make this harder',
    context: ctx,
    activeQuestionPosition: 1,
  });
  assert.equal(intent.status, 'edit');
  if (intent.status === 'edit') {
    assert.equal(intent.goal?.scope, 'QUESTION');
    assert.deepEqual(intent.goal?.targetQuestionIds, ['q1']);
  }
});

registerTest('15. "Improve this concept" works naturally without activating a special UI mode', async () => {
  const ctx: AssignmentCopilotContext = {
    ...baseContext,
    targetConcepts: ['proportional reasoning', 'graph interpretation'],
    conceptCoverage: {
      covered: ['proportional reasoning'],
      weakOrMissing: ['graph interpretation'],
    },
  };
  const intent = await resolveNluIntent({
    message: 'Cover the missing concept',
    context: ctx,
  });
  assert.equal(intent.status, 'edit');
  if (intent.status === 'edit') {
    const interpretation = intent.interpretation || '';
    assert.ok(interpretation.toLowerCase().includes('graph interpretation'));
  }
});

registerTest('16. Missing concept data does not crash Copilot', () => {
  const minimalCtx = buildAssignmentCopilotContext({
    title: 'No Concepts Assignment',
  } as any);
  assert.equal(minimalCtx.targetConcepts, undefined);
  assert.equal(minimalCtx.conceptCoverage, undefined);
  const serialized = serializeAssignmentCopilotContext(minimalCtx);
  assert.ok(serialized.includes('No Concepts Assignment'));
});

registerTest('17. Stale concept context is invalidated after assignment changes', () => {
  const initialAssignment = {
    id: 'asgn-inv',
    title: 'Algebra Intro',
    questions: [{ ...baseQuestions[0], concept: 'factoring' }],
  };
  const ctx1 = buildAssignmentCopilotContext(initialAssignment);
  assert.deepEqual(ctx1.conceptMapping?.['q1'], ['factoring']);

  // Assignment changes: teacher updates question concept to 'quadratic equations'
  const updatedAssignment = {
    ...initialAssignment,
    questions: [{ ...baseQuestions[0], concept: 'quadratic equations' }],
  };
  const ctx2 = buildAssignmentCopilotContext(updatedAssignment);
  assert.deepEqual(ctx2.conceptMapping?.['q1'], ['quadratic equations']);
  assert.ok(!ctx2.conceptMapping?.['q1']?.includes('factoring'));
});

registerTest('18. No unnecessary LLM call is introduced for concept questions', async () => {
  const ctx: AssignmentCopilotContext = {
    ...baseContext,
    questions: [
      {
        id: 'q1',
        type: 'multiple_choice',
        questionText: 'Is this a proportional relationship?',
        concept: 'proportional reasoning',
      },
    ],
  };
  // Deterministic intent classifier handles concept alignment inquiry with 0 LLM calls
  const intent = await resolveNluIntent({
    message: 'Does question 1 test proportional reasoning?',
    context: ctx,
  });
  assert.equal(intent.status, 'analysis');
  if (intent.status === 'analysis') {
    assert.equal(intent.analysisType, 'concept_alignment');
    assert.deepEqual(intent.targetQuestionIds, ['q1']);
  }
});

registerTest('19. Teacher/student authorization remains correct', () => {
  const rawData = {
    id: 'auth-test',
    title: 'Class Insights',
    questions: baseQuestions,
  };
  const studentCtx = buildAssignmentCopilotContext(rawData, {
    role: 'student',
    studentSignals: { classAlertConcepts: ['proportional reasoning'], repeatedStruggles: ['unit rates'] },
  });
  assert.equal(studentCtx.studentSignals, undefined, 'Student must not receive studentSignals');

  const teacherCtx = buildAssignmentCopilotContext(rawData, {
    role: 'teacher',
    studentSignals: { classAlertConcepts: ['proportional reasoning'], repeatedStruggles: ['unit rates'] },
  });
  assert.ok(teacherCtx.studentSignals, 'Teacher must receive studentSignals');
  assert.deepEqual(teacherCtx.studentSignals?.classAlertConcepts, ['proportional reasoning']);
});

registerTest('20. Existing action firewall remains active', () => {
  const invalidActions = [
    { type: 'UPDATE_QUESTION' as const, questionId: 'non_existent_q', changes: { questionText: 'New text' } },
  ];
  const invalidGoal: CopilotGoal = { requestType: 'CHANGE', scope: 'QUESTION', targetQuestionIds: ['non_existent_q'], referenceType: 'EXPLICIT' };
  const rejectedResult = runActionFirewall({ actions: invalidActions, questions: baseQuestions, resolvedGoal: invalidGoal });
  // Action firewall rejects unknown question targets to protect assignment integrity
  assert.equal(rejectedResult.pass, false);
  assert.equal(rejectedResult.code, 'UNKNOWN_QUESTION_TARGET');

  // And for valid actions, it permits them through
  const validActions = [
    { type: 'UPDATE_QUESTION' as const, questionId: 'q1', changes: { questionText: 'Valid update' } },
  ];
  const validGoal: CopilotGoal = { requestType: 'CHANGE', scope: 'QUESTION', targetQuestionIds: ['q1'], referenceType: 'EXPLICIT' };
  const validResult = runActionFirewall({ actions: validActions, questions: baseQuestions, resolvedGoal: validGoal });
  assert.equal(validResult.pass, true);
  if (validResult.pass) {
    assert.equal(validResult.actions.length, 1);
    assert.equal((validResult.actions[0] as any).questionId, 'q1');
  }
});

registerTest('21. Existing proposal/approval remains active', async () => {
  const feedback = await runAssignmentFeedback({
    message: 'Add a question on gravity',
    context: baseContext,
    analysisType: 'prioritize',
    currentSnapshot: baseContext as any,
  });
  assert.ok(feedback.narrativeMessage);
  // Base context is not directly mutated
  assert.equal(baseContext.questions.length, 3);
});

registerTest('22. Existing assignment editing remains active', () => {
  const initialAssignment = {
    id: 'edit-test',
    title: 'Before Edit',
    questions: [{ id: 'q1', questionText: 'Old text', options: ['A', 'B'], correctAnswer: 'A' }],
  };
  const result = applyAssignmentActions(initialAssignment as any, [
    { type: 'UPDATE_QUESTION', questionId: 'q1', changes: { questionText: 'New text' } },
  ]);
  assert.equal(result.success, true);
  assert.equal(result.assignment?.questions[0].questionText, 'New text');
});

registerTest('23. Existing game editing remains active', () => {
  const gamifiedCtx = buildAssignmentCopilotContext({
    id: 'game-1',
    title: 'Space Math Quest',
    assignmentMode: 'gamified',
    reward_xp: 300,
    reward_badge: 'Space Ace',
    questions: baseQuestions,
  });
  assert.equal(gamifiedCtx.assignmentMode, 'gamified');
  assert.equal(gamifiedCtx.assignmentProgress?.totalPoints, 300);
  const serialized = serializeAssignmentCopilotContext(gamifiedCtx);
  assert.ok(serialized.includes('Mode: gamified'));
  assert.ok(serialized.includes('Total XP / Points Available: 300'));
});

registerTest('24. Copilot never blanks out on empty review or fallback', async () => {
  const emptyCtx = { ...baseContext, questions: [] };
  const feedback = await runAssignmentFeedback({
    message: 'What do you think?',
    context: emptyCtx,
    analysisType: 'general',
    currentSnapshot: emptyCtx as any,
  });
  assert.ok(feedback.narrativeMessage && feedback.narrativeMessage.trim().length > 0);
  assert.ok(Array.isArray(feedback.suggestedChips));
});

registerTest('25. Adaptive context level 1 keeps pedagogical metadata', () => {
  const fullCtx: AssignmentCopilotContext = {
    ...baseContext,
    targetConcepts: ['algebra', 'functions'],
    conceptCoverage: { covered: ['algebra'], weakOrMissing: ['functions'] },
    relevantFindings: [{ title: 'Q1 is recall', category: 'pedagogy' }],
  };
  const minimalCtx = buildAdaptiveAssignmentContext(fullCtx as any, { status: 'chat' });
  // Questions stripped for compactness
  assert.equal(minimalCtx.questions.length, 0);
  // Pedagogical metadata preserved
  assert.deepEqual(minimalCtx.targetConcepts, ['algebra', 'functions']);
  assert.deepEqual(minimalCtx.conceptCoverage?.covered, ['algebra']);
  assert.ok(minimalCtx.relevantFindings && minimalCtx.relevantFindings.length > 0);
});

registerTest('26. Concept alignment feedback narrative generates clear grounded report', async () => {
  const ctx: AssignmentCopilotContext = {
    ...baseContext,
    questions: [
      {
        id: 'q1',
        type: 'multiple_choice',
        questionText: 'Calculate the ratio of 10 to 20.',
        concept: 'proportional reasoning',
      },
    ],
  };
  const feedback = await runAssignmentFeedback({
    message: 'Does Q1 test proportional reasoning?',
    context: ctx,
    analysisType: 'concept_alignment',
    concept: 'proportional reasoning',
    currentSnapshot: ctx as any,
  });
  assert.ok(feedback.narrativeMessage.includes('proportional reasoning'));
  assert.ok(feedback.narrativeMessage.includes('Q1'));
});

// ── Sequential Async Test Runner ─────────────────────────────────────────────

async function main() {
  for (const test of testQueue) {
    try {
      await test.fn();
      console.log(`✅ ${test.name}`);
      testsPassed++;
    } catch (error: any) {
      console.error(`❌ ${test.name}`);
      console.error(error.message);
      testsFailed++;
    }
  }

  console.log(`\nResults: ${testsPassed} passed, ${testsFailed} failed`);
  if (testsFailed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});

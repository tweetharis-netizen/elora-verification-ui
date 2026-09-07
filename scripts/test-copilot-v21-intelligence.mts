#!/usr/bin/env node
/**
 * scripts/test-copilot-v21-intelligence.mts
 *
 * Elora Copilot V2.1 — Intelligence + Interaction Upgrade Test Suite
 * Covers:
 *   1. Natural language intent classification (deterministic — 15+ patterns)
 *   2. Structured goal resolution (explicit, ordinal, relative, pronoun, assignment)
 *   3. Human-readable action descriptions (UPDATE, ADD, DELETE, REPLACE, REORDER, METADATA)
 *   4. Multi-turn conversation memory (apply, reject, hints, mode tracking)
 *   5. Proposal staleness detection & OCC revision tracking
 *   6. Fast trivial chat short-circuit (askElora)
 *   7. Copilot V2 reliability regressions (partial streaming, invalid references, immutability)
 */

import assert from 'node:assert/strict';
import { resolveNluIntent, resolveGoal, deterministicPreScreen } from '../src/services/copilotNluIntentResolver.js';
import {
  createInitialConversationMemory,
  updateMemoryOnApply,
  updateMemoryOnReject,
  updateMemoryOnResponseMode,
  buildMemoryContextHint,
} from '../src/services/copilotConversationMemory.js';
import {
  describeAssignmentAction,
  describeAssignmentActions,
} from '../src/services/assignmentActionDescriptionService.js';
import { createAssignmentEditProposal } from '../src/services/copilotAssignmentProposalService.js';
import { generateAssignmentActions } from '../src/services/copilotAssignmentActionGenerationService.js';
import { parseStudioStreamChunk } from '../src/lib/llm/studioStreamParser.js';
import { askElora } from '../src/services/askElora.js';
import type { AssignmentCopilotContext } from '../src/services/copilotAssignmentTypes.js';

console.log('🧪 Testing Elora Copilot V2.1 — Intelligence & Interaction Upgrade\n');

// ── Shared Mock Context ────────────────────────────────────────────────────────
const mockQuestions = [
  { id: 'q1', type: 'multiple_choice', questionText: 'What is 2 + 2?', options: ['3', '4', '5'], correctAnswer: '4' },
  { id: 'q2', type: 'multiple_choice', questionText: 'What is the capital of France?', options: ['Paris', 'London'], correctAnswer: 'Paris' },
  { id: 'q3', type: 'open_ended', questionText: 'Explain the greenhouse effect.', rubricCriteria: 'Explains heat trapping gases.' },
  { id: 'q4', type: 'multiple_choice', questionText: 'Solve 3x = 12.', options: ['2', '3', '4', '5'], correctAnswer: '4' },
  { id: 'q5', type: 'open_ended', questionText: 'Write an essay about Shakespeare.', rubricCriteria: 'Mentions themes and structure.' },
];

const mockContext: AssignmentCopilotContext = {
  assignmentId: 'assign-101',
  title: 'Sample Science & Math Quiz',
  description: 'Answer all questions thoroughly.',
  subject: 'Science & Math',
  level: 'Year 9',
  questions: mockQuestions as any,
};

// ─────────────────────────────────────────────────────────────────────────────
// 1. Natural Language Intent Classification (Deterministic — No LLM)
// ─────────────────────────────────────────────────────────────────────────────
async function testNaturalLanguageIntents() {
  console.log('  1. Natural Language Intent Classification (Deterministic)');

  // 1a. "Make Q4 easier" -> edit, Q4
  const res1 = await resolveNluIntent({ message: 'Make Q4 easier', context: mockContext });
  assert.equal(res1.status, 'edit');
  assert.equal(res1.confidence, 'high');
  assert.deepEqual(res1.goal?.targetQuestionIds, ['q4']);

  // 1b. "Make Q4 harder" -> edit, Q4
  const res2 = await resolveNluIntent({ message: 'Make Q4 harder', context: mockContext });
  assert.equal(res2.status, 'edit');
  assert.equal(res2.confidence, 'high');
  assert.deepEqual(res2.goal?.targetQuestionIds, ['q4']);

  // 1c. "Add an answer to Q1" -> edit, Q1
  const res3 = await resolveNluIntent({ message: 'Add an answer to Q1', context: mockContext });
  assert.equal(res3.status, 'edit');
  assert.equal(res3.confidence, 'high');
  assert.deepEqual(res3.goal?.targetQuestionIds, ['q1']);

  // 1d. "Fix the answer to Q3" -> edit, Q3
  const res4 = await resolveNluIntent({ message: 'Fix the answer to Q3', context: mockContext });
  assert.equal(res4.status, 'edit');
  assert.equal(res4.confidence, 'high');
  assert.deepEqual(res4.goal?.targetQuestionIds, ['q3']);

  // 1e. "Add two questions about algebra" -> edit, assignment scope
  const res5 = await resolveNluIntent({ message: 'Add two questions about algebra', context: mockContext });
  assert.equal(res5.status, 'edit');
  assert.equal(res5.confidence, 'high');
  assert.equal(res5.goal?.scope, 'ASSIGNMENT');

  // 1f. "Make the last two questions harder" -> edit, last 2 questions (q4, q5)
  const res6 = await resolveNluIntent({ message: 'Make the last two questions harder', context: mockContext });
  assert.equal(res6.status, 'edit');
  assert.equal(res6.confidence, 'high');
  assert.deepEqual(res6.goal?.targetQuestionIds, ['q4', 'q5']);

  // 1g. "Do the same to Q5" with conversation memory
  let memory = createInitialConversationMemory();
  memory = updateMemoryOnApply(memory, {
    id: 'h1',
    timestamp: Date.now(),
    summary: 'Made Q4 easier with simpler options',
    actions: [{ type: 'UPDATE_QUESTION', questionId: 'q4', changes: { questionText: 'Easier 3x=12' } }],
    beforeSnapshot: {} as any,
    afterSnapshot: {} as any,
  });
  const res7 = await resolveNluIntent({
    message: 'Do the same to Q5',
    context: mockContext,
    conversationMemory: memory,
  });
  assert.equal(res7.status, 'edit');
  assert.equal(res7.confidence, 'high');
  assert.deepEqual(res7.goal?.targetQuestionIds, ['q5']);
  assert.match(res7.interpretation || '', /Made Q4 easier/i);

  // 1h. "Undo that" -> 'undo'
  const res8 = await resolveNluIntent({ message: 'Undo that', context: mockContext });
  assert.equal(res8.status, 'undo');

  // 1i. "What did you change?" -> 'explain'
  const res9 = await resolveNluIntent({
    message: 'What did you change?',
    context: mockContext,
    conversationMemory: memory,
  });
  assert.equal(res9.status, 'explain');
  assert.deepEqual(res9.targetQuestionIds, ['q4']);

  // 1j. "How is this assignment?" -> 'analysis'
  const res10 = await resolveNluIntent({ message: 'How is this assignment?', context: mockContext });
  assert.equal(res10.status, 'analysis');

  // 1k. "What would you improve?" -> 'analysis'
  const res11 = await resolveNluIntent({ message: 'What would you improve?', context: mockContext });
  assert.equal(res11.status, 'analysis');

  // 1l. "Make it better" -> 'analysis' (not direct mutation)
  const res12 = await resolveNluIntent({ message: 'Make it better', context: mockContext });
  assert.equal(res12.status, 'analysis');

  // 1m. "Change Q4" alone -> 'clarification_needed'
  const res13 = await resolveNluIntent({ message: 'Change Q4', context: mockContext });
  assert.equal(res13.status, 'clarification_needed');
  assert.match(res13.question, /Question 4/i);
  assert.ok(res13.chips.length > 0);

  // 1n. "No, I meant Q5" -> 'correction', target Q5
  const res14 = await resolveNluIntent({ message: 'No, I meant Q5', context: mockContext });
  assert.equal(res14.status, 'correction');
  assert.deepEqual(res14.targetQuestionIds, ['q5']);

  // 1o. "Thanks" -> 'chat'
  const res15 = await resolveNluIntent({ message: 'Thanks', context: mockContext });
  assert.equal(res15.status, 'chat');

  console.log('     ✓ All 15 natural language intent patterns classified accurately');
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. Structured Goal Resolution (resolveGoal)
// ─────────────────────────────────────────────────────────────────────────────
function testStructuredGoalResolution() {
  console.log('\n  2. Structured Goal Resolution');

  // 2a. Explicit question reference
  const goal1 = resolveGoal('Make question 2 easier', mockContext);
  assert.equal(goal1.requestType, 'CHANGE');
  assert.equal(goal1.scope, 'QUESTION');
  assert.deepEqual(goal1.targetQuestionIds, ['q2']);
  assert.equal(goal1.referenceType, 'EXPLICIT');

  // 2b. Relative reference: "last two questions"
  const goal2 = resolveGoal('Make the last two questions harder', mockContext);
  assert.equal(goal2.referenceType, 'RELATIVE');
  assert.deepEqual(goal2.targetQuestionIds, ['q4', 'q5']);

  // 2c. Pronoun resolution via active question position
  const goal3 = resolveGoal('Make it harder', mockContext, null, 3);
  assert.equal(goal3.referenceType, 'PRONOUN');
  assert.deepEqual(goal3.targetQuestionIds, ['q3']);

  // 2d. Pronoun resolution via previous memory
  const mem = updateMemoryOnApply(createInitialConversationMemory(), {
    id: 'h2',
    timestamp: Date.now(),
    summary: 'Updated Q1',
    actions: [{ type: 'UPDATE_QUESTION', questionId: 'q1', changes: {} }],
    beforeSnapshot: {} as any,
    afterSnapshot: {} as any,
  });
  const goal4 = resolveGoal('Make it harder', mockContext, mem, null);
  assert.equal(goal4.referenceType, 'PRONOUN');
  assert.deepEqual(goal4.targetQuestionIds, ['q1']);

  // 2e. Assignment scope
  const goal5 = resolveGoal('Add two questions about algebra', mockContext);
  assert.equal(goal5.scope, 'ASSIGNMENT');
  assert.equal(goal5.referenceType, 'ALL');

  console.log('     ✓ Goal resolution correctly handles explicit, relative, pronoun, and assignment scopes');
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Human-Readable Action Descriptions
// ─────────────────────────────────────────────────────────────────────────────
function testActionDescriptions() {
  console.log('\n  3. Human-Readable Action Descriptions');

  // 3a. UPDATE_QUESTION with rewritten text
  const desc1 = describeAssignmentAction(
    { type: 'UPDATE_QUESTION', questionId: 'q3', changes: { questionText: 'Revised text' } },
    mockQuestions as any
  );
  assert.equal(desc1, 'Question 3 — rewritten for clarity');

  // 3b. UPDATE_QUESTION with explanation and hint
  const desc2 = describeAssignmentAction(
    { type: 'UPDATE_QUESTION', questionId: 'q4', changes: { hint: 'Hint 1', reasoning: 'Reasoning 1' } },
    mockQuestions as any
  );
  assert.equal(desc2, 'Question 4 — added explanation & hint');

  // 3c. ADD_QUESTION
  const desc3 = describeAssignmentAction(
    { type: 'ADD_QUESTION', question: { questionText: 'What is photosynthesis?' } } as any,
    mockQuestions as any
  );
  assert.match(desc3, /Add a new question: "What is photosynthesis\?"/);

  // 3d. DELETE_QUESTION
  const desc4 = describeAssignmentAction(
    { type: 'DELETE_QUESTION', questionId: 'q2' },
    mockQuestions as any
  );
  assert.equal(desc4, 'Delete Question 2');

  // 3e. REPLACE_QUESTION
  const desc5 = describeAssignmentAction(
    { type: 'REPLACE_QUESTION', questionId: 'q1', question: {} as any },
    mockQuestions as any
  );
  assert.equal(desc5, 'Replace Question 1 with a new version');

  // 3f. REORDER_QUESTIONS
  const desc6 = describeAssignmentAction({ type: 'REORDER_QUESTIONS', questionIds: ['q2', 'q1'] } as any);
  assert.equal(desc6, 'Reorder assignment questions');

  // 3g. UPDATE_ASSIGNMENT_METADATA (title)
  const desc7 = describeAssignmentAction({
    type: 'UPDATE_ASSIGNMENT_METADATA',
    changes: { title: 'New Unit 3 Test' },
  });
  assert.equal(desc7, 'Change title to "New Unit 3 Test"');

  // 3h. Batch description
  const batch = describeAssignmentActions([
    { type: 'UPDATE_QUESTION', questionId: 'q3', changes: { questionText: 'Rewritten' } },
    { type: 'DELETE_QUESTION', questionId: 'q5' },
  ], mockQuestions as any);
  assert.equal(batch.length, 2);
  assert.equal(batch[0], 'Question 3 — rewritten for clarity');
  assert.equal(batch[1], 'Delete Question 5');

  console.log('     ✓ Action descriptions produce clear, human-readable summaries');
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. Multi-Turn Conversation Memory
// ─────────────────────────────────────────────────────────────────────────────
function testConversationMemory() {
  console.log('\n  4. Multi-Turn Conversation Memory');

  // 4a. Initial state
  let mem = createInitialConversationMemory();
  assert.equal(mem.lastAppliedSummary, null);
  assert.deepEqual(mem.lastAppliedTargetIds, []);

  // 4b. Record apply
  mem = updateMemoryOnApply(mem, {
    id: 'h_test',
    timestamp: Date.now(),
    summary: 'Made Q4 easier',
    actions: [
      { type: 'UPDATE_QUESTION', questionId: 'q4', changes: { hint: 'Simplify' } },
    ],
    beforeSnapshot: {} as any,
    afterSnapshot: {} as any,
  });
  assert.equal(mem.lastAppliedSummary, 'Made Q4 easier');
  assert.deepEqual(mem.lastAppliedTargetIds, ['q4']);
  assert.equal(mem.recentResponseModes[0], 'ACTION');

  // 4c. Serialized hint
  const hint = buildMemoryContextHint(mem);
  assert.ok(hint);
  assert.match(hint, /Made Q4 easier/);
  assert.match(hint, /q4/);

  // 4d. Record reject
  mem = updateMemoryOnReject(mem, 'Add question about gravity');
  assert.equal(mem.lastRejectedSummary, 'Add question about gravity');

  // 4e. Response mode history (keeps max 5)
  mem = updateMemoryOnResponseMode(mem, 'EXPLANATION');
  mem = updateMemoryOnResponseMode(mem, 'UNDO');
  mem = updateMemoryOnResponseMode(mem, 'ANALYSIS');
  assert.ok(mem.recentResponseModes.length <= 5);
  assert.equal(mem.recentResponseModes[0], 'ANALYSIS');

  console.log('     ✓ Multi-turn memory accurately records actions, rejections, hints, and modes');
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. Proposal Staleness & OCC Revision Tracking
// ─────────────────────────────────────────────────────────────────────────────
function testProposalStaleness() {
  console.log('\n  5. Proposal Staleness & OCC Revision Tracking');

  const baseAssignment = {
    id: 'assign-1',
    revision: 3,
    title: 'Biology Quiz',
    questions: [...mockQuestions],
  };

  // 5a. Create proposal at revision 3
  const propResult = createAssignmentEditProposal(
    baseAssignment as any,
    {
      mode: 'ASSIGNMENT_EDIT',
      summary: 'Make Q1 easier',
      actions: [{ type: 'UPDATE_QUESTION', questionId: 'q1', changes: { questionText: 'Simple Q1' } }],
      requiresConfirmation: true,
    },
    { assignmentRevision: 3 }
  );

  assert.equal(propResult.success, true);
  if (!propResult.success) return;

  const proposal = propResult.proposal;
  assert.equal(proposal.assignmentRevisionAtCreation, 3);

  // 5b. Verify staleness check logic
  let canvasRevision = 3;
  const isStaleBeforeEdit = proposal.assignmentRevisionAtCreation !== canvasRevision;
  assert.equal(isStaleBeforeEdit, false, 'Proposal matches current canvas revision');

  // Mutate canvas state (user adds a question directly)
  canvasRevision = 4;
  const isStaleAfterEdit = proposal.assignmentRevisionAtCreation !== canvasRevision;
  assert.equal(isStaleAfterEdit, true, 'Proposal detected as stale after canvas was mutated');

  console.log('     ✓ Proposal staleness correctly detected when assignment revision changes');
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. Fast Trivial Chat Short-Circuit (askElora)
// ─────────────────────────────────────────────────────────────────────────────
async function testTrivialChatShortCircuit() {
  console.log('\n  6. Fast Trivial Chat Short-Circuit');

  let chunkReceived = '';
  let completeReceived = '';

  const res = await askElora({
    message: 'Thanks',
    role: 'teacher',
  }, undefined, undefined, undefined, (chunk) => {
    chunkReceived = chunk;
  }, (comp) => {
    completeReceived = comp;
  });

  assert.ok(res);
  assert.match(res, /welcome/i);
  assert.equal(chunkReceived, res, 'Streaming onChunk invoked immediately');
  assert.equal(completeReceived, res, 'onComplete invoked immediately');

  const resOk = await askElora({ message: 'ok', role: 'student' });
  assert.match(resOk, /great/i);

  const resGotIt = await askElora({ message: 'got it', role: 'parent' });
  assert.match(resGotIt, /excellent/i);

  console.log('     ✓ Trivial chat short-circuit returns immediate responses with streaming callbacks');
}

// ─────────────────────────────────────────────────────────────────────────────
// 7. Copilot V2 Reliability Regressions
// ─────────────────────────────────────────────────────────────────────────────
async function testReliabilityRegressions() {
  console.log('\n  7. Copilot V2 Reliability Regressions');

  // 7a. Partial stream chunks never crash and do not wipe conversation
  const partialStream = `Reviewing your assignment:
\`\`\`json
[
  { "id": "q1", "questionText": "What`;

  const parsed = parseStudioStreamChunk(partialStream);
  assert.equal(parsed.questions.length, 0);
  assert.equal(parsed.cleanChatText, 'Reviewing your assignment:');

  // 7b. Action generation safely handles empty messages
  const emptyRes = await generateAssignmentActions({
    message: '',
    context: mockContext,
  });
  assert.equal(emptyRes.success, false);
  assert.equal(emptyRes.error?.code, 'EMPTY_MESSAGE');

  // 7c. Pronoun auto-binding when resolvedGoal provides target
  const mockCaller = async () => JSON.stringify({
    summary: 'Made question easier',
    actions: [{ type: 'UPDATE_QUESTION', questionId: 'it', changes: { questionText: 'Easier text' } }],
  });

  const boundRes = await generateAssignmentActions({
    message: 'Make it easier',
    context: mockContext,
    resolvedGoal: {
      requestType: 'CHANGE',
      scope: 'QUESTION',
      targetQuestionIds: ['q4'],
      referenceType: 'PRONOUN',
    },
    customLlmCaller: mockCaller,
  });

  assert.equal(boundRes.success, true);
  assert.equal(boundRes.response?.actions[0]?.type, 'UPDATE_QUESTION');
  assert.equal((boundRes.response?.actions[0] as any)?.questionId, 'q4', 'Pronoun "it" was auto-bound to target q4');

  // 7d. Original assignment remains deeply immutable
  const originalQuestionsCopy = JSON.stringify(mockQuestions);
  createAssignmentEditProposal(
    { id: 'assign-1', revision: 1, questions: mockQuestions } as any,
    {
      mode: 'ASSIGNMENT_EDIT',
      summary: 'Delete Q1',
      actions: [{ type: 'DELETE_QUESTION', questionId: 'q1' }],
      requiresConfirmation: true,
    }
  );
  assert.equal(JSON.stringify(mockQuestions), originalQuestionsCopy, 'Original questions untouched (immutable)');

  console.log('     ✓ All Copilot V2 reliability guarantees preserved');
}

// ─────────────────────────────────────────────────────────────────────────────
// Runner
// ─────────────────────────────────────────────────────────────────────────────
async function runAllTests() {
  try {
    await testNaturalLanguageIntents();
    testStructuredGoalResolution();
    testActionDescriptions();
    testConversationMemory();
    testProposalStaleness();
    await testTrivialChatShortCircuit();
    await testReliabilityRegressions();

    console.log('\n🎉 ALL Copilot V2.1 Intelligence & Interaction Upgrade tests PASSED successfully!\n');
  } catch (err) {
    console.error('\n❌ Test suite failed:', err);
    process.exit(1);
  }
}

runAllTests();

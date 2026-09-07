/**
 * scripts/test-copilot-v23-context-planning.mts
 *
 * Elora Copilot V2.3 — Smart Context Model + Planning Upgrade Test Suite
 *
 * Covers all V2.3 surface areas:
 *   1.  AssignmentCopilotContext accepts selectedQuestion, recentCopilotContext, assignmentProgress
 *   2.  buildAssignmentCopilotContext() backward-compatible with no options
 *   3.  selectedQuestion populated from selectedQuestionPosition
 *   4.  Position boundary checks (0, out-of-range, last, first)
 *   5.  recentCopilotContext only populated when fields present
 *   6.  assignmentProgress derived from rewardXp
 *   7.  selectedQuestion text truncated to <=200 chars
 *   8.  recentCopilotContext fields truncated to their limits
 *   9.  Serializer emits ACTIVE QUESTION section when selectedQuestion set
 *  10.  Serializer does NOT emit ACTIVE QUESTION when absent
 *  11.  Serializer emits RECENT CONTEXT section when recentCopilotContext set
 *  12.  Serializer emits assignmentProgress fields
 *  13.  V2.2 serializer fields still present (regression)
 *  14.  System prompt contains INTERNAL PLANNING preamble
 *  15.  System prompt V2.2 content still present (regression)
 *  16.  User prompt emits PINNED QUESTION when context.selectedQuestion set
 *  17.  User prompt falls back to ACTIVE CONTEXT when only position set
 *  18.  User prompt emits no question hint when neither field set
 *  19.  Goal section still emitted alongside V2.3 fields
 *  20.  buildCopilotAssignmentPrompt integration — both sections populated
 *  21.  Conversation memory regression — buildMemoryContextHint still works
 *  22.  Full prompt includes RECENT CONTEXT from serializer
 */

import assert from 'node:assert/strict';
import {
  buildAssignmentCopilotContext,
  serializeAssignmentCopilotContext,
} from '../src/services/assignmentCopilotContext.js';
import {
  buildCopilotAssignmentSystemPrompt,
  buildCopilotAssignmentUserPrompt,
  buildCopilotAssignmentPrompt,
} from '../src/services/copilotAssignmentPromptBuilder.js';
import {
  createInitialConversationMemory,
  updateMemoryOnApply,
  buildMemoryContextHint,
} from '../src/services/copilotConversationMemory.js';
import type { AssignmentCopilotContext, CopilotGoal } from '../src/services/copilotAssignmentTypes.js';

console.log('Testing Elora Copilot V2.3 - Smart Context Model + Planning Upgrade\n');

// Shared test data
const mockQuestions = [
  {
    id: 'q1', type: 'multiple_choice',
    questionText: 'What is 2 + 2?',
    options: ['3', '4', '5', '6'], correctAnswer: '4', correctOptionIndex: 1,
    rubricCriteria: 'Basic arithmetic.', hint: 'Count on your fingers.', reasoning: 'Two plus two equals four.',
  },
  {
    id: 'q2', type: 'multiple_choice',
    questionText: 'What is the capital of France?',
    options: ['London', 'Berlin', 'Paris', 'Madrid'], correctAnswer: 'Paris', correctOptionIndex: 2,
    rubricCriteria: 'European capitals knowledge.',
  },
  {
    id: 'q3', type: 'open_ended',
    questionText: 'Explain the greenhouse effect in your own words.',
    rubricCriteria: 'Mentions heat-trapping gases, global warming, and human impact.',
  },
  {
    id: 'q4', type: 'multiple_choice',
    questionText: 'Which planet is closest to the Sun?',
    options: ['Venus', 'Mercury', 'Earth', 'Mars'], correctAnswer: 'Mercury', correctOptionIndex: 1,
  },
  {
    id: 'q5', type: 'open_ended',
    questionText: 'Describe the water cycle.',
    rubricCriteria: 'Mentions evaporation, condensation, precipitation.',
  },
];

const mockAssignment = {
  id: 'assign-v23-test',
  title: 'Science & General Knowledge Quiz',
  description: 'A mixed quiz covering arithmetic, geography, and science.',
  subject: 'General Knowledge',
  level: 'Year 8',
  assignmentMode: 'hybrid',
  topic: 'Mixed Topics',
  learningObjectives: ['Apply arithmetic skills', 'Identify world capitals', 'Explain natural phenomena'],
  questions: mockQuestions as any,
  rewardXp: 250,
  rewardBadge: 'Knowledge Star',
};

// 1
console.log('  1. AssignmentCopilotContext type accepts V2.3 fields');
{
  const ctx: AssignmentCopilotContext = {
    assignmentId: 'test-1', questions: [],
    selectedQuestion: { id: 'q3', position: 3, text: 'Explain the greenhouse effect.' },
    recentCopilotContext: { lastUserMessage: 'Make Q3 harder', lastCopilotSummary: 'Made Q3 harder.' },
    assignmentProgress: { totalPoints: 100, answeredCount: 2 },
  };
  assert.ok(ctx.selectedQuestion, 'selectedQuestion should be present');
  assert.equal(ctx.selectedQuestion!.position, 3);
  assert.ok(ctx.recentCopilotContext, 'recentCopilotContext should be present');
  assert.ok(ctx.assignmentProgress, 'assignmentProgress should be present');
  assert.equal(ctx.assignmentProgress!.totalPoints, 100);
  console.log('    PASS');
}

// 2
console.log('  2. buildAssignmentCopilotContext - no options (backward compat)');
{
  const ctx = buildAssignmentCopilotContext(mockAssignment);
  assert.equal(ctx.assignmentId, 'assign-v23-test');
  assert.equal(ctx.title, 'Science & General Knowledge Quiz');
  assert.equal(ctx.questions.length, 5);
  assert.equal(ctx.selectedQuestion, undefined);
  assert.equal(ctx.recentCopilotContext, undefined);
  console.log('    PASS');
}

// 3
console.log('  3. selectedQuestion populated from selectedQuestionPosition');
{
  const ctx = buildAssignmentCopilotContext(mockAssignment, { selectedQuestionPosition: 3 });
  assert.ok(ctx.selectedQuestion, 'selectedQuestion should be populated');
  assert.equal(ctx.selectedQuestion!.id, 'q3');
  assert.equal(ctx.selectedQuestion!.position, 3);
  assert.ok(ctx.selectedQuestion!.text.includes('greenhouse'));
  console.log('    PASS');
}

// 4
console.log('  4. selectedQuestionPosition boundary checks');
{
  const ctx0 = buildAssignmentCopilotContext(mockAssignment, { selectedQuestionPosition: 0 });
  assert.equal(ctx0.selectedQuestion, undefined, 'position 0 -> no selection');

  const ctx6 = buildAssignmentCopilotContext(mockAssignment, { selectedQuestionPosition: 6 });
  assert.equal(ctx6.selectedQuestion, undefined, 'position 6 out-of-range -> no selection');

  const ctx5 = buildAssignmentCopilotContext(mockAssignment, { selectedQuestionPosition: 5 });
  assert.ok(ctx5.selectedQuestion);
  assert.equal(ctx5.selectedQuestion!.id, 'q5');

  const ctx1 = buildAssignmentCopilotContext(mockAssignment, { selectedQuestionPosition: 1 });
  assert.ok(ctx1.selectedQuestion);
  assert.equal(ctx1.selectedQuestion!.id, 'q1');
  console.log('    PASS');
}

// 5
console.log('  5. recentCopilotContext only populated when fields present');
{
  const ctxBoth = buildAssignmentCopilotContext(mockAssignment, {
    lastUserMessage: 'Make Q4 easier',
    lastCopilotSummary: 'Simplified Q4 wording.',
  });
  assert.ok(ctxBoth.recentCopilotContext);
  assert.equal(ctxBoth.recentCopilotContext!.lastUserMessage, 'Make Q4 easier');
  assert.equal(ctxBoth.recentCopilotContext!.lastCopilotSummary, 'Simplified Q4 wording.');

  const ctxOne = buildAssignmentCopilotContext(mockAssignment, { lastCopilotSummary: 'Added hint to Q2.' });
  assert.ok(ctxOne.recentCopilotContext);
  assert.equal(ctxOne.recentCopilotContext!.lastUserMessage, undefined);

  const ctxNone = buildAssignmentCopilotContext(mockAssignment, {});
  assert.equal(ctxNone.recentCopilotContext, undefined);
  console.log('    PASS');
}

// 6
console.log('  6. assignmentProgress derived from rewardXp');
{
  const ctx = buildAssignmentCopilotContext(mockAssignment);
  assert.ok(ctx.assignmentProgress);
  assert.equal(ctx.assignmentProgress!.totalPoints, 250);

  const ctxNoXp = buildAssignmentCopilotContext({ ...mockAssignment, rewardXp: undefined, reward_xp: undefined } as any);
  assert.equal(ctxNoXp.assignmentProgress, undefined);
  console.log('    PASS');
}

// 7
console.log('  7. selectedQuestion text truncated to 200 chars');
{
  const longText = 'A'.repeat(300);
  const longAssignment = { ...mockAssignment, questions: [{ id: 'qlong', type: 'multiple_choice', questionText: longText, options: ['A', 'B'] }] };
  const ctx = buildAssignmentCopilotContext(longAssignment as any, { selectedQuestionPosition: 1 });
  assert.ok(ctx.selectedQuestion);
  assert.ok(ctx.selectedQuestion!.text.length <= 200, `text length ${ctx.selectedQuestion!.text.length} should be <= 200`);
  console.log('    PASS');
}

// 8
console.log('  8. recentCopilotContext fields truncated to their limits');
{
  const ctx = buildAssignmentCopilotContext(mockAssignment, {
    lastUserMessage: 'B'.repeat(400),
    lastCopilotSummary: 'C'.repeat(300),
  });
  assert.ok(ctx.recentCopilotContext);
  assert.ok(ctx.recentCopilotContext!.lastUserMessage!.length <= 300);
  assert.ok(ctx.recentCopilotContext!.lastCopilotSummary!.length <= 200);
  console.log('    PASS');
}

// 9
console.log('  9. Serializer emits ACTIVE QUESTION section when selectedQuestion is set');
{
  const ctx = buildAssignmentCopilotContext(mockAssignment, { selectedQuestionPosition: 2 });
  const serialized = serializeAssignmentCopilotContext(ctx);
  assert.ok(serialized.includes('=== ACTIVE QUESTION'), 'missing ACTIVE QUESTION section');
  assert.ok(serialized.includes('Position: Question 2'));
  assert.ok(serialized.includes('ID: q2'));
  assert.ok(serialized.includes('capital of France'));
  assert.ok(serialized.includes('NOTE: When the teacher'));
  console.log('    PASS');
}

// 10
console.log('  10. Serializer does NOT emit ACTIVE QUESTION when selectedQuestion absent');
{
  const ctx = buildAssignmentCopilotContext(mockAssignment);
  const serialized = serializeAssignmentCopilotContext(ctx);
  assert.ok(!serialized.includes('=== ACTIVE QUESTION'), 'should not have ACTIVE QUESTION section');
  console.log('    PASS');
}

// 11
console.log('  11. Serializer emits RECENT CONTEXT section when recentCopilotContext set');
{
  const ctx = buildAssignmentCopilotContext(mockAssignment, {
    lastUserMessage: 'Make Q4 harder',
    lastCopilotSummary: 'Made Q4 harder by adding complex distractors.',
  });
  const serialized = serializeAssignmentCopilotContext(ctx);
  assert.ok(serialized.includes('=== RECENT CONTEXT ==='), 'missing RECENT CONTEXT section');
  assert.ok(serialized.includes('Make Q4 harder'));
  assert.ok(serialized.includes('Made Q4 harder by adding complex distractors'));
  console.log('    PASS');
}

// 12
console.log('  12. Serializer emits assignmentProgress fields');
{
  const ctx = buildAssignmentCopilotContext(mockAssignment);
  const serialized = serializeAssignmentCopilotContext(ctx);
  assert.ok(serialized.includes('Total XP / Points Available'));
  assert.ok(serialized.includes('250'));
  console.log('    PASS');
}

// 13
console.log('  13. V2.2 serializer fields still present (regression guard)');
{
  const ctx = buildAssignmentCopilotContext(mockAssignment);
  const serialized = serializeAssignmentCopilotContext(ctx);
  assert.ok(serialized.includes('=== CURRENT ASSIGNMENT CONTEXT ==='));
  assert.ok(serialized.includes('Science & General Knowledge Quiz'));
  assert.ok(serialized.includes('Year 8'));
  assert.ok(serialized.includes('=== QUESTIONS ==='));
  assert.ok(serialized.includes('[Question 1]'));
  assert.ok(serialized.includes('[Question 5]'));
  assert.ok(serialized.includes('ID: q1'));
  assert.ok(serialized.includes('ID: q5'));
  assert.ok(serialized.includes('Learning Objectives'));
  assert.ok(serialized.includes('Question Types:'));
  console.log('    PASS');
}

// 14
console.log('  14. System prompt contains INTERNAL PLANNING preamble');
{
  const sysPrompt = buildCopilotAssignmentSystemPrompt();
  assert.ok(sysPrompt.includes('INTERNAL PLANNING'));
  assert.ok(sysPrompt.includes('Step 1'));
  assert.ok(sysPrompt.includes('Step 2'));
  assert.ok(sysPrompt.includes('Step 3'));
  assert.ok(sysPrompt.includes('Step 4'));
  assert.ok(sysPrompt.includes('0.85'));
  assert.ok(sysPrompt.includes('0.60'));
  assert.ok(sysPrompt.includes('MINIMUM ACTIONS'));
  assert.ok(sysPrompt.includes('ACTIVE QUESTION'));
  console.log('    PASS');
}

// 15
console.log('  15. System prompt V2.2 content still present (regression guard)');
{
  const sysPrompt = buildCopilotAssignmentSystemPrompt();
  assert.ok(sysPrompt.includes('Elora Assignment Copilot'));
  assert.ok(sysPrompt.includes('ADD_QUESTION'));
  assert.ok(sysPrompt.includes('UPDATE_QUESTION'));
  assert.ok(sysPrompt.includes('DELETE_QUESTION'));
  assert.ok(sysPrompt.includes('REORDER_QUESTIONS'));
  assert.ok(sysPrompt.includes('UPDATE_ASSIGNMENT_METADATA'));
  assert.ok(sysPrompt.includes('RESPONSE SCHEMA'));
  assert.ok(sysPrompt.includes('ASSIGNMENT_EDIT'));
  assert.ok(sysPrompt.includes('requiresConfirmation'));
  assert.ok(sysPrompt.includes('COMPOUND REQUESTS'));
  console.log('    PASS');
}

// 16
console.log('  16. User prompt emits PINNED QUESTION when context.selectedQuestion set');
{
  const ctx = buildAssignmentCopilotContext(mockAssignment, { selectedQuestionPosition: 4 });
  const userPrompt = buildCopilotAssignmentUserPrompt({ teacherMessage: 'Make it easier', context: ctx });
  assert.ok(userPrompt.includes('PINNED QUESTION'));
  assert.ok(userPrompt.includes('Question 4'));
  assert.ok(userPrompt.includes('q4'));
  assert.ok(!userPrompt.includes('ACTIVE CONTEXT: The teacher is currently viewing'));
  console.log('    PASS');
}

// 17
console.log('  17. User prompt falls back to ACTIVE CONTEXT when only position set');
{
  const ctx = buildAssignmentCopilotContext(mockAssignment);
  const userPrompt = buildCopilotAssignmentUserPrompt({
    teacherMessage: 'Make it easier', context: ctx, activeQuestionPosition: 2,
  });
  assert.ok(!userPrompt.includes('PINNED QUESTION'));
  assert.ok(userPrompt.includes('ACTIVE CONTEXT'));
  assert.ok(userPrompt.includes('Question 2'));
  console.log('    PASS');
}

// 18
console.log('  18. User prompt emits no question hint when neither field set');
{
  const ctx = buildAssignmentCopilotContext(mockAssignment);
  const userPrompt = buildCopilotAssignmentUserPrompt({ teacherMessage: 'Review the assignment', context: ctx });
  assert.ok(!userPrompt.includes('PINNED QUESTION'));
  assert.ok(!userPrompt.includes('ACTIVE CONTEXT'));
  assert.ok(userPrompt.includes('TEACHER REQUEST'));
  console.log('    PASS');
}

// 19
console.log('  19. Goal section emitted alongside V2.3 fields');
{
  const ctx = buildAssignmentCopilotContext(mockAssignment, { selectedQuestionPosition: 3 });
  const resolvedGoal: CopilotGoal = {
    requestType: 'CHANGE', scope: 'QUESTION',
    targetQuestionIds: ['q3', 'q5'], referenceType: 'EXPLICIT',
  };
  const userPrompt = buildCopilotAssignmentUserPrompt({
    teacherMessage: 'Make these two questions harder', context: ctx, resolvedGoal,
  });
  assert.ok(userPrompt.includes('TARGETED QUESTIONS CONSTRAINT'));
  assert.ok(userPrompt.includes('q3'));
  assert.ok(userPrompt.includes('q5'));
  assert.ok(userPrompt.includes('PINNED QUESTION'));
  console.log('    PASS');
}

// 20
console.log('  20. buildCopilotAssignmentPrompt integration');
{
  const ctx = buildAssignmentCopilotContext(mockAssignment, {
    selectedQuestionPosition: 1,
    lastUserMessage: 'Make Q1 harder',
    lastCopilotSummary: 'Made Q1 harder.',
  });
  const payload = buildCopilotAssignmentPrompt({ teacherMessage: 'Now make it even harder', context: ctx });
  assert.ok(payload.systemPrompt.length > 0);
  assert.ok(payload.userPrompt.length > 0);
  assert.ok(payload.systemPrompt.includes('INTERNAL PLANNING'));
  assert.ok(payload.userPrompt.includes('PINNED QUESTION'));
  assert.ok(payload.userPrompt.includes('ACTIVE QUESTION'));
  assert.ok(payload.userPrompt.includes('RECENT CONTEXT'));
  assert.ok(payload.userPrompt.includes('even harder'));
  console.log('    PASS');
}

// 21
console.log('  21. Conversation memory regression - buildMemoryContextHint still works');
{
  const memory = createInitialConversationMemory();
  const updated = updateMemoryOnApply(memory, {
    id: 'hist-1', timestamp: Date.now(), summary: 'Simplified Q3 wording',
    actions: [{ type: 'UPDATE_QUESTION', questionId: 'q3', changes: { questionText: 'Simplified text' } } as any],
    beforeSnapshot: {} as any, afterSnapshot: {} as any,
  });
  const hint = buildMemoryContextHint(updated);
  assert.ok(hint, 'memory hint should be non-null');
  assert.ok(hint!.includes('Simplified Q3 wording'));
  assert.ok(hint!.includes('q3'));
  console.log('    PASS');
}

// 22
console.log('  22. Full prompt includes RECENT CONTEXT from serializer');
{
  const ctx = buildAssignmentCopilotContext(mockAssignment, {
    lastUserMessage: 'Add a hint to Q5',
    lastCopilotSummary: 'Added a hint: Think about the water cycle stages.',
  });
  const payload = buildCopilotAssignmentPrompt({ teacherMessage: 'Do the same to Q3', context: ctx });
  assert.ok(payload.userPrompt.includes('=== RECENT CONTEXT ==='));
  assert.ok(payload.userPrompt.includes('Add a hint to Q5'));
  assert.ok(payload.userPrompt.includes('Think about the water cycle'));
  console.log('    PASS');
}

console.log('\nAll 22 Copilot V2.3 tests passed.\n');

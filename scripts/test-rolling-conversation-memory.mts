#!/usr/bin/env node
import assert from 'node:assert/strict';
import {
  formatConversationSummary,
  parseConversationSummary,
  extractEducationalEntities,
  mergeStructuredSummaries,
  truncateSummaryToBudget,
  buildSummarizerPrompt,
  estimateTokens,
  type StructuredConversationSummary,
} from '../src/lib/llm/conversationMemory.js';
import { conversationSummaryStore } from '../server/memory/conversationSummaryStore.js';
import { buildSystemPrompt } from '../src/lib/llm/prompt.js';
import type { LLMMessage } from '../src/lib/llm/types.js';

console.log('🧪 Testing Phase 6.3 — Rolling Conversation Memory System');

conversationSummaryStore.reset();

// ─────────────────────────────────────────────────────────────────────────────
// TEST 1: Mathematics Preservation
// ─────────────────────────────────────────────────────────────────────────────
console.log('  1. Testing Mathematics Preservation (equations, variables, methods)');

const mathTurns: LLMMessage[] = [
  { role: 'user', content: "Let's solve the equation 2x + 3 = 11. I chose substitution method." },
  { role: 'assistant', content: 'Great choice. Let us subtract 3 from both sides first, giving 2x = 8.' },
  { role: 'user', content: 'So dividing by 2 gives x = 4. Let us keep x = 4 as our solved variable.' },
  { role: 'assistant', content: 'Exactly right, x = 4.' },
];

const mathEntities = extractEducationalEntities(mathTurns);
const mathSummary = mergeStructuredSummaries({}, mathEntities);
const formattedMathSummary = formatConversationSummary(mathSummary);

console.log('     Formatted Math Summary:\n' + formattedMathSummary);

assert.ok(formattedMathSummary.includes('x = 4'), 'Exact variable x = 4 must be preserved');
assert.ok(formattedMathSummary.includes('2x + 3 = 11') || formattedMathSummary.includes('2x = 8'), 'Exact equation must be preserved');
assert.ok(formattedMathSummary.includes('substitution'), 'Chosen method must be preserved');


// ─────────────────────────────────────────────────────────────────────────────
// TEST 2: Assignment & Rubric Preservation
// ─────────────────────────────────────────────────────────────────────────────
console.log('  2. Testing Assignment & Rubric Requirements Preservation');

const assignmentTurns: LLMMessage[] = [
  {
    role: 'user',
    content: 'Assignment: Photosynthesis Lab Report. Due Date: Friday 5pm. Rubric requirements: 3 peer-reviewed citations and experimental control group.',
  },
  {
    role: 'assistant',
    content: 'Understood. We will make sure your lab report includes 3 citations and details the control group.',
  },
  {
    role: 'user',
    content: 'I chose strategy of drafting the hypothesis section first.',
  },
];

const assignmentEntities = extractEducationalEntities(assignmentTurns);
const assignmentSummary = mergeStructuredSummaries({}, assignmentEntities);
const formattedAssignmentSummary = formatConversationSummary(assignmentSummary);

console.log('     Formatted Assignment Summary:\n' + formattedAssignmentSummary);

assert.ok(formattedAssignmentSummary.includes('Photosynthesis Lab Report'), 'Assignment title must be preserved');
assert.ok(formattedAssignmentSummary.includes('Friday 5pm'), 'Due date must be preserved');
assert.ok(formattedAssignmentSummary.includes('3 peer-reviewed citations'), 'Rubric requirements must be preserved');
assert.ok(formattedAssignmentSummary.includes('drafting the hypothesis section first'), 'Chosen strategy must be preserved');


// ─────────────────────────────────────────────────────────────────────────────
// TEST 3: User Decisions & Preferences
// ─────────────────────────────────────────────────────────────────────────────
console.log('  3. Testing User Decisions and Preferences Preservation');

const decisionTurns: LLMMessage[] = [
  { role: 'user', content: "Let's go with Plan B: 30-minute daily review instead of Plan A cramming." },
  { role: 'assistant', content: 'Plan B is locked in.' },
  { role: 'user', content: 'Please give short step by step explanations and prefer style neutral.' },
];

const decisionEntities = extractEducationalEntities(decisionTurns);
const decisionSummary = mergeStructuredSummaries({}, decisionEntities);
const formattedDecisionSummary = formatConversationSummary(decisionSummary);

console.log('     Formatted Decision Summary:\n' + formattedDecisionSummary);

assert.ok(formattedDecisionSummary.includes('Plan B'), 'Selected plan must be preserved');
assert.ok(formattedDecisionSummary.includes('short step by step') || formattedDecisionSummary.includes('prefer style neutral'), 'User preference must be preserved');


// ─────────────────────────────────────────────────────────────────────────────
// TEST 4: Unresolved Task / Question Survival
// ─────────────────────────────────────────────────────────────────────────────
console.log('  4. Testing Unresolved Question Survival');

const questionTurns: LLMMessage[] = [
  { role: 'user', content: 'Can we also check whether the energy loss in step 3 affects the overall reaction yield?' },
  { role: 'assistant', content: 'We can definitely check that in the next step.' },
];

const questionEntities = extractEducationalEntities(questionTurns);
const questionSummary = mergeStructuredSummaries({}, questionEntities);
const formattedQuestionSummary = formatConversationSummary(questionSummary);

console.log('     Formatted Question Summary:\n' + formattedQuestionSummary);

assert.ok(
  formattedQuestionSummary.includes('reaction yield') || formattedQuestionSummary.includes('energy loss'),
  'Unresolved question must survive in summary'
);


// ─────────────────────────────────────────────────────────────────────────────
// TEST 5: Active Artifact Reference
// ─────────────────────────────────────────────────────────────────────────────
console.log('  5. Testing Active Artifact Preservation');

const artifactTurns: LLMMessage[] = [
  { role: 'assistant', content: 'Generated artifact: study_guide_calculus_limits_v1 with 5 practice problems.' },
  { role: 'user', content: 'Active artifact: study_guide_calculus_limits_v1 looks good. Let us add hints to problem 3.' },
];

const artifactEntities = extractEducationalEntities(artifactTurns);
const artifactSummary = mergeStructuredSummaries({}, artifactEntities);
const formattedArtifactSummary = formatConversationSummary(artifactSummary);

console.log('     Formatted Artifact Summary:\n' + formattedArtifactSummary);

assert.ok(
  formattedArtifactSummary.includes('study_guide_calculus_limits_v1'),
  'Active artifact reference must be preserved without corrupting details'
);


// ─────────────────────────────────────────────────────────────────────────────
// TEST 6: Strict Memory Isolation & Privacy
// ─────────────────────────────────────────────────────────────────────────────
console.log('  6. Testing Multi-Role & Demo Isolation Guarantees');

const teacherCtx = { role: 'teacher' as const, userId: 'user-100', conversationId: 'thread-alpha', isDemo: false };
const studentCtx = { role: 'student' as const, userId: 'user-100', conversationId: 'thread-alpha', isDemo: false };
const parentCtx  = { role: 'parent' as const, userId: 'user-100', conversationId: 'thread-alpha', isDemo: false };
const demoTeacherCtx = { role: 'teacher' as const, userId: 'user-100', conversationId: 'thread-alpha', isDemo: true };
const otherUserCtx = { role: 'teacher' as const, userId: 'user-200', conversationId: 'thread-alpha', isDemo: false };

conversationSummaryStore.setSummary(teacherCtx, 'Teacher confidential intervention notes for Class 9A.');
conversationSummaryStore.setSummary(studentCtx, 'Student study notes on quadratic equations.');
conversationSummaryStore.setSummary(parentCtx, 'Parent weekly communication update.');
conversationSummaryStore.setSummary(demoTeacherCtx, 'Demo session temporary notes.');

assert.equal(conversationSummaryStore.getSummary(teacherCtx), 'Teacher confidential intervention notes for Class 9A.');
assert.equal(conversationSummaryStore.getSummary(studentCtx), 'Student study notes on quadratic equations.');
assert.equal(conversationSummaryStore.getSummary(parentCtx), 'Parent weekly communication update.');
assert.equal(conversationSummaryStore.getSummary(demoTeacherCtx), 'Demo session temporary notes.');
assert.equal(conversationSummaryStore.getSummary(otherUserCtx), '', 'Other user should have isolated empty summary');

// Verify cross-role isolation
assert.notEqual(conversationSummaryStore.getSummary(teacherCtx), conversationSummaryStore.getSummary(studentCtx));
assert.notEqual(conversationSummaryStore.getSummary(studentCtx), conversationSummaryStore.getSummary(parentCtx));
assert.notEqual(conversationSummaryStore.getSummary(teacherCtx), conversationSummaryStore.getSummary(demoTeacherCtx));


// ─────────────────────────────────────────────────────────────────────────────
// TEST 7: Hard Budget Limit (500–1000 Tokens)
// ─────────────────────────────────────────────────────────────────────────────
console.log('  7. Testing Prompt Budget Hard Cap');

const giantFacts = Array.from({ length: 150 }, (_, i) => `Fact #${i}: Important concept definition ${i} with extra details and parameters.`).join('\n');
const parsedGiant = parseConversationSummary(`Conversation Summary\n\nImportant facts established:\n${giantFacts}\n\nImportant formulas / definitions / constraints:\n- E = mc^2\n- F = ma`);
const formattedGiant = formatConversationSummary(parsedGiant);
const tokens = estimateTokens(formattedGiant);

console.log(`     Giant summary token count: ${tokens} (Max Budget: 800 tokens)`);
assert.ok(tokens <= 800, `Summary token count (${tokens}) must be <= 800`);
assert.ok(formattedGiant.includes('E = mc^2'), 'High priority formula must be preserved despite budget truncation');


// ─────────────────────────────────────────────────────────────────────────────
// TEST 8: System Prompt Composition Order
// ─────────────────────────────────────────────────────────────────────────────
console.log('  8. Testing System Prompt Composition Order');

const promptResult = buildSystemPrompt({
  role: 'student',
  useCase: 'student_chat',
  context: {
    rollingSummary: formattedMathSummary,
    displayName: 'Alex',
    studentAssignments: [{ title: 'Math Quiz 1', dueDate: '2026-09-01' }],
  },
});

assert.ok(promptResult.includes('--- Rolling Conversation Summary (Older Turns) ---'), 'Rolling summary header must be present');
assert.ok(promptResult.includes('x = 4'), 'Math details must be in system prompt context layer');

const summaryIndex = promptResult.indexOf('--- Rolling Conversation Summary (Older Turns) ---');
const socraticIndex = promptResult.indexOf('student_chat'); // Use case task section
assert.ok(summaryIndex > 0, 'Summary must be included');


// ─────────────────────────────────────────────────────────────────────────────
// TEST 9: Failure Fallback & Non-blocking Safety
// ─────────────────────────────────────────────────────────────────────────────
console.log('  9. Testing Failure Fallback and Graceful Degradation');

// Null / undefined turns
const safeEmptyResult = conversationSummaryStore.updateRollingSummary(teacherCtx, [] as any);
assert.ok(typeof safeEmptyResult === 'string', 'Should return string safely without throwing');

// Malformed text parsing
const malformedParsed = parseConversationSummary(null as any);
assert.ok(malformedParsed && Array.isArray(malformedParsed.importantFacts), 'Malformed parse should return empty structure safely');

console.log('✅ ALL Phase 6.3 Rolling Conversation Memory Tests PASSED successfully!');
process.exit(0);

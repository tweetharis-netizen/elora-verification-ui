/**
 * scripts/test-copilot-normal-teaching-assistant.mts
 *
 * Comprehensive Regression Suite for:
 * Elora Normal AI Teaching Assistant & Assignment Memory Isolation
 *
 * Covers all 9 required product regression scenarios:
 * 1. Active assignment → "What would you suggest for my class?" → CLASS_CONTEXT / unchanged reqs
 * 2. Active assignment → side question → "Continue the assignment" → resumes assignment
 * 3. Active assignment → "What question type would you recommend?" → assignment-context recommendation
 * 4. Active assignment → "What are some good ways to teach fractions?" → normal pedagogical response / no mutation
 * 5. Active assignment → "Make it 15 questions" → assignment state changes
 * 6. Active assignment → "Create a lesson plan about decimals" → new task, not silent modification
 * 7. Active assignment → side question → resume → exact memory preservation across multi-turn
 * 8. Normal chat → assignment request → generation capability activates naturally
 * 9. Assignment request → normal chat → generation does not hijack subsequent messages
 */

import assert from 'node:assert/strict';
import { routeCapability } from '../src/services/copilotCapabilityRouter.js';
import { createInitialConversationMemory } from '../src/services/copilotConversationMemory.js';

let passed = 0;
let failed = 0;
const failures: string[] = [];

async function runTest(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`  ✅ PASS: ${name}`);
  } catch (e: any) {
    failed++;
    failures.push(`${name}: ${e?.message || e}`);
    console.error(`  ❌ FAIL: ${name}: ${e?.message || e}`);
  }
}

const AUTHORIZED_CLASSES = [
  { id: 'class_sec1_eng', name: 'Sec 1 English', subject: 'English', grade: 'Sec 1' },
  { id: 'class_sec2_math', name: 'Sec 2 Math', subject: 'Mathematics', grade: 'Sec 2' },
];

console.log('\n===============================================================');
console.log('Elora Normal AI Teaching Assistant Regression Suite (9 Scenarios)');
console.log('===============================================================\n');

// ── Scenario 1: Active assignment → Class suggestion ──────────────────────────
await runTest('Scenario 1: Active assignment + "What would you suggest for my class?" => CLASS_CONTEXT, requirements unchanged', async () => {
  const memory = createInitialConversationMemory();

  // Turn 1: Start assignment
  const t1 = await routeCapability({
    message: 'Create a fractions assignment.',
    role: 'teacher',
    authorizedClasses: AUTHORIZED_CLASSES,
    conversationMemory: memory,
  });

  assert.equal(t1.capability, 'ASSIGNMENT_GENERATION');
  assert.equal(memory.assignmentRequirements?.topic, 'Fractions');
  const savedReqs = JSON.parse(JSON.stringify(memory.assignmentRequirements));

  // Turn 2: General class suggestion
  const t2 = await routeCapability({
    message: 'What would you suggest for my class?',
    role: 'teacher',
    authorizedClasses: AUTHORIZED_CLASSES,
    conversationMemory: memory,
  });

  assert.equal(t2.capability, 'CLASS_CONTEXT', 'Must route to CLASS_CONTEXT, not ASSIGNMENT_GENERATION');
  assert.equal(t2.requiresLlm, true, 'Must require LLM for natural pedagogical class recommendation');
  assert.deepEqual(t2.minContextRequirements, ['class_list'], 'Must provide class_list context to normal assistant');

  // Verify memory preserved and task paused
  assert.equal(memory.taskState, 'PAUSED_ASSIGNMENT_TASK', 'Task state must be PAUSED_ASSIGNMENT_TASK');
  assert.equal(memory.pausedAssignmentRequirements?.topic, savedReqs.topic, 'Paused requirements preserved');
});

// ── Scenario 2: Active assignment → Suggestion → Resume ────────────────────────
await runTest('Scenario 2: Active assignment → side question → "Continue the assignment." => resumes assignment', async () => {
  const memory = createInitialConversationMemory();

  await routeCapability({
    message: 'Create a fractions assignment.',
    role: 'teacher',
    authorizedClasses: AUTHORIZED_CLASSES,
    conversationMemory: memory,
  });

  await routeCapability({
    message: 'What would you suggest for my class?',
    role: 'teacher',
    authorizedClasses: AUTHORIZED_CLASSES,
    conversationMemory: memory,
  });

  assert.equal(memory.taskState, 'PAUSED_ASSIGNMENT_TASK');

  // Turn 3: Resume
  const t3 = await routeCapability({
    message: 'Continue the assignment.',
    role: 'teacher',
    authorizedClasses: AUTHORIZED_CLASSES,
    conversationMemory: memory,
  });

  assert.equal(t3.capability, 'ASSIGNMENT_GENERATION', 'Must resume ASSIGNMENT_GENERATION');
  assert.equal(memory.taskState, 'ACTIVE_ASSIGNMENT_TASK', 'Task state must be ACTIVE_ASSIGNMENT_TASK');
  assert.equal(memory.assignmentRequirements?.topic, 'Fractions', 'Topic Fractions must be restored');
  assert.ok(t3.deterministicResponse?.includes('Fractions'), 'Prompt mentions returning to Fractions assignment');
});

// ── Scenario 3: Recommendation within assignment task ─────────────────────────
await runTest('Scenario 3: Active assignment → "What question type would you recommend?" => recommendation within task', async () => {
  const memory = createInitialConversationMemory();
  memory.assignmentRequirements = {
    topic: 'Fractions',
    questionCount: 10,
    classId: 'class_sec2_math',
    className: 'Sec 2 Math',
    pendingField: 'type',
    isReady: false,
  };
  memory.taskState = 'ACTIVE_ASSIGNMENT_TASK';

  const res = await routeCapability({
    message: 'What question type would you recommend?',
    role: 'teacher',
    authorizedClasses: AUTHORIZED_CLASSES,
    conversationMemory: memory,
  });

  assert.equal(res.capability, 'ASSIGNMENT_GENERATION');
  assert.ok(res.deterministicResponse?.toLowerCase().includes('hybrid') ||
            res.deterministicResponse?.toLowerCase().includes('multiple choice'),
    'Gives contextual type advice');
  // Does not mutate until chosen
  assert.equal(memory.assignmentRequirements.assignmentType, undefined, 'Type not prematurely committed');
  assert.equal(memory.assignmentRequirements.pendingField, 'type', 'Still pending type');
});

// ── Scenario 4: Pedagogical advice does not mutate assignment ─────────────────
await runTest('Scenario 4: Active assignment → "What are some good ways to teach fractions?" => pedagogical advice, no mutation', async () => {
  const memory = createInitialConversationMemory();
  memory.assignmentRequirements = {
    topic: 'Fractions',
    questionCount: 10,
    classId: 'class_sec2_math',
    className: 'Sec 2 Math',
    pendingField: 'type',
    isReady: false,
  };
  memory.taskState = 'ACTIVE_ASSIGNMENT_TASK';

  const res = await routeCapability({
    message: 'What are some good ways to teach fractions?',
    role: 'teacher',
    authorizedClasses: AUTHORIZED_CLASSES,
    conversationMemory: memory,
  });

  assert.equal(res.capability, 'QUESTION', 'Routes to pedagogical QUESTION capability');
  assert.equal(res.requiresLlm, true, 'Requires LLM to provide natural pedagogical guidance');
  assert.equal(memory.taskState, 'PAUSED_ASSIGNMENT_TASK', 'Assignment task paused');
  assert.equal(memory.pausedAssignmentRequirements?.topic, 'Fractions', 'Topic Fractions preserved in paused requirements');
  assert.equal(memory.pausedAssignmentRequirements?.questionCount, 10, 'Count 10 preserved in paused requirements');
});

// ── Scenario 5: Explicit assignment update modifies state ─────────────────────
await runTest('Scenario 5: Active assignment → "Make it 15 questions." => assignment state changes', async () => {
  const memory = createInitialConversationMemory();
  memory.assignmentRequirements = {
    topic: 'Fractions',
    questionCount: 10,
    classId: 'class_sec2_math',
    className: 'Sec 2 Math',
    pendingField: 'type',
    isReady: false,
  };
  memory.taskState = 'ACTIVE_ASSIGNMENT_TASK';

  await routeCapability({
    message: 'Make it 15 questions.',
    role: 'teacher',
    authorizedClasses: AUTHORIZED_CLASSES,
    conversationMemory: memory,
  });

  assert.equal(memory.assignmentRequirements?.questionCount, 15, 'Question count updated to 15');
  assert.equal(memory.assignmentRequirements?.topic, 'Fractions', 'Topic preserved');
  assert.equal(memory.taskState, 'ACTIVE_ASSIGNMENT_TASK', 'Task state active');
});

// ── Scenario 6: New distinct task does not overwrite current assignment ───────
await runTest('Scenario 6: Active assignment → "Create a lesson plan about decimals." => new task, no silent modification', async () => {
  const memory = createInitialConversationMemory();
  memory.assignmentRequirements = {
    topic: 'Fractions',
    questionCount: 15,
    classId: 'class_sec2_math',
    className: 'Sec 2 Math',
    pendingField: 'type',
    isReady: false,
  };
  memory.taskState = 'ACTIVE_ASSIGNMENT_TASK';

  const res = await routeCapability({
    message: 'Create a lesson plan about decimals.',
    role: 'teacher',
    authorizedClasses: AUTHORIZED_CLASSES,
    conversationMemory: memory,
  });

  assert.equal(res.capability, 'CHAT', 'Lesson planning routes to natural CHAT assistant');
  assert.equal(res.requiresLlm, true, 'Lesson planning requires LLM');
  assert.equal(memory.taskState, 'OTHER_TASK', 'Task transitions to OTHER_TASK');
  assert.equal(memory.activeTaskType, 'LESSON_PLAN', 'Task type set to LESSON_PLAN');
  // Assignment was NOT overwritten into decimals
  assert.equal(memory.pausedAssignmentRequirements?.topic, 'Fractions', 'Fractions assignment preserved in paused requirements');
  assert.equal(memory.pausedAssignmentRequirements?.questionCount, 15, '15 questions preserved');
});

// ── Scenario 7: Multi-turn exact memory preservation (Section 7 Spec) ─────────
await runTest('Scenario 7: Full multi-turn test: fractions → 15 questions → class suggestion → weak students → resume', async () => {
  const memory = createInitialConversationMemory();

  // Turn 1: "I want to create a fractions assignment."
  await routeCapability({
    message: 'I want to create a fractions assignment.',
    role: 'teacher',
    authorizedClasses: AUTHORIZED_CLASSES,
    conversationMemory: memory,
  });
  assert.equal(memory.assignmentRequirements?.topic, 'Fractions');

  // Turn 2: "Make it 15 questions."
  await routeCapability({
    message: 'Make it 15 questions.',
    role: 'teacher',
    authorizedClasses: AUTHORIZED_CLASSES,
    conversationMemory: memory,
  });
  assert.equal(memory.assignmentRequirements?.questionCount, 15);
  assert.equal(memory.assignmentRequirements?.topic, 'Fractions');

  // Turn 3: "What would you suggest for my class?"
  const t3 = await routeCapability({
    message: 'What would you suggest for my class?',
    role: 'teacher',
    authorizedClasses: AUTHORIZED_CLASSES,
    conversationMemory: memory,
  });
  assert.equal(t3.capability, 'CLASS_CONTEXT');
  assert.equal(memory.taskState, 'PAUSED_ASSIGNMENT_TASK');
  assert.equal(memory.pausedAssignmentRequirements?.topic, 'Fractions');
  assert.equal(memory.pausedAssignmentRequirements?.questionCount, 15);

  // Turn 4: "What about supporting weaker students?"
  const t4 = await routeCapability({
    message: 'What about supporting weaker students?',
    role: 'teacher',
    authorizedClasses: AUTHORIZED_CLASSES,
    conversationMemory: memory,
  });
  assert.equal(t4.capability, 'QUESTION');
  assert.equal(memory.taskState, 'PAUSED_ASSIGNMENT_TASK');
  assert.equal(memory.pausedAssignmentRequirements?.topic, 'Fractions');
  assert.equal(memory.pausedAssignmentRequirements?.questionCount, 15);

  // Turn 5: "Continue the assignment."
  const t5 = await routeCapability({
    message: 'Continue the assignment.',
    role: 'teacher',
    authorizedClasses: AUTHORIZED_CLASSES,
    conversationMemory: memory,
  });
  assert.equal(t5.capability, 'ASSIGNMENT_GENERATION');
  assert.equal(memory.taskState, 'ACTIVE_ASSIGNMENT_TASK');
  assert.equal(memory.assignmentRequirements?.topic, 'Fractions', 'Topic must be Fractions after Turn 5');
  assert.equal(memory.assignmentRequirements?.questionCount, 15, 'Question count must be 15 after Turn 5');
});

// ── Scenario 8: Normal chat → Assignment request ──────────────────────────────
await runTest('Scenario 8: Normal chat → Assignment request => activates generation capability naturally', async () => {
  const memory = createInitialConversationMemory();

  // Turn 1: Normal chat
  const t1 = await routeCapability({
    message: 'Good morning Elora! How are you today?',
    role: 'teacher',
    authorizedClasses: AUTHORIZED_CLASSES,
    conversationMemory: memory,
  });
  assert.equal(t1.capability, 'CHAT');
  assert.equal(memory.taskState, 'NO_ACTIVE_TASK');
  assert.equal(memory.assignmentRequirements, null);

  // Turn 2: Assignment creation request
  const t2 = await routeCapability({
    message: 'Create me a fractions assignment for Sec 2 Math.',
    role: 'teacher',
    authorizedClasses: AUTHORIZED_CLASSES,
    conversationMemory: memory,
  });
  assert.equal(t2.capability, 'ASSIGNMENT_GENERATION');
  assert.equal(memory.taskState, 'ACTIVE_ASSIGNMENT_TASK');
  assert.equal(memory.assignmentRequirements?.topic, 'Fractions');
  assert.equal(memory.assignmentRequirements?.classId, 'class_sec2_math');
});

// ── Scenario 9: Assignment request → Normal chat does not hijack ───────────────
await runTest('Scenario 9: Assignment request → normal chat => generation does NOT hijack subsequent messages', async () => {
  const memory = createInitialConversationMemory();

  // Turn 1: Assignment creation request
  await routeCapability({
    message: 'I want to create a fractions assignment.',
    role: 'teacher',
    authorizedClasses: AUTHORIZED_CLASSES,
    conversationMemory: memory,
  });
  assert.equal(memory.assignmentRequirements?.topic, 'Fractions');

  // Turn 2: General chat / pedagogical inquiry
  const t2 = await routeCapability({
    message: 'How can I help weak readers?',
    role: 'teacher',
    authorizedClasses: AUTHORIZED_CLASSES,
    conversationMemory: memory,
  });
  assert.equal(t2.capability, 'QUESTION', 'Must not hijack pedagogical advice into assignment requirement');
  assert.equal(t2.requiresLlm, true, 'Must answer pedagogical advice with LLM');
  assert.notEqual(t2.capability, 'ASSIGNMENT_GENERATION', 'Must not be assignment generation');

  // Turn 3: Another normal chat question
  const t3 = await routeCapability({
    message: 'What assessment strategies work well here?',
    role: 'teacher',
    authorizedClasses: AUTHORIZED_CLASSES,
    conversationMemory: memory,
  });
  assert.equal(t3.capability, 'QUESTION', 'Must remain in normal pedagogical advice mode');
  assert.notEqual(t3.capability, 'ASSIGNMENT_GENERATION');

  // Assignment memory remains intact in paused state
  assert.equal(memory.pausedAssignmentRequirements?.topic, 'Fractions');
});

console.log('\n===============================================================');
console.log(`RESULTS: ${passed} passed, ${failed} failed`);
if (failures.length > 0) {
  console.error('\nFailed tests:');
  failures.forEach(f => console.error(`  - ${f}`));
  process.exit(1);
} else {
  console.log('All 9 product scenarios passed cleanly with zero regressions!');
}

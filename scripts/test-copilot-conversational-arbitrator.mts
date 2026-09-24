/**
 * scripts/test-copilot-conversational-arbitrator.mts
 *
 * Tests for the Conversational Arbitration Layer (Section 36 of spec).
 * Covers: RECOMMENDATION, EXPLANATION, CORRECTION, CANCEL, RESUME,
 *         QUESTION, SMALL_TALK, MULTI_REQUIREMENT_UPDATE, NEW_TASK,
 *         REQUIREMENT_VALUE, and routing behavior during generation flows.
 */

import assert from 'node:assert/strict';
import {
  arbitrateGenerationFlowMessage,
  buildContextualRecommendation,
  buildFormatExplanation,
  type GenerationFlowIntent,
} from '../src/services/copilotConversationArbitrator.js';
import { routeCapability } from '../src/services/copilotCapabilityRouter.js';
import { createInitialConversationMemory } from '../src/services/copilotConversationMemory.js';
import type { AssignmentRequirementsState } from '../src/services/copilotAssignmentRequirements.js';

let passed = 0;
let failed = 0;
const failures: string[] = [];

function test(name: string, fn: () => void | Promise<void>) {
  try {
    const result = fn();
    if (result && typeof (result as any).then === 'function') {
      return (result as Promise<void>)
        .then(() => { passed++; console.log('  PASS: ' + name); })
        .catch((e: any) => { failed++; failures.push(name + ': ' + (e?.message || e)); console.error('  FAIL: ' + name + ': ' + (e?.message || e)); });
    }
    passed++;
    console.log('  PASS: ' + name);
  } catch (e: any) {
    failed++;
    failures.push(name + ': ' + (e?.message || e));
    console.error('  FAIL: ' + name + ': ' + (e?.message || e));
  }
}

// ── Shared test fixtures ───────────────────────────────────────────────────────

const ACTIVE_REQUIREMENTS: AssignmentRequirementsState = {
  topic: 'Fractions',
  questionCount: 10,
  classId: 'class_a_eng',
  className: 'Sec 1 English',
  level: 'Sec 1',
  subject: 'Mathematics',
  pendingField: 'type',
};

const REQUIREMENTS_AWAITING_DIFFICULTY: AssignmentRequirementsState = {
  ...ACTIVE_REQUIREMENTS,
  assignmentType: 'hybrid',
  pendingField: 'difficulty',
};

const TEACHER_CLASSES = [
  { id: 'class_a_eng', name: 'Sec 1 English', subject: 'English', grade: 'Sec 1' },
  { id: 'class_a_math', name: 'Sec 2 Math', subject: 'Math', grade: 'Sec 2' },
];

// ── 1. RECOMMENDATION DETECTION ──────────────────────────────────────────────

console.log('\n-- 1. Recommendation detection');

test('"ooo what would you recommend?" => RECOMMENDATION', () => {
  const r = arbitrateGenerationFlowMessage('ooo what would you recommend?', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'RECOMMENDATION');
});

test('"what do you recommend?" => RECOMMENDATION', () => {
  const r = arbitrateGenerationFlowMessage('what do you recommend?', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'RECOMMENDATION');
});

test('"what would you recommend?" => RECOMMENDATION', () => {
  const r = arbitrateGenerationFlowMessage('what would you recommend?', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'RECOMMENDATION');
});

test('"which would you use?" => RECOMMENDATION', () => {
  const r = arbitrateGenerationFlowMessage('which would you use?', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'RECOMMENDATION');
});

test('"what would you choose?" => RECOMMENDATION', () => {
  const r = arbitrateGenerationFlowMessage('what would you choose?', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'RECOMMENDATION');
});

test('"which one makes more sense?" => RECOMMENDATION', () => {
  const r = arbitrateGenerationFlowMessage('which one makes more sense?', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'RECOMMENDATION');
});

test('"what do you think?" => RECOMMENDATION', () => {
  const r = arbitrateGenerationFlowMessage('what do you think?', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'RECOMMENDATION');
});

test('"help me decide" => RECOMMENDATION', () => {
  const r = arbitrateGenerationFlowMessage('help me decide', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'RECOMMENDATION');
});

test('"you choose" => RECOMMENDATION', () => {
  const r = arbitrateGenerationFlowMessage('you choose', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'RECOMMENDATION');
});

test('"surprise me" => RECOMMENDATION', () => {
  const r = arbitrateGenerationFlowMessage('surprise me', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'RECOMMENDATION');
});

test('"pick for me" => RECOMMENDATION', () => {
  const r = arbitrateGenerationFlowMessage('pick for me', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'RECOMMENDATION');
});

test('"what is better for this?" => RECOMMENDATION', () => {
  const r = arbitrateGenerationFlowMessage('what is better for this?', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'RECOMMENDATION');
});

test('"what fits best?" => RECOMMENDATION', () => {
  const r = arbitrateGenerationFlowMessage('what fits best?', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'RECOMMENDATION');
});

test('"I\'d rather you decide" => RECOMMENDATION', () => {
  const r = arbitrateGenerationFlowMessage("I'd rather you decide", ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'RECOMMENDATION');
});

test('"you decide" => RECOMMENDATION', () => {
  const r = arbitrateGenerationFlowMessage('you decide', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'RECOMMENDATION');
});

// ── 2. EXPLANATION DETECTION ──────────────────────────────────────────────────

console.log('\n-- 2. Explanation detection');

test('"What\'s hybrid?" => EXPLANATION', () => {
  const r = arbitrateGenerationFlowMessage("What's hybrid?", ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'EXPLANATION');
});

test('"What is hybrid?" => EXPLANATION', () => {
  const r = arbitrateGenerationFlowMessage('What is hybrid?', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'EXPLANATION');
});

test('"What\'s the difference between hybrid and multiple choice?" => EXPLANATION', () => {
  const r = arbitrateGenerationFlowMessage("What's the difference between hybrid and multiple choice?", ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'EXPLANATION');
});

test('"Explain open-ended" => EXPLANATION', () => {
  const r = arbitrateGenerationFlowMessage('Explain open-ended', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'EXPLANATION');
});

test('"What is multiple choice?" => EXPLANATION', () => {
  const r = arbitrateGenerationFlowMessage('What is multiple choice?', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'EXPLANATION');
});

test('"How does interactive work?" => EXPLANATION', () => {
  const r = arbitrateGenerationFlowMessage('How does interactive work?', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'EXPLANATION');
});

// ── 3. CANCEL DETECTION ───────────────────────────────────────────────────────

console.log('\n-- 3. Cancel detection');

test('"never mind" => CANCEL', () => {
  const r = arbitrateGenerationFlowMessage('never mind', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'CANCEL');
  assert.equal(r.shouldResetRequirements, true);
});

test('"nevermind" => CANCEL', () => {
  const r = arbitrateGenerationFlowMessage('nevermind', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'CANCEL');
});

test('"forget it" => CANCEL', () => {
  const r = arbitrateGenerationFlowMessage('forget it', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'CANCEL');
});

test('"cancel" => CANCEL', () => {
  const r = arbitrateGenerationFlowMessage('cancel', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'CANCEL');
});

test('"stop" => CANCEL', () => {
  const r = arbitrateGenerationFlowMessage('stop', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'CANCEL');
});

test('"not anymore" => CANCEL', () => {
  const r = arbitrateGenerationFlowMessage('not anymore', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'CANCEL');
});

// ── 4. RESUME DETECTION ───────────────────────────────────────────────────────

console.log('\n-- 4. Resume detection');

test('"continue" => RESUME', () => {
  const r = arbitrateGenerationFlowMessage('continue', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'RESUME');
});

test('"let\'s continue" => RESUME', () => {
  const r = arbitrateGenerationFlowMessage("let's continue", ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'RESUME');
});

test('"carry on" => RESUME', () => {
  const r = arbitrateGenerationFlowMessage('carry on', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'RESUME');
});

test('"go back to the quiz" => RESUME', () => {
  const r = arbitrateGenerationFlowMessage('go back to the quiz', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'RESUME');
});

test('"where were we?" => RESUME', () => {
  const r = arbitrateGenerationFlowMessage('where were we?', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'RESUME');
});

// ── 5. SMALL TALK ─────────────────────────────────────────────────────────────

console.log('\n-- 5. Small talk detection');

test('"ok" => SMALL_TALK', () => {
  const r = arbitrateGenerationFlowMessage('ok', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'SMALL_TALK');
});

test('"thanks" => SMALL_TALK', () => {
  const r = arbitrateGenerationFlowMessage('thanks', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'SMALL_TALK');
});

test('"cool" => SMALL_TALK', () => {
  const r = arbitrateGenerationFlowMessage('cool', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'SMALL_TALK');
});

test('"sounds good" => SMALL_TALK', () => {
  const r = arbitrateGenerationFlowMessage('sounds good', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'SMALL_TALK');
});

// ── 6. MULTI-REQUIREMENT UPDATE ───────────────────────────────────────────────

console.log('\n-- 6. Multi-requirement update detection');

test('"Hybrid, medium." => MULTI_REQUIREMENT_UPDATE', () => {
  const r = arbitrateGenerationFlowMessage('Hybrid, medium.', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'MULTI_REQUIREMENT_UPDATE');
});

test('"Hybrid, medium, and make it 15 questions" => MULTI_REQUIREMENT_UPDATE', () => {
  const r = arbitrateGenerationFlowMessage('Hybrid, medium, and make it 15 questions', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'MULTI_REQUIREMENT_UPDATE');
});

// ── 7. CORRECTION ─────────────────────────────────────────────────────────────

console.log('\n-- 7. Correction detection');

test('"actually make it 15 questions" => CORRECTION', () => {
  const r = arbitrateGenerationFlowMessage('actually make it 15 questions', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'CORRECTION');
  assert.equal(r.correctedField, 'questionCount');
});

test('"Actually make it open-ended instead" => CORRECTION', () => {
  const r = arbitrateGenerationFlowMessage('Actually make it open-ended instead', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'CORRECTION');
  assert.equal(r.correctedField, 'assignmentType');
});

test('"Actually use my other class" => CORRECTION', () => {
  const r = arbitrateGenerationFlowMessage('Actually use my other class', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'CORRECTION');
  assert.equal(r.correctedField, 'class');
});

// ── 8. GENERAL KNOWLEDGE QUESTION (during flow) ───────────────────────────────

console.log('\n-- 8. General knowledge question during flow');

test('"What is photosynthesis?" => QUESTION', () => {
  const r = arbitrateGenerationFlowMessage('What is photosynthesis?', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'QUESTION');
});

// ── 9. REQUIREMENT VALUE (direct answers) ─────────────────────────────────────

console.log('\n-- 9. Requirement value passthrough');

test('"Multiple choice." => REQUIREMENT_VALUE or MULTI_REQUIREMENT_UPDATE', () => {
  const r = arbitrateGenerationFlowMessage('Multiple choice.', ACTIVE_REQUIREMENTS);
  assert.ok(r.intent === 'REQUIREMENT_VALUE' || r.intent === 'MULTI_REQUIREMENT_UPDATE',
    `Expected REQUIREMENT_VALUE or MULTI_REQUIREMENT_UPDATE, got: ${r.intent}`);
});

test('"Medium." => REQUIREMENT_VALUE', () => {
  const r = arbitrateGenerationFlowMessage('Medium.', REQUIREMENTS_AWAITING_DIFFICULTY);
  assert.ok(r.intent === 'REQUIREMENT_VALUE' || r.intent === 'MULTI_REQUIREMENT_UPDATE',
    `Expected REQUIREMENT_VALUE or MULTI_REQUIREMENT_UPDATE, got: ${r.intent}`);
});

test('"Sec 1 English." when waiting for class => REQUIREMENT_VALUE', () => {
  const awaitingClass: AssignmentRequirementsState = { topic: 'Fractions', questionCount: 10, pendingField: 'class' };
  const r = arbitrateGenerationFlowMessage('Sec 1 English.', awaitingClass);
  assert.ok(r.intent === 'REQUIREMENT_VALUE', `Expected REQUIREMENT_VALUE, got: ${r.intent}`);
});

// ── 10. RECOMMENDATION TEXT QUALITY ──────────────────────────────────────────

console.log('\n-- 10. Recommendation text quality');

test('Type recommendation includes relevant format names', () => {
  const { text, chips } = buildContextualRecommendation('type', ACTIVE_REQUIREMENTS);
  assert.ok(text.toLowerCase().includes('multiple choice') || text.toLowerCase().includes('hybrid'),
    'Recommendation mentions multiple choice or hybrid');
  assert.ok(chips.includes('Multiple choice'), 'Chips include Multiple choice');
  assert.ok(chips.includes('Hybrid'), 'Chips include Hybrid');
  assert.ok(chips.includes('Open-ended'), 'Chips include Open-ended');
});

test('Type recommendation references topic context', () => {
  const { text } = buildContextualRecommendation('type', ACTIVE_REQUIREMENTS);
  assert.ok(
    text.toLowerCase().includes('fractions') || text.toLowerCase().includes('10-question') || text.toLowerCase().includes('quiz'),
    'Recommendation is contextual to the assignment'
  );
});

test('Difficulty recommendation chips include all three levels', () => {
  const { text, chips } = buildContextualRecommendation('difficulty', REQUIREMENTS_AWAITING_DIFFICULTY);
  assert.ok(chips.includes('Easy'), 'Chips include Easy');
  assert.ok(chips.includes('Medium'), 'Chips include Medium');
  assert.ok(chips.includes('Challenging'), 'Chips include Challenging');
  assert.ok(text.toLowerCase().includes('medium'), 'Recommends medium as sensible default');
});

test('Recommendation is NOT just the same question repeated', () => {
  const r = arbitrateGenerationFlowMessage('what would you recommend?', ACTIVE_REQUIREMENTS);
  assert.equal(r.intent, 'RECOMMENDATION');
  assert.ok(!r.recommendationText?.match(/^what question style would you like/i),
    'Recommendation is not just the same question repeated back');
});

// ── 11. EXPLANATION TEXT QUALITY ─────────────────────────────────────────────

console.log('\n-- 11. Explanation text quality');

test('Hybrid explanation contains useful description', () => {
  const { text, followUpChips } = buildFormatExplanation('hybrid', ACTIVE_REQUIREMENTS);
  assert.ok(text.toLowerCase().includes('hybrid'), 'Explains hybrid');
  assert.ok(text.toLowerCase().includes('mix') || text.toLowerCase().includes('combin') || text.toLowerCase().includes('variety'),
    'Explains the mixed nature of hybrid');
  assert.ok(followUpChips.length > 0, 'Follow-up chips offered after explanation');
});

test('MCQ explanation contains useful description', () => {
  const { text } = buildFormatExplanation('multiple choice', ACTIVE_REQUIREMENTS);
  assert.ok(text.toLowerCase().includes('multiple choice') || text.toLowerCase().includes('options'),
    'Explains multiple choice format');
});

test('Hybrid vs MCQ difference explanation covers both', () => {
  const { text } = buildFormatExplanation('hybrid vs multiple choice', ACTIVE_REQUIREMENTS);
  assert.ok(text.toLowerCase().includes('multiple choice') && text.toLowerCase().includes('hybrid'),
    'Explains both formats in difference explanation');
});

// ── 12. CAPABILITY ROUTER INTEGRATION ────────────────────────────────────────

console.log('\n-- 12. Capability router arbitration integration');

async function runRouterTests() {
  const memory = createInitialConversationMemory();
  memory.assignmentRequirements = {
    topic: 'Fractions',
    questionCount: 10,
    classId: 'class_a_eng',
    className: 'Sec 1 English',
    pendingField: 'type',
    isReady: false,
  };

  // 12.1: Recommendation during active flow
  await test('Router: "ooo what would you recommend?" => contextual recommendation, state preserved', async () => {
    const result = await routeCapability({
      message: 'ooo what would you recommend?',
      role: 'teacher',
      conversationMemory: memory,
      authorizedClasses: TEACHER_CLASSES,
    });
    assert.equal(result.capability, 'ASSIGNMENT_GENERATION');
    assert.ok(!result.deterministicResponse?.match(/^what question style would you like/i),
      'Response is not the same question repeated');
    assert.ok(result.deterministicResponse?.toLowerCase().includes('multiple choice') ||
              result.deterministicResponse?.toLowerCase().includes('hybrid'),
      'Recommendation mentions format names');
    assert.equal(memory.assignmentRequirements?.topic, 'Fractions', 'Topic preserved');
    assert.equal(memory.assignmentRequirements?.classId, 'class_a_eng', 'Class ID preserved');
    assert.equal(memory.assignmentRequirements?.pendingField, 'type', 'Pending field unchanged');
  });

  // 12.2: Explanation during active flow
  await test('Router: "What\'s the difference between hybrid and multiple choice?" => EXPLANATION, state preserved', async () => {
    const memForExpl = createInitialConversationMemory();
    memForExpl.assignmentRequirements = {
      topic: 'Fractions', questionCount: 10, classId: 'class_a_eng',
      className: 'Sec 1 English', pendingField: 'type', isReady: false,
    };
    const result = await routeCapability({
      message: "What's the difference between hybrid and multiple choice?",
      role: 'teacher', conversationMemory: memForExpl, authorizedClasses: TEACHER_CLASSES,
    });
    assert.equal(result.capability, 'EXPLANATION');
    assert.ok(result.deterministicResponse?.toLowerCase().includes('hybrid') &&
              result.deterministicResponse?.toLowerCase().includes('multiple choice'),
      'Explanation covers both formats');
    assert.equal(memForExpl.assignmentRequirements?.pendingField, 'type', 'Pending field preserved');
  });

  // 12.3: Cancel clears state
  await test('Router: "never mind" => CHAT, requirements cleared', async () => {
    const memForCancel = createInitialConversationMemory();
    memForCancel.assignmentRequirements = { topic: 'Fractions', questionCount: 10, pendingField: 'class', isReady: false };
    const result = await routeCapability({
      message: 'never mind', role: 'teacher',
      conversationMemory: memForCancel, authorizedClasses: TEACHER_CLASSES,
    });
    assert.equal(result.capability, 'CHAT');
    assert.equal(memForCancel.assignmentRequirements, null, 'Requirements cleared after cancel');
  });

  // 12.4: Correction routes through state machine, updates field
  await test('Router: "actually make it 15 questions" => updated questionCount', async () => {
    const memForCorrection = createInitialConversationMemory();
    memForCorrection.assignmentRequirements = {
      topic: 'Fractions', questionCount: 10, classId: 'class_a_eng',
      className: 'Sec 1 English', pendingField: 'type', isReady: false,
    };
    await routeCapability({
      message: 'actually make it 15 questions', role: 'teacher',
      conversationMemory: memForCorrection, authorizedClasses: TEACHER_CLASSES,
    });
    assert.equal(memForCorrection.assignmentRequirements?.questionCount, 15, 'Question count updated');
    assert.equal(memForCorrection.assignmentRequirements?.topic, 'Fractions', 'Topic preserved');
    assert.equal(memForCorrection.assignmentRequirements?.classId, 'class_a_eng', 'Class ID preserved');
  });

  // 12.5: Multi-field update
  await test('Router: "Hybrid, medium" => both type and difficulty captured', async () => {
    const memForMulti = createInitialConversationMemory();
    memForMulti.assignmentRequirements = {
      topic: 'Fractions', questionCount: 10, classId: 'class_a_eng',
      className: 'Sec 1 English', pendingField: 'type', isReady: false,
    };
    const result = await routeCapability({
      message: 'Hybrid, medium', role: 'teacher',
      conversationMemory: memForMulti, authorizedClasses: TEACHER_CLASSES,
    });
    assert.equal(result.capability, 'ASSIGNMENT_GENERATION');
    assert.equal(memForMulti.assignmentRequirements?.assignmentType, 'hybrid', 'Type set to hybrid');
    assert.equal(memForMulti.assignmentRequirements?.difficulty, 'medium', 'Difficulty set to medium');
    assert.ok(result.deterministicResponse?.includes('ACTION_PAYLOAD') ||
              memForMulti.assignmentRequirements?.isReady,
      'Assignment ready after multi-field answer');
  });

  // 12.6: Unrelated Q&A preserves flow state
  await test('Router: "What is photosynthesis?" during flow => QUESTION, state preserved', async () => {
    const memForQA = createInitialConversationMemory();
    memForQA.assignmentRequirements = {
      topic: 'Fractions', questionCount: 10, classId: 'class_a_eng', pendingField: 'type', isReady: false,
    };
    const result = await routeCapability({
      message: 'What is photosynthesis?', role: 'teacher',
      conversationMemory: memForQA, authorizedClasses: TEACHER_CLASSES,
    });
    assert.equal(result.capability, 'QUESTION');
    assert.equal(memForQA.assignmentRequirements?.topic, 'Fractions', 'Topic preserved');
    assert.equal(memForQA.assignmentRequirements?.pendingField, 'type', 'Pending field preserved');
  });

  // 12.7: No duplicate "Suggestions:" text in response
  await test('Router: clarification response does NOT contain embedded "Suggestions:" list', async () => {
    const memForChips = createInitialConversationMemory();
    memForChips.assignmentRequirements = {
      topic: 'Fractions', questionCount: 10, classId: 'class_a_eng', pendingField: 'type', isReady: false,
    };
    const result = await routeCapability({
      message: 'Multiple choice.',
      role: 'teacher', conversationMemory: memForChips, authorizedClasses: TEACHER_CLASSES,
    });
    assert.ok(!result.deterministicResponse?.includes('Suggestions:'),
      'Response does NOT contain embedded "Suggestions:" text list');
    assert.ok(!result.deterministicResponse?.includes('- Easy\n'),
      'Response does NOT contain markdown list of options in text');
    if (result.clarificationChips) {
      assert.ok(Array.isArray(result.clarificationChips), 'Chips are a separate array');
    }
  });

  // 12.8: New task resets requirements
  await test('Router: "Actually start over..." => resets old topic', async () => {
    const memForNewTask = createInitialConversationMemory();
    memForNewTask.assignmentRequirements = {
      topic: 'Fractions', questionCount: 10, classId: 'class_a_eng', pendingField: 'type', isReady: false,
    };
    await routeCapability({
      message: 'Actually start over and make a Year 8 science assessment about ecosystems',
      role: 'teacher', conversationMemory: memForNewTask, authorizedClasses: TEACHER_CLASSES,
    });
    assert.ok(memForNewTask.assignmentRequirements?.topic !== 'Fractions',
      'Old topic "Fractions" not carried into new task');
  });

  // 12.9: Resume re-emits the pending question
  await test('Router: "continue" during pending flow => re-asks pending field', async () => {
    const memForResume = createInitialConversationMemory();
    memForResume.assignmentRequirements = {
      topic: 'Fractions', questionCount: 10, classId: 'class_a_eng', pendingField: 'type', isReady: false,
    };
    const result = await routeCapability({
      message: 'continue', role: 'teacher',
      conversationMemory: memForResume, authorizedClasses: TEACHER_CLASSES,
    });
    assert.equal(result.capability, 'ASSIGNMENT_GENERATION');
    assert.equal(memForResume.assignmentRequirements?.pendingField, 'type', 'Pending field preserved on resume');
  });

  // 12.10: Recommendation during difficulty-pending gives difficulty advice
  await test('Router: "what would you recommend?" with difficulty pending => difficulty advice', async () => {
    const memForDiffRec = createInitialConversationMemory();
    memForDiffRec.assignmentRequirements = {
      topic: 'Fractions', questionCount: 10, classId: 'class_a_eng',
      assignmentType: 'hybrid', pendingField: 'difficulty', isReady: false,
    };
    const result = await routeCapability({
      message: 'what would you recommend?', role: 'teacher',
      conversationMemory: memForDiffRec, authorizedClasses: TEACHER_CLASSES,
    });
    assert.equal(result.capability, 'ASSIGNMENT_GENERATION');
    const response = result.deterministicResponse || '';
    assert.ok(
      response.toLowerCase().includes('medium') ||
      response.toLowerCase().includes('easy') ||
      response.toLowerCase().includes('challenging'),
      'Difficulty recommendation mentions difficulty levels'
    );
  });
}

await runRouterTests();

// ── 13. STATE ISOLATION ────────────────────────────────────────────────────────

console.log('\n-- 13. State isolation');

test('Two separate memory objects are independent', () => {
  const mem1 = createInitialConversationMemory();
  const mem2 = createInitialConversationMemory();
  mem1.assignmentRequirements = { topic: 'Fractions', questionCount: 10, pendingField: 'type', isReady: false };
  mem2.assignmentRequirements = { topic: 'Algebra', questionCount: 5, pendingField: 'class', isReady: false };
  assert.equal(mem2.assignmentRequirements?.topic, 'Algebra', 'mem2 topic unaffected');
  assert.equal(mem1.assignmentRequirements?.topic, 'Fractions', 'mem1 topic intact');
  assert.notEqual(mem1.assignmentRequirements, mem2.assignmentRequirements, 'Independent objects');
});

test('Cancel resets requirements but preserves prior generated assignment ID', async () => {
  const mem = createInitialConversationMemory();
  mem.assignmentRequirements = { topic: 'Fractions', pendingField: 'type', isReady: false };
  mem.lastGeneratedAssignmentId = 'existing_assignment_123';
  mem.lastGeneratedAssignmentTitle = 'My Old Quiz';
  await routeCapability({
    message: 'never mind', role: 'teacher',
    conversationMemory: mem, authorizedClasses: TEACHER_CLASSES,
  });
  assert.equal(mem.assignmentRequirements, null, 'Generation requirements cleared');
  assert.equal(mem.lastGeneratedAssignmentId, 'existing_assignment_123',
    'Previously generated assignment ID still in memory');
});

// ── 14. Live Regression & Conversational Acceptance Suite ───────────────────
console.log('\n-- 14. Live Regression & Conversational Acceptance Suite');

test('Live Bug 1: "I want to generate an assignment" asks for topic first, NOT question type', async () => {
  const memory = createInitialConversationMemory();
  const res = await routeCapability({
    message: 'I want to generate an assignment',
    role: 'teacher',
    authorizedClasses: TEACHER_CLASSES,
    conversationMemory: memory,
  });

  assert.equal(res.capability, 'ASSIGNMENT_GENERATION');
  assert.equal(memory.assignmentRequirements?.pendingField, 'topic', 'Pending field must be topic');
  assert.ok(!memory.assignmentRequirements?.topic, 'Topic must not be poisoned by user message');
  assert.match(res.deterministicResponse || '', /What should the assignment be about/i, 'Must ask for topic first');
  assert.ok(!res.deterministicResponse?.includes('question style'), 'Must NOT jump to question style');
});

test('Vague natural creation requests start by asking topic first', async () => {
  const vagueInputs = [
    'Make me an assignment',
    'Can you create a quiz?',
    'Help me create an assignment',
    "Let's make something for my students",
    'I need an assignment',
  ];
  for (const input of vagueInputs) {
    const memory = createInitialConversationMemory();
    const res = await routeCapability({
      message: input,
      role: 'teacher',
      authorizedClasses: TEACHER_CLASSES,
      conversationMemory: memory,
    });
    assert.equal(res.capability, 'ASSIGNMENT_GENERATION', `Should be ASSIGNMENT_GENERATION for: ${input}`);
    assert.equal(memory.assignmentRequirements?.pendingField, 'topic', `Should pend topic for: ${input}`);
    assert.match(res.deterministicResponse || '', /What should the assignment be about/i, `Should ask topic for: ${input}`);
  }
});

test('Live Bug 2: "Not sure, what would you recommend?" provides intelligent recommendation, NOT repeated question', async () => {
  const memory = createInitialConversationMemory();
  // Simulate active flow where topic and class are already known, awaiting type
  memory.assignmentRequirements = {
    topic: 'Fractions',
    questionCount: 10,
    classId: 'class_a_eng',
    className: 'Sec 1 English',
    pendingField: 'type',
    isReady: false,
  };

  const res = await routeCapability({
    message: 'Not sure, what would you recommend?',
    role: 'teacher',
    authorizedClasses: TEACHER_CLASSES,
    conversationMemory: memory,
  });

  assert.equal(res.capability, 'ASSIGNMENT_GENERATION');
  assert.ok(!res.deterministicResponse?.includes('What question style would you like: multiple choice, open-ended'),
    'Must NOT repeat the unanswered question');
  assert.match(res.deterministicResponse || '', /hybrid/i, 'Recommendation should mention hybrid');
  assert.match(res.deterministicResponse || '', /multiple choice/i, 'Recommendation should mention multiple choice');
  assert.match(res.deterministicResponse || '', /Fractions/i, 'Recommendation should contextualize with Fractions');
  assert.ok(res.clarificationChips && res.clarificationChips.includes('Hybrid'), 'Must offer Hybrid chip');
  assert.ok(res.clarificationChips && res.clarificationChips.includes('Multiple choice'), 'Must offer MCQ chip');

  // Verify requirements state was preserved
  assert.equal(memory.assignmentRequirements?.topic, 'Fractions', 'Topic preserved in memory');
  assert.equal(memory.assignmentRequirements?.classId, 'class_a_eng', 'Class preserved in memory');
  assert.equal(memory.assignmentRequirements?.pendingField, 'type', 'Still pending type');
});

test('Additional natural recommendation phrases trigger recommendation', async () => {
  const recPhrases = [
    'What would you recommend?',
    'Which one should I choose?',
    'You pick.',
    'What do you think?',
    "What's best for this?",
    'Not sure.',
    'Which would you use?',
    'Surprise me.',
  ];

  for (const phrase of recPhrases) {
    const memory = createInitialConversationMemory();
    memory.assignmentRequirements = {
      topic: 'Fractions',
      questionCount: 10,
      classId: 'class_a_eng',
      className: 'Sec 1 English',
      pendingField: 'type',
      isReady: false,
    };

    const res = await routeCapability({
      message: phrase,
      role: 'teacher',
      authorizedClasses: TEACHER_CLASSES,
      conversationMemory: memory,
    });

    assert.equal(res.capability, 'ASSIGNMENT_GENERATION', `Should be ASSIGNMENT_GENERATION for: "${phrase}"`);
    assert.match(res.deterministicResponse || '', /hybrid|multiple choice/i, `Should give recommendation for: "${phrase}"`);
  }
});

test('Full multi-turn conversational progression from vague request to ready payload', async () => {
  const memory = createInitialConversationMemory();

  // Turn 1: Vague start
  const t1 = await routeCapability({
    message: 'I want to generate an assignment',
    role: 'teacher',
    authorizedClasses: TEACHER_CLASSES,
    conversationMemory: memory,
  });
  assert.equal(memory.assignmentRequirements?.pendingField, 'topic');

  // Turn 2: Teacher gives topic
  const t2 = await routeCapability({
    message: 'Fractions.',
    role: 'teacher',
    authorizedClasses: TEACHER_CLASSES,
    conversationMemory: memory,
  });
  assert.equal(memory.assignmentRequirements?.topic, 'Fractions');
  assert.equal(memory.assignmentRequirements?.pendingField, 'class');
  assert.match(t2.deterministicResponse || '', /What class should this be for/i);

  // Turn 3: Teacher specifies class
  const t3 = await routeCapability({
    message: 'Sec 1 English.',
    role: 'teacher',
    authorizedClasses: TEACHER_CLASSES,
    conversationMemory: memory,
  });
  assert.equal(memory.assignmentRequirements?.classId, 'class_a_eng');
  assert.equal(memory.assignmentRequirements?.pendingField, 'type');
  assert.match(t3.deterministicResponse || '', /question style/i);

  // Turn 4: Teacher asks for recommendation
  const t4 = await routeCapability({
    message: 'Not sure, what would you recommend?',
    role: 'teacher',
    authorizedClasses: TEACHER_CLASSES,
    conversationMemory: memory,
  });
  assert.match(t4.deterministicResponse || '', /lean (?:hybrid|\*\*hybrid\*\*)/i);

  // Turn 5: Teacher selects hybrid
  const t5 = await routeCapability({
    message: "Let's do hybrid.",
    role: 'teacher',
    authorizedClasses: TEACHER_CLASSES,
    conversationMemory: memory,
  });
  assert.equal(memory.assignmentRequirements?.assignmentType, 'hybrid');
  assert.equal(memory.assignmentRequirements?.pendingField, 'difficulty');
  assert.match(t5.deterministicResponse || '', /keep it easy, medium, or more challenging/i);

  // Turn 6: Teacher answers difficulty and count in one response
  const t6 = await routeCapability({
    message: 'Medium, 10 questions.',
    role: 'teacher',
    authorizedClasses: TEACHER_CLASSES,
    conversationMemory: memory,
  });
  assert.equal(memory.assignmentRequirements?.isReady, true);
  assert.equal(memory.assignmentRequirements?.difficulty, 'medium');
  assert.equal(memory.assignmentRequirements?.questionCount, 10);
  assert.match(t6.deterministicResponse || '', /<ACTION_PAYLOAD>/);
  assert.match(t6.deterministicResponse || '', /GENERATE_ASSIGNMENT/);
});

test('Resilient history inference: recovers pendingField if memory was temporarily unhydrated', async () => {
  const memory = createInitialConversationMemory(); // fresh, empty memory
  const history = [
    { role: 'user', content: 'Create a fractions quiz for Sec 1 English' },
    { role: 'assistant', content: 'Great! What question style would you like: multiple choice, open-ended, interactive, or a hybrid?' },
  ];

  const res = await routeCapability({
    message: 'Not sure, what would you recommend?',
    role: 'teacher',
    authorizedClasses: TEACHER_CLASSES,
    conversationMemory: memory,
    history,
  });

  assert.equal(res.capability, 'ASSIGNMENT_GENERATION');
  assert.match(res.deterministicResponse || '', /hybrid|multiple choice/i,
    'Successfully inferred type question from history and provided recommendation');
});

test('"All Classes" sentinel is NEVER treated as a valid canonical class ID', async () => {
  const sentinels = ['All Classes', 'all-classes', 'all', 'all_classes'];

  for (const sentinel of sentinels) {
    const memory = createInitialConversationMemory();
    const res = await routeCapability({
      message: 'Create a quiz about fractions',
      role: 'teacher',
      authorizedClasses: TEACHER_CLASSES,
      activeClassId: sentinel,
      conversationMemory: memory,
    });

    assert.notEqual(memory.assignmentRequirements?.classId, sentinel,
      `Sentinel "${sentinel}" must not be saved as classId`);
    assert.equal(memory.assignmentRequirements?.pendingField, 'class',
      `Multi-class teacher with sentinel "${sentinel}" must clarify class`);
  }
});

console.log('\n===========================');
console.log(`RESULTS: ${passed} passed, ${failed} failed`);
if (failures.length > 0) {
  console.error('\nFailed tests:');
  failures.forEach(f => console.error('  - ' + f));
  process.exit(1);
} else {
  console.log('All tests passed.');
}

/**
 * scripts/test-copilot-nlu-assignment-editing.mts
 *
 * Comprehensive Test Suite for Open-Ended Natural Language Assignment Editing.
 *
 * Covers:
 * 1. NLU Intent Resolver (copilotNluIntentResolver.ts)
 *    - Deterministic pre-screen (ambiguity, out-of-range, review/analysis, general chat)
 *    - LLM-delegated routing (edit, compound edit, clarification_needed, analysis, unsupported)
 *    - Interpretations, confidence scores, and robust JSON extraction
 *    - Error resilience & AbortSignal handling
 *
 * 2. Assignment Feedback Service (copilotAssignmentFeedbackService.ts)
 *    - Integration with deterministic Assignment Intelligence Engine
 *    - Teacher-friendly narrative generation
 *    - Graceful fallback on LLM failure
 *    - Action proposal safety pipeline validation
 *
 * 3. Contextual Suggestion Chips (copilotContextualSuggestionService.ts)
 *    - Question-specific chips (MCQ vs open-ended)
 *    - Assignment-level chips based on question flags & intelligence findings
 *    - Gamified mode chips
 *    - Empty assignment handling
 *
 * 4. Action Generation & System Prompt (copilotAssignmentPromptBuilder.ts)
 *    - Extended vocabulary & compound operations
 *    - NLU interpretation and active question hints
 *
 * Run:
 *   npx tsx scripts/test-copilot-nlu-assignment-editing.mts
 */

import { resolveNluIntent } from '../src/services/copilotNluIntentResolver.ts';
import { runAssignmentFeedback } from '../src/services/copilotAssignmentFeedbackService.ts';
import { getContextualSuggestions } from '../src/services/copilotContextualSuggestionService.ts';
import { buildCopilotAssignmentPrompt } from '../src/services/copilotAssignmentPromptBuilder.ts';
import { generateAssignmentActions } from '../src/services/copilotAssignmentActionGenerationService.ts';
import type { AssignmentCopilotContext } from '../src/services/copilotAssignmentTypes.ts';
import type { GeneratedQuestion } from '../src/services/assignmentGenerator.ts';
import type { CanonicalAssignmentRecord } from '../src/types/assignmentTypes.ts';

let testsPassed = 0;
let testsFailed = 0;

function assert(condition: boolean, testName: string, detail?: string) {
  if (condition) {
    testsPassed++;
    console.log(`  ✅ [PASS] ${testName}`);
  } else {
    testsFailed++;
    console.error(`  ❌ [FAIL] ${testName}${detail ? ` - ${detail}` : ''}`);
  }
}

console.log('\n===============================================================');
console.log('🧪 RUNNING OPEN-ENDED COPILOT NLU & EDITING TEST SUITE');
console.log('===============================================================\n');

// ── Test Fixtures ─────────────────────────────────────────────────────────────

const mockQ1: GeneratedQuestion = {
  id: 'q-001',
  questionText: 'What is 2 + 2?',
  type: 'multiple_choice',
  options: ['2', '3', '4', '5'],
  correctOptionIndex: 2,
  correctAnswer: '4',
  rubricCriteria: 'Select 4',
  hint: 'Think about counting',
  reasoning: '2 + 2 equals 4.',
};

const mockQ2: GeneratedQuestion = {
  id: 'q-002',
  questionText: 'Explain the process of photosynthesis.',
  type: 'open_ended',
  options: [],
  rubricCriteria: 'Mentions sunlight, CO2, water, and glucose production.',
};

const mockQ3: GeneratedQuestion = {
  id: 'q-003',
  questionText: 'Which of the following numbers is prime?',
  type: 'multiple_choice',
  options: ['4', '6', '7', '9'],
  correctOptionIndex: 2,
  correctAnswer: '7',
  rubricCriteria: 'Select 7',
};

const sampleContext: AssignmentCopilotContext = {
  assignmentId: 'asgn-math-101',
  title: 'Mathematics Quiz',
  description: 'Answer all questions carefully.',
  subject: 'Mathematics',
  level: 'Year 8',
  questions: [mockQ1, mockQ2, mockQ3],
  questionFlags: {
    missingExplanations: 2,
    missingAnswers: 0,
    multipleChoiceCount: 2,
    openEndedCount: 1,
  },
};

const emptyContext: AssignmentCopilotContext = {
  assignmentId: null,
  questions: [],
};

const sampleSnapshot: CanonicalAssignmentRecord = {
  id: 'asgn-math-101',
  title: 'Mathematics Quiz',
  description: 'Answer all questions carefully.',
  classId: null,
  class_id: null,
  subjectName: 'Mathematics',
  topic: 'General Maths',
  assignmentMode: 'standard',
  questions: [mockQ1, mockQ2, mockQ3],
  revision: 1,
  dueDate: null,
  status: 'draft',
  createdAt: new Date().toISOString(),
};

// ── Mock Helpers ──────────────────────────────────────────────────────────────

function makeMockCaller(returnObj: object) {
  return async () => '```json\n' + JSON.stringify(returnObj) + '\n```';
}

function makeMockCallerText(text: string) {
  return async () => text;
}

function makeFailingCaller() {
  return async () => {
    throw new Error('LLM Service Unavailable (Simulated)');
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. NLU INTENT RESOLVER TESTS
// ─────────────────────────────────────────────────────────────────────────────

console.log('--- 1. NLU Intent Resolver ---');

async function runNluTests() {
  // Test 1.1: Pre-screen ambiguous request
  const r1 = await resolveNluIntent({
    message: 'Change question 2',
    context: sampleContext,
  });
  assert(r1.status === 'clarification_needed', '1.1: "Change question 2" requires clarification');
  if (r1.status === 'clarification_needed') {
    assert(r1.question.includes('Question 2'), '1.1b: Clarification names Question 2');
    assert(r1.chips.length >= 3, '1.1c: Clarification provides suggestion chips');
  }

  // Test 1.2: Pre-screen out-of-range question
  const r2 = await resolveNluIntent({
    message: 'Change question 15',
    context: sampleContext,
  });
  assert(r2.status === 'clarification_needed', '1.2: Out-of-range question asks for clarification');
  if (r2.status === 'clarification_needed') {
    assert(r2.question.includes('3 questions'), '1.2b: Clarification mentions actual question count (3)');
  }

  // Test 1.3: Pre-screen review/analysis request
  const r3 = await resolveNluIntent({
    message: 'Review this assignment and tell me what could be better',
    context: sampleContext,
  });
  assert(r3.status === 'analysis', '1.3: "Review this assignment" routes to analysis');

  // Test 1.4: Pre-screen general pedagogical chat
  const r4 = await resolveNluIntent({
    message: 'What is the Pythagorean theorem?',
    context: sampleContext,
  });
  assert(r4.status === 'chat', '1.4: General educational query routes to chat');

  // Test 1.5: Pre-screen "fix it" with active question
  const r5 = await resolveNluIntent({
    message: 'Fix it',
    context: sampleContext,
    activeQuestionPosition: 2,
  });
  assert(r5.status === 'clarification_needed', '1.5: Ambiguous "fix it" asks for clarification');
  if (r5.status === 'clarification_needed') {
    assert(r5.chips.some(c => c.includes('Q2')), '1.5b: Clarification chips target active Q2');
  }

  // Test 1.6: LLM-delegated high-confidence edit
  const r6 = await resolveNluIntent({
    message: 'Make question 2 easier',
    context: sampleContext,
    customLlmCaller: makeMockCaller({ status: 'edit', confidence: 'high' }),
  });
  assert(r6.status === 'edit', '1.6: "Make question 2 easier" routes to edit');
  if (r6.status === 'edit') {
    assert(r6.confidence === 'high', '1.6b: High confidence edit');
  }

  // Test 1.7: Compound multi-step edit
  const r7 = await resolveNluIntent({
    message: 'Make Q2 easier and add 2 more questions about fractions',
    context: sampleContext,
    customLlmCaller: makeMockCaller({ status: 'edit', confidence: 'high' }),
  });
  assert(r7.status === 'edit', '1.7: Compound request routes to edit');

  // Test 1.8: Edit with interpretation surfaced
  const r8 = await resolveNluIntent({
    message: 'Make the distractors less obvious',
    context: sampleContext,
    customLlmCaller: makeMockCaller({
      status: 'edit',
      confidence: 'medium',
      interpretation: 'Revising incorrect choices on all MCQ questions',
    }),
  });
  assert(r8.status === 'edit', '1.8: Distractors request routes to edit');
  if (r8.status === 'edit') {
    assert(r8.confidence === 'medium', '1.8b: Medium confidence');
    assert(Boolean(r8.interpretation && r8.interpretation.includes('MCQ')), '1.8c: Interpretation captured');
  }

  // Test 1.9: Unsupported request
  const r9 = await resolveNluIntent({
    message: 'Change the grading scale to letter grades',
    context: sampleContext,
    customLlmCaller: makeMockCaller({
      status: 'unsupported',
      explanation: "Grading scales cannot be changed from the assignment editor.",
    }),
  });
  assert(r9.status === 'unsupported', '1.9: Unsupported capability routes to unsupported');
  if (r9.status === 'unsupported') {
    assert(r9.explanation.includes('Grading scale'), '1.9b: Clear explanation provided');
  }

  // Test 1.10: Safe fallback on network failure
  const r10 = await resolveNluIntent({
    message: 'Make question 1 harder',
    context: sampleContext,
    customLlmCaller: makeFailingCaller(),
  });
  assert(r10.status === 'edit', '1.10: Graceful fallback to edit on network error');

  // Test 1.11: Safe fallback on malformed JSON
  const r11 = await resolveNluIntent({
    message: 'Make question 1 harder',
    context: sampleContext,
    customLlmCaller: makeMockCallerText('I am not returning JSON today!'),
  });
  assert(r11.status === 'edit', '1.11: Graceful fallback to edit on malformed LLM response');

  // Test 1.12: Robust JSON extraction with preamble and markdown
  const r12 = await resolveNluIntent({
    message: 'Check if there are any weak questions',
    context: sampleContext,
    customLlmCaller: makeMockCallerText(
      'Here is the classification result:\n```json\n{"status":"analysis","analysisType":"find_weak"}\n```\nHope that helps!'
    ),
  });
  assert(r12.status === 'analysis', '1.12: Extracts JSON surrounded by markdown and text');
  if (r12.status === 'analysis') {
    assert(r12.analysisType === 'find_weak', '1.12b: Correct analysisType extracted');
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. ASSIGNMENT FEEDBACK SERVICE TESTS
// ─────────────────────────────────────────────────────────────────────────────

console.log('\n--- 2. Assignment Feedback Service ---');

async function runFeedbackTests() {
  // Test 2.1: Narrative generation with mock LLM
  const fbCaller = makeMockCaller({
    narrative: '🟢 **Overall Assessment**: The assignment is well-structured.\n🟡 **Suggestion**: Question 2 needs an explanation.',
    summary: 'Review complete: 1 suggestion found.',
    hasProposedActions: false,
    actions: [],
    requiresConfirmation: true,
  });

  const fb1 = await runAssignmentFeedback({
    message: 'Review my assignment',
    context: sampleContext,
    analysisType: 'review',
    currentSnapshot: sampleSnapshot,
    customLlmCaller: fbCaller,
  });

  assert(Boolean(fb1.narrativeMessage && fb1.narrativeMessage.includes('Overall Assessment')), '2.1: Narrative message generated');
  assert(Array.isArray(fb1.suggestedChips) && fb1.suggestedChips.length > 0, '2.1b: Suggested chips returned');
  assert(fb1.proposal === undefined, '2.1c: No proposal when no actions proposed');

  // Test 2.2: Deterministic fallback on LLM failure
  const fb2 = await runAssignmentFeedback({
    message: 'Check this assignment',
    context: sampleContext,
    analysisType: 'review',
    currentSnapshot: sampleSnapshot,
    customLlmCaller: makeFailingCaller(),
  });

  assert(Boolean(fb2.narrativeMessage && fb2.narrativeMessage.length > 20), '2.2: Deterministic narrative fallback on LLM failure');
  assert(Array.isArray(fb2.suggestedChips), '2.2b: Chips returned on fallback');

  // Test 2.3: Proposal validation pipeline prevents invalid actions
  const fbCallerWithInvalidAction = makeMockCaller({
    narrative: 'Here are proposed fixes.',
    summary: 'Attempting fix.',
    hasProposedActions: true,
    actions: [
      {
        type: 'UPDATE_QUESTION',
        questionId: 'non-existent-question-id-999', // Invalid ID
        changes: { questionText: 'Hacked question' },
      },
    ],
    requiresConfirmation: true,
  });

  const fb3 = await runAssignmentFeedback({
    message: 'Fix the issues',
    context: sampleContext,
    analysisType: 'general',
    currentSnapshot: sampleSnapshot,
    customLlmCaller: fbCallerWithInvalidAction,
  });

  // Since questionId is invalid, action resolver must reject it and NOT create a proposal
  assert(fb3.proposal === undefined, '2.3: Invalid question ID in feedback actions is rejected (no proposal created)');
  assert(Boolean(fb3.narrativeMessage), '2.3b: Narrative still returned to teacher');
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. CONTEXTUAL SUGGESTION CHIPS TESTS
// ─────────────────────────────────────────────────────────────────────────────

console.log('\n--- 3. Contextual Suggestion Chips ---');

function runSuggestionTests() {
  // Test 3.1: Question 1 (MCQ) selected
  const q1Chips = getContextualSuggestions({
    context: sampleContext,
    activeQuestionPosition: 1,
  });
  assert(q1Chips.includes('Make Q1 easier'), '3.1: Q1 chips include "Make Q1 easier"');
  assert(q1Chips.includes('Make Q1 harder'), '3.1b: Q1 chips include "Make Q1 harder"');
  assert(q1Chips.some(c => c.includes('distractor')), '3.1c: MCQ question includes distractor chip');

  // Test 3.2: Question 2 (Open-ended) selected
  const q2Chips = getContextualSuggestions({
    context: sampleContext,
    activeQuestionPosition: 2,
  });
  assert(q2Chips.includes('Make Q2 easier'), '3.2: Q2 chips include "Make Q2 easier"');
  assert(q2Chips.includes('Change Q2 to multiple choice'), '3.2b: Open-ended question includes MCQ conversion chip');

  // Test 3.3: Assignment-level chips with question flags
  const asgnChips = getContextualSuggestions({
    context: sampleContext,
    activeQuestionPosition: null,
  });
  assert(asgnChips.includes('Review my assignment'), '3.3: Assignment-level chips include "Review my assignment"');
  assert(asgnChips.includes('Add explanations to all questions'), '3.3b: Flag-driven chip for missing explanations');

  // Test 3.4: Empty assignment chips
  const emptyChips = getContextualSuggestions({
    context: emptyContext,
  });
  assert(emptyChips.some(c => c.toLowerCase().includes('multiple choice')), '3.4: Empty assignment suggests adding questions');

  // Test 3.5: Gamified mode chips
  const gameChips = getContextualSuggestions({
    context: sampleContext,
    assignmentMode: 'gamified',
  });
  assert(gameChips.some(c => c.toLowerCase().includes('game')), '3.5: Gamified mode returns game-specific chips');
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. ACTION GENERATION & PROMPT BUILDER TESTS
// ─────────────────────────────────────────────────────────────────────────────

console.log('\n--- 4. Action Generation & System Prompt ---');

async function runPromptAndActionTests() {
  // Test 4.1: Extended prompt includes operation vocabulary
  const { systemPrompt, userPrompt } = buildCopilotAssignmentPrompt({
    teacherMessage: 'Make question 2 easier and change question 3 to open-ended',
    context: sampleContext,
    nluInterpretation: 'Simplifying Q2 wording and converting Q3 to open-ended',
    activeQuestionPosition: 2,
  });

  assert(systemPrompt.includes('OPERATION VOCABULARY'), '4.1: System prompt has operation vocabulary');
  assert(systemPrompt.includes('make distractors less obvious'), '4.1b: Distractor vocabulary documented');
  assert(systemPrompt.includes('COMPOUND REQUESTS'), '4.1c: Compound requests documented');
  assert(userPrompt.includes('ACTIVE CONTEXT: The teacher is currently viewing Question 2'), '4.1d: Active question position injected into user prompt');
  assert(userPrompt.includes('NOTE: The intent resolver understood this request as'), '4.1e: NLU interpretation injected into user prompt');

  // Test 4.2: Action generation with mock LLM returns structured proposal
  const mockActionResponse = {
    mode: 'ASSIGNMENT_EDIT',
    intent: 'ASSIGNMENT_EDIT',
    summary: 'Made Question 1 easier with simplified wording.',
    message: 'Made Question 1 easier with simplified wording.',
    actions: [
      {
        type: 'UPDATE_QUESTION',
        questionId: 'q-001',
        changes: {
          questionText: 'What is 2 + 2? (Easy)',
        },
      },
    ],
    requiresConfirmation: true,
  };

  const genResult = await generateAssignmentActions({
    message: 'Make question 1 easier',
    context: sampleContext,
    nluInterpretation: 'Simplifying Question 1',
    activeQuestionPosition: 1,
    customLlmCaller: makeMockCaller(mockActionResponse),
  });

  assert(genResult.success, '4.2: generateAssignmentActions succeeds');
  if (genResult.success && genResult.response) {
    assert(genResult.response.actions.length === 1, '4.2b: Correct action count');
    assert(genResult.response.actions[0].type === 'UPDATE_QUESTION', '4.2c: Correct action type');
    assert(genResult.response.interpretation === 'Simplifying Question 1', '4.2d: Interpretation carried forward in response');
  }

  // Test 4.3: Compound actions generation (e.g. update + add + metadata)
  const mockCompoundResponse = {
    mode: 'ASSIGNMENT_EDIT',
    intent: 'ASSIGNMENT_EDIT',
    summary: 'Updated Question 2 and added a new question.',
    message: 'Updated Question 2 and added a new question.',
    actions: [
      {
        type: 'UPDATE_QUESTION',
        questionId: 'q-002',
        changes: { rubricCriteria: 'Simplified criteria' },
      },
      {
        type: 'ADD_QUESTION',
        question: {
          questionText: 'What is 3 + 3?',
          type: 'multiple_choice',
          options: ['5', '6', '7', '8'],
          correctAnswer: '6',
          correctOptionIndex: 1,
        },
      },
    ],
    requiresConfirmation: true,
  };

  const genCompoundResult = await generateAssignmentActions({
    message: 'Simplify Q2 and add another maths question',
    context: sampleContext,
    customLlmCaller: makeMockCaller(mockCompoundResponse),
  });

  assert(genCompoundResult.success, '4.3: Compound actions succeed');
  if (genCompoundResult.success && genCompoundResult.response) {
    assert(genCompoundResult.response.actions.length === 2, '4.3b: Both actions generated');
    const types = genCompoundResult.response.actions.map(a => a.type);
    assert(types.includes('UPDATE_QUESTION') && types.includes('ADD_QUESTION'), '4.3c: Both action types present');
  }
}

// ── Runner ────────────────────────────────────────────────────────────────────

async function main() {
  await runNluTests();
  await runFeedbackTests();
  runSuggestionTests();
  await runPromptAndActionTests();

  console.log('\n===============================================================');
  console.log(`RESULTS: ${testsPassed} passed, ${testsFailed} failed`);
  console.log('===============================================================\n');

  if (testsFailed > 0) {
    process.exit(1);
  } else {
    console.log('🎉 ALL OPEN-ENDED COPILOT NLU & EDITING TESTS PASSED PERFECTLY!\n');
    process.exit(0);
  }
}

main().catch(err => {
  console.error('Test runner fatal error:', err);
  process.exit(1);
});

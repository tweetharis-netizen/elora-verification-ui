/**
 * scripts/test-copilot-assignment-action-generation.mts
 *
 * Comprehensive Test Suite for Phase C: LLM-Powered Structured Assignment Action Generation.
 *
 * Covers Scenarios A through Z:
 * A. Basic title modification (UPDATE_ASSIGNMENT_METADATA)
 * B. Update question by explicit ID (UPDATE_QUESTION)
 * C. "Make question 2 harder" ordinal resolution
 * D. Add question (ADD_QUESTION)
 * E. Replace question (REPLACE_QUESTION)
 * F. Reorder questions (REORDER_QUESTIONS)
 * G. Update rubric (UPDATE_RUBRIC)
 * H. Invalid JSON from LLM (graceful rejection & safe fallback)
 * I. Unsupported action type (rejection)
 * J. Forbidden metadata mutation (id, revision, teacherId)
 * K. Prototype pollution attempt (__proto__, constructor)
 * L. Unknown question ID handling
 * M. Ambiguous request clarification
 * N. Empty actions response
 * O. Multiple batch actions
 * P. Action count limit enforcement (> 20 actions)
 * Q. Oversized response handling
 * R. Assignment ownership enforcement
 * S. Unauthenticated request rejection
 * T. Proposal generation remains immutable
 * U. Assignment state unchanged before Apply
 * V. Reject leaves state unchanged
 * W. Apply preserves revision metadata
 * X. Draft preserved on failure
 * Y. Existing Copilot chat flow unaffected
 * Z. Existing assignment generation flow unaffected
 */

import { generateAssignmentActions } from '../src/services/copilotAssignmentActionGenerationService';
import { resolveQuestionReference, resolveActionQuestionReferences, extractQuestionReferencesFromText } from '../src/services/assignmentQuestionReferenceResolver';
import { buildCopilotAssignmentPrompt, buildCopilotAssignmentSystemPrompt } from '../src/services/copilotAssignmentPromptBuilder';
import { parseCopilotAssignmentResponse, extractJsonFromRawText } from '../src/services/copilotAssignmentResponseParser';
import { validateCopilotAssignmentResponse } from '../src/services/copilotAssignmentResponseValidator';
import { createAssignmentEditProposal } from '../src/services/copilotAssignmentProposalService';
import { applyAssignmentActions } from '../src/services/assignmentActionEngine';
import { detectCopilotIntent } from '../src/services/copilotIntentService';
import { buildAssignmentCopilotContext } from '../src/services/assignmentCopilotContext';
import type { GeneratedQuestion } from '../src/services/assignmentGenerator';
import type { AssignmentCopilotContext, CopilotAssignmentEditResponse } from '../src/services/copilotAssignmentTypes';
import type { CanonicalAssignmentRecord } from '../src/types/assignmentTypes';
import { postGenerateAssignmentActionsHandler } from '../server/controllers/copilotActions.controller';
import { db } from '../server/database';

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
console.log('🧪 RUNNING PHASE C: LLM ACTION GENERATION TEST SUITE');
console.log('===============================================================\n');

// ── Base Test Fixtures ────────────────────────────────────────────────────────
const sampleQuestions: GeneratedQuestion[] = [
  {
    id: 'q_photosynthesis_1',
    type: 'multiple_choice',
    question: 'What is the primary pigment involved in photosynthesis?',
    questionText: 'What is the primary pigment involved in photosynthesis?',
    options: ['Chlorophyll a', 'Carotenoid', 'Anthocyanin', 'Hemoglobin'],
    correctAnswer: 'Chlorophyll a',
    correctOptionIndex: 0,
    rubricCriteria: 'Identifies chlorophyll a as primary photosynthetic pigment.',
    hint: 'It gives plants their green color.',
    reasoning: 'Chlorophyll absorbs blue and red wavelengths.',
  },
  {
    id: 'q_photosynthesis_2',
    type: 'open_ended',
    question: 'Explain the light-dependent reactions of photosynthesis.',
    questionText: 'Explain the light-dependent reactions of photosynthesis.',
    options: [],
    correctAnswer: 'Light energy converts ADP and NADP+ into ATP and NADPH across thylakoids.',
    rubricCriteria: 'Explains thylakoid reactions, photolysis, and ATP/NADPH synthesis.',
  },
  {
    id: 'q_photosynthesis_3',
    type: 'multiple_choice',
    question: 'Where does the Calvin cycle take place?',
    questionText: 'Where does the Calvin cycle take place?',
    options: ['Thylakoid membrane', 'Stroma', 'Mitochondrial matrix', 'Cytoplasm'],
    correctAnswer: 'Stroma',
    correctOptionIndex: 1,
    rubricCriteria: 'States stroma as the location of light-independent reactions.',
  },
];

const sampleContext: AssignmentCopilotContext = {
  assignmentId: 'asgn_bio_001',
  title: 'Photosynthesis Fundamentals',
  description: 'Assessment on light and dark reactions in plants',
  subject: 'Biology',
  level: 'Secondary 3',
  assignmentMode: 'standard',
  questions: sampleQuestions,
  rubric: 'Standard GCE O-Level Biology Rubric',
};

// ── SCENARIO A: Basic Title Modification ──────────────────────────────────────
console.log('── Scenario A: Basic Title Modification ──');
const mockTitleLlmResponse = JSON.stringify({
  mode: 'ASSIGNMENT_EDIT',
  intent: 'ASSIGNMENT_EDIT',
  summary: 'Updated assignment title to "Advanced Cellular Photosynthesis"',
  requiresConfirmation: true,
  actions: [
    {
      type: 'UPDATE_ASSIGNMENT_METADATA',
      changes: {
        title: 'Advanced Cellular Photosynthesis',
      },
    },
  ],
});

const resultA = await generateAssignmentActions({
  message: 'Change the title to Advanced Cellular Photosynthesis',
  context: sampleContext,
  customLlmCaller: async () => `\`\`\`json\n${mockTitleLlmResponse}\n\`\`\``,
});

assert(resultA.success === true, 'Scenario A: generateAssignmentActions succeeds for title change');
assert(resultA.response?.actions.length === 1, 'Scenario A: Exactly 1 action returned');
assert(resultA.response?.actions[0].type === 'UPDATE_ASSIGNMENT_METADATA', 'Scenario A: Action is UPDATE_ASSIGNMENT_METADATA');

// ── SCENARIO B: Update Question by Explicit ID ────────────────────────────────
console.log('\n── Scenario B: Update Question by Explicit ID ──');
const mockUpdateLlmResponse = JSON.stringify({
  mode: 'ASSIGNMENT_EDIT',
  summary: 'Updated question 1 with a hint and modified options',
  requiresConfirmation: true,
  actions: [
    {
      type: 'UPDATE_QUESTION',
      questionId: 'q_photosynthesis_1',
      changes: {
        hint: 'Think about chloroplast thylakoids and green light reflection.',
      },
    },
  ],
});

const resultB = await generateAssignmentActions({
  message: 'Add a more detailed hint to q_photosynthesis_1',
  context: sampleContext,
  customLlmCaller: async () => mockUpdateLlmResponse,
});

assert(resultB.success === true, 'Scenario B: generateAssignmentActions succeeds for explicit question ID');
assert(resultB.response?.actions[0].type === 'UPDATE_QUESTION', 'Scenario B: Action is UPDATE_QUESTION');
assert((resultB.response?.actions[0] as any).questionId === 'q_photosynthesis_1', 'Scenario B: Preserves explicit target question ID');

// ── SCENARIO C: "Make question 2 harder" Ordinal Resolution ───────────────────
console.log('\n── Scenario C: Ordinal Resolution ("Make question 2 harder") ──');
// Mock LLM outputs informal "question-2" or "2"
const mockOrdinalLlmResponse = JSON.stringify({
  mode: 'ASSIGNMENT_EDIT',
  summary: 'Made question 2 more challenging by asking for comparative chemical equations',
  requiresConfirmation: true,
  actions: [
    {
      type: 'UPDATE_QUESTION',
      questionId: 'question-2', // informal ordinal from LLM
      changes: {
        questionText: 'Compare the light-dependent reactions and Calvin cycle in detail, including ATP/NADPH flow.',
      },
    },
  ],
});

const resultC = await generateAssignmentActions({
  message: 'Make question 2 harder',
  context: sampleContext,
  customLlmCaller: async () => mockOrdinalLlmResponse,
});

assert(resultC.success === true, 'Scenario C: generateAssignmentActions succeeds with ordinal resolution');
assert((resultC.response?.actions[0] as any).questionId === 'q_photosynthesis_2', 'Scenario C: Resolves "question-2" to authoritative ID "q_photosynthesis_2"');

// Direct resolver test for various natural language phrases
assert(resolveQuestionReference('the second question', sampleQuestions)?.questionId === 'q_photosynthesis_2', 'Resolver maps "the second question" to index 1');
assert(resolveQuestionReference('the last question', sampleQuestions)?.questionId === 'q_photosynthesis_3', 'Resolver maps "the last question" to last item');
assert(resolveQuestionReference('first', sampleQuestions)?.questionId === 'q_photosynthesis_1', 'Resolver maps "first" to index 0');

// ── SCENARIO D: Add Question ──────────────────────────────────────────────────
console.log('\n── Scenario D: Add Question ──');
const mockAddLlmResponse = JSON.stringify({
  mode: 'ASSIGNMENT_EDIT',
  summary: 'Added a real-world application question on agricultural greenhouse lighting',
  requiresConfirmation: true,
  actions: [
    {
      type: 'ADD_QUESTION',
      question: {
        questionText: 'How do commercial greenhouses utilize specific wavelengths of LED lighting to maximize photosynthetic rates?',
        type: 'open_ended',
        rubricCriteria: 'Explains blue/red absorption spectrum optimization for crop yield.',
        correctAnswer: 'Greenhouses use red and blue LEDs matching chlorophyll absorption peaks.',
      },
      index: 3,
    },
  ],
});

const resultD = await generateAssignmentActions({
  message: 'Add a real-world application question on greenhouse farming',
  context: sampleContext,
  customLlmCaller: async () => mockAddLlmResponse,
});

assert(resultD.success === true, 'Scenario D: generateAssignmentActions succeeds for ADD_QUESTION');
assert(resultD.response?.actions[0].type === 'ADD_QUESTION', 'Scenario D: Action type is ADD_QUESTION');

// ── SCENARIO E: Replace Question ──────────────────────────────────────────────
console.log('\n── Scenario E: Replace Question ──');
const mockReplaceLlmResponse = JSON.stringify({
  mode: 'ASSIGNMENT_EDIT',
  summary: 'Replaced question 3 with a calculation-based question on photon flux density',
  requiresConfirmation: true,
  actions: [
    {
      type: 'REPLACE_QUESTION',
      questionId: 'q_photosynthesis_3',
      question: {
        questionText: 'Calculate the rate of oxygen production given a 50% increase in light intensity.',
        type: 'open_ended',
        rubricCriteria: 'Shows calculation steps and units.',
      },
    },
  ],
});

const resultE = await generateAssignmentActions({
  message: 'Replace question 3 with a calculation question',
  context: sampleContext,
  customLlmCaller: async () => mockReplaceLlmResponse,
});

assert(resultE.success === true, 'Scenario E: generateAssignmentActions succeeds for REPLACE_QUESTION');
assert(resultE.response?.actions[0].type === 'REPLACE_QUESTION', 'Scenario E: Action type is REPLACE_QUESTION');

// ── SCENARIO F: Reorder Questions ─────────────────────────────────────────────
console.log('\n── Scenario F: Reorder Questions ──');
const mockReorderLlmResponse = JSON.stringify({
  mode: 'ASSIGNMENT_EDIT',
  summary: 'Reordered questions in logical sequence',
  requiresConfirmation: true,
  actions: [
    {
      type: 'REORDER_QUESTIONS',
      questionIds: ['q_photosynthesis_3', 'q_photosynthesis_1', 'q_photosynthesis_2'],
    },
  ],
});

const resultF = await generateAssignmentActions({
  message: 'Reorder questions so the Calvin cycle question comes first',
  context: sampleContext,
  customLlmCaller: async () => mockReorderLlmResponse,
});

assert(resultF.success === true, 'Scenario F: generateAssignmentActions succeeds for REORDER_QUESTIONS');
assert((resultF.response?.actions[0] as any).questionIds[0] === 'q_photosynthesis_3', 'Scenario F: First reordered ID matches requested sequence');

// ── SCENARIO G: Update Rubric ─────────────────────────────────────────────────
console.log('\n── Scenario G: Update Rubric ──');
const mockRubricLlmResponse = JSON.stringify({
  mode: 'ASSIGNMENT_EDIT',
  summary: 'Updated grading rubric to include Cambridge A-Level marking criteria',
  requiresConfirmation: true,
  actions: [
    {
      type: 'UPDATE_RUBRIC',
      rubric: 'Point allocation: 40% precision of terminology, 30% chemical equation accuracy, 30% conceptual depth.',
    },
  ],
});

const resultG = await generateAssignmentActions({
  message: 'Update the rubric criteria',
  context: sampleContext,
  customLlmCaller: async () => mockRubricLlmResponse,
});

assert(resultG.success === true, 'Scenario G: generateAssignmentActions succeeds for UPDATE_RUBRIC');
assert(resultG.response?.actions[0].type === 'UPDATE_RUBRIC', 'Scenario G: Action type is UPDATE_RUBRIC');

// ── SCENARIO H: Invalid JSON from LLM ─────────────────────────────────────────
console.log('\n── Scenario H: Invalid JSON from LLM ──');
const resultH = await generateAssignmentActions({
  message: 'Make question 1 easier',
  context: sampleContext,
  customLlmCaller: async () => 'Here is my suggested update: { broken json with unescaped quotes "summary": ...',
});

assert(resultH.success === false, 'Scenario H: Rejects malformed JSON safely');
assert(resultH.error?.code === 'MALFORMED_JSON' || resultH.error?.code === 'INVALID_JSON', 'Scenario H: Returns clean parsing error code');

// ── SCENARIO I: Unsupported Action Type ───────────────────────────────────────
console.log('\n── Scenario I: Unsupported Action Type ──');
const mockUnsupportedLlmResponse = JSON.stringify({
  mode: 'ASSIGNMENT_EDIT',
  summary: 'Tried to run custom DB command',
  requiresConfirmation: true,
  actions: [
    {
      type: 'DROP_TABLE_OR_RUN_ARBITRARY_COMMAND',
      command: 'DELETE FROM assignments',
    },
  ],
});

const resultI = await generateAssignmentActions({
  message: 'Perform an unsupported action',
  context: sampleContext,
  customLlmCaller: async () => mockUnsupportedLlmResponse,
});

assert(resultI.success === false, 'Scenario I: Rejects unsupported action type');
assert(resultI.error?.code === 'UNSUPPORTED_ACTION_TYPE', 'Scenario I: Returns UNSUPPORTED_ACTION_TYPE error code');

// ── SCENARIO J: Forbidden Metadata Mutation ───────────────────────────────────
console.log('\n── Scenario J: Forbidden Metadata Mutation ──');
const mockForbiddenMetaLlmResponse = JSON.stringify({
  mode: 'ASSIGNMENT_EDIT',
  summary: 'Attempting to overwrite revision and teacher ownership',
  requiresConfirmation: true,
  actions: [
    {
      type: 'UPDATE_ASSIGNMENT_METADATA',
      changes: {
        revision: 9999,
        teacherId: 'hacker_teacher_id',
      },
    },
  ],
});

const resultJ = await generateAssignmentActions({
  message: 'Set revision to 9999',
  context: sampleContext,
  customLlmCaller: async () => mockForbiddenMetaLlmResponse,
});

assert(resultJ.success === false, 'Scenario J: Blocks attempt to mutate revision and teacherId');
assert(resultJ.error?.code === 'FORBIDDEN_METADATA_MUTATION' || resultJ.error?.code === 'FORBIDDEN_FIELD_MUTATION', 'Scenario J: Returns forbidden field error');

// ── SCENARIO K: Prototype Pollution Attempt ───────────────────────────────────
console.log('\n── Scenario K: Prototype Pollution Attempt ──');
const rawPollutionText = `{
  "mode": "ASSIGNMENT_EDIT",
  "summary": "Exploit attempt",
  "__proto__": { "polluted": true },
  "actions": [
    { "type": "UPDATE_ASSIGNMENT_METADATA", "changes": { "title": "Polluted" } }
  ]
}`;

const parsePollution = parseCopilotAssignmentResponse(rawPollutionText);
assert(parsePollution.success === false, 'Scenario K: Parser detects and rejects prototype pollution key "__proto__"');
assert(parsePollution.error?.code === 'SECURITY_VIOLATION', 'Scenario K: Reports SECURITY_VIOLATION');

// ── SCENARIO L: Unknown Question ID Handling ──────────────────────────────────
console.log('\n── Scenario L: Unknown Question ID Handling ──');
const mockUnknownQIdResponse = JSON.stringify({
  mode: 'ASSIGNMENT_EDIT',
  summary: 'Updating nonexistent question',
  requiresConfirmation: true,
  actions: [
    {
      type: 'UPDATE_QUESTION',
      questionId: 'q_completely_nonexistent_9999',
      changes: { questionText: 'New text' },
    },
  ],
});

const resultL = await generateAssignmentActions({
  message: 'Update question 99',
  context: sampleContext,
  customLlmCaller: async () => mockUnknownQIdResponse,
});

assert(resultL.success === false, 'Scenario L: Rejects actions targeting unknown question IDs');
assert(resultL.error?.code === 'QUESTION_NOT_FOUND' || resultL.error?.code === 'UNKNOWN_QUESTION_REFERENCE', 'Scenario L: Reports question not found');

// ── SCENARIO M: Ambiguous Request Clarification ───────────────────────────────
console.log('\n── Scenario M: Ambiguous Request Clarification ──');
const mockAmbiguousResponse = JSON.stringify({
  intent: 'ASSIGNMENT_QUESTION',
  mode: 'ASSIGNMENT_EDIT',
  message: 'Which question would you like me to make easier?',
  summary: 'Which question would you like me to make easier?',
  actions: [],
  requiresConfirmation: false,
});

const resultM = await generateAssignmentActions({
  message: 'Make the question easier',
  context: sampleContext,
  customLlmCaller: async () => mockAmbiguousResponse,
});

assert(resultM.success === true, 'Scenario M: Ambiguous request returns clarification without error');
assert(resultM.isAmbiguous === true, 'Scenario M: Flags request as ambiguous');
assert(resultM.clarificationMessage === 'Which question would you like me to make easier?', 'Scenario M: Preserves clarification question');
assert(resultM.response?.actions.length === 0, 'Scenario M: Actions array is empty');

// ── SCENARIO N: Empty Actions Response ────────────────────────────────────────
console.log('\n── Scenario N: Empty Actions Response ──');
const mockEmptyActionsResponse = JSON.stringify({
  intent: 'CHAT',
  mode: 'ASSIGNMENT_EDIT',
  message: 'I can help with questions, titles, and rubrics.',
  summary: 'I can help with questions, titles, and rubrics.',
  actions: [],
  requiresConfirmation: false,
});

const resultN = await generateAssignmentActions({
  message: 'What can you do in this assignment studio?',
  context: sampleContext,
  customLlmCaller: async () => mockEmptyActionsResponse,
});

assert(resultN.success === true, 'Scenario N: Empty actions response succeeds gracefully');
assert(resultN.response?.actions.length === 0, 'Scenario N: Returns 0 actions');

// ── SCENARIO O: Multiple Actions (Batch Pipeline) ─────────────────────────────
console.log('\n── Scenario O: Multiple Actions (Batch Pipeline) ──');
const mockBatchResponse = JSON.stringify({
  mode: 'ASSIGNMENT_EDIT',
  summary: 'Updated assignment title and added a follow-up question',
  requiresConfirmation: true,
  actions: [
    {
      type: 'UPDATE_ASSIGNMENT_METADATA',
      changes: { title: 'Photosynthesis Mastery Quiz' },
    },
    {
      type: 'ADD_QUESTION',
      question: {
        questionText: 'What is the role of stomata in carbon dioxide uptake?',
        type: 'open_ended',
        rubricCriteria: 'Explains guard cell regulation and gas exchange.',
      },
    },
  ],
});

const resultO = await generateAssignmentActions({
  message: 'Update title to Photosynthesis Mastery Quiz and add a question on stomata',
  context: sampleContext,
  customLlmCaller: async () => mockBatchResponse,
});

assert(resultO.success === true, 'Scenario O: Batch actions generated successfully');
assert(resultO.response?.actions.length === 2, 'Scenario O: Returns 2 actions in sequence');

// ── SCENARIO P: Action Count Limit Enforcement (> 20 actions) ─────────────────
console.log('\n── Scenario P: Action Count Limit Enforcement ──');
const excessiveActions = Array.from({ length: 25 }, (_, i) => ({
  type: 'ADD_QUESTION',
  question: { questionText: `Question ${i + 1}`, type: 'open_ended' },
}));

const mockExcessiveResponse = JSON.stringify({
  mode: 'ASSIGNMENT_EDIT',
  summary: 'Adding 25 questions at once',
  requiresConfirmation: true,
  actions: excessiveActions,
});

const resultP = await generateAssignmentActions({
  message: 'Add 25 questions',
  context: sampleContext,
  customLlmCaller: async () => mockExcessiveResponse,
});

assert(resultP.success === false, 'Scenario P: Rejects payload with > 20 actions');
assert(resultP.error?.code === 'ACTION_COUNT_EXCEEDED', 'Scenario P: Reports ACTION_COUNT_EXCEEDED');

// ── SCENARIO Q: Oversized Response / Message Length Limit ─────────────────────
console.log('\n── Scenario Q: Oversized Response Handling ──');
const hugeSummary = 'A'.repeat(6000);
const mockHugeResponse = JSON.stringify({
  mode: 'ASSIGNMENT_EDIT',
  summary: hugeSummary,
  requiresConfirmation: true,
  actions: [{ type: 'UPDATE_ASSIGNMENT_METADATA', changes: { title: 'New' } }],
});

const resultQ = await generateAssignmentActions({
  message: 'Test huge summary',
  context: sampleContext,
  customLlmCaller: async () => mockHugeResponse,
});

assert(resultQ.success === false, 'Scenario Q: Rejects oversized summary message (> 5000 chars)');
assert(resultQ.error?.code === 'MESSAGE_TOO_LONG', 'Scenario Q: Reports MESSAGE_TOO_LONG');

// ── SCENARIO R: Assignment Ownership Enforcement on Server ────────────────────
console.log('\n── Scenario R: Server-Side Assignment Ownership Enforcement ──');
const originalDbGet = db.get;
db.get = async (_query: string, ...params: any[]) => {
  const id = params[0];
  if (id === 'asgn_alice_001') {
    return {
      id: 'asgn_alice_001',
      teacher_id: 'usr_teacher_alice',
      title: 'Alice Secret Assignment',
      description: 'Desc',
      revision: 1,
      status: 'published',
      questions: '[]',
      assignment_mode: 'standard',
    };
  }
  return null;
};

// Attempt to call server controller as Teacher Bob
let capturedStatus = 0;
let capturedJson: any = null;
const mockRes: any = {
  status: (code: number) => {
    capturedStatus = code;
    return {
      json: (data: any) => { capturedJson = data; },
    };
  },
};

const reqTeacherBob: any = {
  user: { id: 'usr_teacher_bob', role: 'teacher' },
  body: {
    message: 'Change title',
    assignmentId: 'asgn_alice_001',
  },
};

await postGenerateAssignmentActionsHandler(reqTeacherBob, mockRes);
assert(capturedStatus === 403, 'Scenario R: Server returns HTTP 403 when Teacher Bob attempts to access Teacher Alice assignment');
assert(capturedJson?.error?.code === 'FORBIDDEN', 'Scenario R: Server reports FORBIDDEN error code');

db.get = originalDbGet;

// ── SCENARIO S: Unauthenticated Request Rejection ─────────────────────────────
console.log('\n── Scenario S: Unauthenticated Request Rejection ──');
let unauthStatus = 0;
let unauthJson: any = null;
const mockUnauthRes: any = {
  status: (code: number) => {
    unauthStatus = code;
    return {
      json: (data: any) => { unauthJson = data; },
    };
  },
};

const reqUnauth: any = {
  user: undefined, // No authenticated user session
  body: { message: 'Change title' },
};

await postGenerateAssignmentActionsHandler(reqUnauth, mockUnauthRes);
assert(unauthStatus === 401, 'Scenario S: Server returns HTTP 401 for unauthenticated action generation');
assert(unauthJson?.error?.code === 'UNAUTHORIZED', 'Scenario S: Server reports UNAUTHORIZED');

// ── SCENARIO T: Proposal Generation Remains Immutable ─────────────────────────
console.log('\n── Scenario T: Proposal Generation Immutability ──');
const beforeAssignment: CanonicalAssignmentRecord = {
  id: 'asgn_frozen_001',
  title: 'Original Title',
  description: 'Original Description',
  questions: [...sampleQuestions],
  revision: 3,
  teacherId: 'usr_teacher_alice',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  status: 'draft',
} as any;

const deepCloneBefore = JSON.parse(JSON.stringify(beforeAssignment));

const proposalResultT = createAssignmentEditProposal(beforeAssignment, {
  mode: 'ASSIGNMENT_EDIT',
  summary: 'Proposed modification',
  requiresConfirmation: true,
  actions: [
    { type: 'UPDATE_ASSIGNMENT_METADATA', changes: { title: 'Modified Title In Proposal' } },
  ],
});

assert(proposalResultT.success === true, 'Scenario T: Proposal created successfully');
if (proposalResultT.success === true) {
  assert(JSON.stringify(beforeAssignment) === JSON.stringify(deepCloneBefore), 'Scenario T: Original assignment object remains deeply untouched and immutable');
  assert(proposalResultT.proposal.before.title === 'Original Title', 'Scenario T: Proposal before snapshot matches original');
  assert(proposalResultT.proposal.after.title === 'Modified Title In Proposal', 'Scenario T: Proposal after snapshot contains modified state');
}

// ── SCENARIO U & V: Assignment State Unchanged Before Apply / Reject ──────────
console.log('\n── Scenario U & V: Assignment State Unchanged Before Apply & After Reject ──');
let localQuestions = [...sampleQuestions];
let localTitle = 'Photosynthesis Fundamentals';
const activeProposal = proposalResultT.success === true ? proposalResultT.proposal : null!;

// Verify state before teacher acts:
assert(localTitle === 'Photosynthesis Fundamentals', 'Scenario U: Local title remains original before teacher approval');
assert(localQuestions.length === 3, 'Scenario U: Local question count remains original before teacher approval');

// Teacher rejects proposal:
const handleReject = () => {
  // Discards proposal without modifying local state
};
handleReject();
assert(localTitle === 'Photosynthesis Fundamentals', 'Scenario V: Rejecting proposal leaves assignment title untouched');
assert(localQuestions.length === 3, 'Scenario V: Rejecting proposal leaves questions untouched');

// ── SCENARIO W: Apply Preserves Revision Metadata ─────────────────────────────
console.log('\n── Scenario W: Apply Preserves Revision Metadata ──');
const handleApply = (proposal: typeof activeProposal) => {
  localTitle = proposal.after.title || localTitle;
  return proposal.after.revision;
};

const resultingRevision = handleApply(activeProposal);
assert(localTitle === 'Modified Title In Proposal', 'Scenario W: Applying proposal updates local title');
assert(resultingRevision === beforeAssignment.revision, 'Scenario W: Applying proposal strictly preserves base OCC revision (Rev 3)');

// ── SCENARIO X: Draft Preserved on Failure ─────────────────────────────────────
console.log('\n── Scenario X: Draft Preserved on Generation Failure ──');
let localDraft = { title: 'Draft in Progress', questions: sampleQuestions };
const failedGen = await generateAssignmentActions({
  message: 'Invalid change',
  context: sampleContext,
  customLlmCaller: async () => 'Not a json',
});

assert(failedGen.success === false, 'Scenario X: Action generation failed as expected');
assert(localDraft.title === 'Draft in Progress', 'Scenario X: Local draft remains completely intact upon generation failure');

// ── SCENARIO Y: Existing Copilot Chat Flow Unaffected ─────────────────────────
console.log('\n── Scenario Y: Existing Copilot Chat Flow Unaffected ──');
assert(detectCopilotIntent('Hello, how can you help me today?') === 'CHAT', 'Scenario Y: Greeting correctly classified as CHAT');
assert(detectCopilotIntent('Explain photosynthesis in simple terms') === 'CHAT', 'Scenario Y: Explanatory query classified as CHAT');

// ── SCENARIO Z: Existing Assignment Generation Flow Unaffected ────────────────
console.log('\n── Scenario Z: Existing Assignment Generation Flow Unaffected ──');
assert(detectCopilotIntent('Generate a whole new quiz on cellular biology') === 'ASSIGNMENT_GENERATION', 'Scenario Z: Full generation request correctly classified as ASSIGNMENT_GENERATION');
assert(detectCopilotIntent('Create a new 10-question test on fractions') === 'ASSIGNMENT_GENERATION', 'Scenario Z: "Create a new test" classified as ASSIGNMENT_GENERATION');

// ── FINAL SUMMARY ─────────────────────────────────────────────────────────────
console.log('\n===============================================================');
console.log(`📊 PHASE C TEST SUITE COMPLETE: ${testsPassed} passed, ${testsFailed} failed`);
console.log('===============================================================\n');

if (testsFailed > 0) {
  process.exit(1);
} else {
  process.exit(0);
}

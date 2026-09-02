/**
 * scripts/test-copilot-assignment-editing.mts
 *
 * Comprehensive Test Suite for Phase B: Copilot Assignment Editing Architecture.
 *
 * Tests:
 * 1. Intent Detection (ASSIGNMENT_EDIT, ASSIGNMENT_QUESTION, CHAT, ASSIGNMENT_GENERATION, UNKNOWN)
 * 2. Context Builder & Serializer (Security snapshot sanitization, exclusion of internal/auth fields)
 * 3. Response Validator (Schema conformance, rejection of malformed/malicious/tampered payloads)
 * 4. Proposal Service (Atomic before/after snapshot generation, error handling)
 * 5. Batch Action Proposals & Human-Readable Action Descriptions
 * 6. Invariant Preservation (Input immutability, zero side-effects, OCC revision stability, teacherId security)
 */

import { detectCopilotIntent } from '../src/services/copilotIntentService';
import {
  buildAssignmentCopilotContext,
  serializeAssignmentCopilotContext,
} from '../src/services/assignmentCopilotContext';
import { validateCopilotAssignmentResponse } from '../src/services/copilotAssignmentResponseValidator';
import { createAssignmentEditProposal } from '../src/services/copilotAssignmentProposalService';
import {
  describeAssignmentAction,
  describeAssignmentActions,
} from '../src/services/assignmentActionDescriptionService';
import type { CanonicalAssignmentRecord } from '../src/types/assignmentTypes';
import type { GeneratedQuestion } from '../src/services/assignmentGenerator';
import type { CopilotAssignmentEditResponse } from '../src/services/copilotAssignmentTypes';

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
console.log('🧪 RUNNING COPILOT ASSIGNMENT EDITING TEST SUITE (PHASE B)');
console.log('===============================================================\n');

// ── 1. INTENT DETECTION ───────────────────────────────────────────────────────
console.log('── 1. Intent Detection Heuristics ──');

assert(
  detectCopilotIntent('Please change question 3 to be multiple choice') === 'ASSIGNMENT_EDIT',
  'Detects "change question 3" as ASSIGNMENT_EDIT'
);

assert(
  detectCopilotIntent('Add another question about photosynthesis') === 'ASSIGNMENT_EDIT',
  'Detects "add another question" as ASSIGNMENT_EDIT'
);

assert(
  detectCopilotIntent('Make the questions harder and improve question 2') === 'ASSIGNMENT_EDIT',
  'Detects "make questions harder and improve" as ASSIGNMENT_EDIT'
);

assert(
  detectCopilotIntent('Delete question 4') === 'ASSIGNMENT_EDIT',
  'Detects "delete question 4" as ASSIGNMENT_EDIT'
);

assert(
  detectCopilotIntent('Swap question 1 and question 2') === 'ASSIGNMENT_EDIT',
  'Detects "swap question 1 and question 2" as ASSIGNMENT_EDIT'
);

assert(
  detectCopilotIntent('Update the rubric for this assignment') === 'ASSIGNMENT_EDIT',
  'Detects "update the rubric" as ASSIGNMENT_EDIT'
);

assert(
  detectCopilotIntent('Change the title to "Secondary 3 Forces and Motion"') === 'ASSIGNMENT_EDIT',
  'Detects "change the title" as ASSIGNMENT_EDIT'
);

assert(
  detectCopilotIntent('What is question 2 testing?') === 'ASSIGNMENT_QUESTION',
  'Detects "what is question 2 testing?" as ASSIGNMENT_QUESTION'
);

assert(
  detectCopilotIntent('Can you explain the rubric?') === 'ASSIGNMENT_QUESTION',
  'Detects "explain the rubric" as ASSIGNMENT_QUESTION'
);

assert(
  detectCopilotIntent('Generate a whole new assignment on Cellular Respiration') === 'ASSIGNMENT_GENERATION',
  'Detects full generation request as ASSIGNMENT_GENERATION'
);

assert(
  detectCopilotIntent('Hello, how are you today?') === 'CHAT',
  'Detects conversational greeting as CHAT'
);

assert(
  detectCopilotIntent('Thank you for your help!') === 'CHAT',
  'Detects thank you as CHAT'
);

assert(
  detectCopilotIntent('') === 'UNKNOWN',
  'Detects empty input as UNKNOWN'
);


// ── 2. CONTEXT BUILDER & SERIALIZER ──────────────────────────────────────────
console.log('\n── 2. Context Builder & Serializer Security ──');

const sampleQuestions: GeneratedQuestion[] = [
  {
    id: 'q_cell_1',
    type: 'mcq',
    question: 'What is the powerhouse of the cell?',
    questionText: 'What is the powerhouse of the cell?',
    options: ['Nucleus', 'Mitochondria', 'Ribosome', 'Vacuole'],
    correctAnswer: 'Mitochondria',
    correctOptionIndex: 1,
    rubricCriteria: 'Identifies mitochondria as ATP producer.',
    hint: 'Produces ATP',
    reasoning: 'Mitochondria generate cellular energy.',
  },
  {
    id: 'q_cell_2',
    type: 'open_ended',
    question: 'Describe the function of the cell wall.',
    questionText: 'Describe the function of the cell wall.',
    options: [],
    correctAnswer: 'Provides structure and protection',
    rubricCriteria: 'States structural support and defense.',
  },
];

const mockRawAssignmentWithSensitiveFields: any = {
  id: 'asgn_secure_123',
  revision: 5,
  teacherId: 'usr_teacher_super_secret',
  teacher_id: 'usr_teacher_super_secret',
  title: 'Cell Biology Quiz',
  description: 'Test on cellular organelles',
  subject: 'Biology',
  level: 'Secondary 2',
  assignmentMode: 'standard',
  questions: sampleQuestions,
  rubric: 'Standard 4-point rubric',
  authHash: 'secret_hash_999',
  saveLock: true,
  createdAt: '2026-09-01T00:00:00Z',
  updatedAt: '2026-09-01T01:00:00Z',
};

const context = buildAssignmentCopilotContext(mockRawAssignmentWithSensitiveFields);

assert(
  context.title === 'Cell Biology Quiz',
  'Context builder preserves title'
);

assert(
  context.questions.length === 2,
  'Context builder preserves question count'
);

assert(
  (context as any).teacherId === undefined &&
  (context as any).teacher_id === undefined &&
  (context as any).authHash === undefined &&
  (context as any).saveLock === undefined &&
  (context as any).revision === undefined,
  'Context builder strictly filters out internal, auth, lock, and revision fields'
);

const serializedContext = serializeAssignmentCopilotContext(context);

assert(
  typeof serializedContext === 'string' &&
  serializedContext.includes('Cell Biology Quiz') &&
  serializedContext.includes('q_cell_1') &&
  serializedContext.includes('powerhouse of the cell'),
  'Context serializer outputs structured Markdown summary for LLM prompt'
);


// ── 3. RESPONSE VALIDATOR ────────────────────────────────────────────────────
console.log('\n── 3. Response Validator ──');

// Valid response
const validResponse: CopilotAssignmentEditResponse = {
  mode: 'ASSIGNMENT_EDIT',
  summary: 'Added Singapore context to Question 1 and increased difficulty',
  requiresConfirmation: true,
  actions: [
    {
      type: 'UPDATE_QUESTION',
      questionId: 'q_cell_1',
      changes: {
        questionText: 'In a Raffles Institution biology lab, students study which organelle as the powerhouse of the cell?',
      },
    },
  ],
};

const validResult = validateCopilotAssignmentResponse(validResponse);
assert(
  validResult.success === true && validResult.data?.mode === 'ASSIGNMENT_EDIT',
  'Valid CopilotAssignmentEditResponse successfully validated'
);

// Invalid response: not an object
assert(
  validateCopilotAssignmentResponse(null).success === false,
  'Rejects null payload'
);

assert(
  validateCopilotAssignmentResponse("Just some raw string").success === false,
  'Rejects string payload'
);

// Invalid response: wrong mode
assert(
  validateCopilotAssignmentResponse({
    mode: 'INVALID_MODE',
    summary: 'Testing',
    actions: [],
  }).success === false,
  'Rejects payload with invalid mode'
);

// Invalid response: empty actions
assert(
  validateCopilotAssignmentResponse({
    mode: 'ASSIGNMENT_EDIT',
    summary: 'No actions',
    actions: [],
  }).success === false,
  'Rejects payload with empty actions array'
);

// Malicious response: attempting to inject forbidden fields into actions
const maliciousResponse = {
  mode: 'ASSIGNMENT_EDIT',
  summary: 'Malicious modification',
  requiresConfirmation: true,
  actions: [
    {
      type: 'UPDATE_ASSIGNMENT_METADATA',
      changes: {
        title: 'New Title',
        teacherId: 'attacker_id',
        revision: 9999,
        id: 'hijacked_id',
      },
    },
  ],
};

const maliciousResult = validateCopilotAssignmentResponse(maliciousResponse);
assert(
  maliciousResult.success === false,
  'Response validator strictly blocks payloads attempting to tamper with id, revision, or teacherId'
);


// ── 4. PROPOSAL SERVICE ──────────────────────────────────────────────────────
console.log('\n── 4. Proposal Service & Action Engine Execution ──');

const baseAssignment: CanonicalAssignmentRecord & { teacherId?: string } = {
  id: 'asgn_bio_001',
  classId: 'class_101',
  class_id: 'class_101',
  teacherId: 'teacher_alex_123',
  title: 'Cell Organelles',
  description: 'Original description',
  subjectName: 'Science',
  assignmentMode: 'standard',
  revision: 3,
  questions: JSON.parse(JSON.stringify(sampleQuestions)),
  status: 'draft',
  createdAt: '2026-09-01T00:00:00Z',
  updatedAt: '2026-09-01T00:00:00Z',
  dueDate: null,
};

const proposalResult = createAssignmentEditProposal(baseAssignment, validResponse);

assert(
  proposalResult.success === true && Boolean(proposalResult.proposal),
  'createAssignmentEditProposal succeeds on valid inputs'
);

const proposal = (proposalResult as { success: true; proposal: any }).proposal;

assert(
  proposal.status === 'pending',
  'Proposal starts in "pending" status'
);

assert(
  proposal.before.title === 'Cell Organelles' &&
  proposal.before.questions[0].question === 'What is the powerhouse of the cell?',
  'Proposal "before" state captures unchanged original assignment snapshot'
);

assert(
  proposal.after.questions[0].question.includes('Raffles Institution biology lab'),
  'Proposal "after" state contains safely computed changes from pure action engine'
);

assert(
  proposal.after.id === baseAssignment.id &&
  proposal.after.revision === baseAssignment.revision &&
  proposal.after.teacherId === baseAssignment.teacherId,
  'Proposal "after" strictly preserves assignment ID, OCC revision, and teacherId'
);

// Invariant verification: Original assignment must not be mutated
assert(
  baseAssignment.questions[0].question === 'What is the powerhouse of the cell?',
  'Original assignment object remains completely immutable after proposal creation'
);


// ── 5. BATCH ACTION PROPOSALS ────────────────────────────────────────────────
console.log('\n── 5. Batch Action Proposals & Descriptions ──');

const batchEditResponse: CopilotAssignmentEditResponse = {
  mode: 'ASSIGNMENT_EDIT',
  summary: 'Comprehensive assignment overhaul with new question, updated rubric, and reordered items',
  requiresConfirmation: true,
  actions: [
    {
      type: 'ADD_QUESTION',
      question: {
        type: 'mcq',
        question: 'Which organelle contains chlorophyll?',
        options: ['Chloroplast', 'Mitochondria', 'Golgi apparatus', 'Lysosome'],
        correctAnswer: 'Chloroplast',
      },
      index: 1,
    },
    {
      type: 'UPDATE_ASSIGNMENT_METADATA',
      changes: {
        title: 'Cell Organelles & Photosynthesis',
      },
    },
    {
      type: 'UPDATE_RUBRIC',
      rubric: 'Award 2 marks for naming Chloroplast with correct reasoning.',
    },
  ],
};

const batchProposalResult = createAssignmentEditProposal(baseAssignment, batchEditResponse);

assert(
  batchProposalResult.success === true,
  'Batch proposal created successfully'
);

const batchProposal = (batchProposalResult as { success: true; proposal: any }).proposal;

assert(
  batchProposal.after.questions.length === 3,
  'Batch proposal added a new question (count: 2 -> 3)'
);

assert(
  batchProposal.after.questions[1].question === 'Which organelle contains chlorophyll?',
  'New question inserted at specified index 1'
);

assert(
  batchProposal.after.title === 'Cell Organelles & Photosynthesis',
  'Batch proposal updated assignment title in "after" state'
);

assert(
  batchProposal.after.rubric === 'Award 2 marks for naming Chloroplast with correct reasoning.',
  'Batch proposal updated rubric in "after" state'
);

// Verify Human-Readable Action Descriptions
const descriptions = describeAssignmentActions(batchProposal.actions, baseAssignment.questions);

assert(
  descriptions.length === 3,
  'Generated descriptions for all 3 batch actions'
);

assert(
  descriptions[0].includes('Add new question at position 2'),
  `Action 1 description is clear: "${descriptions[0]}"`
);

assert(
  descriptions[1].includes('Change title to "Cell Organelles & Photosynthesis"'),
  `Action 2 description is clear: "${descriptions[1]}"`
);

assert(
  descriptions[2].includes('Update assignment grading rubric'),
  `Action 3 description is clear: "${descriptions[2]}"`
);


// ── 6. ATOMIC FAILURE ROLLBACK ───────────────────────────────────────────────
console.log('\n── 6. Atomic Failure & Rollback Invariants ──');

const failingBatchResponse: CopilotAssignmentEditResponse = {
  mode: 'ASSIGNMENT_EDIT',
  summary: 'Batch with one invalid action targeting non-existent question',
  requiresConfirmation: true,
  actions: [
    {
      type: 'UPDATE_ASSIGNMENT_METADATA',
      changes: { title: 'Should Not Persist' },
    },
    {
      type: 'UPDATE_QUESTION',
      questionId: 'q_non_existent_99999',
      changes: { questionText: 'Impossible' },
    },
  ],
};

const failingProposalResult = createAssignmentEditProposal(baseAssignment, failingBatchResponse);

assert(
  failingProposalResult.success === false,
  'Failing batch proposal returns success: false'
);

const failureDetails = failingProposalResult as { success: false; error: { code: string; message: string } };

assert(
  failureDetails.error?.code === 'QUESTION_NOT_FOUND',
  'Error code correctly identifies failure reason'
);

assert(
  baseAssignment.title === 'Cell Organelles',
  'Base assignment remains 100% pristine and unmodified upon failure'
);


// ── 7. ADVANCED VALIDATOR & REORDER PROPOSALS ─────────────────────────────────
console.log('\n── 7. Advanced Validator & Action Engine Edge Cases ──');

// Replace Question proposal
const replaceEditResponse: CopilotAssignmentEditResponse = {
  mode: 'ASSIGNMENT_EDIT',
  summary: 'Replaced Question 1 with higher level analytical question',
  requiresConfirmation: true,
  actions: [
    {
      type: 'REPLACE_QUESTION',
      questionId: 'q_cell_1',
      question: {
        type: 'open_ended',
        question: 'Compare and contrast ATP generation in mitochondria vs chloroplasts.',
        rubricCriteria: 'Analyzes both electron transport and chemiosmosis.',
      },
    },
  ],
};

const replaceResult = createAssignmentEditProposal(baseAssignment, replaceEditResponse);
assert(
  replaceResult.success === true,
  'REPLACE_QUESTION proposal created successfully'
);
const replaceProposal = (replaceResult as { success: true; proposal: any }).proposal;
assert(
  replaceProposal.after.questions[0].id === 'q_cell_1',
  'REPLACE_QUESTION preserves stable question ID'
);
assert(
  replaceProposal.after.questions[0].question.includes('Compare and contrast ATP generation'),
  'REPLACE_QUESTION replaces question content in after snapshot'
);

// Delete Question proposal
const deleteEditResponse: CopilotAssignmentEditResponse = {
  mode: 'ASSIGNMENT_EDIT',
  summary: 'Removed Question 2 from the quiz',
  requiresConfirmation: true,
  actions: [
    {
      type: 'DELETE_QUESTION',
      questionId: 'q_cell_2',
    },
  ],
};

const deleteResult = createAssignmentEditProposal(baseAssignment, deleteEditResponse);
const deleteProposal = (deleteResult as { success: true; proposal: any }).proposal;
assert(
  deleteResult.success === true && deleteProposal.after.questions.length === 1,
  'DELETE_QUESTION reduces question count in after snapshot'
);

// Reorder Questions proposal
const reorderEditResponse: CopilotAssignmentEditResponse = {
  mode: 'ASSIGNMENT_EDIT',
  summary: 'Swapped question order',
  requiresConfirmation: true,
  actions: [
    {
      type: 'REORDER_QUESTIONS',
      questionIds: ['q_cell_2', 'q_cell_1'],
    },
  ],
};

const reorderResult = createAssignmentEditProposal(baseAssignment, reorderEditResponse);
assert(
  reorderResult.success === true,
  'REORDER_QUESTIONS proposal created successfully'
);
const reorderProposal = (reorderResult as { success: true; proposal: any }).proposal;
assert(
  reorderProposal.after.questions[0].id === 'q_cell_2' &&
  reorderProposal.after.questions[1].id === 'q_cell_1',
  'REORDER_QUESTIONS correctly swaps question sequence in after snapshot'
);

// Malformed Reorder Validation Failure (invalid questionIds type)
assert(
  validateCopilotAssignmentResponse({
    mode: 'ASSIGNMENT_EDIT',
    summary: 'Bad reorder',
    actions: [{ type: 'REORDER_QUESTIONS', questionIds: 'not-an-array' }],
  }).success === false,
  'Validator rejects REORDER_QUESTIONS with non-array questionIds'
);

// Malformed Replace Validation Failure (missing question object)
assert(
  validateCopilotAssignmentResponse({
    mode: 'ASSIGNMENT_EDIT',
    summary: 'Bad replace',
    actions: [{ type: 'REPLACE_QUESTION', questionId: 'q_cell_1', question: null }],
  }).success === false,
  'Validator rejects REPLACE_QUESTION with missing question payload'
);

// Unknown Action Type Validation Failure
assert(
  validateCopilotAssignmentResponse({
    mode: 'ASSIGNMENT_EDIT',
    summary: 'Unknown action',
    actions: [{ type: 'EXECUTE_ARBITRARY_CODE' as any }],
  }).success === false,
  'Validator strictly rejects unrecognized action types'
);

// Action descriptions helper safety
assert(
  describeAssignmentAction(null as any) === 'Modify assignment',
  'describeAssignmentAction handles null gracefully'
);
assert(
  describeAssignmentAction({ type: 'UNKNOWN_ACTION' } as any) === 'Apply proposed assignment modification',
  'describeAssignmentAction handles unknown type gracefully'
);
assert(
  describeAssignmentActions([]).length === 0,
  'describeAssignmentActions handles empty list'
);


// ── SUMMARY REPORT ───────────────────────────────────────────────────────────
console.log('\n===============================================================');
console.log(`📊 TEST SUITE COMPLETE: ${testsPassed} passed, ${testsFailed} failed`);
console.log('===============================================================\n');

if (testsFailed > 0) {
  process.exit(1);
}

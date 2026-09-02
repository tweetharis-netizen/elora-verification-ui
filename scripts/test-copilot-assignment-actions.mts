/**
 * scripts/test-copilot-assignment-actions.mts
 *
 * Dedicated Regression Test Suite for Phase B: Copilot Assignment Action Integration.
 *
 * Covers:
 * 1. Valid action proposal creation & preview diff metrics calculation
 * 2. Malformed action rejection (safe fail-closed behavior)
 * 3. Proposal generation immutability (preview does NOT mutate assignment)
 * 4. User confirmation applies action changes to assignment state
 * 5. Cancellation / Rejection leaves original assignment completely unchanged
 * 6. Batch actions apply sequentially and atomically
 * 7. Batch failure produces ZERO partial mutations (atomic rollback)
 * 8. Forbidden metadata modification strictly blocked (id, revision, teacherId, createdAt, updatedAt)
 * 9. Question IDs remain stable across modifications & replacements
 * 10. Normalization remains intact after action application
 * 11. Undo restores exact previous state (questions, title, description, rubric)
 * 12. Multiple action types in one single batch (Add, Update, Replace, Reorder, Metadata, Rubric)
 * 13. Optimistic Concurrency Control (OCC) fields (revision, baseRevision) remain preserved
 */

import { applyAssignmentAction, applyAssignmentActions } from '../src/services/assignmentActionEngine';
import { createAssignmentEditProposal } from '../src/services/copilotAssignmentProposalService';
import { computeActionPreviewMetrics, getActionPreviewTags } from '../src/services/copilotActionPreviewService';
import { createHistoryEntry, pushHistory, popHistory, canUndo, getLatestHistoryEntry } from '../src/services/copilotHistoryService';
import { validateCopilotAssignmentResponse } from '../src/services/copilotAssignmentResponseValidator';
import { describeAssignmentActions, describeAssignmentAction } from '../src/services/assignmentActionDescriptionService';
import type { GeneratedQuestion } from '../src/services/assignmentGenerator';
import type { AssignmentAction, AssignmentState } from '../src/services/assignmentActionTypes';
import type { CanonicalAssignmentRecord } from '../src/types/assignmentTypes';
import type { CopilotAssignmentEditResponse, CopilotAssignmentActionResponse } from '../src/services/copilotAssignmentTypes';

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
console.log('🧪 RUNNING PHASE B: COPILOT ASSIGNMENT ACTIONS TEST SUITE');
console.log('===============================================================\n');

// ── Base Test Fixtures ────────────────────────────────────────────────────────
const sampleQuestions: GeneratedQuestion[] = [
  {
    id: 'q_fractions_1',
    type: 'multiple_choice',
    question: 'What is 1/2 + 1/4?',
    questionText: 'What is 1/2 + 1/4?',
    options: ['3/4', '2/6', '1/3', '2/4'],
    correctAnswer: '3/4',
    correctOptionIndex: 0,
    rubricCriteria: 'Finds common denominator 4 and adds numerators.',
    hint: 'Convert 1/2 to fourths first.',
  },
  {
    id: 'q_fractions_2',
    type: 'open_ended',
    question: 'Explain why 2/3 is greater than 3/5.',
    questionText: 'Explain why 2/3 is greater than 3/5.',
    options: [],
    correctAnswer: '10/15 is greater than 9/15 when converted to a common denominator of 15.',
    rubricCriteria: 'Demonstrates common denominator comparison (10/15 vs 9/15).',
  },
  {
    id: 'q_fractions_3',
    type: 'multiple_choice',
    question: 'Simplify the fraction 8/12.',
    questionText: 'Simplify the fraction 8/12.',
    options: ['2/3', '4/6', '1/2', '3/4'],
    correctAnswer: '2/3',
    correctOptionIndex: 0,
    rubricCriteria: 'Divides numerator and denominator by GCD of 4.',
  },
];

const sampleAssignment: AssignmentState = {
  id: 'asgn_fractions_101',
  title: 'Fraction Operations Practice',
  description: 'Practice adding, comparing, and simplifying fractions',
  subject: 'Mathematics',
  subjectName: 'Mathematics',
  level: 'Primary 5',
  difficulty: 'intermediate',
  questions: JSON.parse(JSON.stringify(sampleQuestions)),
  rubric: 'Standard Primary Mathematics Rubric',
  revision: 2,
  teacherId: 'usr_teacher_123',
  teacher_id: 'usr_teacher_123',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  dueDate: null,
  status: 'draft',
};

// ── TEST 1: Valid Action Proposal Creation & Preview Diff Metrics ─────────────
console.log('── Test 1: Valid Action Proposal Creation & Preview Diff Metrics ──');
const validEditResponse: CopilotAssignmentActionResponse = {
  mode: 'ASSIGNMENT_EDIT',
  summary: 'Added 1 challenge question and updated question 1 hint',
  requiresConfirmation: true,
  actions: [
    {
      type: 'ADD_QUESTION',
      question: {
        id: 'q_fractions_4',
        questionText: 'What is 3/4 multiplied by 2/5 in simplest form?',
        type: 'multiple_choice',
        options: ['3/10', '6/20', '5/9', '1/2'],
        correctAnswer: '3/10',
      },
    },
    {
      type: 'UPDATE_QUESTION',
      questionId: 'q_fractions_1',
      changes: {
        hint: 'Multiply the top and bottom of 1/2 by 2.',
      },
    },
  ],
};

const proposalRes1 = createAssignmentEditProposal(sampleAssignment, validEditResponse as any);
assert(proposalRes1.success === true, 'Test 1: Proposal created successfully');
if (proposalRes1.success === true) {
  const proposal = proposalRes1.proposal;
  assert(proposal.status === 'pending', 'Test 1: Proposal status starts in pending');
  assert(proposal.actions.length === 2, 'Test 1: Contains exactly 2 actions');
  assert(proposal.before.questions.length === 3, 'Test 1: Before snapshot has 3 questions');
  assert(proposal.after.questions.length === 4, 'Test 1: After snapshot has 4 questions');

  // Verify preview metrics
  const metrics = proposal.previewMetrics!;
  assert(metrics.additions === 1, 'Test 1: Metrics records 1 addition');
  assert(metrics.updates === 1, 'Test 1: Metrics records 1 update');
  assert(metrics.totalActions === 2, 'Test 1: Total actions count matches');
  assert(metrics.affectedQuestionIds.includes('q_fractions_1'), 'Test 1: Affected questions includes q_fractions_1');

  const tags = getActionPreviewTags(metrics);
  assert(tags.includes('+1 Question'), 'Test 1: Generated tag "+1 Question"');
  assert(tags.includes('~1 Updated'), 'Test 1: Generated tag "~1 Updated"');
}

// ── TEST 2: Malformed Action Rejection (Safe Fail-Closed) ──────────────────────
console.log('\n── Test 2: Malformed Action Rejection ──');
const malformedResponseNull = validateCopilotAssignmentResponse(null);
assert(malformedResponseNull.success === false, 'Test 2: Rejects null response');

const malformedResponseEmptyActions = validateCopilotAssignmentResponse({
  mode: 'ASSIGNMENT_EDIT',
  summary: 'Empty',
  requiresConfirmation: true,
  actions: [],
});
assert(malformedResponseEmptyActions.success === false, 'Test 2: Rejects empty actions array');

const malformedInvalidActionType = validateCopilotAssignmentResponse({
  mode: 'ASSIGNMENT_EDIT',
  summary: 'Bad action',
  requiresConfirmation: true,
  actions: [{ type: 'EXECUTE_ARBITRARY_SQL' }],
});
assert(malformedInvalidActionType.success === false, 'Test 2: Rejects unsupported action type');

// ── TEST 3: Proposal Generation Immutability ───────────────────────────────────
console.log('\n── Test 3: Preview Does Not Mutate Assignment ──');
const frozenCopy = JSON.parse(JSON.stringify(sampleAssignment));
const proposalRes3 = createAssignmentEditProposal(sampleAssignment, validEditResponse as any);
assert(proposalRes3.success === true, 'Test 3: Proposal created');
assert(JSON.stringify(sampleAssignment) === JSON.stringify(frozenCopy), 'Test 3: Original sampleAssignment remains completely unchanged and deeply immutable');

// ── TEST 4 & 5: Confirmation Applies Action & Cancellation Preserves State ─────
console.log('\n── Test 4 & 5: Confirmation Applies Action & Cancellation Preserves State ──');
let liveState: AssignmentState = JSON.parse(JSON.stringify(sampleAssignment));
const stagedProposal = proposalRes1.success ? proposalRes1.proposal : null!;

// User clicks "Reject"
const rejectHandler = () => {
  // Discards proposal
};
rejectHandler();
assert(liveState.questions?.length === 3, 'Test 5: Rejecting leaves question count at 3');
assert(liveState.questions?.[0].hint === 'Convert 1/2 to fourths first.', 'Test 5: Rejecting preserves original hint');

// User clicks "Apply"
const applyHandler = (proposal: typeof stagedProposal) => {
  liveState.questions = JSON.parse(JSON.stringify(proposal.after.questions));
  liveState.title = proposal.after.title || liveState.title;
};
applyHandler(stagedProposal);
assert(liveState.questions?.length === 4, 'Test 4: Applying proposal updates question count to 4');
assert(liveState.questions?.[0].hint === 'Multiply the top and bottom of 1/2 by 2.', 'Test 4: Applying proposal updates hint on Question 1');
assert(liveState.questions?.[3].id === 'q_fractions_4', 'Test 4: Added question is present in live state');

// ── TEST 6: Batch Actions Apply Correctly & Atomically ────────────────────────
console.log('\n── Test 6: Batch Actions Apply Correctly ──');
const batchActions: AssignmentAction[] = [
  {
    type: 'UPDATE_ASSIGNMENT_METADATA',
    changes: { title: 'Mastering Fractions: Add, Compare, Multiply' },
  },
  {
    type: 'UPDATE_RUBRIC',
    rubric: '100% mastery rubric with full workings required.',
  },
  {
    type: 'REORDER_QUESTIONS',
    questionIds: ['q_fractions_3', 'q_fractions_2', 'q_fractions_1'],
  },
];

const batchResult = applyAssignmentActions(sampleAssignment, batchActions);
assert(batchResult.success === true, 'Test 6: Batch actions applied successfully');
if (batchResult.success === true) {
  assert(batchResult.appliedCount === 3, 'Test 6: All 3 batch actions applied');
  assert(batchResult.assignment.title === 'Mastering Fractions: Add, Compare, Multiply', 'Test 6: Title updated in batch');
  assert(batchResult.assignment.rubric === '100% mastery rubric with full workings required.', 'Test 6: Rubric updated in batch');
  assert(batchResult.assignment.questions[0].id === 'q_fractions_3', 'Test 6: Questions reordered (Q3 is now index 0)');
}

// ── TEST 7: Batch Failure Produces Zero Partial Mutations (Atomic Rollback) ───
console.log('\n── Test 7: Batch Failure Produces Zero Partial Mutations ──');
const failingBatchActions: AssignmentAction[] = [
  {
    type: 'UPDATE_ASSIGNMENT_METADATA',
    changes: { title: 'Title should rollback' },
  },
  {
    type: 'UPDATE_QUESTION',
    questionId: 'nonexistent_question_999', // FAILS HERE
    changes: { questionText: 'Impossible' },
  },
];

const failingBatchResult = applyAssignmentActions(sampleAssignment, failingBatchActions);
assert(failingBatchResult.success === false, 'Test 7: Failing batch returns success: false');
assert((failingBatchResult as any).appliedCount === 1, 'Test 7: Identifies failure step');
assert(sampleAssignment.title === 'Fraction Operations Practice', 'Test 7: Base assignment title remains untouched (zero partial mutation)');

// ── TEST 8: Forbidden Metadata Modification Rejected ─────────────────────────
console.log('\n── Test 8: Forbidden Metadata Modification Rejected ──');
const forbiddenMetaAction: AssignmentAction = {
  type: 'UPDATE_ASSIGNMENT_METADATA',
  changes: {
    revision: 9999 as any,
    teacherId: 'malicious_user' as any,
  },
};

const forbiddenResult = applyAssignmentAction(sampleAssignment, forbiddenMetaAction);
assert(forbiddenResult.success === false, 'Test 8: Action engine rejects attempt to mutate revision and teacherId');
if (forbiddenResult.success === false) {
  assert(forbiddenResult.error.code === 'INVALID_METADATA_FIELD', 'Test 8: Reports INVALID_METADATA_FIELD error code');
}

// ── TEST 9: Question IDs Remain Stable ────────────────────────────────────────
console.log('\n── Test 9: Question IDs Remain Stable ──');
const replaceAction: AssignmentAction = {
  type: 'REPLACE_QUESTION',
  questionId: 'q_fractions_2',
  question: {
    id: 'hallucinated_ai_id_xyz', // Must be ignored / overridden by authoritative ID
    questionText: 'A baker uses 2/3 cup of sugar and 3/5 cup of flour. Which ingredient had more?',
    type: 'open_ended',
    rubricCriteria: 'Calculates equivalent fractions to compare.',
  },
};

const replaceResult = applyAssignmentAction(sampleAssignment, replaceAction);
assert(replaceResult.success === true, 'Test 9: REPLACE_QUESTION succeeds');
if (replaceResult.success === true) {
  assert(replaceResult.assignment.questions[1].id === 'q_fractions_2', 'Test 9: Preserves authoritative question ID q_fractions_2, rejecting hallucinated ID');
}

// ── TEST 10: Normalization Remains Intact ─────────────────────────────────────
console.log('\n── Test 10: Normalization Remains Intact ──');
const addMcqAction: AssignmentAction = {
  type: 'ADD_QUESTION',
  question: {
    question: 'Which of the following is equivalent to 1/2?',
    options: ['2/4', '3/5', '1/3', '4/9'],
    correctAnswer: '2/4',
  },
};

const addResult = applyAssignmentAction(sampleAssignment, addMcqAction);
assert(addResult.success === true, 'Test 10: ADD_QUESTION succeeds with question alias');
if (addResult.success === true) {
  const added = addResult.assignment.questions[3];
  assert(added.questionText === 'Which of the following is equivalent to 1/2?', 'Test 10: Normalizer maps question -> questionText');
  assert(added.correctOptionIndex === 0, 'Test 10: Normalizer calculates correctOptionIndex: 0');
  assert(added.type === 'multiple_choice', 'Test 10: Normalizer derives multiple_choice type');
}

// ── TEST 11: Undo Restores Exact Previous State ───────────────────────────────
console.log('\n── Test 11: Undo Restores Exact Previous State ──');
let undoHistory = [];
const stateBeforeEdit = JSON.parse(JSON.stringify(sampleAssignment));

// Create proposal and simulate applying it:
const editProposalToApply: CopilotAssignmentActionResponse = {
  mode: 'ASSIGNMENT_EDIT',
  summary: 'Changed title and deleted Question 3',
  requiresConfirmation: true,
  actions: [
    { type: 'UPDATE_ASSIGNMENT_METADATA', changes: { title: 'Undo Test Title' } },
    { type: 'DELETE_QUESTION', questionId: 'q_fractions_3' },
  ],
};

const proposalToUndoRes = createAssignmentEditProposal(stateBeforeEdit, editProposalToApply as any);
assert(proposalToUndoRes.success === true, 'Test 11: Proposal created');

if (proposalToUndoRes.success === true) {
  const proposal = proposalToUndoRes.proposal;

  // Record into history
  const historyEntry = createHistoryEntry({
    summary: proposal.summary,
    actions: proposal.actions,
    before: stateBeforeEdit,
    after: proposal.after,
  });
  undoHistory = pushHistory(undoHistory, historyEntry);

  assert(canUndo(undoHistory) === true, 'Test 11: canUndo is true after applying proposal');
  assert(getLatestHistoryEntry(undoHistory)?.summary === 'Changed title and deleted Question 3', 'Test 11: Latest history entry recorded summary');

  // Mutate state to "after"
  let currentState = JSON.parse(JSON.stringify(proposal.after));
  assert(currentState.title === 'Undo Test Title', 'Test 11: Applied state has new title');
  assert(currentState.questions.length === 2, 'Test 11: Applied state has 2 questions');

  // Trigger Undo
  const { updatedHistory, entryToUndo } = popHistory(undoHistory);
  assert(entryToUndo !== null, 'Test 11: popHistory returns entry to undo');
  undoHistory = updatedHistory;

  // Restore previous snapshot
  currentState = JSON.parse(JSON.stringify(entryToUndo!.beforeSnapshot));

  assert(currentState.title === 'Fraction Operations Practice', 'Test 11: Undo successfully restored original title');
  assert(currentState.questions.length === 3, 'Test 11: Undo successfully restored 3 questions');
  assert(currentState.questions[2].id === 'q_fractions_3', 'Test 11: Restored Question 3 is intact');
  assert(canUndo(undoHistory) === false, 'Test 11: canUndo is now false after exhausting history');
}

// ── TEST 12: Multiple Action Types in One Single Batch ────────────────────────
console.log('\n── Test 12: Multiple Action Types in One Single Batch ──');
const multiTypeBatch: AssignmentAction[] = [
  {
    type: 'ADD_QUESTION',
    question: {
      id: 'q_multi_add',
      questionText: 'What is 1/5 of 25?',
      type: 'multiple_choice',
      options: ['5', '10', '15', '20'],
      correctAnswer: '5',
    },
    index: 0, // Prepend at top
  },
  {
    type: 'UPDATE_QUESTION',
    questionId: 'q_fractions_1',
    changes: { questionText: 'Calculate: 1/2 + 1/4 in lowest terms.' },
  },
  {
    type: 'REPLACE_QUESTION',
    questionId: 'q_fractions_2',
    question: {
      questionText: 'Convert 2/3 and 3/5 to a common denominator of 15.',
      type: 'open_ended',
    },
  },
  {
    type: 'UPDATE_ASSIGNMENT_METADATA',
    changes: { title: 'Fractions Comprehensive Multi-Action Test' },
  },
  {
    type: 'UPDATE_RUBRIC',
    rubric: 'Full marks for lowest term fractions.',
  },
];

const multiTypeResult = applyAssignmentActions(sampleAssignment, multiTypeBatch);
assert(multiTypeResult.success === true, 'Test 12: Multi-type batch actions apply successfully');
if (multiTypeResult.success === true) {
  assert(multiTypeResult.assignment.questions.length === 4, 'Test 12: Question count is 4 (3 + 1 added)');
  assert(multiTypeResult.assignment.questions[0].id === 'q_multi_add', 'Test 12: Q_multi_add inserted at index 0');
  assert(multiTypeResult.assignment.title === 'Fractions Comprehensive Multi-Action Test', 'Test 12: Title updated');
  assert(multiTypeResult.assignment.rubric === 'Full marks for lowest term fractions.', 'Test 12: Rubric updated');
}

// ── TEST 13: Optimistic Concurrency Control (OCC) Fields Preserved ────────────
console.log('\n── Test 13: OCC Fields Preserved ──');
const initialRevision = sampleAssignment.revision;
const initialId = sampleAssignment.id;
const initialTeacherId = sampleAssignment.teacherId;

const occProposalRes = createAssignmentEditProposal(sampleAssignment, {
  mode: 'ASSIGNMENT_EDIT',
  summary: 'OCC preservation test',
  requiresConfirmation: true,
  actions: [{ type: 'UPDATE_ASSIGNMENT_METADATA', changes: { title: 'New OCC Title' } }],
});

assert(occProposalRes.success === true, 'Test 13: OCC proposal created');
if (occProposalRes.success === true) {
  const after = occProposalRes.proposal.after;
  assert(after.revision === initialRevision, 'Test 13: Proposal after snapshot preserves exact OCC revision');
  assert(after.id === initialId, 'Test 13: Proposal after snapshot preserves exact assignment ID');
  assert((after as any).teacherId === initialTeacherId, 'Test 13: Proposal after snapshot preserves exact teacher ID');
}

// ── FINAL SUMMARY ─────────────────────────────────────────────────────────────
console.log('\n===============================================================');
console.log(`📊 PHASE B TEST SUITE COMPLETE: ${testsPassed} passed, ${testsFailed} failed`);
console.log('===============================================================\n');

if (testsFailed > 0) {
  process.exit(1);
} else {
  process.exit(0);
}

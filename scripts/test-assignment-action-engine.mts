/**
 * scripts/test-assignment-action-engine.mts
 *
 * Dedicated test and verification suite for Phase A: Assignment Action Engine.
 * Tests pure deterministic action execution, stable ID preservation,
 * question normalization integration, immutability, error handling,
 * and OCC/metadata safety invariants.
 */

import {
  applyAssignmentAction,
  applyAssignmentActions,
} from '../src/services/assignmentActionEngine.js';
import type {
  AssignmentAction,
  AssignmentState,
} from '../src/services/assignmentActionTypes.js';

let passed = 0;
let failed = 0;

function testAssert(condition: boolean, msg: string) {
  if (!condition) {
    console.error(`  ❌ FAILED: ${msg}`);
    failed++;
    throw new Error(msg);
  } else {
    console.log(`  ✓ ${msg}`);
    passed++;
  }
}

console.log('🧪 =======================================================');
console.log('   ASSIGNMENT ACTION ENGINE REGRESSION & AUDIT SUITE');
console.log('=======================================================\n');

function createSampleAssignment(): AssignmentState {
  return {
    id: 'asg-root-100',
    title: 'Photosynthesis Fundamentals',
    description: 'Explore the biochemical stages of photosynthesis.',
    subject: 'Biology',
    subjectName: 'Biology',
    level: 'Grade 10',
    difficulty: 'Intermediate',
    dueDate: '2026-10-15T23:59:59Z',
    revision: 3,
    teacherId: 'teacher-auth-999',
    teacher_id: 'teacher-auth-999',
    createdAt: '2026-09-01T00:00:00Z',
    updatedAt: '2026-09-01T12:00:00Z',
    rubric: 'Standard scientific inquiry rubric.',
    rubricCriteria: 'Standard scientific inquiry rubric.',
    questions: [
      {
        id: 'q-photo-1',
        questionText: 'What is the primary photosynthetic pigment?',
        question: 'What is the primary photosynthetic pigment?',
        type: 'multiple_choice',
        options: ['Chlorophyll a', 'Carotenoid', 'Anthocyanin', 'Xanthophyll'],
        correctOptionIndex: 0,
        correctAnswer: 'Chlorophyll a',
        rubricCriteria: 'Identifies chlorophyll a.',
        hint: 'It absorbs blue and red wavelengths.',
        reasoning: 'Chlorophyll a is the principal pigment in oxygenic phototrophs.',
      },
      {
        id: 'q-photo-2',
        questionText: 'Where does the Calvin cycle take place?',
        question: 'Where does the Calvin cycle take place?',
        type: 'multiple_choice',
        options: ['Thylakoid membrane', 'Stroma', 'Outer membrane', 'Mitochondrial matrix'],
        correctOptionIndex: 1,
        correctAnswer: 'Stroma',
        rubricCriteria: 'Identifies stroma as the site.',
        hint: 'Fluid surrounding thylakoids.',
        reasoning: 'The stroma contains the enzymes needed for carbon fixation.',
      },
    ],
  };
}

// ── Scenario 1: ADD_QUESTION ──────────────────────────────────────────────────
console.log('📋 Scenario 1: ADD_QUESTION');
{
  const initial = createSampleAssignment();
  const initialClone = JSON.parse(JSON.stringify(initial));

  // 1.1 Add valid question with ID
  const action1: AssignmentAction = {
    type: 'ADD_QUESTION',
    question: {
      id: 'q-photo-3',
      questionText: 'What gas is released as a byproduct during light reactions?',
      options: ['Carbon Dioxide', 'Oxygen', 'Nitrogen', 'Methane'],
      correctAnswer: 'Oxygen',
    },
  };
  const res1 = applyAssignmentAction(initial, action1);
  testAssert(res1.success === true, 'ADD_QUESTION succeeds with valid payload');
  if (res1.success) {
    testAssert(res1.assignment.questions?.length === 3, 'Question count increments from 2 to 3');
    testAssert(res1.assignment.questions?.[2].id === 'q-photo-3', 'Preserves provided question ID');
    testAssert(res1.assignment.questions?.[2].correctOptionIndex === 1, 'Normalizer correctly calculates correctOptionIndex');
    testAssert(res1.assignment.questions?.[2].type === 'multiple_choice', 'Normalizer infers multiple_choice');
    testAssert(res1.changedQuestionIds?.[0] === 'q-photo-3', 'Returns changedQuestionIds containing new question ID');
  }

  // 1.2 Add question lacking ID -> auto-generates stable ID
  const action2: AssignmentAction = {
    type: 'ADD_QUESTION',
    question: {
      questionText: 'Explain the role of ATP synthase.',
      options: [],
    },
  };
  const res2 = applyAssignmentAction(initial, action2);
  testAssert(res2.success === true, 'ADD_QUESTION succeeds when question lacks ID');
  if (res2.success) {
    const addedQ = res2.assignment.questions?.[2];
    testAssert(typeof addedQ?.id === 'string' && addedQ.id.length > 0, 'Auto-generates non-empty stable ID');
    testAssert(addedQ?.id !== 'q-photo-1' && addedQ?.id !== 'q-photo-2', 'Generated ID does not collide with existing questions');
    testAssert(addedQ?.type === 'open_ended', 'Normalizer sets open_ended for empty options');
  }

  // 1.3 Collision avoidance: adding question with colliding ID assigns new safe ID
  const action3: AssignmentAction = {
    type: 'ADD_QUESTION',
    question: {
      id: 'q-photo-1', // duplicate of existing Q1 ID!
      questionText: 'Colliding ID question',
      options: ['A', 'B'],
    },
  };
  const res3 = applyAssignmentAction(initial, action3);
  testAssert(res3.success === true, 'ADD_QUESTION resolves ID collision safely');
  if (res3.success) {
    const q1 = res3.assignment.questions?.[0];
    const q3 = res3.assignment.questions?.[2];
    testAssert(q1?.id === 'q-photo-1', 'Original Q1 ID is preserved');
    testAssert(q3?.id !== 'q-photo-1', 'Colliding new question was allocated a distinct ID');
    testAssert(typeof q3?.id === 'string' && q3.id.length > 0, 'New question has valid ID');
  }

  // 1.4 Insertion at specific index
  const action4: AssignmentAction = {
    type: 'ADD_QUESTION',
    question: {
      id: 'q-photo-middle',
      questionText: 'Inserted at index 1',
      options: ['Yes', 'No'],
    },
    index: 1,
  };
  const res4 = applyAssignmentAction(initial, action4);
  testAssert(res4.success === true, 'ADD_QUESTION supports insertion at index');
  if (res4.success) {
    testAssert(res4.assignment.questions?.[1].id === 'q-photo-middle', 'Inserted at exact index 1');
    testAssert(res4.assignment.questions?.[0].id === 'q-photo-1', 'Q0 remains at index 0');
    testAssert(res4.assignment.questions?.[2].id === 'q-photo-2', 'Q1 shifted to index 2');
  }

  // 1.5 Out of bounds index safely appends
  const action5: AssignmentAction = {
    type: 'ADD_QUESTION',
    question: {
      id: 'q-photo-end',
      questionText: 'Appended with invalid index 999',
      options: ['A', 'B'],
    },
    index: 999,
  };
  const res5 = applyAssignmentAction(initial, action5);
  testAssert(res5.success === true, 'ADD_QUESTION handles out-of-bounds index safely');
  if (res5.success) {
    testAssert(res5.assignment.questions?.[2].id === 'q-photo-end', 'Appends to end of array when index is out of bounds');
  }

  // Verify input immutability
  testAssert(JSON.stringify(initial) === JSON.stringify(initialClone), 'Original assignment is deeply untouched');
}

// ── Scenario 2: UPDATE_QUESTION ───────────────────────────────────────────────
console.log('\n📋 Scenario 2: UPDATE_QUESTION');
{
  const initial = createSampleAssignment();
  const initialClone = JSON.parse(JSON.stringify(initial));

  // 2.1 Valid update of question text and hint
  const action1: AssignmentAction = {
    type: 'UPDATE_QUESTION',
    questionId: 'q-photo-1',
    changes: {
      questionText: 'Which chlorophyll pigment acts as the primary reaction center electron donor?',
      hint: 'Think of P680 and P700.',
    },
  };
  const res1 = applyAssignmentAction(initial, action1);
  testAssert(res1.success === true, 'UPDATE_QUESTION succeeds for existing ID');
  if (res1.success) {
    const updated = res1.assignment.questions?.[0];
    testAssert(updated?.id === 'q-photo-1', 'Preserves authoritative question ID');
    testAssert(updated?.questionText === 'Which chlorophyll pigment acts as the primary reaction center electron donor?', 'Updates questionText');
    testAssert(updated?.hint === 'Think of P680 and P700.', 'Updates hint');
    testAssert(updated?.options?.length === 4, 'Preserves untouched options');
    testAssert(updated?.correctAnswer === 'Chlorophyll a', 'Preserves untouched correctAnswer');
    testAssert(res1.assignment.questions?.[1].id === 'q-photo-2', 'Q2 is completely unaffected');
    testAssert(res1.changedQuestionIds?.[0] === 'q-photo-1', 'Returns changedQuestionIds');
  }

  // 2.2 Updating options triggers normalizer synchronization
  const action2: AssignmentAction = {
    type: 'UPDATE_QUESTION',
    questionId: 'q-photo-2',
    changes: {
      options: ['Thylakoid Lumen', 'Stroma Liquid', 'Grana'],
      correctAnswer: 'Stroma Liquid',
    },
  };
  const res2 = applyAssignmentAction(initial, action2);
  testAssert(res2.success === true, 'UPDATE_QUESTION normalizes updated options');
  if (res2.success) {
    const updated2 = res2.assignment.questions?.[1];
    testAssert(updated2?.correctOptionIndex === 1, 'Recalculates correctOptionIndex from new options and correctAnswer');
    testAssert(updated2?.options?.length === 3, 'Options array updated');
  }

  // 2.3 Partial merge semantics: explicit null clears field
  const action3: AssignmentAction = {
    type: 'UPDATE_QUESTION',
    questionId: 'q-photo-1',
    changes: {
      hint: null as any,
      reasoning: null as any,
    },
  };
  const res3 = applyAssignmentAction(initial, action3);
  testAssert(res3.success === true, 'UPDATE_QUESTION respects null clearing');
  if (res3.success) {
    const updated = res3.assignment.questions?.[0];
    testAssert(updated?.hint === undefined, 'Explicit null cleared hint');
    testAssert(updated?.reasoning === undefined, 'Explicit null cleared reasoning');
    testAssert(updated?.questionText === 'What is the primary photosynthetic pigment?', 'Untouched questionText preserved');
  }

  // 2.4 Missing questionId returns controlled failure
  const action4: AssignmentAction = {
    type: 'UPDATE_QUESTION',
    questionId: 'non-existent-id-999',
    changes: { questionText: 'Should fail' },
  };
  const res4 = applyAssignmentAction(initial, action4);
  testAssert(res4.success === false, 'Fails safely when questionId does not exist');
  if (res4.success === false) {
    testAssert(res4.error.code === 'QUESTION_NOT_FOUND', 'Returns QUESTION_NOT_FOUND error code');
    testAssert(typeof res4.error.message === 'string', 'Returns descriptive error message');
  }

  // Verify immutability
  testAssert(JSON.stringify(initial) === JSON.stringify(initialClone), 'Original assignment is deeply untouched');
}

// ── Scenario 3: REPLACE_QUESTION ─────────────────────────────────────────────
console.log('\n📋 Scenario 3: REPLACE_QUESTION');
{
  const initial = createSampleAssignment();
  const initialClone = JSON.parse(JSON.stringify(initial));

  const action1: AssignmentAction = {
    type: 'REPLACE_QUESTION',
    questionId: 'q-photo-1',
    question: {
      id: 'hallucinated-ai-id-888', // AI proposed a new ID
      questionText: 'Complete replacement: Describe the function of photosystem II.',
      type: 'open_ended',
      options: [],
      rubricCriteria: 'Explains water splitting and photolysis in PSII.',
    },
  };
  const res1 = applyAssignmentAction(initial, action1);
  testAssert(res1.success === true, 'REPLACE_QUESTION succeeds');
  if (res1.success) {
    const replaced = res1.assignment.questions?.[0];
    testAssert(replaced?.id === 'q-photo-1', 'Authoritative original ID is preserved, overriding hallucinated ID');
    testAssert(replaced?.questionText === 'Complete replacement: Describe the function of photosystem II.', 'Replaced questionText');
    testAssert(replaced?.type === 'open_ended', 'Replaced question type');
    testAssert(res1.assignment.questions?.length === 2, 'Array length unchanged');
    testAssert(res1.assignment.questions?.[1].id === 'q-photo-2', 'Subsequent questions unchanged');
    testAssert(res1.changedQuestionIds?.[0] === 'q-photo-1', 'Returns changedQuestionIds');
  }

  // 3.2 Missing questionId returns controlled failure
  const action2: AssignmentAction = {
    type: 'REPLACE_QUESTION',
    questionId: 'unknown-id-404',
    question: { questionText: 'Test' },
  };
  const res2 = applyAssignmentAction(initial, action2);
  testAssert(res2.success === false, 'REPLACE_QUESTION fails on missing ID');
  if (res2.success === false) {
    testAssert(res2.error.code === 'QUESTION_NOT_FOUND', 'Returns QUESTION_NOT_FOUND error');
  }

  testAssert(JSON.stringify(initial) === JSON.stringify(initialClone), 'Original assignment is deeply untouched');
}

// ── Scenario 4: DELETE_QUESTION ──────────────────────────────────────────────
console.log('\n📋 Scenario 4: DELETE_QUESTION');
{
  const initial = createSampleAssignment();
  const initialClone = JSON.parse(JSON.stringify(initial));

  // 4.1 Delete question by exact ID
  const action1: AssignmentAction = {
    type: 'DELETE_QUESTION',
    questionId: 'q-photo-1',
  };
  const res1 = applyAssignmentAction(initial, action1);
  testAssert(res1.success === true, 'DELETE_QUESTION succeeds');
  if (res1.success) {
    testAssert(res1.assignment.questions?.length === 1, 'Question count reduced to 1');
    testAssert(res1.assignment.questions?.[0].id === 'q-photo-2', 'Remaining question is Q2');
    testAssert(res1.changedQuestionIds?.[0] === 'q-photo-1', 'Returns changedQuestionIds');
  }

  // 4.2 Delete non-existent ID fails safely
  const action2: AssignmentAction = {
    type: 'DELETE_QUESTION',
    questionId: 'missing-q-id',
  };
  const res2 = applyAssignmentAction(initial, action2);
  testAssert(res2.success === false, 'DELETE_QUESTION fails on missing ID');
  if (res2.success === false) {
    testAssert(res2.error.code === 'QUESTION_NOT_FOUND', 'Returns QUESTION_NOT_FOUND error');
  }

  testAssert(JSON.stringify(initial) === JSON.stringify(initialClone), 'Original assignment is deeply untouched');
}

// ── Scenario 5: REORDER_QUESTIONS ────────────────────────────────────────────
console.log('\n📋 Scenario 5: REORDER_QUESTIONS');
{
  const initial = createSampleAssignment();
  // Add a 3rd question for richer reordering tests
  const initialWith3: AssignmentState = {
    ...initial,
    questions: [
      ...(initial.questions || []),
      {
        id: 'q-photo-3',
        questionText: 'What is the absorption spectrum of chlorophyll b?',
        rubricCriteria: 'Explains blue/orange peaks.',
      },
    ],
  };
  const initialClone = JSON.parse(JSON.stringify(initialWith3));

  // 5.1 Valid reordering: [3, 1, 2]
  const action1: AssignmentAction = {
    type: 'REORDER_QUESTIONS',
    questionIds: ['q-photo-3', 'q-photo-1', 'q-photo-2'],
  };
  const res1 = applyAssignmentAction(initialWith3, action1);
  testAssert(res1.success === true, 'REORDER_QUESTIONS succeeds on valid permutation');
  if (res1.success) {
    testAssert(res1.assignment.questions?.[0].id === 'q-photo-3', 'First element is q-photo-3');
    testAssert(res1.assignment.questions?.[1].id === 'q-photo-1', 'Second element is q-photo-1');
    testAssert(res1.assignment.questions?.[2].id === 'q-photo-2', 'Third element is q-photo-2');
    testAssert(res1.assignment.questions?.[0].questionText === 'What is the absorption spectrum of chlorophyll b?', 'Question object preserved intact');
  }

  // 5.2 Duplicate IDs rejected
  const action2: AssignmentAction = {
    type: 'REORDER_QUESTIONS',
    questionIds: ['q-photo-1', 'q-photo-1', 'q-photo-2'],
  };
  const res2 = applyAssignmentAction(initialWith3, action2);
  testAssert(res2.success === false, 'REORDER_QUESTIONS rejects duplicate IDs');
  if (res2.success === false) {
    testAssert(res2.error.code === 'DUPLICATE_QUESTION_ID', 'Returns DUPLICATE_QUESTION_ID error code');
  }

  // 5.3 Unknown ID rejected
  const action3: AssignmentAction = {
    type: 'REORDER_QUESTIONS',
    questionIds: ['q-photo-1', 'q-photo-2', 'q-unknown-999'],
  };
  const res3 = applyAssignmentAction(initialWith3, action3);
  testAssert(res3.success === false, 'REORDER_QUESTIONS rejects unknown IDs');
  if (res2.success === false && res3.success === false) {
    testAssert(res3.error.code === 'UNKNOWN_QUESTION_ID', 'Returns UNKNOWN_QUESTION_ID error code');
  }

  // 5.4 Missing IDs / length mismatch rejected
  const action4: AssignmentAction = {
    type: 'REORDER_QUESTIONS',
    questionIds: ['q-photo-1', 'q-photo-2'], // omitted q-photo-3
  };
  const res4 = applyAssignmentAction(initialWith3, action4);
  testAssert(res4.success === false, 'REORDER_QUESTIONS rejects omitted question IDs');
  if (res4.success === false) {
    testAssert(res4.error.code === 'INVALID_REORDER', 'Returns INVALID_REORDER error code');
  }

  testAssert(JSON.stringify(initialWith3) === JSON.stringify(initialClone), 'Original assignment is deeply untouched');
}

// ── Scenario 6: UPDATE_ASSIGNMENT_METADATA ───────────────────────────────────
console.log('\n📋 Scenario 6: UPDATE_ASSIGNMENT_METADATA');
{
  const initial = createSampleAssignment();
  const initialClone = JSON.parse(JSON.stringify(initial));

  // 6.1 Allowed metadata update
  const action1: AssignmentAction = {
    type: 'UPDATE_ASSIGNMENT_METADATA',
    changes: {
      title: 'Advanced Photosynthesis & Cellular Respiration',
      description: 'Updated comprehensive lab assessment.',
      level: 'Grade 11',
      difficulty: 'Advanced',
      dueDate: '2026-11-01T17:00:00Z',
      subject: 'AP Biology',
      learningObjectives: ['Understand light reactions', 'Understand carbon fixation'],
    },
  };
  const res1 = applyAssignmentAction(initial, action1);
  testAssert(res1.success === true, 'UPDATE_ASSIGNMENT_METADATA succeeds with valid fields');
  if (res1.success) {
    testAssert(res1.assignment.title === 'Advanced Photosynthesis & Cellular Respiration', 'Title updated');
    testAssert(res1.assignment.description === 'Updated comprehensive lab assessment.', 'Description updated');
    testAssert(res1.assignment.level === 'Grade 11', 'Level updated');
    testAssert(res1.assignment.difficulty === 'Advanced', 'Difficulty updated');
    testAssert(res1.assignment.dueDate === '2026-11-01T17:00:00Z', 'DueDate updated');
    testAssert(res1.assignment.subject === 'AP Biology', 'Subject updated');
    testAssert(res1.assignment.learningObjectives?.length === 2, 'Learning objectives updated');
    testAssert(res1.assignment.id === 'asg-root-100', 'Assignment ID untouched');
    testAssert(res1.assignment.revision === 3, 'Revision number untouched (NOT incremented by engine)');
    testAssert(res1.assignment.teacherId === 'teacher-auth-999', 'Teacher authorization untouched');
    testAssert(res1.assignment.updatedAt === '2026-09-01T12:00:00Z', 'UpdatedAt timestamp untouched');
  }

  // 6.2 Forbidden field: attempting to modify assignment ID is rejected
  const action2: AssignmentAction = {
    type: 'UPDATE_ASSIGNMENT_METADATA',
    changes: {
      id: 'hacked-assignment-id',
      title: 'New Title',
    },
  };
  const res2 = applyAssignmentAction(initial, action2);
  testAssert(res2.success === false, 'Rejects attempt to alter assignment ID');
  if (res2.success === false) {
    testAssert(res2.error.code === 'INVALID_METADATA_FIELD', 'Returns INVALID_METADATA_FIELD');
  }

  // 6.3 Forbidden field: attempting to modify revision is rejected
  const action3: AssignmentAction = {
    type: 'UPDATE_ASSIGNMENT_METADATA',
    changes: {
      revision: 999,
    },
  };
  const res3 = applyAssignmentAction(initial, action3);
  testAssert(res3.success === false, 'Rejects attempt to alter revision');
  if (res3.success === false) {
    testAssert(res3.error.code === 'INVALID_METADATA_FIELD', 'Returns INVALID_METADATA_FIELD');
  }

  // 6.4 Forbidden field: attempting to modify teacherId is rejected
  const action4: AssignmentAction = {
    type: 'UPDATE_ASSIGNMENT_METADATA',
    changes: {
      teacherId: 'unauthorized-teacher-000',
    },
  };
  const res4 = applyAssignmentAction(initial, action4);
  testAssert(res4.success === false, 'Rejects attempt to alter teacher ownership');
  if (res4.success === false) {
    testAssert(res4.error.code === 'INVALID_METADATA_FIELD', 'Returns INVALID_METADATA_FIELD');
  }

  // 6.5 Unrecognized / arbitrary fields rejected
  const action5: AssignmentAction = {
    type: 'UPDATE_ASSIGNMENT_METADATA',
    changes: {
      randomHallucinatedKey: 'test',
    },
  };
  const res5 = applyAssignmentAction(initial, action5);
  testAssert(res5.success === false, 'Rejects unrecognized metadata fields');
  if (res5.success === false) {
    testAssert(res5.error.code === 'INVALID_METADATA_FIELD', 'Returns INVALID_METADATA_FIELD');
  }

  testAssert(JSON.stringify(initial) === JSON.stringify(initialClone), 'Original assignment is deeply untouched');
}

// ── Scenario 7: UPDATE_RUBRIC ────────────────────────────────────────────────
console.log('\n📋 Scenario 7: UPDATE_RUBRIC');
{
  const initial = createSampleAssignment();
  const initialClone = JSON.parse(JSON.stringify(initial));

  const action1: AssignmentAction = {
    type: 'UPDATE_RUBRIC',
    rubric: 'Exemplary: Detailed diagram of chlorophyll absorption. Proficient: Basic explanation.',
  };
  const res1 = applyAssignmentAction(initial, action1);
  testAssert(res1.success === true, 'UPDATE_RUBRIC succeeds');
  if (res1.success) {
    testAssert(res1.assignment.rubric === 'Exemplary: Detailed diagram of chlorophyll absorption. Proficient: Basic explanation.', 'Rubric string updated');
    testAssert(res1.assignment.rubricCriteria === 'Exemplary: Detailed diagram of chlorophyll absorption. Proficient: Basic explanation.', 'RubricCriteria synchronized');
    testAssert(res1.assignment.id === 'asg-root-100', 'Assignment ID untouched');
    testAssert(res1.assignment.revision === 3, 'Revision untouched');
  }

  // Complex rubric object
  const complexRubric = {
    criteria: [
      { name: 'Accuracy', points: 10 },
      { name: 'Scientific Reasoning', points: 10 },
    ],
  };
  const action2: AssignmentAction = {
    type: 'UPDATE_RUBRIC',
    rubric: complexRubric,
  };
  const res2 = applyAssignmentAction(initial, action2);
  testAssert(res2.success === true, 'UPDATE_RUBRIC accepts structured rubric object');
  if (res2.success) {
    testAssert(JSON.stringify(res2.assignment.rubric) === JSON.stringify(complexRubric), 'Complex rubric stored');
  }

  testAssert(JSON.stringify(initial) === JSON.stringify(initialClone), 'Original assignment is deeply untouched');
}

// ── Scenario 8: Immutability Audits ──────────────────────────────────────────
console.log('\n📋 Scenario 8: Strict Immutability Audits');
{
  const initial = createSampleAssignment();
  Object.freeze(initial);
  Object.freeze(initial.questions);
  initial.questions?.forEach((q) => Object.freeze(q));

  const action: AssignmentAction = {
    type: 'ADD_QUESTION',
    question: {
      questionText: 'Test question',
      options: ['A', 'B'],
    },
  };
  Object.freeze(action);

  const res = applyAssignmentAction(initial, action);
  testAssert(res.success === true, 'applyAssignmentAction succeeds against frozen immutable inputs');
  if (res.success) {
    testAssert(res.assignment !== initial, 'Returns a new assignment object reference');
    testAssert(res.assignment.questions !== initial.questions, 'Returns a new questions array reference');
  }
}

// ── Scenario 9: Determinism & Pure Execution ─────────────────────────────────
console.log('\n📋 Scenario 9: Determinism');
{
  const initial = createSampleAssignment();
  const action: AssignmentAction = {
    type: 'UPDATE_QUESTION',
    questionId: 'q-photo-1',
    changes: { questionText: 'Deterministic update test' },
  };

  const res1 = applyAssignmentAction(initial, action);
  const res2 = applyAssignmentAction(initial, action);

  testAssert(res1.success === true && res2.success === true, 'Both identical runs succeed');
  if (res1.success && res2.success) {
    testAssert(JSON.stringify(res1.assignment) === JSON.stringify(res2.assignment), 'Identical input produces identical output');
  }
}

// ── Scenario 10: Safety & Malformed Action Handling ──────────────────────────
console.log('\n📋 Scenario 10: Safety & Malformed Action Handling');
{
  const initial = createSampleAssignment();

  // 10.1 Null assignment
  const resNullAsg = applyAssignmentAction(null as any, { type: 'DELETE_QUESTION', questionId: 'q-photo-1' });
  testAssert(resNullAsg.success === false && resNullAsg.error.code === 'INVALID_ASSIGNMENT', 'Rejects null assignment');

  // 10.2 Null action
  const resNullAction = applyAssignmentAction(initial, null as any);
  testAssert(resNullAction.success === false && resNullAction.error.code === 'INVALID_ACTION', 'Rejects null action');

  // 10.3 Unsupported action type
  const resUnknownType = applyAssignmentAction(initial, { type: 'HALLUCINATED_AI_ACTION' } as any);
  testAssert(resUnknownType.success === false && resUnknownType.error.code === 'INVALID_ACTION', 'Rejects unknown action type');
}

// ── Scenario 11: Batch Action Pipeline (applyAssignmentActions) ───────────────
console.log('\n📋 Scenario 11: Batch Action Pipeline');
{
  const initial = createSampleAssignment();

  const actions: AssignmentAction[] = [
    {
      type: 'ADD_QUESTION',
      question: { id: 'q-batch-1', questionText: 'Batch Q1', options: ['A', 'B'] },
    },
    {
      type: 'UPDATE_QUESTION',
      questionId: 'q-photo-1',
      changes: { questionText: 'Batch updated Q1' },
    },
    {
      type: 'UPDATE_ASSIGNMENT_METADATA',
      changes: { title: 'Batch Updated Title' },
    },
  ];

  const batchRes = applyAssignmentActions(initial, actions);
  testAssert(batchRes.success === true, 'applyAssignmentActions executes all actions in sequence');
  if (batchRes.success) {
    testAssert(batchRes.appliedCount === 3, 'All 3 actions reported as applied');
    testAssert(batchRes.assignment.title === 'Batch Updated Title', 'Metadata change applied');
    testAssert(batchRes.assignment.questions?.length === 3, 'New question added');
    testAssert(batchRes.assignment.questions?.[0].questionText === 'Batch updated Q1', 'Question update applied');
  }

  // Batch stopping on first failure
  const failingBatch: AssignmentAction[] = [
    {
      type: 'UPDATE_ASSIGNMENT_METADATA',
      changes: { title: 'Should apply first' },
    },
    {
      type: 'DELETE_QUESTION',
      questionId: 'non-existent-id', // will fail!
    },
    {
      type: 'UPDATE_ASSIGNMENT_METADATA',
      changes: { title: 'Should NOT apply' },
    },
  ];

  const failRes = applyAssignmentActions(initial, failingBatch);
  testAssert(failRes.success === false, 'Batch aborts on first failure');
  testAssert(failRes.appliedCount === 1, 'Reports 1 action applied before failure');
  if (failRes.success === false) {
    testAssert(failRes.error.code === 'QUESTION_NOT_FOUND', 'Returns error from failing action');
  }
}

console.log('\n────────────────────────────────────────────────────────────');
console.log(`Assignment Action Engine Suite: ${passed} passed, ${failed} failed`);
console.log('────────────────────────────────────────────────────────────\n');

if (failed > 0) {
  process.exit(1);
}

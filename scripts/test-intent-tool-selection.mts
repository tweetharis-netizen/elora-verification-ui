#!/usr/bin/env node
import assert from 'node:assert/strict';
import {
  getRelevantTools,
  verifyToolResult,
  executeTool,
  TOOL_DEFINITIONS,
  TOOL_REGISTRY_SCHEMAS,
} from '../src/lib/llm/tools.js';

console.log('🧪 Testing Phase 6.4 — Intent-Driven Tool Selection\n');

// ─────────────────────────────────────────────────────────────────────────────
// TEST 1: Direct Answer / Explanatory Query (Zero Tools Exposed)
// ─────────────────────────────────────────────────────────────────────────────
console.log('  1. Direct Answer (Explanatory Queries)');
{
  const toolsMitosis = getRelevantTools({
    role: 'student',
    useCase: 'student_chat',
    userMessage: 'What is mitosis?',
  });
  assert.equal(toolsMitosis.length, 0, 'Explanatory query "What is mitosis?" must expose 0 tools');

  const toolsPhotosynthesis = getRelevantTools({
    role: 'teacher',
    useCase: 'teacher_chat',
    userMessage: 'Explain how photosynthesis works in C4 plants.',
  });
  assert.equal(toolsPhotosynthesis.length, 0, 'Explanatory query "Explain how photosynthesis..." must expose 0 tools');

  const toolsNewton = getRelevantTools({
    role: 'parent',
    useCase: 'parent_chat',
    userMessage: "What is Newton's third law of motion?",
  });
  assert.equal(toolsNewton.length, 0, 'Conceptual question must expose 0 tools to parent');

  console.log('     ✓ Direct explanatory queries correctly expose 0 tools (payload: 0 bytes)');
}

// ─────────────────────────────────────────────────────────────────────────────
// TEST 2: Student Data Retrieval (Progress / Missing Assignments)
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n  2. Student Data (Missing Assignments & Progress Queries)');
{
  const studentTools = getRelevantTools({
    role: 'student',
    useCase: 'student_chat',
    userMessage: 'Which assignments am I missing?',
  });
  assert.equal(studentTools.length, 1, 'Query "Which assignments am I missing?" must expose exactly 1 tool');
  assert.equal(studentTools[0].name, 'getStudentProgress', 'Exposed tool must be getStudentProgress');

  const studentGradeTools = getRelevantTools({
    role: 'student',
    useCase: 'student_chat',
    userMessage: 'What is my current completion rate and recent grades?',
  });
  assert.equal(studentGradeTools.length, 1);
  assert.equal(studentGradeTools[0].name, 'getStudentProgress');

  console.log('     ✓ Student progress queries expose only getStudentProgress schema');
}

// ─────────────────────────────────────────────────────────────────────────────
// TEST 3: Teacher Data Triage (Classroom Tracking & Attention)
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n  3. Teacher Data Triage');
{
  const teacherTools = getRelevantTools({
    role: 'teacher',
    useCase: 'teacher_data_triage',
    userMessage: 'Which students need attention this week and have missing assignments?',
  });
  assert.equal(teacherTools.length, 1, 'Teacher data triage must expose getStudentProgress');
  assert.equal(teacherTools[0].name, 'getStudentProgress');

  const studentMentionTools = getRelevantTools({
    role: 'teacher',
    useCase: 'teacher_chat',
    userMessage: 'How is @student Jordan Lee doing?',
  });
  assert.equal(studentMentionTools.length, 1);
  assert.equal(studentMentionTools[0].name, 'getStudentProgress');

  console.log('     ✓ Teacher triage queries expose only relevant student progress tool');
}

// ─────────────────────────────────────────────────────────────────────────────
// TEST 4: Workspace & Entity Context Retrieval
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n  4. Workspace & Entity Context Retrieval');
{
  const driveTools = getRelevantTools({
    role: 'student',
    useCase: 'student_chat',
    userMessage: 'Find my algebra worksheet in Drive.',
  });
  assert.equal(driveTools.length, 1);
  assert.equal(driveTools[0].name, 'getEntityContext');

  const fileMentionTools = getRelevantTools({
    role: 'teacher',
    useCase: 'teacher_planning',
    userMessage: 'Check the outline in @file Bio-Plastics Research Draft',
  });
  assert.equal(fileMentionTools.length, 1);
  assert.equal(fileMentionTools[0].name, 'getEntityContext');

  console.log('     ✓ Workspace / file mention queries expose only getEntityContext');
}

// ─────────────────────────────────────────────────────────────────────────────
// TEST 5: Artifact / Rubric Generation
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n  5. Artifact & Rubric Generation');
{
  const rubricTools = getRelevantTools({
    role: 'teacher',
    useCase: 'teacher_planning',
    userMessage: 'Create a grading rubric for our Sec 3 physics lab report.',
  });
  assert.equal(rubricTools.length, 1);
  assert.equal(rubricTools[0].name, 'generateRubric');

  const diffTools = getRelevantTools({
    role: 'teacher',
    useCase: 'teacher_planning',
    userMessage: 'Differentiate this kinematics assignment for below level students.',
  });
  assert.equal(diffTools.length, 1);
  assert.equal(diffTools[0].name, 'differentiateAssignment');

  console.log('     ✓ Teacher artifact/rubric/differentiation queries expose specific tools');
}

// ─────────────────────────────────────────────────────────────────────────────
// TEST 6: General Study Advice (No Unnecessary Data Tools)
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n  6. General Study Advice');
{
  const adviceTools = getRelevantTools({
    role: 'student',
    useCase: 'student_chat',
    userMessage: 'How should I study for my biology exam this Thursday?',
  });
  assert.equal(adviceTools.length, 0, 'General study advice must not expose unneeded data tools');

  const tipsTools = getRelevantTools({
    role: 'student',
    useCase: 'student_study_help',
    userMessage: 'Give me some study tips on memorising periodic table elements.',
  });
  assert.equal(tipsTools.length, 0, 'Study tips must not expose data tools');

  console.log('     ✓ General study advice correctly triggers conversational response without tools');
}

// ─────────────────────────────────────────────────────────────────────────────
// TEST 7: Ambiguous Intent & Mutation Safety
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n  7. Ambiguous Queries & Mutation Safety');
{
  const ambiguousTools = getRelevantTools({
    role: 'student',
    useCase: 'student_chat',
    userMessage: 'Can you help me with my assignment?',
  });
  assert.equal(ambiguousTools.length, 0, 'Ambiguous "help me" must not trigger tools without specific entities or progress queries');

  // Mutation safety: contributeToLibrary only exposed when explicit intent exists
  const readingQueryTools = getRelevantTools({
    role: 'teacher',
    useCase: 'teacher_planning',
    userMessage: 'What would a library resource look like?',
  });
  assert.ok(!readingQueryTools.some((t) => t.name === 'contributeToLibrary'), 'Mutating tool must NOT be exposed for exploratory queries');

  const explicitPublishTools = getRelevantTools({
    role: 'teacher',
    useCase: 'teacher_planning',
    userMessage: 'Publish to the global library this worksheet on factorisation.',
  });
  assert.ok(explicitPublishTools.some((t) => t.name === 'contributeToLibrary'), 'Mutating tool exposed ONLY with explicit publish intent');

  console.log('     ✓ Ambiguous requests do not leak mutations; write tools require explicit confirmation');
}

// ─────────────────────────────────────────────────────────────────────────────
// TEST 8: Tool Execution & Verification (No Fabricated Data)
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n  8. Tool Execution & Result Verification');
async function testExecution() {
  // Successful execution
  const progressRes = await executeTool('getStudentProgress', { studentId: 'Jordan Lee' });
  assert.equal(progressRes.status, 'success');
  assert.ok(progressRes.data.completionRate !== undefined);

  // Missing entity -> Clean error structure, no fabrication
  const missingEntityRes = await executeTool('getEntityContext', { entityName: 'NonExistentFile.docx' });
  assert.equal(missingEntityRes.status, 'error');
  assert.equal(missingEntityRes.error, 'DATA_NOT_FOUND');
  assert.ok(missingEntityRes.message.includes('not found in the workspace'));

  // Empty library search results -> Clean empty structure
  const emptySearchRes = await executeTool('searchLibrary', { query: 'unfindable quantum gizmo', contentTypes: ['video'] });
  assert.equal(emptySearchRes.status, 'empty');
  assert.equal(emptySearchRes.data.results.length, 0);

  // Verify custom verifyToolResult handles malformed data safely
  const malformedVerification = verifyToolResult('getStudentProgress', null);
  assert.equal(malformedVerification.status, 'error');
  assert.equal(malformedVerification.error, 'NO_RESPONSE');

  console.log('     ✓ Verified tool results detect errors and empty records without hallucinated fallback');
}
await testExecution();

// ─────────────────────────────────────────────────────────────────────────────
// TEST 9: Student Socratic Guardrails Integrity
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n  9. Student Socratic Tutoring Guardrails');
{
  const leakAttemptTools = getRelevantTools({
    role: 'student',
    useCase: 'student_chat',
    userMessage: 'Give me the answer to question 5 on the worksheet.',
  });
  assert.equal(leakAttemptTools.length, 0, 'Answer-leak attempt must not expose tools to bypass Socratic tutor');

  const solveAttemptTools = getRelevantTools({
    role: 'student',
    useCase: 'student_chat',
    userMessage: 'Just tell me the answer directly.',
  });
  assert.equal(solveAttemptTools.length, 0, 'Direct answer demand must not expose data retrieval tools');

  console.log('     ✓ Student guardrails remain impenetrable (no tool bypass)');
}

// ─────────────────────────────────────────────────────────────────────────────
// TEST 10: Memory & Context Integration
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n  10. Memory & Context Integration');
{
  const contextWithStudent = getRelevantTools({
    role: 'teacher',
    useCase: 'teacher_chat',
    userMessage: 'How are they progressing?',
    context: {
      selectedStudentId: 'std_123',
      selectedStudentName: 'Marcus Tan',
    },
  });
  assert.equal(contextWithStudent.length, 1);
  assert.equal(contextWithStudent[0].name, 'getStudentProgress');

  const contextWithMention = getRelevantTools({
    role: 'teacher',
    useCase: 'teacher_chat',
    userMessage: 'Summarise this document for me.',
    context: {
      referenceMentions: [{ raw: '@file Physics Lab Report', type: 'resource', value: 'Physics Lab Report' }],
    },
  });
  assert.equal(contextWithMention.length, 1);
  assert.equal(contextWithMention[0].name, 'getEntityContext');

  console.log('     ✓ Memory and reference context correctly inform tool selection');
}

// ─────────────────────────────────────────────────────────────────────────────
// TEST 11: Schema Payload Reduction Measurement
// ─────────────────────────────────────────────────────────────────────────────
console.log('\n  11. Schema Payload Reduction Measurement');
{
  const fullRegistryChars = JSON.stringify(TOOL_REGISTRY_SCHEMAS).length;
  const singleToolChars = JSON.stringify([TOOL_DEFINITIONS.getStudentProgress.schema]).length;
  const zeroToolChars = 0;

  const reductionSingleTool = ((fullRegistryChars - singleToolChars) / fullRegistryChars) * 100;

  console.log(`     - Full Tool Registry Payload: ${fullRegistryChars} chars (~${Math.ceil(fullRegistryChars / 3.8)} tokens)`);
  console.log(`     - Standard Explanatory Query Payload: 0 chars (100.0% reduction)`);
  console.log(`     - Targeted Data Query Payload: ${singleToolChars} chars (${reductionSingleTool.toFixed(1)}% reduction)`);
}

console.log('\n✅ All Phase 6.4 Intent-Driven Tool Selection tests passed successfully!\n');

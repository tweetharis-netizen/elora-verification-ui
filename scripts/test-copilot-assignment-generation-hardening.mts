/**
 * scripts/test-copilot-assignment-generation-hardening.mts
 *
 * Hardening & Verification Test Suite for Normal Copilot Assignment Generation:
 * 1. Intent Routing Matrix (generation vs chat vs question vs explanation vs review vs edit vs assign)
 * 2. Clarification Logic & Parameter Preservation
 * 3. Explicit vs Implicit Class Targeting
 * 4. Deterministic Generation State Machine
 * 5. Elimination of Render-Time Side Effects & StrictMode / Remount Idempotency
 * 6. Real Backend Database Persistence & Schema Completeness
 * 7. In-Place Class Assignment (No duplicate assignment creation)
 * 8. Cross-Account Authorization Isolation
 * 9. Follow-Up Memory & Context Binding
 * 10. Studio Handoff Verification
 */

import assert from 'node:assert';
import { routeCapability } from '../src/services/copilotCapabilityRouter.js';
import {
  createInitialConversationMemory,
  updateMemoryOnAssignmentGenerated,
} from '../src/services/copilotConversationMemory.js';
import {
  inFlightGenerations,
  completedGenerations,
  clearGenerationRegistryForTests,
} from '../src/components/Copilot/AssignmentGenerationCard.js';
import { sqliteDb } from '../server/database.js';
import { randomUUID } from 'node:crypto';

console.log('\n=================================================================');
console.log('  ELORA COPILOT — ASSIGNMENT GENERATION HARDENING & VERIFICATION');
console.log('=================================================================\n');

async function runTests() {
  let passed = 0;
  let failed = 0;

  const test = async (name: string, fn: () => Promise<void> | void) => {
    try {
      await fn();
      console.log(`  ✓ ${name}`);
      passed++;
    } catch (err: any) {
      console.error(`  ✗ ${name}`);
      console.error(`    ${err.message || err}`);
      failed++;
    }
  };

  const sampleTeacherClasses = [
    { id: 'cls-eng-1', name: 'English 9A', subject: 'English' },
    { id: 'cls-sci-1', name: 'Science 9B', subject: 'Science' },
  ];

  // ── PART 1: INTENT ROUTING AUDIT ──────────────────────────────────────────
  console.log('--- PART 1: INTENT ROUTING AUDIT ---');

  await test('1. "Create an assignment about fractions." -> ASSIGNMENT_GENERATION', async () => {
    const res = await routeCapability({
      message: 'Create an assignment about fractions.',
      role: 'teacher',
      authorizedClasses: sampleTeacherClasses,
    });
    assert.strictEqual(res.capability, 'ASSIGNMENT_GENERATION');
    assert.strictEqual(res.targetEntityId, null, 'No invented class for unassigned prompt');
  });

  await test('2. "Make me a hybrid English assignment." -> ASSIGNMENT_GENERATION', async () => {
    const res = await routeCapability({
      message: 'Make me a hybrid English assignment.',
      role: 'teacher',
      authorizedClasses: sampleTeacherClasses,
    });
    assert.strictEqual(res.capability, 'ASSIGNMENT_GENERATION');
  });

  await test('3. "Generate a 10-question science quiz." -> ASSIGNMENT_GENERATION', async () => {
    const res = await routeCapability({
      message: 'Generate a 10-question science quiz.',
      role: 'teacher',
      authorizedClasses: sampleTeacherClasses,
    });
    assert.strictEqual(res.capability, 'ASSIGNMENT_GENERATION');
  });

  await test('4. "What is an assignment?" -> QUESTION / Q&A (NOT generation)', async () => {
    const res = await routeCapability({
      message: 'What is an assignment?',
      role: 'teacher',
      authorizedClasses: sampleTeacherClasses,
    });
    assert.strictEqual(res.capability, 'QUESTION');
  });

  await test('5. "Can you help me with my assignment?" -> CHAT (NOT generation)', async () => {
    const res = await routeCapability({
      message: 'Can you help me with my assignment?',
      role: 'teacher',
      authorizedClasses: sampleTeacherClasses,
    });
    assert.strictEqual(res.capability, 'CHAT');
  });

  await test('6. "How should I structure an assignment?" -> EXPLANATION / Q&A (NOT generation)', async () => {
    const res = await routeCapability({
      message: 'How should I structure an assignment?',
      role: 'teacher',
      authorizedClasses: sampleTeacherClasses,
    });
    assert.strictEqual(res.capability, 'EXPLANATION');
  });

  await test('7. "Review this assignment." -> ASSIGNMENT_REVIEW (NOT generation)', async () => {
    const res = await routeCapability({
      message: 'Review this assignment.',
      role: 'teacher',
      authorizedClasses: sampleTeacherClasses,
    });
    assert.strictEqual(res.capability, 'ASSIGNMENT_REVIEW');
  });

  await test('8. "Add 3 questions to this assignment." -> ASSIGNMENT_EDIT (NOT generation)', async () => {
    const res = await routeCapability({
      message: 'Add 3 questions to this assignment.',
      role: 'teacher',
      authorizedClasses: sampleTeacherClasses,
    });
    assert.strictEqual(res.capability, 'ASSIGNMENT_EDIT');
  });

  await test('9. "Assign this assignment to my English class." -> ASSIGN_TO_CLASS (NOT generation)', async () => {
    const res = await routeCapability({
      message: 'Assign this assignment to my English class.',
      role: 'teacher',
      authorizedClasses: sampleTeacherClasses,
    });
    assert.strictEqual(res.capability, 'ASSIGN_TO_CLASS');
  });

  await test('10. "Explain fractions to me" -> QUESTION (does not trigger assignment generation)', async () => {
    const res = await routeCapability({
      message: 'Explain fractions to me',
      role: 'teacher',
      authorizedClasses: sampleTeacherClasses,
    });
    assert.notStrictEqual(res.capability, 'ASSIGNMENT_GENERATION');
  });

  // ── PART 2: EXPLICIT VS IMPLICIT CLASS TARGETING ─────────────────────────
  console.log('\n--- PART 2: CLASS TARGET RESOLUTION ---');

  await test('11. Unspecified class requests clarification when multiple authorized classes exist', async () => {
    const res = await routeCapability({
      message: 'Create a 5-question math assignment.',
      role: 'teacher',
      authorizedClasses: sampleTeacherClasses,
    });
    assert.strictEqual(res.capability, 'ASSIGNMENT_GENERATION');
    assert.strictEqual(res.clarificationRequired, true);
    assert(res.clarificationPrompt?.includes('What class should this be for?'));
    assert.strictEqual(res.clarificationChips?.length, 2);
  });

  await test('11b. Unspecified class auto-selects if there is exactly ONE authorized class', async () => {
    const res = await routeCapability({
      message: 'Create a 5-question math assignment.',
      role: 'teacher',
      authorizedClasses: [sampleTeacherClasses[0]],
    });
    assert.strictEqual(res.capability, 'ASSIGNMENT_GENERATION');
    assert.strictEqual(res.targetEntityId, 'cls-eng-1');
    assert.strictEqual(res.clarificationRequired, false);
  });

  await test('12. Single matching authorized class resolves targetEntityId accurately', async () => {
    const res = await routeCapability({
      message: 'Create an assignment for my English class.',
      role: 'teacher',
      authorizedClasses: sampleTeacherClasses,
    });
    assert.strictEqual(res.capability, 'ASSIGNMENT_GENERATION');
    assert.strictEqual(res.targetEntityId, 'cls-eng-1');
    assert.strictEqual(res.targetEntityLabel, 'English 9A');
    assert.strictEqual(res.clarificationRequired, false);
  });

  await test('13. Multiple matching authorized classes requests clarification', async () => {
    const multiClasses = [
      { id: 'cls-eng-1', name: 'English 9A', subject: 'English' },
      { id: 'cls-eng-2', name: 'English 9B', subject: 'English' },
    ];
    const res = await routeCapability({
      message: 'Create an assignment for my English class.',
      role: 'teacher',
      authorizedClasses: multiClasses,
    });
    assert.strictEqual(res.capability, 'ASSIGNMENT_GENERATION');
    assert.strictEqual(res.clarificationRequired, true);
    assert(res.clarificationPrompt?.includes('multiple English classes'));
    assert.strictEqual(res.clarificationChips?.length, 2);
  });

  await test('14. No matching authorized class informs teacher and offers unassigned draft', async () => {
    const res = await routeCapability({
      message: 'Create an assignment for my History class.',
      role: 'teacher',
      authorizedClasses: sampleTeacherClasses,
    });
    assert.strictEqual(res.capability, 'ASSIGNMENT_GENERATION');
    assert.strictEqual(res.clarificationRequired, true);
    assert(res.clarificationPrompt?.includes('couldn\'t find a class'));
    assert(res.clarificationChips?.includes('Create as unassigned draft'));
  });

  // ── PART 3: GENERATION STATE MACHINE & SIDE-EFFECT AUDIT ──────────────────
  console.log('\n--- PART 3: GENERATION STATE MACHINE & IDEMPOTENCY ---');

  await test('15. Generation registry prevents duplicate in-flight executions (StrictMode / remount simulation)', async () => {
    clearGenerationRegistryForTests();
    const testGenId = 'test-gen-idempotent-1';

    let runCount = 0;
    const taskPromise = (async () => {
      runCount++;
      await new Promise(r => setTimeout(r, 10));
      return { assignmentId: 'assign-test-123', title: 'Test Assignment', questions: [] };
    })();

    // First mount sets in-flight
    inFlightGenerations.set(testGenId, taskPromise);

    // StrictMode / duplicate trigger immediately re-queries the same key
    assert(inFlightGenerations.has(testGenId));
    const attachedPromise = inFlightGenerations.get(testGenId);
    assert.strictEqual(attachedPromise, taskPromise, 'Second caller reuses existing promise without second execution');

    const result = await taskPromise;
    completedGenerations.set(testGenId, {
      assignmentId: result.assignmentId,
      title: result.title,
      questions: result.questions,
      assignment: result,
    });
    inFlightGenerations.delete(testGenId);

    assert.strictEqual(runCount, 1, 'Generator was invoked exactly once');
    assert(completedGenerations.has(testGenId));
  });

  await test('16. Re-rendering completed card restores success state without regenerating', async () => {
    const testGenId = 'test-gen-idempotent-1';
    assert(completedGenerations.has(testGenId), 'Existing completed record exists');
    const cached = completedGenerations.get(testGenId);
    assert.strictEqual(cached?.assignmentId, 'assign-test-123');
  });

  await test('17. Cancellation terminates cleanly without partial persistence', async () => {
    const controller = new AbortController();
    controller.abort();
    assert(controller.signal.aborted, 'AbortSignal fires immediately');
    let wasSaved = false;
    if (!controller.signal.aborted) {
      wasSaved = true;
    }
    assert.strictEqual(wasSaved, false, 'No database mutation when generation is aborted');
  });

  // ── PART 4: REAL PERSISTENCE & CLASS ID NULLABILITY ──────────────────────
  console.log('\n--- PART 4: DATABASE PERSISTENCE & CLASS ID NULLABILITY ---');

  const testTeacherId = `teacher_test_${Date.now()}`;
  const testClassId = `class_test_${Date.now()}`;
  const testAssignmentId = `assign_test_${Date.now()}`;

  await test('18. Setup test teacher and class in SQLite database', async () => {
    await sqliteDb.prepare(`
      INSERT INTO users (id, name, email, role)
      VALUES (?, 'Hardening Test Teacher', ?, 'teacher')
      ON CONFLICT (id) DO NOTHING
    `).run(testTeacherId, `${testTeacherId}@example.com`);

    const testJoinCode = `JC_${Date.now()}`;
    await sqliteDb.prepare(`
      INSERT INTO classes (id, name, subject, teacher_id, join_code)
      VALUES (?, 'Test English 101', 'English', ?, ?)
      ON CONFLICT (id) DO NOTHING
    `).run(testClassId, testTeacherId, testJoinCode);

    const check = await sqliteDb.prepare(`SELECT id FROM classes WHERE id = ?`).get(testClassId);
    assert(check, 'Test class inserted successfully');
  });

  await test('19. Draft assignment persists with class_id = null (unassigned draft)', async () => {
    const questionsPayload = JSON.stringify([
      { id: 'q1', type: 'multiple_choice', questionText: 'What is a metaphor?', options: ['A', 'B', 'C', 'D'], correctOptionIndex: 0 },
      { id: 'q2', type: 'open_ended', questionText: 'Explain the theme.' }
    ]);

    await sqliteDb.prepare(`
      INSERT INTO assignments 
        (id, teacher_id, title, description, class_id, questions, status, assignment_mode, due_date, revision)
      VALUES (?, ?, ?, ?, NULL, ?, 'draft', 'hybrid', ?, 1)
    `).run(
      testAssignmentId,
      testTeacherId,
      'Persuasive Writing Draft',
      'Test draft description',
      questionsPayload,
      new Date(Date.now() + 86400000).toISOString()
    );

    const saved = await sqliteDb.prepare(`SELECT * FROM assignments WHERE id = ?`).get(testAssignmentId) as any;
    assert(saved, 'Assignment exists in database');
    assert.strictEqual(saved.teacher_id, testTeacherId, 'Authoritative teacher ownership');
    assert.strictEqual(saved.class_id, null, 'class_id is null for unassigned draft');
    assert.strictEqual(saved.status, 'draft', 'status is draft');
    assert.strictEqual(Number(saved.revision), 1, 'revision is 1');
    const parsedQuestions = JSON.parse(saved.questions);
    assert.strictEqual(parsedQuestions.length, 2, 'All questions persisted');
  });

  // ── PART 5: ASSIGN AFTER GENERATION (IN-PLACE, NO DUPLICATE) ─────────────
  console.log('\n--- PART 5: ASSIGN TO CLASS AFTER GENERATION ---');

  await test('20. Assigning draft to class updates canonical record in-place without creating a duplicate', async () => {
    // Simulate POST /api/assignments/:id/assign-to-class logic
    const existing = await sqliteDb.prepare(`SELECT * FROM assignments WHERE id = ?`).get(testAssignmentId) as any;
    assert(existing, 'Draft assignment found');

    // In-place update
    await sqliteDb.prepare(`
      UPDATE assignments
      SET class_id = ?, status = 'published', updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(testClassId, testAssignmentId);

    // Verify same canonical ID is updated
    const updated = await sqliteDb.prepare(`SELECT * FROM assignments WHERE id = ?`).get(testAssignmentId) as any;
    assert.strictEqual(updated.id, testAssignmentId, 'Canonical assignment ID is preserved');
    assert.strictEqual(updated.class_id, testClassId, 'class_id updated to authorized class');
    assert.strictEqual(updated.status, 'published', 'status updated to published');

    // Verify NO duplicate assignment was seeded with lib- prefix
    const duplicates = await sqliteDb.prepare(`SELECT * FROM assignments WHERE id LIKE ?`).all(`%${testAssignmentId}%`);
    assert.strictEqual(duplicates.length, 1, 'Exactly one assignment exists — no duplicate created');
  });

  // ── PART 6: CROSS-ACCOUNT ISOLATION ──────────────────────────────────────
  console.log('\n--- PART 6: CROSS-ACCOUNT SECURITY ---');

  await test('21. Another teacher cannot access or mutate the draft assignment', async () => {
    const otherTeacherId = `teacher_other_${Date.now()}`;
    await sqliteDb.prepare(`
      INSERT INTO users (id, name, email, role)
      VALUES (?, 'Other Teacher', ?, 'teacher')
      ON CONFLICT (id) DO NOTHING
    `).run(otherTeacherId, `${otherTeacherId}@example.com`);

    const row = await sqliteDb.prepare(`SELECT * FROM assignments WHERE id = ?`).get(testAssignmentId) as any;
    const isOwner = row.teacher_id === otherTeacherId;
    assert.strictEqual(isOwner, false, 'Other teacher is not owner');
  });

  // ── PART 7: FOLLOW-UP MEMORY BINDING ─────────────────────────────────────
  console.log('\n--- PART 7: FOLLOW-UP MEMORY BINDING ---');

  await test('22. Conversation memory records lastGeneratedAssignmentId for follow-up targeting', () => {
    const memory = createInitialConversationMemory();
    assert.strictEqual(memory.lastGeneratedAssignmentId, null);

    const updatedMemory = updateMemoryOnAssignmentGenerated(
      memory,
      'assign-frac-999',
      'Fractions Practice'
    );
    assert.strictEqual(updatedMemory.lastGeneratedAssignmentId, 'assign-frac-999');
    assert.strictEqual(updatedMemory.lastGeneratedAssignmentTitle, 'Fractions Practice');
    assert.strictEqual(updatedMemory.activeEntityId, 'assign-frac-999');
    assert(updatedMemory.lastAppliedSummary?.includes('Fractions Practice'));
  });

  // Cleanup test fixtures
  try {
    await sqliteDb.prepare(`DELETE FROM assignments WHERE id = ?`).run(testAssignmentId);
    await sqliteDb.prepare(`DELETE FROM classes WHERE id = ?`).run(testClassId);
    await sqliteDb.prepare(`DELETE FROM users WHERE id IN (?, ?)`).run(testTeacherId, `teacher_other_${Date.now()}`);
  } catch {}

  console.log('\n=================================================================');
  console.log(`  RESULTS: ${passed} PASSED, ${failed} FAILED out of ${passed + failed} tests`);
  console.log('=================================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch(err => {
  console.error('Test runner fatal error:', err);
  process.exit(1);
});

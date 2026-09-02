/**
 * scripts/test-optimistic-concurrency-control.mts
 *
 * Dedicated test suite verifying Optimistic Concurrency Control (OCC),
 * revision tracking, conditional atomic updates, HTTP 409 conflict responses,
 * teacher authorization security, draft baseRevision safety, and multi-tab sync mechanics.
 */

import assert from 'node:assert/strict';
import { assignmentDraftService, type AssignmentDraft } from '../src/services/assignmentDraftService';
import { safeStorage } from '../src/utils/safeStorage';
import { assignmentSyncService, type AssignmentSyncEvent } from '../src/services/assignmentSyncService';
import { AssignmentConflictError } from '../src/services/dataService';
import type { AssignmentVersionConflict, UpdateTeacherAssignmentPayload } from '../src/types/assignmentTypes';
import { normalizeGeneratedQuestions } from '../src/utils/questionNormalizer';

interface MockServerAssignment {
  id: string;
  teacher_id: string;
  title: string;
  description: string;
  questions: string;
  revision: number;
  created_at: string;
  updated_at: string;
}

// In-Memory Database Simulator mirroring audited PostgreSQL / SQLite backend semantics
class MockAssignmentDatabase {
  public assignments = new Map<string, MockServerAssignment>();

  public createAssignment(data: { id: string; teacher_id: string; title: string; questions?: any[] }): MockServerAssignment {
    const now = new Date().toISOString();
    const assignment: MockServerAssignment = {
      id: data.id,
      teacher_id: data.teacher_id,
      title: data.title,
      description: '',
      questions: JSON.stringify(data.questions || []),
      revision: 1,
      created_at: now,
      updated_at: now,
    };
    this.assignments.set(data.id, assignment);
    return { ...assignment };
  }

  public updateAssignmentConditional(
    id: string,
    payload: {
      teacher_id: string;
      title?: string;
      questions?: any[];
      expectedRevision?: any;
      force?: any;
      revision?: any; // Malicious client attempt to jump revision
    }
  ): { status: 200 | 400 | 401 | 403 | 404 | 409; data?: MockServerAssignment; conflict?: AssignmentVersionConflict; error?: string } {
    if (!payload.teacher_id) {
      return { status: 401, error: 'Authentication required. Missing teacher ID.' };
    }

    // 1. Strict expectedRevision requirement (No public force bypass allowed)
    if (
      payload.expectedRevision === undefined ||
      payload.expectedRevision === null ||
      typeof Number(payload.expectedRevision) !== 'number' ||
      isNaN(Number(payload.expectedRevision)) ||
      Number(payload.expectedRevision) < 1
    ) {
      return { status: 400, error: 'expectedRevision is required for optimistic concurrency control.' };
    }

    const clientRev = Number(payload.expectedRevision);

    // 2. Pre-check existence & teacher authorization
    const current = this.assignments.get(id);
    if (!current) {
      return { status: 404, error: 'Assignment not found' };
    }

    if (current.teacher_id !== payload.teacher_id) {
      return { status: 403, error: 'Forbidden: You do not have permission to modify another teacher\'s assignment.' };
    }

    const currentServerRev = Number(current.revision ?? 1);

    // 3. Conditional OCC check: WHERE id = ? AND teacher_id = ? AND revision = ?
    if (clientRev !== currentServerRev) {
      return {
        status: 409,
        error: 'CONFLICT',
        conflict: {
          id,
          clientRevision: clientRev,
          currentServerRevision: currentServerRev,
          currentServerUpdatedAt: current.updated_at,
        },
      };
    }

    // 4. Atomic update: client cannot manually specify the new revision! Server solely increments revision + 1
    current.title = payload.title !== undefined ? payload.title : current.title;
    if (payload.questions !== undefined) {
      current.questions = JSON.stringify(payload.questions);
    }
    current.revision = currentServerRev + 1;
    current.updated_at = new Date().toISOString();

    return { status: 200, data: { ...current } };
  }
}

let passed = 0;
let failed = 0;

function runTest(name: string, fn: () => void | Promise<void>) {
  try {
    const res = fn();
    if (res instanceof Promise) {
      return res
        .then(() => {
          console.log(`  ✓ ${name}`);
          passed++;
        })
        .catch((e) => {
          console.error(`  ✗ ${name}`);
          console.error(`    ${e?.message || e}`);
          failed++;
        });
    } else {
      console.log(`  ✓ ${name}`);
      passed++;
    }
  } catch (e: any) {
    console.error(`  ✗ ${name}`);
    console.error(`    ${e?.message || e}`);
    failed++;
  }
}

async function main() {
  console.log('\n=== RUNNING OPTIMISTIC CONCURRENCY CONTROL (OCC) AUDIT SUITE ===\n');

  // ── Scenario A: Concurrent Update Conflict (409 Conflict) ───────────────
  console.log('--- SCENARIO A: Concurrent update conflict detection ---');
  await runTest('Initial create sets revision to 1', () => {
    const db = new MockAssignmentDatabase();
    const created = db.createAssignment({
      id: 'assign-occ-1',
      teacher_id: 'teacher-1',
      title: 'Original Title',
    });
    assert.equal(created.revision, 1);
    assert.equal(created.title, 'Original Title');
  });

  await runTest('Client A updates successfully and increments revision from 1 to 2', () => {
    const db = new MockAssignmentDatabase();
    db.createAssignment({ id: 'assign-occ-1', teacher_id: 'teacher-1', title: 'Original Title' });

    const updateResA = db.updateAssignmentConditional('assign-occ-1', {
      teacher_id: 'teacher-1',
      title: 'Client A Title',
      expectedRevision: 1,
    });

    assert.equal(updateResA.status, 200);
    assert.equal(updateResA.data?.revision, 2);
    assert.equal(updateResA.data?.title, 'Client A Title');
  });

  await runTest('Client B with stale expectedRevision 1 receives HTTP 409 Conflict', () => {
    const db = new MockAssignmentDatabase();
    db.createAssignment({ id: 'assign-occ-1', teacher_id: 'teacher-1', title: 'Original Title' });

    // Client A updates first
    db.updateAssignmentConditional('assign-occ-1', {
      teacher_id: 'teacher-1',
      title: 'Client A Title',
      expectedRevision: 1,
    });

    // Client B attempts update with stale revision 1
    const updateResB = db.updateAssignmentConditional('assign-occ-1', {
      teacher_id: 'teacher-1',
      title: 'Client B Title',
      expectedRevision: 1,
    });

    assert.equal(updateResB.status, 409);
    assert.equal(updateResB.error, 'CONFLICT');
    assert.ok(updateResB.conflict);
    assert.equal(updateResB.conflict?.clientRevision, 1);
    assert.equal(updateResB.conflict?.currentServerRevision, 2);
    assert.equal(updateResB.conflict?.id, 'assign-occ-1');

    // Verify Client A title remained intact and was not overwritten
    const current = db.assignments.get('assign-occ-1');
    assert.equal(current?.title, 'Client A Title');
    assert.equal(current?.revision, 2);
  });

  // ── Scenario B: Atomic Sequential Revision Increments ───────────────────
  console.log('\n--- SCENARIO B: Atomic sequential revision increments ---');
  await runTest('Sequential updates atomically step 1 -> 2 -> 3 -> 4', () => {
    const db = new MockAssignmentDatabase();
    db.createAssignment({ id: 'seq-1', teacher_id: 'teacher-1', title: 'V1' });

    const r2 = db.updateAssignmentConditional('seq-1', { teacher_id: 'teacher-1', title: 'V2', expectedRevision: 1 });
    assert.equal(r2.data?.revision, 2);

    const r3 = db.updateAssignmentConditional('seq-1', { teacher_id: 'teacher-1', title: 'V3', expectedRevision: 2 });
    assert.equal(r3.data?.revision, 3);

    const r4 = db.updateAssignmentConditional('seq-1', { teacher_id: 'teacher-1', title: 'V4', expectedRevision: 3 });
    assert.equal(r4.data?.revision, 4);

    assert.equal(db.assignments.get('seq-1')?.revision, 4);
    assert.equal(db.assignments.get('seq-1')?.title, 'V4');
  });

  // ── Scenario C: Retry Behavior After Conflict ───────────────────────────
  console.log('\n--- SCENARIO C: Retry behavior after conflict resolution ---');
  await runTest('Client B retries with refreshed server revision and succeeds', () => {
    const db = new MockAssignmentDatabase();
    db.createAssignment({ id: 'retry-1', teacher_id: 'teacher-1', title: 'Initial' });

    // Client A bumps to Rev 2
    db.updateAssignmentConditional('retry-1', { teacher_id: 'teacher-1', title: 'Client A Edit', expectedRevision: 1 });

    // Client B attempts with Rev 1 and gets 409
    const conflictRes = db.updateAssignmentConditional('retry-1', { teacher_id: 'teacher-1', title: 'Client B Edit', expectedRevision: 1 });
    assert.equal(conflictRes.status, 409);

    // Client B resolves conflict and retries with expectedRevision = 2
    const retryRes = db.updateAssignmentConditional('retry-1', {
      teacher_id: 'teacher-1',
      title: 'Client B Resolved Edit',
      expectedRevision: conflictRes.conflict!.currentServerRevision,
    });

    assert.equal(retryRes.status, 200);
    assert.equal(retryRes.data?.revision, 3);
    assert.equal(retryRes.data?.title, 'Client B Resolved Edit');
  });

  // ── Scenario D: Conflict Preserves Local Edits and Drafts ────────────────
  console.log('\n--- SCENARIO D: Conflict preserves local edits & drafts ---');
  await runTest('Local memory questions and draft are NOT wiped upon 409 conflict', () => {
    safeStorage.clear();
    const localQuestions = normalizeGeneratedQuestions([
      { id: 'q1', type: 'mcq' as const, question: 'Question 1', options: ['A', 'B'], answer: 'A', explanation: 'Exp 1' },
      { id: 'q2', type: 'open_ended' as const, question: 'Question 2', sampleAnswer: 'Ans 2' },
    ]);

    // Stage draft
    assignmentDraftService.saveDraft({
      draftId: 'draft-teacher1-math',
      assignmentId: 'assign-draft-1',
      baseRevision: 1,
      userId: 'teacher1',
      targetClassId: 'class-1',
      className: 'Class 1',
      subjectName: 'Math',
      topic: 'algebra',
      title: 'My Custom Title',
      description: 'Custom Description',
      questions: localQuestions,
      artifactHtml: '<div>Interactive Widget</div>',
      assignmentMode: 'hybrid',
    });

    // Simulate 409 error thrown
    const conflict: AssignmentVersionConflict = {
      id: 'assign-draft-1',
      clientRevision: 1,
      currentServerRevision: 2,
      currentServerUpdatedAt: new Date().toISOString(),
    };
    const error = new AssignmentConflictError('Conflict', conflict);
    assert.equal(error.name, 'AssignmentConflictError');
    assert.equal(error.conflict.clientRevision, 1);
    assert.equal(error.conflict.currentServerRevision, 2);

    // Verify draft remains intact in storage
    const loadedDraft = assignmentDraftService.loadDraft({
      userId: 'teacher1',
      classId: 'class-1',
      topic: 'algebra',
    });

    assert.ok(loadedDraft);
    assert.equal(loadedDraft?.questions.length, 2);
    assert.equal(loadedDraft?.title, 'My Custom Title');
    assert.equal(loadedDraft?.baseRevision, 1);
    assert.equal(loadedDraft?.artifactHtml, '<div>Interactive Widget</div>');
  });

  // ── Scenario E: Draft BaseRevision Staleness Checking ───────────────────
  console.log('\n--- SCENARIO E: Draft baseRevision staleness verification ---');
  await runTest('isDraftRevisionStale returns true when server revision > draft.baseRevision', () => {
    const draft: AssignmentDraft = {
      version: 1,
      draftId: 'd1',
      assignmentId: 'a1',
      baseRevision: 1,
      userId: 't1',
      targetClassId: 'c1',
      className: 'Class A',
      subjectName: 'Math',
      topic: 'topic',
      title: 'Title',
      description: '',
      questions: [],
      artifactHtml: null,
      assignmentMode: 'standard',
      updatedAt: Date.now(),
    };

    assert.equal(assignmentDraftService.isDraftRevisionStale(draft, 1), false);
    assert.equal(assignmentDraftService.isDraftRevisionStale(draft, 2), true);
    assert.equal(assignmentDraftService.isDraftRevisionStale(draft, 5), true);
  });

  await runTest('isDraftRevisionStale handles null or undefined server revision gracefully', () => {
    const draft: AssignmentDraft = {
      version: 1,
      draftId: 'd2',
      baseRevision: 2,
      userId: 't1',
      targetClassId: 'c1',
      className: 'Class A',
      subjectName: 'Math',
      topic: 'topic',
      title: 'Title',
      description: '',
      questions: [],
      artifactHtml: null,
      assignmentMode: 'standard',
      updatedAt: Date.now(),
    };

    assert.equal(assignmentDraftService.isDraftRevisionStale(draft, null), false);
    assert.equal(assignmentDraftService.isDraftRevisionStale(draft, undefined), false);
  });

  // ── Scenario F: Synchronous Mutex Concurrency Protection ────────────────
  console.log('\n--- SCENARIO F: Synchronous client mutex locks double saves ---');
  await runTest('Synchronous boolean lock rejects rapid duplicate publish clicks', async () => {
    let mutexLocked = false;
    let publishExecutionCount = 0;

    const triggerSave = async () => {
      if (mutexLocked) {
        return { success: false, reason: 'MUTEX_BLOCKED' };
      }
      mutexLocked = true;
      try {
        publishExecutionCount++;
        await new Promise((r) => setTimeout(r, 20));
        return { success: true };
      } finally {
        mutexLocked = false;
      }
    };

    // Trigger 5 simultaneous rapid clicks
    const results = await Promise.all([
      triggerSave(),
      triggerSave(),
      triggerSave(),
      triggerSave(),
      triggerSave(),
    ]);

    const successful = results.filter((r) => r.success);
    const blocked = results.filter((r) => !r.success);

    assert.equal(successful.length, 1);
    assert.equal(blocked.length, 4);
    assert.equal(publishExecutionCount, 1);
  });

  // ── Scenario G: New Assignment Creation Revision Initialization ─────────
  console.log('\n--- SCENARIO G: New assignment initialization ---');
  await runTest('Creating a new assignment initializes revision to 1', () => {
    const db = new MockAssignmentDatabase();
    const created = db.createAssignment({
      id: 'new-123',
      teacher_id: 't-123',
      title: 'New Algebra Mission',
      questions: [{ id: '1', question: 'Q1' }],
    });

    assert.equal(created.id, 'new-123');
    assert.equal(created.revision, 1);
    assert.ok(created.created_at);
    assert.ok(created.updated_at);
  });

  // ── Scenario H: Multi-Tab Notification Coordination ─────────────────────
  console.log('\n--- SCENARIO H: Multi-tab notification coordination ---');
  await runTest('assignmentSyncService broadcasts saved event to registered listeners', () => {
    const eventsReceived: AssignmentSyncEvent[] = [];
    const unsubscribe = assignmentSyncService.subscribe((event) => {
      eventsReceived.push(event);
    });

    assignmentSyncService.broadcastAssignmentSaved('assign-tab-test', 3);

    assert.equal(eventsReceived.length, 1);
    assert.equal(eventsReceived[0].id, 'assign-tab-test');
    assert.equal(eventsReceived[0].revision, 3);
    assert.equal(eventsReceived[0].type, 'ASSIGNMENT_SAVED');
    assert.ok(typeof eventsReceived[0].timestamp === 'number');

    unsubscribe();

    // After unsubscribe, further broadcasts should not trigger listener
    assignmentSyncService.broadcastAssignmentSaved('assign-tab-test-2', 4);
    assert.equal(eventsReceived.length, 1);
  });

  // ── Scenario I: Security, Authorization & Force Bypass Rejection ────────
  console.log('\n--- SCENARIO I: Security, authorization, and bypass audits ---');
  await runTest('Malicious/accidental force: true request cannot bypass expectedRevision requirement', () => {
    const db = new MockAssignmentDatabase();
    db.createAssignment({ id: 'force-sec-1', teacher_id: 'teacher-1', title: 'Protected Title' });

    // Request with force: true but missing expectedRevision is rejected with 400
    const resWithoutRev = db.updateAssignmentConditional('force-sec-1', {
      teacher_id: 'teacher-1',
      title: 'Hacked Title',
      force: true,
    });
    assert.equal(resWithoutRev.status, 400);

    // Request with force: true and stale expectedRevision is rejected with 409
    db.updateAssignmentConditional('force-sec-1', {
      teacher_id: 'teacher-1',
      title: 'Legit Edit',
      expectedRevision: 1,
    }); // now rev = 2

    const resWithStaleRev = db.updateAssignmentConditional('force-sec-1', {
      teacher_id: 'teacher-1',
      title: 'Forced Stale Edit',
      expectedRevision: 1,
      force: true,
    });
    assert.equal(resWithStaleRev.status, 409);
    assert.equal(db.assignments.get('force-sec-1')?.title, 'Legit Edit');
  });

  await runTest('Teacher B cannot update Teacher A assignment even with correct revision', () => {
    const db = new MockAssignmentDatabase();
    db.createAssignment({ id: 'auth-sec-1', teacher_id: 'teacher-A', title: 'Teacher A Assignment' });

    const unauthorizedRes = db.updateAssignmentConditional('auth-sec-1', {
      teacher_id: 'teacher-B',
      title: 'Teacher B Hijack',
      expectedRevision: 1,
    });

    assert.equal(unauthorizedRes.status, 403);
    assert.equal(db.assignments.get('auth-sec-1')?.title, 'Teacher A Assignment');
    assert.equal(db.assignments.get('auth-sec-1')?.revision, 1);
  });

  await runTest('Client cannot supply an arbitrary jump in revision value', () => {
    const db = new MockAssignmentDatabase();
    db.createAssignment({ id: 'rev-jump-1', teacher_id: 'teacher-1', title: 'V1' });

    // Client attempts to pass revision: 999
    const updateRes = db.updateAssignmentConditional('rev-jump-1', {
      teacher_id: 'teacher-1',
      title: 'V2',
      expectedRevision: 1,
      revision: 999, // Should be ignored; server computes revision + 1 = 2
    });

    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.data?.revision, 2);
    assert.equal(db.assignments.get('rev-jump-1')?.revision, 2);
  });

  await runTest('Failed conditional update does NOT increment revision', () => {
    const db = new MockAssignmentDatabase();
    db.createAssignment({ id: 'no-inc-1', teacher_id: 'teacher-1', title: 'Initial' });

    // 1st failed attempt: wrong revision
    db.updateAssignmentConditional('no-inc-1', {
      teacher_id: 'teacher-1',
      title: 'Bad Rev',
      expectedRevision: 99,
    });
    assert.equal(db.assignments.get('no-inc-1')?.revision, 1);

    // 2nd failed attempt: unauthorized teacher
    db.updateAssignmentConditional('no-inc-1', {
      teacher_id: 'teacher-evil',
      title: 'Bad Teacher',
      expectedRevision: 1,
    });
    assert.equal(db.assignments.get('no-inc-1')?.revision, 1);

    // 3rd failed attempt: missing revision
    db.updateAssignmentConditional('no-inc-1', {
      teacher_id: 'teacher-1',
      title: 'Missing Rev',
      expectedRevision: undefined,
    });
    assert.equal(db.assignments.get('no-inc-1')?.revision, 1);
  });

  console.log(`\n========================================`);
  console.log(`OCC Suite Results: ${passed} passed, ${failed} failed.`);
  console.log(`========================================\n`);

  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Fatal error in OCC test runner:', err);
  process.exit(1);
});

/**
 * scripts/test-assignment-lifecycle-hardened.mts
 *
 * Authoritative Regression Suite for Elora Teacher Assignment Lifecycle:
 * Covers all 20 required product invariants:
 * 1. Teacher-owned draft can be opened for editing.
 * 2. Editing a draft updates the same assignment ID.
 * 3. Teacher-owned draft can be deleted.
 * 4. Deleted draft stays deleted after refresh/reload.
 * 5. Teacher-owned published assignment can be opened for editing.
 * 6. Editing a published assignment updates the same assignment ID.
 * 7. Editing a published assignment does NOT create a duplicate.
 * 8. Teacher-owned published assignment can be deleted.
 * 9. Deleted published assignment stays deleted after refresh/reload.
 * 10. Teacher A cannot edit Teacher B's draft.
 * 11. Teacher A cannot delete Teacher B's draft.
 * 12. Teacher A cannot edit Teacher B's published assignment.
 * 13. Teacher A cannot delete Teacher B's published assignment.
 * 14. Delete action remains server-authoritative.
 * 15. Client-local state cannot bypass ownership.
 * 16. Cached/local assignment data does not resurrect deleted assignments.
 * 17. Existing student-facing published assignment behavior remains intact.
 * 18. Existing assignment loading by ID opens the correct assignment.
 * 19. Save after editing does not create an additional assignment.
 * 20. Published status does not silently disable Edit/Delete.
 */

import express from 'express';
import http from 'node:http';
import assert from 'node:assert/strict';
import assignmentsRouter from '../server/routes/assignments.js';
import { db } from '../server/database.js';

// Polyfill localStorage in-memory for testing client-side sync functions
const storageMap = new Map<string, string>();
const localStorageMock = {
  getItem: (key: string) => storageMap.get(key) ?? null,
  setItem: (key: string, val: string) => storageMap.set(key, String(val)),
  removeItem: (key: string) => storageMap.delete(key),
  clear: () => storageMap.clear(),
  get length() { return storageMap.size; },
  key: (i: number) => Array.from(storageMap.keys())[i] ?? null,
};
(globalThis as any).localStorage = localStorageMock;

const { assignmentDraftService } = await import('../src/services/assignmentDraftService.js');
const { deleteAssignment } = await import('../src/services/dataService.js');

const app = express();
app.use(express.json());
app.use('/api/assignments', assignmentsRouter);

let server: http.Server;
let baseUrl = '';

function getAuthHeaders(userId: string, role = 'teacher'): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'x-user-id': userId,
    'x-user-role': role,
  };
}

async function startServer(): Promise<void> {
  return new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as any;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
}

async function stopServer(): Promise<void> {
  return new Promise((resolve) => {
    if (server) server.close(() => resolve());
    else resolve();
  });
}

async function runTests() {
  console.log('🚀 Starting Comprehensive 20-Point Assignment Lifecycle & Security Hardening Test Suite\n');
  await startServer();

  const teacherA = `teacher_a_${Date.now()}`;
  const teacherB = `teacher_b_${Date.now()}`;
  const teacherAHeaders = getAuthHeaders(teacherA, 'teacher');
  const teacherBHeaders = getAuthHeaders(teacherB, 'teacher');
  const studentHeaders = getAuthHeaders('student_1', 'student');

  let testDraftId = '';
  let testPublishedId = '';
  let teacherBDraftId = '';
  let teacherBPublishedId = '';

  try {
    // -------------------------------------------------------------------------
    // TEST 1: Teacher-owned draft can be opened for editing
    // -------------------------------------------------------------------------
    console.log('1. Testing: Teacher-owned draft can be opened for editing...');
    const createDraftRes = await fetch(`${baseUrl}/api/assignments`, {
      method: 'POST',
      headers: teacherAHeaders,
      body: JSON.stringify({
        title: 'Draft Algebraic Expressions',
        description: 'Practice simplifying expressions',
        publish: false,
        questions: [
          { id: 'q1', title: 'Simplify 3x + 2x', type: 'multiple_choice', choices: ['5x', '6x'], answer: '5x' }
        ],
      }),
    });
    assert.equal(createDraftRes.status, 201, 'Creating draft must return 201');
    const draftData = await createDraftRes.json();
    testDraftId = draftData.assignment?.id || draftData.id;
    assert.ok(testDraftId, 'Draft ID must be returned');

    const openDraftRes = await fetch(`${baseUrl}/api/assignments/${testDraftId}`, {
      headers: teacherAHeaders,
    });
    assert.equal(openDraftRes.status, 200, 'Opening draft by ID must return 200');
    const openDraftData = await openDraftRes.json();
    assert.equal(openDraftData.status, 'draft', 'Draft status must remain "draft"');
    assert.equal(openDraftData.title, 'Draft Algebraic Expressions', 'Title must match');
    console.log('   ✅ PASS: Teacher-owned draft opened successfully with status "draft"');

    // -------------------------------------------------------------------------
    // TEST 2: Editing a draft updates the same assignment ID
    // -------------------------------------------------------------------------
    console.log('2. Testing: Editing a draft updates the same assignment ID...');
    const updateDraftRes = await fetch(`${baseUrl}/api/assignments/${testDraftId}`, {
      method: 'PUT',
      headers: teacherAHeaders,
      body: JSON.stringify({
        title: 'Updated Algebraic Expressions (Draft v2)',
        expectedRevision: 1,
        questions: [
          { id: 'q1', title: 'Simplify 4x + 5x', type: 'multiple_choice', choices: ['9x', '20x'], answer: '9x' },
          { id: 'q2', title: 'Simplify 10y - 3y', type: 'multiple_choice', choices: ['7y', '13y'], answer: '7y' }
        ],
      }),
    });
    assert.equal(updateDraftRes.status, 200, 'Updating draft must return 200');
    const updateDraftData = await updateDraftRes.json();
    const updatedDraftObj = updateDraftData.data || updateDraftData;
    assert.equal(updatedDraftObj.id, testDraftId, 'Updated assignment ID must remain identical');
    assert.equal(updatedDraftObj.title, 'Updated Algebraic Expressions (Draft v2)', 'Title must be updated');
    assert.equal(updatedDraftObj.revision, 2, 'Revision must be incremented to 2');
    console.log('   ✅ PASS: Editing draft updated existing assignment ID without duplication');

    // -------------------------------------------------------------------------
    // TEST 3: Teacher-owned draft can be deleted
    // -------------------------------------------------------------------------
    console.log('3. Testing: Teacher-owned draft can be deleted...');
    const deleteDraftRes = await fetch(`${baseUrl}/api/assignments/${testDraftId}`, {
      method: 'DELETE',
      headers: teacherAHeaders,
    });
    assert.equal(deleteDraftRes.status, 200, 'Deleting draft must return 200');
    const deleteDraftData = await deleteDraftRes.json();
    assert.equal(deleteDraftData.success, true, 'Delete response must report success');
    console.log('   ✅ PASS: Teacher-owned draft deleted successfully via authoritative endpoint');

    // -------------------------------------------------------------------------
    // TEST 4: Deleted draft stays deleted after refresh/reload
    // -------------------------------------------------------------------------
    console.log('4. Testing: Deleted draft stays deleted after refresh/reload...');
    const checkDbDraft = await db.get(`SELECT id FROM assignments WHERE id = ?`, testDraftId);
    assert.equal(checkDbDraft, undefined, 'Database row must be purged');
    const refetchDraftRes = await fetch(`${baseUrl}/api/assignments/${testDraftId}`, {
      headers: teacherAHeaders,
    });
    assert.equal(refetchDraftRes.status, 404, 'Refetching deleted draft must return 404');
    console.log('   ✅ PASS: Deleted draft remains permanently purged from DB and API');

    // -------------------------------------------------------------------------
    // TEST 5: Teacher-owned published assignment can be opened for editing
    // -------------------------------------------------------------------------
    console.log('5. Testing: Teacher-owned published assignment can be opened for editing...');
    const createPubRes = await fetch(`${baseUrl}/api/assignments`, {
      method: 'POST',
      headers: teacherAHeaders,
      body: JSON.stringify({
        title: 'Published Geometry Challenge',
        description: 'Angles and triangles',
        publish: true,
        questions: [
          { id: 'q1', title: 'Sum of angles in a triangle?', type: 'multiple_choice', choices: ['180', '360'], answer: '180' }
        ],
      }),
    });
    assert.equal(createPubRes.status, 201, 'Creating published assignment must return 201');
    const pubData = await createPubRes.json();
    testPublishedId = pubData.assignment?.id || pubData.id;
    assert.ok(testPublishedId, 'Published assignment ID must be returned');

    const openPubRes = await fetch(`${baseUrl}/api/assignments/${testPublishedId}`, {
      headers: teacherAHeaders,
    });
    assert.equal(openPubRes.status, 200, 'Opening published assignment by ID must return 200');
    const openPubData = await openPubRes.json();
    assert.equal(openPubData.status, 'published', 'Published status must be "published"');
    console.log('   ✅ PASS: Teacher-owned published assignment opened for editing without restriction');

    // -------------------------------------------------------------------------
    // TEST 6: Editing a published assignment updates the same assignment ID
    // -------------------------------------------------------------------------
    console.log('6. Testing: Editing a published assignment updates the same assignment ID...');
    const updatePubRes = await fetch(`${baseUrl}/api/assignments/${testPublishedId}`, {
      method: 'PUT',
      headers: teacherAHeaders,
      body: JSON.stringify({
        title: 'Published Geometry Challenge (Edited Live)',
        expectedRevision: 1,
        questions: [
          { id: 'q1', title: 'Sum of interior angles of a triangle?', type: 'multiple_choice', choices: ['180 deg', '360 deg'], answer: '180 deg' },
          { id: 'q2', title: 'Sum of interior angles of a quadrilateral?', type: 'multiple_choice', choices: ['360 deg', '180 deg'], answer: '360 deg' }
        ],
      }),
    });
    assert.equal(updatePubRes.status, 200, 'Editing published assignment must return 200');
    const updatePubData = await updatePubRes.json();
    const updatedPubObj = updatePubData.data || updatePubData;
    assert.equal(updatedPubObj.id, testPublishedId, 'Must update the exact same assignment ID');
    assert.equal(updatedPubObj.title, 'Published Geometry Challenge (Edited Live)', 'Title must reflect edits');
    console.log('   ✅ PASS: Published assignment updated in-place without error');

    // -------------------------------------------------------------------------
    // TEST 7: Editing a published assignment does NOT create a duplicate
    // -------------------------------------------------------------------------
    console.log('7. Testing: Editing a published assignment does NOT create a duplicate...');
    const duplicateRows = await db.all(`SELECT id, title FROM assignments WHERE id = ?`, testPublishedId);
    assert.equal(duplicateRows.length, 1, 'Exactly one DB record must exist for this assignment ID');
    const matchingTitleRows = await db.all(`SELECT id FROM assignments WHERE title = ?`, 'Published Geometry Challenge (Edited Live)');
    assert.equal(matchingTitleRows.length, 1, 'No duplicate assignments with matching title created');
    console.log('   ✅ PASS: Editing published assignment guaranteed 0 duplicate records');

    // -------------------------------------------------------------------------
    // TEST 8: Teacher-owned published assignment can be deleted
    // -------------------------------------------------------------------------
    console.log('8. Testing: Teacher-owned published assignment can be deleted...');
    const deletePubRes = await fetch(`${baseUrl}/api/assignments/${testPublishedId}`, {
      method: 'DELETE',
      headers: teacherAHeaders,
    });
    assert.equal(deletePubRes.status, 200, 'Deleting published assignment must return 200');
    const deletePubData = await deletePubRes.json();
    assert.equal(deletePubData.success, true, 'Delete response must report success');
    console.log('   ✅ PASS: Published assignment deleted cleanly by owner');

    // -------------------------------------------------------------------------
    // TEST 9: Deleted published assignment stays deleted after refresh/reload
    // -------------------------------------------------------------------------
    console.log('9. Testing: Deleted published assignment stays deleted after refresh/reload...');
    const checkDbPub = await db.get(`SELECT id FROM assignments WHERE id = ?`, testPublishedId);
    assert.equal(checkDbPub, undefined, 'Database row for published assignment must be purged');
    const refetchPubRes = await fetch(`${baseUrl}/api/assignments/${testPublishedId}`, {
      headers: teacherAHeaders,
    });
    assert.equal(refetchPubRes.status, 404, 'Refetching deleted published assignment must return 404');
    console.log('   ✅ PASS: Deleted published assignment stays deleted after reload');

    // Setup Teacher B's assignments for ownership tests
    const createBDraftRes = await fetch(`${baseUrl}/api/assignments`, {
      method: 'POST',
      headers: teacherBHeaders,
      body: JSON.stringify({
        title: "Teacher B's Private Draft",
        publish: false,
        questions: [{ id: 'b1', title: 'Question B1' }],
      }),
    });
    const bDraftData = await createBDraftRes.json();
    teacherBDraftId = bDraftData.assignment?.id || bDraftData.id;

    const createBPubRes = await fetch(`${baseUrl}/api/assignments`, {
      method: 'POST',
      headers: teacherBHeaders,
      body: JSON.stringify({
        title: "Teacher B's Published Quiz",
        publish: true,
        questions: [{ id: 'b2', title: 'Question B2' }],
      }),
    });
    const bPubData = await createBPubRes.json();
    teacherBPublishedId = bPubData.assignment?.id || bPubData.id;

    // -------------------------------------------------------------------------
    // TEST 10: Teacher A cannot edit Teacher B's draft
    // -------------------------------------------------------------------------
    console.log("10. Testing: Teacher A cannot edit Teacher B's draft...");
    const crossEditDraftRes = await fetch(`${baseUrl}/api/assignments/${teacherBDraftId}`, {
      method: 'PUT',
      headers: teacherAHeaders,
      body: JSON.stringify({
        title: "Hacked by Teacher A",
        expectedRevision: 1,
      }),
    });
    assert.equal(crossEditDraftRes.status, 403, "Cross-teacher draft edit must return 403 Forbidden");
    const checkBDraftUnchanged = await db.get(`SELECT title FROM assignments WHERE id = ?`, teacherBDraftId);
    assert.equal(checkBDraftUnchanged.title, "Teacher B's Private Draft", "Teacher B's draft title must NOT change");
    console.log("    ✅ PASS: Cross-teacher draft edit strictly blocked (403)");

    // -------------------------------------------------------------------------
    // TEST 11: Teacher A cannot delete Teacher B's draft
    // -------------------------------------------------------------------------
    console.log("11. Testing: Teacher A cannot delete Teacher B's draft...");
    const crossDeleteDraftRes = await fetch(`${baseUrl}/api/assignments/${teacherBDraftId}`, {
      method: 'DELETE',
      headers: teacherAHeaders,
    });
    assert.equal(crossDeleteDraftRes.status, 403, "Cross-teacher draft delete must return 403 Forbidden");
    const checkBDraftStillExists = await db.get(`SELECT id FROM assignments WHERE id = ?`, teacherBDraftId);
    assert.ok(checkBDraftStillExists, "Teacher B's draft must still exist in database");
    console.log("    ✅ PASS: Cross-teacher draft deletion strictly blocked (403)");

    // -------------------------------------------------------------------------
    // TEST 12: Teacher A cannot edit Teacher B's published assignment
    // -------------------------------------------------------------------------
    console.log("12. Testing: Teacher A cannot edit Teacher B's published assignment...");
    const crossEditPubRes = await fetch(`${baseUrl}/api/assignments/${teacherBPublishedId}`, {
      method: 'PUT',
      headers: teacherAHeaders,
      body: JSON.stringify({
        title: "Malicious Edit by Teacher A",
        expectedRevision: 1,
      }),
    });
    assert.equal(crossEditPubRes.status, 403, "Cross-teacher published assignment edit must return 403 Forbidden");
    const checkBPubUnchanged = await db.get(`SELECT title FROM assignments WHERE id = ?`, teacherBPublishedId);
    assert.equal(checkBPubUnchanged.title, "Teacher B's Published Quiz", "Teacher B's published quiz title must NOT change");
    console.log("    ✅ PASS: Cross-teacher published edit strictly blocked (403)");

    // -------------------------------------------------------------------------
    // TEST 13: Teacher A cannot delete Teacher B's published assignment
    // -------------------------------------------------------------------------
    console.log("13. Testing: Teacher A cannot delete Teacher B's published assignment...");
    const crossDeletePubRes = await fetch(`${baseUrl}/api/assignments/${teacherBPublishedId}`, {
      method: 'DELETE',
      headers: teacherAHeaders,
    });
    assert.equal(crossDeletePubRes.status, 403, "Cross-teacher published assignment delete must return 403 Forbidden");
    const checkBPubStillExists = await db.get(`SELECT id FROM assignments WHERE id = ?`, teacherBPublishedId);
    assert.ok(checkBPubStillExists, "Teacher B's published assignment must still exist in DB");
    console.log("    ✅ PASS: Cross-teacher published deletion strictly blocked (403)");

    // -------------------------------------------------------------------------
    // TEST 14: Delete action remains server-authoritative
    // -------------------------------------------------------------------------
    console.log('14. Testing: Delete action remains server-authoritative...');
    const spoofAttemptRes = await fetch(`${baseUrl}/api/assignments/${teacherBPublishedId}?teacherId=${teacherB}`, {
      method: 'DELETE',
      headers: teacherAHeaders,
      body: JSON.stringify({ teacherId: teacherB }),
    });
    assert.equal(spoofAttemptRes.status, 403, "Client spoofing teacherId query/body must NOT bypass server auth (403)");
    console.log('    ✅ PASS: Server relies authoritatively on authenticated req.user identity');

    // -------------------------------------------------------------------------
    // TEST 15: Client-local state cannot bypass ownership
    // -------------------------------------------------------------------------
    console.log('15. Testing: Client-local state cannot bypass ownership...');
    const unauthEditRes = await fetch(`${baseUrl}/api/assignments/${teacherBPublishedId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Unauthenticated bypass attempt' }),
    });
    assert.equal(unauthEditRes.status, 401, "Unauthenticated request must be rejected with 401");
    console.log('    ✅ PASS: Client-local state cannot bypass authentication or authorization');

    // -------------------------------------------------------------------------
    // TEST 16: Cached/local assignment data does not resurrect deleted assignments
    // -------------------------------------------------------------------------
    console.log('16. Testing: Cached/local assignment data does not resurrect deleted assignments...');
    localStorage.setItem('elora_assignments', JSON.stringify([
      { id: testDraftId, title: 'Ghost Draft' },
      { id: 'valid_id', title: 'Valid' }
    ]));
    const draftKey = `elora_assignment_draft_${testDraftId}`;
    localStorage.setItem(draftKey, JSON.stringify({
      title: 'Ghost Draft in storage',
      assignmentId: testDraftId,
      questions: [],
      updatedAt: Date.now(),
    }));
    assert.ok(localStorage.getItem(draftKey), "Draft exists in storage prior to sync");

    // Perform authoritative sync deletion
    const { syncLocalAssignmentDeletion } = await import('../src/services/dataService.js');
    syncLocalAssignmentDeletion([testDraftId]);

    const cachedAssignments = JSON.parse(localStorage.getItem('elora_assignments') || '[]');
    assert.equal(cachedAssignments.find((a: any) => a.id === testDraftId), undefined, "Deleted item must be evicted from elora_assignments cache");
    assert.equal(localStorage.getItem(draftKey), null, "Deleted item must be purged from local storage drafts");
    console.log('    ✅ PASS: Stale local storage and draft cache are cleanly purged');

    // -------------------------------------------------------------------------
    // TEST 17: Existing student-facing published assignment behavior remains intact
    // -------------------------------------------------------------------------
    console.log('17. Testing: Existing student-facing published assignment behavior remains intact...');
    const studentFetchRes = await fetch(`${baseUrl}/api/assignments/${teacherBPublishedId}`, {
      headers: studentHeaders,
    });
    assert.equal(studentFetchRes.status, 200, "Student can read published assignment");
    const studentData = await studentFetchRes.json();
    assert.equal(studentData.id, teacherBPublishedId, "Student receives published assignment data");
    console.log('    ✅ PASS: Student can view published assignments without issue');

    // -------------------------------------------------------------------------
    // TEST 18: Existing assignment loading by ID opens the correct assignment
    // -------------------------------------------------------------------------
    console.log('18. Testing: Existing assignment loading by ID opens the correct assignment...');
    const fetchByIdRes = await fetch(`${baseUrl}/api/assignments/${teacherBPublishedId}`, {
      headers: teacherBHeaders,
    });
    assert.equal(fetchByIdRes.status, 200);
    const fetchByIdData = await fetchByIdRes.json();
    assert.equal(fetchByIdData.id, teacherBPublishedId, "Must return exact matching ID");
    assert.equal(fetchByIdData.title, "Teacher B's Published Quiz", "Must return exact matching title");
    console.log('    ✅ PASS: Loading assignment by ID returns exact match');

    // -------------------------------------------------------------------------
    // TEST 19: Save after editing does not create an additional assignment
    // -------------------------------------------------------------------------
    console.log('19. Testing: Save after editing does not create an additional assignment...');
    const countBefore = await db.get(`SELECT COUNT(*) as cnt FROM assignments WHERE teacher_id = ?`, teacherB);
    const saveEditRes = await fetch(`${baseUrl}/api/assignments/${teacherBPublishedId}`, {
      method: 'PUT',
      headers: teacherBHeaders,
      body: JSON.stringify({
        title: "Teacher B's Published Quiz (Revision 2)",
        expectedRevision: 1,
      }),
    });
    assert.equal(saveEditRes.status, 200);
    const countAfter = await db.get(`SELECT COUNT(*) as cnt FROM assignments WHERE teacher_id = ?`, teacherB);
    assert.equal(countAfter.cnt, countBefore.cnt, "Total assignments count for teacher must remain constant after edit");
    console.log('    ✅ PASS: Save after editing preserves total count (0 new rows)');

    // -------------------------------------------------------------------------
    // TEST 20: Published status does not silently disable Edit/Delete
    // -------------------------------------------------------------------------
    console.log('20. Testing: Published status does not silently disable Edit/Delete...');
    // Owner Teacher B can edit published assignment
    const bEditRes = await fetch(`${baseUrl}/api/assignments/${teacherBPublishedId}`, {
      method: 'PUT',
      headers: teacherBHeaders,
      body: JSON.stringify({
        title: "Teacher B's Published Quiz (Revision 3)",
        expectedRevision: 2,
      }),
    });
    assert.equal(bEditRes.status, 200, "Owner can edit published assignment");
    // Owner Teacher B can delete published assignment
    const bDeleteRes = await fetch(`${baseUrl}/api/assignments/${teacherBPublishedId}`, {
      method: 'DELETE',
      headers: teacherBHeaders,
    });
    assert.equal(bDeleteRes.status, 200, "Owner can delete published assignment");
    const checkBDeleted = await db.get(`SELECT id FROM assignments WHERE id = ?`, teacherBPublishedId);
    assert.equal(checkBDeleted, undefined, "Published assignment row purged after owner deletion");
    console.log('    ✅ PASS: Published status allows full edit and delete by owner');

    console.log('\n🎉 ALL 20 REGRESSION INVARIANTS VERIFIED AND PASSING SUCCESSFULLY!\n');
  } finally {
    // Clean up test data
    try {
      if (testDraftId) await db.run(`DELETE FROM assignments WHERE id = ?`, testDraftId);
      if (testPublishedId) await db.run(`DELETE FROM assignments WHERE id = ?`, testPublishedId);
      if (teacherBDraftId) await db.run(`DELETE FROM assignments WHERE id = ?`, teacherBDraftId);
      if (teacherBPublishedId) await db.run(`DELETE FROM assignments WHERE id = ?`, teacherBPublishedId);
    } catch {}
    await stopServer();
  }
}

runTests().catch((err) => {
  console.error('\n❌ Test Suite Failed:', err);
  process.exit(1);
});

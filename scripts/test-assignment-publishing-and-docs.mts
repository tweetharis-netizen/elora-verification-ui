/**
 * scripts/test-assignment-publishing-and-docs.mts
 *
 * End-to-end audit test suite verifying:
 * 1. Assignment publishing flow with OCC revision checking and status transition
 * 2. Classroom ID persistence (including non-UUID demo/founder class IDs like demo-class-1)
 * 3. Reward XP / Badge persistence
 * 4. OCC conflict prevention (HTTP 409)
 * 5. Re-opening assignment from database
 * 6. Assignment rename and duplication
 * 7. Single and bulk deletion with server-authoritative authentication & ownership checks
 */

import express from 'express';
import assert from 'node:assert/strict';
import assignmentsRouter from '../server/routes/assignments.js';

const app = express();
app.use(express.json());
app.use('/api/assignments', assignmentsRouter);

function getAuthHeaders(userId: string, role = 'teacher'): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'x-user-id': userId,
    'x-user-role': role,
  };
}

async function runTests() {
  console.log('🚀 ======================================================================');
  console.log('   ASSIGNMENT PUBLISHING & DOCUMENTS MANAGEMENT AUDIT SUITE');
  console.log('======================================================================\n');

  const server = app.listen(0);
  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const teacherA = 'test-teacher-alpha';
  const teacherB = 'test-teacher-beta';

  try {
    // ── Test 1: Assignment Creation with non-UUID classroom ─────────────────────
    console.log('📋 Test 1: Assignment Creation with non-UUID Classroom (demo-class-1)');
    const createRes = await fetch(`${baseUrl}/api/assignments`, {
      method: 'POST',
      headers: getAuthHeaders(teacherA),
      body: JSON.stringify({
        classId: 'demo-class-1',
        title: 'Photosynthesis & Light Reactions Lab',
        description: 'Explore the photochemical phase of photosynthesis.',
        assignmentMode: 'hybrid',
        artifactHtml: '<div>Interactive Simulation</div>',
        status: 'draft',
        rewardXp: 150,
        rewardBadge: 'Junior Botanist',
        questions: [
          {
            id: 'q1',
            questionText: 'What is the primary byproduct of light-dependent reactions?',
            type: 'multiple_choice',
            options: ['Oxygen', 'Carbon Dioxide', 'Glucose', 'Methane'],
            correctAnswer: 'Oxygen',
          },
        ],
      }),
    });

    assert.equal(createRes.status, 201, `Expected 201 Created, got ${createRes.status}`);
    const createdJson = await createRes.json();
    const createdAssignment = createdJson.data || createdJson;
    assert.ok(createdAssignment.id, 'Assignment should have an ID');
    assert.equal(createdAssignment.status, 'draft', 'Initial status should be draft');
    assert.equal(createdAssignment.class_id, 'demo-class-1', 'Class ID should be preserved');
    assert.equal(createdAssignment.revision, 1, 'Initial revision should be 1');
    assert.equal(createdAssignment.reward_xp, 150, 'Reward XP should be 150');
    assert.equal(createdAssignment.reward_badge, 'Junior Botanist', 'Badge should match');
    console.log('  ✓ Assignment draft created with non-UUID class_id demo-class-1');
    console.log('  ✓ Initial revision set to 1, status is draft');

    const assignmentId = createdAssignment.id;

    // ── Test 2: Assignment Publishing with OCC & Status Transition ───────────────
    console.log('\n📋 Test 2: Assignment Publishing with Status Transition to "published"');
    const publishRes = await fetch(`${baseUrl}/api/assignments/${assignmentId}`, {
      method: 'PUT',
      headers: getAuthHeaders(teacherA),
      body: JSON.stringify({
        status: 'published',
        expectedRevision: 1,
        title: 'Photosynthesis & Light Reactions Lab (Official)',
        classId: 'demo-class-1',
        rewardXp: 200,
        rewardBadge: 'Master Botanist',
        questions: [
          {
            id: 'q1',
            questionText: 'What is the primary byproduct of light-dependent reactions?',
            type: 'multiple_choice',
            options: ['Oxygen', 'Carbon Dioxide', 'Glucose', 'Methane'],
            correctAnswer: 'Oxygen',
          },
          {
            id: 'q2',
            questionText: 'Where do light-dependent reactions occur in a plant cell?',
            type: 'multiple_choice',
            options: ['Thylakoid Membrane', 'Stroma', 'Mitochondria', 'Cytosol'],
            correctAnswer: 'Thylakoid Membrane',
          },
        ],
      }),
    });

    assert.equal(publishRes.status, 200, `Expected 200 OK from publish, got ${publishRes.status}`);
    const publishJson = await publishRes.json();
    const publishedAssignment = publishJson.data || publishJson;
    assert.equal(publishedAssignment.status, 'published', 'Status must transition to published');
    assert.equal(publishedAssignment.revision, 2, 'Revision should increment from 1 to 2');
    assert.equal(publishedAssignment.class_id, 'demo-class-1', 'Class ID demo-class-1 must be persisted');
    assert.equal(publishedAssignment.reward_xp, 200, 'Updated reward XP persisted');
    assert.equal(publishedAssignment.reward_badge, 'Master Botanist', 'Updated reward badge persisted');
    console.log('  ✓ Assignment successfully transitioned to published status');
    console.log('  ✓ Revision atomically incremented from 1 to 2');
    console.log('  ✓ Classroom demo-class-1, XP, and badge persisted correctly');

    // ── Test 3: OCC Stale Revision Rejection ────────────────────────────────────
    console.log('\n📋 Test 3: OCC Stale Revision Rejection (HTTP 409)');
    const staleRes = await fetch(`${baseUrl}/api/assignments/${assignmentId}`, {
      method: 'PUT',
      headers: getAuthHeaders(teacherA),
      body: JSON.stringify({
        status: 'published',
        expectedRevision: 1, // Stale! Revision is now 2
        title: 'Concurrent Collision Attempt',
      }),
    });

    assert.equal(staleRes.status, 409, `Expected 409 Conflict for stale revision, got ${staleRes.status}`);
    const conflictBody = await staleRes.json();
    assert.equal(conflictBody.code, 'VERSION_CONFLICT', 'Code should be VERSION_CONFLICT');
    assert.equal(conflictBody.conflict?.currentServerRevision ?? conflictBody.currentRevision, 2, 'Current revision should report 2');
    console.log('  ✓ Stale expectedRevision 1 correctly rejected with HTTP 409 Conflict');
    console.log('  ✓ Truthful conflict details returned with currentRevision: 2');

    // ── Test 4: Re-opening Assignment from Documents Page ───────────────────────
    console.log('\n📋 Test 4: Re-opening Published Assignment from Server');
    const getRes = await fetch(`${baseUrl}/api/assignments/${assignmentId}`, {
      headers: getAuthHeaders(teacherA),
    });

    assert.equal(getRes.status, 200, `Expected 200 OK fetching assignment, got ${getRes.status}`);
    const fetchedDoc = await getRes.json();
    assert.equal(fetchedDoc.id, assignmentId);
    assert.equal(fetchedDoc.status, 'published');
    assert.equal(fetchedDoc.class_id, 'demo-class-1');
    assert.equal(fetchedDoc.revision, 2);
    const parsedQuestions = typeof fetchedDoc.questions === 'string' ? JSON.parse(fetchedDoc.questions) : fetchedDoc.questions;
    assert.equal(parsedQuestions.length, 2, 'Should load all 2 questions');
    console.log('  ✓ Re-opened assignment has status published, class_id demo-class-1, 2 questions');

    // ── Test 5: Rename Document Action ──────────────────────────────────────────
    console.log('\n📋 Test 5: Rename Document Action via PUT');
    const renameRes = await fetch(`${baseUrl}/api/assignments/${assignmentId}`, {
      method: 'PUT',
      headers: getAuthHeaders(teacherA),
      body: JSON.stringify({
        title: 'Cellular Energetics: Photosynthesis Lab',
        expectedRevision: 2,
      }),
    });

    assert.equal(renameRes.status, 200);
    const renameJson = await renameRes.json();
    const renamedDoc = renameJson.data || renameJson;
    assert.equal(renamedDoc.title, 'Cellular Energetics: Photosynthesis Lab');
    assert.equal(renamedDoc.revision, 3, 'Revision should increment to 3');
    console.log('  ✓ Assignment renamed successfully, revision incremented to 3');

    // ── Test 6: Authorization Checks (Teacher B cannot edit Teacher A assignment) ─
    console.log('\n📋 Test 6: Cross-Teacher Ownership Enforcement');
    const unauthorizedEdit = await fetch(`${baseUrl}/api/assignments/${assignmentId}`, {
      method: 'PUT',
      headers: getAuthHeaders(teacherB),
      body: JSON.stringify({
        title: 'Hacked Title',
        expectedRevision: 3,
      }),
    });
    assert.equal(unauthorizedEdit.status, 403, `Expected 403 Forbidden, got ${unauthorizedEdit.status}`);
    console.log('  ✓ Teacher B cannot modify Teacher A assignment (HTTP 403)');

    const unauthorizedDelete = await fetch(`${baseUrl}/api/assignments/${assignmentId}`, {
      method: 'DELETE',
      headers: getAuthHeaders(teacherB),
    });
    assert.equal(unauthorizedDelete.status, 403, `Expected 403 Forbidden, got ${unauthorizedDelete.status}`);
    console.log('  ✓ Teacher B cannot delete Teacher A assignment (HTTP 403)');

    // ── Test 7: Bulk Deletion Endpoint ──────────────────────────────────────────
    console.log('\n📋 Test 7: Bulk Deletion with Ownership Checks');
    const extra1Res = await fetch(`${baseUrl}/api/assignments`, {
      method: 'POST',
      headers: getAuthHeaders(teacherA),
      body: JSON.stringify({ title: 'Draft to delete 1', status: 'draft' }),
    });
    const extra2Res = await fetch(`${baseUrl}/api/assignments`, {
      method: 'POST',
      headers: getAuthHeaders(teacherA),
      body: JSON.stringify({ title: 'Draft to delete 2', status: 'draft' }),
    });
    const extra1Json = await extra1Res.json();
    const extra2Json = await extra2Res.json();
    const extra1 = extra1Json.data || extra1Json;
    const extra2 = extra2Json.data || extra2Json;

    const bulkRes = await fetch(`${baseUrl}/api/assignments/bulk-delete`, {
      method: 'POST',
      headers: getAuthHeaders(teacherA),
      body: JSON.stringify({ ids: [extra1.id, extra2.id] }),
    });

    assert.equal(bulkRes.status, 200);
    const bulkData = await bulkRes.json();
    assert.deepEqual(bulkData.deletedIds.sort(), [extra1.id, extra2.id].sort());
    console.log('  ✓ Successfully bulk deleted 2 owned assignments');

    // ── Test 8: Single Deletion by Owner ────────────────────────────────────────
    console.log('\n📋 Test 8: Single Deletion by Owner');
    const deleteRes = await fetch(`${baseUrl}/api/assignments/${assignmentId}`, {
      method: 'DELETE',
      headers: getAuthHeaders(teacherA),
    });
    assert.equal(deleteRes.status, 200);

    const getAfterDelete = await fetch(`${baseUrl}/api/assignments/${assignmentId}`, {
      headers: getAuthHeaders(teacherA),
    });
    assert.equal(getAfterDelete.status, 404, 'Deleted assignment must return 404');
    console.log('  ✓ Single deletion verified, subsequent GET returns 404');

    console.log('\n──────────────────────────────────────────────────────────────────────');
    console.log('🎉 ALL ASSIGNMENT PUBLISHING & DOCS MANAGEMENT AUDITS PASSED (8/8)!');
    console.log('──────────────────────────────────────────────────────────────────────');
  } finally {
    server.close();
  }
}

runTests().catch((err) => {
  console.error('\n❌ Test Suite Failed:', err);
  process.exit(1);
});

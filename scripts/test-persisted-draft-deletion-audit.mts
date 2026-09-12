/**
 * scripts/test-persisted-draft-deletion-audit.mts
 * 
 * Deep Persistence Verification for Assignment Draft Deletion
 * Targets the live local backend server (http://localhost:4000) and asserts against
 * the actual persisted database rows in SQLite:
 * 
 * 1. Create real draft -> confirm DB row exists
 * 2. Delete -> confirm DELETE response (200 OK)
 * 3. Confirm DB row no longer exists in SQLite
 * 4. Refresh -> confirm it stays absent
 * 5. Bulk deletion against DB rows
 * 6. Ownership protection (non-owner deletion blocked with 403 Forbidden, row preserved)
 */

import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { sqliteDb, withTransaction } from '../server/database.js';

console.log('🗑️ ======================================================================');
console.log('   PERSISTED DRAFT DELETION & ZERO-RESURRECTION AUDIT SUITE');
console.log('======================================================================\n');

let passed = 0;

async function it(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (err: any) {
    console.error(`  ✗ ${name}`);
    console.error(`    ${err.message}`);
    process.exit(1);
  }
}

const baseUrl = 'http://localhost:4000';

async function runSuite() {
  const teacherA = randomUUID();
  const teacherB = randomUUID();
  const classA = `class_del_${Date.now()}`;
  const joinCode = `JD-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
  const accessCode = `AD${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

  // Seed users & class directly in SQLite
  await sqliteDb.prepare(`INSERT INTO users (id, name, email, role) VALUES (?, 'Teacher A', ?, 'teacher')`).run(teacherA, `a_${teacherA}@del.com`);
  await sqliteDb.prepare(`INSERT INTO users (id, name, email, role) VALUES (?, 'Teacher B', ?, 'teacher')`).run(teacherB, `b_${teacherB}@del.com`);
  await sqliteDb.prepare(`INSERT INTO classes (id, name, subject, teacher_id, join_code, access_code) VALUES (?, 'Class Del', 'General', ?, ?, ?)`).run(classA, teacherA, joinCode, accessCode);

  const authHeadersA = {
    'Content-Type': 'application/json',
    'x-user-id': teacherA,
    'x-user-role': 'teacher'
  };

  const authHeadersB = {
    'Content-Type': 'application/json',
    'x-user-id': teacherB,
    'x-user-role': 'teacher'
  };

  // 1. Single Draft Deletion Lifecycle
  await it('1. Real draft created -> confirmed in DB -> deleted -> confirmed deleted from DB -> refreshed absent', async () => {
    const draftId = `draft_${Date.now()}_1`;
    
    // Create real draft in database
    await withTransaction(async () => {
      await sqliteDb.prepare(`
        INSERT INTO assignments (id, teacher_id, title, description, due_date, class_id, status, assignment_mode, revision, created_at, updated_at)
        VALUES (?, ?, 'Photosynthesis Lab Draft', 'Lab report draft', datetime('now', '+2 days'), ?, 'draft', 'standard', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      `).run(draftId, teacherA, classA);
    });

    // Confirm DB row exists
    const rowBefore = await sqliteDb.prepare(`SELECT * FROM assignments WHERE id = ?`).get(draftId) as any;
    assert.ok(rowBefore, 'Draft row MUST exist in database after insert');
    assert.equal(rowBefore.id, draftId, 'Draft ID matches');
    assert.equal(rowBefore.status, 'draft', 'Status is draft');
    assert.equal(rowBefore.teacher_id, teacherA, 'Teacher ID matches owner');

    // Issue DELETE request to endpoint
    const res = await fetch(`${baseUrl}/api/assignments/${draftId}`, {
      method: 'DELETE',
      headers: authHeadersA
    });
    assert.equal(res.status, 200, `Expected 200 DELETE response, got ${res.status}`);
    const resJson = await res.json() as any;
    assert.equal(resJson.success, true, 'DELETE response success must be true');
    assert.equal(resJson.id, draftId, 'DELETE response echoed deleted ID');

    // Confirm DB row NO LONGER EXISTS
    const rowAfter = await sqliteDb.prepare(`SELECT * FROM assignments WHERE id = ?`).get(draftId) as any;
    assert.equal(rowAfter, undefined, 'Draft row MUST NOT exist in database after deletion');

    // Refresh: query assignments list via GET endpoint
    const getRes = await fetch(`${baseUrl}/api/assignments?role=teacher`, {
      headers: authHeadersA
    });
    assert.equal(getRes.status, 200, 'GET assignments succeeded');
    const getJson = await getRes.json() as any;
    const items = getJson.data || getJson;
    assert(!items.some((a: any) => a.id === draftId), 'Refreshed assignment list MUST NOT contain deleted draft');

    // Refresh: query DB directly
    const rowRefresh = await sqliteDb.prepare(`SELECT * FROM assignments WHERE id = ?`).get(draftId) as any;
    assert.equal(rowRefresh, undefined, 'Direct DB query on refresh confirms draft remains absent');
  });

  // 2. Ownership enforcement on deletion
  await it('2. Non-owner teacher cannot delete draft (403 Forbidden, DB row intact)', async () => {
    const protectedDraftId = `draft_${Date.now()}_prot`;

    await withTransaction(async () => {
      await sqliteDb.prepare(`
        INSERT INTO assignments (id, teacher_id, title, description, due_date, class_id, status, assignment_mode, revision, created_at, updated_at)
        VALUES (?, ?, 'Protected Draft', 'Should not be deletable by B', datetime('now', '+2 days'), ?, 'draft', 'standard', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      `).run(protectedDraftId, teacherA, classA);
    });

    // Confirm row exists
    const before = await sqliteDb.prepare(`SELECT * FROM assignments WHERE id = ?`).get(protectedDraftId) as any;
    assert.ok(before, 'Protected draft exists in DB');

    // Teacher B attempts to delete Teacher A's draft
    const res = await fetch(`${baseUrl}/api/assignments/${protectedDraftId}`, {
      method: 'DELETE',
      headers: authHeadersB
    });
    assert.equal(res.status, 403, `Expected 403 Forbidden, got ${res.status}`);
    const json = await res.json() as any;
    assert.equal(json.error, 'FORBIDDEN', 'Error code must be FORBIDDEN');

    // Confirm DB row is STILL INTACT
    const after = await sqliteDb.prepare(`SELECT * FROM assignments WHERE id = ?`).get(protectedDraftId) as any;
    assert.ok(after, 'Draft row MUST REMAIN INTACT in database after rejected deletion');
    assert.equal(after.id, protectedDraftId, 'Draft preserved in DB');

    // Cleanup by authorized owner
    await sqliteDb.prepare(`DELETE FROM assignments WHERE id = ?`).run(protectedDraftId);
  });

  // 3. Bulk Deletion Lifecycle
  await it('3. Bulk delete multiple drafts -> all deleted from DB -> refreshed absent', async () => {
    const bDraft1 = `bulk_draft_${Date.now()}_1`;
    const bDraft2 = `bulk_draft_${Date.now()}_2`;
    const bDraft3 = `bulk_draft_${Date.now()}_3`;

    for (const dId of [bDraft1, bDraft2, bDraft3]) {
      await sqliteDb.prepare(`
        INSERT INTO assignments (id, teacher_id, title, description, due_date, class_id, status, assignment_mode, revision, created_at, updated_at)
        VALUES (?, ?, 'Bulk Draft', 'Draft', datetime('now', '+2 days'), ?, 'draft', 'standard', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      `).run(dId, teacherA, classA);
    }

    // Confirm all 3 exist in DB
    const countBefore = await sqliteDb.prepare(
      `SELECT COUNT(*) as cnt FROM assignments WHERE id IN (?, ?, ?)`
    ).get(bDraft1, bDraft2, bDraft3) as any;
    assert.equal(countBefore.cnt, 3, 'All 3 drafts exist in DB before bulk delete');

    // Execute bulk delete
    const res = await fetch(`${baseUrl}/api/assignments/bulk-delete`, {
      method: 'POST',
      headers: authHeadersA,
      body: JSON.stringify({ ids: [bDraft1, bDraft2, bDraft3] })
    });
    assert.equal(res.status, 200, `Expected 200 from bulk-delete, got ${res.status}`);
    const json = await res.json() as any;
    assert.equal(json.success, true, 'Bulk delete success is true');
    assert.equal(json.deletedCount, 3, 'deletedCount is 3');

    // Confirm all 3 rows NO LONGER EXIST in DB
    const countAfter = await sqliteDb.prepare(
      `SELECT COUNT(*) as cnt FROM assignments WHERE id IN (?, ?, ?)`
    ).get(bDraft1, bDraft2, bDraft3) as any;
    assert.equal(countAfter.cnt, 0, 'Zero drafts exist in DB after bulk delete');

    // Refresh test
    const getRes = await fetch(`${baseUrl}/api/assignments?role=teacher`, {
      headers: authHeadersA
    });
    const getJson = await getRes.json() as any;
    const items = getJson.data || getJson;
    assert(!items.some((a: any) => [bDraft1, bDraft2, bDraft3].includes(a.id)), 'None of bulk deleted drafts appear on refresh');
  });

  // Cleanup
  await sqliteDb.prepare(`DELETE FROM classes WHERE id = ?`).run(classA);
  await sqliteDb.prepare(`DELETE FROM users WHERE id IN (?, ?)`).run(teacherA, teacherB);

  console.log('\n──────────────────────────────────────────────────────────────────────');
  console.log(`🎉 ALL ${passed} PERSISTED DRAFT DELETION AUDITS PASSED (${passed}/${passed})!`);
  console.log('──────────────────────────────────────────────────────────────────────\n');
}

runSuite().catch(err => {
  console.error('Test runner failed:', err);
  process.exit(1);
});

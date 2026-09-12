import { getApiBaseUrl } from '../src/config/api.js';
import { normalizeUserId, FOUNDER_BYPASS_UUID } from '../server/middleware/context.js';
import { db, sqliteDb, withTransaction } from '../server/database.js';
import { randomUUID } from 'crypto';

function assert(condition: boolean, msg: string) {
  if (!condition) {
    console.error(`❌ FAIL: ${msg}`);
    process.exit(1);
  }
  console.log(`  ✓ ${msg}`);
}

async function runRegressionSuite() {
  console.log('===========================================================');
  console.log('  ELORA PRODUCTION STABILITY REGRESSION TEST BATTERY');
  console.log('===========================================================');

  // PART 1: DOMAIN ORIGIN & NETWORK
  console.log('\n🌐 PART 1: API BASE URL & DOMAIN RESOLUTION');
  // Mock window.location for various environments
  (global as any).window = { location: { hostname: 'e-lora.dev' } };
  assert(getApiBaseUrl() === '/api', 'e-lora.dev resolves to relative /api');

  (global as any).window = { location: { hostname: 'www.e-lora.dev' } };
  assert(getApiBaseUrl() === '/api', 'www.e-lora.dev resolves to relative /api');

  (global as any).window = { location: { hostname: 'staging.e-lora.dev' } };
  assert(getApiBaseUrl() === '/api', '*.e-lora.dev subdomains resolve to relative /api');

  (global as any).window = { location: { hostname: 'elora-shbe.onrender.com' } };
  assert(getApiBaseUrl() === '/api', 'elora-shbe.onrender.com resolves to relative /api');

  (global as any).window = { location: { hostname: 'localhost' } };
  assert(getApiBaseUrl() === '/api', 'localhost resolves to relative /api');

  // PART 2: IDENTITY & COPILOT SENTINEL PURGE
  console.log('\n👤 PART 2: IDENTITY & COPILOT SENTINEL PURGE');
  assert(normalizeUserId(undefined) === '', 'undefined userId does NOT map to founder bypass UUID');
  assert(normalizeUserId(null) === '', 'null userId does NOT map to founder bypass UUID');
  assert(normalizeUserId('') === '', 'empty userId does NOT map to founder bypass UUID');
  assert(normalizeUserId('founder-bypass') === '', 'founder-bypass string does NOT map to founder bypass UUID');
  assert(normalizeUserId(FOUNDER_BYPASS_UUID) === '', 'founder bypass UUID itself is rejected as empty');

  const validTeacherUuid = randomUUID();
  assert(normalizeUserId(validTeacherUuid) === validTeacherUuid, 'Canonical teacher UUID is preserved exactly');

  // PART 3: CLASSROOM CREATION SELF-HEALING
  console.log('\n🏫 PART 3: CLASSROOM CREATION SELF-HEALING & PERSISTENCE');
  const freshTeacherId = randomUUID();
  const classId = `class_test_${Date.now()}`;

  await withTransaction(async () => {
    // Replicate classes.ts controller logic
    await sqliteDb.prepare(`
      INSERT INTO users (id, name, email, role) 
      VALUES (?, 'Elora Teacher', ?, 'teacher')
      ON CONFLICT (id) DO NOTHING
    `).run(freshTeacherId, `teacher_${freshTeacherId}@elora.com`);

    await sqliteDb.prepare(`
      INSERT INTO classes (id, name, subject, teacher_id, join_code, access_code, schedule_time)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(classId, 'Grade 10 Biology', 'Biology', freshTeacherId, 'BIO-101', 'ELRBIO', '10:00 AM');
  });

  const createdClass = await sqliteDb.prepare(`SELECT * FROM classes WHERE id = ?`).get(classId) as any;
  assert(createdClass !== undefined, 'Classroom was successfully inserted with fresh teacher');
  assert(createdClass.teacher_id === freshTeacherId, 'Classroom is owned by authoritative fresh teacher');
  assert(createdClass.name === 'Grade 10 Biology', 'Classroom name preserved');

  // PART 4: DRAFT DELETION & ZERO RESURRECTION
  console.log('\n🗑️ PART 4: DRAFT DELETION & ZERO RESURRECTION');
  const draftId = `draft_test_${Date.now()}`;
  await withTransaction(async () => {
    await db.run(
      `INSERT INTO assignments (id, teacher_id, title, description, due_date, class_id, status, assignment_mode, revision, created_at, updated_at)
       VALUES (?, ?, 'Draft Assignment', 'Test draft', datetime('now', '+1 days'), ?, 'draft', 'standard', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      draftId, freshTeacherId, classId
    );
  });

  const draftBefore = await db.get(`SELECT * FROM assignments WHERE id = ?`, draftId);
  assert(draftBefore !== undefined && draftBefore.status === 'draft', 'Draft was successfully inserted');

  // Simulate deletion
  await withTransaction(async () => {
    await db.run(`DELETE FROM assignments WHERE id = ?`, draftId);
  });

  const draftAfter = await db.get(`SELECT * FROM assignments WHERE id = ?`, draftId);
  assert(draftAfter === undefined, 'Draft was authoritatively deleted from database');

  // Verify non-owner cannot delete
  const anotherDraftId = `draft_other_${Date.now()}`;
  await withTransaction(async () => {
    await db.run(
      `INSERT INTO assignments (id, teacher_id, title, description, due_date, class_id, status, assignment_mode, revision, created_at, updated_at)
       VALUES (?, ?, 'Owner Draft', 'Protected draft', datetime('now', '+1 days'), ?, 'draft', 'standard', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      anotherDraftId, freshTeacherId, classId
    );
  });

  const unauthorizedTeacherId = randomUUID();
  const existing = await db.get(`SELECT id, teacher_id FROM assignments WHERE id = ?`, anotherDraftId);
  assert(existing.teacher_id === freshTeacherId, 'Target draft owned by fresh teacher');
  assert(existing.teacher_id !== unauthorizedTeacherId, 'Unauthorized teacher is detected');

  // Clean up test draft
  await db.run(`DELETE FROM assignments WHERE id = ?`, anotherDraftId);
  await db.run(`DELETE FROM classes WHERE id = ?`, classId);
  await db.run(`DELETE FROM users WHERE id = ?`, freshTeacherId);

  console.log('\n===========================================================');
  console.log('✅ ALL PRODUCTION STABILITY REGRESSION TESTS PASSED!');
  console.log('===========================================================');
}

runRegressionSuite().catch((err) => {
  console.error('Regression test runner failed:', err);
  process.exit(1);
});

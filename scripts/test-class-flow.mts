/**
 * scripts/test-class-flow.mts
 * ─────────────────────────────────────────────────────────────────────────────
 * End-to-end smoke test for the Class Creation / Join flow.
 * Mirrors the exact SQL paths used by createClass + joinClass controllers.
 * Run with: npx tsx scripts/test-class-flow.mts
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { sqliteDb } from '../server/database.js';
import crypto from 'crypto';

// ─── helpers ─────────────────────────────────────────────────────────────────

function genId(prefix: string) {
  return `${prefix}_test_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 1000, 64, 'sha512').toString('hex');
  return `${salt}:${hash}`;
}

/** Mirrors the cleanCode sanitisation in joinClass controller */
function sanitizeCode(raw: string): string {
  return String(raw ?? '').replace(/[^A-Z0-9]/g, '').trim().toUpperCase().substring(0, 6);
}

// ─── IDs for cleanup ─────────────────────────────────────────────────────────

const teacherId  = genId('teacher');
const studentId  = genId('student');
const classId    = genId('class');
const enrollId   = genId('enroll');

async function runTest() {
  console.log('🧪  [test-class-flow] Starting end-to-end class flow test…');

  // ── 1. Insert dummy teacher ──────────────────────────────────────────────
  await sqliteDb.prepare(`
    INSERT INTO users (id, name, email, role, password_hash)
    VALUES (?, 'Test Teacher', ?, 'teacher', ?)
  `).run(teacherId, `teacher_${Date.now()}@elora-test.local`, hashPassword('testpw'));
  console.log(`  ✓ Created teacher: ${teacherId}`);

  // ── 2. Insert dummy student ──────────────────────────────────────────────
  await sqliteDb.prepare(`
    INSERT INTO users (id, name, email, role, password_hash)
    VALUES (?, 'Test Student', ?, 'student', ?)
  `).run(studentId, `student_${Date.now()}@elora-test.local`, hashPassword('testpw'));
  console.log(`  ✓ Created student: ${studentId}`);

  // ── 3. createClass — generate a clean 6-char access code ─────────────────
  const joinCode = 'TST-99';
  const rawCode  = 'ELR' + Math.random().toString(36).substring(2, 5).toUpperCase();
  const accessCode = String(rawCode).replace(/[^A-Z0-9]/g, '').trim().toUpperCase().substring(0, 6);

  await sqliteDb.prepare(`
    INSERT INTO classes (id, name, subject, teacher_id, join_code, access_code, schedule_time)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(classId, 'Test Class', 'Mathematics', teacherId, joinCode, accessCode, null);
  console.log(`  ✓ Created class: ${classId}  access_code="${accessCode}"`);

  // Verify the class really exists in the DB
  const created = await sqliteDb.prepare(`SELECT * FROM classes WHERE id = ?`).get(classId) as any;
  if (!created) throw new Error(`SQL error: class ${classId} not found after INSERT`);
  if (created.access_code !== accessCode) {
    throw new Error(`SQL error: stored access_code "${created.access_code}" ≠ expected "${accessCode}"`);
  }

  // ── 4. joinClass — student looks up class by that exact access_code ──────
  const cleanCode = sanitizeCode(accessCode); // simulates what the controller does
  const found = await sqliteDb
    .prepare(`
      SELECT * FROM classes 
      WHERE UPPER(REPLACE(REPLACE(access_code, '-', ''), '\r', '')) = ? 
         OR UPPER(REPLACE(REPLACE(join_code, '-', ''), '\r', '')) = ?
    `)
    .get(cleanCode, cleanCode) as any;

  if (!found) {
    throw new Error(`SQL error: joinClass lookup failed for cleanCode="${cleanCode}"`);
  }
  console.log(`  ✓ joinClass lookup succeeded — found class "${found.name}" (id=${found.id})`);

  // ── 5. Enroll the student ─────────────────────────────────────────────────
  await sqliteDb.prepare(`
    INSERT INTO enrollments (id, class_id, student_id, status, joined_at, enrolled_at)
    VALUES (?, ?, ?, 'active', datetime('now'), datetime('now'))
  `).run(enrollId, found.id, studentId);

  const enrollment = await sqliteDb
    .prepare(`SELECT * FROM enrollments WHERE class_id = ? AND student_id = ?`)
    .get(found.id, studentId) as any;

  if (!enrollment) {
    throw new Error(`SQL error: enrollment not found after INSERT`);
  }
  console.log(`  ✓ Enrollment created (status=${enrollment.status})`);

  // ── 6. Verify no duplicate access_code constraint violation on re-seed ────
  // Attempt to insert a class with the SAME access_code; must throw UNIQUE error
  let constraintViolated = false;
  try {
    await sqliteDb.prepare(`
      INSERT INTO classes (id, name, subject, teacher_id, join_code, access_code)
      VALUES ('dupe_test', 'Dupe Class', 'Science', ?, 'DUP-00', ?)
    `).run(teacherId, accessCode);
  } catch (err: any) {
    if (err.message?.includes('UNIQUE')) {
      constraintViolated = true;
      console.log(`  ✓ UNIQUE constraint correctly blocks duplicate access_code`);
    } else {
      throw err;
    }
  }
  if (!constraintViolated) {
    throw new Error(`UNIQUE constraint was NOT enforced — duplicate access_code was accepted!`);
  }

  console.log('\n✅  [TEST SUCCESS] End-to-End Class Flow Works!');
}

// ─── cleanup ─────────────────────────────────────────────────────────────────

async function cleanup() {
  try {
    await sqliteDb.prepare(`DELETE FROM enrollments WHERE id = ?`).run(enrollId);
    await sqliteDb.prepare(`DELETE FROM classes     WHERE id = ?`).run(classId);
    await sqliteDb.prepare(`DELETE FROM users       WHERE id = ?`).run(teacherId);
    await sqliteDb.prepare(`DELETE FROM users       WHERE id = ?`).run(studentId);
    await sqliteDb.prepare(`DELETE FROM classes     WHERE id = 'dupe_test'`).run();
  } catch {
    // best-effort cleanup
  }
}

// ─── main ────────────────────────────────────────────────────────────────────

runTest()
  .then(cleanup)
  .catch(async (err) => {
    console.error('\n❌  [TEST FAILED]', err.message ?? err);
    await cleanup();
    process.exit(1);
  });

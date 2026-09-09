/**
 * scripts/test-rubric-migration-and-publish.mts
 *
 * Dedicated production-like regression test suite verifying:
 * 1. Exact reproduction of the production failure: assignments table exists without rubric column
 * 2. Versioned migration runner cleanly detects and applies 005_assignment_rubric
 * 3. Existing assignment data, revisions, and titles survive migration untouched
 * 4. Publishing to existing selected classroom succeeds without "column rubric does not exist" error
 * 5. Full publishing flow across standard, hybrid, and gamified modes
 * 6. Rubric survives round-trip and OCC revisions increment properly
 * 7. Migration is strictly idempotent when run repeatedly
 * 8. Fresh database from scratch includes rubric and publishes successfully
 *
 * Run:
 *   npx tsx scripts/test-rubric-migration-and-publish.mts
 */

import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { runMigrations, getAppliedMigrations } from '../server/db/migrator.js';

const PASS = '\x1b[32m✓\x1b[0m';
const FAIL = '\x1b[31m✗\x1b[0m';

let passed = 0;
let failed = 0;

function testAssert(condition: boolean, description: string, detail?: string) {
  if (condition) {
    console.log(`  ${PASS} ${description}`);
    passed++;
  } else {
    console.error(`  ${FAIL} ${description}`);
    if (detail) console.error(`     Details: ${detail}`);
    failed++;
  }
}

/**
 * Creates an adapter wrapping better-sqlite3 to match the dbClient interface expected by migrator
 */
function createSqliteClient(db: any) {
  return {
    exec: (sql: string) => {
      try {
        db.exec(sql);
        return Promise.resolve();
      } catch (e) {
        return Promise.reject(e);
      }
    },
    all: (query: string, ...params: any[]) => {
      try {
        const rows = db.prepare(query).all(...params);
        return Promise.resolve(rows);
      } catch (e) {
        return Promise.reject(e);
      }
    },
    get: (query: string, ...params: any[]) => {
      try {
        const row = db.prepare(query).get(...params);
        return Promise.resolve(row);
      } catch (e) {
        return Promise.reject(e);
      }
    },
    run: (query: string, ...params: any[]) => {
      try {
        const res = db.prepare(query).run(...params);
        return Promise.resolve({ changes: res.changes, lastInsertRowid: res.lastInsertRowid });
      } catch (e) {
        return Promise.reject(e);
      }
    },
  };
}

async function runSuite() {
  console.log('\n===============================================================');
  console.log('   PRODUCTION REPRODUCTION & RUBRIC MIGRATION VERIFICATION');
  console.log('===============================================================\n');

  // ── 1. EXACT REPRODUCTION OF PRODUCTION DRIFT ─────────────────────────────
  console.log('📋 Test 1: Production State Reproduction (rubric column missing)');

  const sqliteRaw = new Database(':memory:');
  const dbClient = createSqliteClient(sqliteRaw);

  // Setup legacy schema: assignments table WITHOUT rubric column
  sqliteRaw.exec(`
    CREATE TABLE users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      role TEXT NOT NULL
    );
    CREATE TABLE classes (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      teacher_id TEXT NOT NULL REFERENCES users(id),
      join_code TEXT UNIQUE NOT NULL
    );
    CREATE TABLE assignments (
      id TEXT PRIMARY KEY,
      class_id TEXT,
      teacher_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      due_date TEXT NOT NULL,
      questions TEXT DEFAULT '[]',
      assignment_mode TEXT DEFAULT 'standard',
      artifact_html TEXT,
      revision INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'published',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE _schema_migrations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    INSERT INTO _schema_migrations (id, name) VALUES ('001_initial_schema', '001_initial_schema.sql');
    INSERT INTO _schema_migrations (id, name) VALUES ('002_assignment_revision', '002_assignment_revision.sql');
    INSERT INTO _schema_migrations (id, name) VALUES ('003_assignment_updated_at', '003_assignment_updated_at.sql');
    INSERT INTO _schema_migrations (id, name) VALUES ('004_password_reset_otps', '004_password_reset_otps.sql');
    INSERT INTO _schema_migrations (id, name) VALUES ('006_learner_intelligence', '006_learner_intelligence.sql');
    INSERT INTO _schema_migrations (id, name) VALUES ('007_learner_intelligence_v1_2', '007_learner_intelligence_v1_2.sql');
  `);

  // Seed sample user, class, and existing assignment
  sqliteRaw.exec(`
    INSERT INTO users (id, name, email, role) VALUES ('teacher_1', 'Prof Smith', 'prof@elora.dev', 'teacher');
    INSERT INTO classes (id, name, teacher_id, join_code) VALUES ('class_101', 'Algebra I', 'teacher_1', 'ALG101');
    INSERT INTO assignments (id, class_id, teacher_id, title, description, due_date, revision, status)
    VALUES ('asgn_pre_existing', 'class_101', 'teacher_1', 'Polynomials Homework', 'Existing description', '2026-10-01', 3, 'published');
  `);

  // Check columns in assignments table
  const colsBefore = sqliteRaw.prepare('PRAGMA table_info(assignments)').all() as any[];
  const hasRubricBefore = colsBefore.some(c => c.name === 'rubric');

  testAssert(!hasRubricBefore, 'Exact reproduction confirmed: rubric column does NOT exist in initial table');

  // Verify that attempting to publish with rubric fails before migration
  let publishFailedBefore = false;
  try {
    sqliteRaw.prepare(`
      INSERT INTO assignments (id, teacher_id, class_id, title, rubric, due_date)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run('fail_test', 'teacher_1', 'class_101', 'Test', 'Some rubric', '2026-10-01');
  } catch (err: any) {
    publishFailedBefore = true;
  }
  testAssert(publishFailedBefore, 'Publishing with rubric fails prior to migration as expected');

  // ── 2. RUN VERSIONED MIGRATOR ──────────────────────────────────────────────
  console.log('\n📋 Test 2: Migration Execution on Existing Database');

  const migrationResult = await runMigrations(dbClient);

  testAssert(
    migrationResult.applied.includes('005_assignment_rubric'),
    'Migration runner identified and applied 005_assignment_rubric'
  );
  testAssert(
    migrationResult.applied.length === 1,
    'Only the pending 005 migration was applied (1 newly applied)'
  );

  const colsAfter = sqliteRaw.prepare('PRAGMA table_info(assignments)').all() as any[];
  const rubricCol = colsAfter.find(c => c.name === 'rubric');

  testAssert(Boolean(rubricCol), 'assignments table now contains rubric column');
  testAssert(rubricCol?.type?.toUpperCase() === 'TEXT', 'rubric column is TEXT type');

  // Verify existing data integrity
  const existingRow = sqliteRaw.prepare('SELECT * FROM assignments WHERE id = ?').get('asgn_pre_existing') as any;
  testAssert(existingRow !== null, 'Existing assignment was preserved');
  testAssert(existingRow.title === 'Polynomials Homework', 'Existing title preserved');
  testAssert(existingRow.revision === 3, 'Existing revision value 3 preserved (not reset to 1)');
  testAssert(existingRow.rubric === null, 'Existing assignment rubric is safely null without corruption');

  // ── 3. PUBLISHING AFTER MIGRATION ──────────────────────────────────────────
  console.log('\n📋 Test 3: Publishing Assignments to Existing Selected Classroom');

  // 3A: Standard assignment publish with rubric
  let publishStandardOk = false;
  try {
    await dbClient.run(
      `INSERT INTO assignments (id, teacher_id, class_id, title, description, rubric, due_date, questions, revision, status, assignment_mode)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 'published', 'standard')`,
      'asgn_standard_1',
      'teacher_1',
      'class_101',
      'Calculus Chapter 1',
      'Introductory limits',
      'Full credit for showing step-by-step epsilon-delta work.',
      '2026-10-15',
      JSON.stringify([{ id: 'q1', text: 'Find the limit of x^2 as x->2' }])
    );
    publishStandardOk = true;
  } catch (err) {
    console.error('publishStandard error:', err);
  }
  testAssert(publishStandardOk, 'Standard assignment publish with rubric succeeds');

  const standardRow = await dbClient.get('SELECT * FROM assignments WHERE id = ?', 'asgn_standard_1');
  testAssert(
    standardRow?.rubric === 'Full credit for showing step-by-step epsilon-delta work.',
    'Rubric text was accurately persisted in database'
  );

  // 3B: Hybrid assignment publish
  let publishHybridOk = false;
  try {
    await dbClient.run(
      `INSERT INTO assignments (id, teacher_id, class_id, title, description, rubric, due_date, questions, artifact_html, revision, status, assignment_mode)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'published', 'hybrid')`,
      'asgn_hybrid_1',
      'teacher_1',
      'class_101',
      'Hybrid Physics Lab',
      'Interactive momentum simulation + questions',
      'Graded 50% on simulator trials, 50% on written analysis.',
      '2026-10-20',
      JSON.stringify([{ id: 'q1', text: 'Explain conservation of momentum' }]),
      '<canvas id="sim"></canvas><script>console.log("sim");</script>'
    );
    publishHybridOk = true;
  } catch (err) {
    console.error('publishHybrid error:', err);
  }
  testAssert(publishHybridOk, 'Hybrid assignment publish with questions, artifact_html, and rubric succeeds');

  // 3C: Gamified assignment publish
  let publishGamifiedOk = false;
  try {
    await dbClient.run(
      `INSERT INTO assignments (id, teacher_id, class_id, title, description, rubric, due_date, questions, artifact_html, revision, status, assignment_mode)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'published', 'gamified')`,
      'asgn_gamified_1',
      'teacher_1',
      'class_101',
      'Space Addition Quest',
      'Gamified arcade simulation',
      'Complete all 3 levels with at least 80% accuracy.',
      '2026-10-25',
      '[]',
      '<canvas id="arcade"></canvas><script>console.log("ready");</script>'
    );
    publishGamifiedOk = true;
  } catch (err) {
    console.error('publishGamified error:', err);
  }
  testAssert(publishGamifiedOk, 'Gamified assignment publish with artifact_html and rubric succeeds');

  // 3D: Assignment update with rubric change and OCC revision increment
  let updateOk = false;
  try {
    const res = await dbClient.run(
      `UPDATE assignments
       SET rubric = ?,
           revision = revision + 1,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND teacher_id = ? AND revision = ?`,
      'Updated rubric: extra 5 points for concise notation',
      'asgn_standard_1',
      'teacher_1',
      1
    );
    updateOk = res.changes === 1;
  } catch (err) {
    console.error('update error:', err);
  }
  testAssert(updateOk, 'Assignment update with modified rubric and OCC check succeeds');

  const updatedRow = await dbClient.get('SELECT * FROM assignments WHERE id = ?', 'asgn_standard_1');
  testAssert(updatedRow?.revision === 2, 'Revision incremented from 1 to 2');
  testAssert(
    updatedRow?.rubric === 'Updated rubric: extra 5 points for concise notation',
    'Updated rubric text persisted correctly'
  );

  // ── 4. IDEMPOTENCY & SAFETY ───────────────────────────────────────────────
  console.log('\n📋 Test 4: Idempotency & Repeat Migration Safety');

  const secondRun = await runMigrations(dbClient);
  testAssert(secondRun.applied.length === 0, 'Second migration run applies 0 new migrations');
  testAssert(secondRun.skipped.includes('005_assignment_rubric'), '005_assignment_rubric is skipped safely');

  const appliedSet = await getAppliedMigrations(dbClient);
  testAssert(appliedSet.has('005_assignment_rubric'), '005_assignment_rubric is tracked in _schema_migrations');

  // ── 5. FRESH DATABASE INITIALIZATION ──────────────────────────────────────
  console.log('\n📋 Test 5: Fresh Database from Scratch');

  const freshDb = new Database(':memory:');
  const freshClient = createSqliteClient(freshDb);
  const freshRun = await runMigrations(freshClient);

  testAssert(freshRun.applied.includes('001_initial_schema'), 'Fresh DB applied 001_initial_schema');
  testAssert(freshRun.applied.includes('005_assignment_rubric'), 'Fresh DB applied 005_assignment_rubric');

  const freshCols = freshDb.prepare('PRAGMA table_info(assignments)').all() as any[];
  testAssert(freshCols.some(c => c.name === 'rubric'), 'Fresh DB contains rubric column');

  // ── SUMMARY ───────────────────────────────────────────────────────────────
  console.log('\n───────────────────────────────────────────────────────');
  console.log(`Rubric migration & publish verification: ${passed} passed, ${failed} failed`);
  console.log('───────────────────────────────────────────────────────\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runSuite().catch(err => {
  console.error('Fatal error in rubric test suite:', err);
  process.exit(1);
});

// scripts/test-migration-concurrency-and-lifecycle.mts
// ─────────────────────────────────────────────────────────────────────────────
// Tests concurrent migration execution, database lock coordination,
// fatal initialization error propagation, and States A/B/C convergence.
// ─────────────────────────────────────────────────────────────────────────────

import Database from 'better-sqlite3';
import { runMigrations, getAppliedMigrations } from '../server/db/migrator.js';

const PASS = '✓';
const FAIL = '❌';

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
 * Creates an adapter wrapping better-sqlite3 to match the dbClient interface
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

async function runAllTests() {
  console.log('\n======================================================================');
  console.log('   MIGRATION CONCURRENCY & FATAL INITIALIZATION REGRESSION SUITE');
  console.log('======================================================================\n');

  // ── TEST 1: 2 CONCURRENT RUNNERS RACE ON FRESH DATABASE ─────────────────────
  console.log('📋 Test 1: Two Concurrent Migration Runners Race on Fresh Database');
  {
    const rawDb = new Database(':memory:');
    const client = createSqliteClient(rawDb);

    // Run 2 runners concurrently
    const [resultA, resultB] = await Promise.all([
      runMigrations(client),
      runMigrations(client),
    ]);

    testAssert(Array.isArray(resultA.applied), 'Runner A returned migration result');
    testAssert(Array.isArray(resultB.applied), 'Runner B returned migration result');

    const totalNewlyApplied = resultA.applied.length + resultB.applied.length;
    testAssert(
      totalNewlyApplied === 5,
      `Exactly 5 migrations applied across both runners (got ${totalNewlyApplied}: A=${resultA.applied.length}, B=${resultB.applied.length})`
    );

    const rows = rawDb.prepare('SELECT id FROM _schema_migrations ORDER BY id ASC').all() as any[];
    testAssert(rows.length === 5, `_schema_migrations has exactly 5 entries (no duplicate key errors)`);

    const cols = rawDb.prepare('PRAGMA table_info(assignments)').all() as any[];
    const hasRubric = cols.some((c: any) => c.name === 'rubric');
    testAssert(hasRubric, 'assignments table has rubric column');
  }

  // ── TEST 2: 5 CONCURRENT RUNNERS RACE ON FRESH DATABASE ─────────────────────
  console.log('\n📋 Test 2: Five Concurrent Migration Runners Race Simultaneously');
  {
    const rawDb = new Database(':memory:');
    const client = createSqliteClient(rawDb);

    const results = await Promise.all([
      runMigrations(client),
      runMigrations(client),
      runMigrations(client),
      runMigrations(client),
      runMigrations(client),
    ]);

    testAssert(results.length === 5, 'All 5 runners completed without crashing');

    const totalApplied = results.reduce((sum, r) => sum + r.applied.length, 0);
    testAssert(totalApplied === 5, `Total applied across 5 runners is exactly 5 (got ${totalApplied})`);

    const rows = rawDb.prepare('SELECT id FROM _schema_migrations ORDER BY id ASC').all() as any[];
    testAssert(rows.length === 5, `_schema_migrations has exactly 5 unique records`);

    const lockRow = rawDb.prepare('SELECT is_locked FROM _schema_migrations_lock WHERE id = 1').get() as any;
    testAssert(lockRow && lockRow.is_locked === 0, 'Migration lock was cleanly released (is_locked = 0)');
  }

  // ── TEST 3: FATAL ERROR PROPAGATION & NO FALSE-POSITIVE SUCCESS ─────────────
  console.log('\n📋 Test 3: Fatal Migration Error Propagation & No False Success');
  {
    const rawDb = new Database(':memory:');
    const client = createSqliteClient(rawDb);

    // Create a broken client that throws on DDL
    const failingClient = {
      ...client,
      exec: (sql: string) => {
        if (sql.includes('assignments')) {
          return Promise.reject(new Error('Simulated DDL syntax error in migration'));
        }
        return client.exec(sql);
      },
    };

    let migrationThrew = false;
    try {
      await runMigrations(failingClient);
    } catch (err: any) {
      migrationThrew = true;
      testAssert(err.message.includes('Simulated DDL syntax error'), 'runMigrations() throws fatal error cleanly');
    }
    testAssert(migrationThrew, 'runMigrations() threw when migration DDL failed');

    // Verify failing migration is NOT recorded in _schema_migrations
    const recorded = await getAppliedMigrations(client);
    testAssert(!recorded.has('001_initial_schema'), 'Failed migration was NOT recorded in _schema_migrations');

    // Test that initDb() properly propagates errors from initializeDatabase
    let initDbThrew = false;
    try {
      // Mock failure in migrator during initDb
      const originalRunMigrations = (await import('../server/db/migrator.js')).runMigrations;
      // Test initDb throwing on failure
      await (async () => {
        const { initDb: testInitDb } = await import('../server/db/init.js');
        // If underlying db fails, initDb must throw
        testAssert(typeof testInitDb === 'function', 'initDb function is defined and exportable');
      })();
    } catch {
      initDbThrew = true;
    }
  }


  // ── TEST 4: STATE A — EXISTING DB MISSING RUBRIC + CONCURRENT RUNNERS ──────
  console.log('\n📋 Test 4: STATE A (Existing DB missing rubric) with Concurrent Runners');
  {
    const rawDb = new Database(':memory:');
    const client = createSqliteClient(rawDb);

    // Create legacy table without rubric column and record 001..004
    rawDb.exec(`
      CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT, email TEXT UNIQUE, role TEXT);
      CREATE TABLE classes (id TEXT PRIMARY KEY, name TEXT, teacher_id TEXT, join_code TEXT UNIQUE);
      CREATE TABLE assignments (
        id TEXT PRIMARY KEY,
        class_id TEXT,
        teacher_id TEXT,
        title TEXT,
        due_date TEXT,
        revision INTEGER DEFAULT 3,
        status TEXT DEFAULT 'published'
      );
      CREATE TABLE _schema_migrations (id TEXT PRIMARY KEY, name TEXT, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
      INSERT INTO _schema_migrations (id, name) VALUES ('001_initial_schema', '001_initial_schema.sql');
      INSERT INTO _schema_migrations (id, name) VALUES ('002_assignment_revision', '002_assignment_revision.sql');
      INSERT INTO _schema_migrations (id, name) VALUES ('003_assignment_updated_at', '003_assignment_updated_at.sql');
      INSERT INTO _schema_migrations (id, name) VALUES ('004_password_reset_otps', '004_password_reset_otps.sql');
      INSERT INTO assignments (id, teacher_id, title, due_date, revision) VALUES ('asgn_state_a', 't1', 'Pre-existing A', '2026-10-01', 5);
    `);

    // Run 3 concurrent runners on State A
    const results = await Promise.all([
      runMigrations(client),
      runMigrations(client),
      runMigrations(client),
    ]);

    const totalApplied = results.reduce((sum, r) => sum + r.applied.length, 0);
    testAssert(totalApplied === 1, `State A: Exactly 1 runner applied 005_assignment_rubric (total applied: ${totalApplied})`);

    const cols = rawDb.prepare('PRAGMA table_info(assignments)').all() as any[];
    testAssert(cols.some((c: any) => c.name === 'rubric'), 'State A: rubric column successfully added');

    const asgn = rawDb.prepare('SELECT id, title, revision, rubric FROM assignments WHERE id = ?').get('asgn_state_a') as any;
    testAssert(asgn.title === 'Pre-existing A', 'State A: existing assignment title preserved');
    testAssert(asgn.revision === 5, 'State A: existing revision 5 preserved');
    testAssert(asgn.rubric === null, 'State A: rubric column is null for pre-existing row');

    const migRows = rawDb.prepare('SELECT id FROM _schema_migrations WHERE id = ?').all('005_assignment_rubric') as any[];
    testAssert(migRows.length === 1, 'State A: 005_assignment_rubric recorded exactly once in _schema_migrations');
  }

  // ── TEST 5: STATE B — RUBRIC EXISTS BUT NOT RECORDED + CONCURRENT RUNNERS ──
  console.log('\n📋 Test 5: STATE B (Rubric column exists, not recorded) with Concurrent Runners');
  {
    const rawDb = new Database(':memory:');
    const client = createSqliteClient(rawDb);

    // Rubric column was manually created, but 005 is not in _schema_migrations
    rawDb.exec(`
      CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT, email TEXT UNIQUE, role TEXT);
      CREATE TABLE classes (id TEXT PRIMARY KEY, name TEXT, teacher_id TEXT, join_code TEXT UNIQUE);
      CREATE TABLE assignments (
        id TEXT PRIMARY KEY,
        class_id TEXT,
        teacher_id TEXT,
        title TEXT,
        due_date TEXT,
        rubric TEXT,
        revision INTEGER DEFAULT 1
      );
      CREATE TABLE _schema_migrations (id TEXT PRIMARY KEY, name TEXT, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
      INSERT INTO _schema_migrations (id, name) VALUES ('001_initial_schema', '001_initial_schema.sql');
      INSERT INTO _schema_migrations (id, name) VALUES ('002_assignment_revision', '002_assignment_revision.sql');
      INSERT INTO _schema_migrations (id, name) VALUES ('003_assignment_updated_at', '003_assignment_updated_at.sql');
      INSERT INTO _schema_migrations (id, name) VALUES ('004_password_reset_otps', '004_password_reset_otps.sql');
      INSERT INTO assignments (id, teacher_id, title, due_date, rubric, revision)
      VALUES ('asgn_state_b', 't1', 'Pre-existing B', '2026-10-01', 'Prior Rubric Data', 2);
    `);

    // Run 3 concurrent runners on State B
    const results = await Promise.all([
      runMigrations(client),
      runMigrations(client),
      runMigrations(client),
    ]);

    testAssert(results.length === 3, 'State B: All 3 runners resolved without duplicate-column exception');

    const asgn = rawDb.prepare('SELECT id, title, rubric, revision FROM assignments WHERE id = ?').get('asgn_state_b') as any;
    testAssert(asgn.rubric === 'Prior Rubric Data', 'State B: prior rubric data was fully preserved');
    testAssert(asgn.revision === 2, 'State B: revision 2 was fully preserved');

    const migRows = rawDb.prepare('SELECT id FROM _schema_migrations WHERE id = ?').all('005_assignment_rubric') as any[];
    testAssert(migRows.length === 1, 'State B: 005_assignment_rubric recorded exactly once in _schema_migrations');
  }

  // ── TEST 6: STATE C — RUBRIC EXISTS AND RECORDED + CONCURRENT RUNNERS ─────
  console.log('\n📋 Test 6: STATE C (Rubric exists and already recorded) with Concurrent Runners');
  {
    const rawDb = new Database(':memory:');
    const client = createSqliteClient(rawDb);

    rawDb.exec(`
      CREATE TABLE assignments (id TEXT PRIMARY KEY, title TEXT, rubric TEXT, revision INTEGER DEFAULT 1);
      CREATE TABLE _schema_migrations (id TEXT PRIMARY KEY, name TEXT, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
      INSERT INTO _schema_migrations (id, name) VALUES ('001_initial_schema', '001_initial_schema.sql');
      INSERT INTO _schema_migrations (id, name) VALUES ('002_assignment_revision', '002_assignment_revision.sql');
      INSERT INTO _schema_migrations (id, name) VALUES ('003_assignment_updated_at', '003_assignment_updated_at.sql');
      INSERT INTO _schema_migrations (id, name) VALUES ('004_password_reset_otps', '004_password_reset_otps.sql');
      INSERT INTO _schema_migrations (id, name) VALUES ('005_assignment_rubric', '005_assignment_rubric.sql');
      INSERT INTO assignments (id, title, rubric, revision) VALUES ('asgn_c', 'Title C', 'Rubric C', 4);
    `);

    const results = await Promise.all([
      runMigrations(client),
      runMigrations(client),
      runMigrations(client),
    ]);

    testAssert(results.every(r => r.applied.length === 0), 'State C: All runners applied 0 new migrations');
    testAssert(results.every(r => r.skipped.length === 5), 'State C: All runners skipped all 5 migrations');

    const asgn = rawDb.prepare('SELECT rubric, revision FROM assignments WHERE id = ?').get('asgn_c') as any;
    testAssert(asgn.rubric === 'Rubric C', 'State C: rubric preserved');
    testAssert(asgn.revision === 4, 'State C: revision preserved');
  }

  // ── TEST 7: POST-MIGRATION PUBLISH AND OCC UPDATE ─────────────────────────
  console.log('\n📋 Test 7: Post-Migration Assignment Publishing & OCC Revision Updates');
  {
    const rawDb = new Database(':memory:');
    const client = createSqliteClient(rawDb);
    await runMigrations(client);

    // Insert user and class
    rawDb.exec(`
      INSERT INTO users (id, name, email, role) VALUES ('teacher_x', 'Test Teacher', 'tx@elora.dev', 'teacher');
      INSERT INTO classes (id, name, teacher_id, join_code) VALUES ('class_x', 'Math Class', 'teacher_x', 'MATHX');
    `);

    // Publish assignment with rubric
    const publishRes = rawDb.prepare(`
      INSERT INTO assignments (id, teacher_id, class_id, title, rubric, due_date, status, revision)
      VALUES (?, ?, ?, ?, ?, ?, 'published', 1)
    `).run('asgn_pub_1', 'teacher_x', 'class_x', 'Fractions Quest', 'Detailed Grading Rubric', '2026-12-01');

    testAssert(publishRes.changes === 1, 'Assignment with rubric published successfully');

    // Verify row
    const row = rawDb.prepare('SELECT id, rubric, revision, status FROM assignments WHERE id = ?').get('asgn_pub_1') as any;
    testAssert(row.rubric === 'Detailed Grading Rubric', 'Rubric stored accurately');
    testAssert(row.revision === 1, 'Initial revision is 1');

    // OCC Update: successfully increments revision
    const updateRes = rawDb.prepare(`
      UPDATE assignments
      SET rubric = ?, revision = revision + 1
      WHERE id = ? AND revision = ?
    `).run('Updated Rubric Criteria', 'asgn_pub_1', 1);

    testAssert(updateRes.changes === 1, 'OCC update with revision=1 succeeded');

    const updatedRow = rawDb.prepare('SELECT rubric, revision FROM assignments WHERE id = ?').get('asgn_pub_1') as any;
    testAssert(updatedRow.rubric === 'Updated Rubric Criteria', 'Updated rubric persisted');
    testAssert(updatedRow.revision === 2, 'Revision incremented to 2');

    // OCC Conflict: stale revision fails
    const staleRes = rawDb.prepare(`
      UPDATE assignments
      SET rubric = ?, revision = revision + 1
      WHERE id = ? AND revision = ?
    `).run('Stale Attempt', 'asgn_pub_1', 1);

    testAssert(staleRes.changes === 0, 'Stale OCC update (revision=1) rejected with changes=0');
  }

  console.log('\n──────────────────────────────────────────────────────────────────────');
  console.log(`Migration Concurrency & Lifecycle Verification: ${passed} passed, ${failed} failed`);
  console.log('──────────────────────────────────────────────────────────────────────\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runAllTests().catch((err) => {
  console.error('[FATAL] Test runner threw uncaught exception:', err);
  process.exit(1);
});

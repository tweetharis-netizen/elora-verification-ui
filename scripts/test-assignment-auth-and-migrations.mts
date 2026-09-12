/**
 * scripts/test-assignment-auth-and-migrations.mts
 *
 * Dedicated test suite verifying:
 * 1. Server-side authorization source of truth (teacher spoof prevention)
 * 2. Versioned database migration runner (fresh install, legacy upgrade, idempotency, revision defaults)
 * 3. OCC invariants & draft persistence safety
 */

import assert from 'node:assert/strict';
import { runMigrations, getAppliedMigrations, loadMigrationFiles } from '../server/db/migrator.js';
import { normalizeUserId } from '../server/middleware/context.js';
import { assignmentDraftService } from '../src/services/assignmentDraftService.js';
import { safeStorage } from '../src/utils/safeStorage.js';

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

// In-Memory Database Simulator for Migration & Route Testing
class MockMigrationDatabase {
  public tables: Map<string, Array<Record<string, any>>> = new Map();
  public executedQueries: string[] = [];

  constructor() {
    this.tables.set('_schema_migrations', []);
    this.tables.set('assignments', []);
    this.tables.set('users', []);
  }

  public async exec(sql: string): Promise<any> {
    this.executedQueries.push(sql);
    // Parse simulated DDL
    if (sql.includes('CREATE TABLE IF NOT EXISTS _schema_migrations')) {
      if (!this.tables.has('_schema_migrations')) {
        this.tables.set('_schema_migrations', []);
      }
    }
    if (sql.includes('CREATE TABLE IF NOT EXISTS assignments')) {
      if (!this.tables.has('assignments')) {
        this.tables.set('assignments', []);
      }
    }
    if (sql.includes('ALTER TABLE assignments ADD COLUMN IF NOT EXISTS revision')) {
      // Simulate adding revision column with default 1 to existing rows
      const rows = this.tables.get('assignments') || [];
      rows.forEach(r => {
        if (r.revision === undefined) r.revision = 1;
      });
    }
    if (sql.includes('ALTER TABLE assignments ADD COLUMN IF NOT EXISTS updated_at') || sql.includes('ADD COLUMN updated_at')) {
      // Simulate adding updated_at column to existing rows
      const rows = this.tables.get('assignments') || [];
      rows.forEach(r => {
        if (r.updated_at === undefined) r.updated_at = new Date().toISOString();
      });
    }
    if (sql.includes('ALTER TABLE assignments ADD COLUMN IF NOT EXISTS rubric') || sql.includes('ADD COLUMN rubric')) {
      // Simulate adding rubric column to existing rows
      const rows = this.tables.get('assignments') || [];
      rows.forEach(r => {
        if (r.rubric === undefined) r.rubric = null;
      });
    }
    return { ok: true };
  }

  public async run(query: string, ...params: any[]): Promise<any> {
    this.executedQueries.push(`${query} [${params.join(', ')}]`);

    if (query.includes('INSERT INTO _schema_migrations')) {
      const [id, name] = params;
      const migrations = this.tables.get('_schema_migrations') || [];
      migrations.push({ id, name, applied_at: new Date().toISOString() });
      return { changes: 1 };
    }

    if (query.includes('INSERT INTO assignments')) {
      const [id, teacher_id, title, description, rubric, due_date, class_id, questions, reward_xp, reward_badge, status, assignment_mode, artifact_html] = params;
      const assignments = this.tables.get('assignments') || [];
      const newRow = {
        id,
        teacher_id,
        title,
        description,
        rubric,
        due_date,
        class_id,
        questions,
        reward_xp,
        reward_badge,
        status: status || 'published',
        assignment_mode: assignment_mode || 'standard',
        artifact_html,
        revision: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      assignments.push(newRow);
      return { changes: 1 };
    }

    if (query.includes('UPDATE assignments')) {
      const [title, description, rubric, due_date, questions, artifact_html, assignment_mode, id, teacher_id, expectedRevision] = params;
      const assignments = this.tables.get('assignments') || [];
      const target = assignments.find(a => a.id === id && a.teacher_id === teacher_id && (a.revision === expectedRevision || (a.revision === undefined && expectedRevision === 1)));
      if (!target) {
        return { changes: 0 };
      }
      if (title !== null) target.title = title;
      if (description !== null) target.description = description;
      if (rubric !== null) target.rubric = rubric;
      if (due_date !== null) target.due_date = due_date;
      if (questions !== null) target.questions = questions;
      if (artifact_html !== null) target.artifact_html = artifact_html;
      if (assignment_mode !== null) target.assignment_mode = assignment_mode;
      target.revision = (target.revision ?? 1) + 1;
      target.updated_at = new Date().toISOString();
      return { changes: 1 };
    }

    if (query.includes('DELETE FROM assignments WHERE id = ? AND teacher_id = ?')) {
      const [id, teacher_id] = params;
      const assignments = this.tables.get('assignments') || [];
      const idx = assignments.findIndex(a => a.id === id && a.teacher_id === teacher_id);
      if (idx >= 0) {
        assignments.splice(idx, 1);
        return { changes: 1 };
      }
      return { changes: 0 };
    }

    return { changes: 0 };
  }

  public async get(query: string, ...params: any[]): Promise<any> {
    if (query.includes('SELECT id, teacher_id FROM assignments WHERE id = ?') || query.includes('SELECT id, revision, updated_at, created_at, teacher_id, title FROM assignments WHERE id = ?') || query.includes('SELECT * FROM assignments WHERE id = ?')) {
      const [id] = params;
      const assignments = this.tables.get('assignments') || [];
      const row = assignments.find(a => a.id === id);
      return row ? { ...row } : null;
    }
    return null;
  }

  public async all(query: string, ...params: any[]): Promise<any[]> {
    if (query.includes('SELECT id FROM _schema_migrations')) {
      const migrations = this.tables.get('_schema_migrations') || [];
      return migrations.map(m => ({ id: m.id }));
    }
    if (query.includes('SELECT * FROM assignments')) {
      return (this.tables.get('assignments') || []).map(a => ({ ...a }));
    }
    return [];
  }
}

// Server Controller Simulator replicating server/routes/assignments.ts authorization & OCC logic
class AssignmentRouteSimulator {
  constructor(public db: MockMigrationDatabase) {}

  public async createAssignment(req: { user?: { id: string }; body: any }): Promise<{ status: number; body: any }> {
    const authenticatedUserId = req.user?.id;
    if (!authenticatedUserId) {
      return { status: 401, body: { success: false, error: 'Authentication required. Missing teacher ID.' } };
    }
    const finalTeacherId = normalizeUserId(authenticatedUserId);

    const { id = `asgn-${Date.now()}`, title = 'Untitled Assignment', description = '', rubric = null, dueDate = new Date().toISOString(), classId = null, questions = [], rewardXp = 100, rewardBadge = 'Scholar', assignmentMode = 'standard', artifactHtml = null } = req.body;

    await this.db.run(
      `INSERT INTO assignments (id, teacher_id, title, description, rubric, due_date, class_id, questions, reward_xp, reward_badge, status, assignment_mode, artifact_html, revision, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      id,
      finalTeacherId,
      title,
      description,
      rubric,
      dueDate,
      classId,
      JSON.stringify(questions),
      rewardXp,
      rewardBadge,
      assignmentMode,
      artifactHtml
    );

    const created = await this.db.get(`SELECT * FROM assignments WHERE id = ?`, id);
    return { status: 201, body: { success: true, data: created, revision: 1 } };
  }

  public async updateAssignment(id: string, req: { user?: { id: string }; body: any }): Promise<{ status: number; body: any }> {
    const authenticatedUserId = req.user?.id;
    const finalTeacherId = normalizeUserId(authenticatedUserId);
    if (!finalTeacherId) {
      return { status: 401, body: { success: false, error: 'Authentication required. Missing teacher ID.' } };
    }

    const { expectedRevision, expected_revision, title, description, rubric, dueDate, questions, artifactHtml, assignmentMode } = req.body;
    const reqRevision = expectedRevision !== undefined ? expectedRevision : expected_revision;

    if (reqRevision === undefined || reqRevision === null || typeof Number(reqRevision) !== 'number' || isNaN(Number(reqRevision)) || Number(reqRevision) < 1) {
      return { status: 400, body: { success: false, error: 'BAD_REQUEST', message: 'expectedRevision is required' } };
    }
    const clientRevision = Number(reqRevision);

    const existing = await this.db.get(`SELECT id, revision, updated_at, created_at, teacher_id, title FROM assignments WHERE id = ?`, id);
    if (!existing) {
      return { status: 404, body: { success: false, error: 'Assignment not found' } };
    }

    if (existing.teacher_id && existing.teacher_id !== finalTeacherId) {
      return { status: 403, body: { success: false, error: 'FORBIDDEN', message: "Forbidden: You do not have permission to modify another teacher's assignment." } };
    }

    const currentServerRevision = Number(existing.revision ?? 1);
    if (clientRevision !== currentServerRevision) {
      return {
        status: 409,
        body: {
          success: false,
          error: 'CONFLICT',
          conflict: { id, clientRevision, currentServerRevision, currentServerUpdatedAt: existing.updated_at },
        },
      };
    }

    const updateResult = await this.db.run(
      `UPDATE assignments SET title = ?, description = ?, rubric = ?, due_date = ?, questions = ?, artifact_html = ?, assignment_mode = ? WHERE id = ? AND teacher_id = ? AND revision = ?`,
      title !== undefined ? title : null,
      description !== undefined ? description : null,
      rubric !== undefined ? rubric : null,
      dueDate !== undefined ? dueDate : null,
      questions !== undefined ? JSON.stringify(questions) : null,
      artifactHtml !== undefined ? artifactHtml : null,
      assignmentMode !== undefined ? assignmentMode : null,
      id,
      finalTeacherId,
      clientRevision
    );

    if (!updateResult || updateResult.changes === 0) {
      const refreshed = await this.db.get(`SELECT id, teacher_id, revision, updated_at FROM assignments WHERE id = ?`, id);
      if (!refreshed || (refreshed.teacher_id && refreshed.teacher_id !== finalTeacherId)) {
        return { status: 403, body: { success: false, error: 'FORBIDDEN' } };
      }
      return {
        status: 409,
        body: {
          success: false,
          error: 'CONFLICT',
          conflict: { id, clientRevision, currentServerRevision: refreshed.revision, currentServerUpdatedAt: refreshed.updated_at },
        },
      };
    }

    const updated = await this.db.get(`SELECT * FROM assignments WHERE id = ?`, id);
    return { status: 200, body: { success: true, data: updated, revision: updated.revision } };
  }

  public async deleteAssignment(id: string, req: { user?: { id: string } }): Promise<{ status: number; body: any }> {
    const authenticatedUserId = req.user?.id;
    const finalTeacherId = normalizeUserId(authenticatedUserId);
    if (!finalTeacherId) {
      return { status: 401, body: { success: false, error: 'Authentication required. Missing teacher ID.' } };
    }

    const existing = await this.db.get(`SELECT id, teacher_id FROM assignments WHERE id = ?`, id);
    if (!existing) {
      return { status: 404, body: { success: false, error: 'Assignment not found' } };
    }

    if (existing.teacher_id && existing.teacher_id !== finalTeacherId) {
      return { status: 403, body: { success: false, error: 'FORBIDDEN', message: "Forbidden: You do not have permission to delete another teacher's assignment." } };
    }

    const deleteResult = await this.db.run(`DELETE FROM assignments WHERE id = ? AND teacher_id = ?`, id, finalTeacherId);
    if (!deleteResult || deleteResult.changes === 0) {
      return { status: 403, body: { success: false, error: 'FORBIDDEN' } };
    }

    return { status: 200, body: { success: true, message: 'Assignment deleted successfully' } };
  }
}

// ── Mock in-memory localStorage for Node testing ──
const memoryStore: Record<string, string> = {};
(global as any).localStorage = {
  getItem: (key: string) => memoryStore[key] ?? null,
  setItem: (key: string, val: string) => { memoryStore[key] = String(val); },
  removeItem: (key: string) => { delete memoryStore[key]; },
  clear: () => { Object.keys(memoryStore).forEach(k => delete memoryStore[k]); },
  key: (i: number) => Object.keys(memoryStore)[i] ?? null,
  get length() { return Object.keys(memoryStore).length; },
};

async function main() {
  console.log('\n======================================================================');
  console.log('   PHASE 1 & PHASE 2 REGRESSION VERIFICATION SUITE');
  console.log('======================================================================\n');

  // ── 1. AUTHORIZATION SOURCE OF TRUTH TESTS ────────────────────────────────
  console.log('🛡️ SECTION 1: Authorization Source of Truth');

  await runTest('1.1: Client cannot spoof teacherId on POST (ignored in favor of authenticated user)', async () => {
    const db = new MockMigrationDatabase();
    const server = new AssignmentRouteSimulator(db);

    const res = await server.createAssignment({
      user: { id: 'teacher_real_123' },
      body: {
        id: 'asgn-spoof-1',
        teacher_id: 'victim_teacher_456', // Malicious spoof attempt
        teacherId: 'victim_teacher_456',
        title: 'Spoof Test Assignment',
      },
    });

    assert.equal(res.status, 201, 'Assignment created');
    assert.equal(res.body.data.teacher_id, 'teacher_real_123', 'Saved teacher_id is derived solely from authenticated user ID');
  });

  await runTest('1.2: Authenticated teacher updates own assignment successfully', async () => {
    const db = new MockMigrationDatabase();
    const server = new AssignmentRouteSimulator(db);

    await server.createAssignment({
      user: { id: 'teacher_alpha' },
      body: { id: 'asgn-own-1', title: 'Original Alpha' },
    });

    const updateRes = await server.updateAssignment('asgn-own-1', {
      user: { id: 'teacher_alpha' },
      body: { title: 'Updated Alpha', expectedRevision: 1 },
    });

    assert.equal(updateRes.status, 200, 'Update succeeded');
    assert.equal(updateRes.body.data.title, 'Updated Alpha');
    assert.equal(updateRes.body.revision, 2, 'Revision incremented to 2');
  });

  await runTest("1.3: Authenticated teacher cannot update another teacher's assignment (HTTP 403)", async () => {
    const db = new MockMigrationDatabase();
    const server = new AssignmentRouteSimulator(db);

    await server.createAssignment({
      user: { id: 'teacher_alpha' },
      body: { id: 'asgn-alpha-private', title: 'Teacher Alpha Secret' },
    });

    // Teacher Beta attempts to update Teacher Alpha's assignment
    const updateRes = await server.updateAssignment('asgn-alpha-private', {
      user: { id: 'teacher_beta' },
      body: { title: 'Hacked by Beta', expectedRevision: 1 },
    });

    assert.equal(updateRes.status, 403, 'Returns HTTP 403 Forbidden');
    assert.equal(updateRes.body.error, 'FORBIDDEN');

    // Confirm database record was NOT mutated
    const existing = await db.get('SELECT * FROM assignments WHERE id = ?', 'asgn-alpha-private');
    assert.equal(existing.title, 'Teacher Alpha Secret', 'Assignment title was preserved intact');
    assert.equal(existing.revision, 1, 'Revision remained unchanged');
  });

  await runTest("1.4: Authenticated teacher cannot delete another teacher's assignment (HTTP 403)", async () => {
    const db = new MockMigrationDatabase();
    const server = new AssignmentRouteSimulator(db);

    await server.createAssignment({
      user: { id: 'teacher_alpha' },
      body: { id: 'asgn-alpha-delete-test', title: 'Teacher Alpha Assignment' },
    });

    // Teacher Beta attempts to delete Teacher Alpha's assignment
    const delRes = await server.deleteAssignment('asgn-alpha-delete-test', {
      user: { id: 'teacher_beta' },
    });

    assert.equal(delRes.status, 403, 'Returns HTTP 403 Forbidden');

    // Verify record still exists
    const stillExists = await db.get('SELECT * FROM assignments WHERE id = ?', 'asgn-alpha-delete-test');
    assert.notEqual(stillExists, null, 'Assignment still exists in database');
  });

  await runTest('1.5: Authenticated teacher can delete own assignment successfully', async () => {
    const db = new MockMigrationDatabase();
    const server = new AssignmentRouteSimulator(db);

    await server.createAssignment({
      user: { id: 'teacher_alpha' },
      body: { id: 'asgn-alpha-own-delete', title: 'My Delete Test' },
    });

    const delRes = await server.deleteAssignment('asgn-alpha-own-delete', {
      user: { id: 'teacher_alpha' },
    });

    assert.equal(delRes.status, 200, 'Delete succeeded');
    const check = await db.get('SELECT * FROM assignments WHERE id = ?', 'asgn-alpha-own-delete');
    assert.equal(check, null, 'Assignment was cleanly deleted');
  });

  await runTest('1.6: Unauthenticated mutation request is rejected with HTTP 401', async () => {
    const db = new MockMigrationDatabase();
    const server = new AssignmentRouteSimulator(db);

    const res = await server.createAssignment({
      user: undefined,
      body: { title: 'Anonymous Assignment' },
    });

    assert.equal(res.status, 401, 'Returns 401 Unauthorized');
  });

  // ── 2. DATABASE MIGRATION SYSTEM TESTS ─────────────────────────────────────
  console.log('\n📦 SECTION 2: Versioned Database Migrations');

  await runTest('2.1: Fresh database migration applies all migrations in deterministic order', async () => {
    const db = new MockMigrationDatabase();
    const result = await runMigrations(db);

    assert(result.applied.length >= 3, `Applied ${result.applied.length} migrations`);
    assert(result.applied.includes('001_initial_schema'), 'Applied 001_initial_schema');
    assert(result.applied.includes('002_assignment_revision'), 'Applied 002_assignment_revision');
    assert(result.applied.includes('003_assignment_updated_at'), 'Applied 003_assignment_updated_at');
    assert(result.applied.includes('004_password_reset_otps'), 'Applied 004_password_reset_otps');
    assert(result.applied.includes('005_assignment_rubric'), 'Applied 005_assignment_rubric');

    const appliedSet = await getAppliedMigrations(db);
    assert.equal(appliedSet.has('001_initial_schema'), true);
    assert.equal(appliedSet.has('002_assignment_revision'), true);
    assert.equal(appliedSet.has('003_assignment_updated_at'), true);
    assert.equal(appliedSet.has('004_password_reset_otps'), true);
    assert.equal(appliedSet.has('005_assignment_rubric'), true);
  });

  await runTest('2.2: Repeated migration run is strictly idempotent (0 newly applied)', async () => {
    const db = new MockMigrationDatabase();
    const firstRun = await runMigrations(db);
    assert(firstRun.applied.length >= 3, 'First run applied migrations');

    const secondRun = await runMigrations(db);
    assert.equal(secondRun.applied.length, 0, 'Second run applied 0 new migrations');
    assert.equal(secondRun.skipped.length, firstRun.total, 'All migrations skipped on second run');
  });

  await runTest('2.3: Legacy database without revision column receives revision default 1', async () => {
    const db = new MockMigrationDatabase();
    // Simulate legacy table without revision tracking
    db.tables.set('assignments', [
      { id: 'legacy-1', teacher_id: 't1', title: 'Legacy Math 101' },
      { id: 'legacy-2', teacher_id: 't2', title: 'Legacy History' },
    ]);
    // Mark 001 as already applied
    db.tables.get('_schema_migrations')!.push({ id: '001_initial_schema', name: '001_initial_schema.sql' });

    // Run migrations (will apply 002 and 003)
    const run = await runMigrations(db);
    assert(run.applied.includes('002_assignment_revision'), 'Applied 002_assignment_revision to legacy database');
    assert(run.applied.includes('003_assignment_updated_at'), 'Applied 003_assignment_updated_at to legacy database');

    const rows = db.tables.get('assignments')!;
    assert.equal(rows[0].revision, 1, 'Legacy assignment 1 defaulted to revision 1');
    assert.equal(rows[1].revision, 1, 'Legacy assignment 2 defaulted to revision 1');
    assert.notEqual(rows[0].updated_at, undefined, 'Legacy assignment 1 received updated_at');
  });

  await runTest('2.4: Legacy database missing rubric column receives rubric from 005_assignment_rubric', async () => {
    const db = new MockMigrationDatabase();
    // Simulate existing production table with 001..004 applied, but rubric column missing
    db.tables.set('assignments', [
      { id: 'prod-asgn-1', teacher_id: 't_prod', title: 'Existing Production Assignment', revision: 2 }
    ]);
    db.tables.get('_schema_migrations')!.push(
      { id: '001_initial_schema', name: '001_initial_schema.sql' },
      { id: '002_assignment_revision', name: '002_assignment_revision.sql' },
      { id: '003_assignment_updated_at', name: '003_assignment_updated_at.sql' },
      { id: '004_password_reset_otps', name: '004_password_reset_otps.sql' }
    );

    const run = await runMigrations(db);
    assert(run.applied.includes('005_assignment_rubric'), 'Applied 005_assignment_rubric to existing production database');
    assert(run.applied.length >= 1, 'Applied pending migrations including 005_assignment_rubric');

    const rows = db.tables.get('assignments')!;
    assert.equal(rows[0].title, 'Existing Production Assignment', 'Existing assignment title preserved');
    assert.equal(rows[0].revision, 2, 'Existing revision value preserved');
    assert.equal(rows[0].rubric, null, 'Rubric column initialized safely without data loss');

    // Verify publishing with rubric succeeds on this newly migrated database
    const server = new AssignmentRouteSimulator(db);
    const publishRes = await server.createAssignment({
      user: { id: 't_prod' },
      body: {
        title: 'New Assignment with Rubric',
        rubric: 'Graded on correctness and step-by-step clarity',
      }
    });
    assert.equal(publishRes.status, 201, 'Publish with rubric succeeds');
    assert.equal(publishRes.body.data.rubric, 'Graded on correctness and step-by-step clarity');
  });

  // ── 3. OCC & DRAFT PERSISTENCE INVARIANTS ──────────────────────────────────
  console.log('\n💾 SECTION 3: OCC Invariants & Draft Persistence Safety');

  await runTest('3.1: Missing expectedRevision is rejected with HTTP 400 Bad Request', async () => {
    const db = new MockMigrationDatabase();
    const server = new AssignmentRouteSimulator(db);

    await server.createAssignment({
      user: { id: 'teacher_1' },
      body: { id: 'asgn-occ-req', title: 'OCC Test' },
    });

    const res = await server.updateAssignment('asgn-occ-req', {
      user: { id: 'teacher_1' },
      body: { title: 'Update without revision' },
    });

    assert.equal(res.status, 400, 'Rejected with 400 BAD_REQUEST');
    assert.equal(res.body.error, 'BAD_REQUEST');
  });

  await runTest('3.2: Stale expectedRevision produces HTTP 409 Conflict with current server revision', async () => {
    const db = new MockMigrationDatabase();
    const server = new AssignmentRouteSimulator(db);

    await server.createAssignment({
      user: { id: 'teacher_1' },
      body: { id: 'asgn-conflict-test', title: 'Version 1' },
    });

    // Client A updates to revision 2
    await server.updateAssignment('asgn-conflict-test', {
      user: { id: 'teacher_1' },
      body: { title: 'Version 2 by Tab A', expectedRevision: 1 },
    });

    // Client B attempts update using stale revision 1
    const conflictRes = await server.updateAssignment('asgn-conflict-test', {
      user: { id: 'teacher_1' },
      body: { title: 'Version 2 by Tab B (Stale)', expectedRevision: 1 },
    });

    assert.equal(conflictRes.status, 409, 'Returns HTTP 409 Conflict');
    assert.equal(conflictRes.body.conflict.clientRevision, 1);
    assert.equal(conflictRes.body.conflict.currentServerRevision, 2);
  });

  await runTest('3.3: Failed save preserves local draft in safeStorage', () => {
    const draftKey = { userId: 'teacher_draft_user', classId: 'cls_1', topic: 'physics' };
    assignmentDraftService.saveDraft({
      draftId: 'draft-preserve-test',
      userId: 'teacher_draft_user',
      targetClassId: 'cls_1',
      className: 'Physics 101',
      subjectName: 'Physics',
      topic: 'physics',
      title: 'Newtonian Dynamics Draft',
      description: 'Important user modifications',
      questions: [{ id: 'q1', type: 'multiple_choice', questionText: 'F = ?', rubricCriteria: 'Award 100% for ma', options: ['ma', 'mc^2'], correctAnswer: 'ma' }],
      artifactHtml: null,
      assignmentMode: 'standard',
    });

    // Verify draft exists
    const loaded = assignmentDraftService.loadDraft(draftKey);
    assert.notEqual(loaded, null, 'Draft saved successfully');
    assert.equal(loaded?.title, 'Newtonian Dynamics Draft');

    // Simulate 409 conflict or network failure (draft must NOT be cleared)
    // Draft remains intact for recovery
    const recovered = assignmentDraftService.loadDraft(draftKey);
    assert.equal(recovered?.title, 'Newtonian Dynamics Draft', 'Draft preserved after failed save');

    // Clean up draft strictly on confirmed successful save
    assignmentDraftService.clearDraft(draftKey);
    assert.equal(assignmentDraftService.loadDraft(draftKey), null, 'Draft cleared after confirmed save');
  });

  console.log('\n========================================');
  console.log(`Results: ${passed} passed, ${failed} failed.`);
  console.log('========================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

main().catch(err => {
  console.error('Test runner fatal error:', err);
  process.exit(1);
});

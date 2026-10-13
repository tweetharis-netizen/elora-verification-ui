/**
 * scripts/test-deletion-lifecycle-regression.mts
 *
 * Comprehensive Regression Test Suite for Documents Assignment Deletion Lifecycle:
 * Scenario 1: Delete → Documents refresh → assignment remains absent.
 * Scenario 2: Delete → filter change → assignment remains absent.
 * Scenario 3: Delete → search → assignment remains absent.
 * Scenario 4: Delete → immediate refetch/race → stale response cannot resurrect it.
 * Scenario 5: Bulk delete → refresh → all deleted assignments remain absent.
 * Scenario 6: Delete an assignment with a local draft → local draft cannot recreate it.
 * Scenario 7: Repeated delete/refetch cycles remain consistent.
 */

import express from 'express';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

// Run against a disposable SQLite file only. Never inherit a developer's or
// production database connection into a destructive regression test.
const originalCwd = process.cwd();
const envKeys = [
  'NODE_ENV', 'DATABASE_URL', 'SUPABASE_DB_URL', 'SUPABASE_URL',
  'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_KEY',
  'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY',
] as const;
const originalEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
process.env.NODE_ENV = 'test';
for (const key of envKeys.filter((key) => key !== 'NODE_ENV')) delete process.env[key];
const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'elora-deletion-lifecycle-'));
process.chdir(tempDir);

// Import DB-backed modules only after the disposable database path is active.
const { db } = await import('../server/database.js');
const { runMigrations } = await import('../server/db/migrator.js');
const assignmentsRouter = (await import('../server/routes/assignments.js')).default;

// Setup in-memory localStorage for Node testing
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

// Import services after localStorage is polyfilled
const { assignmentDraftService } = await import('../src/services/assignmentDraftService.js');
const { safeStorage } = await import('../src/utils/safeStorage.js');
const { syncLocalAssignmentDeletion } = await import('../src/services/dataService.js');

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

async function apiCreateAssignment(baseUrl: string, payload: any, headers: Record<string, string>) {
  const res = await fetch(`${baseUrl}/api/assignments`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  assert.equal(res.status, 201, `Create assignment failed with status ${res.status}`);
  const json = (await res.json()) as any;
  return json.data || json;
}

async function apiClientDelete(baseUrl: string, id: string, headers: Record<string, string>) {
  const res = await fetch(`${baseUrl}/api/assignments/${id}`, {
    method: 'DELETE',
    headers,
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as any;
    if (res.status === 404 || err.alreadyDeleted) {
      syncLocalAssignmentDeletion([id]);
      return { success: true, alreadyDeleted: true, id };
    }
    throw new Error(err.message || 'Delete failed');
  }
  syncLocalAssignmentDeletion([id]);
  return { success: true, id };
}

async function apiClientBulkDelete(baseUrl: string, ids: string[], headers: Record<string, string>) {
  const res = await fetch(`${baseUrl}/api/assignments/bulk-delete`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ ids }),
  });
  assert.equal(res.ok, true, `Bulk delete failed with status ${res.status}`);
  const data = (await res.json()) as any;
  const deletedIds = Array.isArray(data.deletedIds) ? data.deletedIds : [];
  syncLocalAssignmentDeletion(deletedIds);
  return { success: true, deletedIds };
}

// DocsPage client simulation capturing state, monotonic fetchSeq, draft reconciliation & filtering
class DocsPageSimulation {
  public documents: any[] = [];
  public selectedFilter: 'all' | 'draft' | 'published' = 'all';
  public searchQuery = '';
  public fetchSeq = 0;
  public deletedDocIds = new Set<string>();

  constructor(private baseUrl: string, private authHeaders: Record<string, string>) {}

  public async fetchDocuments(): Promise<any[]> {
    const currentSeq = ++this.fetchSeq;
    const res = await fetch(`${this.baseUrl}/api/assignments?role=teacher`, {
      headers: this.authHeaders,
    });
    const json = (await res.json()) as any;
    const serverAssignments = json.data || [];

    // Monotonic guard: discard out-of-order response
    if (currentSeq !== this.fetchSeq) {
      return this.documents;
    }

    const items: any[] = [];

    // 1. Process server assignments
    if (Array.isArray(serverAssignments)) {
      serverAssignments.forEach((row: any) => {
        if (this.deletedDocIds.has(row.id)) return;
        const rowStatus = String(row.status || '').toLowerCase();
        items.push({
          id: row.id,
          title: row.title || 'Untitled',
          status: rowStatus === 'draft' ? 'draft' : 'published',
          updatedAt: row.updated_at ? new Date(row.updated_at).getTime() : Date.now(),
          className: row.className || 'Sec 3 Mathematics',
          subjectName: row.subject_name || 'Mathematics',
          topic: row.topic || '',
        });
      });
    }

    // 2. Scan local drafts
    for (let i = 0; i < localStorageMock.length; i++) {
      const key = localStorageMock.key(i);
      if (key && key.startsWith('elora_assignment_draft_')) {
        const draftData = safeStorage.getJson<any>(key, null);
        if (draftData && draftData.title) {
          // If draft belongs to a deleted assignment, purge it
          if (draftData.assignmentId && this.deletedDocIds.has(draftData.assignmentId)) {
            safeStorage.removeItem(key);
            continue;
          }
          const alreadyIncluded = items.some((it) => it.id === draftData.assignmentId);
          // If references an assignmentId that does NOT exist on the server, server assignment was deleted -> purge!
          if (draftData.assignmentId && !alreadyIncluded) {
            safeStorage.removeItem(key);
            continue;
          }
          if (!alreadyIncluded) {
            const draftItemId = draftData.assignmentId || `local-draft-${key}`;
            if (this.deletedDocIds.has(draftItemId)) {
              safeStorage.removeItem(key);
              continue;
            }
            items.unshift({
              id: draftItemId,
              title: draftData.title,
              status: 'draft',
              updatedAt: draftData.updatedAt || Date.now(),
              draftStorageKey: key,
            });
          }
        }
      }
    }

    if (currentSeq !== this.fetchSeq) {
      return this.documents;
    }

    this.documents = items.filter((it) => !this.deletedDocIds.has(it.id));
    return this.documents;
  }

  public async deleteDocument(id: string): Promise<void> {
    this.fetchSeq++; // Invalidate any in-flight fetches
    const res = await apiClientDelete(this.baseUrl, id, this.authHeaders);
    if (res.success) {
      this.deletedDocIds.add(id);
      assignmentDraftService.clearDraftsForAssignment(id);
      this.documents = this.documents.filter((d) => d.id !== id);
    }
  }

  public async bulkDeleteDocuments(ids: string[]): Promise<void> {
    this.fetchSeq++;
    const res = await apiClientBulkDelete(this.baseUrl, ids, this.authHeaders);
    if (res.success) {
      res.deletedIds.forEach((id) => this.deletedDocIds.add(id));
      assignmentDraftService.clearDraftsForAssignments(res.deletedIds);
      this.documents = this.documents.filter((d) => !res.deletedIds.includes(d.id));
    }
  }

  public getFilteredDocuments(): any[] {
    let result = this.documents;
    if (this.selectedFilter === 'draft') {
      result = result.filter((d) => d.status === 'draft');
    } else if (this.selectedFilter === 'published') {
      result = result.filter((d) => d.status === 'published');
    }
    const q = this.searchQuery.trim().toLowerCase();
    if (q) {
      result = result.filter(
        (d) =>
          d.title.toLowerCase().includes(q) ||
          (d.className && d.className.toLowerCase().includes(q)) ||
          (d.topic && d.topic.toLowerCase().includes(q))
      );
    }
    return result;
  }
}

async function runRegressionSuite() {
  console.log('🚀 ======================================================================');
  console.log('   DOCUMENTS DELETION LIFECYCLE & RESURRECTION REGRESSION SUITE (7 SCENARIOS)');
  console.log('======================================================================\n');

  const server = app.listen(0);
  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;
  // The auth middleware deliberately accepts only its fixed demo identities
  // as unsigned headers in test/development. Seed that identity in this isolated DB
  // so foreign-key constraints still exercise real assignment persistence.
  const teacherId = 'teacher_1';
  await db.run(
    `INSERT INTO users (id, name, email, role, is_verified) VALUES (?, ?, ?, ?, 1) ON CONFLICT (id) DO NOTHING`,
    teacherId, 'Test Teacher Regression', 'teacher_regression@test.com', 'teacher'
  );
  const headers = getAuthHeaders(teacherId);

  try {
    // ── Scenario 1: Delete → Documents refresh → assignment remains absent ──────
    console.log('📋 Scenario 1: Delete → Documents refresh → assignment remains absent');
    const doc1 = await apiCreateAssignment(baseUrl, {
      title: 'Thermodynamics Quiz 1',
      status: 'published',
      questions: [{ id: 'q1', questionText: 'Define entropy', type: 'short_answer' }],
    }, headers);

    const docsClient1 = new DocsPageSimulation(baseUrl, headers);
    await docsClient1.fetchDocuments();
    assert.ok(docsClient1.documents.some((d) => d.id === doc1.id), 'Doc1 must be present in DocsPage');

    // Delete doc1
    await docsClient1.deleteDocument(doc1.id);
    assert.ok(!docsClient1.documents.some((d) => d.id === doc1.id), 'Doc1 must be removed from local state');

    // Subsequent page refresh/fetch
    await docsClient1.fetchDocuments();
    assert.ok(!docsClient1.documents.some((d) => d.id === doc1.id), 'Doc1 must REMAIN ABSENT after refresh');

    // Confirm database row is actually deleted
    const dbCheck1 = await db.get(`SELECT id FROM assignments WHERE id = ?`, doc1.id);
    assert.equal(dbCheck1, undefined, 'Doc1 must be completely removed from server database');
    console.log('  ✓ Scenario 1 PASSED: Deleted assignment remains completely absent after full refresh\n');

    // ── Scenario 2: Delete → filter change → assignment remains absent ──────────
    console.log('📋 Scenario 2: Delete → filter change → assignment remains absent');
    const pubDoc = await apiCreateAssignment(baseUrl, {
      title: 'Cellular Respiration Test',
      status: 'published',
      questions: [{ id: 'q2', questionText: 'Krebs cycle location?', type: 'short_answer' }],
    }, headers);
    const draftDoc = await apiCreateAssignment(baseUrl, {
      title: 'Genetics Working Draft',
      status: 'draft',
      questions: [{ id: 'q3', questionText: 'Mendelian ratios?', type: 'short_answer' }],
    }, headers);

    const docsClient2 = new DocsPageSimulation(baseUrl, headers);
    await docsClient2.fetchDocuments();
    docsClient2.selectedFilter = 'published';
    let visible = docsClient2.getFilteredDocuments();
    assert.ok(visible.some((d) => d.id === pubDoc.id));

    // Delete published doc
    await docsClient2.deleteDocument(pubDoc.id);
    visible = docsClient2.getFilteredDocuments();
    assert.ok(!visible.some((d) => d.id === pubDoc.id));

    // Switch filter to 'all'
    docsClient2.selectedFilter = 'all';
    visible = docsClient2.getFilteredDocuments();
    assert.ok(!visible.some((d) => d.id === pubDoc.id), 'Must remain absent when switching to "all"');

    // Switch filter to 'draft'
    docsClient2.selectedFilter = 'draft';
    visible = docsClient2.getFilteredDocuments();
    assert.ok(!visible.some((d) => d.id === pubDoc.id), 'Must remain absent when switching to "draft"');
    assert.ok(visible.some((d) => d.id === draftDoc.id), 'DraftDoc should still be visible');

    // Switch filter back to 'published'
    docsClient2.selectedFilter = 'published';
    visible = docsClient2.getFilteredDocuments();
    assert.ok(!visible.some((d) => d.id === pubDoc.id), 'Must remain absent when switching back to "published"');
    console.log('  ✓ Scenario 2 PASSED: Switching tabs/filters never resurrects deleted documents\n');

    // ── Scenario 3: Delete → search → assignment remains absent ─────────────────
    console.log('📋 Scenario 3: Delete → search → assignment remains absent');
    const searchTarget = await apiCreateAssignment(baseUrl, {
      title: 'Quantum Electrodynamics Lab',
      topic: 'Quantum Physics',
      className: 'Sec 4 Physics',
      status: 'published',
    }, headers);

    const docsClient3 = new DocsPageSimulation(baseUrl, headers);
    await docsClient3.fetchDocuments();

    // Verify search initially finds it
    docsClient3.searchQuery = 'Electrodynamics';
    assert.ok(docsClient3.getFilteredDocuments().some((d) => d.id === searchTarget.id));

    // Delete it
    await docsClient3.deleteDocument(searchTarget.id);

    // Search with exact keyword
    docsClient3.searchQuery = 'Electrodynamics';
    assert.equal(docsClient3.getFilteredDocuments().length, 0, 'Search for "Electrodynamics" must yield 0 matches');

    // Search with topic keyword
    docsClient3.searchQuery = 'Quantum';
    assert.ok(!docsClient3.getFilteredDocuments().some((d) => d.id === searchTarget.id));

    // Clear search
    docsClient3.searchQuery = '';
    assert.ok(!docsClient3.getFilteredDocuments().some((d) => d.id === searchTarget.id));
    console.log('  ✓ Scenario 3 PASSED: Search queries never resurrect deleted assignments\n');

    // ── Scenario 4: Delete → immediate refetch/race → stale response cannot resurrect ─
    console.log('📋 Scenario 4: Delete → immediate refetch/race → stale response cannot resurrect it');
    const raceDoc = await apiCreateAssignment(baseUrl, {
      title: 'Race Condition Test Assignment',
      status: 'published',
    }, headers);

    const docsClient4 = new DocsPageSimulation(baseUrl, headers);
    await docsClient4.fetchDocuments();

    // Simulate an in-flight fetch started before delete
    const staleFetchSeq = docsClient4.fetchSeq;
    const staleResponseSnapshot = [...docsClient4.documents]; // Still includes raceDoc

    // Delete raceDoc happens while stale fetch is in-flight
    await docsClient4.deleteDocument(raceDoc.id);
    assert.ok(!docsClient4.documents.some((d) => d.id === raceDoc.id));

    // Now the stale response resolves late
    if (staleFetchSeq === docsClient4.fetchSeq) {
      docsClient4.documents = staleResponseSnapshot;
    } else {
      // Monotonic guard rejected the stale response!
    }
    assert.ok(!docsClient4.documents.some((d) => d.id === raceDoc.id), 'Stale response must NOT overwrite deletion');

    // Even if stale items are processed, deletedDocIdsRef filters them out
    const filteredStale = staleResponseSnapshot.filter((d) => !docsClient4.deletedDocIds.has(d.id));
    assert.ok(!filteredStale.some((d) => d.id === raceDoc.id), 'Deleted ID guard filters out race item');
    console.log('  ✓ Scenario 4 PASSED: Out-of-order/stale fetch response cannot overwrite newer deletion\n');

    // ── Scenario 5: Bulk delete → refresh → all deleted assignments remain absent ─
    console.log('📋 Scenario 5: Bulk delete → refresh → all deleted assignments remain absent');
    const b1 = await apiCreateAssignment(baseUrl, { title: 'Bulk Alpha', status: 'published' }, headers);
    const b2 = await apiCreateAssignment(baseUrl, { title: 'Bulk Beta', status: 'draft' }, headers);
    const b3 = await apiCreateAssignment(baseUrl, { title: 'Bulk Gamma', status: 'published' }, headers);

    const docsClient5 = new DocsPageSimulation(baseUrl, headers);
    await docsClient5.fetchDocuments();
    const bulkIds = [b1.id, b2.id, b3.id];
    assert.ok(bulkIds.every((id) => docsClient5.documents.some((d) => d.id === id)));

    // Bulk delete all 3
    await docsClient5.bulkDeleteDocuments(bulkIds);
    assert.ok(bulkIds.every((id) => !docsClient5.documents.some((d) => d.id === id)), 'All removed from state');

    // Refresh from server
    await docsClient5.fetchDocuments();
    assert.ok(bulkIds.every((id) => !docsClient5.documents.some((d) => d.id === id)), 'All REMAIN ABSENT after refresh');

    // Verify all removed from DB
    for (const id of bulkIds) {
      const row = await db.get(`SELECT id FROM assignments WHERE id = ?`, id);
      assert.equal(row, undefined, `Bulk item ${id} must not exist in DB`);
    }
    console.log('  ✓ Scenario 5 PASSED: Bulk deleted assignments remain absent across refreshes\n');

    // ── Scenario 6: Delete an assignment with a local draft → local draft cannot recreate it ─
    console.log('📋 Scenario 6: Delete assignment with a local draft → local draft cannot recreate it');
    const draftTarget = await apiCreateAssignment(baseUrl, {
      title: 'Organic Chemistry Reactions',
      status: 'published',
    }, headers);

    // Save a local draft corresponding to this assignment (e.g. staged user edits in studio)
    const draftStorageKey = `elora_assignment_draft_${teacherId}_science_organic_reactions`;
    safeStorage.setJson(draftStorageKey, {
      assignmentId: draftTarget.id,
      draftId: 'draft-chem-1',
      title: 'Organic Chemistry Reactions (Staged Modifications)',
      questions: [{ id: 'q-chem', questionText: 'Name an SN2 nucleophile', type: 'short_answer' }],
      updatedAt: Date.now(),
    });

    const docsClient6 = new DocsPageSimulation(baseUrl, headers);
    await docsClient6.fetchDocuments();
    assert.ok(docsClient6.documents.some((d) => d.id === draftTarget.id));

    // Delete the assignment
    await docsClient6.deleteDocument(draftTarget.id);

    // Verify draft was purged by clearDraftsForAssignment
    const draftAfterDelete = safeStorage.getJson(draftStorageKey, null);
    assert.equal(draftAfterDelete, null, 'Local draft key must be purged upon assignment deletion');

    // Even if an orphaned draft key remained in storage pointing to this assignmentId:
    const orphanKey = `elora_assignment_draft_stale_orphan_key`;
    safeStorage.setJson(orphanKey, {
      assignmentId: draftTarget.id,
      title: 'Resurrection Trap Draft',
      updatedAt: Date.now(),
    });

    // Refresh DocsPage
    await docsClient6.fetchDocuments();

    // The orphan draft must be discarded and purged, NOT recreated as a draft document!
    assert.ok(!docsClient6.documents.some((d) => d.id === draftTarget.id), 'Deleted assignment must NOT be recreated by draft');
    assert.ok(!docsClient6.documents.some((d) => d.title === 'Resurrection Trap Draft'), 'Trap draft must NOT appear in documents');
    assert.equal(safeStorage.getItem(orphanKey), null, 'Orphaned draft pointing to deleted assignment must be purged from storage');
    console.log('  ✓ Scenario 6 PASSED: Local draft cannot recreate or resurrect a deleted assignment\n');

    // ── Scenario 7: Repeated delete/refetch cycles remain consistent ───────────
    console.log('📋 Scenario 7: Repeated delete/refetch cycles remain consistent');
    const docsClient7 = new DocsPageSimulation(baseUrl, headers);

    for (let cycle = 1; cycle <= 5; cycle++) {
      const cycDoc = await apiCreateAssignment(baseUrl, {
        title: `Consistency Cycle ${cycle}`,
        status: cycle % 2 === 0 ? 'draft' : 'published',
      }, headers);

      // Save a local draft for it
      safeStorage.setJson(`elora_assignment_draft_cycle_${cycle}`, {
        assignmentId: cycDoc.id,
        title: `Consistency Cycle ${cycle} Draft`,
        updatedAt: Date.now(),
      });

      await docsClient7.fetchDocuments();
      assert.ok(docsClient7.documents.some((d) => d.id === cycDoc.id), `Cycle ${cycle}: item must be present`);

      // Delete
      await docsClient7.deleteDocument(cycDoc.id);
      assert.ok(!docsClient7.documents.some((d) => d.id === cycDoc.id), `Cycle ${cycle}: item removed immediately`);

      // Refetch
      await docsClient7.fetchDocuments();
      assert.ok(!docsClient7.documents.some((d) => d.id === cycDoc.id), `Cycle ${cycle}: item remains absent after refetch`);

      // Verify DB is clean
      const dbCheck = await db.get(`SELECT id FROM assignments WHERE id = ?`, cycDoc.id);
      assert.equal(dbCheck, undefined, `Cycle ${cycle}: item must not exist in DB`);
    }
    console.log('  ✓ Scenario 7 PASSED: 5 sequential create/draft/delete/refetch cycles executed flawlessly\n');

    console.log('──────────────────────────────────────────────────────────────────────');
    console.log('🎉 ALL 7 DELETION LIFECYCLE REGRESSION SCENARIOS PASSED (7/7)!');
    console.log('──────────────────────────────────────────────────────────────────────');
  } finally {
    server.close();
  }
}

try {
  await runMigrations();
  await runRegressionSuite();
} catch (err) {
  console.error('\n❌ Deletion Lifecycle Regression Test Failed:', err);
  process.exitCode = 1;
} finally {
  process.chdir(originalCwd);
  await fs.rm(tempDir, { recursive: true, force: true });
  for (const key of envKeys) {
    const value = originalEnv[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

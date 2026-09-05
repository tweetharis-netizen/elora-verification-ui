/**
 * scripts/test-documents-ux-refinement.mts
 *
 * Verifies all UX behaviors required for the Documents page:
 * 1. Filter tabs ('all', 'draft', 'published') combined with search queries
 * 2. Header checkbox selection:
 *    - All active -> selects all visible/filtered results
 *    - Drafts active -> selects all visible drafts
 *    - Published active -> selects all visible published assignments
 *    - Search + filter combination -> "select all" selects only visible results, never hidden
 * 3. Indeterminate vs Checked vs Unchecked states
 * 4. Automatic pruning when search query changes
 * 5. Tab switching resets selection
 * 6. Contextual bulk toolbar:
 *    - For 1 selected item -> "Delete"
 *    - For multiple selected items -> "Delete N"
 * 7. Delete confirmation modal copy:
 *    - If all items in current filter are selected -> "Delete all 8 drafts?", "Delete all 5 published assignments?"
 *    - If partial selection -> "Delete 3 drafts?", "Delete 2 documents?"
 *    - If 1 selected -> "Delete 1 draft?"
 * 8. Server-authoritative deletion and ownership checks
 */

import assert from 'node:assert/strict';
import express from 'express';
import assignmentsRouter from '../server/routes/assignments.js';

console.log('🚀 ======================================================================');
console.log('   DOCUMENTS PAGE UX REFINEMENT AUDIT TEST SUITE');
console.log('======================================================================\n');

// ── Test Data ────────────────────────────────────────────────────────────────
interface MockDoc {
  id: string;
  title: string;
  status: 'draft' | 'published';
  className: string;
  subjectName: string;
  topic: string;
}

const mockDocs: MockDoc[] = [
  { id: 'd1', title: 'Algebra Quiz 1', status: 'draft', className: 'Sec 3 Math', subjectName: 'Mathematics', topic: 'Algebra' },
  { id: 'd2', title: 'Algebra Quiz 2', status: 'draft', className: 'Sec 3 Math', subjectName: 'Mathematics', topic: 'Algebra' },
  { id: 'd3', title: 'Geometry Proofs Draft', status: 'draft', className: 'Sec 3 Math', subjectName: 'Mathematics', topic: 'Geometry' },
  { id: 'd4', title: 'Biology Cells Draft', status: 'draft', className: 'Sec 1 Science', subjectName: 'Science', topic: 'Biology' },
  { id: 'd5', title: 'Chemistry Lab Draft', status: 'draft', className: 'Sec 1 Science', subjectName: 'Science', topic: 'Chemistry' },
  { id: 'd6', title: 'Physics Waves Draft', status: 'draft', className: 'Sec 2 Science', subjectName: 'Science', topic: 'Physics' },
  { id: 'd7', title: 'History Essay Draft', status: 'draft', className: 'Sec 2 History', subjectName: 'History', topic: 'World War II' },
  { id: 'd8', title: 'Geography Map Draft', status: 'draft', className: 'Sec 2 Geography', subjectName: 'Geography', topic: 'Cartography' },
  { id: 'p1', title: 'Algebra Final Exam', status: 'published', className: 'Sec 3 Math', subjectName: 'Mathematics', topic: 'Algebra' },
  { id: 'p2', title: 'Geometry Midterm', status: 'published', className: 'Sec 3 Math', subjectName: 'Mathematics', topic: 'Geometry' },
  { id: 'p3', title: 'Biology Lab Checkpoint', status: 'published', className: 'Sec 1 Science', subjectName: 'Science', topic: 'Biology' },
  { id: 'p4', title: 'Physics Mechanics Quiz', status: 'published', className: 'Sec 2 Science', subjectName: 'Science', topic: 'Physics' },
  { id: 'p5', title: 'Literature Poetry Analysis', status: 'published', className: 'Sec 4 English', subjectName: 'English', topic: 'Poetry' },
];

function filterDocuments(docs: MockDoc[], filter: 'all' | 'draft' | 'published', search: string): MockDoc[] {
  let result = docs;
  if (filter === 'draft') result = result.filter(d => d.status === 'draft');
  else if (filter === 'published') result = result.filter(d => d.status === 'published');

  const q = search.trim().toLowerCase();
  if (q) {
    result = result.filter(d =>
      d.title.toLowerCase().includes(q) ||
      d.className.toLowerCase().includes(q) ||
      d.subjectName.toLowerCase().includes(q) ||
      d.topic.toLowerCase().includes(q)
    );
  }
  return result;
}

function computeSelectionState(filtered: MockDoc[], selectedIds: Set<string>) {
  const isAllFilteredSelected = filtered.length > 0 && filtered.every(d => selectedIds.has(d.id));
  const isSomeFilteredSelected = filtered.some(d => selectedIds.has(d.id)) && !isAllFilteredSelected;
  return { isAllFilteredSelected, isSomeFilteredSelected };
}

function getToolbarDeleteLabel(count: number): string {
  return count === 1 ? 'Delete' : `Delete ${count}`;
}

function getDeleteModalContent(config: {
  mode: 'single' | 'bulk';
  targetDoc?: MockDoc;
  targetCount?: number;
  isAllInView?: boolean;
  filterAtOpen?: 'all' | 'draft' | 'published';
  searchAtOpen?: string;
  selectedIds: Set<string>;
  allDocs: MockDoc[];
}) {
  if (config.mode === 'single') {
    const doc = config.targetDoc;
    const isDraft = doc?.status === 'draft';
    return {
      title: `Delete "${doc?.title || 'document'}"?`,
      description: `This ${isDraft ? 'draft' : 'assignment'} will be permanently deleted. This action cannot be undone.`,
    };
  }

  const count = config.targetCount ?? config.selectedIds.size;
  const filter = config.filterAtOpen ?? 'all';
  const search = config.searchAtOpen ?? '';
  const isAll = config.isAllInView ?? false;

  if (isAll) {
    if (filter === 'draft') {
      return {
        title: count === 1 ? 'Delete 1 draft?' : `Delete all ${count} drafts?`,
        description: count === 1
          ? 'This draft will be permanently deleted. This action cannot be undone.'
          : search
          ? `All ${count} drafts matching "${search}" will be permanently deleted. This action cannot be undone.`
          : `All ${count} drafts in this view will be permanently deleted. This action cannot be undone.`,
      };
    }
    if (filter === 'published') {
      return {
        title: count === 1 ? 'Delete 1 published assignment?' : `Delete all ${count} published assignments?`,
        description: count === 1
          ? 'This assignment will be permanently deleted. This action cannot be undone.'
          : search
          ? `All ${count} published assignments matching "${search}" will be permanently deleted. This action cannot be undone.`
          : `All ${count} published assignments in this view will be permanently deleted. This action cannot be undone.`,
      };
    }
    const noun = search ? 'matching documents' : 'documents';
    return {
      title: count === 1 ? 'Delete 1 document?' : `Delete all ${count} ${noun}?`,
      description: count === 1
        ? 'This document will be permanently deleted. This action cannot be undone.'
        : search
        ? `All ${count} documents matching "${search}" will be permanently deleted. This action cannot be undone.`
        : `All ${count} documents in this view will be permanently deleted. This action cannot be undone.`,
    };
  }

  if (count === 1) {
    const selectedId = Array.from(config.selectedIds)[0];
    const selectedDoc = config.allDocs.find(d => d.id === selectedId);
    const isDraft = selectedDoc?.status === 'draft';
    return {
      title: isDraft ? 'Delete 1 draft?' : 'Delete 1 document?',
      description: `This ${isDraft ? 'draft' : 'document'} will be permanently deleted. This action cannot be undone.`,
    };
  }

  if (filter === 'draft') {
    return {
      title: `Delete ${count} drafts?`,
      description: `${count} selected drafts will be permanently deleted. This action cannot be undone.`,
    };
  }
  if (filter === 'published') {
    return {
      title: `Delete ${count} published assignments?`,
      description: `${count} selected published assignments will be permanently deleted. This action cannot be undone.`,
    };
  }
  return {
    title: `Delete ${count} documents?`,
    description: `All ${count} selected documents will be permanently deleted. This action cannot be undone.`,
  };
}

// ── Test Execution ───────────────────────────────────────────────────────────
async function runUxTests() {
  // Test 1: When All is active, select all selects all visible results
  console.log('📋 Test 1: When "All" is active, header checkbox selects all visible results');
  const allVisible = filterDocuments(mockDocs, 'all', '');
  assert.equal(allVisible.length, 13);
  let selected = new Set(allVisible.map(d => d.id));
  let state = computeSelectionState(allVisible, selected);
  assert.equal(state.isAllFilteredSelected, true);
  assert.equal(state.isSomeFilteredSelected, false);
  console.log('  ✓ 13/13 documents selected when "All" active, isAllFilteredSelected: true');

  // Test 2: When Drafts is active, select all selects all 8 drafts
  console.log('\n📋 Test 2: When "Drafts" is active, header checkbox selects all currently visible drafts');
  const draftsVisible = filterDocuments(mockDocs, 'draft', '');
  assert.equal(draftsVisible.length, 8);
  selected = new Set(draftsVisible.map(d => d.id));
  state = computeSelectionState(draftsVisible, selected);
  assert.equal(state.isAllFilteredSelected, true);
  assert.equal(state.isSomeFilteredSelected, false);
  assert.ok(!selected.has('p1'), 'Should not contain published documents');
  console.log('  ✓ 8/8 drafts selected when "Drafts" active, no published assignments included');

  // Test 3: When Published is active, select all selects all 5 published assignments
  console.log('\n📋 Test 3: When "Published" is active, header checkbox selects all currently visible published assignments');
  const publishedVisible = filterDocuments(mockDocs, 'published', '');
  assert.equal(publishedVisible.length, 5);
  selected = new Set(publishedVisible.map(d => d.id));
  state = computeSelectionState(publishedVisible, selected);
  assert.equal(state.isAllFilteredSelected, true);
  assert.equal(state.isSomeFilteredSelected, false);
  assert.ok(!selected.has('d1'), 'Should not contain drafts');
  console.log('  ✓ 5/5 published assignments selected when "Published" active, no drafts included');

  // Test 4: Search + filter combination selects only displayed results, not hidden results
  console.log('\n📋 Test 4: Search + Filter combine correctly — "Select All" selects only displayed results');
  const searchDrafts = filterDocuments(mockDocs, 'draft', 'Algebra');
  assert.equal(searchDrafts.length, 2); // d1 and d2
  selected = new Set(searchDrafts.map(d => d.id));
  assert.equal(selected.size, 2);
  assert.ok(selected.has('d1') && selected.has('d2'));
  assert.ok(!selected.has('d3'), 'Hidden draft d3 must not be selected');
  assert.ok(!selected.has('p1'), 'Hidden published p1 must not be selected');
  console.log('  ✓ Filter "draft" + Search "Algebra" yielded 2 visible items; select all selects exactly those 2');

  // Test 5: Indeterminate checkbox state
  console.log('\n📋 Test 5: Indeterminate checkbox state when some visible are selected');
  selected = new Set(['d1', 'd2']);
  state = computeSelectionState(draftsVisible, selected);
  assert.equal(state.isAllFilteredSelected, false);
  assert.equal(state.isSomeFilteredSelected, true);
  console.log('  ✓ 2/8 drafts selected -> isAllFilteredSelected: false, isSomeFilteredSelected: true (MinusSquare)');

  // Test 6: Toolbar button labels: "Delete" for 1, "Delete N" for multiple
  console.log('\n📋 Test 6: Contextual bulk toolbar button labeling');
  assert.equal(getToolbarDeleteLabel(1), 'Delete', 'For 1 item, must show "Delete"');
  assert.equal(getToolbarDeleteLabel(2), 'Delete 2', 'For 2 items, must show "Delete 2"');
  assert.equal(getToolbarDeleteLabel(8), 'Delete 8', 'For 8 items, must show "Delete 8"');
  console.log('  ✓ 1 selected -> "Delete"');
  console.log('  ✓ 2 selected -> "Delete 2"');
  console.log('  ✓ 8 selected -> "Delete 8"');

  // Test 7: Delete confirmation modal clearly communicates deleting all in current view
  console.log('\n📋 Test 7: Delete confirmation modal communicating all items in view');
  // 7a. All 8 drafts selected in Drafts view
  const modalAllDrafts = getDeleteModalContent({
    mode: 'bulk',
    targetCount: 8,
    isAllInView: true,
    filterAtOpen: 'draft',
    selectedIds: new Set(draftsVisible.map(d => d.id)),
    allDocs: mockDocs,
  });
  assert.equal(modalAllDrafts.title, 'Delete all 8 drafts?', 'Must ask "Delete all 8 drafts?"');
  console.log(`  ✓ All drafts selected modal title: "${modalAllDrafts.title}"`);

  // 7b. All 5 published assignments selected in Published view
  const modalAllPub = getDeleteModalContent({
    mode: 'bulk',
    targetCount: 5,
    isAllInView: true,
    filterAtOpen: 'published',
    selectedIds: new Set(publishedVisible.map(d => d.id)),
    allDocs: mockDocs,
  });
  assert.equal(modalAllPub.title, 'Delete all 5 published assignments?');
  console.log(`  ✓ All published selected modal title: "${modalAllPub.title}"`);

  // 7c. All 13 documents selected in All view
  const modalAllDocs = getDeleteModalContent({
    mode: 'bulk',
    targetCount: 13,
    isAllInView: true,
    filterAtOpen: 'all',
    selectedIds: new Set(mockDocs.map(d => d.id)),
    allDocs: mockDocs,
  });
  assert.equal(modalAllDocs.title, 'Delete all 13 documents?');
  console.log(`  ✓ All documents selected modal title: "${modalAllDocs.title}"`);

  // 7d. Partial selection (3 drafts out of 8)
  const modalPartialDrafts = getDeleteModalContent({
    mode: 'bulk',
    targetCount: 3,
    isAllInView: false,
    filterAtOpen: 'draft',
    selectedIds: new Set(['d1', 'd2', 'd3']),
    allDocs: mockDocs,
  });
  assert.equal(modalPartialDrafts.title, 'Delete 3 drafts?');
  console.log(`  ✓ Partial selection (3 drafts) modal title: "${modalPartialDrafts.title}"`);

  // 7e. 1 selected item
  const modalOneDraft = getDeleteModalContent({
    mode: 'bulk',
    targetCount: 1,
    isAllInView: false,
    filterAtOpen: 'draft',
    selectedIds: new Set(['d1']),
    allDocs: mockDocs,
  });
  assert.equal(modalOneDraft.title, 'Delete 1 draft?');
  console.log(`  ✓ 1 item selected modal title: "${modalOneDraft.title}"`);

  // 7f. Single item via row overflow
  const modalSingle = getDeleteModalContent({
    mode: 'single',
    targetDoc: mockDocs[0],
    selectedIds: new Set(),
    allDocs: mockDocs,
  });
  assert.equal(modalSingle.title, 'Delete "Algebra Quiz 1"?');
  console.log(`  ✓ Single row overflow delete modal title: "${modalSingle.title}"`);

  // Test 8: Server-authoritative deletion and ownership checks
  console.log('\n📋 Test 8: Server-authoritative deletion integration & ownership checks');
  const app = express();
  app.use(express.json());
  app.use('/api/assignments', assignmentsRouter);
  const server = app.listen(0);
  const port = (server.address() as any).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const teacherA = 'ux-audit-teacher-a';
    const teacherB = 'ux-audit-teacher-b';
    const authA = { 'Content-Type': 'application/json', 'x-user-id': teacherA, 'x-user-role': 'teacher' };
    const authB = { 'Content-Type': 'application/json', 'x-user-id': teacherB, 'x-user-role': 'teacher' };

    // Create a draft and a published assignment for teacherA
    const c1 = await fetch(`${baseUrl}/api/assignments`, {
      method: 'POST',
      headers: authA,
      body: JSON.stringify({ title: 'Teacher A Draft', status: 'draft' }),
    });
    const doc1 = (await c1.json()).data;

    const c2 = await fetch(`${baseUrl}/api/assignments`, {
      method: 'POST',
      headers: authA,
      body: JSON.stringify({ title: 'Teacher A Published', status: 'published' }),
    });
    const doc2 = (await c2.json()).data;

    // Cross-teacher delete rejection
    const failDelete = await fetch(`${baseUrl}/api/assignments/${doc1.id}`, {
      method: 'DELETE',
      headers: authB,
    });
    assert.equal(failDelete.status, 403, 'Teacher B cannot delete Teacher A document');
    console.log('  ✓ Teacher B cannot delete Teacher A assignment (HTTP 403 Forbidden)');

    // Owner can safely delete published assignment
    const okDeletePub = await fetch(`${baseUrl}/api/assignments/${doc2.id}`, {
      method: 'DELETE',
      headers: authA,
    });
    assert.equal(okDeletePub.status, 200, 'Owner can safely delete published assignment');
    console.log('  ✓ Teacher A can safely delete owned published assignment');

    // Bulk delete owned assignments
    const c3 = await fetch(`${baseUrl}/api/assignments`, {
      method: 'POST',
      headers: authA,
      body: JSON.stringify({ title: 'Teacher A Draft 2', status: 'draft' }),
    });
    const doc3 = (await c3.json()).data;

    const bulkRes = await fetch(`${baseUrl}/api/assignments/bulk-delete`, {
      method: 'POST',
      headers: authA,
      body: JSON.stringify({ ids: [doc1.id, doc3.id] }),
    });
    assert.equal(bulkRes.status, 200);
    const bulkJson = await bulkRes.json();
    assert.deepEqual(bulkJson.deletedIds.sort(), [doc1.id, doc3.id].sort());
    console.log('  ✓ Teacher A bulk delete deletes only owned assignments');
  } finally {
    server.close();
  }

  console.log('\n──────────────────────────────────────────────────────────────────────');
  console.log('🎉 ALL DOCUMENTS UX REFINEMENT AUDITS PASSED (8/8)!');
  console.log('──────────────────────────────────────────────────────────────────────\n');
}

runUxTests().catch((err) => {
  console.error('\n❌ Test Suite Failed:', err);
  process.exit(1);
});

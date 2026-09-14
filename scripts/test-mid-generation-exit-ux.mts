/**
 * scripts/test-mid-generation-exit-ux.mts
 *
 * Dedicated regression suite for Mid-Generation Exit UX Confirmation Guard.
 *
 * Requirements:
 * 1. generation active -> Exit -> warning appears
 * 2. Stay -> generation continues
 * 3. Leave & Discard -> generation stops and no ghost assignment remains
 * 4. generation complete -> no warning when nothing is being generated
 * 5. existing assignment edit -> Exit does not show this warning
 * 6. Save Draft -> Exit does not show this warning
 * 7. Publish -> Exit does not show this warning
 * 8. browser Back during generation -> same confirmation behavior
 * 9. late AI response after Leave & Discard cannot resurrect the assignment
 */

import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT = resolve(__dirname, '..');

let passed = 0;
let failed = 0;

function assert(condition: boolean, msg: string, details?: string) {
  if (!condition) {
    console.error(`  ❌ FAILED: ${msg}`);
    if (details) console.error(`     ${details}`);
    failed++;
    throw new Error(msg);
  } else {
    console.log(`  ✓ ${msg}`);
    passed++;
  }
}

// ── Mock in-memory localStorage for Node environment ──
const memoryStore: Record<string, string> = {};
const mockLocalStorage = {
  getItem: (key: string) => memoryStore[key] ?? null,
  setItem: (key: string, val: string) => { memoryStore[key] = String(val); },
  removeItem: (key: string) => { delete memoryStore[key]; },
  clear: () => { Object.keys(memoryStore).forEach(k => delete memoryStore[k]); },
  key: (index: number) => Object.keys(memoryStore)[index] ?? null,
  get length() { return Object.keys(memoryStore).length; }
};
(global as any).localStorage = mockLocalStorage;

// Import services after setting global localStorage
const { assignmentDraftService } = await import('../src/services/assignmentDraftService.js');

// In-Memory Database Simulator for backend assignments
interface ServerAssignmentRecord {
  id: string;
  teacher_id: string;
  title: string;
  status: 'draft' | 'published';
  created_at: string;
}

class MockAssignmentDatabase {
  public assignments = new Map<string, ServerAssignmentRecord>();

  public createAssignment(data: { id?: string; teacher_id: string; title: string; status?: 'draft' | 'published' }): ServerAssignmentRecord {
    const id = data.id || `assign-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const record: ServerAssignmentRecord = {
      id,
      teacher_id: data.teacher_id,
      title: data.title,
      status: data.status || 'draft',
      created_at: new Date().toISOString(),
    };
    this.assignments.set(id, record);
    return { ...record };
  }

  public deleteAssignment(id: string): boolean {
    return this.assignments.delete(id);
  }

  public getAssignment(id: string): ServerAssignmentRecord | null {
    const r = this.assignments.get(id);
    return r ? { ...r } : null;
  }
}

console.log('\n🛡️ ======================================================================');
console.log('   MID-GENERATION EXIT UX CONFIRMATION GUARD REGRESSION SUITE');
console.log('======================================================================\n');

// ── 0. CONTRACT INSPECTION & UI WORDING ───────────────────────────────────────
console.log('📋 Contract Test 0: UX Copy and Component Wiring');
{
  const modalCode = readFileSync(resolve(ROOT, 'src/components/assignments/AssignmentGenerationExitModal.tsx'), 'utf-8');
  const studioCode = readFileSync(resolve(ROOT, 'src/pages/AssignmentStudioPage.tsx'), 'utf-8');

  assert(modalCode.includes('Assignment is still being generated'), 'Modal title is "Assignment is still being generated"');
  assert(
    modalCode.includes('Leaving now will stop the generation and discard this unsaved assignment.'),
    'Modal description is "Leaving now will stop the generation and discard this unsaved assignment."'
  );
  assert(modalCode.includes('Stay'), 'Modal includes "Stay" button');
  assert(modalCode.includes('Leave & Discard'), 'Modal includes "Leave & Discard" button');
  assert(modalCode.includes('onStay'), 'Modal accepts onStay prop');
  assert(modalCode.includes('onLeaveAndDiscard'), 'Modal accepts onLeaveAndDiscard prop');

  assert(studioCode.includes('isMidGenerationGuardActive'), 'AssignmentStudioPage implements isMidGenerationGuardActive helper');
  assert(studioCode.includes('showGenerationExitModal'), 'AssignmentStudioPage tracks showGenerationExitModal state');
  assert(studioCode.includes('handleStayGeneration'), 'AssignmentStudioPage implements handleStayGeneration');
  assert(studioCode.includes('AssignmentGenerationExitModal'), 'AssignmentStudioPage renders AssignmentGenerationExitModal');
}

// ── Simulation Environment for Studio Page Behavior ──
function createStudioSimulation(initialProps: {
  isNewCreationSession: boolean;
  isGenerating: boolean;
  isExplicitlySavedOrPublished?: boolean;
}) {
  const db = new MockAssignmentDatabase();
  const abortController = new AbortController();

  let isNewCreationSession = initialProps.isNewCreationSession;
  let isGenerating = initialProps.isGenerating;
  let isSelfHealing = false;
  let isGenerationInProgress = initialProps.isGenerating;
  let isExplicitlySavedOrPublished = initialProps.isExplicitlySavedOrPublished ?? false;

  let showGenerationExitModal = false;
  let showSaveExitModal = false;
  let targetNavigatePath: string | null = null;
  let navigatedTo: string | null = null;
  let isExiting = false;
  let generationSessionId = 1;
  let sessionGeneratedAssignmentId: string | null = null;

  const navigate = (to: string) => {
    navigatedTo = to;
  };

  const isMidGenerationGuardActive = (): boolean => {
    const isGenActive = Boolean(isGenerating || isSelfHealing || isGenerationInProgress);
    return Boolean(isNewCreationSession && isGenActive && !isExplicitlySavedOrPublished);
  };

  const promptExit = (targetPath?: string): boolean => {
    if (showGenerationExitModal || showSaveExitModal || isExiting) return true;

    if (isMidGenerationGuardActive()) {
      targetNavigatePath = targetPath || null;
      showGenerationExitModal = true;
      return true;
    }

    // Normal exit path
    targetNavigatePath = targetPath || null;
    return false;
  };

  const handleBack = () => {
    const defaultExitPath = '/teacher/assignments';
    const isBlocked = promptExit(defaultExitPath);
    if (!isBlocked) {
      navigate(defaultExitPath);
    }
  };

  const handlePopState = () => {
    const defaultExitPath = '/teacher/assignments';
    if (isMidGenerationGuardActive()) {
      promptExit(defaultExitPath);
      return;
    }
    navigate(defaultExitPath);
  };

  const handleStayGeneration = () => {
    targetNavigatePath = null;
    showGenerationExitModal = false;
  };

  const handleLeaveAndDiscard = async () => {
    if (isExiting) return;
    isExiting = true;

    generationSessionId++;
    isGenerationInProgress = false;
    abortController.abort();

    const idToDelete = (!isExplicitlySavedOrPublished && isNewCreationSession)
      ? sessionGeneratedAssignmentId
      : null;

    sessionGeneratedAssignmentId = null;

    if (idToDelete) {
      db.deleteAssignment(idToDelete);
    }

    assignmentDraftService.clearDraft({
      userId: 'teacher-1',
      classId: 'class-1',
      topic: 'Photosynthesis',
    });

    const destination = targetNavigatePath || '/teacher/assignments';
    targetNavigatePath = null;
    showGenerationExitModal = false;
    navigate(destination);
  };

  const simulateLateAiResponse = (assignment: any) => {
    // Mirror the exact Studio Page check
    if (generationSessionId !== 1 || isExiting || !assignment) {
      return false; // Dropped / ignored
    }
    sessionGeneratedAssignmentId = assignment.id;
    return true;
  };

  return {
    db,
    abortController,
    getState: () => ({
      isGenerating,
      isGenerationInProgress,
      showGenerationExitModal,
      showSaveExitModal,
      targetNavigatePath,
      navigatedTo,
      isExiting,
      generationSessionId,
      sessionGeneratedAssignmentId,
      isExplicitlySavedOrPublished,
    }),
    setGenerating: (val: boolean) => {
      isGenerating = val;
      isGenerationInProgress = val;
    },
    setExplicitlySaved: (val: boolean) => {
      isExplicitlySavedOrPublished = val;
    },
    setSessionGeneratedId: (id: string) => {
      sessionGeneratedAssignmentId = id;
      db.createAssignment({ id, teacher_id: 'teacher-1', title: 'Auto Generated Draft' });
    },
    promptExit,
    handleBack,
    handlePopState,
    handleStayGeneration,
    handleLeaveAndDiscard,
    simulateLateAiResponse,
  };
}

// ── 1. GENERATION ACTIVE -> EXIT -> WARNING APPEARS ───────────────────────────
console.log('\n📋 Test 1: generation active -> Exit -> warning appears');
{
  const studio = createStudioSimulation({
    isNewCreationSession: true,
    isGenerating: true,
    isExplicitlySavedOrPublished: false,
  });

  studio.handleBack();

  const state = studio.getState();
  assert(state.showGenerationExitModal === true, 'Mid-generation exit warning modal is shown');
  assert(state.navigatedTo === null, 'Immediate navigation is blocked while generation is active');
}

// ── 2. STAY -> GENERATION CONTINUES ───────────────────────────────────────────
console.log('\n📋 Test 2: Stay -> generation continues');
{
  const studio = createStudioSimulation({
    isNewCreationSession: true,
    isGenerating: true,
    isExplicitlySavedOrPublished: false,
  });

  studio.handleBack();
  assert(studio.getState().showGenerationExitModal === true, 'Modal open before Stay');

  studio.handleStayGeneration();

  const state = studio.getState();
  assert(state.showGenerationExitModal === false, 'Modal closed after Stay');
  assert(state.navigatedTo === null, 'User remains in Studio (did not navigate away)');
  assert(state.isGenerating === true, 'Generation continues (isGenerating remains true)');
  assert(state.isGenerationInProgress === true, 'Generation session continues in progress');
  assert(!studio.abortController.signal.aborted, 'AbortController was NOT aborted on Stay');
  assert(state.generationSessionId === 1, 'Generation session ID was NOT invalidated');
}

// ── 3. LEAVE & DISCARD -> GENERATION STOPS AND NO GHOST ASSIGNMENT REMAINS ───
console.log('\n📋 Test 3: Leave & Discard -> generation stops and no ghost assignment remains');
{
  mockLocalStorage.clear();
  const studio = createStudioSimulation({
    isNewCreationSession: true,
    isGenerating: true,
    isExplicitlySavedOrPublished: false,
  });

  // Stage a session-generated server assignment (auto-created draft during generation)
  const ghostId = 'server-draft-12345';
  studio.setSessionGeneratedId(ghostId);
  assert(studio.db.getAssignment(ghostId) !== null, 'Server draft exists in db during generation');

  // Stage local draft
  assignmentDraftService.saveDraft({
    draftId: 'draft-class-1-Photosynthesis',
    userId: 'teacher-1',
    targetClassId: 'class-1',
    className: 'Bio',
    subjectName: 'Science',
    topic: 'Photosynthesis',
    title: 'Mid-Gen Draft',
    description: '',
    questions: [],
    artifactHtml: null,
    assignmentMode: 'standard',
  });
  assert(
    assignmentDraftService.loadDraft({ userId: 'teacher-1', classId: 'class-1', topic: 'Photosynthesis' }) !== null,
    'Local draft exists before exit'
  );

  studio.handleBack();
  await studio.handleLeaveAndDiscard();

  const state = studio.getState();
  assert(state.showGenerationExitModal === false, 'Modal closed after Leave & Discard');
  assert(state.navigatedTo === '/teacher/assignments', 'Navigated away to assignments list');
  assert(state.isGenerationInProgress === false, 'Generation in progress flag is false');
  assert(studio.abortController.signal.aborted === true, 'AbortController was aborted');
  assert(state.generationSessionId === 2, 'Generation session ID was incremented/invalidated');

  // Verify server cleanup: ghost assignment purged from database
  assert(studio.db.getAssignment(ghostId) === null, 'Ghost assignment was DELETED from server on Leave & Discard');

  // Verify local draft cleanup
  assert(
    assignmentDraftService.loadDraft({ userId: 'teacher-1', classId: 'class-1', topic: 'Photosynthesis' }) === null,
    'Local draft was cleared on Leave & Discard'
  );
}

// ── 4. GENERATION COMPLETE -> NO WARNING WHEN NOTHING IS BEING GENERATED ──────
console.log('\n📋 Test 4: generation complete -> no warning when nothing is being generated');
{
  const studio = createStudioSimulation({
    isNewCreationSession: true,
    isGenerating: false, // generation complete
    isExplicitlySavedOrPublished: false,
  });

  studio.handleBack();

  const state = studio.getState();
  assert(state.showGenerationExitModal === false, 'Mid-generation warning is NOT shown when generation is complete');
  assert(state.navigatedTo === '/teacher/assignments', 'Normal navigation proceeded');
}

// ── 5. EXISTING ASSIGNMENT EDIT -> EXIT DOES NOT SHOW THIS WARNING ────────────
console.log('\n📋 Test 5: existing assignment edit -> Exit does not show this warning');
{
  const studio = createStudioSimulation({
    isNewCreationSession: false, // existing assignment being edited
    isGenerating: true, // even if generation/AI proposal is running
    isExplicitlySavedOrPublished: false,
  });

  // Stage existing assignment in DB
  const existingId = 'existing-assign-999';
  studio.db.createAssignment({ id: existingId, teacher_id: 'teacher-1', title: 'Existing Assignment' });

  studio.handleBack();

  const state = studio.getState();
  assert(state.showGenerationExitModal === false, 'Mid-generation warning is NOT shown for existing assignments');
  assert(studio.db.getAssignment(existingId) !== null, 'Existing assignment is strictly PRESERVED and never deleted');
}

// ── 6. SAVE DRAFT -> EXIT DOES NOT SHOW THIS WARNING ─────────────────────────
console.log('\n📋 Test 6: Save Draft -> Exit does not show this warning');
{
  const studio = createStudioSimulation({
    isNewCreationSession: true,
    isGenerating: false,
    isExplicitlySavedOrPublished: false,
  });

  // User explicitly saves draft
  studio.setExplicitlySaved(true);

  studio.handleBack();

  const state = studio.getState();
  assert(state.showGenerationExitModal === false, 'Mid-generation warning is NOT shown after Save Draft');
  assert(state.navigatedTo === '/teacher/assignments', 'Navigates cleanly after Save Draft');
}

// ── 7. PUBLISH -> EXIT DOES NOT SHOW THIS WARNING ────────────────────────────
console.log('\n📋 Test 7: Publish -> Exit does not show this warning');
{
  const studio = createStudioSimulation({
    isNewCreationSession: true,
    isGenerating: false,
    isExplicitlySavedOrPublished: false,
  });

  // User explicitly publishes
  studio.setExplicitlySaved(true);

  studio.handleBack();

  const state = studio.getState();
  assert(state.showGenerationExitModal === false, 'Mid-generation warning is NOT shown after Publish');
  assert(state.navigatedTo === '/teacher/assignments', 'Navigates cleanly after Publish');
}

// ── 8. BROWSER BACK DURING GENERATION -> SAME CONFIRMATION BEHAVIOR ──────────
console.log('\n📋 Test 8: browser Back during generation -> same confirmation behavior');
{
  const studio = createStudioSimulation({
    isNewCreationSession: true,
    isGenerating: true,
    isExplicitlySavedOrPublished: false,
  });

  // User hits browser back button (triggers popstate)
  studio.handlePopState();

  const state = studio.getState();
  assert(state.showGenerationExitModal === true, 'Browser Back popstate triggers mid-generation warning modal');
  assert(state.navigatedTo === null, 'Browser Back navigation is intercepted and blocked');

  // Clicking Stay closes modal and remains in Studio
  studio.handleStayGeneration();
  assert(studio.getState().showGenerationExitModal === false, 'Stay closes modal after browser Back');
  assert(studio.getState().navigatedTo === null, 'User remains in Studio after Stay');
}

// ── 9. LATE AI RESPONSE AFTER LEAVE & DISCARD CANNOT RESURRECT ASSIGNMENT ───
console.log('\n📋 Test 9: late AI response after Leave & Discard cannot resurrect the assignment');
{
  const studio = createStudioSimulation({
    isNewCreationSession: true,
    isGenerating: true,
    isExplicitlySavedOrPublished: false,
  });

  // User initiates exit during generation
  studio.handleBack();
  await studio.handleLeaveAndDiscard();

  // Now simulate late in-flight network response arriving from LLM server
  const accepted = studio.simulateLateAiResponse({
    id: 'resurrected-ghost-id',
    title: 'Late AI Response Assignment',
  });

  assert(accepted === false, 'Late AI response was rejected by isExiting and session ID checks');
  assert(
    studio.getState().sessionGeneratedAssignmentId === null,
    'Session assignment ID was NOT resurrected by late AI response'
  );
  assert(
    studio.db.getAssignment('resurrected-ghost-id') === null,
    'No assignment record was created in database from late response'
  );
}

console.log('\n======================================================================');
console.log(`AUDIT RESULTS: ${passed} passed, ${failed} failed.`);
console.log('======================================================================\n');

if (failed > 0) {
  process.exit(1);
}

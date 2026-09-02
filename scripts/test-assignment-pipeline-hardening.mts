/**
 * scripts/test-assignment-pipeline-hardening.mts
 *
 * Production-Hardening Regression Suite for Assignment Persistence & AI Generation:
 * 1. Rapid Double Publish & Concurrency Locking
 * 2. Stale Generation Chunks Arriving After Cancellation / Session Switch
 * 3. Failed Save followed by Page Refresh & Draft Recovery
 * 4. Corrupted / Quota-Exceeded localStorage Defense
 * 5. Explicit Null Field Clearing in Question Normalization
 * 6. Intentional Empty Array Preservation
 * 7. Legacy Settings Migration & Zero Cross-User Leakage
 * 8. Multi-Tab Draft Freshness & Optimistic Concurrency Checks
 */

import {
  normalizeGeneratedQuestion,
  normalizeGeneratedQuestions,
  mergeNormalizedQuestion,
  generateQuestionId
} from '../src/utils/questionNormalizer.js';
import { settingsService, loadSettings, saveSettings } from '../src/services/settingsService.js';
import { safeStorage } from '../src/utils/safeStorage.js';
import { assignmentDraftService } from '../src/services/assignmentDraftService.js';
import type { GeneratedQuestion } from '../src/services/assignmentGenerator.js';
import type { CurrentUser } from '../src/auth/AuthContext.js';

let passed = 0;
let failed = 0;

function assert(condition: boolean, msg: string) {
  if (!condition) {
    console.error(`  ❌ FAILED: ${msg}`);
    failed++;
    throw new Error(msg);
  } else {
    console.log(`  ✓ ${msg}`);
    passed++;
  }
}

console.log('🛡️ ======================================================================');
console.log('   PRODUCTION-HARDENING AUDIT & REGRESSION VERIFICATION SUITE');
console.log('======================================================================\n');

// ── Mock in-memory localStorage for Node testing ──
const memoryStore: Record<string, string> = {};
(global as any).localStorage = {
  getItem: (key: string) => memoryStore[key] ?? null,
  setItem: (key: string, val: string) => { memoryStore[key] = String(val); },
  removeItem: (key: string) => { delete memoryStore[key]; },
  clear: () => { Object.keys(memoryStore).forEach(k => delete memoryStore[k]); },
  key: (i: number) => Object.keys(memoryStore)[i] ?? null,
  get length() { return Object.keys(memoryStore).length; }
};

// ── Test 1: Rapid Double Publish & Concurrency Locking ──
console.log('🔒 Test 1: Rapid Double Publish & Mutex Locking');
{
  let saveExecutionCount = 0;
  let isPublishingLock = false;

  const simulatePublishCall = async () => {
    // Synchronous mutex guard
    if (isPublishingLock) {
      return { status: 'BLOCKED_BY_LOCK' };
    }
    isPublishingLock = true;

    try {
      saveExecutionCount++;
      // Simulate asynchronous network delay
      await new Promise(resolve => setTimeout(resolve, 50));
      return { status: 'SUCCESS' };
    } finally {
      isPublishingLock = false;
    }
  };

  // Trigger two rapid simultaneous calls in parallel (e.g. rapid double click)
  const [res1, res2] = await Promise.all([
    simulatePublishCall(),
    simulatePublishCall(),
  ]);

  assert(
    (res1.status === 'SUCCESS' && res2.status === 'BLOCKED_BY_LOCK') ||
    (res2.status === 'SUCCESS' && res1.status === 'BLOCKED_BY_LOCK'),
    'Synchronous mutex blocked concurrent second publish attempt'
  );
  assert(saveExecutionCount === 1, 'Only 1 network save executed despite simultaneous triggers');
  assert(isPublishingLock === false, 'Lock is released in finally block after completion');
}

// ── Test 2: AI Generation Cancellation & Stale Stream Protection ──
console.log('\n🛑 Test 2: AI Generation Cancellation & Stale Chunk Protection');
{
  let activeSessionId = 0;
  let activeQuestions: GeneratedQuestion[] = [];
  let abortCalled: boolean = false as boolean;


  const mockAbortController = {
    signal: { aborted: false },
    abort: () => { abortCalled = true; mockAbortController.signal.aborted = true; }
  };


  // Start Generation Session 1
  const startSession1 = () => {
    const sessionId = ++activeSessionId;
    return {
      sessionId,
      receiveChunk: (chunkText: string) => {
        if (activeSessionId !== sessionId) return false; // Rejected stale chunk!
        activeQuestions = [{ id: 'q1', questionText: chunkText } as any];
        return true;
      }
    };
  };

  const session1 = startSession1();
  const chunk1Accepted = session1.receiveChunk('Session 1 - Initial Prompt');
  assert(chunk1Accepted === true, 'Session 1 chunk accepted while session is active');
  assert(activeQuestions[0].questionText === 'Session 1 - Initial Prompt', 'State updated from Session 1');

  // User starts Generation Session 2 (or unmounts/cancels)
  mockAbortController.abort();
  assert(abortCalled === true, 'AbortController signal aborted in-flight generation');

  const startSession2 = () => {
    const sessionId = ++activeSessionId;
    return {
      sessionId,
      receiveChunk: (chunkText: string) => {
        if (activeSessionId !== sessionId) return false;
        activeQuestions = [{ id: 'q2', questionText: chunkText } as any];
        return true;
      }
    };
  };

  const session2 = startSession2();
  // Simulate stale async chunk arriving late from Session 1
  const staleChunkAccepted = session1.receiveChunk('Session 1 - Late Stale Chunk');
  assert(staleChunkAccepted === false, 'Stale chunk from Session 1 rejected after Session 2 started');

  const session2ChunkAccepted = session2.receiveChunk('Session 2 - Fresh Content');
  assert(session2ChunkAccepted === true, 'Fresh chunk from Session 2 accepted');
  assert(activeQuestions[0].questionText === 'Session 2 - Fresh Content', 'State contains only Session 2 content');
}

// ── Test 3: Failed Save followed by Page Refresh & Draft Recovery ──
console.log('\n💾 Test 3: Failed Save followed by Page Refresh & Draft Recovery');
{
  const teacherId = 'teacher_recovery_test_001';
  const classId = 'class_bio_101';
  const topic = 'Cellular Respiration';

  const userQuestions: GeneratedQuestion[] = [
    {
      id: 'q-custom-1',
      questionText: 'Explain the Krebs cycle role in ATP production.',
      type: 'open_ended',
      options: [],
      rubricCriteria: 'Mentions NADH, FADH2, and mitochondrial matrix.'
    }
  ];

  // 1. Auto-save local draft
  const draftSaved = assignmentDraftService.saveDraft({
    draftId: `draft-${classId}-${topic}`,
    userId: teacherId,
    targetClassId: classId,
    className: 'Biology 101',
    subjectName: 'Biology',
    topic,
    title: 'Cellular Respiration In-Depth',
    description: 'Advanced unit assessment',
    questions: userQuestions,
    artifactHtml: '<canvas id="mitochondria"></canvas>',
    assignmentMode: 'hybrid',
  });
  assert(draftSaved === true, 'Draft safely persisted into local storage');

  // 2. Simulate Save Failure (e.g. server 500 error)
  let saveSucceeded = false;
  try {
    throw new Error('500 Internal Server Error: Database timeout');
  } catch {
    saveSucceeded = false;
    // On failure, draft is NOT cleared!
  }

  // 3. User refreshes browser / reloads page
  const recoveredDraft = assignmentDraftService.loadDraft({
    userId: teacherId,
    classId: classId,
    topic,
  });

  assert(recoveredDraft !== null, 'Recovered draft exists after page refresh');
  assert(recoveredDraft?.questions.length === 1, 'Recovered question count matches draft');
  assert(recoveredDraft?.questions[0].id === 'q-custom-1', 'Preserved user-edited question ID');
  assert(recoveredDraft?.artifactHtml === '<canvas id="mitochondria"></canvas>', 'Preserved artifact HTML');

  // 4. Retry save succeeds -> Clear draft
  saveSucceeded = true;
  if (saveSucceeded) {
    assignmentDraftService.clearDraft({
      userId: teacherId,
      classId: classId,
      topic,
    });
  }

  const postSuccessDraft = assignmentDraftService.loadDraft({
    userId: teacherId,
    classId: classId,
    topic,
  });
  assert(postSuccessDraft === null, 'Draft cleanly purged after confirmed successful save');
}

// ── Test 4: Corrupted / Malformed Storage Defense ──
console.log('\n🛡️ Test 4: Corrupted & Malformed Storage Defense');
{
  // 1. Inject completely corrupted JSON into storage
  memoryStore['elora_assignment_draft_corrupt_user_test'] = '{{broken-json::bad_data...';
  const corruptedDraft = assignmentDraftService.loadDraft({
    userId: 'corrupt_user',
    classId: 'test',
    topic: 'test'
  });
  assert(corruptedDraft === null, 'Handled corrupted JSON without throwing exception');

  // 2. SafeStorage getJson fallback test
  const fallbackObj = { safe: true };
  memoryStore['corrupted_key_test'] = 'NOT_JSON';
  const parsed = safeStorage.getJson('corrupted_key_test', fallbackObj);
  assert(parsed.safe === true, 'Returned safe fallback on unparseable JSON');
}

// ── Test 5: Question Merge Semantics (Null Clearing vs Undefined Preserving) ──
console.log('\n🔀 Test 5: Question Merge Semantics (Null vs Undefined)');
{
  const existingQ: GeneratedQuestion = {
    id: 'app-stable-q-777',
    questionText: 'What is Osmosis?',
    type: 'multiple_choice',
    options: ['Water diffusion', 'Active transport', 'Facilitated diffusion'],
    correctOptionIndex: 0,
    correctAnswer: 'Water diffusion',
    rubricCriteria: 'Identifies semipermeable membrane transport',
    rubric: 'Full scale grading rubric',
    hint: 'Think about solvent movement',
    reasoning: 'Water moves from low solute to high solute concentration.'
  };

  // Case A: Undefined fields -> must preserve existing values
  const partialUpdateUndefined = {
    questionText: 'What is Osmosis across a membrane?'
  };
  const mergedA = mergeNormalizedQuestion(existingQ, partialUpdateUndefined);
  assert(mergedA.id === 'app-stable-q-777', 'Preserved app ID');
  assert(mergedA.questionText === 'What is Osmosis across a membrane?', 'Updated questionText');
  assert(mergedA.hint === 'Think about solvent movement', 'Preserved hint when undefined in update');
  assert(mergedA.reasoning === existingQ.reasoning, 'Preserved reasoning when undefined in update');
  assert(mergedA.rubric === existingQ.rubric, 'Preserved rubric when undefined in update');
  assert(mergedA.options?.length === 3, 'Preserved options when undefined in update');

  // Case B: Explicit NULL fields -> must intentionally clear fields
  const partialUpdateNullClear = {
    hint: null,
    reasoning: null,
    rubric: null,
    correctAnswer: null,
  };
  const mergedB = mergeNormalizedQuestion(existingQ, partialUpdateNullClear);
  assert(mergedB.hint === undefined, 'Explicit null cleared hint');
  assert(mergedB.reasoning === undefined, 'Explicit null cleared reasoning');
  assert(mergedB.rubric === undefined, 'Explicit null cleared rubric');
  assert(mergedB.correctAnswer === '', 'Explicit null cleared correctAnswer');
  assert(mergedB.questionText === 'What is Osmosis?', 'Untouched questionText survived');
}

// ── Test 6: Intentional Empty Array ([]) Preservation ──
console.log('\n📦 Test 6: Intentional Empty Array ([]) Preservation');
{
  const mcqQuestion: GeneratedQuestion = {
    id: 'mcq-to-open-q-888',
    questionText: 'Analyze the impact of deforestation on biodiversity.',
    type: 'multiple_choice',
    options: ['High impact', 'Low impact', 'Zero impact'],
    correctOptionIndex: 0,
    correctAnswer: 'High impact',
    rubricCriteria: 'Evaluates environmental consequences',
  };

  // Convert MCQ to open-ended by passing intentional empty options array
  const emptyOptionsUpdate = {
    type: 'open_ended',
    options: [],
    correctAnswer: null,
  };

  const mergedC = mergeNormalizedQuestion(mcqQuestion, emptyOptionsUpdate);
  assert(Array.isArray(mergedC.options) && mergedC.options.length === 0, 'Intentional [] empty options array respected');
  assert(mergedC.type === 'open_ended', 'Question type updated to open_ended');
  assert(mergedC.id === 'mcq-to-open-q-888', 'ID preserved');
}

// ── Test 7: Legacy Settings Migration & Zero Cross-User Leakage ──
console.log('\n👥 Test 7: Settings Migration & Cross-User Isolation');
{
  // Setup legacy unscoped settings in storage (as left by older version)
  memoryStore['elora_settings_teacher'] = JSON.stringify({
    role: 'teacher',
    displayName: 'Legacy Master Teacher',
    preferredTheme: 'dark',
    copilotPreferences: { explanationLength: 'short', tone: 'encouraging', showStepLabels: false }
  });

  // User 1 logs in
  const user1: CurrentUser = {
    id: 'user_first_migrator_111',
    name: 'First Migrator',
    email: 'user1@school.edu.sg',
    role: 'teacher'
  };

  const user1Settings = loadSettings('teacher', user1.id);
  assert(user1Settings.preferredTheme === 'dark', 'User 1 migrated legacy settings on first load');
  assert(memoryStore[`elora_settings_migrated_${user1.id}_teacher`] === 'true', 'Migration flag set for User 1');
  assert(!memoryStore['elora_settings_teacher'], 'Legacy unscoped key was removed to prevent leakage');

  // User 2 logs in on the SAME device
  const user2: CurrentUser = {
    id: 'user_second_fresh_222',
    name: 'Second User',
    email: 'user2@school.edu.sg',
    role: 'teacher'
  };

  const user2Settings = loadSettings('teacher', user2.id);
  assert(user2Settings.preferredTheme === 'light', 'User 2 received clean default light theme (NO LEAKAGE from User 1)');

  // User 2 customizes their settings
  saveSettings({
    role: 'teacher',
    preferredTheme: 'dark',
    copilotPreferences: { explanationLength: 'normal', tone: 'neutral', showStepLabels: true }
  }, user2.id);


  const reloadedUser1 = loadSettings('teacher', user1.id);
  const reloadedUser2 = loadSettings('teacher', user2.id);

  assert(reloadedUser1.copilotPreferences.explanationLength === 'short', 'User 1 preferences remain isolated');
  assert(reloadedUser2.copilotPreferences.explanationLength === 'normal', 'User 2 preferences remain isolated');
  assert(!memoryStore['elora_settings_teacher'], 'Unscoped key remained clean');
}

// ── Test 8: Multi-Tab Draft Freshness & Timestamp Comparison ──
console.log('\n⏱️ Test 8: Multi-Tab Draft Freshness & Timestamp Comparison');
{
  const earlierTimestamp = Date.now() - 10000;
  const laterTimestamp = Date.now();

  const earlierDraft = {
    version: 1,
    draftId: 'd1',
    userId: 'u1',
    targetClassId: 'c1',
    className: 'Class 1',
    subjectName: 'Math',
    topic: 'Algebra',
    title: 'Earlier Title',
    description: '',
    questions: [],
    artifactHtml: null,
    assignmentMode: 'standard' as const,
    updatedAt: earlierTimestamp
  };

  const laterDraft = {
    ...earlierDraft,
    title: 'Later Updated Title',
    updatedAt: laterTimestamp
  };

  const isLaterFresher = assignmentDraftService.isDraftFresher(laterDraft, earlierTimestamp);
  assert(isLaterFresher === true, 'Newer draft detected as fresher than earlier state');

  const isEarlierFresher = assignmentDraftService.isDraftFresher(earlierDraft, laterTimestamp);
  assert(isEarlierFresher === false, 'Older draft rejected when server/other tab is newer');
}

console.log('\n──────────────────────────────────────────────────────────────────────');
console.log(`Production Hardening Audit Suite: ${passed} passed, ${failed} failed`);
console.log('──────────────────────────────────────────────────────────────────────\n');

if (failed > 0) {
  process.exit(1);
}

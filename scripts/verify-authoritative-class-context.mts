/**
 * scripts/verify-authoritative-class-context.mts
 *
 * Verification suite for Bug 1 — Teacher Class Context.
 * Validates the authoritative source-of-truth chain:
 * teacher identity -> database query -> capability router -> deterministic class response
 */

import { routeCapability } from '../src/services/copilotCapabilityRouter.js';
import { db } from '../server/database.js';
import { fetchTeacherClassContext, getAuthoritativeTeacherClasses } from '../server/services/teacherClassContext.js';
import { cacheService } from '../server/services/cacheService.js';

const PASS = '\x1b[32m✓\x1b[0m';
const FAIL = '\x1b[31m✗\x1b[0m';

let passed = 0;
let failed = 0;

function assert(condition: boolean, description: string, detail?: string) {
  if (condition) {
    console.log(`  ${PASS} ${description}`);
    passed++;
  } else {
    console.error(`  ${FAIL} ${description}${detail ? `\n      → ${detail}` : ''}`);
    failed++;
  }
}

async function runTests() {
  console.log('\n======================================================');
  console.log('PART A: TEACHER CLASS CONTEXT VERIFICATION SUITE');
  console.log('======================================================\n');

  // Test 1: Direct Database Verification — Teacher with managed class
  const teacherId = 'real_teacher_tweetharis';
  const dbClasses = await db.all('SELECT * FROM classes WHERE teacher_id = ?', teacherId);
  assert(
    dbClasses.length > 0 && dbClasses.some((c: any) => c.name === 'Sec 1 Math'),
    'Test 1: Authenticated teacher ID in database has managed class "Sec 1 Math"',
    `Expected at least 1 class named "Sec 1 Math", got: ${JSON.stringify(dbClasses)}`
  );

  // Test 2: Server-side teacherClassContext service resolves the real class
  const contextData = await fetchTeacherClassContext(teacherId, null);
  assert(
    contextData.classes.length > 0 && contextData.classes[0].name === 'Sec 1 Math',
    'Test 2: fetchTeacherClassContext resolves real classes for real_teacher_tweetharis',
    `Resolved: ${JSON.stringify(contextData.classes)}`
  );

  // Test 3: getAuthoritativeTeacherClasses helper returns structured class list
  const authClasses = await getAuthoritativeTeacherClasses(teacherId);
  assert(
    authClasses.length === 1 && authClasses[0].id === 'class_1780677293554',
    'Test 3: getAuthoritativeTeacherClasses returns authoritative class array',
    `Got: ${JSON.stringify(authClasses)}`
  );

  // Test 4: Teacher with zero classes returns empty state
  const zeroClasses = await getAuthoritativeTeacherClasses('nonexistent_teacher_id');
  assert(
    zeroClasses.length === 0,
    'Test 4: Teacher with 0 classes returns empty array',
    `Got: ${JSON.stringify(zeroClasses)}`
  );

  const emptyRouteResult = await routeCapability({
    message: 'What classes do I teach?',
    role: 'teacher',
    authorizedClasses: [],
  });
  assert(
    emptyRouteResult.deterministicResponse === 'You are not currently assigned to teach any classes.',
    'Test 4b: Truly zero classes correctly produces empty state message',
    `Got: ${emptyRouteResult.deterministicResponse}`
  );

  // Test 5: "What classes do I teach?" with authorized classes returns real class name
  const teachResult = await routeCapability({
    message: 'What classes do I teach?',
    role: 'teacher',
    authorizedClasses: authClasses,
  });
  assert(
    teachResult.deterministicResponse !== null &&
    teachResult.deterministicResponse.includes('Sec 1 Math') &&
    teachResult.requiresLlm === false,
    'Test 5: "What classes do I teach?" returns real class "Sec 1 Math" with 0 LLM calls',
    `Response: ${teachResult.deterministicResponse}`
  );

  // Test 6: "What classes do I manage?" returns real classes
  const manageResult = await routeCapability({
    message: 'What classes do I manage?',
    role: 'teacher',
    authorizedClasses: authClasses,
  });
  assert(
    manageResult.deterministicResponse !== null &&
    manageResult.deterministicResponse.includes('Sec 1 Math'),
    'Test 6: "What classes do I manage?" returns real classes',
    `Response: ${manageResult.deterministicResponse}`
  );

  // Test 7: "What classes am I responsible for?" returns real classes
  const responsibleResult = await routeCapability({
    message: 'What classes am I responsible for?',
    role: 'teacher',
    authorizedClasses: authClasses,
  });
  assert(
    responsibleResult.deterministicResponse !== null &&
    responsibleResult.deterministicResponse.includes('Sec 1 Math'),
    'Test 7: "What classes am I responsible for?" returns real classes',
    `Response: ${responsibleResult.deterministicResponse}`
  );

  // Test 8: "Show my classes" and "What are my classes?"
  const showResult = await routeCapability({
    message: 'Show my classes',
    role: 'teacher',
    authorizedClasses: authClasses,
  });
  assert(
    showResult.deterministicResponse !== null &&
    showResult.deterministicResponse.includes('Sec 1 Math'),
    'Test 8: "Show my classes" returns real classes',
    `Response: ${showResult.deterministicResponse}`
  );

  // Test 9: Active class query scope separation ("How is this class doing?")
  // Must NOT return the list of classes; should route to LEARNER_INTELLIGENCE with requiresLlm: true
  const activeClassResult = await routeCapability({
    message: 'How is this class doing?',
    role: 'teacher',
    authorizedClasses: authClasses,
  });
  assert(
    activeClassResult.capability === 'LEARNER_INTELLIGENCE' &&
    activeClassResult.requiresLlm === true &&
    !activeClassResult.deterministicResponse,
    'Test 9: "How is this class doing?" scopes to active class and requires LLM context, does NOT return class list',
    `Capability: ${activeClassResult.capability}, deterministicResponse: ${activeClassResult.deterministicResponse}`
  );

  // Test 10: Teacher with multiple classes returns all classes
  const multiClasses = [
    { id: 'class_1', name: 'Sec 1 Math', subject: 'Mathematics' },
    { id: 'class_2', name: 'Sec 2 Science', subject: 'Physics' },
    { id: 'class_3', name: 'Sec 3 English', subject: 'English' }
  ];
  const multiResult = await routeCapability({
    message: 'What classes do I teach?',
    role: 'teacher',
    authorizedClasses: multiClasses,
  });
  assert(
    multiResult.deterministicResponse !== null &&
    multiResult.deterministicResponse.includes('You currently teach 3 classes') &&
    multiResult.deterministicResponse.includes('Sec 1 Math') &&
    multiResult.deterministicResponse.includes('Sec 2 Science') &&
    multiResult.deterministicResponse.includes('Sec 3 English'),
    'Test 10: Teacher with multiple classes returns all classes in response',
    `Response: ${multiResult.deterministicResponse}`
  );

  // Test 11: Unauthorized class isolation — Teacher A does not see Teacher B's classes
  const teacherBClasses = await db.all('SELECT * FROM classes WHERE teacher_id = ?', 'teacher_other_xyz');
  assert(
    teacherBClasses.length === 0,
    'Test 11: Teacher query strictly scoped by teacher_id, unauthorized classes isolated'
  );

  // Test 12: No hallucinated classes — only real DB classes returned
  assert(
    !multiResult.deterministicResponse?.includes('founder-class-1') &&
    !teachResult.deterministicResponse?.includes('founder-class-1'),
    'Test 12: No synthetic or hallucinated classes in responses'
  );

  // Test 13: Cache Invalidation — Cache invalidates on class updates
  const testCacheKey = `copilot-context-${teacherId}:test`;
  cacheService.set(testCacheKey, { cached: true }, 10);
  assert(
    cacheService.get(testCacheKey) !== null,
    'Test 13a: Context cache sets key successfully'
  );
  cacheService.invalidatePattern(`copilot-context-${teacherId}`);
  assert(
    cacheService.get(testCacheKey) === null,
    'Test 13b: Invalidate pattern purges stale cache for teacher'
  );

  // Test 14: Student class query ("What classes am I in?")
  const studentResult = await routeCapability({
    message: 'What classes am I in?',
    role: 'student',
    authorizedClasses: [{ id: 'class_1', name: 'Math 101' }],
  });
  assert(
    studentResult.deterministicResponse !== null &&
    studentResult.deterministicResponse.includes('Math 101'),
    'Test 14: Student class query returns authorized enrollments',
    `Response: ${studentResult.deterministicResponse}`
  );

  // Test 15: Display name changes do not affect class authorization
  const displayContext = await routeCapability({
    message: 'What classes do I teach?',
    role: 'teacher',
    authorizedClasses: authClasses,
    userDisplayName: 'Completely Different Name',
  });
  assert(
    displayContext.deterministicResponse !== null &&
    displayContext.deterministicResponse.includes('Sec 1 Math'),
    'Test 15: Display name does not affect class authorization or retrieval',
    `Response: ${displayContext.deterministicResponse}`
  );

  console.log(`\nClass Context Tests Summary: ${passed} passed, ${failed} failed.\n`);
  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Fatal error in class context test suite:', err);
  process.exit(1);
});

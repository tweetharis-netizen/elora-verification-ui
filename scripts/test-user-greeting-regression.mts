/**
 * scripts/test-user-greeting-regression.mts
 * Comprehensive test suite for user display name and greeting resolution.
 * Validates display name lifecycle priority, whitespace trimming, and daily briefing output.
 */

import { cleanName, getUserGreetingName } from '../src/utils/userGreeting.js';
import { getDailyBriefing } from '../src/utils/dailyBriefing.js';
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

console.log('👤 =======================================================');
console.log('   USER GREETING & DISPLAY NAME RESOLUTION SUITE');
console.log('=======================================================\n');

// ── Test 1: cleanName Helper ──
console.log('📋 Test 1: cleanName whitespace and empty handling');
{
  assert(cleanName(null) === null, 'cleanName returns null for null');
  assert(cleanName(undefined) === null, 'cleanName returns null for undefined');
  assert(cleanName('') === null, 'cleanName returns null for empty string');
  assert(cleanName('   ') === null, 'cleanName returns null for whitespace-only string');
  assert(cleanName('  Elizabeth  ') === 'Elizabeth', 'cleanName trims leading/trailing whitespace');
  assert(cleanName('Dr. Tan') === 'Dr. Tan', 'cleanName preserves valid names');
}

// ── Test 2: Priority Hierarchy ──
console.log('\n📋 Test 2: Priority Hierarchy in getUserGreetingName');
{
  // When currentUser has preferredName and name
  const userWithPreferred: CurrentUser = {
    id: 'u1',
    name: 'Sarah Tan Wei Ling',
    email: 'sarah.tan@example.edu.sg',
    role: 'teacher',
    preferredName: 'Sarah'
  };
  const resolvedName1 = getUserGreetingName(userWithPreferred, 'teacher', 'Teacher');
  assert(resolvedName1 === 'Sarah', 'Prioritizes preferredName over full name');

  // When currentUser only has name (no preferredName)
  const userWithNameOnly: CurrentUser = {
    id: 'u2',
    name: 'Marcus Aurelius',
    email: 'marcus@school.org',
    role: 'student'
  };
  const resolvedName2 = getUserGreetingName(userWithNameOnly, 'student', 'Student');
  assert(resolvedName2 === 'Marcus Aurelius', 'Falls back to auth name when preferredName absent');

  // When currentUser has empty strings
  const userWithBlanks: CurrentUser = {
    id: 'u3',
    name: '   ',
    preferredName: '',
    email: 'blank@test.com',
    role: 'parent'
  };
  const resolvedName3 = getUserGreetingName(userWithBlanks, 'parent', 'Parent');
  assert(resolvedName3 === 'Parent', 'Ignores whitespace-only preferredName and name, using fallback');

  // When user is completely null
  const resolvedNull = getUserGreetingName(null, 'teacher', 'Teacher');
  assert(resolvedNull === 'Teacher', 'Uses fallback when user is null');

  const resolvedNoFallback = getUserGreetingName(null, null, undefined);
  assert(resolvedNoFallback === 'there', 'Defaults to "there" when no fallback provided');
}

// ── Test 3: getDailyBriefing Functionality ──
console.log('\n📋 Test 3: getDailyBriefing without Hardcoded Haris Default');
{
  const teacherBriefing = getDailyBriefing('teacher', 'Prof. Smith');
  assert(teacherBriefing.title.includes('Prof. Smith'), 'Teacher briefing uses provided userName');
  assert(!teacherBriefing.title.includes('Haris'), 'Teacher briefing does not mention Haris');

  const studentBriefing = getDailyBriefing('student', 'Chloe');
  assert(studentBriefing.title.includes('Chloe'), 'Student briefing uses provided userName');

  const parentBriefing = getDailyBriefing('parent', 'Mr. Tan');
  assert(parentBriefing.title.includes('Mr. Tan'), 'Parent briefing uses provided userName');

  // When no userName is provided
  const blankTeacherBriefing = getDailyBriefing('teacher', '');
  assert(blankTeacherBriefing.title.includes('Teacher'), 'Empty name teacher briefing defaults to Teacher');
  assert(!blankTeacherBriefing.title.includes('Haris'), 'Empty name does not default to Haris');

  const undefinedParentBriefing = getDailyBriefing('parent', undefined);
  assert(undefinedParentBriefing.title.includes('Parent'), 'Undefined name parent briefing defaults to Parent');
  assert(!undefinedParentBriefing.title.includes('Haris'), 'Undefined name does not default to Haris');
}

console.log('\n────────────────────────────────────────────────────────────');
console.log(`User Greeting suite: ${passed} passed, ${failed} failed`);
console.log('────────────────────────────────────────────────────────────\n');

if (failed > 0) {
  process.exit(1);
}

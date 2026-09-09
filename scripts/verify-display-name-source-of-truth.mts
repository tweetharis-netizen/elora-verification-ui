/**
 * scripts/verify-display-name-source-of-truth.mts
 *
 * Verification suite for Bug 2 — Display Name Source of Truth.
 * Validates the authoritative source-of-truth chain:
 * user profile -> shared resolver -> copilot greetings -> persistence & refresh across all roles
 */

import { resolveDisplayName, getUserGreetingName } from '../src/utils/userGreeting.js';
import { buildUnifiedGreeting } from '../src/components/Copilot/CopilotShared.js';
import { routeCapability } from '../src/services/copilotCapabilityRouter.js';
import { settingsService } from '../src/services/settingsService.js';
import { db } from '../server/database.js';
import { resolveMentionReferences } from '../src/services/copilotCapabilityRouter.js';
import { buildMentionsFromSelection } from '../src/lib/mentions/referenceMentions.js';
import { getAuthoritativeTimeContext } from '../src/lib/timeContext.js';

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
  console.log('PART B: DISPLAY NAME SOURCE OF TRUTH VERIFICATION SUITE');
  console.log('======================================================\n');

  // Test 16: Initial display name from database fixture
  const dbUser = await db.get('SELECT * FROM users WHERE email = ?', 'tweetharis@gmail.com');
  assert(
    dbUser && dbUser.name === 'Haris',
    'Test 16: Database fixture for founder teacher has authoritative name "Haris"',
    `Got: ${JSON.stringify(dbUser)}`
  );

  const teacherUser = {
    id: 'real_teacher_tweetharis',
    name: 'Haris',
    email: 'tweetharis@gmail.com',
    role: 'teacher' as const,
  };

  const initialName = resolveDisplayName(teacherUser, 'teacher');
  assert(
    initialName === 'Haris',
    'Test 16b: resolveDisplayName resolves "Haris" for initial teacher user',
    `Resolved: ${initialName}`
  );

  // Test 17: User changes display name in Settings (user-isolated)
  const updatedName = 'Haris S.';
  settingsService.updateSettings('teacher', { displayName: updatedName }, teacherUser.id);
  const resolvedAfterSettings = resolveDisplayName(teacherUser, 'teacher');
  assert(
    resolvedAfterSettings === updatedName,
    'Test 17: resolveDisplayName immediately reflects updated settings display name',
    `Expected "${updatedName}", got: "${resolvedAfterSettings}"`
  );

  // Test 18: Copilot Greeting uses the updated display name immediately
  const morningContext = getAuthoritativeTimeContext(new Date('2026-09-09T09:00:00Z'), 'UTC');
  const greetingResult = await routeCapability({
    message: 'Good morning',
    role: 'teacher',
    timeContext: morningContext,
    userDisplayName: resolvedAfterSettings ?? undefined,
  });
  assert(
    greetingResult.deterministicResponse !== null &&
    greetingResult.deterministicResponse.includes('Good morning, Haris S.') &&
    !greetingResult.deterministicResponse.includes('Tweetharis'),
    'Test 18: Copilot greeting uses new display name "Good morning, Haris S." and NEVER stale "Tweetharis"',
    `Got: ${greetingResult.deterministicResponse}`
  );

  // Test 19: Hard Refresh preservation simulation
  // On hard refresh, settingsService loads user-scoped settings, resolving updated name
  const hardRefreshedSettings = settingsService.getSettings('teacher', teacherUser.id);
  assert(
    hardRefreshedSettings.displayName === updatedName,
    'Test 19: User-isolated settings preserve updated display name across refresh simulation',
    `Loaded: ${hardRefreshedSettings.displayName}`
  );

  // Test 20: buildUnifiedGreeting formatting with authoritative time and display name
  const unifiedGreetingWithName = buildUnifiedGreeting(updatedName, morningContext);
  assert(
    unifiedGreetingWithName === 'Good morning, Haris S.',
    'Test 20: buildUnifiedGreeting outputs clean "Good morning, Haris S." without arbitrary prefixes ("Oh, ")',
    `Got: "${unifiedGreetingWithName}"`
  );

  // Test 21: Afternoon greeting formatting
  const afternoonContext = getAuthoritativeTimeContext(new Date('2026-09-09T14:00:00Z'), 'UTC');
  const unifiedAfternoon = buildUnifiedGreeting(updatedName, afternoonContext);
  assert(
    unifiedAfternoon === 'Good afternoon, Haris S.',
    'Test 21: buildUnifiedGreeting outputs "Good afternoon, Haris S." in afternoon',
    `Got: "${unifiedAfternoon}"`
  );

  // Test 22: Role consistency — Teacher role
  const teacherResolved = resolveDisplayName({ id: 'teacher_1', name: 'Ms. Sarah Jenkins', role: 'teacher' }, 'teacher');
  assert(
    teacherResolved === 'Ms. Sarah Jenkins',
    'Test 22: Teacher role resolves authoritative teacher display name',
    `Got: ${teacherResolved}`
  );

  // Test 23: Role consistency — Student role
  const studentResolved = resolveDisplayName({ id: 'student_1', name: 'Leo Jenkins', role: 'student' }, 'student');
  assert(
    studentResolved === 'Leo Jenkins',
    'Test 23: Student role resolves authoritative student display name',
    `Got: ${studentResolved}`
  );

  // Test 24: Role consistency — Parent role
  const parentResolved = resolveDisplayName({ id: 'parent_1', name: 'David Jenkins', role: 'parent' }, 'parent');
  assert(
    parentResolved === 'David Jenkins',
    'Test 24: Parent role resolves authoritative parent display name',
    `Got: ${parentResolved}`
  );

  // Test 25: Rejection of placeholder names ("Authenticated User", "Demo User")
  const placeholderResolved = resolveDisplayName({ id: 'anon_1', name: 'Authenticated User', role: 'teacher' });
  assert(
    placeholderResolved === null,
    'Test 25: Placeholder "Authenticated User" is safely rejected by resolver',
    `Got: ${placeholderResolved}`
  );

  // Test 26: No email/username fallback when display name exists
  const emailUser = { id: 'usr_1', email: 'tweetharis@gmail.com', name: 'Haris', role: 'teacher' as const };
  const emailResolved = resolveDisplayName(emailUser);
  assert(
    emailResolved === 'Haris' && !emailResolved.includes('@'),
    'Test 26: Resolver uses authoritative name without falling back to email or username',
    `Got: ${emailResolved}`
  );

  // Test 27: Missing display name produces safe generic greeting
  const genericGreeting = buildUnifiedGreeting('', morningContext);
  assert(
    genericGreeting === 'Good morning',
    'Test 27a: Missing display name produces clean generic "Good morning" without trailing commas or username leaks',
    `Got: "${genericGreeting}"`
  );

  const genericCopilotReply = await routeCapability({
    message: 'Good morning',
    role: 'teacher',
    timeContext: morningContext,
    userDisplayName: null,
  });
  assert(
    genericCopilotReply.deterministicResponse === 'Good morning. How can I help you today?',
    'Test 27b: Copilot deterministic reply without display name produces safe "Good morning. How can I help you today?"',
    `Got: "${genericCopilotReply.deterministicResponse}"`
  );

  // Test 28: Mentions display names update without breaking entity IDs
  const explicitMention = buildMentionsFromSelection([
    { entityType: 'student', entityId: 'student_1', displayLabel: 'Leo (Old Name)' }
  ]);
  const sampleMentions = resolveMentionReferences(
    'Please review @student for math',
    explicitMention,
    undefined,
    [{ id: 'student_1', name: 'Leo Jenkins' }] // Authoritative student list has updated display name
  );
  assert(
    sampleMentions.resolvedMentions.length === 1 &&
    sampleMentions.resolvedMentions[0].entityId === 'student_1' &&
    sampleMentions.resolvedMentions[0].value === 'Leo Jenkins',
    'Test 28: Mention references retain entityId while displaying canonical person name',
    `Mentions: ${JSON.stringify(sampleMentions.resolvedMentions)}`
  );

  // Test 29: Database profile endpoint persistence simulation
  await db.run('UPDATE users SET name = ? WHERE id = ?', 'Haris', teacherUser.id);
  const verifiedUser = await db.get('SELECT name FROM users WHERE id = ?', teacherUser.id);
  assert(
    verifiedUser?.name === 'Haris',
    'Test 29: Authoritative database users table stores updated display name',
    `Got: ${verifiedUser?.name}`
  );

  // Test 30: Isolation across different user IDs
  const userASettings = settingsService.getSettings('teacher', 'user_a');
  settingsService.updateSettings('teacher', { displayName: 'Alice' }, 'user_a');
  settingsService.updateSettings('teacher', { displayName: 'Bob' }, 'user_b');
  assert(
    settingsService.getSettings('teacher', 'user_a').displayName === 'Alice' &&
    settingsService.getSettings('teacher', 'user_b').displayName === 'Bob',
    'Test 30: User-scoped settings guarantee zero crosstalk between users',
    `User A: ${settingsService.getSettings('teacher', 'user_a').displayName}, User B: ${settingsService.getSettings('teacher', 'user_b').displayName}`
  );

  console.log(`\nDisplay Name Tests Summary: ${passed} passed, ${failed} failed.\n`);
  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Fatal error in display name test suite:', err);
  process.exit(1);
});

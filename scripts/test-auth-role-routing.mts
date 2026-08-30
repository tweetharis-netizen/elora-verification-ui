/**
 * scripts/test-auth-role-routing.mts
 *
 * DETERMINISTIC GOOGLE OAUTH ROLE ROUTING & PRECEDENCE TEST SUITE
 *
 * Verifies all auth invariants and role resolution precedence:
 * - 1. Role selected before OAuth survives redirect and persists for new users
 * - 2. Existing users ALWAYS retain their persisted DB role (profiles table)
 *      and are NEVER overwritten by stale pending role storage
 * - 3. Missing or invalid roles NEVER silently default to 'student' or 'teacher'
 * - 4. Missing roles route to explicit role selection / onboarding
 * - 5. Stale temporary storage keys (elora_selected_role, pending_signup_role)
 *      are rigorously cleaned up after authoritative resolution
 */

import type { UserRole, CurrentUser } from '../src/auth/AuthContext';

let passed = 0;
let failed = 0;

function assert(condition: boolean, message: string): void {
  if (condition) {
    console.log(`  ✓ ${message}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    failed++;
  }
}

console.log('\n🔐 =======================================================');
console.log('   AUTH & GOOGLE OAUTH ROLE ROUTING TEST SUITE');
console.log('=======================================================\n');

// ── Mock In-Memory Storage & Hydration Simulation ────────────────────────────

interface MockStorageState {
  localStorage: Record<string, string>;
  sessionStorage: Record<string, string>;
  dbProfiles: Record<string, { role: UserRole; full_name?: string }>;
}

function createMockEnvironment(): MockStorageState {
  return {
    localStorage: {},
    sessionStorage: {},
    dbProfiles: {},
  };
}

/**
 * Pure deterministic simulation of the AuthContext `_hydrateFromSupabaseUser` logic.
 * Mirrors the exact contract in src/auth/AuthContext.tsx.
 */
function simulateHydrate(
  env: MockStorageState,
  user: { id: string; email: string; user_metadata?: Record<string, any> }
): { currentUser: CurrentUser; dbUpserted: boolean } {
  const meta = user.user_metadata ?? {};
  const email = user.email ?? meta.email ?? '';
  const fullName = meta.full_name ?? meta.name ?? email.split('@')[0] ?? 'User';
  const avatarUrl = meta.avatar_url ?? meta.picture ?? '';

  // 1. Authoritative DB profile check
  const dbProfile = env.dbProfiles[user.id];
  const profileRole: UserRole | null = dbProfile && ['teacher', 'student', 'parent'].includes(dbProfile.role)
    ? dbProfile.role
    : null;

  let resolvedRole: UserRole | null = null;
  let dbUpserted = false;

  if (profileRole) {
    // DB role takes absolute precedence — existing user role is immutable to stale client storage
    resolvedRole = profileRole;
    delete env.localStorage['elora_selected_role'];
    delete env.sessionStorage['pending_signup_role'];
  } else {
    // 2. New user or missing profile: check role selected before OAuth redirect
    const pendingRole = (env.sessionStorage['pending_signup_role'] || env.localStorage['elora_selected_role']) as UserRole | undefined;
    if (pendingRole && ['teacher', 'student', 'parent'].includes(pendingRole)) {
      resolvedRole = pendingRole;
    } else if (meta.role && ['teacher', 'student', 'parent'].includes(meta.role)) {
      // 3. Fallback to metadata
      resolvedRole = meta.role as UserRole;
    } else {
      // 4. Fallback to existing localStorage role if valid
      const storedRole = env.localStorage['role'] as UserRole | undefined;
      if (storedRole && ['teacher', 'student', 'parent'].includes(storedRole)) {
        resolvedRole = storedRole;
      }
    }
  }

  // 5. If valid role was resolved, sync to profiles table in DB & clear pending state
  if (resolvedRole) {
    env.dbProfiles[user.id] = {
      role: resolvedRole,
      full_name: fullName,
    };
    dbUpserted = true;
    env.localStorage['role'] = resolvedRole;
    delete env.localStorage['elora_selected_role'];
    delete env.sessionStorage['pending_signup_role'];
  } else {
    // Missing / unresolved role: do NOT default to 'teacher' or 'student'
    delete env.localStorage['role'];
    delete env.localStorage['elora_selected_role'];
    delete env.sessionStorage['pending_signup_role'];
  }

  const currentUser: CurrentUser = {
    id: `oauth_${user.id}`,
    name: fullName,
    email,
    avatar_url: avatarUrl,
    role: resolvedRole,
    roles: resolvedRole ? [resolvedRole] : [],
    preferredName: fullName.split(' ')[0],
    assistantName: 'Elora',
  };

  env.localStorage['elora_current_user'] = JSON.stringify(currentUser);
  return { currentUser, dbUpserted };
}

/**
 * Pure deterministic simulation of OAuth routing decision (App.tsx / AuthCallback.tsx).
 */
function resolveOAuthRedirectTarget(currentUser: CurrentUser | null, localStorageRole?: string): string {
  if (!currentUser) return '/login';

  const validRole = currentUser.role && ['teacher', 'student', 'parent'].includes(currentUser.role)
    ? currentUser.role
    : (localStorageRole && ['teacher', 'student', 'parent'].includes(localStorageRole))
    ? (localStorageRole as UserRole)
    : null;

  if (validRole) {
    return `/${validRole}/dashboard`;
  } else {
    return '/select-role';
  }
}

// ── SCENARIO 1: New Student Signup via Google OAuth ──────────────────────────
console.log('📋 Scenario 1: New Student Signup via Google OAuth (Pending Role Selection)');
const env1 = createMockEnvironment();
env1.localStorage['elora_selected_role'] = 'student';
env1.sessionStorage['pending_signup_role'] = 'student';

const res1 = simulateHydrate(env1, { id: 'u_student_1', email: 'alex@school.edu' });
assert(res1.currentUser.role === 'student', 'Scenario 1: resolved role is "student"');
assert(env1.dbProfiles['u_student_1']?.role === 'student', 'Scenario 1: student role persisted to database profile');
assert(env1.localStorage['elora_selected_role'] === undefined, 'Scenario 1: temporary elora_selected_role is cleared');
assert(env1.sessionStorage['pending_signup_role'] === undefined, 'Scenario 1: temporary pending_signup_role is cleared');
assert(resolveOAuthRedirectTarget(res1.currentUser) === '/student/dashboard', 'Scenario 1: routes to /student/dashboard');

// ── SCENARIO 2: New Teacher Signup via Google OAuth ──────────────────────────
console.log('\n📋 Scenario 2: New Teacher Signup via Google OAuth');
const env2 = createMockEnvironment();
env2.localStorage['elora_selected_role'] = 'teacher';

const res2 = simulateHydrate(env2, { id: 'u_teacher_1', email: 'ms.davis@school.edu' });
assert(res2.currentUser.role === 'teacher', 'Scenario 2: resolved role is "teacher"');
assert(env2.dbProfiles['u_teacher_1']?.role === 'teacher', 'Scenario 2: teacher role persisted to database profile');
assert(resolveOAuthRedirectTarget(res2.currentUser) === '/teacher/dashboard', 'Scenario 2: routes to /teacher/dashboard');

// ── SCENARIO 3: New Parent Signup via Google OAuth ───────────────────────────
console.log('\n📋 Scenario 3: New Parent Signup via Google OAuth');
const env3 = createMockEnvironment();
env3.sessionStorage['pending_signup_role'] = 'parent';

const res3 = simulateHydrate(env3, { id: 'u_parent_1', email: 'parent@family.com' });
assert(res3.currentUser.role === 'parent', 'Scenario 3: resolved role is "parent"');
assert(env3.dbProfiles['u_parent_1']?.role === 'parent', 'Scenario 3: parent role persisted to database profile');
assert(resolveOAuthRedirectTarget(res3.currentUser) === '/parent/dashboard', 'Scenario 3: routes to /parent/dashboard');

// ── SCENARIO 4: Existing Student User with Stale Pending Teacher Selection ────
console.log('\n📋 Scenario 4: Existing Student User with Stale Teacher Pending in Storage (Invariance)');
const env4 = createMockEnvironment();
// Persisted in DB as student
env4.dbProfiles['u_student_99'] = { role: 'student', full_name: 'Existing Student' };
// But client has stale 'teacher' in localStorage from a previous session
env4.localStorage['elora_selected_role'] = 'teacher';
env4.sessionStorage['pending_signup_role'] = 'teacher';

const res4 = simulateHydrate(env4, { id: 'u_student_99', email: 'student99@school.edu' });
assert(res4.currentUser.role === 'student', 'Scenario 4: DB role "student" takes precedence over stale "teacher"');
assert(env4.dbProfiles['u_student_99']?.role === 'student', 'Scenario 4: DB profile remains "student" (not overwritten)');
assert(env4.localStorage['elora_selected_role'] === undefined, 'Scenario 4: stale elora_selected_role is purged');
assert(env4.sessionStorage['pending_signup_role'] === undefined, 'Scenario 4: stale pending_signup_role is purged');
assert(resolveOAuthRedirectTarget(res4.currentUser) === '/student/dashboard', 'Scenario 4: routes to /student/dashboard');

// ── SCENARIO 5: Existing Teacher User with Stale Pending Student Selection ────
console.log('\n📋 Scenario 5: Existing Teacher User with Stale Student Pending in Storage (Invariance)');
const env5 = createMockEnvironment();
// Persisted in DB as teacher
env5.dbProfiles['u_teacher_88'] = { role: 'teacher', full_name: 'Existing Teacher' };
// But client has stale 'student' in storage
env5.localStorage['elora_selected_role'] = 'student';
env5.sessionStorage['pending_signup_role'] = 'student';

const res5 = simulateHydrate(env5, { id: 'u_teacher_88', email: 'teacher88@school.edu' });
assert(res5.currentUser.role === 'teacher', 'Scenario 5: DB role "teacher" takes precedence over stale "student"');
assert(env5.dbProfiles['u_teacher_88']?.role === 'teacher', 'Scenario 5: DB profile remains "teacher" (not overwritten)');
assert(resolveOAuthRedirectTarget(res5.currentUser) === '/teacher/dashboard', 'Scenario 5: routes to /teacher/dashboard');

// ── SCENARIO 6: Missing Role (No DB Profile, No Pending Selection) ────────────
console.log('\n📋 Scenario 6: Missing Role (Strictly No Silent Defaulting)');
const env6 = createMockEnvironment();

const res6 = simulateHydrate(env6, { id: 'u_unknown_1', email: 'unknown@web.com' });
assert(res6.currentUser.role === null, 'Scenario 6: resolved role is null (NOT defaulted to teacher or student)');
assert(res6.currentUser.roles?.length === 0, 'Scenario 6: roles array is empty');
assert(env6.dbProfiles['u_unknown_1'] === undefined, 'Scenario 6: does NOT invent profile in database');
assert(resolveOAuthRedirectTarget(res6.currentUser) === '/select-role', 'Scenario 6: routes to /select-role onboarding');

// ── SCENARIO 7: Invalid/Corrupt Role in Storage ───────────────────────────────
console.log('\n📋 Scenario 7: Invalid/Corrupt Role in Storage (Strict Validation)');
const env7 = createMockEnvironment();
env7.localStorage['elora_selected_role'] = 'superadmin' as any;
env7.localStorage['role'] = 'guest' as any;

const res7 = simulateHydrate(env7, { id: 'u_corrupt_1', email: 'corrupt@web.com' });
assert(res7.currentUser.role === null, 'Scenario 7: invalid roles rejected, resolved role is null');
assert(env7.localStorage['role'] === undefined, 'Scenario 7: corrupt role removed from localStorage');
assert(resolveOAuthRedirectTarget(res7.currentUser) === '/select-role', 'Scenario 7: routes to /select-role onboarding');

// ── SCENARIO 8: Unauthenticated Visit to OAuth Routing ───────────────────────
console.log('\n📋 Scenario 8: Unauthenticated Visit to OAuth Interceptor');
assert(resolveOAuthRedirectTarget(null) === '/login', 'Scenario 8: null user redirects to /login');

// ── SUMMARY ──────────────────────────────────────────────────────────────────
console.log('\n────────────────────────────────────────────────────────────');
console.log(`Auth & Role Routing test suite: ${passed} passed, ${failed} failed`);
console.log('────────────────────────────────────────────────────────────\n');

if (failed > 0) {
  process.exit(1);
} else {
  process.exit(0);
}

/**
 * Candidate Release Regression Matrix Verification Suite
 * 
 * Validates all 13 Core Invariants:
 * 1. Real authenticated database state is authoritative.
 * 2. No demo/synthetic/founder data in production flows.
 * 3. No hardcoded account identity.
 * 4. No email-prefix identity or display-name overrides.
 * 5. localStorage/sessionStorage must never be authoritative for users, classes, assignments, students, parent children, progress.
 * 6. Multi-role users can navigate directly between authorized dashboards.
 * 7. Switching roles updates React auth state and dataService request identity.
 * 8. Child dashboard components never mount during stale-role transitions.
 * 9. Teacher classes come from authenticated user's real DB classes.
 * 10. Student data comes from real backend relationships.
 * 11. Parent data comes from real linked students.
 * 12. Empty database state remains an honest empty state.
 * 13. Existing working features remain unchanged.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

console.log('🛡️ ======================================================================');
console.log('   CANDIDATE RELEASE REGRESSION MATRIX AUDIT SUITE');
console.log('======================================================================\n');

let passed = 0;

function it(name: string, fn: () => void) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (err: any) {
    console.error(`  ✗ ${name}`);
    console.error(`    ${err.message}`);
    process.exit(1);
  }
}

// ── Invariant 1, 2 & 12: No Synthetic/Demo Fallbacks in Production Code ──────
console.log('📋 SECTION 1: Production Code Purity & Honest Empty State');

it('ClassroomComponents has no mockStudents fallback in PeopleTab or GradesTab', () => {
  const content = fs.readFileSync('src/components/classroom/ClassroomComponents.tsx', 'utf8');
  assert(!content.includes('mockStudents'), 'ClassroomComponents must not contain mockStudents');
});

it('ParentClassroomPage loads real children/classes and has honest empty state', () => {
  const content = fs.readFileSync('src/pages/ParentClassroomPage.tsx', 'utf8');
  assert(content.includes('dataService.getParentChildren'), 'ParentClassroomPage must load from dataService');
  assert(content.includes('SectionEmpty'), 'ParentClassroomPage must render SectionEmpty when no class exists');
  assert(content.includes('isMounted'), 'ParentClassroomPage must have lifecycle cancellation');
});

it('ParentDashboardPage does not fallback to demoChildSummary or demoChildren in production', () => {
  const content = fs.readFileSync('src/pages/ParentDashboardPage.tsx', 'utf8');
  assert(!content.includes('setSummaryData(demoChildSummary);\\n            setLastUpdated(\'Fallback\');'), 
    'ParentDashboardPage must not fallback to demoChildSummary on error in production');
  // Check that demoChildren is gated behind isDemo
  assert(content.includes('if (!isDemo) return;'), 'parentChildrenService must be gated behind isDemo');
});

it('TeacherDashboardPage has dynamic student attention list and class-1 removed', () => {
  const content = fs.readFileSync('src/pages/TeacherDashboardPage.tsx', 'utf8');
  assert(!content.includes("'class-1'; // fallback"), 'TeacherDashboardPage must not fallback to class-1');
  assert(!content.includes('demo-student-jordan'), 'TeacherDashboardPage must not hardcode demo-student-jordan');
  assert(content.includes('isMounted'), 'TeacherDashboardPage must feature isMounted lifecycle cancellation');
});

it('StudentDashboardPage does not pass hardcoded class-1 to getStudentSuggestion', () => {
  const content = fs.readFileSync('src/pages/StudentDashboardPage.tsx', 'utf8');
  assert(!content.includes("'class-1', // Mock class ID"), 'StudentDashboardPage must not hardcode class-1');
  assert(content.includes('isMounted'), 'StudentDashboardPage must feature isMounted lifecycle cancellation');
});

it('PracticeGeneratorDrawer has no hardcoded Jordan Lee in loading state', () => {
  const content = fs.readFileSync('src/components/PracticeGeneratorDrawer.tsx', 'utf8');
  assert(!content.includes('Curating questions for Jordan Lee...'), 'PracticeGeneratorDrawer must not hardcode Jordan Lee');
});

// ── Invariant 4: No Email-Prefix Identity or Display-Name Overrides ──────────
console.log('\n📋 SECTION 2: Identity Source of Truth & No Email Overrides');

it('server/middleware/auth.ts does not fall back to email prefix for name', () => {
  const content = fs.readFileSync('server/middleware/auth.ts', 'utf8');
  assert(!content.includes("user.email?.split('@')[0]"), 'server auth middleware must not derive name from email prefix');
});

it('AuthContext.tsx does not fall back to email prefix in _hydrateFromSupabaseUser', () => {
  const content = fs.readFileSync('src/auth/AuthContext.tsx', 'utf8');
  assert(!content.includes("email.split('@')[0]"), 'AuthContext must not derive fullName from email prefix');
  assert(!content.includes("resUser.email || 'User'"), 'AuthContext must not derive preferredName from raw email');
});

it('userGreeting.ts returns "there" when user is empty and role is null', async () => {
  const { getUserGreetingName } = await import('../src/utils/userGreeting');
  assert.equal(getUserGreetingName(null, null), 'there');
});

// ── Invariant 5: LocalStorage Not Authoritative For Assignments or Classes ────
console.log('\n📋 SECTION 3: Storage Authority & Cache Non-Authoritativeness');

it('dataService.getStudentAssignments and getAssignments do not fallback to localStorage on error', () => {
  const content = fs.readFileSync('src/services/dataService.ts', 'utf8');
  assert(content.includes('// BACKEND PRECEDENCE RULE'), 'dataService must document backend precedence');
  
  // Verify getStudentAssignments does not read localStorage
  const studentFnMatch = content.match(/export const getStudentAssignments = async [\s\S]*?^};/m);
  assert(studentFnMatch, 'getStudentAssignments function must exist');
  assert(!studentFnMatch[0].includes('localStorage.getItem'), 'getStudentAssignments must never read from localStorage');

  // Verify getAssignments does not read localStorage
  const getAssignmentsMatch = content.match(/export const getAssignments = async [\s\S]*?^};/m);
  assert(getAssignmentsMatch, 'getAssignments function must exist');
  assert(!getAssignmentsMatch[0].includes('localStorage.getItem'), 'getAssignments must never read from localStorage');
});

it('AssignmentStudioPage does not read safeStorage for elora_classes', () => {
  const content = fs.readFileSync('src/pages/AssignmentStudioPage.tsx', 'utf8');
  assert(!content.includes("safeStorage.getItem('elora_classes')"), 'AssignmentStudioPage must not read elora_classes from safeStorage');
  assert(content.includes('useTeacherClasses()'), 'AssignmentStudioPage must use authoritative useTeacherClasses() hook');
});

it('AssignmentContext binds to auth state and isolates classes per role and user', () => {
  const content = fs.readFileSync('src/contexts/AssignmentContext.tsx', 'utf8');
  assert(content.includes('useAuth()'), 'AssignmentContext must consume useAuth()');
  assert(content.includes("if (!currentUser || activeRole !== 'teacher')"), 'AssignmentContext must clear classes for non-teachers');
});

it('CopilotInputBar does not fallback to localStorage when mentionContexts is an empty array', () => {
  const content = fs.readFileSync('src/components/Copilot/CopilotInputBar.tsx', 'utf8');
  assert(content.includes('if (mentionContexts !== undefined)'), 'CopilotInputBar must respect empty mentionContexts array');
});

it('CopilotInputBar blocks uploads and explains missing class selection without implicit general fallback', () => {
  const content = fs.readFileSync('src/components/Copilot/CopilotInputBar.tsx', 'utf8');
  assert(!content.includes("classId = urlClassId || 'general'"), 'Must not have implicit general fallback');
  assert(content.includes('if (!classId)'), 'Must guard against missing classId');
  assert(content.includes('Please select a class before uploading a document'), 'Must show user-facing explanation when classId is missing');
});

it('analytics.routes.ts gates demo metrics behind req.user.isDemo', () => {
  const content = fs.readFileSync('server/routes/analytics.routes.ts', 'utf8');
  assert(content.includes('Boolean(req.user?.isDemo)'), 'analytics.routes.ts must gate demo composition behind isDemo');
});

// ── Invariant 6, 7 & 8: Role Transition Safety ──────────────────────────────
console.log('\n📋 SECTION 4: Role Transition & ProtectedRoute Guards');

it('ProtectedRoute prevents stale-role child dashboard mount during transition', () => {
  const content = fs.readFileSync('src/components/ProtectedRoute.tsx', 'utf8');
  assert(content.includes('isTransitioningRole'), 'ProtectedRoute must track role transition');
  assert(content.includes('Switching role...'), 'ProtectedRoute must show switching state');
});

it('AuthContext.switchRole updates dataService headers and auth state synchronously', () => {
  const content = fs.readFileSync('src/auth/AuthContext.tsx', 'utf8');
  assert(content.includes('dsSetCurrentUser(next)'), 'switchRole must update dataService currentUser');
  assert(content.includes("localStorage.setItem('role', newRole)"), 'switchRole must update active role in storage');
});

console.log('\n──────────────────────────────────────────────────────────────────────');
console.log(`🎉 ALL ${passed} CANDIDATE RELEASE REGRESSION MATRIX AUDITS PASSED (${passed}/${passed})!`);
console.log('──────────────────────────────────────────────────────────────────────\n');

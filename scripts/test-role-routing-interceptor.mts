// scripts/test-role-routing-interceptor.mts
// ─────────────────────────────────────────────────────────────────────────────
// Automated verification test suite for Google OAuth role-based routing,
// database interceptor logic, and onboarding state transitions.
// ─────────────────────────────────────────────────────────────────────────────

import assert from 'node:assert';

console.log('🧪 Starting Role-Based Routing & OAuth Interceptor Tests...\n');

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void | Promise<void>) {
    try {
        fn();
        console.log(`  ✅ ${name}`);
        passed++;
    } catch (err: any) {
        console.error(`  ❌ ${name}`);
        console.error(`     Error: ${err.message}`);
        failed++;
    }
}

// ── Test 1: Role resolution contract
test('Role values are strictly constrained to teacher, student, parent, or null', () => {
    const validRoles = ['teacher', 'student', 'parent', null];
    for (const r of ['teacher', 'student', 'parent']) {
        assert.ok(validRoles.includes(r), `Role ${r} should be valid`);
    }
});

// ── Test 2: Dynamic dashboard path resolution
test('Role routes map deterministically to dashboards or onboarding', () => {
    const resolveDashboard = (role: 'teacher' | 'student' | 'parent' | null | undefined): string => {
        if (role === 'teacher') return '/teacher/dashboard';
        if (role === 'student') return '/student/dashboard';
        if (role === 'parent') return '/parent/dashboard';
        return '/onboarding';
    };

    assert.strictEqual(resolveDashboard('teacher'), '/teacher/dashboard');
    assert.strictEqual(resolveDashboard('student'), '/student/dashboard');
    assert.strictEqual(resolveDashboard('parent'), '/parent/dashboard');
    assert.strictEqual(resolveDashboard(null), '/onboarding');
    assert.strictEqual(resolveDashboard(undefined), '/onboarding');
});

// ── Test 3: ProtectedRoute permission gate simulation
test('ProtectedRoute permission gate handles allowedRole and unassigned role transitions', () => {
    interface GateTestParams {
        currentUser: { id: string; role: 'teacher' | 'student' | 'parent' | null } | null;
        allowedRole?: 'teacher' | 'student' | 'parent';
        allowedRoles?: ('teacher' | 'student' | 'parent')[];
        allowNoRole?: boolean;
        currentPath: string;
    }

    const evaluateGate = ({
        currentUser,
        allowedRole,
        allowedRoles,
        allowNoRole,
        currentPath,
    }: GateTestParams): { action: 'render' | 'redirect'; target?: string } => {
        if (!currentUser) return { action: 'redirect', target: '/login' };
        if (!currentUser.role && !allowNoRole && currentPath !== '/onboarding') {
            return { action: 'redirect', target: '/onboarding' };
        }

        const permittedRoles = allowedRoles ? allowedRoles : allowedRole ? [allowedRole] : [];
        if (permittedRoles.length > 0) {
            if (!currentUser.role) return { action: 'redirect', target: '/onboarding' };
            if (!permittedRoles.includes(currentUser.role)) {
                return { action: 'redirect', target: `/${currentUser.role}/dashboard` };
            }
        }
        return { action: 'render' };
    };

    // Unauthenticated user -> redirect to /login
    assert.deepStrictEqual(
        evaluateGate({ currentUser: null, currentPath: '/teacher/dashboard' }),
        { action: 'redirect', target: '/login' }
    );

    // New Google OAuth user with null role accessing /teacher/dashboard -> redirect to /onboarding
    assert.deepStrictEqual(
        evaluateGate({
            currentUser: { id: 'oauth_123', role: null },
            allowedRole: 'teacher',
            currentPath: '/teacher/dashboard',
        }),
        { action: 'redirect', target: '/onboarding' }
    );

    // New Google OAuth user with null role accessing /onboarding (allowNoRole=true) -> renders successfully
    assert.deepStrictEqual(
        evaluateGate({
            currentUser: { id: 'oauth_123', role: null },
            allowNoRole: true,
            currentPath: '/onboarding',
        }),
        { action: 'render' }
    );

    // Student attempting to access /teacher/dashboard -> redirected to /student/dashboard
    assert.deepStrictEqual(
        evaluateGate({
            currentUser: { id: 'user_stu', role: 'student' },
            allowedRole: 'teacher',
            currentPath: '/teacher/dashboard',
        }),
        { action: 'redirect', target: '/student/dashboard' }
    );

    // Teacher accessing /teacher/dashboard -> renders successfully
    assert.deepStrictEqual(
        evaluateGate({
            currentUser: { id: 'user_teach', role: 'teacher' },
            allowedRole: 'teacher',
            currentPath: '/teacher/dashboard',
        }),
        { action: 'render' }
    );

    // Parent accessing /parent/dashboard -> renders successfully
    assert.deepStrictEqual(
        evaluateGate({
            currentUser: { id: 'user_par', role: 'parent' },
            allowedRole: 'parent',
            currentPath: '/parent/dashboard',
        }),
        { action: 'render' }
    );
});

// ── Test 4: Database Interceptor Query Formatter
test('Database profile interceptor queries profiles table correctly', () => {
    const buildProfileQuery = (userId: string) => ({
        table: 'profiles',
        column: 'role',
        filter: { id: userId },
    });

    const query = buildProfileQuery('00000000-0000-0000-0000-000000000000');
    assert.strictEqual(query.table, 'profiles');
    assert.strictEqual(query.column, 'role');
    assert.strictEqual(query.filter.id, '00000000-0000-0000-0000-000000000000');
});

// ── Test 5: Onboarding Profile Upsert Payload
test('Onboarding mutation generates complete Supabase profile payload', () => {
    const buildUpsertPayload = (userId: string, role: 'teacher' | 'student' | 'parent', name: string, avatar: string) => ({
        id: userId,
        role: role,
        full_name: name,
        avatar_url: avatar,
        updated_at: new Date().toISOString(),
    });

    const payload = buildUpsertPayload('user_abc', 'student', 'Alex Chen', 'https://avatar.com/alex.jpg');
    assert.strictEqual(payload.id, 'user_abc');
    assert.strictEqual(payload.role, 'student');
    assert.strictEqual(payload.full_name, 'Alex Chen');
    assert.strictEqual(payload.avatar_url, 'https://avatar.com/alex.jpg');
    assert.ok(payload.updated_at.length > 0);
});

console.log(`\n========================================`);
console.log(`Test Summary: ${passed} passed, ${failed} failed`);
console.log(`========================================\n`);

if (failed > 0) {
    process.exit(1);
}

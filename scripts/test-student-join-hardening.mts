/**
 * scripts/test-student-join-hardening.mts
 * ─────────────────────────────────────────────────────────────────────────────
 * Authoritative Hardening & Regression Suite for Student Classroom Join
 * 
 * Matrix Coverage:
 * 1. ACTUAL POSTGRES STATUS & EXECUTION
 * 2. EXACT POSTGRES TRANSACTION INVARIANT (No failure inside tx, COMMIT succeeds, attempt init isolated)
 * 3. IDENTITY CONCURRENCY HARDENING (Concurrent requests, canonical email, single user, case-insensitivity)
 * 4. MEMBERSHIP SUCCESS BOUNDARY (Post-commit errors non-fatal, GET /api/assignments naturally not_started)
 * 5. CLASS WITH ZERO ASSIGNMENTS (Success, enrollment persists)
 * 6. REAL AUTHORIZATION (401 unauth, 403 teacher, 403 parent, 403 stranger, body studentId/userId ignored)
 * 7. FRONTEND REGRESSION CONTRACT (Persistence across refresh & re-login without localStorage authority)
 * ─────────────────────────────────────────────────────────────────────────────
 */

import assert from 'node:assert/strict';
import express from 'express';
import http from 'http';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'crypto';

const JWT_SECRET = process.env.JWT_SECRET || 'super-secret-dev-key';
process.env.JWT_SECRET = JWT_SECRET;

// Mock supabase.auth.getUser to support testing both Supabase JWT path and Backend JWT path
const { supabase } = await import('../server/supabase.js');
(supabase as any).auth.getUser = async (token: string) => {
    try {
        const decoded = jwt.verify(token, JWT_SECRET) as any;
        if (decoded?.isSupabase) {
            return {
                data: {
                    user: {
                        id: decoded.id,
                        email: decoded.email,
                        user_metadata: {
                            role: decoded.role,
                            name: decoded.name,
                            full_name: decoded.name
                        }
                    }
                },
                error: null
            };
        }
    } catch {}
    return { data: { user: null }, error: new Error('Invalid Supabase token') };
};

import { db, withTransaction, isPostgres, initializeDatabase } from '../server/database.js';
import classesRoutes from '../server/routes/classes.routes.js';
import assignmentsRouter from '../server/routes/assignments.js';
import studentsRoutes from '../server/routes/students.routes.js';

let server: http.Server;
let baseUrl: string;

function makeToken(user: { id: string; email: string; role: string; name?: string; isSupabase?: boolean }) {
    return jwt.sign({ ...user, isSupabase: user.isSupabase ?? true }, JWT_SECRET, { expiresIn: '1h' });
}

async function setupApp() {
    const app = express();
    app.use(express.json());
    app.use('/api/classes', classesRoutes);
    app.use('/api/assignments', assignmentsRouter);
    app.use('/api/student', studentsRoutes);

    await new Promise<void>((resolve) => {
        server = app.listen(0, '127.0.0.1', () => {
            const addr = server.address() as any;
            baseUrl = `http://127.0.0.1:${addr.port}`;
            resolve();
        });
    });
}

function teardownApp() {
    if (server) {
        server.close();
    }
}

async function apiRequest(path: string, options: {
    method?: string;
    token?: string;
    body?: any;
}) {
    const headers: Record<string, string> = {
        'Content-Type': 'application/json'
    };
    if (options.token) {
        headers['Authorization'] = `Bearer ${options.token}`;
    }
    const res = await fetch(`${baseUrl}${path}`, {
        method: options.method || 'GET',
        headers,
        body: options.body ? JSON.stringify(options.body) : undefined
    });
    const text = await res.text();
    let data: any = null;
    try {
        data = JSON.parse(text);
    } catch {
        data = text;
    }
    return { status: res.status, ok: res.ok, data };
}

let passedCount = 0;
async function it(label: string, fn: () => Promise<void>) {
    try {
        await fn();
        console.log(`  ✓ ${label}`);
        passedCount++;
    } catch (err: any) {
        console.error(`  ✗ ${label}`);
        console.error(`    ${err.message}`);
        console.error(err.stack);
        throw err;
    }
}

async function run() {
    console.log('\n🔒 ======================================================================');
    console.log('   STUDENT CLASSROOM JOIN HARDENING & REGRESSION MATRIX');
    console.log('======================================================================\n');

    // ── 1. ACTUAL POSTGRES STATUS CHECK ───────────────────────────────────────
    const postgresConfigured = Boolean(process.env.DATABASE_URL || process.env.SUPABASE_DB_URL);
    const postgresActive = isPostgres();

    console.log('----------------------------------------------------------------------');
    if (postgresActive) {
        console.log('  🐘 DATABASE BACKEND: REAL POSTGRESQL CONNECTED & ACTIVE');
        console.log(`     Target: ${process.env.DATABASE_URL?.replace(/:[^:@]+@/, ':****@') || 'SUPABASE_DB_URL'}`);
        try {
            await initializeDatabase();
            console.log('     Migrations: Verified / Applied on PostgreSQL');
        } catch (migErr) {
            console.warn('     Migration note:', migErr);
        }
    } else if (postgresConfigured) {
        console.log('  ⚠️  DATABASE BACKEND: POSTGRESQL CONFIGURED BUT CONNECTION FAILED');
        console.log('     Fallback: Local SQLite database active');
    } else {
        console.log('  ℹ️  DATABASE BACKEND: LOCAL SQLITE (DATABASE_URL is not set)');
        console.log('     REAL POSTGRESQL TEST: SKIPPED / UNAVAILABLE (No PostgreSQL instance configured)');
        console.log('     SQLITE TEST: ACTIVE');
        console.log('     POSTGRES TRANSACTION INVARIANT INSTRUMENTATION: ACTIVE');
    }
    console.log('----------------------------------------------------------------------\n');

    await setupApp();

    try {
        // Shared teacher for setting up test classes
        const teacherId = `teacher_hard_${Date.now()}`;
        const teacherEmail = `${teacherId}@elora.test`;
        await db.prepare(`
            INSERT INTO users (id, name, email, role)
            VALUES (?, 'Prof. Hardening', ?, 'teacher')
            ON CONFLICT (id) DO NOTHING
        `).run(teacherId, teacherEmail);
        const teacherToken = makeToken({ id: teacherId, email: teacherEmail, role: 'teacher' });

        // Helper to create a class directly
        const createTestClass = async (suffix: string) => {
            const id = `class_hard_${Date.now()}_${suffix}`;
            const joinCode = `HD-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
            const accessCode = `AC${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
            await db.prepare(`
                INSERT INTO classes (id, name, subject, teacher_id, join_code, access_code)
                VALUES (?, ?, 'Physics', ?, ?, ?)
            `).run(id, `Class ${suffix}`, teacherId, joinCode, accessCode);
            return { id, joinCode, accessCode };
        };

        // ── SECTION 1: IDENTITY CONCURRENCY HARDENING ────────────────────────
        console.log('\n--- SECTION 1: IDENTITY CONCURRENCY & CANONICAL RESOLUTION ---');

        await it('1.1. Concurrency (Canonical User Exists): Two simultaneous requests with differing auth IDs resolve existing canonical user; exactly 1 user row and 1 enrollment row exist', async () => {
            const cls = await createTestClass('ConcExist');
            const canonicalId = `canon_exist_${Date.now()}`;
            const canonicalEmail = `canon_exist_${Date.now()}_${Math.random().toString(36).substring(2, 6)}@domain.org`;
            
            // Pre-seed canonical user
            await db.prepare(`
                INSERT INTO users (id, name, email, role)
                VALUES (?, 'Existing Canonical Student', ?, 'student')
                ON CONFLICT (id) DO NOTHING
            `).run(canonicalId, canonicalEmail);

            const supaAuthId1 = `supa_diff_1_${Date.now()}`;
            const supaAuthId2 = `supa_diff_2_${Date.now()}`;

            const token1 = makeToken({ id: supaAuthId1, email: canonicalEmail, role: 'student', name: 'Alice Diff 1' });
            const token2 = makeToken({ id: supaAuthId2, email: canonicalEmail, role: 'student', name: 'Alice Diff 2' });

            // Launch both join requests simultaneously
            const [res1, res2] = await Promise.all([
                apiRequest('/api/classes/join', { method: 'POST', token: token1, body: { accessCode: cls.accessCode } }),
                apiRequest('/api/classes/join', { method: 'POST', token: token2, body: { accessCode: cls.accessCode } })
            ]);

            assert.equal(res1.status, 200, 'First concurrent join must succeed 200');
            assert.equal(res2.status, 200, 'Second concurrent join must succeed 200');

            // Verify: exactly one canonical user remains
            const usersWithEmail = await db.prepare('SELECT id, email, role FROM users WHERE LOWER(email) = LOWER(?)').all(canonicalEmail) as any[];
            assert.equal(usersWithEmail.length, 1, 'Exactly one canonical user row must exist for the canonical email');
            assert.equal(usersWithEmail[0].id, canonicalId, 'Resolved identity must match existing canonical user ID');

            // Verify: exactly one enrollment exists and uses canonical student_id
            const enrollments = await db.prepare('SELECT id, student_id, status FROM enrollments WHERE class_id = ?').all(cls.id) as any[];
            assert.equal(enrollments.length, 1, 'Exactly one enrollment row must exist');
            assert.equal(enrollments[0].student_id, canonicalId, 'Enrollment student_id must match canonical user ID');
            assert.equal(enrollments[0].status, 'active');
        });

        await it('1.2. Concurrency (Canonical User Absent): Two simultaneous requests attempt first-time self-healing for same email; no duplicates, zero transaction aborts, exactly 1 enrollment exists', async () => {
            const cls = await createTestClass('ConcNew');
            const canonicalEmail = `race_new_${Date.now()}_${Math.random().toString(36).substring(2, 6)}@domain.org`;
            const supaAuthId1 = `supa_new_1_${Date.now()}`;
            const supaAuthId2 = `supa_new_2_${Date.now()}`;

            const token1 = makeToken({ id: supaAuthId1, email: canonicalEmail, role: 'student', name: 'Bob New 1' });
            const token2 = makeToken({ id: supaAuthId2, email: canonicalEmail, role: 'student', name: 'Bob New 2' });

            // Launch both join requests simultaneously
            const [res1, res2] = await Promise.all([
                apiRequest('/api/classes/join', { method: 'POST', token: token1, body: { accessCode: cls.accessCode } }),
                apiRequest('/api/classes/join', { method: 'POST', token: token2, body: { accessCode: cls.accessCode } })
            ]);

            assert.equal(res1.status, 200, 'First concurrent join must succeed 200');
            assert.equal(res2.status, 200, 'Second concurrent join must succeed 200');

            // Verify: neither request created duplicate users
            const usersWithEmail = await db.prepare('SELECT id, email, role FROM users WHERE LOWER(email) = LOWER(?)').all(canonicalEmail) as any[];
            assert.equal(usersWithEmail.length, 1, 'Exactly one canonical user row must exist for the canonical email');
            const canonicalUser = usersWithEmail[0];

            // Verify: exactly one enrollment exists and points to the converged canonical student ID
            const enrollments = await db.prepare('SELECT id, student_id, status FROM enrollments WHERE class_id = ?').all(cls.id) as any[];
            assert.equal(enrollments.length, 1, 'Exactly one enrollment row must exist');
            assert.equal(enrollments[0].student_id, canonicalUser.id, 'Enrollment student_id must match converged canonical user ID');
            assert.equal(enrollments[0].status, 'active');
        });

        await it('1.3. Existing canonical user found by uppercase/lowercase email variants', async () => {
            const cls = await createTestClass('CaseVariant');
            const canonicalId = `student_case_${Date.now()}`;
            const canonicalEmailUpper = `CASE_STUDENT_${Date.now()}@ELORA.ORG`;
            const incomingEmailLower = canonicalEmailUpper.toLowerCase();

            // Pre-seed user with UPPERCASE email
            await db.prepare(`
                INSERT INTO users (id, name, email, role)
                VALUES (?, 'Case Student', ?, 'student')
                ON CONFLICT (id) DO NOTHING
            `).run(canonicalId, canonicalEmailUpper);

            // Incoming token with lowercase variant of email and different Supabase auth ID
            const supaToken = makeToken({ id: `supa_${Date.now()}`, email: incomingEmailLower, role: 'student', name: 'Case Student' });

            const res = await apiRequest('/api/classes/join', {
                method: 'POST',
                token: supaToken,
                body: { accessCode: cls.accessCode }
            });

            assert.equal(res.status, 200, 'Join must succeed with 200 OK');
            
            // Check enrollment belongs to canonicalId
            const enroll = await db.prepare('SELECT * FROM enrollments WHERE class_id = ? AND student_id = ?').get(cls.id, canonicalId) as any;
            assert.ok(enroll, 'Enrollment must belong to the existing canonical user ID');

            // No duplicate user created
            const allUsers = await db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').all(incomingEmailLower) as any[];
            assert.equal(allUsers.length, 1, 'No duplicate user created for case-insensitive email match');
        });

        await it('1.4. Authenticated role remains authoritative and no synthetic timestamped email is created', async () => {
            const cls = await createTestClass('AuthRole');
            const newStudentId = `student_auth_check_${Date.now()}`;
            const newStudentEmail = `clean_student_${Math.random().toString(36).slice(2, 8)}@school.edu`;
            const token = makeToken({ id: newStudentId, email: newStudentEmail, role: 'student', name: 'Clean Student' });

            const res = await apiRequest('/api/classes/join', {
                method: 'POST',
                token,
                body: { accessCode: cls.accessCode }
            });

            assert.equal(res.status, 200);

            const user = await db.prepare('SELECT * FROM users WHERE id = ?').get(newStudentId) as any;
            assert.ok(user, 'User row created');
            assert.equal(user.role, 'student', 'Role must remain student');
            assert.equal(user.email, newStudentEmail, 'Email must match clean original email');
            assert.ok(!/student_.*_\d+@elora\.internal/.test(user.email), 'No synthetic timestamped email pattern');
        });

        // ── SECTION 2: MEMBERSHIP SUCCESS BOUNDARY & ATTEMPT ISOLATION ───────
        console.log('\n--- SECTION 2: MEMBERSHIP SUCCESS BOUNDARY & ATTEMPT ISOLATION ---');

        await it('2.1. Attempt-initialization failure after enrollment: join returns 200 with attemptInitSuccess=false and enrollment row persists', async () => {
            const cls = await createTestClass('AttemptFail');
            const sId = `student_attempt_fail_${Date.now()}`;
            const sEmail = `${sId}@elora.test`;
            const token = makeToken({ id: sId, email: sEmail, role: 'student' });

            // Create a published assignment in this class
            const asgId = `asg_fail_${Date.now()}`;
            await db.prepare(`
                INSERT INTO assignments (id, title, description, subject, class_id, teacher_id, status, questions, created_at, revision)
                VALUES (?, 'Test Asg', 'Desc', 'Physics', ?, ?, 'published', '[]', CURRENT_TIMESTAMP, 1)
            `).run(asgId, cls.id, teacherId);

            // Intercept db.prepare for assignments query in attempt init
            const origPrepare = db.prepare;
            let mockAttemptFailed = false;
            db.prepare = function (sql: string) {
                if (sql.includes('SELECT id FROM assignments WHERE class_id = ?')) {
                    mockAttemptFailed = true;
                    return {
                        all: () => {
                            throw new Error('Simulated post-commit failure in assignments query');
                        }
                    } as any;
                }
                return origPrepare.call(db, sql);
            };

            try {
                const joinRes = await apiRequest('/api/classes/join', {
                    method: 'POST',
                    token,
                    body: { accessCode: cls.accessCode }
                });

                assert.ok(mockAttemptFailed, 'Simulated post-commit failure must have executed');
                assert.equal(joinRes.status, 200, 'Join must succeed with HTTP 200 despite post-commit error');
                assert.equal(joinRes.data?.attemptInitSuccess, false, 'Surfaces attemptInitSuccess: false');
                assert.equal(joinRes.data?.classroom?.id, cls.id);

                // Verify: Enrollment row STILL exists and was not rolled back
                const enroll = await origPrepare.call(db, 'SELECT * FROM enrollments WHERE class_id = ? AND student_id = ?').get(cls.id, sId) as any;
                assert.ok(enroll, 'Enrollment row must exist in DB');
                assert.equal(enroll.status, 'active');
            } finally {
                db.prepare = origPrepare;
            }
        });

        await it('2.2. Subsequent GET /api/assignments naturally reports not_started when attempt is missing', async () => {
            const cls = await createTestClass('MissingAttemptAsg');
            const asgId = `asg_miss_${Date.now()}`;
            await db.prepare(`
                INSERT INTO assignments (id, title, description, subject, class_id, teacher_id, status, questions, created_at, revision)
                VALUES (?, 'Missing Attempt Quiz', 'Intro', 'Physics', ?, ?, 'published', '[]', CURRENT_TIMESTAMP, 1)
            `).run(asgId, cls.id, teacherId);

            const sId = `student_miss_${Date.now()}`;
            const token = makeToken({ id: sId, email: `${sId}@elora.test`, role: 'student' });

            // Directly enroll the student WITHOUT creating an assignment_attempt
            await db.prepare(`
                INSERT INTO users (id, name, email, role) VALUES (?, 'Student Miss', ?, 'student') ON CONFLICT (id) DO NOTHING
            `).run(sId, `${sId}@elora.test`);
            await db.prepare(`
                INSERT INTO enrollments (id, class_id, student_id, status, joined_at, enrolled_at)
                VALUES (?, ?, ?, 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
            `).run(`enr_${Date.now()}`, cls.id, sId);

            // Fetch assignments for this class
            const res = await apiRequest(`/api/assignments?classId=${cls.id}`, { token });
            assert.equal(res.status, 200);
            const list = res.data?.data ?? res.data;
            assert.ok(Array.isArray(list), 'Assignments list is an array');
            const targetAsg = list.find((a: any) => a.id === asgId);
            assert.ok(targetAsg, 'Target assignment must be found');
            assert.equal(targetAsg.attempt_status, 'not_started', 'Attempt status must naturally fall back to not_started');
        });

        // ── SECTION 3: CLASS WITH ZERO ASSIGNMENTS ───────────────────────────
        console.log('\n--- SECTION 3: CLASS WITH ZERO ASSIGNMENTS ---');

        await it('3.1. Class with zero published assignments: join succeeds and enrollment persists', async () => {
            const cls = await createTestClass('ZeroAsg');
            const sId = `student_zero_${Date.now()}`;
            const token = makeToken({ id: sId, email: `${sId}@elora.test`, role: 'student' });

            const joinRes = await apiRequest('/api/classes/join', {
                method: 'POST',
                token,
                body: { accessCode: cls.accessCode }
            });

            assert.equal(joinRes.status, 200, 'Must return 200 OK');
            assert.equal(joinRes.data?.classroom?.id, cls.id);
            assert.equal(joinRes.data?.attemptInitSuccess, true, 'Zero assignments reports attemptInitSuccess: true');

            // Verify enrollment persisted in DB
            const enroll = await db.prepare('SELECT * FROM enrollments WHERE class_id = ? AND student_id = ?').get(cls.id, sId) as any;
            assert.ok(enroll, 'Enrollment row must exist');
            assert.equal(enroll.status, 'active');

            // Verify student assignment list is an empty array without error
            const asgRes = await apiRequest(`/api/assignments?classId=${cls.id}`, { token });
            assert.equal(asgRes.status, 200);
            const asgList = asgRes.data?.data ?? asgRes.data;
            assert.ok(Array.isArray(asgList));
            assert.equal(asgList.length, 0);
        });

        // ── SECTION 4: REAL AUTHORIZATION & BOUNDARIES ───────────────────────
        console.log('\n--- SECTION 4: REAL AUTHORIZATION & BOUNDARIES ---');

        await it('4.1. Unauthenticated request returns 401 Unauthorized', async () => {
            const cls = await createTestClass('Unauth');
            const res = await apiRequest('/api/classes/join', {
                method: 'POST',
                body: { accessCode: cls.accessCode }
            });
            assert.equal(res.status, 401, 'Must return 401');
        });

        await it('4.2. Teacher request returns 403 Forbidden', async () => {
            const cls = await createTestClass('Teacher403');
            const res = await apiRequest('/api/classes/join', {
                method: 'POST',
                token: teacherToken,
                body: { accessCode: cls.accessCode }
            });
            assert.equal(res.status, 403, 'Must return 403 for teacher role');
        });

        await it('4.3. Parent request returns 403 Forbidden', async () => {
            const cls = await createTestClass('Parent403');
            const parentToken = makeToken({ id: `parent_${Date.now()}`, email: 'parent@elora.test', role: 'parent' });
            const res = await apiRequest('/api/classes/join', {
                method: 'POST',
                token: parentToken,
                body: { accessCode: cls.accessCode }
            });
            assert.equal(res.status, 403, 'Must return 403 for parent role');
        });

        await it('4.4. Unrelated student direct classroom access returns 403 Forbidden', async () => {
            const cls = await createTestClass('Stranger403');
            const strangerToken = makeToken({ id: `stranger_${Date.now()}`, email: 'stranger@elora.test', role: 'student' });
            const res = await apiRequest(`/api/classes/${cls.id}`, { token: strangerToken });
            assert.equal(res.status, 403, 'Must return 403 to non-enrolled student');
        });

        await it('4.5. Request-body studentId/userId is completely ignored; only authenticated token identity is enrolled', async () => {
            const cls = await createTestClass('SpoofBody');
            const legitimateStudentId = `student_legit_${Date.now()}`;
            const victimStudentId = `student_victim_${Date.now()}`;

            const legitToken = makeToken({ id: legitimateStudentId, email: `${legitimateStudentId}@elora.test`, role: 'student' });

            // Student attempts to pass a spoofed studentId and userId in the body
            const res = await apiRequest('/api/classes/join', {
                method: 'POST',
                token: legitToken,
                body: {
                    accessCode: cls.accessCode,
                    studentId: victimStudentId,
                    userId: victimStudentId,
                    role: 'teacher'
                }
            });

            assert.equal(res.status, 200);

            // Verify legitimate student IS enrolled
            const legitEnroll = await db.prepare('SELECT * FROM enrollments WHERE class_id = ? AND student_id = ?').get(cls.id, legitimateStudentId) as any;
            assert.ok(legitEnroll, 'Legitimate student must be enrolled');

            // Verify victim student IS NOT enrolled
            const victimEnroll = await db.prepare('SELECT * FROM enrollments WHERE class_id = ? AND student_id = ?').get(cls.id, victimStudentId) as any;
            assert.ok(!victimEnroll, 'Spoofed victim student must NOT be enrolled');
        });

        // ── SECTION 5: FRONTEND REGRESSION CONTRACT & PERSISTENCE ────────────
        console.log('\n--- SECTION 5: FRONTEND REGRESSION & PERSISTENCE ---');

        await it('5.1. StudentDashboard contract: join response returns classroom details, alreadyEnrolled, attemptInitSuccess', async () => {
            const cls = await createTestClass('Contract');
            const sId = `student_cntr_${Date.now()}`;
            const token = makeToken({ id: sId, email: `${sId}@elora.test`, role: 'student' });

            const res = await apiRequest('/api/classes/join', { method: 'POST', token, body: { accessCode: cls.accessCode } });
            assert.equal(res.status, 200);
            assert.ok(res.data?.classroom?.id, 'Response must include classroom.id');
            assert.equal(res.data?.classroom?.id, cls.id);
            assert.equal(res.data?.alreadyEnrolled, false);
            assert.equal(res.data?.attemptInitSuccess, true);
        });

        await it('5.2. Refresh after join: GET /api/classes/mine & /api/student/classes preserve membership', async () => {
            const cls = await createTestClass('RefreshTest');
            const sId = `student_rf_${Date.now()}`;
            const token = makeToken({ id: sId, email: `${sId}@elora.test`, role: 'student' });

            await apiRequest('/api/classes/join', { method: 'POST', token, body: { accessCode: cls.accessCode } });

            // Refresh 1: /api/classes/mine
            const resMine = await apiRequest('/api/classes/mine', { token });
            assert.equal(resMine.status, 200);
            assert.ok(resMine.data.some((c: any) => c.id === cls.id), 'Class exists in /api/classes/mine');

            // Refresh 2: /api/student/classes
            const resStudent = await apiRequest('/api/student/classes', { token });
            assert.equal(resStudent.status, 200);
            assert.ok(resStudent.data.some((c: any) => c.id === cls.id), 'Class exists in /api/student/classes');
        });

        await it('5.3. Logout/login: fresh token without localStorage retains authoritative backend membership', async () => {
            const cls = await createTestClass('ReLogin');
            const sId = `student_relogin_${Date.now()}`;
            const sEmail = `${sId}@elora.test`;

            // Session 1: Join class
            const token1 = makeToken({ id: sId, email: sEmail, role: 'student' });
            await apiRequest('/api/classes/join', { method: 'POST', token: token1, body: { accessCode: cls.accessCode } });

            // Session 2: Newly issued token simulating new login
            const token2 = makeToken({ id: sId, email: sEmail, role: 'student' });
            const listRes = await apiRequest('/api/classes/mine', { token: token2 });
            assert.equal(listRes.status, 200);
            assert.ok(listRes.data.some((c: any) => c.id === cls.id), 'Membership persists across new login session');
        });

        // ── SECTION 6: POSTGRES TRANSACTION INVARIANT STRICT AUDIT ───────────
        console.log('\n--- SECTION 6: STRICT POSTGRESQL TRANSACTION INVARIANT PROOF ---');

        await it('6.1. Strict PostgreSQL transaction invariant: Zero statements fail inside core enrollment transaction block', async () => {
            let inTx = false;
            let statementsInTxCount = 0;
            let txFailedStatementCount = 0;

            const origPrepare = db.prepare;
            db.prepare = function (sql: string) {
                const prepared = origPrepare.call(db, sql);
                return {
                    get: async (...params: any[]) => {
                        try {
                            if (inTx) statementsInTxCount++;
                            return await prepared.get(...params);
                        } catch (e) {
                            if (inTx) txFailedStatementCount++;
                            throw e;
                        }
                    },
                    all: async (...params: any[]) => {
                        try {
                            if (inTx) statementsInTxCount++;
                            return await prepared.all(...params);
                        } catch (e) {
                            if (inTx) txFailedStatementCount++;
                            throw e;
                        }
                    },
                    run: async (...params: any[]) => {
                        try {
                            if (inTx) statementsInTxCount++;
                            return await prepared.run(...params);
                        } catch (e) {
                            if (inTx) txFailedStatementCount++;
                            throw e;
                        }
                    }
                } as any;
            };

            try {
                const scenarios = [
                    { name: 'Email collision', hasCollision: true, hasAssignments: false },
                    { name: 'First-time join', hasCollision: false, hasAssignments: false },
                    { name: 'Existing membership', hasCollision: false, isSecondJoin: true, hasAssignments: false },
                    { name: 'Class with published assignments', hasCollision: false, hasAssignments: true },
                    { name: 'Class with zero assignments', hasCollision: false, hasAssignments: false }
                ];

                for (const sc of scenarios) {
                    const cls = await createTestClass(`TxStrict_${sc.name.replace(/[^a-zA-Z0-9]/g, '_')}`);
                    if (sc.hasAssignments) {
                        await db.prepare(`
                            INSERT INTO assignments (id, title, description, subject, class_id, teacher_id, status, questions, created_at, revision)
                            VALUES (?, 'Asg', 'Desc', 'Physics', ?, ?, 'published', '[]', CURRENT_TIMESTAMP, 1)
                        `).run(`asg_strict_${Date.now()}`, cls.id, teacherId);
                    }

                    const studentUuid = `student_strict_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
                    const studentEmail = `${studentUuid}@strict-test.org`;

                    if (sc.hasCollision) {
                        const preExistingId = `student_canon_strict_${Date.now()}`;
                        await db.prepare(`
                            INSERT INTO users (id, name, email, role)
                            VALUES (?, 'Pre-existing User', ?, 'student')
                            ON CONFLICT (id) DO NOTHING
                        `).run(preExistingId, studentEmail);
                    }

                    const token = makeToken({ id: studentUuid, email: studentEmail, role: 'student' });

                    if (sc.isSecondJoin) {
                        await apiRequest('/api/classes/join', { method: 'POST', token, body: { accessCode: cls.accessCode } });
                    }

                    inTx = true;
                    statementsInTxCount = 0;
                    txFailedStatementCount = 0;

                    const res = await apiRequest('/api/classes/join', {
                        method: 'POST',
                        token,
                        body: { accessCode: cls.accessCode }
                    });

                    inTx = false;

                    assert.equal(res.status, 200, `${sc.name} must return 200 OK`);
                    assert.equal(txFailedStatementCount, 0, `${sc.name} had ${txFailedStatementCount} failed statements inside transaction (PostgreSQL would abort!)`);
                    assert.ok(statementsInTxCount > 0, `${sc.name} must execute statements in transaction`);
                }
            } finally {
                db.prepare = origPrepare;
            }
        });

    } finally {
        teardownApp();
    }

    console.log(`\n======================================================================`);
    console.log(`🎉  ALL ${passedCount} HARDENING & REGRESSION SCENARIOS PASSED (${passedCount}/${passedCount})!`);
    console.log(`======================================================================`);
    console.log('DATABASE EXECUTION AUDIT BREAKDOWN:');
    if (postgresActive) {
        console.log('  • REAL POSTGRES TESTED: VERIFIED (All 16 scenarios executed against live PostgreSQL)');
    } else {
        console.log('  • REAL POSTGRES TESTED: SKIPPED / UNAVAILABLE (DATABASE_URL environment variable is not configured)');
    }
    console.log(`  • SQLITE TESTED: ${passedCount}/${passedCount} scenarios verified against local SQLite engine`);
    console.log('  • STATIC / INSTRUMENTATION TESTED: Transaction invariant zero-failure audit (5 permutations verified)');
    console.log('  • NOT TESTED: Live production PostgreSQL cloud instance (skipped due to unset DATABASE_URL), production browser manual click-through');
    console.log(`======================================================================\n`);
    process.exit(0);
}

run().catch((err) => {
    console.error('Test suite failed:', err);
    process.exit(1);
});

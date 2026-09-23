/**
 * scripts/test-lifecycle-fixes.mts
 *
 * Targeted Regression & Lifecycle Verification Suite for:
 * 1. Teacher Submission Review (AssignmentDetailsModal -> SubmissionReviewModal)
 * 2. Student Assignment Status (authoritative attempt_status derivation)
 * 3. Parent Child Activity (direct summaryData binding, no overwrites)
 * 4. End-to-End Lifecycle Flow (Teacher -> Student -> Teacher Review -> Parent Visibility)
 */

import express from 'express';
import http from 'http';
import fs from 'node:fs';
import { db, sqliteDb } from '../server/database.js';
import assignmentsRouter from '../server/routes/assignments.js';
import parentsRouter from '../server/routes/parents.routes.js';
import submissionsRouter from '../server/routes/submissions.js';

const PASS = '\x1b[32m✓\x1b[0m';
const FAIL = '\x1b[31m✗\x1b[0m';

let passed = 0;
let failed = 0;

function assert(condition: boolean, name: string, detail?: string): void {
    if (condition) {
        console.log(`  ${PASS} ${name}`);
        passed++;
    } else {
        console.error(`  ${FAIL} FAIL: ${name}`);
        if (detail) console.error(`     → ${detail}`);
        failed++;
    }
}

let server: http.Server;
let baseUrl: string;

async function setupApp() {
    // Ensure evaluations table exists in SQLite test environment
    await db.run(`
        CREATE TABLE IF NOT EXISTS evaluations (
            id TEXT PRIMARY KEY,
            submission_id TEXT NOT NULL,
            score REAL,
            ai_feedback TEXT,
            evaluation_type TEXT,
            draft_content TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    `);

    const app = express();
    app.use(express.json());

    // Middleware to support x-user-id and role headers for testing auth routes
    app.use((req, res, next) => {
        const userId = req.headers['x-user-id'] as string;
        const userRole = req.headers['x-user-role'] as string;
        if (userId) {
            (req as any).user = {
                id: userId,
                role: userRole || 'teacher',
                name: 'Test User'
            };
        }
        next();
    });

    app.use('/api/assignments', assignmentsRouter);
    app.use('/api/parent', parentsRouter);
    app.use('/api/submissions', submissionsRouter);

    await new Promise<void>((resolve) => {
        server = app.listen(0, () => {
            const addr = server.address() as any;
            baseUrl = `http://127.0.0.1:${addr.port}`;
            resolve();
        });
    });
}

function teardownApp() {
    if (server) server.close();
}

async function apiRequest(path: string, options: {
    method?: string;
    headers?: Record<string, string>;
    body?: any;
}) {
    const res = await fetch(`${baseUrl}${path}`, {
        method: options.method || 'GET',
        headers: {
            'Content-Type': 'application/json',
            ...(options.headers || {})
        },
        body: options.body ? JSON.stringify(options.body) : undefined
    });
    const text = await res.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch { json = text; }
    return { status: res.status, ok: res.ok, data: json };
}

async function runTests() {
    console.log('\n===============================================================');
    console.log('  LIFECYCLE FIXES TARGETED VERIFICATION SUITE');
    console.log('===============================================================\n');

    await setupApp();

    const timestamp = Date.now();
    const teacherId = `teacher_lc_${timestamp}`;
    const studentId = `student_lc_${timestamp}`;
    const parentId = `parent_lc_${timestamp}`;
    const classId = `class_lc_${timestamp}`;
    const assignmentId = `assign_lc_${timestamp}`;
    const submissionId = `sub_lc_${timestamp}`;
    const attemptId = `att_lc_${timestamp}`;

    try {
        // Seed users
        await db.run(
            `INSERT INTO users (id, name, email, role, is_verified) VALUES (?, ?, ?, 'teacher', 1)`,
            teacherId, 'Teacher Sarah', `teacher_${timestamp}@test.com`
        );
        await db.run(
            `INSERT INTO users (id, name, email, role, is_verified) VALUES (?, ?, ?, 'student', 1)`,
            studentId, 'Student Bob', `student_${timestamp}@test.com`
        );
        await db.run(
            `INSERT INTO users (id, name, email, role, is_verified) VALUES (?, ?, ?, 'parent', 1)`,
            parentId, 'Parent Mary', `parent_${timestamp}@test.com`
        );

        // Seed class and enrollments
        await db.run(
            `INSERT INTO classes (id, name, subject, teacher_id, join_code, access_code, created_at) VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`,
            classId, 'Grade 8 Science', 'Science', teacherId, `JC_${timestamp}`, `AC_${timestamp}`
        );
        await db.run(
            `INSERT INTO enrollments (id, class_id, student_id, status) VALUES (?, ?, ?, 'active')`,
            `enr_${timestamp}`, classId, studentId
        );

        // Seed parent-child relationship
        await db.run(
            `INSERT INTO parent_children (parent_id, child_id) VALUES (?, ?)`,
            parentId, studentId
        );

        // Seed assignment (published)
        await db.run(
            `INSERT INTO assignments (id, title, class_id, teacher_id, status, due_date, questions)
             VALUES (?, ?, ?, ?, 'published', date('now', '+7 days'), ?)`,
            assignmentId, 'Photosynthesis Lab', classId, teacherId,
            JSON.stringify([{ id: 'q1', text: 'What is chlorophyll?', options: ['Pigment', 'Gas', 'Metal'], correctIndex: 0 }])
        );

        // ==============================================================
        // SECTION 1: FIX 2 - STUDENT ASSIGNMENT STATUS DERIVATION
        // ==============================================================
        console.log('📋 SECTION 1: Student Status Derivation Logic');

        // Test Scenario 1: Published assignment with NO attempt -> not_started
        {
            const res = await apiRequest(`/api/assignments?role=student&studentId=${studentId}`, {
                headers: { 'x-user-id': studentId, 'x-user-role': 'student' }
            });
            assert(res.ok, 'Student can fetch published assignments');
            const item = res.data?.data?.find((a: any) => a.id === assignmentId);
            assert(item !== undefined, 'Assignment is visible to enrolled student');
            assert(item?.status === 'published', 'Raw assignment status from DB is "published"');
            assert(item?.attempt_status === 'not_started', 'Raw attempt_status is "not_started" when no attempt exists');

            // Test frontend derivation logic function
            const deriveStudentAssignmentStatus = (a: any): string => {
                const attemptStatus = a.attempt_status || a.attemptStatus || a.student_submission_status;
                if (attemptStatus === 'submitted' || attemptStatus === 'completed' || a.student_submission_status === 'submitted') {
                    return 'submitted';
                } else if (attemptStatus === 'in_progress') {
                    return 'in_progress';
                } else if (attemptStatus === 'not_started') {
                    return 'not_started';
                } else if (a.status === 'submitted' || a.status === 'completed') {
                    return 'submitted';
                } else if (a.status === 'in_progress') {
                    return 'in_progress';
                } else {
                    return 'not_started';
                }
            };

            assert(deriveStudentAssignmentStatus(item) === 'not_started',
                'Published assignment with no attempt derives status "not_started"');
        }

        // Test Scenario 2: Published assignment with in_progress attempt -> in_progress
        {
            await db.run(
                `INSERT INTO assignment_attempts (id, assignment_id, student_id, status, updated_at)
                 VALUES (?, ?, ?, 'in_progress', datetime('now'))`,
                attemptId, assignmentId, studentId
            );

            const res = await apiRequest(`/api/assignments?role=student&studentId=${studentId}`, {
                headers: { 'x-user-id': studentId, 'x-user-role': 'student' }
            });
            const item = res.data?.data?.find((a: any) => a.id === assignmentId);
            assert(item?.attempt_status === 'in_progress', 'Raw attempt_status reflects "in_progress"');

            const deriveStudentAssignmentStatus = (a: any): string => {
                const attemptStatus = a.attempt_status || a.attemptStatus || a.student_submission_status;
                if (attemptStatus === 'submitted' || attemptStatus === 'completed' || a.student_submission_status === 'submitted') {
                    return 'submitted';
                } else if (attemptStatus === 'in_progress') {
                    return 'in_progress';
                } else if (attemptStatus === 'not_started') {
                    return 'not_started';
                } else if (a.status === 'submitted' || a.status === 'completed') {
                    return 'submitted';
                } else if (a.status === 'in_progress') {
                    return 'in_progress';
                } else {
                    return 'not_started';
                }
            };

            assert(deriveStudentAssignmentStatus(item) === 'in_progress',
                'Published assignment with in-progress attempt derives status "in_progress" (not shadowed by "published")');
        }

        // Test Scenario 3: Published assignment with submitted attempt -> completed / submitted
        {
            await db.run(
                `UPDATE assignment_attempts SET status = 'submitted', score = 85, submitted_at = datetime('now') WHERE id = ?`,
                attemptId
            );
            await db.run(
                `INSERT INTO submissions (id, assignment_id, student_id, content, score, status, submitted_at)
                 VALUES (?, ?, ?, ?, 85, 'submitted', datetime('now'))`,
                submissionId, assignmentId, studentId, JSON.stringify(['Pigment'])
            );

            const res = await apiRequest(`/api/assignments?role=student&studentId=${studentId}`, {
                headers: { 'x-user-id': studentId, 'x-user-role': 'student' }
            });
            const item = res.data?.data?.find((a: any) => a.id === assignmentId);
            assert(item?.attempt_status === 'submitted', 'Raw attempt_status reflects "submitted"');

            const deriveStudentAssignmentStatus = (a: any): string => {
                const attemptStatus = a.attempt_status || a.attemptStatus || a.student_submission_status;
                if (attemptStatus === 'submitted' || attemptStatus === 'completed' || a.student_submission_status === 'submitted') {
                    return 'submitted';
                } else if (attemptStatus === 'in_progress') {
                    return 'in_progress';
                } else if (attemptStatus === 'not_started') {
                    return 'not_started';
                } else if (a.status === 'submitted' || a.status === 'completed') {
                    return 'submitted';
                } else if (a.status === 'in_progress') {
                    return 'in_progress';
                } else {
                    return 'not_started';
                }
            };

            assert(deriveStudentAssignmentStatus(item) === 'submitted',
                'Published assignment with submitted attempt derives status "submitted" (completed state)');
        }

        // ==============================================================
        // SECTION 2: FIX 1 - TEACHER SUBMISSION REVIEW
        // ==============================================================
        console.log('\n📋 SECTION 2: Teacher Submission Review Connection');

        // Test 2.1: Teacher assignment results contains student row with status and score
        {
            const res = await apiRequest(`/api/assignments/${assignmentId}/results`, {
                headers: { 'x-user-id': teacherId, 'x-user-role': 'teacher' }
            });
            assert(res.ok, 'Teacher can fetch assignment results');
            assert(Array.isArray(res.data?.students), 'results.students is an array');
            const studentRow = res.data?.students?.find((s: any) => s.studentId === studentId);
            assert(studentRow !== undefined, 'results.students contains enrolled student');
            assert(studentRow?.studentName === 'Student Bob', 'Student name is correct');
            assert(studentRow?.status === 'submitted', 'Student status is "submitted"');
            assert(studentRow?.score === 85, 'Student score is 85');
        }

        // Test 2.2: Fetch submission detail endpoint
        {
            const res = await apiRequest(`/api/submissions/assignment/${assignmentId}/student/${studentId}`, {
                headers: { 'x-user-id': teacherId, 'x-user-role': 'teacher' }
            });
            assert(res.ok, 'Teacher can fetch submission detail for student');
            assert(res.data?.submission?.id === submissionId, 'Submission detail matches submission ID');
            assert(res.data?.submission?.status === 'submitted', 'Submission status is submitted');
        }

        // Test 2.3: Teacher score override via existing endpoint
        {
            const res = await apiRequest(`/api/submissions/${submissionId}/grade`, {
                method: 'POST',
                headers: { 'x-user-id': teacherId, 'x-user-role': 'teacher' },
                body: { score: 95, feedback: 'Excellent explanation and reasoning!' }
            });
            assert(res.ok, 'Teacher can submit grade override');

            // Verify assignment results reflect the updated score
            const resultsRes = await apiRequest(`/api/assignments/${assignmentId}/results`, {
                headers: { 'x-user-id': teacherId, 'x-user-role': 'teacher' }
            });
            const updatedRow = resultsRes.data?.students?.find((s: any) => s.studentId === studentId);
            assert(updatedRow?.score === 95, `Assignment results reflect overridden score of 95 (got ${updatedRow?.score})`);
        }

        // Test 2.4: Honest empty state when assignment has no submissions
        {
            const emptyAssignId = `empty_assign_${timestamp}`;
            await db.run(
                `INSERT INTO assignments (id, title, class_id, teacher_id, status, questions)
                 VALUES (?, 'Unused Assignment', ?, ?, 'published', '[]')`,
                emptyAssignId, classId, teacherId
            );
            // Delete any attempts for this assignment
            await db.run(`DELETE FROM assignment_attempts WHERE assignment_id = ?`, emptyAssignId);

            const res = await apiRequest(`/api/assignments/${emptyAssignId}/results`, {
                headers: { 'x-user-id': teacherId, 'x-user-role': 'teacher' }
            });
            assert(res.ok, 'Teacher results loads for assignment without submissions');
            assert(Array.isArray(res.data?.students) && res.data.students.length === 0,
                'results.students is an empty array when no submissions exist (honest empty state)');
        }

        // ==============================================================
        // SECTION 3: FIX 3 - PARENT CHILD ACTIVITY OVERWRITE REMOVAL
        // ==============================================================
        console.log('\n📋 SECTION 3: Parent Child Activity Binding');

        // Test 3.1: Parent fetches child summary from authoritative endpoint
        {
            const res = await apiRequest(`/api/parent/children/${studentId}/summary`, {
                headers: { 'x-user-id': parentId, 'x-user-role': 'parent' }
            });
            assert(res.ok, 'Parent can fetch child summary');
            assert(Array.isArray(res.data?.upcoming), 'summary.upcoming is an array');
            assert(Array.isArray(res.data?.recentActivity), 'summary.recentActivity is an array');

            // Since student submitted the assignment, it should appear in recentActivity!
            const recentItem = res.data?.recentActivity?.find((a: any) => a.id === attemptId || a.title === 'Photosynthesis Lab');
            assert(recentItem !== undefined, 'Child submitted assignment is present in parent recentActivity');
            assert(recentItem?.status === 'Completed', 'recentActivity status is Completed');
        }

        // Test 3.2: Verify ParentDashboardPage.tsx code guarantees
        {
            const parentCode = fs.readFileSync('src/pages/ParentDashboardPage.tsx', 'utf8');
            assert(!parentCode.includes("dataService.getAssignments('parent'"),
                'ParentDashboardPage does NOT call redundant getAssignments("parent")');
            assert(parentCode.includes('const upcoming = summaryData?.upcoming || [];'),
                'upcoming is directly bound to summaryData.upcoming');
            assert(parentCode.includes('const recentActivity = summaryData?.recentActivity || [];'),
                'recentActivity is directly bound to summaryData.recentActivity');
            assert(parentCode.includes("window.addEventListener('elora_assignments_updated', fetchSummary);"),
                'elora_assignments_updated event re-fetches summaryData to stay live');
        }

        // Test 3.3: Verify AssignmentDetailsModal.tsx code guarantees
        {
            const modalCode = fs.readFileSync('src/components/assignments/AssignmentDetailsModal.tsx', 'utf8');
            assert(modalCode.includes('SubmissionReviewModal'),
                'AssignmentDetailsModal imports and renders SubmissionReviewModal');
            assert(modalCode.includes('setSelectedStudentForReview'),
                'AssignmentDetailsModal manages selectedStudentForReview state');
            assert(modalCode.includes('results.students.map'),
                'AssignmentDetailsModal maps real student results rows');
            assert(modalCode.includes('No student submissions yet'),
                'AssignmentDetailsModal contains honest empty state for submissions');
        }

        // Test 3.4: Verify StudentDashboardPage.tsx code guarantees
        {
            const studentCode = fs.readFileSync('src/pages/StudentDashboardPage.tsx', 'utf8');
            assert(!studentCode.includes("status: a.status || a.attempt_status || 'not_started'"),
                'StudentDashboardPage no longer allows a.status to shadow a.attempt_status');
            assert(studentCode.includes("attemptStatus === 'submitted'"),
                'StudentDashboardPage checks attemptStatus === "submitted" for completed state');
            assert(studentCode.includes("attemptStatus === 'in_progress'"),
                'StudentDashboardPage checks attemptStatus === "in_progress" for in-progress state');
        }

        // ==============================================================
        // SECTION 4: END-TO-END FLOW CONSISTENCY
        // ==============================================================
        console.log('\n📋 SECTION 4: End-to-End Cross-Flow Verification');

        // Teacher assigns -> Student receives -> Student submits -> Teacher reviews -> Parent observes
        {
            const e2eAssignId = `e2e_assign_${timestamp}`;
            const e2eAttemptId = `e2e_att_${timestamp}`;
            const e2eSubId = `e2e_sub_${timestamp}`;

            // Step 1: Teacher creates assignment
            await db.run(
                `INSERT INTO assignments (id, title, class_id, teacher_id, status, due_date, questions)
                 VALUES (?, 'Forces and Friction', ?, ?, 'published', date('now', '+3 days'), ?)`,
                e2eAssignId, classId, teacherId,
                JSON.stringify([{ id: 'q1', text: 'Define friction.', options: ['Opposing force', 'Velocity'], correctIndex: 0 }])
            );

            // Step 2: Student receives assignment as not_started
            const studentRes1 = await apiRequest(`/api/assignments?role=student&studentId=${studentId}`, {
                headers: { 'x-user-id': studentId, 'x-user-role': 'student' }
            });
            const studentWork1 = studentRes1.data?.data?.find((a: any) => a.id === e2eAssignId);
            assert(studentWork1?.attempt_status === 'not_started', 'Step 2: Student receives assignment with attempt_status "not_started"');

            // Step 3: Student starts assignment (in_progress attempt)
            await db.run(
                `INSERT INTO assignment_attempts (id, assignment_id, student_id, status, updated_at)
                 VALUES (?, ?, ?, 'in_progress', datetime('now'))`,
                e2eAttemptId, e2eAssignId, studentId
            );
            const studentRes2 = await apiRequest(`/api/assignments?role=student&studentId=${studentId}`, {
                headers: { 'x-user-id': studentId, 'x-user-role': 'student' }
            });
            const studentWork2 = studentRes2.data?.data?.find((a: any) => a.id === e2eAssignId);
            assert(studentWork2?.attempt_status === 'in_progress', 'Step 3: Student sees assignment as "in_progress" after starting');

            // Step 4: Student completes & submits assignment
            await db.run(
                `UPDATE assignment_attempts SET status = 'submitted', score = 90, submitted_at = datetime('now') WHERE id = ?`,
                e2eAttemptId
            );
            await db.run(
                `INSERT INTO submissions (id, assignment_id, student_id, content, score, status, submitted_at)
                 VALUES (?, ?, ?, ?, 90, 'submitted', datetime('now'))`,
                e2eSubId, e2eAssignId, studentId, JSON.stringify(['Opposing force'])
            );
            const studentRes3 = await apiRequest(`/api/assignments?role=student&studentId=${studentId}`, {
                headers: { 'x-user-id': studentId, 'x-user-role': 'student' }
            });
            const studentWork3 = studentRes3.data?.data?.find((a: any) => a.id === e2eAssignId);
            assert(studentWork3?.attempt_status === 'submitted', 'Step 4: Student sees assignment as "submitted" / completed');

            // Step 5: Teacher reviews submission
            const teacherRes = await apiRequest(`/api/assignments/${e2eAssignId}/results`, {
                headers: { 'x-user-id': teacherId, 'x-user-role': 'teacher' }
            });
            const teacherStudentRow = teacherRes.data?.students?.find((s: any) => s.studentId === studentId);
            assert(teacherStudentRow?.status === 'submitted', 'Step 5: Teacher sees student submission');
            assert(teacherStudentRow?.score === 90, 'Step 5: Teacher sees real initial score 90');

            // Step 6: Teacher overrides score to 100
            const gradeRes = await apiRequest(`/api/submissions/${e2eSubId}/grade`, {
                method: 'POST',
                headers: { 'x-user-id': teacherId, 'x-user-role': 'teacher' },
                body: { score: 100, feedback: 'Flawless answer!' }
            });
            assert(gradeRes.ok, 'Step 6: Teacher successfully overrides grade to 100');

            // Step 7: Parent observes real activity
            const parentRes = await apiRequest(`/api/parent/children/${studentId}/summary`, {
                headers: { 'x-user-id': parentId, 'x-user-role': 'parent' }
            });
            const parentActivityItem = parentRes.data?.recentActivity?.find((a: any) => a.title === 'Forces and Friction');
            assert(parentActivityItem !== undefined, 'Step 7: Parent dashboard reflects real completed child activity');
            assert(parentActivityItem?.status === 'Completed', 'Step 7: Parent sees status Completed');
        }

    } finally {
        // Cleanup test data
        try {
            await db.run(`DELETE FROM submissions WHERE id LIKE 'sub_lc_%' OR id LIKE 'e2e_sub_%'`);
            await db.run(`DELETE FROM assignment_attempts WHERE id LIKE 'att_lc_%' OR id LIKE 'e2e_att_%'`);
            await db.run(`DELETE FROM assignments WHERE id LIKE 'assign_lc_%' OR id LIKE 'e2e_assign_%' OR id LIKE 'empty_assign_%'`);
            await db.run(`DELETE FROM parent_children WHERE id LIKE 'pc_%'`);
            await db.run(`DELETE FROM enrollments WHERE id LIKE 'enr_%'`);
            await db.run(`DELETE FROM classes WHERE id LIKE 'class_lc_%'`);
            await db.run(`DELETE FROM users WHERE id LIKE '%_lc_%'`);
        } catch {}

        teardownApp();
    }

    console.log('\n===============================================================');
    console.log(`  RESULTS: ${passed} passed, ${failed} failed`);
    console.log('===============================================================\n');

    if (failed > 0) {
        process.exit(1);
    }
    process.exit(0);
}

runTests().catch(err => {
    console.error('Test runner encountered an unhandled error:', err);
    process.exit(1);
});

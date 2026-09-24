// scripts/test-classroom-auth-regression.mts
// ─────────────────────────────────────────────────────────────────────────────
// Authoritative regression tests for:
// BUG 1: Co-teacher permissions on assignments in the same classroom
// BUG 2: Student joining classroom with clean role & session resolution
// ─────────────────────────────────────────────────────────────────────────────

import express from 'express';
import http from 'http';
import { db, sqliteDb } from '../server/database.js';
import assignmentsRouter from '../server/routes/assignments.js';
import classesRoutes from '../server/routes/classes.routes.js';
import studentsRoutes from '../server/routes/students.routes.js';

let server: http.Server;
let baseUrl: string;

async function setupTestApp() {
    const app = express();
    app.use(express.json());

    // Route mounts
    app.use('/api/assignments', assignmentsRouter);
    app.use('/api/classes', classesRoutes);
    app.use('/api/student', studentsRoutes);

    await new Promise<void>((resolve) => {
        server = app.listen(0, () => {
            const addr = server.address() as any;
            baseUrl = `http://127.0.0.1:${addr.port}`;
            resolve();
        });
    });
}

function cleanupTestApp() {
    if (server) {
        server.close();
    }
}

async function request(path: string, options: {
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
    try {
        json = JSON.parse(text);
    } catch {
        json = text;
    }
    return { status: res.status, data: json };
}

async function runTests() {
    console.log('\n==================================================');
    console.log('STARTING CLASSROOM AUTHORIZATION REGRESSION TESTS');
    console.log('==================================================\n');

    await setupTestApp();

    try {
        const teacherA = `teacher_reg_a_${Date.now()}`;
        const teacherB = `teacher_reg_b_${Date.now()}`;
        const teacherC = `teacher_reg_c_${Date.now()}`;
        const student1 = `student_reg_1_${Date.now()}`;
        const class1 = `class_reg_1_${Date.now()}`;
        const assignment1 = `asg_reg_1_${Date.now()}`;
        const joinCode1 = `REG${Math.floor(1000 + Math.random() * 9000)}-${Date.now().toString(36).toUpperCase().substring(0, 4)}`;

        // 1. Seed database users and class
        await db.prepare(`
            INSERT INTO users (id, name, email, role) VALUES 
            (?, 'Teacher Alice', ?, 'teacher'),
            (?, 'Teacher Bob', ?, 'teacher'),
            (?, 'Teacher Charlie', ?, 'teacher'),
            (?, 'Student Jordan', ?, 'student')
            ON CONFLICT (id) DO NOTHING
        `).run(
            teacherA, `${teacherA}@elora.test`,
            teacherB, `${teacherB}@elora.test`,
            teacherC, `${teacherC}@elora.test`,
            student1, `${student1}@elora.test`
        );

        // Teacher A creates class 1
        await db.prepare(`
            INSERT INTO classes (id, name, subject, teacher_id, join_code, access_code)
            VALUES (?, 'Biology 101', 'Science', ?, ?, ?)
        `).run(class1, teacherA, joinCode1, joinCode1);

        // Enroll Teacher B as co-teacher in class 1
        await db.prepare(`
            INSERT INTO enrollments (id, class_id, student_id, status, joined_at, enrolled_at)
            VALUES (?, ?, ?, 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        `).run(`enr_${Date.now()}`, class1, teacherB);

        // Teacher A creates Assignment 1 in Class 1
        await db.prepare(`
            INSERT INTO assignments (id, class_id, teacher_id, title, due_date, status, revision)
            VALUES (?, ?, ?, 'Photosynthesis Lab', '2026-12-31', 'published', 1)
        `).run(assignment1, class1, teacherA);

        console.log('✔ Test data seeded successfully.');

        // ── TEST 1: Teacher B (Co-Teacher) can view assignments in Class 1 ──
        console.log('\n[TEST 1] Co-Teacher (Teacher B) lists assignments for Class 1...');
        const listRes = await request(`/api/assignments?classId=${class1}`, {
            headers: {
                'x-user-id': teacherB,
                'x-user-role': 'teacher'
            }
        });
        if (listRes.status !== 200 || !Array.isArray(listRes.data?.data) || listRes.data.data.length === 0) {
            throw new Error(`TEST 1 FAILED: Co-teacher could not list assignments for class. Status: ${listRes.status}, data: ${JSON.stringify(listRes.data)}`);
        }
        const found = listRes.data.data.some((a: any) => a.id === assignment1);
        if (!found) {
            throw new Error(`TEST 1 FAILED: Assignment ${assignment1} created by Teacher A not visible to Teacher B in class.`);
        }
        console.log('✔ PASS: Co-Teacher B successfully sees assignments created by Teacher A in Class 1.');

        // ── TEST 2: Teacher B (Co-Teacher) can view results for Assignment 1 ──
        console.log('\n[TEST 2] Co-Teacher (Teacher B) views assignment results...');
        const resultsRes = await request(`/api/assignments/${assignment1}/results`, {
            headers: {
                'x-user-id': teacherB,
                'x-user-role': 'teacher'
            }
        });
        if (resultsRes.status !== 200 || !resultsRes.data?.success) {
            throw new Error(`TEST 2 FAILED: Co-teacher could not view assignment results. Status: ${resultsRes.status}, data: ${JSON.stringify(resultsRes.data)}`);
        }
        console.log('✔ PASS: Co-Teacher B can view assignment results for Assignment 1.');

        // ── TEST 3: Teacher B (Co-Teacher) can edit Assignment 1 ──
        console.log('\n[TEST 3] Co-Teacher (Teacher B) edits Assignment 1...');
        const updateRes = await request(`/api/assignments/${assignment1}`, {
            method: 'PUT',
            headers: {
                'x-user-id': teacherB,
                'x-user-role': 'teacher'
            },
            body: {
                title: 'Photosynthesis Lab (Updated by Co-Teacher)',
                expectedRevision: 1
            }
        });
        if (updateRes.status !== 200 || !updateRes.data?.success) {
            throw new Error(`TEST 3 FAILED: Co-teacher could not update assignment. Status: ${updateRes.status}, data: ${JSON.stringify(updateRes.data)}`);
        }
        // Verify database state: revision incremented to 2, title updated, teacher_id preserved as teacherA
        const updatedRow = await db.get(`SELECT id, title, revision, teacher_id FROM assignments WHERE id = ?`, assignment1);
        if (updatedRow.title !== 'Photosynthesis Lab (Updated by Co-Teacher)') {
            throw new Error(`TEST 3 FAILED: Title was not updated in DB: ${updatedRow.title}`);
        }
        if (Number(updatedRow.revision) !== 2) {
            throw new Error(`TEST 3 FAILED: Revision did not increment to 2: ${updatedRow.revision}`);
        }
        if (updatedRow.teacher_id !== teacherA) {
            throw new Error(`TEST 3 FAILED: Assignment owner was overwritten! Expected ${teacherA}, got ${updatedRow.teacher_id}`);
        }
        console.log('✔ PASS: Co-Teacher B updated Assignment 1 with revision bump to 2 while preserving Assignment Owner Teacher A.');

        // ── TEST 4: Teacher C (Unrelated Teacher) CANNOT edit Assignment 1 ──
        console.log('\n[TEST 4] Unrelated Teacher (Teacher C) attempts to edit Assignment 1...');
        const unauthorizedEditRes = await request(`/api/assignments/${assignment1}`, {
            method: 'PUT',
            headers: {
                'x-user-id': teacherC,
                'x-user-role': 'teacher'
            },
            body: {
                title: 'Hacked by Teacher C',
                expectedRevision: 2
            }
        });
        if (unauthorizedEditRes.status !== 403) {
            throw new Error(`TEST 4 FAILED: Unrelated teacher was NOT rejected with 403! Got status ${unauthorizedEditRes.status}`);
        }
        console.log('✔ PASS: Unrelated Teacher C correctly rejected with 403 Forbidden.');

        // ── TEST 5: Teacher C (Unrelated Teacher) CANNOT delete Assignment 1 ──
        console.log('\n[TEST 5] Unrelated Teacher (Teacher C) attempts to delete Assignment 1...');
        const unauthorizedDeleteRes = await request(`/api/assignments/${assignment1}`, {
            method: 'DELETE',
            headers: {
                'x-user-id': teacherC,
                'x-user-role': 'teacher'
            }
        });
        if (unauthorizedDeleteRes.status !== 403) {
            throw new Error(`TEST 5 FAILED: Unrelated teacher delete was NOT rejected with 403! Got status ${unauthorizedDeleteRes.status}`);
        }
        console.log('✔ PASS: Unrelated Teacher C delete correctly rejected with 403 Forbidden.');

        // ── TEST 6: Teacher B (Co-Teacher) can delete Assignment 1 ──
        console.log('\n[TEST 6] Co-Teacher (Teacher B) deletes Assignment 1...');
        const deleteRes = await request(`/api/assignments/${assignment1}`, {
            method: 'DELETE',
            headers: {
                'x-user-id': teacherB,
                'x-user-role': 'teacher'
            }
        });
        if (deleteRes.status !== 200 || !deleteRes.data?.success) {
            throw new Error(`TEST 6 FAILED: Co-teacher could not delete assignment. Status: ${deleteRes.status}, data: ${JSON.stringify(deleteRes.data)}`);
        }
        const remaining = await db.get(`SELECT id FROM assignments WHERE id = ?`, assignment1);
        if (remaining) {
            throw new Error(`TEST 6 FAILED: Assignment ${assignment1} still exists in DB after deletion!`);
        }
        console.log('✔ PASS: Co-Teacher B successfully deleted Assignment 1 from database.');

        // ── TEST 7: Student joins class with full join code (no truncation, self-healing) ──
        console.log('\n[TEST 7] Student joins Class 1 via join code REG789-ABC...');
        const joinRes = await request(`/api/classes/join`, {
            method: 'POST',
            headers: {
                'x-user-id': student1,
                'x-user-role': 'student'
            },
            body: {
                accessCode: joinCode1
            }
        });
        if (joinRes.status !== 200 || !joinRes.data?.classroom) {
            throw new Error(`TEST 7 FAILED: Student failed to join class. Status: ${joinRes.status}, data: ${JSON.stringify(joinRes.data)}`);
        }
        if (joinRes.data.classroom.id !== class1) {
            throw new Error(`TEST 7 FAILED: Joined wrong class! Expected ${class1}, got ${joinRes.data.classroom.id}`);
        }
        console.log('✔ PASS: Student joined Class 1 with non-truncated join code.');

        // ── TEST 8: Student fetches their classes list ──
        console.log('\n[TEST 8] Student fetches enrolled classes...');
        const studentClassesRes = await request(`/api/student/classes`, {
            headers: {
                'x-user-id': student1,
                'x-user-role': 'student'
            }
        });
        if (studentClassesRes.status !== 200 || !Array.isArray(studentClassesRes.data)) {
            throw new Error(`TEST 8 FAILED: Could not fetch student classes. Status: ${studentClassesRes.status}, data: ${JSON.stringify(studentClassesRes.data)}`);
        }
        const foundClass = studentClassesRes.data.some((c: any) => c.id === class1);
        if (!foundClass) {
            throw new Error(`TEST 8 FAILED: Enrolled class ${class1} not found in student classes list!`);
        }
        console.log('✔ PASS: Class 1 appears in student class list with teacher details.');

        // ── TEST 9: Student re-joins class idempotently ──
        console.log('\n[TEST 9] Student re-joins same class (idempotent test)...');
        const rejoinRes = await request(`/api/classes/join`, {
            method: 'POST',
            headers: {
                'x-user-id': student1,
                'x-user-role': 'student'
            },
            body: {
                accessCode: joinCode1
            }
        });
        if (rejoinRes.status !== 200 || !rejoinRes.data?.classroom) {
            throw new Error(`TEST 9 FAILED: Idempotent re-join failed. Status: ${rejoinRes.status}, data: ${JSON.stringify(rejoinRes.data)}`);
        }
        console.log('✔ PASS: Idempotent re-join succeeded without error.');

        console.log('\n==================================================');
        console.log('ALL 9 CLASSROOM AUTHORIZATION TESTS PASSED! 🎉');
        console.log('==================================================\n');

    } finally {
        cleanupTestApp();
    }
}

runTests().catch((err) => {
    console.error('FATAL TEST RUN ERROR:', err);
    cleanupTestApp();
    process.exit(1);
});

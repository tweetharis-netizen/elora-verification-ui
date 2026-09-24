// scripts/test-assignment-creation-identity-invariants.mts
// ─────────────────────────────────────────────────────────────────────────────
// Authoritative automated verification test battery for the 20 Critical
// Assignment Creation & Persistence Identity Invariants.
// ─────────────────────────────────────────────────────────────────────────────

import assert from 'node:assert';
import express from 'express';
import http from 'http';
import { randomUUID } from 'crypto';
import { db, sqliteDb, withTransaction, initializeDatabase } from '../server/database.js';
import assignmentsRouter from '../server/routes/assignments.js';
import classesRoutes from '../server/routes/classes.routes.js';
import studentsRoutes from '../server/routes/students.routes.js';
import llmRoutes from '../server/routes/llm.routes.js';
import aiRoutes from '../server/routes/ai.routes.js';

let server: http.Server;
let baseUrl: string;

async function setupTestApp() {
    const app = express();
    app.use(express.json());

    // Route mounts
    app.use('/api/assignments', assignmentsRouter);
    app.use('/api/classes', classesRoutes);
    app.use('/api/student', studentsRoutes);
    app.use('/api/llm', llmRoutes);
    app.use('/api/ai', aiRoutes);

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

const ZERO_UUID = '00000000-0000-0000-0000-000000000000';

async function runTestBattery() {
    console.log('===============================================================');
    console.log('  ASSIGNMENT CREATION & PERSISTENCE IDENTITY INVARIANTS SUITE  ');
    console.log('===============================================================\n');

    await initializeDatabase();
    await setupTestApp();

    let passed = 0;
    let failed = 0;

    async function runTest(num: number, title: string, fn: () => Promise<void>) {
        try {
            console.log(`[TEST ${num}] ${title}...`);
            await fn();
            console.log(`  ✅ PASS: Test ${num} passed.\n`);
            passed++;
        } catch (err: any) {
            console.error(`  ❌ FAIL: Test ${num} failed: ${err.message}\n`);
            failed++;
        }
    }

    // Deterministic LLM response mock for offline Studio generation tests
    (global as any).__mockLlmRouter = async (opts: any) => {
        const title = opts.messages?.[opts.messages.length - 1]?.content?.includes('quiz')
            ? 'Classroom Direct Generation'
            : 'Studio Generated Genetics';
        const content = JSON.stringify({
            title,
            description: 'Automated generated content for testing',
            questions: [{ id: 'q_gen_1', questionText: 'Generated question text?' }]
        });
        if (opts.onChunk) {
            opts.onChunk(content);
        }
        return {
            role: 'assistant',
            content,
            provider: 'mock-provider',
            model: 'mock-model'
        };
    };

    try {
        // Setup base entities
        const teacher1 = randomUUID();
        const teacherCo = randomUUID();
        const teacherOther = randomUUID();
        const student1 = randomUUID();
        const classA = `class_${Date.now()}_a`;
        const classB = `class_${Date.now()}_b`;

        // Insert test users into DB
        await db.prepare(`
            INSERT INTO users (id, name, email, role) VALUES
            (?, 'Teacher Alice', ?, 'teacher'),
            (?, 'Teacher Bob (Co-Teacher)', ?, 'teacher'),
            (?, 'Teacher Charlie (Cross-Class)', ?, 'teacher'),
            (?, 'Student Sam', ?, 'student')
            ON CONFLICT (id) DO NOTHING
        `).run(
            teacher1, `alice_${teacher1.slice(0, 6)}@elora.test`,
            teacherCo, `bob_${teacherCo.slice(0, 6)}@elora.test`,
            teacherOther, `charlie_${teacherOther.slice(0, 6)}@elora.test`,
            student1, `sam_${student1.slice(0, 6)}@elora.test`
        );

        // Teacher 1 creates Class A
        const joinCodeA = `JCA${Math.floor(1000 + Math.random() * 9000)}`;
        await db.prepare(`
            INSERT INTO classes (id, name, subject, teacher_id, join_code, access_code)
            VALUES (?, 'Biology Class A', 'Science', ?, ?, ?)
        `).run(classA, teacher1, joinCodeA, joinCodeA);

        // Teacher Other creates Class B
        const joinCodeB = `JCB${Math.floor(1000 + Math.random() * 9000)}`;
        await db.prepare(`
            INSERT INTO classes (id, name, subject, teacher_id, join_code, access_code)
            VALUES (?, 'Physics Class B', 'Science', ?, ?, ?)
        `).run(classB, teacherOther, joinCodeB, joinCodeB);

        // Enroll Teacher Co as active co-teacher in Class A
        await db.prepare(`
            INSERT INTO enrollments (id, class_id, student_id, status, joined_at, enrolled_at)
            VALUES (?, ?, ?, 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        `).run(`enr_${Date.now()}_co`, classA, teacherCo);

        let createdAssignment1Id = '';

        // ── 1. Authenticated teacher creates classroom assignment
        await runTest(1, 'Authenticated teacher creates classroom assignment -> teacher_id === authenticatedTeacherId', async () => {
            const res = await request('/api/assignments', {
                method: 'POST',
                headers: { 'x-user-id': teacher1 },
                body: {
                    title: 'Cell Biology Lab 1',
                    class_id: classA,
                    questions: [{ id: 'q1', questionText: 'What is mitochondria?' }]
                }
            });
            assert.strictEqual(res.status, 201, `Expected 201, got ${res.status}: ${JSON.stringify(res.data)}`);
            createdAssignment1Id = res.data?.id || res.data?.data?.id;
            assert.ok(createdAssignment1Id, 'Created assignment must have an ID');

            const row = await db.get(`SELECT * FROM assignments WHERE id = ?`, createdAssignment1Id);
            assert.ok(row, 'Assignment row must exist in DB');
            assert.strictEqual(row.teacher_id, teacher1, `assignment.teacher_id must equal authenticated teacher ID (${teacher1})`);
        });

        // ── 2. Assert: assignment.teacher_id !== zero UUID
        await runTest(2, 'Persisted assignment.teacher_id is NOT the zero UUID', async () => {
            const row = await db.get(`SELECT teacher_id FROM assignments WHERE id = ?`, createdAssignment1Id);
            assert.notStrictEqual(row.teacher_id, ZERO_UUID, 'teacher_id must NOT be the zero UUID sentinel');
            assert.strictEqual(row.teacher_id, teacher1, 'teacher_id must match real authenticated teacher');
        });

        // ── 3. Assert: assignment.class_id === selectedClassId
        await runTest(3, 'Persisted assignment.class_id === selectedClassId', async () => {
            const row = await db.get(`SELECT class_id FROM assignments WHERE id = ?`, createdAssignment1Id);
            assert.strictEqual(row.class_id, classA, `class_id must match selected class ID (${classA})`);
        });

        // ── 4. Authenticated teacher creates through Assignment Studio / AI
        let studioAssignmentId = '';
        await runTest(4, 'Authenticated teacher creates through Assignment Studio persistence -> preserves identity & class', async () => {
            // Test persistence through /api/llm/assignment_studio
            const res = await request('/api/llm/assignment_studio', {
                method: 'POST',
                headers: { 'x-user-id': teacher1 },
                body: {
                    messages: [{ role: 'user', content: 'Generate a biology test' }],
                    role: 'teacher',
                    assignmentMode: 'standard',
                    classId: classA,
                    title: 'Studio Generated Genetics'
                }
            });
            // Should succeed and return assistant response with assignment object
            assert.strictEqual(res.status, 200, `Expected 200, got ${res.status}: ${JSON.stringify(res.data)}`);
            studioAssignmentId = res.data?.assignment?.id;
            assert.ok(studioAssignmentId, 'Studio assignment must be returned and saved');

            const studioRow = await db.get(`SELECT * FROM assignments WHERE id = ?`, studioAssignmentId);
            assert.ok(studioRow, 'Studio assignment row must exist in DB');
            assert.strictEqual(studioRow.teacher_id, teacher1, 'Studio assignment teacher_id must be authenticated teacher');
            assert.notStrictEqual(studioRow.teacher_id, ZERO_UUID, 'Studio assignment teacher_id cannot be zero UUID');
            assert.strictEqual(studioRow.class_id, classA, 'Studio assignment class_id must be classA');
        });

        // ── 5. Classroom -> Create Assignment -> Generate
        await runTest(5, 'Classroom context preserved into Assignment Studio generation payload', async () => {
            // Verify that passing targetClassId in context or body persists to exact class
            const res = await request('/api/llm/assignment_studio', {
                method: 'POST',
                headers: { 'x-user-id': teacher1 },
                body: {
                    messages: [{ role: 'user', content: 'Create quiz for class' }],
                    role: 'teacher',
                    assignmentMode: 'standard',
                    targetClassId: classA,
                    contextMeta: { selectedClassId: classA },
                    title: 'Classroom Direct Generation'
                }
            });
            assert.strictEqual(res.status, 200);
            const genId = res.data?.assignment?.id;
            const genRow = await db.get(`SELECT * FROM assignments WHERE id = ?`, genId);
            assert.strictEqual(genRow.teacher_id, teacher1);
            assert.strictEqual(genRow.class_id, classA);
        });

        // ── 6. Documents -> Create Assignment -> select/enter class
        await runTest(6, 'Documents -> Create Assignment with selected class creates with correct class_id', async () => {
            const res = await request('/api/assignments', {
                method: 'POST',
                headers: { 'x-user-id': teacher1 },
                body: {
                    title: 'Docs Imported Assignment',
                    classId: classA,
                    questions: [{ id: 'qd1', questionText: 'Question from document' }]
                }
            });
            assert.strictEqual(res.status, 201);
            const docAsgId = res.data?.id || res.data?.data?.id;
            const docRow = await db.get(`SELECT class_id, teacher_id FROM assignments WHERE id = ?`, docAsgId);
            assert.strictEqual(docRow.class_id, classA);
            assert.strictEqual(docRow.teacher_id, teacher1);
        });

        // ── 7. Save Draft preserves teacher_id and class_id
        await runTest(7, 'Save Draft (PUT /api/assignments/:id) preserves teacher_id and class_id', async () => {
            const updateRes = await request(`/api/assignments/${createdAssignment1Id}`, {
                method: 'PUT',
                headers: { 'x-user-id': teacher1 },
                body: {
                    title: 'Cell Biology Lab 1 (Draft Updated)',
                    status: 'draft',
                    expectedRevision: 1
                }
            });
            assert.strictEqual(updateRes.status, 200, `Expected 200, got ${updateRes.status}`);
            const updatedRow = await db.get(`SELECT * FROM assignments WHERE id = ?`, createdAssignment1Id);
            assert.strictEqual(updatedRow.teacher_id, teacher1, 'teacher_id must not be overwritten');
            assert.strictEqual(updatedRow.class_id, classA, 'class_id must not be overwritten');
            assert.strictEqual(updatedRow.status, 'draft');
            assert.strictEqual(updatedRow.revision, 2);
        });

        // ── 8. Publish preserves teacher_id and class_id
        await runTest(8, 'Publish preserves teacher_id and class_id', async () => {
            const pubRes = await request(`/api/assignments/${createdAssignment1Id}`, {
                method: 'PUT',
                headers: { 'x-user-id': teacher1 },
                body: {
                    title: 'Cell Biology Lab 1 (Published)',
                    status: 'published',
                    expectedRevision: 2
                }
            });
            assert.strictEqual(pubRes.status, 200, `Expected 200, got ${pubRes.status}`);
            const pubRow = await db.get(`SELECT * FROM assignments WHERE id = ?`, createdAssignment1Id);
            assert.strictEqual(pubRow.teacher_id, teacher1);
            assert.strictEqual(pubRow.class_id, classA);
            assert.strictEqual(pubRow.status, 'published');
            assert.strictEqual(pubRow.revision, 3);
        });

        // ── 9. Edit Published preserves teacher_id and class_id
        await runTest(9, 'Edit Published preserves teacher_id and class_id', async () => {
            const editRes = await request(`/api/assignments/${createdAssignment1Id}`, {
                method: 'PUT',
                headers: { 'x-user-id': teacher1 },
                body: {
                    title: 'Cell Biology Lab 1 (Edited Published)',
                    description: 'New instructions for lab',
                    expectedRevision: 3
                }
            });
            assert.strictEqual(editRes.status, 200, `Expected 200, got ${editRes.status}`);
            const editRow = await db.get(`SELECT * FROM assignments WHERE id = ?`, createdAssignment1Id);
            assert.strictEqual(editRow.teacher_id, teacher1);
            assert.strictEqual(editRow.class_id, classA);
            assert.strictEqual(editRow.description, 'New instructions for lab');
            assert.strictEqual(editRow.revision, 4);
        });

        // ── 10. Same-class co-teacher can edit
        await runTest(10, 'Same-class co-teacher (Teacher Bob) can edit Assignment 1', async () => {
            const coEditRes = await request(`/api/assignments/${createdAssignment1Id}`, {
                method: 'PUT',
                headers: { 'x-user-id': teacherCo },
                body: {
                    title: 'Cell Biology Lab 1 (Co-Teacher Edit)',
                    expectedRevision: 4
                }
            });
            assert.strictEqual(coEditRes.status, 200, `Co-teacher edit should succeed, got ${coEditRes.status}`);
            const row = await db.get(`SELECT teacher_id, class_id, title FROM assignments WHERE id = ?`, createdAssignment1Id);
            assert.strictEqual(row.teacher_id, teacher1, 'Original creator teacher_id remains teacher1');
            assert.strictEqual(row.class_id, classA);
            assert.strictEqual(row.title, 'Cell Biology Lab 1 (Co-Teacher Edit)');
        });

        // ── 11. Same-class co-teacher can delete
        await runTest(11, 'Same-class co-teacher (Teacher Bob) can delete assignment in Class A', async () => {
            // Create a specific assignment for co-teacher deletion test
            const toDeleteId = `asg_del_test_${Date.now()}`;
            await db.prepare(`
                INSERT INTO assignments (id, class_id, teacher_id, title, due_date, status, revision)
                VALUES (?, ?, ?, 'Temporary Lab', '2026-12-31', 'published', 1)
            `).run(toDeleteId, classA, teacher1);

            const delRes = await request(`/api/assignments/${toDeleteId}`, {
                method: 'DELETE',
                headers: { 'x-user-id': teacherCo }
            });
            assert.strictEqual(delRes.status, 200, `Expected 200, got ${delRes.status}: ${JSON.stringify(delRes.data)}`);

            const remaining = await db.get(`SELECT id FROM assignments WHERE id = ?`, toDeleteId);
            assert.strictEqual(remaining, undefined, 'Assignment must be completely deleted from DB');
        });

        // ── 12. Cross-class teacher cannot edit
        await runTest(12, 'Cross-class teacher (Teacher Charlie) CANNOT edit Assignment 1 (403)', async () => {
            const crossEditRes = await request(`/api/assignments/${createdAssignment1Id}`, {
                method: 'PUT',
                headers: { 'x-user-id': teacherOther },
                body: {
                    title: 'Malicious Overwrite',
                    expectedRevision: 5
                }
            });
            assert.strictEqual(crossEditRes.status, 403, `Cross-class teacher must be denied with 403, got ${crossEditRes.status}`);
        });

        // ── 13. Cross-class teacher cannot delete
        await runTest(13, 'Cross-class teacher (Teacher Charlie) CANNOT delete Assignment 1 (403)', async () => {
            const crossDelRes = await request(`/api/assignments/${createdAssignment1Id}`, {
                method: 'DELETE',
                headers: { 'x-user-id': teacherOther }
            });
            assert.strictEqual(crossDelRes.status, 403, `Cross-class teacher must be denied with 403, got ${crossDelRes.status}`);
            const stillExists = await db.get(`SELECT id FROM assignments WHERE id = ?`, createdAssignment1Id);
            assert.ok(stillExists, 'Assignment must not be deleted by unauthorized teacher');
        });

        // ── 14. Student can join classroom
        await runTest(14, 'Student can join classroom using join code', async () => {
            const joinRes = await request('/api/classes/join', {
                method: 'POST',
                headers: { 'x-user-id': student1, 'x-user-role': 'student' },
                body: { joinCode: joinCodeA, accessCode: joinCodeA }
            });
            assert.strictEqual(joinRes.status, 200, `Expected 200, got ${joinRes.status}: ${JSON.stringify(joinRes.data)}`);
            const enr = await db.get(`SELECT * FROM enrollments WHERE class_id = ? AND student_id = ?`, classA, student1);
            assert.ok(enr, 'Enrollment row must exist for student');
            assert.strictEqual(enr.status, 'active');
        });

        // ── 15. Student session remains isolated from teacher session
        await runTest(15, 'Student cannot edit or delete classroom assignment (isolated role)', async () => {
            const studentEdit = await request(`/api/assignments/${createdAssignment1Id}`, {
                method: 'PUT',
                headers: { 'x-user-id': student1, 'x-user-role': 'student' },
                body: { title: 'Hacked by student', expectedRevision: 5 }
            });
            // Not a teacher or not authorized
            assert.ok(studentEdit.status === 403, `Student edit should be 403, got ${studentEdit.status}`);

            const studentDel = await request(`/api/assignments/${createdAssignment1Id}`, {
                method: 'DELETE',
                headers: { 'x-user-id': student1, 'x-user-role': 'student' }
            });
            assert.strictEqual(studentDel.status, 403, `Student delete should be 403, got ${studentDel.status}`);
        });

        // ── 16. Missing authenticated teacher ID causes creation failure with no DB row
        await runTest(16, 'Missing authenticated teacher ID causes creation failure with NO database row', async () => {
            const countBefore = (await db.get(`SELECT COUNT(*) as c FROM assignments`)).c;
            const res = await request('/api/assignments', {
                method: 'POST',
                headers: {}, // No x-user-id or Authorization
                body: {
                    title: 'Unauthenticated Assignment',
                    class_id: classA
                }
            });
            assert.strictEqual(res.status, 401, `Expected 401, got ${res.status}`);
            const countAfter = (await db.get(`SELECT COUNT(*) as c FROM assignments`)).c;
            assert.strictEqual(countAfter, countBefore, 'No row must be inserted into assignments');
        });

        // ── 17. Missing required class_id causes classroom assignment creation failure with no DB row
        await runTest(17, 'Missing required class_id causes creation failure with NO database row (400)', async () => {
            const countBefore = (await db.get(`SELECT COUNT(*) as c FROM assignments`)).c;
            const res = await request('/api/assignments', {
                method: 'POST',
                headers: { 'x-user-id': teacher1 },
                body: {
                    title: 'Missing Class Assignment',
                    isClassroom: true
                    // class_id omitted
                }
            });
            assert.strictEqual(res.status, 400, `Expected 400, got ${res.status}: ${JSON.stringify(res.data)}`);
            const countAfter = (await db.get(`SELECT COUNT(*) as c FROM assignments`)).c;
            assert.strictEqual(countAfter, countBefore, 'No row must be inserted into assignments when class_id is missing');
        });

        // ── 18. Zero UUID cannot be inserted as teacher_id
        await runTest(18, 'Zero UUID cannot be passed as authenticated teacher ID (rejected 401)', async () => {
            const countBefore = (await db.get(`SELECT COUNT(*) as c FROM assignments`)).c;
            const res = await request('/api/assignments', {
                method: 'POST',
                headers: { 'x-user-id': ZERO_UUID },
                body: {
                    title: 'Zero UUID Exploit Assignment',
                    class_id: classA
                }
            });
            assert.strictEqual(res.status, 401, `Expected 401, got ${res.status}`);
            const countAfter = (await db.get(`SELECT COUNT(*) as c FROM assignments`)).c;
            assert.strictEqual(countAfter, countBefore, 'No row must be inserted for zero UUID');
        });

        // ── 19. Existing valid assignments continue to work
        await runTest(19, 'Existing valid assignments can be fetched and listed normally', async () => {
            const fetchRes = await request(`/api/assignments/${createdAssignment1Id}`, {
                headers: { 'x-user-id': teacher1 }
            });
            assert.strictEqual(fetchRes.status, 200);
            assert.strictEqual(fetchRes.data?.id || fetchRes.data?.data?.id, createdAssignment1Id);
        });

        // ── 20. Existing published assignments remain editable and deletable by owner
        await runTest(20, 'Existing published assignments remain editable and deletable by owner', async () => {
            const editRes = await request(`/api/assignments/${createdAssignment1Id}`, {
                method: 'PUT',
                headers: { 'x-user-id': teacher1 },
                body: {
                    title: 'Final Lab Title (Ready for Cleanup)',
                    expectedRevision: 5
                }
            });
            assert.strictEqual(editRes.status, 200);

            const delRes = await request(`/api/assignments/${createdAssignment1Id}`, {
                method: 'DELETE',
                headers: { 'x-user-id': teacher1 }
            });
            assert.strictEqual(delRes.status, 200);

            const row = await db.get(`SELECT id FROM assignments WHERE id = ?`, createdAssignment1Id);
            assert.strictEqual(row, undefined, 'Assignment successfully deleted by owner');
        });

    } finally {
        cleanupTestApp();
    }

    console.log('===============================================================');
    console.log(`TEST BATTERY RESULTS: ${passed} PASSED, ${failed} FAILED (TOTAL 20)`);
    console.log('===============================================================\n');

    if (failed > 0) {
        process.exit(1);
    }
}

runTestBattery().catch((e) => {
    console.error('Fatal test error:', e);
    process.exit(1);
});

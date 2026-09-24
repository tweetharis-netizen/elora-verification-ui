import { sqliteDb } from '../server/database.js';
import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || 'super-secret-dev-key';
import express from 'express';
import http from 'http';
import classesRoutes from '../server/routes/classes.routes.js';
import assignmentsRouter from '../server/routes/assignments.js';
import studentsRoutes from '../server/routes/students.routes.js';

let server: http.Server | null = null;
let API_BASE = 'http://localhost:4000/api';

function generateToken(payload: { id: string; email: string; role: string; name?: string }) {
    return jwt.sign(payload, JWT_SECRET, { expiresIn: '1h' });
}

async function run() {
    console.log('=== RUNNING FULL STUDENT CLASSROOM FLOW TEST ===');

    const app = express();
    app.use(express.json());
    app.use('/api/classes', classesRoutes);
    app.use('/api/assignments', assignmentsRouter);
    app.use('/api/student', studentsRoutes);

    await new Promise<void>((resolve) => {
        server = app.listen(0, '127.0.0.1', () => {
            const addr = server!.address() as any;
            API_BASE = `http://127.0.0.1:${addr.port}/api`;
            resolve();
        });
    });

    try {
        // 1. Setup test teacher and student tokens
    const teacherUser = { id: 'teacher_test_flow', email: 'teacher_flow@elora.com', role: 'teacher', name: 'Dr. Flow' };
    const studentUser = { id: 'student_test_flow', email: 'student_flow@elora.com', role: 'student', name: 'Alex Flow' };
    const strangerUser = { id: 'student_stranger', email: 'stranger@elora.com', role: 'student', name: 'Stranger' };

    // Upsert users in SQLite
    sqliteDb.prepare(`INSERT INTO users (id, name, email, role) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET role = excluded.role`).run(teacherUser.id, teacherUser.name, teacherUser.email, teacherUser.role);
    sqliteDb.prepare(`INSERT INTO users (id, name, email, role) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET role = excluded.role`).run(studentUser.id, studentUser.name, studentUser.email, studentUser.role);
    sqliteDb.prepare(`INSERT INTO users (id, name, email, role) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET role = excluded.role`).run(strangerUser.id, strangerUser.name, strangerUser.email, strangerUser.role);

    const teacherToken = generateToken(teacherUser as any);
    const studentToken = generateToken(studentUser as any);
    const strangerToken = generateToken(strangerUser as any);

    // 2. Teacher creates a class
    console.log('\n1. Teacher creates class...');
    const createClassRes = await fetch(`${API_BASE}/classes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${teacherToken}` },
        body: JSON.stringify({ name: 'Cell Biology 201', subject: 'Biology', scheduleTime: '10:00 AM' }),
    });
    if (!createClassRes.ok) {
        throw new Error(`Teacher createClass failed: ${createClassRes.status} ${await createClassRes.text()}`);
    }
    const createdClass = await createClassRes.json();
    console.log(`✓ Class created: id=${createdClass.id}, accessCode=${createdClass.accessCode}, joinCode=${createdClass.joinCode}`);

    // 3. Teacher creates & publishes an assignment
    console.log('\n2. Teacher creates & publishes an assignment in the class...');
    const assignId = `asg_flow_${Date.now()}`;
    await sqliteDb.prepare(`
        INSERT INTO assignments (id, title, description, subject, class_id, teacher_id, status, questions, reward_xp, created_at, revision)
        VALUES (?, ?, ?, ?, ?, ?, 'published', ?, 100, CURRENT_TIMESTAMP, 1)
    `).run(
        assignId,
        'Photosynthesis Mastery',
        'Demonstrate understanding of light-dependent reactions',
        'Biology',
        createdClass.id,
        teacherUser.id,
        JSON.stringify([
            { id: 'q1', type: 'multiple_choice', prompt: 'Where does light reaction occur?', options: ['Thylakoid', 'Stroma'], correctOptionIndex: 0 }
        ])
    );
    console.log(`✓ Assignment published: id=${assignId}`);

    // 4. Student joins class using accessCode
    console.log('\n3. Student joins class with code...');
    const joinRes = await fetch(`${API_BASE}/classes/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${studentToken}` },
        body: JSON.stringify({ accessCode: createdClass.accessCode }),
    });
    if (!joinRes.ok) {
        throw new Error(`Student join failed: ${joinRes.status} ${await joinRes.text()}`);
    }
    const joinData = await joinRes.json();
    console.log(`✓ Student joined: ${joinData?.classroom?.name}`);

    // 5. Student fetches their classes (/api/classes/mine)
    console.log('\n4. Student fetches their classes (/api/classes/mine)...');
    const myClassesRes = await fetch(`${API_BASE}/classes/mine`, {
        headers: { 'Authorization': `Bearer ${studentToken}` },
    });
    if (!myClassesRes.ok) throw new Error(`Fetch mine failed: ${myClassesRes.status}`);
    const myClasses = await myClassesRes.json();
    const enrolled = myClasses.find((c: any) => c.id === createdClass.id);
    if (!enrolled) throw new Error(`Enrolled class ${createdClass.id} not found in student's classes!`);
    console.log(`✓ Class appears in student list: ${enrolled.name}`);

    // 6. Student fetches class details (/api/classes/:classId)
    console.log('\n5. Student fetches classroom details (/api/classes/:classId)...');
    const classDetailRes = await fetch(`${API_BASE}/classes/${createdClass.id}`, {
        headers: { 'Authorization': `Bearer ${studentToken}` },
    });
    if (!classDetailRes.ok) throw new Error(`Fetch class detail failed: ${classDetailRes.status} ${await classDetailRes.text()}`);
    const classDetail = await classDetailRes.json();
    if (classDetail.id !== createdClass.id) throw new Error(`Mismatch in class detail ID`);
    console.log(`✓ Class details retrieved: ${classDetail.name}, subject=${classDetail.subject}, students=${classDetail.studentsCount}`);

    // 7. Stranger student attempts to fetch class details -> should be 403 Forbidden
    console.log('\n6. Non-enrolled student attempts to fetch class details...');
    const strangerRes = await fetch(`${API_BASE}/classes/${createdClass.id}`, {
        headers: { 'Authorization': `Bearer ${strangerToken}` },
    });
    if (strangerRes.status !== 403) throw new Error(`Expected 403 for non-enrolled student, got: ${strangerRes.status}`);
    console.log(`✓ Authorization check passed: non-enrolled student denied access (403)`);

    // 8. Student fetches assignments (/api/assignments?role=student&classId=...)
    console.log('\n7. Student fetches published assignments...');
    const studentAsgRes = await fetch(`${API_BASE}/assignments?role=student&classId=${createdClass.id}`, {
        headers: { 'Authorization': `Bearer ${studentToken}` },
    });
    if (!studentAsgRes.ok) throw new Error(`Student assignments fetch failed: ${studentAsgRes.status}`);
    const studentAsgData = await studentAsgRes.json();
    console.log('DEBUG studentAsgData:', JSON.stringify(studentAsgData));
    const asgList = studentAsgData.data || studentAsgData;
    const foundAsg = asgList.find((a: any) => a.id === assignId);
    if (!foundAsg) throw new Error(`Published assignment ${assignId} not found in student assignments!`);
    console.log(`✓ Published assignment found: ${foundAsg.title}, status=${foundAsg.attempt_status || foundAsg.status}`);

    // 9. Student submits assignment attempt
    console.log('\n8. Student submits attempt...');
    const attemptId = foundAsg.attempt_id || assignId;
    const submitRes = await fetch(`${API_BASE}/assignments/attempt/${attemptId}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${studentToken}` },
        body: JSON.stringify({
            score: 100,
            results: [{ questionId: 'q1', isCorrect: true, score: 100, studentAnswer: 'Thylakoid' }]
        }),
    });
    if (!submitRes.ok) throw new Error(`Submit attempt failed: ${submitRes.status} ${await submitRes.text()}`);
    const submitResult = await submitRes.json();
    console.log(`✓ Submit result: status=${submitResult.status}, score=${submitResult.score}, xp=${submitResult.awarded_xp}`);

    // 10. Verify submission persisted in assignments query
    console.log('\n9. Verify assignment shows as submitted on subsequent fetch...');
    const postSubmitRes = await fetch(`${API_BASE}/assignments?role=student&classId=${createdClass.id}`, {
        headers: { 'Authorization': `Bearer ${studentToken}` },
    });
    const postSubmitData = await postSubmitRes.json();
    const postAsg = (postSubmitData.data || postSubmitData).find((a: any) => a.id === assignId);
    if (postAsg.attempt_status !== 'submitted' && postAsg.student_submission_status !== 'completed') {
        throw new Error(`Expected assignment attempt_status to be submitted, got ${postAsg.attempt_status}`);
    }
    console.log(`✓ Post-submission status verified: ${postAsg.attempt_status}`);

    console.log('\n=== ALL END-TO-END VERIFICATION CHECKS PASSED SUCCESSFULLY! ===');
    } finally {
        if (server) {
            server.close();
        }
    }
}

run().catch((err) => {
    console.error('\n❌ Test failed:', err);
    process.exit(1);
});

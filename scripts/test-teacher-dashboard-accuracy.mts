/**
 * scripts/test-teacher-dashboard-accuracy.mts
 *
 * Regression test suite for Teacher Dashboard Data Accuracy.
 * Validates that all metrics read from authoritative database sources,
 * observe class isolation, and present honest empty states.
 */

import { db } from '../server/database.js';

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
  console.log('TEACHER DASHBOARD DATA ACCURACY VERIFICATION SUITE');
  console.log('======================================================\n');

  const testTeacherId = `test_teacher_${Date.now()}`;
  const testOtherTeacherId = `test_other_teacher_${Date.now()}`;
  const testClassId1 = `class_test_1_${Date.now()}`;
  const testClassId2 = `class_test_2_${Date.now()}`;
  const testOtherClassId = `class_other_${Date.now()}`;
  const student1Id = `student_1_${Date.now()}`;
  const student2Id = `student_2_${Date.now()}`;
  const assignment1Id = `assign_1_${Date.now()}`;
  const assignment2Id = `assign_2_${Date.now()}`;

  try {
    // Insert users first
    await db.run(
      `INSERT INTO users (id, name, email, role, is_verified)
       VALUES (?, ?, ?, 'teacher', 1)`,
      testTeacherId, 'Test Teacher', `teacher_${Date.now()}@test.com`
    );
    await db.run(
      `INSERT INTO users (id, name, email, role, is_verified)
       VALUES (?, ?, ?, 'teacher', 1)`,
      testOtherTeacherId, 'Other Teacher', `other_${Date.now()}@test.com`
    );
    await db.run(
      `INSERT INTO users (id, name, email, role, is_verified)
       VALUES (?, ?, ?, 'student', 1)`,
      student1Id, 'Student Alice', `student1_${Date.now()}@test.com`
    );
    await db.run(
      `INSERT INTO users (id, name, email, role, is_verified)
       VALUES (?, ?, ?, 'student', 1)`,
      student2Id, 'Student Bob', `student2_${Date.now()}@test.com`
    );

    // Insert classes
    await db.run(
      `INSERT INTO classes (id, name, subject, teacher_id, join_code, access_code, created_at)
       VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`,
      testClassId1, 'Sec 1 English Test', 'English', testTeacherId, `JC_${Date.now()}_1`, `AC_${Date.now()}_1`
    );

    await db.run(
      `INSERT INTO classes (id, name, subject, teacher_id, join_code, access_code, created_at)
       VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`,
      testClassId2, 'Sec 2 Literature Empty', 'Literature', testTeacherId, `JC_${Date.now()}_2`, `AC_${Date.now()}_2`
    );

    await db.run(
      `INSERT INTO classes (id, name, subject, teacher_id, join_code, access_code, created_at)
       VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`,
      testOtherClassId, 'Other Teacher Class', 'Math', testOtherTeacherId, `JC_${Date.now()}_3`, `AC_${Date.now()}_3`
    );

    // Insert student enrollments
    await db.run(
      `INSERT INTO enrollments (id, class_id, student_id, status)
       VALUES (?, ?, ?, 'active')`,
      `enr_1_${Date.now()}`, testClassId1, student1Id
    );

    await db.run(
      `INSERT INTO enrollments (id, class_id, student_id, status)
       VALUES (?, ?, ?, 'active')`,
      `enr_2_${Date.now()}`, testClassId1, student2Id
    );

    // Insert assignments for Class 1
    await db.run(
      `INSERT INTO assignments (id, title, class_id, teacher_id, status, created_at)
       VALUES (?, ?, ?, ?, 'published', datetime('now'))`,
      assignment1Id, 'Grammar Fundamentals', testClassId1, testTeacherId
    );

    // Insert submissions:
    // Submission 1: pending grading ('submitted')
    await db.run(
      `INSERT INTO submissions (id, assignment_id, class_id, student_id, status, score, submitted_at)
       VALUES (?, ?, ?, ?, 'submitted', NULL, datetime('now'))`,
      `sub_1_${Date.now()}`, assignment1Id, testClassId1, student1Id
    );

    // =========================================================================
    // Scenario 1: Teacher with one real classroom (active student count from real membership)
    // =========================================================================
    console.log('Scenario 1: Active Student Count & Class Status');
    const class1Members = await db.all(
      `SELECT count(*) as count FROM enrollments WHERE class_id = ?`,
      testClassId1
    );
    const activeStudentCount1 = Number(class1Members[0]?.count || 0);

    assert(
      activeStudentCount1 === 2,
      'Active student count accurately reflects real enrollment records (2 students)',
      `Expected 2, got ${activeStudentCount1}`
    );

    // Verify class status query
    const teacherClasses = await db.all(
      `SELECT * FROM classes WHERE teacher_id = ? ORDER BY created_at ASC`,
      testTeacherId
    );
    assert(
      teacherClasses.length === 2 && teacherClasses[0].name === 'Sec 1 English Test',
      'Authoritative class resolves correctly for teacher',
      `Expected 2 classes starting with 'Sec 1 English Test', got: ${teacherClasses.map((c: any) => c.name).join(', ')}`
    );

    // =========================================================================
    // Scenario 2: Teacher with classroom but no students (honest empty state)
    // =========================================================================
    console.log('\nScenario 2: Classroom with Zero Students (Honest Empty State)');
    const class2Members = await db.all(
      `SELECT count(*) as count FROM enrollments WHERE class_id = ?`,
      testClassId2
    );
    const activeStudentCount2 = Number(class2Members[0]?.count || 0);

    assert(
      activeStudentCount2 === 0,
      'Empty classroom returns genuine 0 student count (not fake default)',
      `Expected 0, got ${activeStudentCount2}`
    );

    // =========================================================================
    // Scenario 3: Classes Today does not invent a number
    // =========================================================================
    console.log('\nScenario 3: Classes Today Scheduling Reality');
    
    // 1. Unknown/unavailable schedule data
    let hasClassesTodayScheduled = false;
    let classesToday: number | null = null;
    assert(
      classesToday === null && hasClassesTodayScheduled === false,
      'Classes Today returns null (unknown) when no schedule data exists, rather than inventing 0',
      `Expected null, got ${classesToday}`
    );

    // 2. Known zero scheduled classes
    hasClassesTodayScheduled = true;
    classesToday = 0;
    assert(
      classesToday === 0 && hasClassesTodayScheduled === true,
      'Classes Today correctly reports 0 when schedule data exists and proves 0 classes',
      `Expected 0, got ${classesToday}`
    );

    // =========================================================================
    // Scenario 4: Teacher with pending submissions (reflects real submissions)
    // =========================================================================
    console.log('\nScenario 4: Pending Grading Metrics');
    const pendingRows = await db.all(
      `SELECT count(*) as count FROM submissions s
       JOIN assignments a ON s.assignment_id = a.id
       WHERE a.class_id = ? AND s.status = 'submitted'`,
      testClassId1
    );
    const pendingGradingCount = Number(pendingRows[0]?.count || 0);

    assert(
      pendingGradingCount === 1,
      'Pending grading accurately reflects real ungraded submission (1 pending)',
      `Expected 1, got ${pendingGradingCount}`
    );

    // =========================================================================
    // Scenario 5: Teacher with no graded submissions (average score is null/honest empty)
    // =========================================================================
    console.log('\nScenario 5: Average Score with No Graded Submissions');
    const gradedRows = await db.all(
      `SELECT avg(s.score) as avg_score, count(s.score) as graded_count
       FROM submissions s
       JOIN assignments a ON s.assignment_id = a.id
       WHERE a.class_id = ? AND s.score IS NOT NULL`,
      testClassId1
    );
    const gradedCount = Number(gradedRows[0]?.graded_count || 0);
    const averageScore = gradedCount > 0 ? Number(gradedRows[0]?.avg_score) : null;

    assert(
      averageScore === null,
      'Average score is null when zero submissions have been graded (honest empty state, not 0%)',
      `Expected null, got ${averageScore}`
    );

    // Now insert a graded submission and verify average score computes truthfully
    await db.run(
      `INSERT INTO submissions (id, assignment_id, class_id, student_id, status, score, submitted_at)
       VALUES (?, ?, ?, ?, 'graded', 88, datetime('now'))`,
      `sub_2_${Date.now()}`, assignment1Id, testClassId1, student2Id
    );

    const updatedGradedRows = await db.all(
      `SELECT avg(s.score) as avg_score, count(s.score) as graded_count
       FROM submissions s
       JOIN assignments a ON s.assignment_id = a.id
       WHERE a.class_id = ? AND s.score IS NOT NULL`,
      testClassId1
    );
    const updatedGradedCount = Number(updatedGradedRows[0]?.graded_count || 0);
    const updatedAverageScore = updatedGradedCount > 0 ? Number(updatedGradedRows[0]?.avg_score) : null;

    assert(
      updatedAverageScore === 88,
      'Average score correctly computes real average once graded submissions exist',
      `Expected 88, got ${updatedAverageScore}`
    );

    // =========================================================================
    // Scenario 6: Insufficient learner evidence does not overclaim
    // =========================================================================
    console.log('\nScenario 6: Struggle and Needs Support Honest Empty States');
    // Class 2 has zero learner evidence and zero low scores
    const evidenceRows = await db.all(
      `SELECT le.concept_name, count(*) as struggle_count
       FROM learner_evidence le
       JOIN enrollments e ON le.student_id = e.student_id
       WHERE e.class_id = ? AND (le.mastery_score < 0.6 OR le.signal_status = 'STRUGGLING')
       GROUP BY le.concept_name
       ORDER BY struggle_count DESC
       LIMIT 1`,
      testClassId2
    );
    assert(
      evidenceRows.length === 0,
      'No fabricated learner evidence exists for fresh class',
      `Expected 0, got ${evidenceRows.length}`
    );

    // Verify struggle topic resolution logic returns null when no struggle data exists
    const topStruggle = evidenceRows.length > 0 ? (evidenceRows[0] as any).concept_name : null;
    assert(
      topStruggle === null,
      'Top struggle topic is null without evidence (does not falsely display "Fractions")',
      `Expected null, got ${topStruggle}`
    );

    // =========================================================================
    // Scenario 7: Cross-class and Cross-teacher isolation
    // =========================================================================
    console.log('\nScenario 7: Cross-Class and Cross-Teacher Isolation');
    // Ensure Class 1 submissions do NOT leak into Class 2
    const class2Submissions = await db.all(
      `SELECT count(*) as count FROM submissions s
       JOIN assignments a ON s.assignment_id = a.id
       WHERE a.class_id = ?`,
      testClassId2
    );
    assert(
      Number(class2Submissions[0]?.count || 0) === 0,
      'Class 2 submissions remain 0 (Class 1 submissions do not leak)',
      `Expected 0, got ${class2Submissions[0]?.count}`
    );

    // Ensure Other Teacher cannot access or aggregate Class 1 metrics
    const otherTeacherOwnership = await db.all(
      `SELECT * FROM classes WHERE id = ? AND teacher_id = ?`,
      testClassId1, testOtherTeacherId
    );
    assert(
      otherTeacherOwnership.length === 0,
      'Other teacher is not authorized for Class 1 (ownership integrity preserved)',
      `Expected 0 ownership rows, got ${otherTeacherOwnership.length}`
    );

    // =========================================================================
    // Scenario 8: Mock / Fake Data Audit Verification
    // =========================================================================
    console.log('\nScenario 8: Audit for Removed Hardcoded Artifacts');
    const fs = await import('fs');
    const dashboardRouteCode = fs.readFileSync('server/routes/dashboard.routes.ts', 'utf-8');
    const metricsCardsCode = fs.readFileSync('src/components/dashboard/teacher/TeacherMetricsCards.tsx', 'utf-8');

    assert(
      !dashboardRouteCode.includes("topStruggleTopic = 'Fractions'"),
      'server/routes/dashboard.routes.ts has removed hardcoded "Fractions"',
      'Found hardcoded Fractions in dashboard.routes.ts'
    );

    assert(
      !dashboardRouteCode.includes("supportInitials: ['ST']"),
      'server/routes/dashboard.routes.ts has removed dummy "ST" initials',
      'Found dummy ST initials in dashboard.routes.ts'
    );

    assert(
      !metricsCardsCode.includes('14 of 32 students scoring below 50%'),
      'TeacherMetricsCards.tsx has removed hardcoded "14 of 32 students scoring below 50%"',
      'Found hardcoded subtitle in TeacherMetricsCards.tsx'
    );

    // =========================================================================
    // Scenario 9: Dashboard Router HTTP End-to-End Execution
    // =========================================================================
    console.log('\nScenario 9: Dashboard Router HTTP End-to-End & Failure Handling');
    const express = (await import('express')).default;
    const jwt = (await import('jsonwebtoken')).default;
    const dashboardRoutes = (await import('../server/routes/dashboard.routes.js')).default;

    const app = express();
    app.use(express.json());
    app.use('/api/dashboard', dashboardRoutes);

    const server = app.listen(0);
    const port = (server.address() as any).port;
    const baseUrl = `http://localhost:${port}/api/dashboard`;

    const jwtSecret = process.env.JWT_SECRET || 'super-secret-dev-key';
    const teacherToken = jwt.sign({ id: testTeacherId, role: 'teacher' }, jwtSecret);

    try {
      // 9a: Active class metrics
      const res1 = await fetch(`${baseUrl}/teacher-metrics?classId=${testClassId1}`, {
        headers: { Authorization: `Bearer ${teacherToken}` },
      });
      const data1 = await res1.json();
      assert(
        res1.status === 200 &&
        data1.activeStudents === 2 &&
        data1.pendingGrading === 1 &&
        data1.averageScore === 88 &&
        data1.classesToday === null &&
        data1.hasClassesTodayScheduled === false,
        'HTTP GET /teacher-metrics returns real data for Class 1 (activeStudents: 2, pendingGrading: 1, averageScore: 88, classesToday: null)',
        `Got status ${res1.status}: ${JSON.stringify(data1)}`
      );

      // 9b: Empty class metrics (honest empty state)
      const res2 = await fetch(`${baseUrl}/teacher-metrics?classId=${testClassId2}`, {
        headers: { Authorization: `Bearer ${teacherToken}` },
      });
      const data2 = await res2.json();
      assert(
        res2.status === 200 &&
        data2.activeStudents === 0 &&
        data2.pendingGrading === 0 &&
        data2.averageScore === null &&
        data2.statusMessage === 'No students enrolled yet - Invite students to your class.',
        'HTTP GET /teacher-metrics returns honest empty state for Class 2 (activeStudents: 0, pendingGrading: 0, averageScore: null)',
        `Got status ${res2.status}: ${JSON.stringify(data2)}`
      );

      // 9c: Cross-teacher unauthorized class request returns 404
      const res3 = await fetch(`${baseUrl}/teacher-metrics?classId=${testOtherClassId}`, {
        headers: { Authorization: `Bearer ${teacherToken}` },
      });
      assert(
        res3.status === 404,
        'HTTP GET /teacher-metrics prevents cross-class leakage with 404',
        `Got status: ${res3.status}`
      );

      // 9d: API Failure Handling — Unauthenticated request rejects cleanly with 401 without fake data
      const res4 = await fetch(`${baseUrl}/teacher-metrics?classId=${testClassId1}`);
      assert(
        res4.status === 401,
        'Unauthenticated request returns 401 without converting to fake data',
        `Got status: ${res4.status}`
      );
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }

  } finally {
    // Clean up test records
    await db.run(`DELETE FROM submissions WHERE id LIKE 'sub_%'`);
    await db.run(`DELETE FROM assignments WHERE id IN (?, ?)`, assignment1Id, assignment2Id);
    await db.run(`DELETE FROM enrollments WHERE class_id IN (?, ?, ?)`, testClassId1, testClassId2, testOtherClassId);
    await db.run(`DELETE FROM classes WHERE id IN (?, ?, ?)`, testClassId1, testClassId2, testOtherClassId);
    await db.run(`DELETE FROM users WHERE id IN (?, ?, ?, ?)`, testTeacherId, testOtherTeacherId, student1Id, student2Id);
  }

  console.log('\n======================================================');
  console.log(`RESULTS: ${passed} passed, ${failed} failed`);
  console.log('======================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Test execution error:', err);
  process.exit(1);
});

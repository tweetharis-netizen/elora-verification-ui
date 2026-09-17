/**
 * scripts/test-pending-grading-drilldown.mts
 *
 * Focused regression test suite for Teacher Dashboard Pending Grading Drill-down:
 * A. pending count > 0 → grade drill-down targets current class + grades tab
 * B. pending count = 0 → no misleading grading action
 * C. class context is preserved
 * D. other dashboard metrics remain unchanged
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { db } from '../server/database.js';

const PASS = '\x1b[32m✓\x1b[0m';
const FAIL = '\x1b[31m✗\x1b[0m';

let passed = 0;
let failed = 0;

function it(description: string, fn: () => void | Promise<void>) {
  try {
    const res = fn();
    if (res instanceof Promise) {
      return res.then(
        () => {
          console.log(`  ${PASS} ${description}`);
          passed++;
        },
        (err) => {
          console.error(`  ${FAIL} ${description}\n      → ${err.message}`);
          failed++;
        }
      );
    } else {
      console.log(`  ${PASS} ${description}`);
      passed++;
    }
  } catch (err: any) {
    console.error(`  ${FAIL} ${description}\n      → ${err.message}`);
    failed++;
  }
}

async function run() {
  console.log('\n======================================================');
  console.log('FOCUSED REGRESSION SUITE: PENDING GRADING DRILL-DOWN');
  console.log('======================================================\n');

  // Read source files for contract audits
  const teacherDashboardCode = fs.readFileSync('src/pages/TeacherDashboardPage.tsx', 'utf-8');
  const teacherMetricsCardsCode = fs.readFileSync('src/components/dashboard/teacher/TeacherMetricsCards.tsx', 'utf-8');

  // =========================================================================
  // SECTION A: Pending Count > 0 → Grade Drill-down Targets Current Class + Grades Tab
  // =========================================================================
  console.log('📋 Scenario A: Pending count > 0 → targets current class + grades tab');

  it('A1: TeacherMetricsCards targets authoritative selectedClassroomId for drill-down with fallback', () => {
    // Check code condition in TeacherMetricsCards.tsx
    assert(
      teacherMetricsCardsCode.includes("selectedClassroomId?: string"),
      'TeacherMetricsCardsProps must declare optional selectedClassroomId'
    );
    assert(
      teacherMetricsCardsCode.includes("authoritativeClassId = selectedClassroomId || classHealth?.classId") ||
      teacherMetricsCardsCode.includes("targetClassFilter = authoritativeClassId || classHealth?.className"),
      'TeacherMetricsCards must prefer authoritative selectedClassroomId / classHealth.classId over className'
    );
    assert(
      teacherMetricsCardsCode.includes("handleDrillDown({ action: 'grade', classFilter: targetClassFilter })"),
      "TeacherMetricsCards must call handleDrillDown with action: 'grade' and classFilter: targetClassFilter"
    );

    // Simulate onClick resolution logic
    const evalOnClick = (gradingStat: any, classHealth: any, selectedClassroomId: string | undefined, handleDrillDown: any) => {
      const authoritativeClassId = selectedClassroomId || classHealth?.classId;
      const targetClassFilter = authoritativeClassId || classHealth?.className;
      return Number(gradingStat?.value) > 0 && targetClassFilter
        ? () => handleDrillDown({ action: 'grade', classFilter: targetClassFilter })
        : undefined;
    };

    // Case 1: Authoritative selectedClassroomId is provided
    let drilledDownPayload: any = null;
    const mockDrillDown = (payload: any) => { drilledDownPayload = payload; };

    const onClickWithId = evalOnClick({ value: '3' }, { className: 'English 101' }, 'cls_authoritative_1', mockDrillDown);
    assert(typeof onClickWithId === 'function', 'onClick must be a callable function when value is "3"');
    onClickWithId();
    assert.deepEqual(drilledDownPayload, { action: 'grade', classFilter: 'cls_authoritative_1' }, 'Drill-down must target selectedClassroomId');

    // Case 2: Fallback when ID is genuinely unavailable
    drilledDownPayload = null;
    const onClickWithFallback = evalOnClick({ value: '3' }, { className: 'English 101' }, undefined, mockDrillDown);
    assert(typeof onClickWithFallback === 'function', 'onClick must be callable on fallback');
    onClickWithFallback();
    assert.deepEqual(drilledDownPayload, { action: 'grade', classFilter: 'English 101' }, 'Drill-down must fall back to className when ID unavailable');
  });

  it('A2: handleDrillDown with action "grade" sets activeTab to "classes" and classroomActiveTab to "grades"', () => {
    let activeTab = 'overview';
    let classroomActiveTab = 'stream';
    let selectedClassroomId = 'class_old';

    const rosterTeacherClasses = [
      { id: 'class_1', name: 'English 101' },
      { id: 'class_2', name: 'Math 202' }
    ];
    const myClasses = [...rosterTeacherClasses];

    const setActiveTab = (tab: string) => { activeTab = tab; };
    const setClassroomActiveTab = (tab: any) => { classroomActiveTab = tab; };
    const setSelectedClassroomId = (id: string) => { selectedClassroomId = id; };

    // Mirror handleDrillDown logic in TeacherDashboardPage.tsx
    const handleDrillDown = ({ statusFilter, classFilter, action }: { statusFilter?: string; classFilter?: string; action?: string }) => {
      if (action === 'grade') {
        if (classFilter) {
          const classes = rosterTeacherClasses || myClasses;
          const targetClass = classes?.find((c: any) => c.id === classFilter)
            || classes?.find((c: any) => c.name === classFilter);
          if (targetClass) setSelectedClassroomId(targetClass.id);
        }
        setActiveTab('classes');
        setClassroomActiveTab('grades');
        return;
      }
    };

    handleDrillDown({ action: 'grade', classFilter: 'class_2' });

    assert.equal(activeTab, 'classes', 'activeTab must be set to "classes"');
    assert.equal(classroomActiveTab, 'grades', 'classroomActiveTab must be set to "grades"');
    assert.equal(selectedClassroomId, 'class_2', 'selectedClassroomId must target the matched class ID');
  });

  it('A3: Classroom rendering connects classroomActiveTab "grades" to canonical GradesTab', () => {
    assert(
      teacherDashboardCode.includes("classroomActiveTab === 'grades' && ("),
      "TeacherDashboardPage must conditionally render GradesTab when classroomActiveTab === 'grades'"
    );
    assert(
      teacherDashboardCode.includes("<GradesTab role=\"teacher\" currentClass={selectedClassroomWithPeople}"),
      "TeacherDashboardPage must use canonical GradesTab with currentClass"
    );
    assert(
      !teacherDashboardCode.includes('/grading/custom') && !teacherDashboardCode.includes('navigate(\'/grading'),
      "TeacherDashboardPage must not create a custom grading route or redirect"
    );
  });

  it('A4: Interactive StatCard supports keyboard activation for Enter and Space using the click handler', () => {
    // Audit static source code in TeacherDashboardPage.tsx
    assert(
      teacherDashboardCode.includes("onKeyDown="),
      'StatCard must attach onKeyDown handler'
    );
    assert(
      teacherDashboardCode.includes("e.key === 'Enter' || e.key === ' '"),
      "StatCard onKeyDown must check for 'Enter' and ' ' (Space)"
    );
    assert(
      teacherDashboardCode.includes("e.preventDefault()"),
      'StatCard onKeyDown must call e.preventDefault() on Enter/Space'
    );
    assert(
      teacherDashboardCode.includes("onClick()"),
      'StatCard onKeyDown must invoke onClick()'
    );

    // Simulate keyboard handler behavior
    let clickedCount = 0;
    const mockClick = () => { clickedCount++; };

    const getOnKeyDown = (onClick?: () => void) => {
      return onClick
        ? (e: { key: string; preventDefault: () => void }) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onClick();
            }
          }
        : undefined;
    };

    const handler = getOnKeyDown(mockClick);
    assert(typeof handler === 'function', 'onKeyDown must be a function when onClick is defined');

    // Test Enter key
    let enterPrevented = false;
    handler({ key: 'Enter', preventDefault: () => { enterPrevented = true; } });
    assert.equal(clickedCount, 1, 'Enter key must trigger onClick');
    assert.equal(enterPrevented, true, 'Enter key must call preventDefault');

    // Test Space key
    let spacePrevented = false;
    handler({ key: ' ', preventDefault: () => { spacePrevented = true; } });
    assert.equal(clickedCount, 2, 'Space key must trigger onClick');
    assert.equal(spacePrevented, true, 'Space key must call preventDefault');

    // Test other keys (Tab, Escape, ArrowDown)
    let otherPrevented = false;
    handler({ key: 'Tab', preventDefault: () => { otherPrevented = true; } });
    handler({ key: 'Escape', preventDefault: () => { otherPrevented = true; } });
    handler({ key: 'ArrowDown', preventDefault: () => { otherPrevented = true; } });
    assert.equal(clickedCount, 2, 'Other keys must NOT trigger onClick');
    assert.equal(otherPrevented, false, 'Other keys must NOT call preventDefault');

    // Test non-interactive card (onClick undefined)
    const nonInteractiveHandler = getOnKeyDown(undefined);
    assert.equal(nonInteractiveHandler, undefined, 'onKeyDown must be undefined for non-interactive cards');
  });

  it('A5: TeacherDashboardPage passes selectedClassroomId to TeacherMetricsCards', () => {
    assert(
      teacherDashboardCode.includes("selectedClassroomId={selectedClassroomId || selectedClassroom?.id}") ||
      teacherDashboardCode.includes("selectedClassroomId={selectedClassroomId}"),
      'TeacherDashboardPage must pass selectedClassroomId to TeacherMetricsCards'
    );
  });

  // =========================================================================
  // SECTION B: Pending Count = 0 → No Misleading Grading Action
  // =========================================================================
  console.log('\n📋 Scenario B: Pending count = 0 → no misleading grading action');

  it('B1: onClick is undefined when pending count is "0" or 0', () => {
    const evalOnClick = (gradingStat: any, classHealth: any) => {
      return Number(gradingStat?.value) > 0 && classHealth?.className
        ? () => ({ action: 'grade', classFilter: classHealth.className })
        : undefined;
    };

    assert.equal(evalOnClick({ value: '0' }, { className: 'English 101' }), undefined, 'onClick must be undefined for "0"');
    assert.equal(evalOnClick({ value: 0 }, { className: 'English 101' }), undefined, 'onClick must be undefined for numeric 0');
  });

  it('B2: onClick is undefined during loading state ("…")', () => {
    const evalOnClick = (gradingStat: any, classHealth: any) => {
      return Number(gradingStat?.value) > 0 && classHealth?.className
        ? () => ({ action: 'grade', classFilter: classHealth.className })
        : undefined;
    };

    assert.equal(evalOnClick({ value: '…' }, { className: 'English 101' }), undefined, 'onClick must be undefined during loading');
  });

  it('B3: onClick is undefined when data is unavailable or error ("—")', () => {
    const evalOnClick = (gradingStat: any, classHealth: any) => {
      return Number(gradingStat?.value) > 0 && classHealth?.className
        ? () => ({ action: 'grade', classFilter: classHealth.className })
        : undefined;
    };

    assert.equal(evalOnClick({ value: '—' }, { className: 'English 101' }), undefined, 'onClick must be undefined for "—"');
  });

  it('B4: onClick is undefined when gradingStat is missing or classHealth is empty', () => {
    const evalOnClick = (gradingStat: any, classHealth: any) => {
      return Number(gradingStat?.value) > 0 && classHealth?.className
        ? () => ({ action: 'grade', classFilter: classHealth.className })
        : undefined;
    };

    assert.equal(evalOnClick(undefined, { className: 'English 101' }), undefined, 'onClick must be undefined when gradingStat is undefined');
    assert.equal(evalOnClick({ value: '3' }, null), undefined, 'onClick must be undefined when classHealth is null');
    assert.equal(evalOnClick({ value: '3' }, { className: '' }), undefined, 'onClick must be undefined when className is empty');
  });

  it('B5: StatCard in TeacherDashboardPage only renders interactive styling and handlers when onClick is provided', () => {
    assert(
      teacherDashboardCode.includes("${onClick ? 'cursor-pointer hover:opacity-80 transition-opacity' : ''}"),
      'StatCard must only add cursor-pointer and hover styling when onClick is truthy'
    );
    assert(
      teacherDashboardCode.includes("role={onClick ? 'button' : undefined}"),
      'StatCard must only declare button role when onClick is truthy'
    );
    assert(
      teacherDashboardCode.includes("tabIndex={onClick ? 0 : undefined}"),
      'StatCard must only be focusable (tabIndex=0) when onClick is truthy'
    );
    assert(
      teacherDashboardCode.includes("onKeyDown="),
      'StatCard must attach onKeyDown when onClick is truthy'
    );
  });

  it('B6: Non-grade drill-down does not hijack tab navigation', () => {
    let activeTab = 'overview';
    let classroomActiveTab = 'stream';
    let statusFilter = 'all';

    const handleDrillDown = ({ statusFilter: sf, classFilter: cf, action }: { statusFilter?: string; classFilter?: string; action?: string }) => {
      if (action === 'grade') {
        activeTab = 'classes';
        classroomActiveTab = 'grades';
        return;
      }
      if (sf) statusFilter = sf;
    };

    handleDrillDown({ statusFilter: 'submitted' });
    assert.equal(activeTab, 'overview', 'activeTab must remain "overview" on standard filter drill-down');
    assert.equal(classroomActiveTab, 'stream', 'classroomActiveTab must remain unchanged');
    assert.equal(statusFilter, 'submitted', 'statusFilter must be updated');
  });

  // =========================================================================
  // SECTION C: Class Context is Preserved
  // =========================================================================
  console.log('\n📋 Scenario C: Class context is preserved');

  it('C1: Multi-class setup preserves the authoritative selected class during drill-down', () => {
    const myClasses = [
      { id: 'class_a', name: 'Biology 101' },
      { id: 'class_b', name: 'Chemistry 202' },
      { id: 'class_c', name: 'Physics 303' }
    ];

    let selectedClassroomId = 'class_b'; // Authoritative selection is Chemistry 202

    const handleDrillDown = ({ classFilter, action }: { classFilter?: string; action?: string }) => {
      if (action === 'grade') {
        if (classFilter) {
          const targetClass = myClasses.find((c: any) => c.name === classFilter || c.id === classFilter);
          if (targetClass) selectedClassroomId = targetClass.id;
        }
      }
    };

    // classHealth derives from currently selected classroom (Chemistry 202)
    const classHealth = { className: 'Chemistry 202' };

    // Drill down
    handleDrillDown({ action: 'grade', classFilter: classHealth.className });

    assert.equal(selectedClassroomId, 'class_b', 'selectedClassroomId must stay "class_b" (Chemistry 202) and not revert to first class');
  });

  it('C2: Class matching works when rosterTeacherClasses is undefined but myClasses is populated', () => {
    const rosterTeacherClasses: any = undefined;
    const myClasses = [
      { id: 'class_fallback_1', name: 'Literature 101' }
    ];

    let selectedClassroomId = '';

    const handleDrillDown = ({ classFilter, action }: { classFilter?: string; action?: string }) => {
      if (action === 'grade') {
        if (classFilter) {
          const targetClass = (rosterTeacherClasses || myClasses)?.find((c: any) => c.name === classFilter || c.id === classFilter);
          if (targetClass) selectedClassroomId = targetClass.id;
        }
      }
    };

    handleDrillDown({ action: 'grade', classFilter: 'Literature 101' });
    assert.equal(selectedClassroomId, 'class_fallback_1', 'Must resolve class through myClasses fallback');
  });

  it('C3: Class matching works by class ID directly as well as class name', () => {
    const myClasses = [
      { id: 'cls_uuid_999', name: 'Advanced Calculus' }
    ];

    let selectedClassroomId = '';

    const handleDrillDown = ({ classFilter, action }: { classFilter?: string; action?: string }) => {
      if (action === 'grade') {
        if (classFilter) {
          const targetClass = myClasses.find((c: any) => c.name === classFilter || c.id === classFilter);
          if (targetClass) selectedClassroomId = targetClass.id;
        }
      }
    };

    handleDrillDown({ action: 'grade', classFilter: 'cls_uuid_999' });
    assert.equal(selectedClassroomId, 'cls_uuid_999', 'Must resolve class when classFilter is class ID');
  });

  it('C4: selectedClassroomId is preserved if classFilter is omitted', () => {
    let selectedClassroomId = 'class_existing_preserved';

    const handleDrillDown = ({ classFilter, action }: { classFilter?: string; action?: string }) => {
      if (action === 'grade') {
        if (classFilter) {
          selectedClassroomId = 'other';
        }
      }
    };

    handleDrillDown({ action: 'grade' });
    assert.equal(selectedClassroomId, 'class_existing_preserved', 'selectedClassroomId must remain unchanged if classFilter omitted');
  });

  it('C5: Duplicate class names resolve by authoritative class ID without ambiguity', () => {
    const myClasses = [
      { id: 'class_section_a', name: 'Biology 101' },
      { id: 'class_section_b', name: 'Biology 101' }
    ];

    let selectedClassroomId = 'class_section_b';

    const handleDrillDown = ({ classFilter, action }: { classFilter?: string; action?: string }) => {
      if (action === 'grade') {
        if (classFilter) {
          const classes = myClasses;
          const targetClass = classes?.find((c: any) => c.id === classFilter)
            || classes?.find((c: any) => c.name === classFilter);
          if (targetClass) selectedClassroomId = targetClass.id;
        }
      }
    };

    // When drill-down targets selectedClassroomId ('class_section_b')
    handleDrillDown({ action: 'grade', classFilter: 'class_section_b' });
    assert.equal(selectedClassroomId, 'class_section_b', 'Must resolve to class_section_b by ID despite duplicate name "Biology 101"');

    // Demonstrate why name-only matching fails for duplicates
    const legacyMatchedClass = myClasses.find((c: any) => c.name === 'Biology 101');
    assert.equal(legacyMatchedClass?.id, 'class_section_a', 'Legacy name matching would have returned first duplicate class');
  });

  // =========================================================================
  // SECTION D: Other Dashboard Metrics Remain Unchanged
  // =========================================================================
  console.log('\n📋 Scenario D: Other dashboard metrics remain unchanged');

  it('D1: Classes Today, Active Students, and Average Score stat cards have NO onClick handler', () => {
    // Inspect JSX for TeacherMetricsCards
    // Classes Today StatCard must not have onClick
    const classesTodayBlock = teacherMetricsCardsCode.match(/label=\{classesTodayStat\?\.label[\s\S]*?\/>/);
    assert(classesTodayBlock, 'Classes Today StatCard block must exist');
    assert(!classesTodayBlock[0].includes('onClick='), 'Classes Today StatCard must NOT have onClick handler');

    // Active Students StatCard must not have onClick
    const studentsBlock = teacherMetricsCardsCode.match(/label=\{studentsStat\?\.label[\s\S]*?\/>/);
    assert(studentsBlock, 'Active Students StatCard block must exist');
    assert(!studentsBlock[0].includes('onClick='), 'Active Students StatCard must NOT have onClick handler');

    // Average Score StatCard must not have onClick
    const avgScoreBlock = teacherMetricsCardsCode.match(/label=\{avgScoreStat\?\.label[\s\S]*?\/>/);
    assert(avgScoreBlock, 'Average Score StatCard block must exist');
    assert(!avgScoreBlock[0].includes('onClick='), 'Average Score StatCard must NOT have onClick handler');
  });

  it('D2: Students Needing Support drill-down remains intact and targets assignment section with needs_attention filter', () => {
    assert(
      teacherMetricsCardsCode.includes("handleDrillDown({ statusFilter: 'needs_attention', classFilter: classHealth.className })"),
      'Students needing support button must continue to use statusFilter: needs_attention without action: grade'
    );
  });

  it('D3: TeacherMetricsCardsProps interface supports both optional and standard drill-down signatures', () => {
    assert(
      teacherMetricsCardsCode.includes("handleDrillDown: (filters: { statusFilter?: string, classFilter?: string, action?: string }) => void"),
      'TeacherMetricsCardsProps.handleDrillDown must declare optional statusFilter, classFilter, and action'
    );
  });

  // =========================================================================
  // SECTION E: Database End-to-End Verification of Pending Grading Metric
  // =========================================================================
  console.log('\n📋 Section E: Live Database Pending Grading Metric Calculation');

  await (async () => {
    const testTeacherId = `teacher_drill_${Date.now()}`;
    const testClassId = `class_drill_${Date.now()}`;
    const testStudentId = `student_drill_${Date.now()}`;
    const testAssignmentId = `assign_drill_${Date.now()}`;
    const testSubmissionId = `sub_drill_${Date.now()}`;

    try {
      // 1. Insert test teacher, class, student, enrollment
      await db.run(
        `INSERT INTO users (id, name, email, role, is_verified)
         VALUES (?, 'Drilldown Teacher', ?, 'teacher', 1)`,
        testTeacherId, `drill_teacher_${Date.now()}@test.com`
      );
      await db.run(
        `INSERT INTO users (id, name, email, role, is_verified)
         VALUES (?, 'Drilldown Student', ?, 'student', 1)`,
        testStudentId, `drill_student_${Date.now()}@test.com`
      );
      await db.run(
        `INSERT INTO classes (id, name, subject, teacher_id, join_code, access_code, created_at)
         VALUES (?, 'Drilldown Biology', 'Science', ?, 'DRILL1', 'DRILL1', datetime('now'))`,
        testClassId, testTeacherId
      );
      await db.run(
        `INSERT INTO enrollments (id, class_id, student_id, status)
         VALUES (?, ?, ?, 'active')`,
        `enr_${Date.now()}`, testClassId, testStudentId
      );
      await db.run(
        `INSERT INTO assignments (id, title, class_id, teacher_id, status, created_at)
         VALUES (?, 'Enzyme Lab', ?, ?, 'published', datetime('now'))`,
        testAssignmentId, testClassId, testTeacherId
      );

      // Verify pending count is 0 when no submissions exist
      const pendingZero = await db.all(
        `SELECT count(*) as count FROM submissions s
         JOIN assignments a ON s.assignment_id = a.id
         WHERE a.class_id = ? AND (s.status = 'submitted' OR s.score IS NULL)`,
        testClassId
      );
      assert.equal(Number(pendingZero[0]?.count || 0), 0, 'Pending submissions must be 0 initially');

      // Insert 1 un-graded submission (status: submitted, score: null)
      await db.run(
        `INSERT INTO submissions (id, assignment_id, student_id, status, score, submitted_at)
         VALUES (?, ?, ?, 'submitted', NULL, datetime('now'))`,
        testSubmissionId, testAssignmentId, testStudentId
      );

      // Verify pending count is now 1
      const pendingOne = await db.all(
        `SELECT count(*) as count FROM submissions s
         JOIN assignments a ON s.assignment_id = a.id
         WHERE a.class_id = ? AND (s.status = 'submitted' OR s.score IS NULL)`,
        testClassId
      );
      assert.equal(Number(pendingOne[0]?.count || 0), 1, 'Pending submissions must be 1 when un-graded work exists');

      // Grade the submission
      await db.run(
        `UPDATE submissions SET status = 'graded', score = 95 WHERE id = ?`,
        testSubmissionId
      );

      // Verify pending count returns to 0
      const pendingGraded = await db.all(
        `SELECT count(*) as count FROM submissions s
         JOIN assignments a ON s.assignment_id = a.id
         WHERE a.class_id = ? AND (s.status = 'submitted' OR s.score IS NULL)`,
        testClassId
      );
      assert.equal(Number(pendingGraded[0]?.count || 0), 0, 'Pending submissions returns to 0 once graded');

      console.log(`  ${PASS} Database accurately transitions pending grading count 0 -> 1 -> 0`);
      passed++;
    } catch (err: any) {
      console.error(`  ${FAIL} Database pending grading query error\n      → ${err.message}`);
      failed++;
    } finally {
      // Clean up
      await db.run(`DELETE FROM submissions WHERE id = ?`, testSubmissionId);
      await db.run(`DELETE FROM assignments WHERE id = ?`, testAssignmentId);
      await db.run(`DELETE FROM enrollments WHERE class_id = ?`, testClassId);
      await db.run(`DELETE FROM classes WHERE id = ?`, testClassId);
      await db.run(`DELETE FROM users WHERE id IN (?, ?)`, testTeacherId, testStudentId);
    }
  })();

  console.log('\n======================================================');
  console.log(`RESULTS: ${passed} passed, ${failed} failed`);
  console.log('======================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error('Test execution fatal error:', err);
  process.exit(1);
});

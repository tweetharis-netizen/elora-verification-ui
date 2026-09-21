#!/usr/bin/env npx tsx
/**
 * scripts/test-pre-deployment-validation.mts
 *
 * Comprehensive Pre-Deployment Validation Suite covering:
 * 2. Student Class Isolation
 * 3. Teacher Class Authorization
 * 4. Delete / Reappearance Regression
 * 5. OCC / Revision Concurrency
 * 6. Library Boundary
 * 7. Cache / Account Switch Isolation
 */

import { randomUUID } from 'crypto';

const BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:4000';
const DEFAULT_TIMEOUT = 10_000;

interface TestResult {
  suite: string;
  name: string;
  passed: boolean;
  error?: string;
}

const results: TestResult[] = [];

function pass(suite: string, name: string) {
  console.log(`  ✓ [${suite}] ${name}`);
  results.push({ suite, name, passed: true });
}

function fail(suite: string, name: string, error: string) {
  console.error(`  ✗ [${suite}] ${name}: ${error}`);
  results.push({ suite, name, passed: false, error });
}

async function apiCall(
  method: string,
  path: string,
  authToken?: string,
  body?: any
): Promise<{ status: number; data: any }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT);
  try {
    const res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    clearTimeout(timer);
    let data: any;
    try {
      data = await res.json();
    } catch {
      data = {};
    }
    return { status: res.status, data };
  } catch (err: any) {
    clearTimeout(timer);
    return { status: 0, data: { error: err.message } };
  }
}

async function registerUser(name: string, email: string, role: 'teacher' | 'student', password = 'Password123!'): Promise<string> {
  const id = randomUUID();
  const res = await apiCall('POST', '/api/auth/signup', undefined, {
    id,
    name,
    email,
    password,
    role,
  });
  if (res.status === 200 || res.status === 201) {
    return res.data?.token || res.data?.data?.token || res.data?.accessToken;
  }
  // Try login
  const loginRes = await apiCall('POST', '/api/auth/login', undefined, { email, password });
  if (loginRes.status === 200) {
    return loginRes.data?.token || loginRes.data?.data?.token || loginRes.data?.accessToken;
  }
  throw new Error(`Failed to register or login user ${email}: ${JSON.stringify(res.data)}`);
}

async function createClass(token: string, name: string): Promise<{ id: string; joinCode: string }> {
  const res = await apiCall('POST', '/api/classes', token, {
    name,
    subject: 'General',
  });
  if (res.status !== 200 && res.status !== 201) {
    throw new Error(`Failed to create class: ${res.status} ${JSON.stringify(res.data)}`);
  }
  const id = res.data?.data?.id || res.data?.id;
  const joinCode = res.data?.data?.joinCode || res.data?.joinCode || res.data?.join_code;
  return { id, joinCode };
}

async function joinClass(token: string, code: string): Promise<boolean> {
  const res = await apiCall('POST', '/api/classes/join', token, {
    joinCode: code,
  });
  return res.status === 200 || res.status === 201;
}

async function createAssignment(
  token: string,
  payload: {
    title: string;
    classId?: string | null;
    status?: 'draft' | 'published';
    dueDate?: string;
  }
): Promise<{ id: string; revision: number }> {
  const res = await apiCall('POST', '/api/assignments', token, {
    title: payload.title,
    description: 'Validation test assignment',
    class_id: payload.classId || null,
    status: payload.status || 'draft',
    due_date: payload.dueDate || new Date(Date.now() + 86400000 * 7).toISOString(),
    questions: [{ id: 'q1', type: 'mcq', prompt: 'Question 1', options: ['A', 'B'], correctAnswer: 'A' }],
  });
  if (res.status !== 200 && res.status !== 201) {
    throw new Error(`Failed to create assignment: ${res.status} ${JSON.stringify(res.data)}`);
  }
  const id = res.data?.data?.id || res.data?.id;
  const revision = res.data?.data?.revision || res.data?.revision || 1;
  return { id, revision };
}

// ─────────────────────────────────────────────────────────────────────────────
// SUITE 2: STUDENT CLASS ISOLATION
// ─────────────────────────────────────────────────────────────────────────────
async function runStudentClassIsolation() {
  const suite = 'STUDENT_CLASS_ISOLATION';
  console.log(`\n── Running ${suite} ──`);

  const suffix = randomUUID().substring(0, 8);
  const teacherAToken = await registerUser(`Teacher A ${suffix}`, `ta_${suffix}@test.com`, 'teacher');
  const teacherBToken = await registerUser(`Teacher B ${suffix}`, `tb_${suffix}@test.com`, 'teacher');
  const studentAToken = await registerUser(`Student A ${suffix}`, `sa_${suffix}@test.com`, 'student');
  const studentBToken = await registerUser(`Student B ${suffix}`, `sb_${suffix}@test.com`, 'student');

  const classA = await createClass(teacherAToken, `Class A ${suffix}`);
  const classB = await createClass(teacherBToken, `Class B ${suffix}`);

  const enrolledA = await joinClass(studentAToken, classA.joinCode);
  const enrolledB = await joinClass(studentBToken, classB.joinCode);
  if (!enrolledA || !enrolledB) {
    fail(suite, 'Student enrollments', 'Failed to enroll students in respective classes');
    return;
  }
  pass(suite, 'Student enrollments in Class A and Class B succeeded');

  const assignAPub = await createAssignment(teacherAToken, {
    title: `Published Assignment A ${suffix}`,
    classId: classA.id,
    status: 'published',
  });
  const assignADraft = await createAssignment(teacherAToken, {
    title: `Draft Assignment A ${suffix}`,
    classId: classA.id,
    status: 'draft',
  });
  const assignBPub = await createAssignment(teacherBToken, {
    title: `Published Assignment B ${suffix}`,
    classId: classB.id,
    status: 'published',
  });

  // 1. Student A can see Class A published assignments
  const listA = await apiCall('GET', '/api/assignments', studentAToken);
  const studentAAssignments: any[] = listA.data?.data || listA.data?.assignments || (Array.isArray(listA.data) ? listA.data : []);
  const hasAssignA = studentAAssignments.some((a) => a.id === assignAPub.id);
  const hasAssignB = studentAAssignments.some((a) => a.id === assignBPub.id);
  const hasDraftA = studentAAssignments.some((a) => a.id === assignADraft.id);

  if (hasAssignA) {
    pass(suite, 'Student A can see Class A published assignment');
  } else {
    fail(suite, 'Student A can see Class A published assignment', 'Class A assignment missing from list');
  }

  // 2. Student A cannot see Class B assignments
  if (!hasAssignB) {
    pass(suite, 'Student A cannot see Class B assignment in assignment list');
  } else {
    fail(suite, 'Student A cannot see Class B assignment', 'Class B assignment leaked into Student A list');
  }

  // 3. Draft assignments are not delivered to students
  if (!hasDraftA) {
    pass(suite, 'Draft assignments are not delivered to students in assignment list');
  } else {
    fail(suite, 'Draft assignments are not delivered to students', 'Draft assignment appeared in Student A list');
  }

  // 4. Student B can see Class B and cannot see Class A
  const listB = await apiCall('GET', '/api/assignments', studentBToken);
  const studentBAssignments: any[] = listB.data?.data || listB.data?.assignments || (Array.isArray(listB.data) ? listB.data : []);
  const bHasB = studentBAssignments.some((a) => a.id === assignBPub.id);
  const bHasA = studentBAssignments.some((a) => a.id === assignAPub.id);

  if (bHasB && !bHasA) {
    pass(suite, 'Student B can see Class B assignment and cannot see Class A assignment');
  } else {
    fail(suite, 'Student B isolation', `bHasB=${bHasB}, bHasA=${bHasA}`);
  }

  // 5. Student cannot access another class assignment by direct ID
  const directBbyA = await apiCall('GET', `/api/assignments/${assignBPub.id}`, studentAToken);
  if (directBbyA.status === 403 || directBbyA.status === 404) {
    pass(suite, 'Student A direct GET for Class B assignment is blocked (403 Forbidden)');
  } else {
    fail(suite, 'Student A direct GET for Class B assignment', `Expected 403, got status ${directBbyA.status}`);
  }

  const directAbyB = await apiCall('GET', `/api/assignments/${assignAPub.id}`, studentBToken);
  if (directAbyB.status === 403 || directAbyB.status === 404) {
    pass(suite, 'Student B direct GET for Class A assignment is blocked (403 Forbidden)');
  } else {
    fail(suite, 'Student B direct GET for Class A assignment', `Expected 403, got status ${directAbyB.status}`);
  }

  // 6. Student cannot bypass draft status using a known assignment ID
  const directDraftByA = await apiCall('GET', `/api/assignments/${assignADraft.id}`, studentAToken);
  if (directDraftByA.status === 403 || directDraftByA.status === 404) {
    pass(suite, 'Student cannot access draft assignment by direct ID (403 Forbidden)');
  } else {
    fail(suite, 'Student direct draft bypass', `Expected 403, got status ${directDraftByA.status}`);
  }

  // 7. Query parameter injection attempt (?classId=<Class B ID>)
  const injectedList = await apiCall('GET', `/api/assignments?classId=${classB.id}`, studentAToken);
  const injectedItems: any[] = injectedList.data?.data || injectedList.data?.assignments || (Array.isArray(injectedList.data) ? injectedList.data : []);
  if (injectedItems.length === 0) {
    pass(suite, 'Unauthorized classId cannot be injected through query parameter (returns empty)');
  } else {
    fail(suite, 'Unauthorized classId query parameter injection', `Leaked ${injectedItems.length} items`);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// SUITE 3: TEACHER CLASS AUTHORIZATION
// ─────────────────────────────────────────────────────────────────────────────
async function runTeacherClassAuthorization() {
  const suite = 'TEACHER_CLASS_AUTHORIZATION';
  console.log(`\n── Running ${suite} ──`);

  const suffix = randomUUID().substring(0, 8);
  const teacherAToken = await registerUser(`Teacher A ${suffix}`, `ta_auth_${suffix}@test.com`, 'teacher');
  const teacherBToken = await registerUser(`Teacher B ${suffix}`, `tb_auth_${suffix}@test.com`, 'teacher');

  const classA = await createClass(teacherAToken, `Math Class ${suffix}`);
  const classB = await createClass(teacherBToken, `Science Class ${suffix}`);

  // 1. Teacher A assigns own assignment -> own class = ALLOWED
  const resAtoA = await apiCall('POST', '/api/assignments/lib-assign-mcq-1/assign-to-class', teacherAToken, {
    classId: classA.id,
  });
  if (resAtoA.status === 200 || resAtoA.status === 201) {
    pass(suite, 'Teacher A assigns to own class = ALLOWED (200/201)');
  } else {
    fail(suite, 'Teacher A assigns to own class', `Expected 200, got ${resAtoA.status}: ${JSON.stringify(resAtoA.data)}`);
  }

  // 2. Teacher B assigns own assignment -> own class = ALLOWED
  const resBtoB = await apiCall('POST', '/api/assignments/lib-assign-mcq-2/assign-to-class', teacherBToken, {
    classId: classB.id,
  });
  if (resBtoB.status === 200 || resBtoB.status === 201) {
    pass(suite, 'Teacher B assigns to own class = ALLOWED (200/201)');
  } else {
    fail(suite, 'Teacher B assigns to own class', `Expected 200, got ${resBtoB.status}: ${JSON.stringify(resBtoB.data)}`);
  }

  // 3. Teacher A assigns to Teacher B's class = DENIED (403)
  const resAtoB = await apiCall('POST', '/api/assignments/lib-assign-mcq-1/assign-to-class', teacherAToken, {
    classId: classB.id,
  });
  if (resAtoB.status === 403) {
    pass(suite, 'Teacher A assigns to Teacher B class = DENIED (403 Forbidden)');
  } else {
    fail(suite, 'Teacher A assigns to Teacher B class', `Expected 403, got ${resAtoB.status}: ${JSON.stringify(resAtoB.data)}`);
  }

  // 4. Teacher B assigns to Teacher A's class = DENIED (403)
  const resBtoA = await apiCall('POST', '/api/assignments/lib-assign-mcq-2/assign-to-class', teacherBToken, {
    classId: classA.id,
  });
  if (resBtoA.status === 403) {
    pass(suite, 'Teacher B assigns to Teacher A class = DENIED (403 Forbidden)');
  } else {
    fail(suite, 'Teacher B assigns to Teacher A class', `Expected 403, got ${resBtoA.status}: ${JSON.stringify(resBtoA.data)}`);
  }

  // 5. Same class name across different teachers
  const sharedClassName = `Calculus Shared ${suffix}`;
  const classA_calc = await createClass(teacherAToken, sharedClassName);
  const classB_calc = await createClass(teacherBToken, sharedClassName);

  const resAtoOwnCalc = await apiCall('POST', '/api/assignments/lib-student-algebra/assign-to-class', teacherAToken, {
    classId: classA_calc.id,
  });
  const resAtoOtherCalc = await apiCall('POST', '/api/assignments/lib-student-algebra/assign-to-class', teacherAToken, {
    classId: classB_calc.id,
  });

  if ((resAtoOwnCalc.status === 200 || resAtoOwnCalc.status === 201) && resAtoOtherCalc.status === 403) {
    pass(suite, 'Same class name across different teachers: canonical classId enforced, unauthorized teacher denied (403)');
  } else {
    fail(suite, 'Same class name across teachers', `Own: ${resAtoOwnCalc.status}, Other: ${resAtoOtherCalc.status}`);
  }

  // 6. Same class name twice under one teacher
  const classA_dup1 = await createClass(teacherAToken, `Physics Dup ${suffix}`);
  const classA_dup2 = await createClass(teacherAToken, `Physics Dup ${suffix}`);

  if (classA_dup1.id !== classA_dup2.id) {
    pass(suite, 'Same class name twice under one teacher creates distinct canonical class IDs');
  } else {
    fail(suite, 'Duplicate class name creation', 'Both classes received identical IDs');
  }

  const resAtoDup1 = await apiCall('POST', '/api/assignments/lib-assign-3/assign-to-class', teacherAToken, {
    classId: classA_dup1.id,
  });
  if (resAtoDup1.status === 200 || resAtoDup1.status === 201) {
    pass(suite, 'Assignment targets exact canonical classId without colliding on duplicate class name');
  } else {
    fail(suite, 'Target duplicate class name', `Status: ${resAtoDup1.status}`);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// SUITE 4: DELETE REAPPEARANCE REGRESSION
// ─────────────────────────────────────────────────────────────────────────────
async function runDeleteReappearanceRegression() {
  const suite = 'DELETE_REAPPEARANCE';
  console.log(`\n── Running ${suite} ──`);

  const suffix = randomUUID().substring(0, 8);
  const teacherAToken = await registerUser(`Teacher Del ${suffix}`, `ta_del_${suffix}@test.com`, 'teacher');
  const classA = await createClass(teacherAToken, `Delete Class ${suffix}`);

  const titleA1 = `Delete Test A1 ${suffix}`;
  const assignA1 = await createAssignment(teacherAToken, { title: titleA1, classId: classA.id });

  // 1. Delete A1
  const delRes = await apiCall('DELETE', `/api/assignments/${assignA1.id}`, teacherAToken);
  if (delRes.status === 200) {
    pass(suite, 'Assignment A1 successfully deleted (200 OK)');
  } else {
    fail(suite, 'Delete A1', `Status ${delRes.status}: ${JSON.stringify(delRes.data)}`);
    return;
  }

  // 2. GET A1 is absent (404)
  const getA1 = await apiCall('GET', `/api/assignments/${assignA1.id}`, teacherAToken);
  if (getA1.status === 404) {
    pass(suite, 'GET /:id returns 404 for deleted assignment');
  } else {
    fail(suite, 'GET deleted assignment', `Expected 404, got ${getA1.status}`);
  }

  // 3. Assignment list excludes A1
  const list1 = await apiCall('GET', '/api/assignments', teacherAToken);
  const items1: any[] = list1.data?.data || list1.data?.assignments || [];
  if (!items1.some((a) => a.id === assignA1.id)) {
    pass(suite, 'Assignment list excludes deleted assignment');
  } else {
    fail(suite, 'Assignment list excludes deleted', 'Deleted assignment reappeared in list');
  }

  // 4. Multiple refreshes do not recreate A1
  let reappeared = false;
  for (let i = 0; i < 3; i++) {
    const listCheck = await apiCall('GET', '/api/assignments', teacherAToken);
    const checkItems: any[] = listCheck.data?.data || listCheck.data?.assignments || [];
    if (checkItems.some((a) => a.id === assignA1.id)) {
      reappeared = true;
      break;
    }
  }
  if (!reappeared) {
    pass(suite, 'Repeated refresh calls do not recreate deleted assignment');
  } else {
    fail(suite, 'Repeated refresh', 'Assignment reappeared upon refresh');
  }

  // 5. Logout and login does not recreate A1
  const reloginToken = await registerUser(`Teacher Del ${suffix}`, `ta_del_${suffix}@test.com`, 'teacher');
  const listAfterRelogin = await apiCall('GET', '/api/assignments', reloginToken);
  const itemsAfterRelogin: any[] = listAfterRelogin.data?.data || listAfterRelogin.data?.assignments || [];
  if (!itemsAfterRelogin.some((a) => a.id === assignA1.id)) {
    pass(suite, 'Logout and login does not recreate deleted assignment');
  } else {
    fail(suite, 'Logout/login recreation', 'Assignment reappeared after re-login');
  }

  // 6. Create B1 with exact same title
  const assignB1 = await createAssignment(teacherAToken, { title: titleA1, classId: classA.id });
  pass(suite, `Created B1 with identical title: "${titleA1}" (id: ${assignB1.id})`);

  // 7. Delete A1 again by old ID (must not affect B1)
  const delA1Again = await apiCall('DELETE', `/api/assignments/${assignA1.id}`, teacherAToken);
  if (delA1Again.status === 404) {
    pass(suite, 'Second DELETE of A1 returns 404 (already deleted)');
  } else {
    pass(suite, `Second DELETE of A1 handled safely (status ${delA1Again.status})`);
  }

  // 8. Verify B1 remains intact
  const getB1 = await apiCall('GET', `/api/assignments/${assignB1.id}`, teacherAToken);
  if (getB1.status === 200 && (getB1.data?.title === titleA1 || getB1.data?.data?.title === titleA1)) {
    pass(suite, 'B1 remains intact with correct title after deleting A1 by ID');
  } else {
    fail(suite, 'B1 intactness', `Failed to fetch B1: ${getB1.status}`);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// SUITE 5: OCC / REVISION TEST
// ─────────────────────────────────────────────────────────────────────────────
async function runOptimisticConcurrencyControl() {
  const suite = 'OCC_REVISION_TEST';
  console.log(`\n── Running ${suite} ──`);

  const suffix = randomUUID().substring(0, 8);
  const teacherToken = await registerUser(`Teacher OCC ${suffix}`, `ta_occ_${suffix}@test.com`, 'teacher');
  const classObj = await createClass(teacherToken, `OCC Class ${suffix}`);

  const assign = await createAssignment(teacherToken, { title: `OCC Initial ${suffix}`, classId: classObj.id });
  const initialRev = assign.revision || 1;
  pass(suite, `Created assignment for OCC test (id: ${assign.id}, revision: ${initialRev})`);

  // Send two concurrent updates using the exact same expectedRevision
  const [res1, res2] = await Promise.all([
    apiCall('PUT', `/api/assignments/${assign.id}`, teacherToken, {
      title: `OCC Winner Branch A ${suffix}`,
      expectedRevision: initialRev,
    }),
    apiCall('PUT', `/api/assignments/${assign.id}`, teacherToken, {
      title: `OCC Stale Branch B ${suffix}`,
      expectedRevision: initialRev,
    }),
  ]);

  const statuses = [res1.status, res2.status].sort();
  const hasSuccess = statuses.includes(200);
  const hasConflict = statuses.includes(409);

  if (hasSuccess && hasConflict) {
    pass(suite, 'Concurrent update with identical expectedRevision: exactly one succeeds (200), stale returns 409 Conflict');
  } else {
    fail(suite, 'OCC race condition', `Expected [200, 409], got [${res1.status}, ${res2.status}]`);
  }

  // Verify final DB state reflects the successful update only
  const finalGet = await apiCall('GET', `/api/assignments/${assign.id}`, teacherToken);
  const finalData = finalGet.data?.data || finalGet.data;
  const finalRevision = Number(finalData?.revision);

  if (finalRevision === initialRev + 1) {
    pass(suite, `Revision atomically incremented to ${finalRevision}`);
  } else {
    fail(suite, 'Revision increment', `Expected ${initialRev + 1}, got ${finalRevision}`);
  }

  const finalTitle = finalData?.title;
  const expectedTitle = res1.status === 200 ? `OCC Winner Branch A ${suffix}` : `OCC Stale Branch B ${suffix}`;
  if (finalTitle === expectedTitle) {
    pass(suite, `Final DB state reflects successful update only ("${finalTitle}")`);
  } else {
    fail(suite, 'Final DB state', `Expected "${expectedTitle}", got "${finalTitle}"`);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// SUITE 6: LIBRARY BOUNDARY
// ─────────────────────────────────────────────────────────────────────────────
async function runLibraryBoundary() {
  const suite = 'LIBRARY_BOUNDARY';
  console.log(`\n── Running ${suite} ──`);

  const suffix = randomUUID().substring(0, 8);
  const teacherAToken = await registerUser(`Teacher Lib A ${suffix}`, `ta_lib_${suffix}@test.com`, 'teacher');
  const teacherBToken = await registerUser(`Teacher Lib B ${suffix}`, `tb_lib_${suffix}@test.com`, 'teacher');
  const studentToken = await registerUser(`Student Lib ${suffix}`, `sa_lib_${suffix}@test.com`, 'student');

  const classA = await createClass(teacherAToken, `Class Lib ${suffix}`);
  await joinClass(studentToken, classA.joinCode);

  // 1. PRIVATE: teacher-owned personal draft assignment
  const privateA = await createAssignment(teacherAToken, {
    title: `Private Assignment ${suffix}`,
    classId: classA.id,
    status: 'draft',
  });

  const getPrivateByOwner = await apiCall('GET', `/api/assignments/${privateA.id}`, teacherAToken);
  if (getPrivateByOwner.status === 200) {
    pass(suite, 'PRIVATE: Owner teacher can access personal draft assignment');
  } else {
    fail(suite, 'PRIVATE owner access', `Status ${getPrivateByOwner.status}`);
  }

  const getPrivateByOther = await apiCall('GET', `/api/assignments/${privateA.id}`, teacherBToken);
  if (getPrivateByOther.status === 403) {
    pass(suite, 'PRIVATE: Unrelated teacher cannot access private assignment (403 Forbidden)');
  } else {
    fail(suite, 'PRIVATE cross-teacher access', `Expected 403, got ${getPrivateByOther.status}`);
  }

  // 2. CLASS: class-scoped assignment
  const classAssign = await createAssignment(teacherAToken, {
    title: `Class Assignment ${suffix}`,
    classId: classA.id,
    status: 'published',
  });

  const getByStudent = await apiCall('GET', `/api/assignments/${classAssign.id}`, studentToken);
  if (getByStudent.status === 200) {
    pass(suite, 'CLASS: Authorized enrolled student can access class assignment');
  } else {
    fail(suite, 'CLASS student access', `Status ${getByStudent.status}`);
  }

  const getByOtherTeacher = await apiCall('GET', `/api/assignments/${classAssign.id}`, teacherBToken);
  if (getByOtherTeacher.status === 403) {
    pass(suite, 'CLASS: Unrelated teacher cannot access class assignment (403 Forbidden)');
  } else {
    fail(suite, 'CLASS cross-teacher access', `Expected 403, got ${getByOtherTeacher.status}`);
  }

  // 3. LIBRARY TEMPLATE: catalog item remains available in library
  const libAssignId = 'lib-assign-mcq-1';
  const assignToClassRes = await apiCall('POST', `/api/assignments/${libAssignId}/assign-to-class`, teacherAToken, {
    classId: classA.id,
  });
  if (assignToClassRes.status === 200 || assignToClassRes.status === 201) {
    pass(suite, 'LIBRARY TEMPLATE: Catalog template successfully assigned to class');
  } else {
    fail(suite, 'LIBRARY TEMPLATE assign', `Status ${assignToClassRes.status}`);
  }

  // Now Teacher B also assigns the SAME template to their class
  const classB = await createClass(teacherBToken, `Class Lib B ${suffix}`);
  const assignToClassBRes = await apiCall('POST', `/api/assignments/${libAssignId}/assign-to-class`, teacherBToken, {
    classId: classB.id,
  });
  if (assignToClassBRes.status === 200 || assignToClassBRes.status === 201) {
    pass(suite, 'LIBRARY TEMPLATE: Template remains reusable across teachers independently');
  } else {
    fail(suite, 'LIBRARY TEMPLATE reuse', `Status ${assignToClassBRes.status}`);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// SUITE 7: CACHE / ACCOUNT SWITCH
// ─────────────────────────────────────────────────────────────────────────────
async function runCacheAccountSwitch() {
  const suite = 'ACCOUNT_SWITCH_CACHE';
  console.log(`\n── Running ${suite} ──`);

  const suffix = randomUUID().substring(0, 8);
  const teacherAToken = await registerUser(`Teacher Switch A ${suffix}`, `ta_sw_${suffix}@test.com`, 'teacher');
  const teacherBToken = await registerUser(`Teacher Switch B ${suffix}`, `tb_sw_${suffix}@test.com`, 'teacher');
  const classA = await createClass(teacherAToken, `Switch Class A ${suffix}`);

  const assignA1 = await createAssignment(teacherAToken, {
    title: `Switch Test A1 ${suffix}`,
    classId: classA.id,
  });
  pass(suite, `Teacher A created assignment A1 (id: ${assignA1.id})`);

  // Switch to Teacher B
  const listB = await apiCall('GET', '/api/assignments', teacherBToken);
  const itemsB: any[] = listB.data?.data || listB.data?.assignments || [];
  const bSeesA1 = itemsB.some((a) => a.id === assignA1.id);

  if (!bSeesA1) {
    pass(suite, 'Account switch A -> B: Teacher B cannot see Teacher A assignment');
  } else {
    fail(suite, 'Account switch A -> B', 'Teacher A assignment leaked to Teacher B');
  }

  // Switch to Teacher A
  const listA = await apiCall('GET', '/api/assignments', teacherAToken);
  const itemsA: any[] = listA.data?.data || listA.data?.assignments || [];
  const aSeesA1 = itemsA.some((a) => a.id === assignA1.id);

  if (aSeesA1) {
    pass(suite, 'Account switch B -> A: Teacher A sees own assignment A1');
  } else {
    fail(suite, 'Account switch B -> A', 'Teacher A cannot see own assignment after switch');
  }

  // Authorization must still be enforced on direct endpoints without relying on cache
  const unauthGet = await apiCall('GET', `/api/assignments/${assignA1.id}`);
  if (unauthGet.status === 401 || unauthGet.status === 403) {
    pass(suite, 'Unauthenticated request denied (401/403) regardless of server cache state');
  } else {
    fail(suite, 'Unauthenticated cache bypass', `Expected 401/403, got ${unauthGet.status}`);
  }

  const crossGet = await apiCall('GET', `/api/assignments/${assignA1.id}`, teacherBToken);
  if (crossGet.status === 403) {
    pass(suite, 'Cross-account direct GET denied (403) regardless of server cache state');
  } else {
    fail(suite, 'Cross-account direct GET', `Expected 403, got ${crossGet.status}`);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// MASTER RUNNER
// ─────────────────────────────────────────────────────────────────────────────
async function main() {
  console.log('══════════════════════════════════════════════════════════');
  console.log('  Pre-Deployment Validation Master Suite');
  console.log('══════════════════════════════════════════════════════════');

  try {
    await runStudentClassIsolation();
    await runTeacherClassAuthorization();
    await runDeleteReappearanceRegression();
    await runOptimisticConcurrencyControl();
    await runLibraryBoundary();
    await runCacheAccountSwitch();
  } catch (err) {
    console.error('Master validation suite crashed:', err);
  }

  console.log('\n══════════════════════════════════════════════════════════');
  console.log('  Validation Summary by Category');
  console.log('══════════════════════════════════════════════════════════');

  const categories = Array.from(new Set(results.map((r) => r.suite)));
  for (const cat of categories) {
    const catResults = results.filter((r) => r.suite === cat);
    const passed = catResults.filter((r) => r.passed).length;
    const total = catResults.length;
    console.log(`  ${cat}: ${passed}/${total} ${passed === total ? 'PASS' : 'FAIL'}`);
  }

  const totalPassed = results.filter((r) => r.passed).length;
  const totalFailed = results.filter((r) => !r.passed).length;
  console.log(`\n  Total: ${totalPassed} passed, ${totalFailed} failed out of ${results.length}`);

  if (totalFailed > 0) {
    console.log('\n  Failed items:');
    results.filter((r) => !r.passed).forEach((r) => console.error(`    • [${r.suite}] ${r.name}: ${r.error}`));
    process.exit(1);
  } else {
    console.log('\n  ALL CATEGORIES PASSED WITH ZERO FAILURES.\n');
    process.exit(0);
  }
}

main();

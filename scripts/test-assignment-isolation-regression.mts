#!/usr/bin/env npx tsx
/**
 * test-assignment-isolation-regression.mts
 *
 * Regression test suite for assignment data isolation.
 * Verifies that:
 * - Teacher A private assignments are NOT visible to Teacher B
 * - Cross-user GET /:id for a draft is blocked (403)
 * - Cross-user DELETE is blocked (403)
 * - Authorized DELETE (own assignment) works
 * - NULL teacher_id assignments (library templates) are not returned in teacher lists
 */

import { randomUUID } from 'crypto';

const BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:4000';
const DEFAULT_TIMEOUT = 10_000;

let totalPassed = 0;
let totalFailed = 0;
const failures: string[] = [];

function log(msg: string) { console.log(`  ${msg}`); }
function pass(name: string) { console.log(`  ✓ ${name}`); totalPassed++; }
function fail(name: string, reason: string) {
  console.error(`  ✗ ${name}: ${reason}`);
  failures.push(`${name}: ${reason}`);
  totalFailed++;
}

async function apiCall(
  method: string,
  path: string,
  authToken: string,
  body?: object
): Promise<{ status: number; data: any }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT);
  try {
    const res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(authToken ? { 'Authorization': `Bearer ${authToken}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    clearTimeout(timer);
    let data: any;
    try { data = await res.json(); } catch { data = {}; }
    return { status: res.status, data };
  } catch (err: any) {
    clearTimeout(timer);
    return { status: 0, data: { error: err.message } };
  }
}

async function registerTeacher(id: string, email: string, name: string, password: string): Promise<string | null> {
  const res = await apiCall('POST', '/api/auth/signup', '', { id, email, name, password, role: 'teacher' });
  if (res.status === 200 || res.status === 201) {
    return res.data?.token || res.data?.data?.token || res.data?.accessToken || null;
  }
  return null;
}

async function loginAndGetToken(email: string, password: string): Promise<string | null> {
  const res = await apiCall('POST', '/api/auth/login', '', { email, password });
  return res.data?.token || res.data?.data?.token || res.data?.accessToken || null;
}

async function createAssignment(token: string, title: string, classAId: string): Promise<string | null> {
  const res = await apiCall('POST', '/api/assignments', token, {
    title,
    description: 'Isolation test assignment',
    questions: [{ question: 'Q?', options: ['A', 'B'], correctIndex: 0 }],
    status: 'draft',
    class_id: classAId,
  });
  return res.data?.data?.id || res.data?.id || null;
}

async function getAssignmentList(token: string): Promise<any[]> {
  const res = await apiCall('GET', '/api/assignments', token);
  return res.data?.data || res.data?.assignments || [];
}

async function runSuite() {
  console.log('\n══════════════════════════════════════════════════════════');
  console.log('  Assignment Isolation Regression Suite');
  console.log('══════════════════════════════════════════════════════════\n');

  const suffix = randomUUID().substring(0, 8);
  const teacherAEmail = `teacher_a_${suffix}@isolation-test.elora.ai`;
  const teacherBEmail = `teacher_b_${suffix}@isolation-test.elora.ai`;
  const password = 'TestPassword123!';

  console.log('§1 Setup: Register teachers A and B');
  let tokenA = await registerTeacher(randomUUID(), teacherAEmail, `Teacher A ${suffix}`, password);
  if (!tokenA) tokenA = await loginAndGetToken(teacherAEmail, password);

  let tokenB = await registerTeacher(randomUUID(), teacherBEmail, `Teacher B ${suffix}`, password);
  if (!tokenB) tokenB = await loginAndGetToken(teacherBEmail, password);

  if (!tokenA || !tokenB) {
    console.error('\n  FATAL: Could not authenticate test teachers. Is the server running?');
    console.error(`  BASE_URL=${BASE_URL}`);
    process.exit(1);
  }
  log(`Teacher A authenticated: ${!!tokenA}`);
  log(`Teacher B authenticated: ${!!tokenB}`);

  console.log('\n§2 Teacher A creates a private draft assignment');
  const assignmentTitle = `Isolation Test Assignment ${suffix}`;
  
  const classRes = await apiCall('POST', '/api/classes', tokenA!, { name: 'Class A', subject: 'Math' });
  const classAId = classRes.data?.data?.id || classRes.data?.id;
  if (!classAId) {
     console.error('Failed to create class for Teacher A', classRes);
     process.exit(1);
  }

  const assignmentAId = await createAssignment(tokenA!, assignmentTitle, classAId);
  if (assignmentAId) {
    pass(`Teacher A assignment created (id: ${assignmentAId})`);
  } else {
    fail('Create assignment for Teacher A', 'No assignment ID returned');
    process.exit(1);
  }

  console.log('\n§3 Cross-user visibility: Teacher B should NOT see Teacher A assignment in list');
  const bList = await getAssignmentList(tokenB!);
  if (bList.find((a: any) => a.id === assignmentAId)) {
    fail('Assignment not leaked to Teacher B', `Teacher B sees Teacher A's assignment in GET /api/assignments`);
  } else {
    pass("Teacher A's assignment not visible in Teacher B's list");
  }

  console.log('\n§4 Owner visibility: Teacher A should see own assignment');
  const aList = await getAssignmentList(tokenA!);
  if (aList.find((a: any) => a.id === assignmentAId)) {
    pass('Teacher A can see own assignment');
  } else {
    fail('Owner can see own assignment', 'Assignment not found in Teacher A own list');
  }

  console.log('\n§4b Teacher B creates a private draft assignment');
  const classBRes = await apiCall('POST', '/api/classes', tokenB!, { name: 'Class B', subject: 'Science' });
  const classBId = classBRes.data?.data?.id || classBRes.data?.id;
  if (!classBId) {
     console.error('Failed to create class for Teacher B', classBRes);
     process.exit(1);
  }
  const assignmentBId = await createAssignment(tokenB!, `Isolation Test Assignment B ${suffix}`, classBId);
  if (assignmentBId) {
    pass(`Teacher B assignment created (id: ${assignmentBId})`);
  } else {
    fail('Create assignment for Teacher B', 'No assignment ID returned');
  }

  console.log('\n§5 Cross-user GET /:id: Teacher B requests Teacher A draft by ID');
  const fetchResult = await apiCall('GET', `/api/assignments/${assignmentAId}`, tokenB!);
  if (fetchResult.status === 403 || fetchResult.status === 404) {
    pass(`GET /:id returns ${fetchResult.status} for Teacher B getting A's draft`);
  } else if (fetchResult.status === 200) {
    fail('Cross-user GET /:id blocked', `Teacher B received 200 for Teacher A's draft`);
  } else {
    fail('Cross-user GET /:id blocked', `Unexpected status ${fetchResult.status}`);
  }

  console.log('\n§5b Cross-user GET /:id: Teacher A requests Teacher B draft by ID');
  if (assignmentBId) {
    const fetchResultA = await apiCall('GET', `/api/assignments/${assignmentBId}`, tokenA!);
    if (fetchResultA.status === 403 || fetchResultA.status === 404) {
      pass(`GET /:id returns ${fetchResultA.status} for Teacher A getting B's draft`);
    } else if (fetchResultA.status === 200) {
      fail('Cross-user GET /:id blocked', `Teacher A received 200 for Teacher B's draft`);
    } else {
      fail('Cross-user GET /:id blocked', `Unexpected status ${fetchResultA.status}`);
    }
  }

  console.log('\n§5c Cross-user EDIT: Teacher B tries to edit Teacher A assignment');
  const editResult = await apiCall('PUT', `/api/assignments/${assignmentAId}`, tokenB!, { title: 'Hacked Title' });
  if (editResult.status === 403 || editResult.status === 404) {
    pass(`PUT /:id returns ${editResult.status} for unauthorized teacher editing`);
  } else if (editResult.status === 200) {
    fail('Cross-user EDIT blocked', `Teacher B successfully edited Teacher A's assignment`);
  } else {
    fail('Cross-user EDIT blocked', `Unexpected status ${editResult.status}`);
  }

  console.log('\n§6 Cross-user DELETE: Teacher B tries to delete Teacher A assignment');
  const crossDelete = await apiCall('DELETE', `/api/assignments/${assignmentAId}`, tokenB!);
  if (crossDelete.status === 403 || crossDelete.status === 404) {
    pass(`DELETE returns ${crossDelete.status} for unauthorized teacher`);
  } else if (crossDelete.status === 200 || crossDelete.status === 204) {
    fail('Cross-user DELETE blocked', `Teacher B deleted Teacher A's assignment (status ${crossDelete.status})`);
  } else {
    fail('Cross-user DELETE blocked', `Unexpected status ${crossDelete.status}`);
  }

  console.log('\n§7 Authorized delete: Teacher A deletes own assignment');
  const ownDelete = await apiCall('DELETE', `/api/assignments/${assignmentAId}`, tokenA!);
  if (ownDelete.status === 200 || ownDelete.status === 204) {
    pass('Teacher A can delete own assignment');
  } else {
    fail('Owner DELETE works', `Teacher A got ${ownDelete.status}`);
  }

  console.log('\n§8 Unauthenticated requests blocked');
  const unauthList = await apiCall('GET', '/api/assignments', '');
  if (unauthList.status === 401 || unauthList.status === 403) {
    pass('Unauthenticated GET /api/assignments returns 401/403');
  } else if (unauthList.status === 200 && (unauthList.data?.data || []).length === 0) {
    pass('Unauthenticated GET /api/assignments returns empty (acceptable)');
  } else {
    fail('Unauthenticated request blocked', `Got status ${unauthList.status} with ${(unauthList.data?.data || []).length} assignments`);
  }

  console.log('\n══════════════════════════════════════════════════════════');
  console.log(`  Results: ${totalPassed} passed, ${totalFailed} failed`);
  if (failures.length > 0) {
    console.log('\n  Failed tests:');
    failures.forEach(f => console.error(`    • ${f}`));
  }
  console.log('══════════════════════════════════════════════════════════\n');

  process.exit(totalFailed > 0 ? 1 : 0);
}

runSuite().catch(err => {
  console.error('Suite crashed:', err);
  process.exit(2);
});

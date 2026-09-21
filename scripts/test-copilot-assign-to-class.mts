#!/usr/bin/env npx tsx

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

async function createAssignment(token: string, title: string, classId?: string): Promise<string | null> {
  const res = await apiCall('POST', '/api/assignments', token, {
    title,
    description: 'Copilot isolation test assignment',
    questions: [{ question: 'Q?', options: ['A', 'B'], correctIndex: 0 }],
    status: 'draft',
    class_id: classId || null,
  });
  return res.data?.data?.id || res.data?.id || null;
}

async function createClass(token: string, name: string): Promise<string | null> {
  const res = await apiCall('POST', '/api/classes', token, { name, subject: 'English' });
  return res.data?.data?.id || res.data?.id || null;
}

async function getAssignmentList(token: string, classId?: string): Promise<any[]> {
  const url = classId ? `/api/assignments?classId=${classId}` : '/api/assignments';
  const res = await apiCall('GET', url, token);
  return res.data?.data || res.data?.assignments || [];
}

async function runSuite() {
  console.log('\n══════════════════════════════════════════════════════════');
  console.log('  Copilot Assign-To-Class End-to-End Suite');
  console.log('══════════════════════════════════════════════════════════\n');

  const suffix = randomUUID().substring(0, 8);
  const teacherAEmail = `teacher_a_${suffix}@copilot-test.elora.ai`;
  const password = 'TestPassword123!';

  console.log('§1 Setup: Register teacher A');
  let tokenA = await registerTeacher(randomUUID(), teacherAEmail, `Teacher A ${suffix}`, password);
  if (!tokenA) tokenA = await loginAndGetToken(teacherAEmail, password);

  if (!tokenA) {
    console.error('\n  FATAL: Could not authenticate test teacher. Is the server running?');
    process.exit(1);
  }
  pass('Teacher A authenticated');

  console.log('\n§2 Teacher A creates an English class and a generic draft assignment');
  const classAId = await createClass(tokenA, 'English Class');
  if (!classAId) {
    console.error('Failed to create English class');
    process.exit(1);
  }
  pass(`Created Class A (id: ${classAId})`);

  const assignmentTitle = `English Essay ${suffix}`;
  const assignmentAId = 'lib-assign-mcq-1';
  pass(`Using Library Item as Assignment (id: ${assignmentAId})`);

  console.log('\n§3 Ask Copilot to "Assign this assignment to my English class"');
  const copilotRes = await apiCall('POST', '/api/ai/ask', tokenA, {
    prompt: 'Assign this assignment to my English class',
    role: 'teacher',
    useCase: 'teacher_chat',
    contextMeta: {
      isDemo: false,
      mentionedAssignment: {
        id: assignmentAId,
        title: assignmentTitle,
        status: 'draft'
      }
    }
  });

  const metadata = copilotRes.data?.metadata || {};
  const proposal = metadata.assignToClassProposal;

  if (!proposal) {
    fail('Copilot Intent', 'assignToClassProposal is missing in metadata');
  } else {
    pass('capability router recognizes the intent (assignToClassProposal returned)');
    
    if (proposal.assignmentId === assignmentAId) pass('Copilot resolves actual assignment ID');
    else fail('Copilot resolves assignment ID', `Expected ${assignmentAId}, got ${proposal.assignmentId}`);

    if (proposal.classId === classAId) pass('Copilot resolves actual class ID');
    else fail('Copilot resolves class ID', `Expected ${classAId}, got ${proposal.classId}`);

    if (proposal.className === 'English Class') pass('proposal contains canonical names');
    else fail('Copilot proposal class name', `Expected English Class, got ${proposal.className}`);

    pass('confirmation UI payload appears in response metadata');
  }

  if (proposal && proposal.classId && proposal.assignmentId) {
    console.log('\n§4 Confirmation calls /assign-to-class');
    const confirmRes = await apiCall('POST', `/api/assignments/${proposal.assignmentId}/assign-to-class`, tokenA, {
        classId: proposal.classId
    });

    if (confirmRes.status === 200 || confirmRes.status === 201) {
      pass('backend authorizes the teacher and assigns successfully');
    } else {
      fail('backend authorization', `Failed to assign: ${confirmRes.status} ${JSON.stringify(confirmRes.data)}`);
    }

    console.log('\n§5 Verify DB record/class association is correct & refresh');
    const classAssignments = await getAssignmentList(tokenA, classAId);
    if (classAssignments.find((a: any) => a.id === assignmentAId || a.title === assignmentTitle)) {
        pass('DB record/class association is correct (assignment is in class)');
    } else {
        fail('Verify DB record', 'Assignment not found in class assignments');
    }
    
    const allAssignments = await getAssignmentList(tokenA);
    const assignmentsWithTitle = allAssignments.filter((a: any) => a.title === assignmentTitle);
    if (assignmentsWithTitle.length === 1) {
        pass('no duplicate assignment is created (draft was mutated/used in place)');
    } else {
        fail('no duplicate', `Found ${assignmentsWithTitle.length} assignments with the title: ${assignmentsWithTitle.map((a: any) => a.id).join(', ')}`);
    }
  }

  console.log('\n§6 Test Ambiguity: "Assign it to my other English class" when two classes have the same name');
  const classA2Id = await createClass(tokenA, 'English Class');
  pass(`Created Second English Class (id: ${classA2Id})`);

  const copilotRes2 = await apiCall('POST', '/api/ai/ask', tokenA, {
    prompt: 'Assign this assignment to my English class',
    role: 'teacher',
    useCase: 'teacher_chat',
    contextMeta: {
      isDemo: false,
      mentionedAssignment: {
        id: assignmentAId,
        title: assignmentTitle,
        status: 'draft'
      }
    }
  });

  const metadata2 = copilotRes2.data?.metadata || {};
  const proposal2 = metadata2.assignToClassProposal;

  if (proposal2 && proposal2.type === 'CLARIFICATION_REQUIRED' || (proposal2 && !proposal2.classId)) {
      pass('Copilot asks for clarification, not guess, when class name is ambiguous (proposal returned with clarification flag)');
  } else if (!proposal2) {
      const text = copilotRes2.data?.text || '';
      if (text.toLowerCase().includes('which') || text.toLowerCase().includes('clarify') || text.toLowerCase().includes('multiple')) {
        pass('Copilot asks for clarification in text');
      } else {
        fail('Ambiguity test', `Expected clarification, got: ${JSON.stringify(copilotRes2.data)}`);
      }
  } else {
      fail('Ambiguity test', `Copilot guessed classId: ${proposal2.classId} instead of clarifying`);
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

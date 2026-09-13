import fetch from 'node-fetch';

const BASE_URL = 'https://elora-shbe.onrender.com';

interface TestResult {
  step: string;
  url: string;
  method: string;
  requestHeaders: Record<string, string>;
  requestBody?: any;
  status: number;
  statusText: string;
  elapsedMs: number;
  response: any;
  passed: boolean;
  notes?: string;
}

const results: TestResult[] = [];

async function makeRequest(
  step: string,
  path: string,
  method: string,
  headers: Record<string, string>,
  body?: any
): Promise<TestResult> {
  const url = `${BASE_URL}${path}`;
  const start = Date.now();
  let status = 0;
  let statusText = '';
  let responseData: any = null;
  let passed = false;
  let notes = '';

  try {
    const res = await fetch(url, {
      method,
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Origin': 'https://e-lora.dev',
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    status = res.status;
    statusText = res.statusText;
    const text = await res.text();
    try {
      responseData = JSON.parse(text);
    } catch {
      responseData = text;
    }
  } catch (err: any) {
    statusText = err?.message || String(err);
    notes = `Fetch error: ${err?.message}`;
  }

  const elapsedMs = Date.now() - start;
  const result: TestResult = {
    step,
    url,
    method,
    requestHeaders: headers,
    requestBody: body,
    status,
    statusText,
    elapsedMs,
    response: responseData,
    passed,
    notes,
  };
  results.push(result);
  return result;
}

async function run() {
  console.log('🚀 Running Production Live Proof Tests against:', BASE_URL);

  // 1. API Health & Baseline
  console.log('\n--- 1. Health check ---');
  let r = await makeRequest(
    'API Health Root',
    '/api',
    'GET',
    {}
  );
  r.passed = r.status === 200 && r.response?.status === 'API is running';
  console.log(`Status: ${r.status} (${r.elapsedMs}ms) - Passed: ${r.passed}`);

  // 2. Unauthenticated Classroom Creation (Fail Closed)
  console.log('\n--- 2. Unauthenticated Classroom Creation ---');
  r = await makeRequest(
    'Classroom Creation (Unauthenticated)',
    '/api/classes',
    'POST',
    {},
    { name: 'Unauth Class', subject: 'Math' }
  );
  r.passed = r.status === 401;
  console.log(`Status: ${r.status} (${r.elapsedMs}ms) - Passed: ${r.passed}`);

  // 3. Header-Only Forged User (Not in DB, Not Demo) -> Fail Closed
  console.log('\n--- 3. Header-Only Forged User ---');
  r = await makeRequest(
    'Classroom Creation (Forged Header User)',
    '/api/classes',
    'POST',
    {
      'x-user-id': 'forged-attacker-uuid-999',
      'x-user-role': 'teacher'
    },
    { name: 'Forged Class', subject: 'Hacking 101' }
  );
  // Production server with recent code returns 401 or 503 (cannot verify session)
  r.passed = (r.status === 401 || r.status === 503);
  console.log(`Status: ${r.status} (${r.elapsedMs}ms) - Passed: ${r.passed}`);

  // 4. Demo Teacher Classroom Creation
  console.log('\n--- 4. Demo Teacher Classroom Creation ---');
  r = await makeRequest(
    'Classroom Creation (Demo Teacher)',
    '/api/classes',
    'POST',
    {
      'x-user-id': 'teacher_1',
      'x-user-role': 'teacher'
    },
    { name: 'Grade 11 Physics Proof', subject: 'Physics', scheduleTime: '09:00 AM' }
  );
  // Demo teacher allowed in demo mode or returns 200/201
  r.passed = r.status === 200 || r.status === 201;
  console.log(`Status: ${r.status} (${r.elapsedMs}ms) - Passed: ${r.passed}`);

  // 5. Copilot Conversation Creation
  console.log('\n--- 5. Copilot Conversation Creation ---');
  r = await makeRequest(
    'Teacher Copilot Conversation Creation',
    '/api/teacher/copilot/conversations',
    'POST',
    {
      'x-user-id': 'teacher_1',
      'x-user-role': 'teacher'
    },
    { title: 'Production Proof Session' }
  );
  r.passed = r.status === 200 || r.status === 201;
  console.log(`Status: ${r.status} (${r.elapsedMs}ms) - Passed: ${r.passed}`);
  const conversationId = r.response?.id || r.response?.conversation?.id;

  // 6. MemoryVault Retrieve
  console.log('\n--- 6. MemoryVault Retrieve ---');
  r = await makeRequest(
    'MemoryVault Retrieve',
    '/api/copilot/retrieve',
    'POST',
    {
      'x-user-id': 'teacher_1',
      'x-user-role': 'teacher'
    },
    { input: 'How is Jordan doing in thermodynamics?', userId: 'teacher_1' }
  );
  r.passed = r.status === 200;
  console.log(`Status: ${r.status} (${r.elapsedMs}ms) - Passed: ${r.passed}`);

  // 7. MemoryVault Store Interaction
  console.log('\n--- 7. MemoryVault Message Store ---');
  r = await makeRequest(
    'MemoryVault Message Store',
    '/api/copilot/message',
    'POST',
    {
      'x-user-id': 'teacher_1',
      'x-user-role': 'teacher'
    },
    { input: 'Test memory interaction', role: 'teacher', metadata: { source: 'proof-test' } }
  );
  r.passed = r.status === 200 || r.status === 201;
  console.log(`Status: ${r.status} (${r.elapsedMs}ms) - Passed: ${r.passed}`);

  // 8. Normal Copilot Question / Chat
  console.log('\n--- 8. Normal Copilot Question ---');
  r = await makeRequest(
    'Copilot Chat Question',
    '/api/llm/teacher_chat',
    'POST',
    {
      'x-user-id': 'teacher_1',
      'x-user-role': 'teacher'
    },
    {
      messages: [{ role: 'user', content: 'Hello, what are my responsibilities today?' }],
      role: 'teacher',
      useCase: 'teacher_chat',
      stream: false
    }
  );
  // May return 200 (response from LLM) or 503/429 depending on provider key, but must NOT fail to fetch or hang
  r.passed = (r.status === 200 || r.status === 503 || r.status === 429);
  console.log(`Status: ${r.status} (${r.elapsedMs}ms) - Passed: ${r.passed}`);

  console.log('\n======================================================================');
  console.log('SUMMARY OF PRODUCTION LIVE PROOFS:');
  console.log('======================================================================');
  console.log(JSON.stringify(results, null, 2));
}

run().catch(console.error);

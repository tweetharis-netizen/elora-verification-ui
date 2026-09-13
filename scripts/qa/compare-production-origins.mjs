/**
 * scripts/qa/compare-production-origins.mjs
 *
 * PHASE 2: Compare both production origins
 * https://e-lora.dev/api/...
 * AND
 * https://elora-shbe.onrender.com/api/...
 */

const origins = [
  'https://e-lora.dev',
  'https://elora-shbe.onrender.com'
];

const endpoints = [
  { path: '/api/auth/login', method: 'POST', body: { email: 'test@example.com', password: 'password123' } },
  { path: '/api/classes', method: 'GET', headers: { 'x-user-id': 'teacher_1', 'x-user-role': 'teacher' } },
  { path: '/api/classes', method: 'POST', body: { name: 'Test Class', subject: 'Math' }, headers: { 'x-user-id': 'teacher_1', 'x-user-role': 'teacher' } },
  { path: '/api/classes', method: 'OPTIONS' },
  { path: '/api/teacher/copilot/conversations', method: 'GET', headers: { 'x-user-id': 'teacher_1', 'x-user-role': 'teacher' } },
  { path: '/api/teacher/copilot/conversations', method: 'POST', body: { title: 'New Conversation' }, headers: { 'x-user-id': 'teacher_1', 'x-user-role': 'teacher' } },
  { path: '/api/teacher/copilot/conversations', method: 'OPTIONS' },
  { path: '/api/copilot/retrieve', method: 'POST', body: { query: 'test' }, headers: { 'x-user-id': 'teacher_1', 'x-user-role': 'teacher' } },
  { path: '/api/copilot/message', method: 'POST', body: { message: 'hello' }, headers: { 'x-user-id': 'teacher_1', 'x-user-role': 'teacher' } },
  { path: '/api/llm/teacher_chat', method: 'POST', body: { message: 'hello' }, headers: { 'x-user-id': 'teacher_1', 'x-user-role': 'teacher' } }
];

async function testEndpoint(origin, ep) {
  const url = `${origin}${ep.path}`;
  const options = {
    method: ep.method,
    headers: {
      'Content-Type': 'application/json',
      ...(ep.headers || {})
    },
    redirect: 'manual'
  };
  if (ep.body && ep.method !== 'GET' && ep.method !== 'OPTIONS') {
    options.body = JSON.stringify(ep.body);
  }

  const start = Date.now();
  try {
    const res = await fetch(url, options);
    const elapsed = Date.now() - start;
    let bodyText = '';
    try {
      bodyText = await res.text();
    } catch (e) {
      bodyText = `[error reading body: ${e.message}]`;
    }

    return {
      status: res.status,
      statusText: res.statusText,
      contentType: res.headers.get('content-type'),
      location: res.headers.get('location'),
      elapsed,
      body: bodyText.slice(0, 200)
    };
  } catch (err) {
    return {
      error: err.message,
      elapsed: Date.now() - start
    };
  }
}

async function main() {
  console.log('Comparing production origins...\n');
  for (const ep of endpoints) {
    console.log(`======================================================================`);
    console.log(`ENDPOINT: ${ep.method} ${ep.path}`);
    console.log(`======================================================================`);
    for (const origin of origins) {
      const res = await testEndpoint(origin, ep);
      console.log(`Origin: ${origin}`);
      if (res.error) {
        console.log(`  ERROR: ${res.error} (${res.elapsed}ms)`);
      } else {
        console.log(`  Status: ${res.status} ${res.statusText} (${res.elapsed}ms)`);
        console.log(`  Content-Type: ${res.contentType}`);
        if (res.location) console.log(`  Location: ${res.location}`);
        console.log(`  Body: ${res.body}`);
      }
    }
    console.log('');
  }
}

main().catch(console.error);

import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const originalCwd = process.cwd();
const envKeys = [
  'NODE_ENV', 'DATABASE_URL', 'SUPABASE_DB_URL', 'SUPABASE_URL',
  'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_KEY',
  'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY',
] as const;
const originalEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
process.env.NODE_ENV = 'test';
for (const key of envKeys.filter((key) => key !== 'NODE_ENV')) delete process.env[key];
const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'elora-auth-route-guards-'));
process.chdir(tempDir);

// Import route modules only after the test has isolated all database configuration.
const copilotRoutes = (await import('../server/routes/copilotFeedback.routes.js')).default;
const remediationRoutes = (await import('../server/routes/remediation.routes.js')).default;
const eloraRoutes = (await import('../server/routes/elora.routes.js')).default;
const googleRoutes = (await import('../server/routes/google.routes.js')).default;
const { db } = await import('../server/db.js');
const previousNodeEnv = originalEnv.NODE_ENV;
const app = express();
app.use(express.json());
app.use('/api/copilot', copilotRoutes);
app.use('/api/remediation', remediationRoutes);
app.use('/api/elora', eloraRoutes);
app.use('/api/auth/google', googleRoutes);

const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const address = server.address();
if (!address || typeof address === 'string') throw new Error('Test server did not bind a TCP port');
const origin = `http://127.0.0.1:${address.port}`;

async function request(method: string, path: string, options: { headers?: Record<string, string>; body?: unknown } = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers ?? {}) };
  const response = await fetch(`${origin}${path}`, {
    method,
    headers,
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
  const text = await response.text();
  let body: any = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: response.status, body };
}

try {
  // Production must reject all identity headers as proof of identity.
  process.env.NODE_ENV = 'production';
  const protectedRequests = [
    ['GET', '/api/remediation', undefined],
    ['GET', '/api/auth/google?teacherId=teacher_1', undefined],
    ['POST', '/api/auth/google/start', undefined],
    ['POST', '/api/remediation/dispatch', { bundleId: 'anything' }],
    ['POST', '/api/remediation/resolve', { bundleId: 'anything' }],
    ['POST', '/api/copilot/message', { input: 'test', role: 'teacher' }],
    ['POST', '/api/copilot/retrieve', { input: 'test', userId: 'another-user' }],
    ['POST', '/api/elora/assignments/suggest-objectives', { topic: 'algebra' }],
    ['POST', '/api/elora/suggestions/student', { studentId: 'another-user' }],
  ] as const;

  for (const [method, path, body] of protectedRequests) {
    const result = await request(method, path, {
      body,
      headers: { 'x-user-id': 'teacher_1', 'x-user-role': 'teacher' },
    });
    assert.equal(result.status, 401, `Expected 401 for header-only request ${method} ${path}; got ${result.status}`);
  }

  // Exact demo identities may be used only by local, non-production tests.
  process.env.NODE_ENV = 'test';
  const records = db.remediationBundles as any[];
  const foreignTeacherBundle = {
    id: 'auth-route-test-foreign-teacher',
    teacher_id: 'teacher_2',
    student_id: 'student_2',
    insight_key: 'test',
    concept_target: 'test',
    scaffolding_prompt: 'test',
    problem_set: [],
    status: 'pending',
    created_at: new Date().toISOString(),
  };
  const ownedBundle = {
    ...foreignTeacherBundle,
    id: 'auth-route-test-owned',
    teacher_id: 'teacher_1',
    student_id: 'student_1',
  };
  records.push(foreignTeacherBundle, ownedBundle);

  try {
    const foreignDispatch = await request('POST', '/api/remediation/dispatch', {
      headers: { 'x-user-id': 'teacher_1', 'x-user-role': 'student' },
      body: { bundleId: foreignTeacherBundle.id },
    });
    assert.equal(foreignDispatch.status, 404, 'Teacher must not dispatch another teacher\'s bundle');
    assert.equal(foreignTeacherBundle.status, 'pending');

    const foreignResolve = await request('POST', '/api/remediation/resolve', {
      headers: { 'x-user-id': 'student_1', 'x-user-role': 'parent' },
      body: { bundleId: foreignTeacherBundle.id },
    });
    assert.equal(foreignResolve.status, 404, 'Student must not resolve another student\'s bundle');
    assert.equal(foreignTeacherBundle.status, 'pending');

    const ownedDispatch = await request('POST', '/api/remediation/dispatch', {
      headers: { 'x-user-id': 'teacher_1' },
      body: { bundleId: ownedBundle.id },
    });
    assert.equal(ownedDispatch.status, 200, 'Teacher can dispatch their own bundle');
    assert.equal(ownedBundle.status, 'dispatched');

    const ownedResolve = await request('POST', '/api/remediation/resolve', {
      headers: { 'x-user-id': 'student_1' },
      body: { bundleId: ownedBundle.id },
    });
    assert.equal(ownedResolve.status, 200, 'Student can resolve their own bundle');
    assert.equal(ownedBundle.status, 'resolved');
  } finally {
    for (let i = records.length - 1; i >= 0; i--) {
      if (records[i]?.id === foreignTeacherBundle.id || records[i]?.id === ownedBundle.id) records.splice(i, 1);
    }
  }

  console.log('✓ Auth API route guards and remediation ownership tests passed.');
} finally {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  process.chdir(originalCwd);
  await fs.rm(tempDir, { recursive: true, force: true });
  for (const key of envKeys) {
    const value = originalEnv[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

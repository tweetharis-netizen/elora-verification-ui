import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import express from 'express';
import jwt from 'jsonwebtoken';
import { once } from 'node:events';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'elora-submission-test-secret-not-for-production';
process.env.DATABASE_URL = 'postgres://elora_test:test@127.0.0.1:1/elora_test';
process.env.SUPABASE_URL = 'http://127.0.0.1:1';
process.env.SUPABASE_ANON_KEY = 'elora-test-anon-key';

const sqlite = new Database(':memory:');
sqlite.exec(`
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    role TEXT NOT NULL,
    is_verified INTEGER DEFAULT 1,
    total_xp INTEGER DEFAULT 0
  );
  CREATE TABLE classes (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    teacher_id TEXT NOT NULL
  );
  CREATE TABLE enrollments (
    id TEXT PRIMARY KEY,
    class_id TEXT NOT NULL,
    student_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active'
  );
  CREATE TABLE assignments (
    id TEXT PRIMARY KEY,
    class_id TEXT,
    teacher_id TEXT,
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    questions TEXT DEFAULT '[]',
    rubric TEXT DEFAULT '',
    subject TEXT,
    topic_tag TEXT,
    reward_xp INTEGER DEFAULT 100,
    reward_badge TEXT DEFAULT 'Scholar',
    google_coursework_id TEXT
  );
  CREATE TABLE submissions (
    id TEXT PRIMARY KEY,
    assignment_id TEXT NOT NULL,
    student_id TEXT NOT NULL,
    content TEXT DEFAULT '',
    status TEXT DEFAULT 'draft',
    ai_check_count INTEGER DEFAULT 0,
    score REAL,
    total_score REAL,
    feedback TEXT,
    submitted_at TEXT
  );
  CREATE TABLE evaluations (
    id TEXT PRIMARY KEY,
    submission_id TEXT NOT NULL,
    score REAL,
    ai_feedback TEXT,
    evaluation_type TEXT,
    draft_content TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);

const insertUser = sqlite.prepare('INSERT INTO users (id, name, email, role) VALUES (?, ?, ?, ?)');
insertUser.run('teacher-a', 'Teacher A', 'teacher-a@test.elora', 'teacher');
insertUser.run('teacher-b', 'Teacher B', 'teacher-b@test.elora', 'teacher');
insertUser.run('student-a', 'Student A', 'student-a@test.elora', 'student');
insertUser.run('student-b', 'Student B', 'student-b@test.elora', 'student');
sqlite.prepare('INSERT INTO classes (id, name, teacher_id) VALUES (?, ?, ?)').run('class-a', 'Class A', 'teacher-a');
sqlite.prepare('INSERT INTO classes (id, name, teacher_id) VALUES (?, ?, ?)').run('class-b', 'Class B', 'teacher-b');
sqlite.prepare('INSERT INTO enrollments (id, class_id, student_id, status) VALUES (?, ?, ?, ?)').run('enroll-a', 'class-a', 'student-a', 'active');
sqlite.prepare('INSERT INTO enrollments (id, class_id, student_id, status) VALUES (?, ?, ?, ?)').run('enroll-b', 'class-b', 'student-b', 'active');
sqlite.prepare('INSERT INTO assignments (id, class_id, teacher_id, title, status, questions, rubric) VALUES (?, ?, ?, ?, ?, ?, ?)').run('assignment-a', 'class-a', 'teacher-a', 'Assignment A', 'published', '[]', 'Clear explanation');
sqlite.prepare('INSERT INTO assignments (id, class_id, teacher_id, title, status, questions, rubric) VALUES (?, ?, ?, ?, ?, ?, ?)').run('assignment-b', 'class-b', 'teacher-b', 'Assignment B', 'published', '[]', 'Clear explanation');
sqlite.prepare('INSERT INTO submissions (id, assignment_id, student_id, content, status, ai_check_count) VALUES (?, ?, ?, ?, ?, ?)').run('submission-a', 'assignment-a', 'student-a', 'Student A answer', 'draft', 0);

const { db } = await import('../server/database.js');
const dbAdapter = db as any;
dbAdapter.get = async (query: string, ...params: any[]) => sqlite.prepare(query).get(...params);
dbAdapter.all = async (query: string, ...params: any[]) => sqlite.prepare(query).all(...params);
dbAdapter.run = async (query: string, ...params: any[]) => sqlite.prepare(query).run(...params);
dbAdapter.prepare = (query: string) => sqlite.prepare(query);

(globalThis as any).__mockGetWithTimeout = async (query: string, _timeoutMs: number, ...params: any[]) =>
  sqlite.prepare(query).get(...params);

const { supabase } = await import('../server/supabase.js');
(supabase as any).auth.getUser = async () => ({
  data: { user: null },
  error: new Error('test: force backend JWT verification'),
});

const { default: submissionsRouter } = await import('../server/routes/submissions.js');
const app = express();
app.use(express.json());
app.use('/api/submissions', submissionsRouter);
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const address = server.address();
if (!address || typeof address === 'string') throw new Error('Test server failed to bind');
const origin = `http://127.0.0.1:${address.port}`;

function authHeaders(userId: string): Record<string, string> {
  const user = sqlite.prepare('SELECT id, email, role FROM users WHERE id = ?').get(userId) as { id: string; email: string; role: string };
  const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, process.env.JWT_SECRET!, { expiresIn: '10m' });
  return { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
}

async function request(method: string, path: string, userId?: string, body?: unknown) {
  const headers = userId ? authHeaders(userId) : { 'content-type': 'application/json' };
  const response = await fetch(`${origin}${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: response.status, body: json };
}

try {
  let result = await request('GET', '/api/submissions/assignment/assignment-a');
  assert.equal(result.status, 401, 'Unauthenticated users cannot list submissions');

  result = await request('GET', '/api/submissions/assignment/assignment-a', 'student-a');
  assert.equal(result.status, 403, 'Students cannot list every submission for an assignment');

  result = await request('GET', '/api/submissions/assignment/assignment-a', 'teacher-a');
  assert.equal(result.status, 200, 'The owning teacher can list submissions');

  result = await request('GET', '/api/submissions/assignment/assignment-a', 'teacher-b');
  assert.equal(result.status, 404, 'A different teacher cannot enumerate another teacher\'s submissions');

  result = await request('GET', '/api/submissions/assignment/assignment-a/student/student-a', 'student-a');
  assert.equal(result.status, 200, 'A student can read their own submission');

  result = await request('GET', '/api/submissions/assignment/assignment-a/student/student-a', 'student-b');
  assert.equal(result.status, 404, 'A student cannot read another student\'s submission');

  result = await request('GET', '/api/submissions/assignment/assignment-a/student/student-a', 'teacher-a');
  assert.equal(result.status, 200, 'The owning teacher can read a submission');

  result = await request('GET', '/api/submissions/assignment/assignment-a/student/student-a', 'teacher-b');
  assert.equal(result.status, 404, 'A different teacher cannot read a submission');

  result = await request('POST', '/api/submissions/submission-a/ai-check', 'student-b');
  assert.equal(result.status, 404, 'A student cannot trigger AI checks on another student\'s work');

  result = await request('POST', '/api/submissions/submission-a/submit', 'student-b');
  assert.equal(result.status, 404, 'A student cannot submit another student\'s work');

  result = await request('POST', '/api/submissions/submission-a/grade', 'student-a', { score: 100 });
  assert.equal(result.status, 403, 'Students cannot grade submissions');

  result = await request('POST', '/api/submissions/submission-a/grade', 'teacher-b', { score: 100 });
  assert.equal(result.status, 404, 'A different teacher cannot grade another teacher\'s submission');

  result = await request('POST', '/api/submissions/submission-a/grade', 'teacher-a', { score: 101 });
  assert.equal(result.status, 400, 'Explicit grading scores above 100 are rejected');

  result = await request('POST', '/api/submissions/submission-a/grade', 'teacher-a', { score: '' });
  assert.equal(result.status, 400, 'Blank explicit grading scores are rejected instead of becoming zero');

  result = await request('POST', '/api/submissions/submission-a/grade', 'teacher-a', { score: 50, feedback: ['not', 'text'] });
  assert.equal(result.status, 400, 'Non-text grading feedback is rejected');

  result = await request('POST', '/api/submissions', 'student-b', {
    id: 'submission-a',
    assignment_id: 'assignment-a',
    content: 'Attempted takeover',
  });
  assert.equal(result.status, 404, 'A student cannot overwrite another student\'s draft');

  result = await request('POST', '/api/submissions', 'student-a', {
    assignment_id: 'assignment-a',
    student_id: 'student-b',
    content: 'Spoofed owner',
  });
  assert.equal(result.status, 403, 'A student cannot create a submission for another student');

  result = await request('POST', '/api/submissions', 'student-a', {
    assignment_id: 'assignment-a',
    student_id: 'student-a',
    content: 'A legitimate draft',
    status: 'graded',
  });
  assert.equal(result.status, 201, 'An enrolled student can create a draft for a published assignment');
  assert.equal(result.body?.student_id, 'student-a');
  assert.equal(result.body?.status, 'draft', 'Clients cannot assign a privileged submission status');

  const draftCount = sqlite.prepare('SELECT COUNT(*) AS count FROM submissions WHERE student_id = ?').get('student-a') as { count: number };
  assert.equal(draftCount.count, 2, 'Only the owner-authored draft was added');

  console.log('✓ Submission API authentication, role and ownership boundaries passed (21 assertions).');
} finally {
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  sqlite.close();
}

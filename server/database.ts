import Database from 'better-sqlite3';
import path from 'path';
import crypto from 'crypto';

export const DEMO_USER_IDS = new Set(['teacher_1', 'student_1', 'parent_1']);

// Vercel serverless files are read-only, so use /tmp there.
const dbPath = process.env.VERCEL
    ? path.join('/tmp', 'elora.db')
    : path.resolve(process.cwd(), 'elora.db');

export const sqliteDb = new Database(dbPath, { verbose: console.log });

sqliteDb.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('teacher','student','parent')),
    password_hash TEXT,
    is_verified BOOLEAN DEFAULT 0,
    verification_token TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS waitlist (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS classes (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    subject TEXT NOT NULL DEFAULT 'General',
    teacher_id TEXT NOT NULL REFERENCES users(id),
    join_code TEXT UNIQUE NOT NULL,
    access_code TEXT UNIQUE,
    schedule_time TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS enrollments (
    id TEXT PRIMARY KEY,
    class_id TEXT NOT NULL REFERENCES classes(id),
    student_id TEXT NOT NULL REFERENCES users(id),
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','archived')),
    joined_at TEXT DEFAULT (datetime('now')),
    enrolled_at TEXT DEFAULT (datetime('now')),
    UNIQUE(class_id, student_id)
  );

  CREATE TABLE IF NOT EXISTS parent_children (
    parent_id TEXT NOT NULL REFERENCES users(id),
    child_id TEXT NOT NULL REFERENCES users(id),
    PRIMARY KEY (parent_id, child_id)
  );

  CREATE TABLE IF NOT EXISTS parent_links (
    id TEXT PRIMARY KEY,
    parent_id TEXT NOT NULL REFERENCES users(id),
    student_id TEXT NOT NULL REFERENCES users(id),
    verified_at TEXT DEFAULT (datetime('now')),
    UNIQUE(parent_id, student_id)
  );

  CREATE TABLE IF NOT EXISTS assignments (
    id          TEXT PRIMARY KEY,
    class_id    TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    teacher_id  TEXT NOT NULL,
    title       TEXT NOT NULL,
    description TEXT,
    game_pack_id TEXT,
    subject TEXT,
    level TEXT,
    estimated_duration_minutes INTEGER,
    source_material TEXT,
    due_date    TEXT NOT NULL,
    status      TEXT NOT NULL DEFAULT 'draft' 
                CHECK(status IN ('draft', 'published')),
    created_at  TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS assignment_objectives (
    assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
    objective_id TEXT NOT NULL,
    text TEXT NOT NULL,
    bloom_level TEXT,
    category TEXT,
    order_index INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (assignment_id, objective_id)
  );

  CREATE TABLE IF NOT EXISTS assignment_tasks (
    assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
    task_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    type TEXT,
    estimated_minutes INTEGER,
    order_index INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (assignment_id, task_id)
  );

  CREATE TABLE IF NOT EXISTS assignment_task_objectives (
    assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
    task_id TEXT NOT NULL,
    objective_id TEXT NOT NULL,
    PRIMARY KEY (assignment_id, task_id, objective_id)
  );

  CREATE TABLE IF NOT EXISTS assignment_attachments (
    assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
    attachment_id TEXT NOT NULL,
    filename TEXT NOT NULL,
    mime_type TEXT,
    size_bytes INTEGER,
    storage_path TEXT,
    uploaded_at TEXT,
    PRIMARY KEY (assignment_id, attachment_id)
  );

  CREATE TABLE IF NOT EXISTS assignment_attempts (
    id              TEXT PRIMARY KEY,
    assignment_id   TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
    student_id      TEXT NOT NULL,
    status          TEXT NOT NULL DEFAULT 'not_started'
                    CHECK(status IN ('not_started','in_progress','submitted')),
    best_session_id TEXT,
    score           INTEGER,
    submitted_at    TEXT,
    updated_at      TEXT DEFAULT (datetime('now')),
    UNIQUE(assignment_id, student_id)
  );

  CREATE TABLE IF NOT EXISTS game_sessions (
    id            TEXT PRIMARY KEY,
    student_id    TEXT NOT NULL REFERENCES users(id),
    assignment_id TEXT REFERENCES assignments(id), -- nullable
    class_id      TEXT REFERENCES classes(id),     -- nullable
    pack_id       TEXT,
    score         INTEGER NOT NULL,                -- 0–100
    topic_tags    TEXT,                            -- JSON array of strings
    results       TEXT,                            -- JSON array of detailed question outcomes
    played_at     TEXT NOT NULL,
    created_at    TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS teacher_conversations (
    id TEXT PRIMARY KEY,
    teacher_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    class_id TEXT REFERENCES classes(id) ON DELETE SET NULL,
    student_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    title TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_message_at TEXT
  );

  CREATE TABLE IF NOT EXISTS teacher_conversation_messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL REFERENCES teacher_conversations(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK(role IN ('user','assistant','system')),
    content TEXT NOT NULL,
    intent TEXT,
    source TEXT,
    metadata_json TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS student_conversations (
    id TEXT PRIMARY KEY,
    student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    class_id TEXT REFERENCES classes(id) ON DELETE SET NULL,
    subject TEXT,
    week_key TEXT,
    title TEXT,
    thread_type TEXT NOT NULL DEFAULT 'weekly_subject'
      CHECK(thread_type IN ('weekly_subject', 'checkpoint', 'free_study')),
    summary TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_message_at TEXT
  );

  CREATE TABLE IF NOT EXISTS student_conversation_messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL REFERENCES student_conversations(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK(role IN ('user','assistant','system')),
    content TEXT NOT NULL,
    intent TEXT,
    source TEXT,
    metadata_json TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_assignments_class 
    ON assignments(class_id);
  CREATE INDEX IF NOT EXISTS idx_assignment_objectives_assignment
    ON assignment_objectives(assignment_id);
  CREATE INDEX IF NOT EXISTS idx_assignment_tasks_assignment
    ON assignment_tasks(assignment_id);
  CREATE INDEX IF NOT EXISTS idx_assignment_task_objectives_assignment
    ON assignment_task_objectives(assignment_id);
  CREATE INDEX IF NOT EXISTS idx_assignment_attachments_assignment
    ON assignment_attachments(assignment_id);
  CREATE INDEX IF NOT EXISTS idx_attempts_student 
    ON assignment_attempts(student_id);
  CREATE INDEX IF NOT EXISTS idx_attempts_assignment 
    ON assignment_attempts(assignment_id);
  CREATE INDEX IF NOT EXISTS idx_game_sessions_student 
    ON game_sessions(student_id);
  CREATE INDEX IF NOT EXISTS idx_game_sessions_assignment 
    ON game_sessions(assignment_id);
  CREATE INDEX IF NOT EXISTS idx_game_sessions_class 
    ON game_sessions(class_id);
  CREATE INDEX IF NOT EXISTS idx_teacher_conversations_teacher_updated
    ON teacher_conversations(teacher_id, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_teacher_conversations_teacher_class
    ON teacher_conversations(teacher_id, class_id);
  CREATE INDEX IF NOT EXISTS idx_teacher_conversations_teacher_student
    ON teacher_conversations(teacher_id, student_id);
  CREATE INDEX IF NOT EXISTS idx_teacher_messages_conversation_created
    ON teacher_conversation_messages(conversation_id, created_at ASC);
  CREATE INDEX IF NOT EXISTS idx_student_conversations_student_updated
    ON student_conversations(student_id, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_student_conversations_student_subject_week
    ON student_conversations(student_id, subject, week_key);
  CREATE INDEX IF NOT EXISTS idx_student_messages_conversation_created
    ON student_conversation_messages(conversation_id, created_at ASC);

  CREATE TABLE IF NOT EXISTS classroom_posts (
    id TEXT PRIMARY KEY,
    class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    author TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS materials (
    id TEXT PRIMARY KEY,
    class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    topic TEXT NOT NULL,
    filename TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS daily_synthesis (
    id TEXT PRIMARY KEY,
    student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    class_id TEXT REFERENCES classes(id) ON DELETE CASCADE,
    summary_content TEXT NOT NULL,
    citations_json TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS assessment_submissions (
    id TEXT PRIMARY KEY,
    student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    class_id TEXT REFERENCES classes(id) ON DELETE SET NULL,
    topic TEXT NOT NULL DEFAULT 'General',
    score INTEGER NOT NULL,
    total_questions INTEGER NOT NULL DEFAULT 3,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_assessment_submissions_student
    ON assessment_submissions(student_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_assessment_submissions_class
    ON assessment_submissions(class_id, created_at DESC);
`);

const ensureTableColumn = (tableName: string, columnName: string, columnSqlType: string) => {
  const existingColumns = sqliteDb
    .prepare(`PRAGMA table_info(${tableName})`)
    .all() as Array<{ name: string }>;
  if (existingColumns.some((column) => column.name === columnName)) {
    return;
  }
  sqliteDb.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnSqlType}`);
};

ensureTableColumn('classes', 'access_code', 'TEXT');

// ─── STARTUP SANITIZATION: Fix null, empty, or duplicate access_codes ─────────
// This runs BEFORE the unique index is created so we never hit constraint errors.
// Step 1: generate a fresh 6-char code for rows that have NULL or empty string.
(function sanitizeAccessCodes() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const genCode = () => Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');

  // Fix NULL / empty codes
  const badRows = sqliteDb
    .prepare(`SELECT id FROM classes WHERE access_code IS NULL OR trim(access_code) = ''`)
    .all() as Array<{ id: string }>;
  const updateCode = sqliteDb.prepare(`UPDATE classes SET access_code = ? WHERE id = ?`);
  for (const row of badRows) {
    let code = genCode();
    // Spin until unique among what's already in the table
    while (sqliteDb.prepare(`SELECT 1 FROM classes WHERE access_code = ?`).get(code)) {
      code = genCode();
    }
    updateCode.run(code, row.id);
  }

  // Fix duplicates: keep the first (oldest by rowid), regenerate the rest
  const dupeIds = sqliteDb
    .prepare(`
      SELECT id FROM classes
      WHERE access_code IN (
        SELECT access_code FROM classes
        WHERE access_code IS NOT NULL AND trim(access_code) != ''
        GROUP BY access_code HAVING COUNT(*) > 1
      )
      AND rowid NOT IN (
        SELECT MIN(rowid) FROM classes
        WHERE access_code IS NOT NULL AND trim(access_code) != ''
        GROUP BY access_code
      )
    `)
    .all() as Array<{ id: string }>;
  for (const row of dupeIds) {
    let code = genCode();
    while (sqliteDb.prepare(`SELECT 1 FROM classes WHERE access_code = ?`).get(code)) {
      code = genCode();
    }
    updateCode.run(code, row.id);
  }

  if (badRows.length + dupeIds.length > 0) {
    console.log(`[DB SANITIZE] Fixed ${badRows.length} null/empty and ${dupeIds.length} duplicate access_codes.`);
  }
})();

// Now safe to create the unique index — all codes are clean
sqliteDb.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_classes_access_code ON classes (access_code)`);
ensureTableColumn('enrollments', 'enrolled_at', "TEXT");
sqliteDb.prepare(`UPDATE enrollments SET enrolled_at = joined_at WHERE enrolled_at IS NULL`).run();

const ensureAssignmentColumn = (columnName: string, columnSqlType: string) => {
  ensureTableColumn('assignments', columnName, columnSqlType);
};

ensureTableColumn('users', 'password_hash', 'TEXT');
ensureTableColumn('users', 'is_verified', 'BOOLEAN DEFAULT 0');
ensureTableColumn('users', 'verification_token', 'TEXT');

ensureAssignmentColumn('subject', 'TEXT');
ensureAssignmentColumn('level', 'TEXT');
ensureAssignmentColumn('estimated_duration_minutes', 'INTEGER');
ensureAssignmentColumn('source_material', 'TEXT');
ensureAssignmentColumn('mission_type', 'TEXT');
ensureAssignmentColumn('difficulty', 'TEXT');
ensureAssignmentColumn('reward_xp', 'INTEGER');
ensureAssignmentColumn('reward_badge', 'TEXT');
ensureAssignmentColumn('reward_label', 'TEXT');
ensureAssignmentColumn('standard_ids', 'TEXT');


// Export a simple db wrapper with standard helpers
export const db = {
    prepare: (sql: string) => sqliteDb.prepare(sql),
    exec: (sql: string) => sqliteDb.exec(sql),
    transaction: (fn: any) => sqliteDb.transaction(fn),
    get: (sql: string, ...params: any[]) => sqliteDb.prepare(sql).get(...params),
    all: (sql: string, ...params: any[]) => sqliteDb.prepare(sql).all(...params),
    run: (sql: string, ...params: any[]) => sqliteDb.prepare(sql).run(...params),
};

export const executeTransaction = db.transaction((fn: (...args: any[]) => any) => fn());

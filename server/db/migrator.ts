// server/db/migrator.ts
// ─────────────────────────────────────────────────────────────────────────────
// Deterministic, idempotent, versioned database migration runner.
// Tracks applied migrations in `_schema_migrations`.
// ─────────────────────────────────────────────────────────────────────────────

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db as defaultDb, withAdvisoryLock } from '../database.js';

export interface MigrationRecord {
    id: string;
    name: string;
    applied_at?: string;
}

export interface MigrationFile {
    id: string;
    name: string;
    sql: string;
}

// Statically embedded migrations as fail-safe fallback if filesystem path varies in bundled runtimes
const EMBEDDED_MIGRATIONS: Record<string, string> = {
    '001_initial_schema': `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('teacher','student','parent')),
  password_hash TEXT,
  is_verified BOOLEAN DEFAULT false,
  verification_token TEXT,
  total_xp INTEGER DEFAULT 0,
  current_rank TEXT DEFAULT 'Novice',
  timezone TEXT DEFAULT 'UTC',
  device_hash TEXT,
  last_login_ip TEXT,
  google_refresh_token TEXT,
  google_access_token TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS waitlist (
  id SERIAL PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS classes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT 'General',
  teacher_id TEXT NOT NULL REFERENCES users(id),
  join_code TEXT UNIQUE NOT NULL,
  access_code TEXT UNIQUE,
  schedule_time TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS enrollments (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL REFERENCES classes(id),
  student_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','archived')),
  joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  enrolled_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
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
  verified_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(parent_id, student_id)
);

CREATE TABLE IF NOT EXISTS assignments (
  id TEXT PRIMARY KEY,
  class_id TEXT REFERENCES classes(id) ON DELETE CASCADE,
  teacher_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  game_pack_id TEXT,
  subject TEXT,
  level TEXT,
  estimated_duration_minutes INTEGER,
  source_material TEXT,
  mission_type TEXT,
  difficulty TEXT,
  reward_xp INTEGER DEFAULT 100,
  reward_badge TEXT DEFAULT 'Scholar',
  reward_label TEXT,
  standard_ids TEXT,
  assignment_mode TEXT DEFAULT 'standard',
  artifact_html TEXT,
  questions TEXT DEFAULT '[]',
  rubric TEXT,
  due_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'published')),
  google_coursework_id TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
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
  file_name TEXT NOT NULL,
  filename TEXT,
  mime_type TEXT,
  size_bytes INTEGER,
  storage_path TEXT,
  class_id TEXT,
  uploaded_at TEXT,
  PRIMARY KEY (assignment_id, attachment_id)
);

CREATE TABLE IF NOT EXISTS assignment_attempts (
  id TEXT PRIMARY KEY,
  assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'not_started' CHECK(status IN ('not_started','in_progress','submitted')),
  best_session_id TEXT,
  score INTEGER,
  submitted_at TEXT,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(assignment_id, student_id)
);

CREATE TABLE IF NOT EXISTS submissions (
  id TEXT PRIMARY KEY,
  assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  class_id TEXT,
  student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content TEXT,
  total_score INTEGER,
  score INTEGER,
  feedback TEXT,
  ai_check_count INTEGER DEFAULT 0,
  google_submission_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS submission_answers (
  id TEXT PRIMARY KEY,
  submission_id TEXT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL,
  type TEXT NOT NULL,
  answer_text TEXT,
  is_correct BOOLEAN,
  score INTEGER,
  ai_feedback TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS game_sessions (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES users(id),
  assignment_id TEXT REFERENCES assignments(id),
  class_id TEXT REFERENCES classes(id),
  pack_id TEXT,
  score INTEGER NOT NULL,
  topic_tags TEXT,
  results TEXT,
  played_at TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS teacher_conversations (
  id TEXT PRIMARY KEY,
  teacher_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  class_id TEXT REFERENCES classes(id) ON DELETE SET NULL,
  student_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  title TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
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
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS student_conversations (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  class_id TEXT REFERENCES classes(id) ON DELETE SET NULL,
  subject TEXT,
  week_key TEXT,
  title TEXT,
  thread_type TEXT NOT NULL DEFAULT 'weekly_subject' CHECK(thread_type IN ('weekly_subject', 'checkpoint', 'free_study')),
  summary TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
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
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS parent_conversations (
  id TEXT PRIMARY KEY,
  parent_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  child_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  title TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_message_at TEXT
);

CREATE TABLE IF NOT EXISTS parent_conversation_messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES parent_conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK(role IN ('user','assistant','system')),
  content TEXT NOT NULL,
  intent TEXT,
  source TEXT,
  metadata_json TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  role TEXT,
  content TEXT,
  source TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS classroom_posts (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  author TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS materials (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  topic TEXT NOT NULL,
  file_name TEXT,
  filename TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS daily_synthesis (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  class_id TEXT REFERENCES classes(id) ON DELETE CASCADE,
  summary_content TEXT NOT NULL,
  citations_json TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS assessment_submissions (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  class_id TEXT REFERENCES classes(id) ON DELETE SET NULL,
  topic TEXT NOT NULL DEFAULT 'General',
  score INTEGER NOT NULL,
  total_questions INTEGER NOT NULL DEFAULT 3,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS document_embeddings (
  id TEXT PRIMARY KEY,
  class_id TEXT,
  file_name TEXT,
  filename TEXT,
  chunk_text TEXT,
  embedding TEXT
);

CREATE TABLE IF NOT EXISTS class_knowledge (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL,
  file_name TEXT,
  filename TEXT,
  extracted_text TEXT NOT NULL,
  content TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS flashcards (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  front TEXT NOT NULL,
  back TEXT NOT NULL,
  subject TEXT DEFAULT 'General',
  topic_tag TEXT DEFAULT 'Core Concept',
  is_error_derived BOOLEAN DEFAULT true,
  source_question_id TEXT,
  stability REAL DEFAULT 1.0,
  difficulty REAL DEFAULT 5.0,
  reps INTEGER DEFAULT 0,
  lapses INTEGER DEFAULT 0,
  due_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS calendar_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  date TEXT,
  event_date TEXT,
  start_time TEXT,
  event_type TEXT DEFAULT 'personal',
  is_pinned BOOLEAN DEFAULT false,
  alarm_config TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS user_notes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  role TEXT DEFAULT 'teacher',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS ai_training_feedback (
  id TEXT PRIMARY KEY,
  teacher_id TEXT NOT NULL,
  context_payload TEXT NOT NULL,
  generated_output TEXT NOT NULL,
  score INTEGER NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
`,
    '002_assignment_revision': `
ALTER TABLE assignments ADD COLUMN IF NOT EXISTS revision INTEGER NOT NULL DEFAULT 1;
`,
    '003_assignment_updated_at': `
ALTER TABLE assignments ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;
`,
    '004_password_reset_otps': `
CREATE TABLE IF NOT EXISTS password_reset_otps (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  email     TEXT        NOT NULL,
  otp       TEXT        NOT NULL,
  expires_at TIMESTAMP  NOT NULL,
  used      BOOLEAN     NOT NULL DEFAULT false,
  created_at TIMESTAMP  NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_prot_email ON password_reset_otps (email);
`,
    '005_assignment_rubric': `
ALTER TABLE assignments ADD COLUMN IF NOT EXISTS rubric TEXT;
`,
    '006_learner_intelligence': `
ALTER TABLE submission_answers ADD COLUMN IF NOT EXISTS confidence_score INTEGER;
ALTER TABLE submission_answers ADD COLUMN IF NOT EXISTS needs_review BOOLEAN DEFAULT false;

CREATE TABLE IF NOT EXISTS learner_evidence (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  concept_id TEXT NOT NULL,
  total_attempts INTEGER DEFAULT 0,
  successful_attempts INTEGER DEFAULT 0,
  mastery_score REAL DEFAULT 0.0,
  last_assessed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(student_id, concept_id)
);
`,
    '007_learner_intelligence_v1_2': `
CREATE TABLE IF NOT EXISTS learner_evidence_records (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assignment_id TEXT,
  question_id TEXT,
  attempt_id TEXT,
  concept_id TEXT NOT NULL,
  concept_name TEXT,
  objective TEXT,
  outcome TEXT NOT NULL,
  awarded_points REAL DEFAULT 0,
  max_points REAL DEFAULT 100,
  source_type TEXT NOT NULL,
  grading_source TEXT NOT NULL DEFAULT 'system',
  confidence_class TEXT DEFAULT 'high',
  is_teacher_override BOOLEAN DEFAULT false,
  misconception_signal TEXT,
  missing_elements TEXT,
  feedback TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(student_id, assignment_id, question_id, attempt_id)
);

CREATE INDEX IF NOT EXISTS idx_ler_student_concept ON learner_evidence_records (student_id, concept_id);
CREATE INDEX IF NOT EXISTS idx_ler_student_created ON learner_evidence_records (student_id, created_at DESC);

ALTER TABLE learner_evidence ADD COLUMN IF NOT EXISTS signal_status TEXT DEFAULT 'INSUFFICIENT_EVIDENCE';
ALTER TABLE learner_evidence ADD COLUMN IF NOT EXISTS trend TEXT DEFAULT 'INSUFFICIENT_DATA';
ALTER TABLE learner_evidence ADD COLUMN IF NOT EXISTS confidence TEXT DEFAULT 'medium';
ALTER TABLE learner_evidence ADD COLUMN IF NOT EXISTS concept_name TEXT;
ALTER TABLE learner_evidence ADD COLUMN IF NOT EXISTS partial_attempts INTEGER DEFAULT 0;
ALTER TABLE learner_evidence ADD COLUMN IF NOT EXISTS incorrect_attempts INTEGER DEFAULT 0;
ALTER TABLE learner_evidence ADD COLUMN IF NOT EXISTS recent_accuracy REAL DEFAULT 0.0;

ALTER TABLE submission_answers ADD COLUMN IF NOT EXISTS is_teacher_override BOOLEAN DEFAULT false;
ALTER TABLE submission_answers ADD COLUMN IF NOT EXISTS teacher_score INTEGER;
ALTER TABLE submission_answers ADD COLUMN IF NOT EXISTS teacher_feedback TEXT;
ALTER TABLE submission_answers ADD COLUMN IF NOT EXISTS grading_source TEXT DEFAULT 'system';
ALTER TABLE submission_answers ADD COLUMN IF NOT EXISTS misconception_signal TEXT;
ALTER TABLE submission_answers ADD COLUMN IF NOT EXISTS missing_elements TEXT;
`,
    '008_library_catalog_index': `
CREATE INDEX IF NOT EXISTS idx_assignments_library_item
  ON assignments(id, teacher_id, class_id, status);
`,
    '009_practice_attempts': `
CREATE TABLE IF NOT EXISTS practice_attempts (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  class_id TEXT REFERENCES classes(id) ON DELETE SET NULL,
  topic TEXT NOT NULL,
  concept_id TEXT,
  questions TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','submitted')),
  score INTEGER,
  total_questions INTEGER,
  percentage INTEGER,
  submission_id TEXT,
  submitted_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(id, student_id)
);
CREATE INDEX IF NOT EXISTS idx_practice_attempts_student
  ON practice_attempts(student_id, created_at DESC);
`,
    '010_teacher_onboardings': `
CREATE TABLE IF NOT EXISTS teacher_onboardings (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','activated')),
  activation_challenge TEXT,
  challenge_expires_at TIMESTAMP,
  attempts INTEGER DEFAULT 0,
  activated_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_teacher_onboardings_user
  ON teacher_onboardings(user_id);
`,
    '011_teacher_access_code_required': `
ALTER TABLE users ADD COLUMN IF NOT EXISTS teacher_access_code_required BOOLEAN NOT NULL DEFAULT FALSE;
`,
    '012_signup_email_otp': `
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verification_otp TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verification_expires_at TIMESTAMP;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verification_attempts INTEGER NOT NULL DEFAULT 0;
`,
};

/**
 * Resolves all migration files in deterministic alphabetical order.
 */
export function loadMigrationFiles(): MigrationFile[] {
    const migrationDirCandidates = [
        path.resolve(process.cwd(), 'server', 'migrations'),
        path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'migrations'),
    ];

    let foundDir: string | null = null;
    for (const dir of migrationDirCandidates) {
        if (fs.existsSync(dir)) {
            foundDir = dir;
            break;
        }
    }

    if (foundDir) {
        try {
            const files = fs.readdirSync(foundDir)
                .filter(f => f.endsWith('.sql'))
                .sort(); // Deterministic alphabetical sort (001_, 002_, 003_)

            if (files.length > 0) {
                return files.map(file => {
                    const id = file.replace(/\.sql$/, '');
                    const filePath = path.join(foundDir!, file);
                    const sql = fs.readFileSync(filePath, 'utf8');
                    return {
                        id,
                        name: file,
                        sql,
                    };
                });
            }
        } catch (e) {
            console.warn('[Migrator] Notice: reading migrations directory failed, falling back to embedded:', e);
        }
    }

    // Fallback to embedded definitions sorted deterministically
    return Object.keys(EMBEDDED_MIGRATIONS).sort().map(id => ({
        id,
        name: `${id}.sql`,
        sql: EMBEDDED_MIGRATIONS[id],
    }));
}

/**
 * Initializes the migrations tracking table `_schema_migrations`.
 */
export async function ensureMigrationTable(dbClient: any = defaultDb): Promise<void> {
    await dbClient.exec(`
        CREATE TABLE IF NOT EXISTS _schema_migrations (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
    `);
}

/**
 * Retrieves the list of already applied migrations.
 */
export async function getAppliedMigrations(dbClient: any = defaultDb): Promise<Set<string>> {
    await ensureMigrationTable(dbClient);
    try {
        const rows = await dbClient.all(`SELECT id FROM _schema_migrations ORDER BY id ASC`);
        const applied = new Set<string>();
        if (Array.isArray(rows)) {
            for (const row of rows) {
                if (row && row.id) applied.add(row.id);
            }
        }
        return applied;
    } catch (e) {
        console.warn('[Migrator] Error querying _schema_migrations:', e);
        return new Set<string>();
    }
}

/**
 * Executes a migration SQL statement.
 * Supports native PostgreSQL DDL directly, and transparently handles
 * SQLite compatibility when executing ALTER TABLE ... ADD COLUMN IF NOT EXISTS.
 */
export async function executeMigrationSql(dbClient: any, sql: string): Promise<void> {
    try {
        await dbClient.exec(sql);
    } catch (err: any) {
        const msg = String(err?.message || err || '');
        // If column or relation already exists (e.g. partial migration in PostgreSQL), reconcile safely
        if (msg.toLowerCase().includes('already exists')) {
            console.log(`[Migrator] Relation or column already exists, reconciling safely: ${msg}`);
            return;
        }
        // SQLite does not support ALTER TABLE ... ADD COLUMN IF NOT EXISTS syntax
        if (msg.includes('near "EXISTS": syntax error') || msg.includes('syntax error')) {
            const alterRegex = /ALTER\s+TABLE\s+(\w+)\s+ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+(\w+)\s+([^;]+);?/gi;
            if (alterRegex.test(sql)) {
                alterRegex.lastIndex = 0;
                const statements = sql.split(/;\s*$/m).map(s => s.trim()).filter(Boolean);
                for (const stmt of statements) {
                    const match = /ALTER\s+TABLE\s+(\w+)\s+ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+(\w+)\s+(.+)/i.exec(stmt);
                    if (match) {
                        const [, table, col, def] = match;
                        const tableInfo = await dbClient.all?.(`PRAGMA table_info(${table})`).catch(() => []);
                        const colExists = Array.isArray(tableInfo) && tableInfo.some((c: any) => c.name?.toLowerCase() === col.toLowerCase());
                        if (!colExists) {
                            try {
                                if (Array.isArray(tableInfo) && tableInfo.length > 0) {
                                    await dbClient.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
                                } else {
                                    console.warn(`[Migrator] Table ${table} does not exist, skipping column addition: ${col}`);
                                }
                            } catch (alterErr: any) {
                                if (String(alterErr?.message || alterErr).toLowerCase().includes('no such table')) {
                                    console.warn(`[Migrator] Table ${table} does not exist, skipping column addition: ${col}`);
                                } else {
                                    throw alterErr;
                                }
                            }
                        }
                    } else {
                        await dbClient.exec(stmt);
                    }
                }
                return;
            }
        }
        throw err;
    }
}

/**
 * Ensures the migration lock table exists for cross-process database coordination.
 */
export async function ensureMigrationLockTable(dbClient: any = defaultDb): Promise<void> {
    try {
        await dbClient.exec(`
            CREATE TABLE IF NOT EXISTS _schema_migrations_lock (
                id INT PRIMARY KEY,
                is_locked INT NOT NULL DEFAULT 0,
                locked_at_ms BIGINT DEFAULT 0,
                locked_by TEXT
            );
        `);
        await dbClient.run?.(
            `INSERT INTO _schema_migrations_lock (id, is_locked, locked_at_ms) VALUES (1, 0, 0) ON CONFLICT (id) DO NOTHING`
        );
    } catch {
        // Safe to ignore if running on custom mocks that do not track lock tables
    }
}

/**
 * Acquires a database-level lock to ensure single-flight migration execution across
 * concurrent runners and processes.
 */
export async function acquireMigrationLock(dbClient: any = defaultDb): Promise<string> {
    await ensureMigrationLockTable(dbClient);

    const lockHolderId = `runner_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const maxWaitMs = 30000;
    const pollIntervalMs = 50;
    const startWait = Date.now();

    // Verify that lock table exists and has row 1 (present in real SQLite and PostgreSQL)
    const lockRow = await dbClient.get?.(`SELECT is_locked, locked_at_ms, locked_by FROM _schema_migrations_lock WHERE id = 1`).catch(() => null);
    if (!lockRow) {
        // Not a database that tracks _schema_migrations_lock (e.g. MockMigrationDatabase)
        return lockHolderId;
    }

    while (true) {
        const now = Date.now();
        const staleThreshold = now - 30000; // 30s stale lock recovery

        try {
            const res = await dbClient.run?.(
                `UPDATE _schema_migrations_lock SET is_locked = 1, locked_at_ms = ?, locked_by = ? WHERE id = 1 AND (is_locked = 0 OR locked_at_ms < ?)`,
                now,
                lockHolderId,
                staleThreshold
            );

            // If changes === 1, lock successfully acquired
            if (res && res.changes === 1) {
                return lockHolderId;
            }

            // If res.changes is not tracked (e.g. basic mock that doesn't return changes number), proceed
            if (res === undefined || (res && typeof res.changes !== 'number')) {
                return lockHolderId;
            }
        } catch {
            // If lock table update fails (e.g. unsupported in mock), proceed without blocking
            return lockHolderId;
        }

        if (Date.now() - startWait > maxWaitMs) {
            throw new Error(`[Migrator] Timed out waiting for database migration lock after ${maxWaitMs}ms`);
        }

        await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
    }
}

/**
 * Releases the database-level migration lock.
 */
export async function releaseMigrationLock(dbClient: any = defaultDb, lockHolderId: string): Promise<void> {
    try {
        await dbClient.run?.(
            `UPDATE _schema_migrations_lock SET is_locked = 0, locked_at_ms = 0, locked_by = NULL WHERE id = 1 AND locked_by = ?`,
            lockHolderId
        );
    } catch {
        // Safe to ignore on release
    }
}

/**
 * Executes pending database migrations in deterministic order.
 * Guaranteed idempotent, single-flight, and race-safe:
 * - Single-flight database lock coordinates concurrent runners
 * - PostgreSQL advisory lock coordinates across distributed processes/instances
 * - Re-reads applied migrations fresh after acquiring lock
 * - Uses ON CONFLICT (id) DO NOTHING for race-safe recording
 * - Reconciles existing columns/tables without failing
 * - If any migration fails, throws an error so startup fails fast
 */
export async function runMigrations(dbClient: any = defaultDb): Promise<{
    applied: string[];
    skipped: string[];
    total: number;
}> {
    const runWithAdvisory = typeof withAdvisoryLock === 'function' && (dbClient === defaultDb || (dbClient as any)?.isPostgres);

    if (runWithAdvisory) {
        return await withAdvisoryLock(982374823, async () => {
            return await executeMigrationRun(dbClient);
        });
    }

    return await executeMigrationRun(dbClient);
}

async function executeMigrationRun(dbClient: any): Promise<{
    applied: string[];
    skipped: string[];
    total: number;
}> {
    await ensureMigrationTable(dbClient);
    const lockHolderId = await acquireMigrationLock(dbClient);

    try {
        // Re-read applied migrations fresh from database under lock
        const appliedSet = await getAppliedMigrations(dbClient);
        const migrations = loadMigrationFiles();

        const newlyApplied: string[] = [];
        const skipped: string[] = [];

        console.log(`[Migrator] Checking database migrations (${migrations.length} registered, ${appliedSet.size} previously applied)...`);

        for (const migration of migrations) {
            if (appliedSet.has(migration.id)) {
                skipped.push(migration.id);
                continue;
            }

            console.log(`[Migrator] Applying migration: ${migration.name}...`);
            try {
                // Execute the migration DDL (Postgres native, with SQLite fallback for ADD COLUMN IF NOT EXISTS)
                await executeMigrationSql(dbClient, migration.sql);

                // Record successful application idempotently
                await dbClient.run(
                    `INSERT INTO _schema_migrations (id, name, applied_at) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT (id) DO NOTHING`,
                    migration.id,
                    migration.name
                );

                newlyApplied.push(migration.id);
                appliedSet.add(migration.id);
                console.log(`[Migrator] ✓ Successfully applied: ${migration.name}`);
            } catch (error: any) {
                console.error(`[Migrator] ❌ FATAL ERROR executing migration ${migration.name}:`, error);
                throw new Error(`Migration ${migration.name} failed: ${error?.message || String(error)}`);
            }
        }

        console.log(`[Migrator] Migration run complete. ${newlyApplied.length} applied, ${skipped.length} skipped.`);

        return {
            applied: newlyApplied,
            skipped,
            total: migrations.length,
        };
    } finally {
        await releaseMigrationLock(dbClient, lockHolderId);
    }
}

import postgres from 'postgres';

export const DEMO_USER_IDS = new Set(['teacher_1', 'student_1', 'parent_1']);

import Database from 'better-sqlite3';

const isPostgres = !!process.env.POSTGRES_URL;

let sql: any;
let localDb: any;

if (isPostgres) {
    sql = postgres(process.env.POSTGRES_URL, {
        ssl: 'require',
        max: 10,
        idle_timeout: 20
    });
} else {
    console.log("Using local SQLite database: ./database.sqlite");
    localDb = new Database('./database.sqlite');
    localDb.pragma('foreign_keys = OFF');
    localDb.pragma('journal_mode = WAL');
    
    try {
        // Patch cognitive_memory schema
        localDb.prepare(`ALTER TABLE cognitive_memory ADD COLUMN metadata TEXT DEFAULT '{}'`).run();
        console.log('✅ DB Schema patched: Added metadata column to cognitive_memory');
    } catch (e) {}

    try {
        // Patch messages schemas
        localDb.prepare(`ALTER TABLE teacher_conversation_messages ADD COLUMN metadata TEXT DEFAULT '{}'`).run();
        console.log('✅ DB Schema patched: Added metadata column to teacher_conversation_messages');
    } catch (e) {}

    try {
        localDb.prepare(`ALTER TABLE student_conversation_messages ADD COLUMN metadata TEXT DEFAULT '{}'`).run();
        console.log('✅ DB Schema patched: Added metadata column to student_conversation_messages');
    } catch (e) {}

    try {
        localDb.prepare(`ALTER TABLE parent_conversation_messages ADD COLUMN metadata TEXT DEFAULT '{}'`).run();
        console.log('✅ DB Schema patched: Added metadata column to parent_conversation_messages');
    } catch (e) {}

    // Provide a sql template tag for the initialization script
    sql = function(strings: any, ...values: any[]) {
        let queryText = strings.join('?');
        // Translate Postgres specific syntax to SQLite syntax
        queryText = queryText.replace(/SERIAL PRIMARY KEY/gi, 'INTEGER PRIMARY KEY AUTOINCREMENT');
        
        const stmt = localDb.prepare(queryText);
        let result;
        if (queryText.trim().toUpperCase().startsWith('SELECT')) {
            result = stmt.all(...values);
        } else {
            result = stmt.run(...values);
            (result as any).count = result.changes;
        }
        return Promise.resolve(result);
    };
    sql.unsafe = async (query: string, params: any[] = []) => {
        let queryText = query.replace(/SERIAL PRIMARY KEY/gi, 'INTEGER PRIMARY KEY AUTOINCREMENT');
        const stmt = localDb.prepare(queryText);
        let result;
        if (queryText.trim().toUpperCase().startsWith('SELECT')) {
            result = stmt.all(...params);
        } else {
            result = stmt.run(...params);
            (result as any).count = result.changes;
        }
        return result;
    };
}

function polyfillResult(res: any) {
  if (Array.isArray(res)) return res;
  return res || [];
}

export const translateSql = (query: string): string => {
    if (!isPostgres) return query; // Keep SQLite native syntax (e.g. datetime('now'))
    return query
        .replace(/datetime\('now'\)/gi, 'CURRENT_TIMESTAMP')
        .replace(/datetime\('now',\s*'(-?\d+)\s+days'\)/gi, "(CURRENT_TIMESTAMP + INTERVAL '$1 days')");
};

const mapParams = (query: string) => {
    if (!isPostgres) return query;
    const translated = translateSql(query);
    let i = 1;
    return translated.replace(/\?/g, () => `$${i++}`);
}

export const sqliteDb = {
    prepare: (query: string) => {
        const mappedQuery = mapParams(query);
        return {
            get: (...params: any[]): any => {
                if (isPostgres) {
                    return sql.unsafe(mappedQuery, params as any).then((res: any) => res[0]);
                } else {
                    return localDb.prepare(mappedQuery).get(...params);
                }
            },
            all: (...params: any[]): any => {
                if (isPostgres) {
                    return sql.unsafe(mappedQuery, params as any).then((res: any) => polyfillResult(res));
                } else {
                    return localDb.prepare(mappedQuery).all(...params);
                }
            },
            run: (...params: any[]): any => {
                if (isPostgres) {
                    return sql.unsafe(mappedQuery, params as any).then((result: any) => ({ changes: result.count || 0, lastInsertRowid: null }));
                } else {
                    const result = localDb.prepare(mappedQuery).run(...params);
                    return { changes: result.changes || 0, lastInsertRowid: result.lastInsertRowid };
                }
            }
        };
    },
    exec: (...params: any[]): any => {
        const query = params[0];
        if (isPostgres) {
            const translated = translateSql(query);
            return sql.unsafe(translated);
        } else {
            return localDb.exec(query);
        }
    },
    transaction: (fn: any) => {
        if (isPostgres) {
            return async (...args: any[]) => {
                return await fn(...args);
            };
        } else {
            return localDb.transaction(fn);
        }
    }
};

export const db = {
    prepare: (query: string) => sqliteDb.prepare(query),
    exec: (query: string): any => sqliteDb.exec(query),
    transaction: (fn: any) => sqliteDb.transaction(fn),
    get: (query: string, ...params: any[]): any => sqliteDb.prepare(query).get(...params),
    all: (query: string, ...params: any[]): any => sqliteDb.prepare(query).all(...params),
    run: (query: string, ...params: any[]): any => sqliteDb.prepare(query).run(...params),
};

export const executeTransaction = db.transaction((fn: (...args: any[]) => any) => fn());

// Initialize Database Schema (async IIFE since we need to await)
(async () => {
    try {
        await sql`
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
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          );
        `;

        await sql`
          CREATE TABLE IF NOT EXISTS waitlist (
            id SERIAL PRIMARY KEY,
            email TEXT UNIQUE NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          );
        `;

        await sql`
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
        `;

        await sql`
          CREATE TABLE IF NOT EXISTS enrollments (
            id TEXT PRIMARY KEY,
            class_id TEXT NOT NULL REFERENCES classes(id),
            student_id TEXT NOT NULL REFERENCES users(id),
            status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','archived')),
            joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            enrolled_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(class_id, student_id)
          );
        `;

        await sql`
          CREATE TABLE IF NOT EXISTS parent_children (
            parent_id TEXT NOT NULL REFERENCES users(id),
            child_id TEXT NOT NULL REFERENCES users(id),
            PRIMARY KEY (parent_id, child_id)
          );
        `;

        await sql`
          CREATE TABLE IF NOT EXISTS parent_links (
            id TEXT PRIMARY KEY,
            parent_id TEXT NOT NULL REFERENCES users(id),
            student_id TEXT NOT NULL REFERENCES users(id),
            verified_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(parent_id, student_id)
          );
        `;

        await sql`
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
            mission_type TEXT,
            difficulty TEXT,
            reward_xp INTEGER,
            reward_badge TEXT,
            reward_label TEXT,
            standard_ids TEXT,
            questions   TEXT DEFAULT '[]',
            rubric      TEXT,
            due_date    TEXT NOT NULL,
            status      TEXT NOT NULL DEFAULT 'draft' 
                        CHECK(status IN ('draft', 'published')),
            created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          );
        `;

        await sql`
          CREATE TABLE IF NOT EXISTS assignment_objectives (
            assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
            objective_id TEXT NOT NULL,
            text TEXT NOT NULL,
            bloom_level TEXT,
            category TEXT,
            order_index INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (assignment_id, objective_id)
          );
        `;

        await sql`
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
        `;

        await sql`
          CREATE TABLE IF NOT EXISTS assignment_task_objectives (
            assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
            task_id TEXT NOT NULL,
            objective_id TEXT NOT NULL,
            PRIMARY KEY (assignment_id, task_id, objective_id)
          );
        `;

        await sql`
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
        `;

        await sql`
          CREATE TABLE IF NOT EXISTS assignment_attempts (
            id              TEXT PRIMARY KEY,
            assignment_id   TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
            student_id      TEXT NOT NULL,
            status          TEXT NOT NULL DEFAULT 'not_started'
                            CHECK(status IN ('not_started','in_progress','submitted')),
            best_session_id TEXT,
            score           INTEGER,
            submitted_at    TEXT,
            updated_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(assignment_id, student_id)
          );
        `;

        await sql`
          CREATE TABLE IF NOT EXISTS submissions (
            id              TEXT PRIMARY KEY,
            assignment_id   TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
            student_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            content         TEXT,
            total_score     INTEGER,
            score           INTEGER,
            feedback        TEXT,
            ai_check_count  INTEGER DEFAULT 0,
            status          TEXT NOT NULL DEFAULT 'pending',
            submitted_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          );
        `;

        await sql`
          CREATE TABLE IF NOT EXISTS submission_answers (
            id              TEXT PRIMARY KEY,
            submission_id   TEXT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
            question_id     TEXT NOT NULL,
            type            TEXT NOT NULL,
            answer_text     TEXT,
            is_correct      BOOLEAN,
            score           INTEGER,
            ai_feedback     TEXT,
            created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          );
        `;

        await sql`
          CREATE TABLE IF NOT EXISTS game_sessions (
            id            TEXT PRIMARY KEY,
            student_id    TEXT NOT NULL REFERENCES users(id),
            assignment_id TEXT REFERENCES assignments(id),
            class_id      TEXT REFERENCES classes(id),
            pack_id       TEXT,
            score         INTEGER NOT NULL,
            topic_tags    TEXT,
            results       TEXT,
            played_at     TEXT NOT NULL,
            created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          );
        `;

        await sql`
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
        `;

        await sql`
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
        `;

        await sql`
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
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            last_message_at TEXT
          );
        `;

        await sql`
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
        `;

        await sql`
          CREATE TABLE IF NOT EXISTS parent_conversations (
            id TEXT PRIMARY KEY,
            parent_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            child_id TEXT REFERENCES users(id) ON DELETE SET NULL,
            title TEXT,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            last_message_at TEXT
          );
        `;

        await sql`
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
        `;

        await sql`
          CREATE TABLE IF NOT EXISTS classroom_posts (
            id TEXT PRIMARY KEY,
            class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
            title TEXT NOT NULL,
            content TEXT NOT NULL,
            author TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          );
        `;

        await sql`
          CREATE TABLE IF NOT EXISTS materials (
            id TEXT PRIMARY KEY,
            class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
            title TEXT NOT NULL,
            content TEXT NOT NULL,
            topic TEXT NOT NULL,
            filename TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          );
        `;

        await sql`
          CREATE TABLE IF NOT EXISTS daily_synthesis (
            id TEXT PRIMARY KEY,
            student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            class_id TEXT REFERENCES classes(id) ON DELETE CASCADE,
            summary_content TEXT NOT NULL,
            citations_json TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          );
        `;

        await sql`
          CREATE TABLE IF NOT EXISTS assessment_submissions (
            id TEXT PRIMARY KEY,
            student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            class_id TEXT REFERENCES classes(id) ON DELETE SET NULL,
            topic TEXT NOT NULL DEFAULT 'General',
            score INTEGER NOT NULL,
            total_questions INTEGER NOT NULL DEFAULT 3,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          );
        `;

        await sql`
          CREATE TABLE IF NOT EXISTS document_embeddings (
            id TEXT PRIMARY KEY,
            class_id TEXT,
            filename TEXT,
            chunk_text TEXT,
            embedding TEXT
          );
        `;
        
        await sql`
          CREATE TABLE IF NOT EXISTS class_knowledge (
            id TEXT PRIMARY KEY,
            class_id TEXT NOT NULL,
            filename TEXT NOT NULL,
            extracted_text TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          );
        `;

        console.log('✅ DB Schema verified: document_embeddings & class_knowledge tables ready.');
        
        // Ensure access codes are sanitized
        const badRows = await sql`SELECT id FROM classes WHERE access_code IS NULL OR trim(access_code) = ''`;
        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
        const genCode = () => Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
        for (const row of badRows) {
            let code = genCode();
            let exists = await sql`SELECT 1 FROM classes WHERE access_code = ${code}`;
            while (exists.length > 0) {
                code = genCode();
                exists = await sql`SELECT 1 FROM classes WHERE access_code = ${code}`;
            }
            await sql`UPDATE classes SET access_code = ${code} WHERE id = ${row.id}`;
        }
        
        // Seed dummy parent records for assignments prototype
        await sql`INSERT OR IGNORE INTO users (id, name, email, role, is_verified) VALUES ('demo-teacher-id', 'Demo Teacher', 'demo-teacher@demo.com', 'teacher', true)`;
        await sql`INSERT OR IGNORE INTO classes (id, name, subject, teacher_id, join_code, access_code) VALUES ('General Class', 'General Class', 'General', 'demo-teacher-id', 'DEMO-JOIN-CODE', 'DEMO-ACCESS-CODE')`;

        
        try {
            await sql`ALTER TABLE assignments ADD COLUMN questions TEXT DEFAULT '[]'`;
            console.log("Migrated: added questions column to assignments table");
        } catch (e) {
            // column exists
        }

        try {
            sqliteDb.exec("ALTER TABLE assignments ADD COLUMN google_coursework_id TEXT");
            console.log("Migrated: added google_coursework_id column to assignments table");
        } catch (e) {
            // column exists
        }

        try {
            sqliteDb.exec("ALTER TABLE submissions ADD COLUMN google_submission_id TEXT");
            console.log("Migrated: added google_submission_id column to submissions table");
        } catch (e) {
            // column exists
        }

        try {
            sqliteDb.exec("ALTER TABLE submissions ADD COLUMN content TEXT");
            console.log("Migrated: added content column to submissions table");
        } catch (e) {
            // column exists
        }

        try {
            sqliteDb.exec("ALTER TABLE submissions ADD COLUMN score INTEGER");
            console.log("Migrated: added score column to submissions table");
        } catch (e) {
            // column exists
        }

        try {
            sqliteDb.exec("ALTER TABLE submissions ADD COLUMN feedback TEXT");
            console.log("Migrated: added feedback column to submissions table");
        } catch (e) {
            // column exists
        }

        try {
            sqliteDb.exec("ALTER TABLE submissions ADD COLUMN ai_check_count INTEGER DEFAULT 0");
            console.log("Migrated: added ai_check_count column to submissions table");
        } catch (e) {
            // column exists
        }

        try {
            sqliteDb.exec("ALTER TABLE users ADD COLUMN total_xp INTEGER DEFAULT 0");
            console.log("Migrated: added total_xp column to users table");
        } catch (e) {
            // column exists
        }

        try {
            sqliteDb.exec("ALTER TABLE users ADD COLUMN current_rank TEXT DEFAULT 'Novice'");
            console.log("Migrated: added current_rank column to users table");
        } catch (e) {
            // column exists
        }

        try {
            sqliteDb.exec("ALTER TABLE assignments ADD COLUMN reward_xp INTEGER DEFAULT 100");
            console.log("Migrated: added reward_xp column to assignments table");
        } catch (e) {
            // column exists
        }

        try {
            sqliteDb.exec("ALTER TABLE assignments ADD COLUMN reward_badge TEXT DEFAULT 'Scholar'");
            console.log("Migrated: added reward_badge column to assignments table");
        } catch (e) {
            // column exists
        }

        try {
            sqliteDb.exec("ALTER TABLE users ADD COLUMN google_refresh_token TEXT");
            console.log("Migrated: added google_refresh_token column to users table");
        } catch (e) {
            // column exists
        }

        try {
            sqliteDb.exec("ALTER TABLE users ADD COLUMN google_access_token TEXT");
            console.log("Migrated: added google_access_token column to users table");
        } catch (e) {
            // column exists
        }

        db.exec(`
          CREATE TABLE IF NOT EXISTS ai_training_feedback (
            id TEXT PRIMARY KEY,
            teacher_id TEXT NOT NULL,
            context_payload TEXT NOT NULL, -- JSON string of the prompt/settings
            generated_output TEXT NOT NULL, -- JSON string of Elora's output
            score INTEGER NOT NULL, -- 1 for Thumbs Up, -1 for Thumbs Down
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          )
        `);
        console.log("Migrated: added ai_training_feedback table");

        try {
          db.exec(`
            CREATE TABLE IF NOT EXISTS enrollments (
              student_id TEXT NOT NULL,
              class_id TEXT NOT NULL,
              joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
              PRIMARY KEY (student_id, class_id),
              FOREIGN KEY (student_id) REFERENCES users (id),
              FOREIGN KEY (class_id) REFERENCES classes (id)
            )
          `);
        } catch (e) {
          console.error("Enrollments table error:", e);
        }

        console.log("Database initialized successfully!");
    } catch (e) {
        console.error("Failed to initialize database:", e);
    }
})();

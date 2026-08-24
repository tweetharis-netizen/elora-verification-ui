import postgres from 'postgres';

export const DEMO_USER_IDS = new Set(['teacher_1', 'student_1', 'parent_1']);

let sql: any;
try {
    const connectionString = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL;
    if (!connectionString) {
        throw new Error('FATAL: DATABASE_URL environment variable is missing or not set.');
    }
    sql = postgres(connectionString, {
        ssl: 'require',
        max: 10,
        idle_timeout: 20
    });
} catch (error) {
    console.warn("[WARN] Failed to initialize Supabase connection:", error);
}

function polyfillResult(res: any) {
  if (Array.isArray(res)) return res;
  return res || [];
}

export const translateSql = (query: string): string => {
    return query
        .replace(/datetime\('now'\)/gi, 'CURRENT_TIMESTAMP')
        .replace(/datetime\('now',\s*'(-?\d+)\s+days'\)/gi, "(CURRENT_TIMESTAMP + INTERVAL '$1 days')");
};

const mapParams = (query: string) => {
    const translated = translateSql(query);
    let i = 1;
    return translated.replace(/\?/g, () => `$${i++}`);
}

export const sqliteDb = {
    prepare: (query: string) => {
        const mappedQuery = mapParams(query);
        return {
            get: (...params: any[]): any => {
                if (!sql) return Promise.reject(new Error("Database not initialized (missing SUPABASE_URL)"));
                return sql.unsafe(mappedQuery, params as any).then((res: any) => res[0]);
            },
            all: (...params: any[]): any => {
                if (!sql) return Promise.reject(new Error("Database not initialized (missing SUPABASE_URL)"));
                return sql.unsafe(mappedQuery, params as any).then((res: any) => polyfillResult(res));
            },
            run: (...params: any[]): any => {
                if (!sql) return Promise.reject(new Error("Database not initialized (missing SUPABASE_URL)"));
                return sql.unsafe(mappedQuery, params as any).then((result: any) => ({ changes: result.count || 0, lastInsertRowid: null }));
            }
        };
    },
    exec: (...params: any[]): any => {
        if (!sql) return Promise.reject(new Error("Database not initialized (missing SUPABASE_URL)"));
        const query = params[0];
        const translated = translateSql(query);
        return sql.unsafe(translated);
    },
    transaction: (fn: any) => {
        return async (...args: any[]) => {
            return await fn(...args);
        };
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
    if (!sql) {
        console.warn("[WARN] Skipping database schema initialization: Supabase connection not available.");
        return;
    }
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
            timezone TEXT DEFAULT 'UTC',
            device_type TEXT DEFAULT 'unknown',
            country TEXT,
            region TEXT,
            locale TEXT DEFAULT 'en-US',
            last_device_context_updated TIMESTAMP,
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
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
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
            class_id    TEXT REFERENCES classes(id) ON DELETE CASCADE,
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
            assignment_mode TEXT DEFAULT 'standard',
            artifact_html TEXT,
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
            file_name TEXT NOT NULL,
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
          CREATE TABLE IF NOT EXISTS messages (
            id TEXT PRIMARY KEY,
            user_id TEXT,
            role TEXT,
            content TEXT,
            source TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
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
            file_name TEXT,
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
            file_name TEXT,
            filename TEXT,
            chunk_text TEXT,
            embedding TEXT
          );
        `;
        
        await sql`
          CREATE TABLE IF NOT EXISTS class_knowledge (
            id TEXT PRIMARY KEY,
            class_id TEXT NOT NULL,
            file_name TEXT,
            filename TEXT,
            extracted_text TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          );
        `;

        await sql`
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
        `;


        // Ensure calendar_events table exists (gracefully handles fresh deploys)
        try {
          await sql`
            CREATE TABLE IF NOT EXISTS calendar_events (
              id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
              user_id TEXT NOT NULL,
              title TEXT NOT NULL,
              date TEXT,
              event_date TEXT,
              start_time TEXT,
              event_type TEXT DEFAULT 'personal',
              is_pinned BOOLEAN DEFAULT false,
              alarm_config TEXT,
              created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
            );
          `;
          // Defensive: ensure both column aliases exist for schema compatibility
          await sql`ALTER TABLE calendar_events ADD COLUMN IF NOT EXISTS date TEXT;`;
          await sql`ALTER TABLE calendar_events ADD COLUMN IF NOT EXISTS event_date TEXT;`;
          await sql`ALTER TABLE calendar_events ADD COLUMN IF NOT EXISTS start_time TEXT;`;
          console.log('✅ DB Schema: calendar_events table ready.');
        } catch (calErr) {
          console.warn('[WARN] calendar_events table migration skipped (may already exist):', calErr);
        }

        // Defensive column migrations for dual-column and class_id compatibility
        try {
          await sql`ALTER TABLE materials ADD COLUMN IF NOT EXISTS class_id TEXT;`;
          await sql`ALTER TABLE materials ADD COLUMN IF NOT EXISTS file_name TEXT;`;
          await sql`ALTER TABLE materials ADD COLUMN IF NOT EXISTS filename TEXT;`;
          await sql`ALTER TABLE document_embeddings ADD COLUMN IF NOT EXISTS class_id TEXT;`;
          await sql`ALTER TABLE document_embeddings ADD COLUMN IF NOT EXISTS file_name TEXT;`;
          await sql`ALTER TABLE document_embeddings ADD COLUMN IF NOT EXISTS filename TEXT;`;
          await sql`ALTER TABLE class_knowledge ADD COLUMN IF NOT EXISTS class_id TEXT;`;
          await sql`ALTER TABLE class_knowledge ADD COLUMN IF NOT EXISTS file_name TEXT;`;
          await sql`ALTER TABLE class_knowledge ADD COLUMN IF NOT EXISTS filename TEXT;`;
          await sql`ALTER TABLE class_knowledge ADD COLUMN IF NOT EXISTS extracted_text TEXT;`;
          await sql`ALTER TABLE class_knowledge ADD COLUMN IF NOT EXISTS content TEXT;`;
          await sql`ALTER TABLE submissions ADD COLUMN IF NOT EXISTS class_id TEXT;`;
          await sql`ALTER TABLE assignment_attachments ADD COLUMN IF NOT EXISTS class_id TEXT;`;
          await sql`ALTER TABLE assignment_attachments ADD COLUMN IF NOT EXISTS file_name TEXT;`;
          await sql`ALTER TABLE assignment_attachments ADD COLUMN IF NOT EXISTS filename TEXT;`;
          await sql`ALTER TABLE daily_synthesis ADD COLUMN IF NOT EXISTS class_id TEXT;`;
          await sql`ALTER TABLE assessment_submissions ADD COLUMN IF NOT EXISTS class_id TEXT;`;
          await sql`ALTER TABLE classroom_posts ADD COLUMN IF NOT EXISTS class_id TEXT;`;
          await sql`ALTER TABLE assignments ADD COLUMN IF NOT EXISTS class_id TEXT;`;
          await sql`ALTER TABLE assignments ADD COLUMN IF NOT EXISTS assignment_mode TEXT DEFAULT 'standard';`;
          await sql`ALTER TABLE assignments ADD COLUMN IF NOT EXISTS artifact_html TEXT;`;
          await sql`ALTER TABLE game_sessions ADD COLUMN IF NOT EXISTS class_id TEXT;`;
        } catch (colErr) {
          // Ignore if SQLite/Postgres dialect already contains columns or handles differently
        }

        console.log('✅ DB Schema verified: document_embeddings & class_knowledge tables ready with defensive file and class_id columns.');
        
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
        
        // Seed dummy parent records and bypass user for assignments prototype
        await sql`INSERT INTO users (id, name, email, role, is_verified) VALUES ('demo-teacher-id', 'Demo Teacher', 'demo-teacher@demo.com', 'teacher', true) ON CONFLICT (id) DO NOTHING`;
        await sql`INSERT INTO classes (id, name, subject, teacher_id, join_code, access_code) VALUES ('General Class', 'General Class', 'General', 'demo-teacher-id', 'DEMO-JOIN-CODE', 'DEMO-ACCESS-CODE') ON CONFLICT (id) DO NOTHING`;
        try {
            await sql`INSERT INTO users (id, email, role, full_name) VALUES ('00000000-0000-0000-0000-000000000000', 'bypass@elora.dev', 'teacher', 'Founder Bypass') ON CONFLICT (id) DO NOTHING`;
        } catch (e) {
            await sql`INSERT INTO users (id, name, email, role, is_verified) VALUES ('00000000-0000-0000-0000-000000000000', 'Founder Bypass', 'bypass@elora.dev', 'teacher', true) ON CONFLICT (id) DO NOTHING`;
        }

        
        try {
            await sql`ALTER TABLE assignments ADD COLUMN IF NOT EXISTS questions TEXT DEFAULT '[]'`;
            console.log("Migrated: added questions column to assignments table");
        } catch (e) {
            // column exists
        }

        try {
            await sql.unsafe("ALTER TABLE assignments ADD COLUMN IF NOT EXISTS google_coursework_id TEXT");
            console.log("Migrated: added google_coursework_id column to assignments table");
        } catch (e) {
            // column exists
        }

        try {
            await sql.unsafe("ALTER TABLE submissions ADD COLUMN IF NOT EXISTS google_submission_id TEXT");
            console.log("Migrated: added google_submission_id column to submissions table");
        } catch (e) {
            // column exists
        }

        try {
            await sql.unsafe("ALTER TABLE submissions ADD COLUMN IF NOT EXISTS content TEXT");
            console.log("Migrated: added content column to submissions table");
        } catch (e) {
            // column exists
        }

        try {
            await sql.unsafe("ALTER TABLE submissions ADD COLUMN IF NOT EXISTS score INTEGER");
            console.log("Migrated: added score column to submissions table");
        } catch (e) {
            // column exists
        }

        try {
            await sql.unsafe("ALTER TABLE submissions ADD COLUMN IF NOT EXISTS feedback TEXT");
            console.log("Migrated: added feedback column to submissions table");
        } catch (e) {
            // column exists
        }

        try {
            await sql.unsafe("ALTER TABLE submissions ADD COLUMN IF NOT EXISTS ai_check_count INTEGER DEFAULT 0");
            console.log("Migrated: added ai_check_count column to submissions table");
        } catch (e) {
            // column exists
        }

        try {
            await sql.unsafe("ALTER TABLE users ADD COLUMN IF NOT EXISTS total_xp INTEGER DEFAULT 0");
            console.log("Migrated: added total_xp column to users table");
        } catch (e) {
            // column exists
        }

        try {
            await sql.unsafe("ALTER TABLE users ADD COLUMN IF NOT EXISTS current_rank TEXT DEFAULT 'Novice'");
            console.log("Migrated: added current_rank column to users table");
        } catch (e) {
            // column exists
        }

        try {
            await sql.unsafe("ALTER TABLE assignments ADD COLUMN IF NOT EXISTS reward_xp INTEGER DEFAULT 100");
            console.log("Migrated: added reward_xp column to assignments table");
        } catch (e) {
            // column exists
        }

        try {
            await sql.unsafe("ALTER TABLE assignments ADD COLUMN IF NOT EXISTS reward_badge TEXT DEFAULT 'Scholar'");
            console.log("Migrated: added reward_badge column to assignments table");
        } catch (e) {
            // column exists
        }

        try {
            await sql.unsafe("ALTER TABLE users ADD COLUMN IF NOT EXISTS google_refresh_token TEXT");
            console.log("Migrated: added google_refresh_token column to users table");
        } catch (e) {
            // column exists
        }

        try {
            await sql.unsafe("ALTER TABLE users ADD COLUMN IF NOT EXISTS google_access_token TEXT");
            console.log("Migrated: added google_access_token column to users table");
        } catch (e) {
            // column exists
        }

        try {
            await sql`ALTER TABLE assignments ALTER COLUMN class_id DROP NOT NULL;`;
            console.log("Migrated: dropped NOT NULL constraint on assignments class_id");
        } catch (e) {
            // constraint already dropped or column nullable
        }

        await sql.unsafe(`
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
          await sql.unsafe(`
            CREATE TABLE IF NOT EXISTS user_notes (
              id TEXT PRIMARY KEY,
              user_id TEXT NOT NULL,
              title TEXT NOT NULL DEFAULT '',
              content TEXT NOT NULL DEFAULT '',
              role TEXT DEFAULT 'teacher',
              created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
              updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
          `);
          await sql.unsafe(`CREATE INDEX IF NOT EXISTS idx_user_notes_user_id ON user_notes(user_id)`);
          console.log("Migrated: added user_notes table and index");
        } catch (e) {
          console.error("user_notes table migration error:", e);
        }

        try {
          await sql`ALTER TABLE messages ADD COLUMN IF NOT EXISTS source TEXT;`;
          console.log("Migrated: ensured source column on messages table");
        } catch (e) {
          console.warn("[WARN] Could not alter messages table:", e);
        }

        try {
          await sql`NOTIFY pgrst, 'reload schema';`;
          console.log("Notified PostgREST schema reload.");
        } catch (e) {
          console.warn("[WARN] PostgREST schema reload notification failed:", e);
        }

        console.log("Database initialized successfully!");
    } catch (e) {
        console.error("Failed to initialize database:", e);
    }
})();

import postgres from 'postgres';

export const DEMO_USER_IDS = new Set(['teacher_1', 'student_1', 'parent_1']);

if (!process.env.POSTGRES_URL) {
    console.warn("WARNING: POSTGRES_URL environment variable is not set. Database connections will use an in-memory mock fallback.");
}

// Global in-memory tables for test/fallback persistence
const inMemoryTables: { [tableName: string]: any[] } = {
  users: [],
  waitlist: [],
  classes: [],
  enrollments: [],
  parent_children: [],
  parent_links: [],
  assignments: [],
  assignment_objectives: [],
  assignment_tasks: [],
  assignment_task_objectives: [],
  assignment_attachments: [],
  assignment_attempts: [],
  game_sessions: [],
  teacher_conversations: [],
  teacher_conversation_messages: [],
  student_conversations: [],
  student_conversation_messages: [],
  classroom_posts: [],
  materials: [],
  daily_synthesis: [],
  assessment_submissions: []
};

// Helper tokenizer to split SQL values correctly while respecting quoted strings
function parseInsertValues(valuesStr: string, params: any[]): any[] {
    const result: any[] = [];
    let paramIndex = 0;
    
    const tokens: string[] = [];
    let current = '';
    let inQuote = false;
    let quoteChar = '';
    
    for (let i = 0; i < valuesStr.length; i++) {
        const char = valuesStr[i];
        if ((char === "'" || char === '"') && (i === 0 || valuesStr[i-1] !== '\\')) {
            if (!inQuote) {
                inQuote = true;
                quoteChar = char;
            } else if (char === quoteChar) {
                inQuote = false;
            }
            current += char;
        } else if (char === ',' && !inQuote) {
            tokens.push(current.trim());
            current = '';
        } else {
            current += char;
        }
    }
    if (current.trim()) {
        tokens.push(current.trim());
    }

    for (const token of tokens) {
        const lowerToken = token.toLowerCase();
        if (token === '?') {
            result.push(params[paramIndex++]);
        } else if (token.startsWith("'") && token.endsWith("'")) {
            result.push(token.slice(1, -1));
        } else if (token.startsWith('"') && token.endsWith('"')) {
            result.push(token.slice(1, -1));
        } else if (lowerToken === 'null') {
            result.push(null);
        } else if (lowerToken === "datetime('now')" || lowerToken === "now()" || lowerToken === "current_timestamp") {
            result.push(new Date().toISOString());
        } else if (!isNaN(Number(token))) {
            result.push(Number(token));
        } else {
            result.push(token);
        }
    }
    return result;
}

// Simple query handler that mocks SQLite/Postgres operations in memory
function queryInMemory(queryText: string, params: any[]): any {
    const unifiedQuery = queryText.replace(/\$\d+/g, '?');
    const normalized = unifiedQuery.replace(/\s+/g, ' ').trim();
    
    // 1. CREATE TABLE (noop)
    if (normalized.toUpperCase().startsWith('CREATE TABLE')) {
        const res: any = [];
        res.count = 0;
        return res;
    }
    
    // 2. INSERT
    if (normalized.toUpperCase().startsWith('INSERT')) {
        const tableMatch = normalized.match(/INSERT\s+(?:OR\s+IGNORE\s+)?INTO\s+(\w+)/i);
        const tableName = tableMatch ? tableMatch[1].toLowerCase() : '';
        const isIgnore = normalized.toUpperCase().includes('OR IGNORE');
        
        const colsMatch = normalized.match(/\(([^)]+)\)\s*VALUES\s*\((.+)\)/is);
        if (colsMatch && tableName && inMemoryTables[tableName]) {
            const columns = colsMatch[1].split(',').map(s => s.trim().toLowerCase().replace(/["'`]/g, ''));
            const valuesStr = colsMatch[2];
            const parsedValues = parseInsertValues(valuesStr, params);
            
            const row: any = {};
            for (let i = 0; i < columns.length; i++) {
                row[columns[i]] = parsedValues[i];
            }
            
            // Apply unique checks
            const tableData = inMemoryTables[tableName];
            let isDuplicate = false;
            
            if (tableName === 'users') {
                if (tableData.some((r: any) => r.id === row.id || (row.email && r.email === row.email))) {
                    isDuplicate = true;
                }
            } else if (tableName === 'classes') {
                if (tableData.some((r: any) => r.id === row.id || (row.join_code && r.join_code === row.join_code) || (row.access_code && r.access_code === row.access_code))) {
                    isDuplicate = true;
                }
            } else if (tableName === 'enrollments') {
                if (tableData.some((r: any) => r.id === row.id || (r.class_id === row.class_id && r.student_id === row.student_id))) {
                    isDuplicate = true;
                }
            } else {
                if (row.id && tableData.some((r: any) => r.id === row.id)) {
                    isDuplicate = true;
                }
            }
            
            if (isDuplicate) {
                if (isIgnore) {
                    const res: any = [];
                    res.count = 0;
                    return res;
                } else {
                    throw new Error(`UNIQUE constraint failed: Duplicate entry in ${tableName}`);
                }
            }
            
            tableData.push(row);
            const res: any = [];
            res.count = 1;
            return res;
        }
    }
    
    // 3. SELECT
    if (normalized.toUpperCase().startsWith('SELECT')) {
        const fromMatch = normalized.match(/FROM\s+(\w+)/i);
        const tableName = fromMatch ? fromMatch[1].toLowerCase() : '';
        const tableData = inMemoryTables[tableName] || [];
        
        // SELECT 1 FROM classes WHERE access_code = ${code}
        if (tableName === 'classes' && normalized.includes('access_code =')) {
            const val = params[0];
            const found = tableData.filter((r: any) => r.access_code === val);
            return found;
        }

        // SELECT * FROM users WHERE id = ? or LOWER(id) = LOWER(?)
        if (tableName === 'users' && (normalized.includes('id =') || normalized.includes('lower(id) ='))) {
            const val = params[0];
            return tableData.filter((r: any) => String(r.id).toLowerCase() === String(val).toLowerCase());
        }

        // SELECT * FROM users WHERE email = ?
        if (tableName === 'users' && normalized.includes('email =')) {
            const val = params[0];
            return tableData.filter((r: any) => String(r.email).toLowerCase() === String(val).toLowerCase());
        }
        
        // SELECT * FROM classes WHERE UPPER(REPLACE(REPLACE(access_code, '-', ''), '\r', '')) = ? OR UPPER(REPLACE(REPLACE(join_code, '-', ''), '\r', '')) = ?
        if (tableName === 'classes' && normalized.includes('REPLACE(access_code')) {
            const val1 = String(params[0] ?? '').replace(/[- \r\n]/g, '').toUpperCase();
            const val2 = String(params[1] ?? '').replace(/[- \r\n]/g, '').toUpperCase();
            const found = tableData.filter((r: any) => {
                const c1 = String(r.access_code ?? '').replace(/[- \r\n]/g, '').toUpperCase();
                const c2 = String(r.join_code ?? '').replace(/[- \r\n]/g, '').toUpperCase();
                return c1 === val1 || c2 === val2;
            });
            return found;
        }
        
        // SELECT * FROM classes WHERE id = ?
        if (tableName === 'classes' && normalized.includes('id =')) {
            const val = params[0];
            return tableData.filter((r: any) => r.id === val);
        }
        
        // SELECT * FROM enrollments WHERE class_id = ? AND student_id = ?
        if (tableName === 'enrollments' && normalized.includes('class_id =') && normalized.includes('student_id =')) {
            const valClass = params[0];
            const valStudent = params[1];
            return tableData.filter((r: any) => r.class_id === valClass && r.student_id === valStudent);
        }
        
        // SELECT * FROM student_conversation_messages WHERE conversation_id = ? ORDER BY created_at DESC LIMIT 200
        if (tableName === 'student_conversation_messages' && normalized.includes('conversation_id =')) {
            const val = params[0];
            let list = tableData.filter((r: any) => r.conversation_id === val);
            list = [...list].sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
            return list.slice(0, 200);
        }

        // SELECT id FROM classes WHERE access_code IS NULL OR trim(access_code) = ''
        if (tableName === 'classes' && normalized.includes('access_code IS NULL')) {
            return tableData.filter((r: any) => !r.access_code || !r.access_code.trim());
        }
        
        // Default select all
        return tableData;
    }
    
    // 4. UPDATE
    if (normalized.toUpperCase().startsWith('UPDATE')) {
        const updateMatch = normalized.match(/UPDATE\s+(\w+)/i);
        const tableName = updateMatch ? updateMatch[1].toLowerCase() : '';
        const tableData = inMemoryTables[tableName] || [];
        
        // UPDATE classes SET access_code = ${code} WHERE id = ${row.id}
        if (tableName === 'classes' && normalized.includes('access_code =') && normalized.includes('id =')) {
            const code = params[0];
            const id = params[1];
            const row = tableData.find((r: any) => r.id === id);
            if (row) row.access_code = code;
            const res: any = []; res.count = 1; return res;
        }
        
        // UPDATE users SET is_verified = 1, verification_token = NULL WHERE id = ?
        if (tableName === 'users' && normalized.includes('is_verified = 1')) {
            const id = params[0];
            const row = tableData.find((r: any) => r.id === id);
            if (row) {
                row.is_verified = true;
                row.verification_token = null;
            }
            const res: any = []; res.count = 1; return res;
        }
        
        // UPDATE users SET verification_token = ? WHERE id = ?
        if (tableName === 'users' && normalized.includes('verification_token =') && !normalized.includes('is_verified')) {
            const token = params[0];
            const id = params[1];
            const row = tableData.find((r: any) => r.id === id);
            if (row) row.verification_token = token;
            const res: any = []; res.count = 1; return res;
        }
        
        // UPDATE users SET password_hash = ? WHERE id = ?
        if (tableName === 'users' && normalized.includes('password_hash =')) {
            const hash = params[0];
            const id = params[1];
            const row = tableData.find((r: any) => r.id === id);
            if (row) row.password_hash = hash;
            const res: any = []; res.count = 1; return res;
        }
    }
    
    // 5. DELETE
    if (normalized.toUpperCase().startsWith('DELETE')) {
        const deleteMatch = normalized.match(/DELETE\s+FROM\s+(\w+)/i);
        const tableName = deleteMatch ? deleteMatch[1].toLowerCase() : '';
        
        if (tableName && inMemoryTables[tableName]) {
            let count = 0;
            // DELETE FROM student_conversation_messages WHERE conversation_id = ?
            if (tableName === 'student_conversation_messages' && normalized.includes('conversation_id =')) {
                const val = params[0];
                const beforeCount = inMemoryTables[tableName].length;
                inMemoryTables[tableName] = inMemoryTables[tableName].filter((r: any) => r.conversation_id !== val);
                count = beforeCount - inMemoryTables[tableName].length;
            }
            // DELETE FROM student_conversations WHERE id = ?
            else if (tableName === 'student_conversations' && normalized.includes('id =')) {
                const val = params[0];
                const beforeCount = inMemoryTables[tableName].length;
                inMemoryTables[tableName] = inMemoryTables[tableName].filter((r: any) => r.id !== val);
                count = beforeCount - inMemoryTables[tableName].length;
            }
            // DELETE FROM enrollments WHERE id = ?
            else if (tableName === 'enrollments' && normalized.includes('id =')) {
                const val = params[0];
                const beforeCount = inMemoryTables[tableName].length;
                inMemoryTables[tableName] = inMemoryTables[tableName].filter((r: any) => r.id !== val);
                count = beforeCount - inMemoryTables[tableName].length;
            }
            // DELETE FROM classes WHERE id = ?
            else if (tableName === 'classes' && normalized.includes('id =')) {
                const val = params[0];
                const beforeCount = inMemoryTables[tableName].length;
                inMemoryTables[tableName] = inMemoryTables[tableName].filter((r: any) => r.id !== val);
                count = beforeCount - inMemoryTables[tableName].length;
            }
            // DELETE FROM users WHERE id = ?
            else if (tableName === 'users' && normalized.includes('id =')) {
                const val = params[0];
                const beforeCount = inMemoryTables[tableName].length;
                inMemoryTables[tableName] = inMemoryTables[tableName].filter((r: any) => r.id !== val);
                count = beforeCount - inMemoryTables[tableName].length;
            }
            // general cleanup for DUP-00 class
            else if (tableName === 'classes' && normalized.includes("id = 'dupe_test'")) {
                const beforeCount = inMemoryTables[tableName].length;
                inMemoryTables[tableName] = inMemoryTables[tableName].filter((r: any) => r.id !== 'dupe_test');
                count = beforeCount - inMemoryTables[tableName].length;
            }
            
            const res: any = [];
            res.count = count;
            return res;
        }
    }
    
    const res: any = [];
    res.count = 0;
    return res;
}

// Transaction Pooler / Direct Postgres connection
let sql: any;
if (process.env.POSTGRES_URL) {
    sql = postgres(process.env.POSTGRES_URL, {
        ssl: 'require',
        max: 10,
        idle_timeout: 20
    });
} else {
    const noopSql: any = function(strings: any, ...values: any[]) {
        const queryText = strings.join('?');
        return Promise.resolve(queryInMemory(queryText, values));
    };
    noopSql.unsafe = async (query: string, params: any[] = []) => {
        return await queryInMemory(query, params);
    };
    sql = noopSql;
}

// Polyfill array push to ensure we can work with query results like arrays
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
        const pgQuery = mapParams(query);
        return {
            get: async (...params: any[]): Promise<any> => {
                const result = await sql.unsafe(pgQuery, params as any);
                return result[0];
            },
            all: async (...params: any[]): Promise<any[]> => {
                const result = await sql.unsafe(pgQuery, params as any);
                return polyfillResult(result);
            },
            run: async (...params: any[]): Promise<any> => {
                const result = await sql.unsafe(pgQuery, params as any);
                return { changes: result.count || 0, lastInsertRowid: null };
            }
        };
    },
    exec: async (query: string): Promise<any> => {
        const translated = translateSql(query);
        return await sql.unsafe(translated);
    },
    transaction: (fn: any) => {
        return async (...args: any[]) => {
            return await fn(...args);
        };
    }
};

export const db = {
    prepare: (query: string) => sqliteDb.prepare(query),
    exec: async (query: string): Promise<any> => sqliteDb.exec(query),
    transaction: (fn: any) => sqliteDb.transaction(fn),
    get: async (query: string, ...params: any[]): Promise<any> => await sqliteDb.prepare(query).get(...params),
    all: async (query: string, ...params: any[]): Promise<any[]> => await sqliteDb.prepare(query).all(...params),
    run: async (query: string, ...params: any[]): Promise<any> => await sqliteDb.prepare(query).run(...params),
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
            questions   TEXT,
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
            total_score     INTEGER,
            status          TEXT NOT NULL DEFAULT 'pending'
                            CHECK(status IN ('pending', 'graded', 'late')),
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
        
        try {
            await sql`ALTER TABLE assignments ADD COLUMN questions TEXT DEFAULT '[]'`;
            console.log("Migrated: added questions column to assignments table");
        } catch (e) {
            // column exists
        }

        console.log("Database initialized successfully!");
    } catch (e) {
        console.error("Failed to initialize database:", e);
    }
})();

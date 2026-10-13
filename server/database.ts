import postgres from 'postgres';
import Database from 'better-sqlite3';
import path from 'path';

export const DEMO_USER_IDS = new Set(['teacher_1', 'student_1', 'parent_1']);

let sql: any;
let localSqlite: any = null;

try {
    const connectionString = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL;
    if (!connectionString) {
        throw new Error('FATAL: DATABASE_URL environment variable is missing or not set.');
    }
    sql = postgres(connectionString, {
        ssl: 'require',
        max: 10,
        idle_timeout: 20,
        connect_timeout: 10,   // fail fast if Supabase Postgres is unreachable (seconds)
        max_lifetime: 1800,    // recycle connections every 30 min to avoid stale sockets
    });
} catch (error) {
    console.warn("[WARN] Failed to initialize Supabase connection:", error);
    try {
        localSqlite = new Database(path.resolve(process.cwd(), 'elora.db'));
        localSqlite.pragma('journal_mode = WAL');
        console.log('[DB] Fallback: using local SQLite database (elora.db)');
    } catch (e) {
        console.warn('[WARN] Failed to initialize local SQLite database:', e);
    }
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

import { AsyncLocalStorage } from 'node:async_hooks';

const txStorage = new AsyncLocalStorage<any>();

export const sqliteDb = {
    prepare: (query: string) => {
        const mappedQuery = mapParams(query);
        const sanitizeParams = (params: any[]) => params.map(p => p === undefined ? null : (typeof p === 'boolean' ? (p ? 1 : 0) : p));
        return {
            get: (...params: any[]): any => {
                if (!sql) {
                    if (localSqlite) {
                        try {
                            const res = localSqlite.prepare(query).get(...sanitizeParams(params));
                            return Promise.resolve(res);
                        } catch (e) {
                            return Promise.reject(e);
                        }
                    }
                    return Promise.reject(new Error("Database not initialized (missing SUPABASE_URL)"));
                }
                const client = txStorage.getStore() || sql;
                return client.unsafe(mappedQuery, sanitizeParams(params) as any).then((res: any) => res[0]);
            },
            all: (...params: any[]): any => {
                if (!sql) {
                    if (localSqlite) {
                        try {
                            const res = localSqlite.prepare(query).all(...sanitizeParams(params));
                            return Promise.resolve(polyfillResult(res));
                        } catch (e) {
                            return Promise.reject(e);
                        }
                    }
                    return Promise.reject(new Error("Database not initialized (missing SUPABASE_URL)"));
                }
                const client = txStorage.getStore() || sql;
                return client.unsafe(mappedQuery, sanitizeParams(params) as any).then((res: any) => polyfillResult(res));
            },
            run: (...params: any[]): any => {
                if (!sql) {
                    if (localSqlite) {
                        try {
                            const result = localSqlite.prepare(query).run(...sanitizeParams(params));
                            return Promise.resolve({
                                changes: result.changes,
                                lastInsertRowid: result.lastInsertRowid
                            });
                        } catch (e) {
                            return Promise.reject(e);
                        }
                    }
                    return Promise.reject(new Error("Database not initialized (missing SUPABASE_URL)"));
                }
                const client = txStorage.getStore() || sql;
                return client.unsafe(mappedQuery, sanitizeParams(params) as any).then((result: any) => ({
                    changes: typeof result?.count === 'number' ? result.count : (Array.isArray(result) ? result.length : 0),
                    lastInsertRowid: null
                }));
            }
        };

    },
    exec: (...params: any[]): any => {
        if (!sql) {
            if (localSqlite) {
                try {
                    return Promise.resolve(localSqlite.exec(params[0]));
                } catch (e) {
                    return Promise.reject(e);
                }
            }
            return Promise.reject(new Error("Database not initialized (missing SUPABASE_URL)"));
        }
        const query = params[0];
        const translated = translateSql(query);
        const client = txStorage.getStore() || sql;
        return client.unsafe(translated);
    },
    transaction: (fn: any) => {
        return async (...args: any[]) => {
            return await withTransaction(() => fn(...args));
        };
    }
};

export function closeDatabaseForTests(): void {
    if (process.env.NODE_ENV === 'test' && localSqlite) {
        localSqlite.close();
        localSqlite = null;
    }
}

export const withTransaction = async <T>(fn: () => Promise<T> | T): Promise<T> => {
    if (!sql) {
        if (localSqlite) {
            const alreadyInTx = Boolean(localSqlite.inTransaction);
            if (alreadyInTx) {
                return await fn();
            }
            localSqlite.exec('BEGIN IMMEDIATE');
            try {
                const res = await fn();
                if (localSqlite.inTransaction) {
                    localSqlite.exec('COMMIT');
                }
                return res;
            } catch (err) {
                if (localSqlite.inTransaction) {
                    try {
                        localSqlite.exec('ROLLBACK');
                    } catch {}
                }
                throw err;
            }
        }
        return await fn();
    }
    const currentTx = txStorage.getStore();
    if (currentTx) {
        return await fn();
    }
    return await sql.begin(async (tx: any) => {
        return await txStorage.run(tx, () => fn());
    });
};

export const db = {
    prepare: (query: string) => sqliteDb.prepare(query),
    exec: (query: string): any => sqliteDb.exec(query),
    transaction: (fn: any) => sqliteDb.transaction(fn),
    get: (query: string, ...params: any[]): any => sqliteDb.prepare(query).get(...params),
    all: (query: string, ...params: any[]): any => sqliteDb.prepare(query).all(...params),
    run: (query: string, ...params: any[]): any => sqliteDb.prepare(query).run(...params),
};

export const executeTransaction = withTransaction;

export let getWithTimeout = async (query: string, timeoutMs: number, ...params: any[]): Promise<any> => {
    if ((global as any).__mockGetWithTimeout) return (global as any).__mockGetWithTimeout(query, timeoutMs, ...params);
    if (!sql) {
        return Promise.race([
            sqliteDb.prepare(query).get(...params),
            new Promise((_, reject) => setTimeout(() => reject(new Error('DB timeout')), timeoutMs))
        ]);
    }
    return await withTransaction(async () => {
        const tx = txStorage.getStore() || sql;
        await tx.unsafe(`SET LOCAL statement_timeout = ${timeoutMs}`);
        return await sqliteDb.prepare(query).get(...params);
    });
};

export const isPostgres = (): boolean => Boolean(sql);

/**
 * Executes an asynchronous function while holding a PostgreSQL session advisory lock.
 * Guaranteed to execute lock and unlock on the same dedicated connection from the connection pool.
 */
export const withAdvisoryLock = async <T>(lockId: number, fn: () => Promise<T>): Promise<T> => {
    if (!sql) {
        return await fn();
    }
    const reserved = await sql.reserve();
    try {
        await reserved.unsafe(`SELECT pg_advisory_lock(${lockId})`);
        try {
            return await fn();
        } finally {
            await reserved.unsafe(`SELECT pg_advisory_unlock(${lockId})`).catch(() => {});
        }
    } finally {
        reserved.release();
    }
};

/**
 * Authoritative database initialization procedure.
 * Runs versioned migrations, applies post-migration sanitization and seeding,
 * and notifies PostgREST schema reload.
 * Throws on any error so caller can abort cleanly without false positive success logs.
 */
export const initializeDatabase = async (): Promise<void> => {
    if (!sql) {
        if (localSqlite) {
            console.log("[DB] Using local SQLite database (elora.db).");
            const { runMigrations } = await import('./db/migrator.js');
            await runMigrations(db);

            // Administrative cleanup of explicitly orphaned sentinel assignments
            try {
                await db.run(`
                    DELETE FROM assignments 
                    WHERE (teacher_id = '00000000-0000-0000-0000-000000000000' OR id = 'assign_studio_1789223741744_yea3l')
                      AND class_id IS NULL
                `);
            } catch (cleanErr) {
                console.warn('[DB Cleanup] Orphaned sentinel assignment cleanup notice:', cleanErr);
            }

            const missingUserCols = [
                'total_xp INTEGER DEFAULT 0',
                "current_rank TEXT DEFAULT 'Novice'",
                "timezone TEXT DEFAULT 'UTC'",
                'device_hash TEXT',
                'last_login_ip TEXT',
                'google_refresh_token TEXT',
                'google_access_token TEXT',
                'teacher_access_code_required BOOLEAN NOT NULL DEFAULT 0',
                'email_verification_otp TEXT',
                'email_verification_expires_at TIMESTAMP',
                'email_verification_attempts INTEGER NOT NULL DEFAULT 0'
            ];
            for (const col of missingUserCols) {
                try {
                    localSqlite.prepare(`ALTER TABLE users ADD COLUMN ${col}`).run();
                } catch (_) {
                    // Column already exists
                }
            }

            console.log("[DB] Local SQLite database migrations initialized successfully!");
        } else {
            console.warn("[WARN] Skipping database schema initialization: database connection not available.");
        }
        return;
    }

    const { runMigrations } = await import('./db/migrator.js');
    await runMigrations(db);

    // Administrative cleanup of explicitly orphaned sentinel assignments
    try {
        await db.run(`
            DELETE FROM assignments 
            WHERE (teacher_id = '00000000-0000-0000-0000-000000000000' OR id = 'assign_studio_1789223741744_yea3l')
              AND class_id IS NULL
        `);
    } catch (cleanErr) {
        console.warn('[DB Cleanup] Orphaned sentinel assignment cleanup notice:', cleanErr);
    }

    // Ensure access codes are sanitized for legacy demo classes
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
    
    // Seed baseline demo teacher records for local verification
    await sql`INSERT INTO users (id, name, email, role, is_verified) VALUES ('demo-teacher-id', 'Demo Teacher', 'demo-teacher@demo.com', 'teacher', true) ON CONFLICT (id) DO NOTHING`;
    await sql`INSERT INTO classes (id, name, subject, teacher_id, join_code, access_code) VALUES ('General Class', 'General Class', 'General', 'demo-teacher-id', 'DEMO-JOIN-CODE', 'DEMO-ACCESS-CODE') ON CONFLICT (id) DO NOTHING`;

    try {
        await sql`NOTIFY pgrst, 'reload schema';`;
        console.log("Notified PostgREST schema reload.");
    } catch (e) {
        console.warn("[WARN] PostgREST schema reload notification failed:", e);
    }

    console.log("Database initialized successfully!");
};

import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const originalCwd = process.cwd();
const originalNodeEnv = process.env.NODE_ENV;
const originalDatabaseUrl = process.env.DATABASE_URL;
const originalSupabaseDbUrl = process.env.SUPABASE_DB_URL;
const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'elora-production-db-'));

try {
    process.chdir(tempDir);
    process.env.NODE_ENV = 'production';
    delete process.env.DATABASE_URL;
    delete process.env.SUPABASE_DB_URL;

    await assert.rejects(
        import('../server/database.js'),
        /DATABASE_URL environment variable is missing|Refusing to fall back/i,
        'Production database initialization must fail when no PostgreSQL connection is configured',
    );

    assert.equal(
        await fs.stat(path.join(tempDir, 'elora.db')).then(() => true).catch(() => false),
        false,
        'Production initialization must not create a local SQLite database',
    );

    console.log('Production database fail-closed test passed.');
} finally {
    process.chdir(originalCwd);
    await fs.rm(tempDir, { recursive: true, force: true });
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalDatabaseUrl;
    if (originalSupabaseDbUrl === undefined) delete process.env.SUPABASE_DB_URL;
    else process.env.SUPABASE_DB_URL = originalSupabaseDbUrl;
}

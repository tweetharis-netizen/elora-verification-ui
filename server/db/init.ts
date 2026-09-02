import { db } from '../database.js';
import { runMigrations } from './migrator.js';

export const initDb = async () => {
    try {
        console.log('[DB] Running versioned database migrations...');
        const result = await runMigrations(db);
        console.log(`[DB] Database migrations finished successfully. (${result.applied.length} applied, ${result.skipped.length} skipped)`);
    } catch (error) {
        console.error('[DB] FATAL ERROR during versioned schema migration:', error);
        throw error;
    }
};


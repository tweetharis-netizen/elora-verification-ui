import { initializeDatabase } from '../database.js';

export const initDb = async () => {
    try {
        console.log('[DB] Running authoritative database initialization...');
        await initializeDatabase();
        console.log('[DB] Database initialization and schema verification complete.');
    } catch (error) {
        console.error('[DB] FATAL ERROR during database initialization:', error);
        throw error;
    }
};



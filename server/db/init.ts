import { db } from '../database.js';

export const initDb = async () => {
    console.log('[DB] Initializing database schema...');
    
    // Ensure strict foreign key constraints are enabled
    await db.exec(`PRAGMA foreign_keys = ON;`);

    // Create assignments table
    await db.exec(`
        CREATE TABLE IF NOT EXISTS assignments (
            id TEXT PRIMARY KEY,
            teacher_id TEXT NOT NULL,
            title TEXT NOT NULL,
            description TEXT,
            rubric TEXT,
            due_date DATETIME,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
    `);

    // Create submissions table
    await db.exec(`
        CREATE TABLE IF NOT EXISTS submissions (
            id TEXT PRIMARY KEY,
            assignment_id TEXT NOT NULL,
            student_id TEXT NOT NULL,
            content TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'draft',
            submitted_at DATETIME,
            FOREIGN KEY (assignment_id) REFERENCES assignments(id)
        );
    `);

    // Create evaluations table
    await db.exec(`
        CREATE TABLE IF NOT EXISTS evaluations (
            id TEXT PRIMARY KEY,
            submission_id TEXT NOT NULL UNIQUE,
            score INTEGER,
            ai_feedback TEXT,
            teacher_override_notes TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (submission_id) REFERENCES submissions(id)
        );
    `);
    
    console.log('[DB] Database schema initialized successfully.');
};

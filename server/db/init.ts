import { db } from '../database.js';

export const initDb = async () => {
    try {
        console.log('[DB] Initializing database schema...');
        
        // Ensure strict foreign key constraints are enabled

        // Drop existing tables for fresh schema
        await db.exec(`
            DROP TABLE IF EXISTS evaluations;
            DROP TABLE IF EXISTS submissions;
        `);

        // Create assignments table
        await db.exec(`
            CREATE TABLE IF NOT EXISTS assignments (
                id TEXT PRIMARY KEY,
                teacher_id TEXT NOT NULL,
                title TEXT NOT NULL,
                description TEXT,
                rubric TEXT,
                due_date TIMESTAMP,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);

        // Create submissions table
        await db.exec(`
            CREATE TABLE IF NOT EXISTS submissions (
                id TEXT PRIMARY KEY,
                assignment_id TEXT NOT NULL,
                class_id TEXT,
                student_id TEXT NOT NULL,
                content TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'draft',
                score INTEGER,
                feedback TEXT,
                total_score INTEGER,
                ai_check_count INTEGER DEFAULT 0,
                submitted_at TIMESTAMP,
                FOREIGN KEY (assignment_id) REFERENCES assignments(id)
            );
        `);

        try {
            await db.exec(`ALTER TABLE submissions ADD COLUMN IF NOT EXISTS class_id TEXT;`);
        } catch (e) {
            // Column already exists
        }

        // Create evaluations table
        await db.exec(`
            CREATE TABLE IF NOT EXISTS evaluations (
                id TEXT PRIMARY KEY,
                submission_id TEXT NOT NULL,
                score INTEGER,
                ai_feedback TEXT,
                teacher_override_notes TEXT,
                evaluation_type TEXT DEFAULT 'formative',
                draft_content TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (submission_id) REFERENCES submissions(id)
            );
        `);
        
        try {
            await db.exec(`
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

        console.log('[DB] Database schema initialized successfully.');
    } catch (error) {
        console.error('[DB] FATAL ERROR during schema initialization:', error);
    }
};

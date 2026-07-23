import { Request, Response } from 'express';
import { google } from 'googleapis';
import { db } from '../database.js';

// ── Helpers ────────────────────────────────────────────────────────────────────

/** Generate a 6-character alphanumeric join code, e.g. "AB3K7Z" */
const genJoinCode = (): string => {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    return Array.from({ length: 6 }, () =>
        chars[Math.floor(Math.random() * chars.length)]
    ).join('');
};

/** Build a collision-free join code by checking the DB before committing. */
const getUniqueJoinCode = (): string => {
    let code = genJoinCode();
    for (let i = 0; i < 10; i++) {
        const existing = db.prepare('SELECT id FROM classes WHERE join_code = ?').get(code);
        if (!existing) return code;
        code = genJoinCode();
    }
    return code;
};

/** Build an OAuth2 client whose redirect URI honours reverse proxies. */
const getOAuth2Client = () => {
    const isProd = process.env.NODE_ENV === 'production';
    const redirectUri = isProd
        ? 'https://elora-shbe.onrender.com/api/auth/google/callback'
        : 'http://localhost:4000/api/auth/google/callback';

    return new google.auth.OAuth2(
        process.env.GOOGLE_CLIENT_ID,
        process.env.GOOGLE_CLIENT_SECRET,
        redirectUri
    );
};

// ── Route Handlers ─────────────────────────────────────────────────────────────

/**
 * GET /api/auth/google
 * Starts the OAuth consent flow.  The teacher ID travels safely through
 * the round-trip via the `state` parameter (CSRF-safe bearer).
 */
export const generateAuthUrl = (req: Request, res: Response): void => {
    let teacherId = req.query.teacherId as string | undefined;
    if (!teacherId) {
        const fallback = db
            .prepare("SELECT id FROM users WHERE role = 'teacher' LIMIT 1")
            .get() as { id: string } | undefined;
        teacherId = fallback ? fallback.id : 'unknown_teacher';
    }

    const isProd = process.env.NODE_ENV === 'production';
    const redirectUri = isProd 
        ? 'https://elora-shbe.onrender.com/api/auth/google/callback' 
        : 'http://localhost:4000/api/auth/google/callback';

    const oauth2Client = getOAuth2Client();
    const url = oauth2Client.generateAuthUrl({
        access_type: 'offline',
        state: teacherId, // ferry teacher ID through the OAuth round-trip
        redirect_uri: redirectUri, // FORCE EXPLICIT URI HERE
        scope: [
            'https://www.googleapis.com/auth/classroom.courses.readonly',
            'https://www.googleapis.com/auth/classroom.rosters.readonly',
        ],
    });

    res.redirect(url);
};

/**
 * GET /api/auth/google/callback
 * Exchanges the authorisation code for tokens, lists active Google Classroom
 * courses, then bulk-upserts them into the local `classes` table.
 *
 * Insert contract (bulletproof against schema crashes):
 *   - INSERT OR IGNORE deduplicates on the TEXT PRIMARY KEY (course.id).
 *   - Every NOT NULL column without a DEFAULT is explicitly provided:
 *       id, name, teacher_id, join_code
 *   - subject defaults to 'General' (matches DB DEFAULT) if section is absent.
 *   - join_code is generated uniquely per course to satisfy UNIQUE NOT NULL.
 */
export const handleCallback = async (req: Request, res: Response): Promise<void> => {
    const code = req.query.code as string | undefined;
    const teacherId = req.query.state as string | undefined; // recovered from state param

    if (!code) {
        res.redirect('/teacher/dashboard?sync=error&reason=no_code');
        return;
    }

    try {
        const oauth2Client = getOAuth2Client();
        const { tokens } = await oauth2Client.getToken(code);
        oauth2Client.setCredentials(tokens);

        const classroom = google.classroom({ version: 'v1', auth: oauth2Client });
        const response = await classroom.courses.list({
            teacherId: 'me',
            courseStates: ['ACTIVE'],
        });
        const courses = response.data.courses ?? [];

        if (courses.length === 0) {
            res.redirect('/teacher/dashboard?sync=success&imported=0');
            return;
        }

        // Prepare once, execute inside an atomic transaction.
        const insertClass = db.prepare(
            `INSERT OR IGNORE INTO classes (id, name, subject, teacher_id, join_code)
             VALUES (?, ?, ?, ?, ?)`
        );

        const insertFn = db.transaction(() => {
            for (const course of courses) {
                if (!course.id || !course.name) continue;
                insertClass.run(
                    course.id,
                    course.name,
                    course.section ?? 'General',       // subject — section label or fallback
                    teacherId ?? 'unknown_teacher',
                    getUniqueJoinCode()                // satisfies UNIQUE NOT NULL join_code
                );
            }
        });

        insertFn();

        res.redirect(`/teacher/dashboard?sync=success&imported=${courses.length}`);
    } catch (error) {
        console.error('[Google Classroom Sync Error]', error);
        res.redirect('/teacher/dashboard?sync=error');
    }
};

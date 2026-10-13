import { Request, Response } from 'express';
import { google } from 'googleapis';
import { db } from '../database.js';
import dotenv from 'dotenv';
import type { AuthRequest } from '../middleware/auth.js';
import { createGoogleOAuthState, verifyGoogleOAuthState } from '../security/googleOAuthState.js';
dotenv.config();

// Safety check to prevent silent failures
if (!process.env.GOOGLE_CLIENT_ID) {
  console.error("CRITICAL: GOOGLE_CLIENT_ID is missing or undefined in environment variables.");
}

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

const getOAuth2Client = () => {
  const isProd = process.env.NODE_ENV === 'production';
  const defaultBaseUrl = process.env.APP_URL || process.env.FRONTEND_URL || (isProd ? 'https://e-lora.dev' : 'http://localhost:5173');
  const redirectUri = process.env.GOOGLE_REDIRECT_URI || `${defaultBaseUrl.replace(/\/+$/, '')}/api/auth/google/callback`;

  return new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    redirectUri // THIS MUST BE IN THE CONSTRUCTOR
  );
};

const teacherTokensStore = new Map<string, any>();

export const getTeacherOAuth2Client = (teacherId: string) => {
  let tokens = teacherTokensStore.get(teacherId);
  if (!tokens) {
    try {
      const user = db.prepare('SELECT google_access_token, google_refresh_token FROM users WHERE id = ?').get(teacherId) as any;
      if (user && (user.google_access_token || user.google_refresh_token)) {
        tokens = {
          access_token: user.google_access_token,
          refresh_token: user.google_refresh_token,
        };
        teacherTokensStore.set(teacherId, tokens);
      }
    } catch (e) {
      console.error('[Google OAuth] Failed to load stored tokens for user', teacherId, e);
    }
  }

  if (!tokens) return null;
  const client = getOAuth2Client();
  client.setCredentials(tokens);
  return client;
};

export const generateAuthUrl = (req: AuthRequest, res: Response) => {
  const teacherId = req.user?.id;
  if (!teacherId) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  try {
    const state = createGoogleOAuthState(teacherId);
    const oauth2Client = getOAuth2Client();
    const url = oauth2Client.generateAuthUrl({
      access_type: 'offline',
      state,
      prompt: 'consent',
      scope: [
        'https://www.googleapis.com/auth/classroom.courses.readonly',
        'https://www.googleapis.com/auth/classroom.rosters.readonly',
        'https://www.googleapis.com/auth/classroom.coursework.students',
        'https://www.googleapis.com/auth/classroom.coursework.me'
      ],
    });
    if (req.method === 'POST') {
      res.json({ url });
      return;
    }
    res.redirect(url);
  } catch (error) {
    console.error('[Google OAuth] Unable to start OAuth flow:', error);
    res.status(503).json({ error: 'Google Classroom connection is not configured.' });
  }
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
    const code = typeof req.query.code === 'string' ? req.query.code : undefined;
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const frontendUrl = process.env.FRONTEND_URL || process.env.APP_URL || process.env.NEXT_PUBLIC_SITE_URL || 'https://e-lora.dev';

    if (!code) {
        res.redirect(`${frontendUrl}/teacher/dashboard?sync=error&reason=no_code`);
        return;
    }

    let teacherId: string;
    try {
        teacherId = verifyGoogleOAuthState(state);
    } catch {
        res.redirect(`${frontendUrl}/teacher/dashboard?sync=error&reason=invalid_state`);
        return;
    }

    try {
        const teacher = await db.get('SELECT id, role FROM users WHERE id = ?', teacherId) as any;
        if (!teacher || teacher.role !== 'teacher') {
            res.redirect(`${frontendUrl}/teacher/dashboard?sync=error&reason=teacher_not_authorized`);
            return;
        }

        const oauth2Client = getOAuth2Client();
        const { tokens } = await oauth2Client.getToken(code);
        oauth2Client.setCredentials(tokens);
        if (teacherId) {
            teacherTokensStore.set(teacherId, tokens);
            try {
                const updateTokens = db.prepare(`
                  UPDATE users 
                  SET google_access_token = ?, google_refresh_token = COALESCE(?, google_refresh_token)
                  WHERE id = ?
                `);
                updateTokens.run(tokens.access_token, tokens.refresh_token || null, teacherId);
            } catch (e) {
                console.error('[Google OAuth] Failed to persist tokens to database:', e);
            }
        }

        const classroom = google.classroom({ version: 'v1', auth: oauth2Client });
        const response = await classroom.courses.list({
            teacherId: 'me',
            courseStates: ['ACTIVE'],
        });
        const courses = response.data.courses ?? [];

        if (courses.length === 0) {
            res.redirect(`${frontendUrl}/teacher/dashboard?sync=success&imported=0`);
            return;
        }

        // Prepare once, execute inside an atomic transaction.
        const insertClass = db.prepare(
            `INSERT INTO classes (id, name, subject, teacher_id, join_code)
             VALUES (?, ?, ?, ?, ?)
             ON CONFLICT (id) DO NOTHING`
        );

        let insertedCount = 0;
        const insertFn = db.transaction(() => {
            for (const course of courses) {
                if (!course.id || !course.name) continue;
                const info = insertClass.run(
                    course.id,
                    course.name,
                    course.section ?? 'General',       // subject — section label or fallback
                    teacherId ?? 'unknown_teacher',
                    getUniqueJoinCode()                // satisfies UNIQUE NOT NULL join_code
                );
                if (info.changes > 0) insertedCount++;
            }
        });

        insertFn();

        res.redirect(`${frontendUrl}/teacher/dashboard?sync=success&imported=${insertedCount}`);
    } catch (error) {
        console.error('[Google OAuth] Callback Error:', error);
        res.redirect(`${frontendUrl}/teacher/dashboard?sync=error&reason=exception`);
    }
};

/**
 * Creates a CourseWork item in Google Classroom for a specified courseId.
 */
export const createGoogleCoursework = async (
  teacherId: string,
  courseId: string,
  assignment: { title: string; description?: string; dueDate?: string }
): Promise<string | null> => {
  try {
    const auth = getTeacherOAuth2Client(teacherId);
    if (!auth) {
      console.warn(`[Google Sync] No OAuth tokens found for teacher ${teacherId}`);
      return null;
    }

    const classroom = google.classroom({ version: 'v1', auth });

    let dueDateObj: { year?: number; month?: number; day?: number } | undefined;
    let dueTimeObj: { hours?: number; minutes?: number } | undefined;

    if (assignment.dueDate) {
      const d = new Date(assignment.dueDate);
      if (!isNaN(d.getTime())) {
        dueDateObj = { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() };
        dueTimeObj = { hours: d.getHours(), minutes: d.getMinutes() };
      }
    }

    const res = await classroom.courses.courseWork.create({
      courseId,
      requestBody: {
        title: assignment.title,
        description: assignment.description || '',
        workType: 'ASSIGNMENT',
        state: 'PUBLISHED',
        dueDate: dueDateObj,
        dueTime: dueTimeObj,
      },
    });

    console.log(`[Google Sync] Coursework created with ID: ${res.data.id}`);
    return res.data.id || null;
  } catch (error) {
    console.error('[Google Sync Error] createGoogleCoursework failed:', error);
    return null;
  }
};

/**
 * Syncs a graded student submission score back to Google Classroom.
 */
export const syncStudentSubmissionToGoogle = async (
  teacherId: string,
  courseId: string,
  courseworkId: string,
  studentEmail: string,
  score: number,
  feedback?: string
): Promise<boolean> => {
  try {
    const auth = getTeacherOAuth2Client(teacherId);
    if (!auth) {
      console.warn(`[Google Sync] No OAuth tokens found for teacher ${teacherId}`);
      return false;
    }

    const classroom = google.classroom({ version: 'v1', auth });

    // 1. List student submissions for this coursework
    const submissionsRes = await classroom.courses.courseWork.studentSubmissions.list({
      courseId,
      courseWorkId: courseworkId,
    });

    const studentSubmissions = submissionsRes.data.studentSubmissions || [];
    if (studentSubmissions.length === 0) {
      console.warn(`[Google Sync] No student submissions found for coursework ${courseworkId}`);
      return false;
    }

    // 2. Fetch course roster to map student email to Google userId
    const studentsRes = await classroom.courses.students.list({ courseId });
    const students = studentsRes.data.students || [];

    const matchedStudent = students.find(
      (s) => s.profile?.emailAddress?.toLowerCase() === studentEmail.toLowerCase()
    );

    if (!matchedStudent || !matchedStudent.userId) {
      console.warn(`[Google Sync] Student with email ${studentEmail} not found in Google Classroom roster.`);
      return false;
    }

    const googleUserId = matchedStudent.userId;

    // 3. Find the matching student submission by userId
    const targetSubmission = studentSubmissions.find((sub) => sub.userId === googleUserId);
    if (!targetSubmission || !targetSubmission.id) {
      console.warn(`[Google Sync] Submission for user ${googleUserId} not found in coursework.`);
      return false;
    }

    // 4. Patch draftGrade and assignedGrade
    await classroom.courses.courseWork.studentSubmissions.patch({
      courseId,
      courseWorkId: courseworkId,
      id: targetSubmission.id,
      updateMask: 'draftGrade,assignedGrade',
      requestBody: {
        draftGrade: score,
        assignedGrade: score,
      },
    });

    console.log(`[Google Sync] Successfully synced grade ${score} for ${studentEmail} to Google Submission ${targetSubmission.id}`);
    return true;
  } catch (error) {
    console.error('[Google Sync Error] syncStudentSubmissionToGoogle failed:', error);
    return false;
  }
};

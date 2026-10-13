import { Response } from 'express';
import { randomUUID } from 'crypto';
import { db as memoryDb, Classroom, Enrollment, users } from '../db.js';
import { db, DEMO_USER_IDS, executeTransaction } from '../database.js';
import { AuthRequest } from '../middleware/auth.js';
import { resolveClassThemeSettings } from '../utils/classTheme.js';
import { cacheService } from '../services/cacheService.js';

export const getClasses = async (req: AuthRequest, res: Response) => {
    const teacherId = req.user!.id;

    // Real path: query database abstraction
    const rows = await db.prepare(
            `SELECT c.*, 
        (SELECT COUNT(*) FROM enrollments e WHERE e.class_id = c.id AND e.status = 'active') as student_count
        FROM classes c WHERE c.teacher_id = ?`
        ).all(teacherId) as any[];

    const uiClasses = rows.map(r => {
        const classThemeSettings = resolveClassThemeSettings({ subject: r.subject });
        return {
            id: r.id,
            name: r.name,
            subject: r.subject,
            studentsCount: r.student_count,
            nextTopic: 'TBD',
            time: r.schedule_time || 'TBD',
            status: 'info' as const,
            statusMsg: 'Newly created',
            joinCode: r.join_code,
            accessCode: r.access_code,
            ...classThemeSettings,
            playfulBackground: false,
            activeAssignments: 0,
            averageScore: null,
        };
    });

    res.json(uiClasses);
};

export const createClass = async (req: AuthRequest, res: Response) => {
    console.log("Create Class Payload:", req.body, "User:", req.user);
    const teacherId = req.user!.id;
    const { name, subject, scheduleTime } = req.body;
    const subjectValue = subject || 'General';
    const classThemeSettings = resolveClassThemeSettings({ subject: subjectValue });



    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let joinCode = '';
    for (let i = 0; i < 6; i++) {
        joinCode += chars.charAt(Math.floor(Math.random() * chars.length));
        if (i === 2) joinCode += '-'; // e.g., ABC-123
    }

    // Force a strictly clean 6-char uppercase alphanumeric access code
    const rawCode = 'ELR' + Math.random().toString(36).substring(2, 5).toUpperCase();
    const accessCode = String(rawCode).replace(/[^A-Z0-9]/g, '').trim().toUpperCase().substring(0, 6);
    const id = `class_${Date.now()}`;

    const requestId = (req as any).requestId;
    try {
        await executeTransaction(async () => {
            // Self-healing: Ensure teacher exists in users table to prevent FK constraint failure
            try {
                await db.prepare(`
                    INSERT INTO users (id, name, email, role) 
                    VALUES (?, 'Elora Teacher', ?, 'teacher')
                    ON CONFLICT (id) DO NOTHING
                `).run(teacherId, req.user?.email || `teacher_${teacherId}@elora.com`);
            } catch (fkErr) {
                console.warn('[Self-Healing DB] Warning on teacher user upsert:', fkErr);
            }

            await db.prepare(`
                INSERT INTO classes (id, name, subject, teacher_id, join_code, access_code, schedule_time)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            `).run(id, name, subjectValue, teacherId, joinCode, accessCode, scheduleTime || null);
        });
        console.log('[DB-WRITE-SUCCESS]', JSON.stringify({
            requestId,
            userId: teacherId,
            table: 'classes',
            action: 'insert',
            recordId: id,
            timestamp: new Date().toISOString()
        }));
    } catch (error: any) {
        console.error('[DB-WRITE-FAILURE]', JSON.stringify({
            requestId,
            userId: teacherId,
            table: 'classes',
            action: 'insert',
            recordId: id,
            error: error.message || String(error),
            timestamp: new Date().toISOString()
        }));
        return res.status(500).json({ error: error.message });
    }



    const newClass = {
        id,
        name,
        subject: subjectValue,
        teacherId,
        joinCode,
        accessCode,
        studentIds: [],
        studentsCount: 0,
        nextTopic: 'TBD',
        scheduleTime: scheduleTime || 'TBD',
        status: 'info',
        statusMsg: 'Newly created',
        ...classThemeSettings,
        playfulBackground: false,
        activeAssignments: 0,
        averageScore: null
    };

    cacheService.invalidatePattern(`copilot-context-${teacherId}`);

    res.status(201).json(newClass);
};

export const joinClass = async (req: AuthRequest, res: Response) => {
    console.log('[JOIN CLASS API] User Payload:', JSON.stringify(req.user));
    let studentId = req.user!.id;
    const userEmail = req.user?.email ? req.user.email.trim().toLowerCase() : null;
    const rawCode = req.body.accessCode || req.body.access_code || req.body.joinCode || req.body.join_code;
    const cleanCode = String(rawCode ?? '').replace(/[^A-Z0-9]/gi, '').trim().toUpperCase();

    if (!cleanCode) {
        return res.status(400).json({ message: 'Access code is required.' });
    }

    const requestId = (req as any).requestId;
    let targetClass: any = null;
    let enrollmentId: string | null = null;
    let wasAlreadyEnrolled = false;

    // ── 1. USER SELF-HEALING (OUTSIDE TRANSACTION) ──────────────────────────────
    // Resolve canonical student identity prior to entering the core enrollment transaction.
    // Expected email-collision path:
    // Authenticated Supabase user -> canonical user lookup -> existing DB user found -> use existing user ID.
    // Prevents duplicate users, timestamp fallback emails, role mutations, or transaction aborts.
    try {
        let existingUser = await db.prepare('SELECT id, role, name, email FROM users WHERE id = ?').get(studentId) as any;
        if (!existingUser && userEmail) {
            existingUser = await db.prepare('SELECT id, role, name, email FROM users WHERE LOWER(email) = LOWER(?) ORDER BY created_at ASC').get(userEmail) as any;
        }

        if (existingUser) {
            // Adopt existing canonical DB identity; preserve existing role and profile
            studentId = existingUser.id;
            req.user!.id = existingUser.id;
        } else {
            // Truly missing user: deterministic, idempotent insert
            const preferredEmail = userEmail || null;
            try {
                await db.prepare(`
                    INSERT INTO users (id, name, email, role) 
                    VALUES (?, ?, ?, 'student')
                    ON CONFLICT (id) DO NOTHING
                `).run(
                    studentId,
                    req.user?.name || 'Student',
                    preferredEmail
                );
            } catch (insErr: any) {
                const isUniqueConflict = Boolean(
                    insErr && (
                        insErr.code === '23505' ||
                        insErr.code === 'SQLITE_CONSTRAINT_UNIQUE' ||
                        insErr.code === 'SQLITE_CONSTRAINT' ||
                        /unique|duplicate/i.test(insErr.message || '')
                    )
                );
                if (isUniqueConflict && preferredEmail) {
                    // In case of race or concurrent conflict, re-fetch canonical user by email or ID
                    const checkUser = await db.prepare(`
                        SELECT id FROM users WHERE id = ? OR (email IS NOT NULL AND LOWER(email) = LOWER(?)) ORDER BY created_at ASC
                    `).get(studentId, preferredEmail) as any;
                    if (checkUser) {
                        studentId = checkUser.id;
                        req.user!.id = checkUser.id;
                    } else {
                        throw insErr;
                    }
                } else {
                    throw insErr;
                }
            }

            // Secondary safety check: ensure studentId references the canonical user for this email
            if (preferredEmail) {
                const canonicalUser = await db.prepare(`
                    SELECT id FROM users WHERE LOWER(email) = LOWER(?) ORDER BY created_at ASC
                `).get(preferredEmail) as any;
                if (canonicalUser && canonicalUser.id !== studentId) {
                    studentId = canonicalUser.id;
                    req.user!.id = canonicalUser.id;
                }
            }
        }
    } catch (err: any) {
        console.error('[Self-Healing DB] Error during user identity resolution in joinClass:', err);
        return res.status(500).json({ error: 'Database error during identity resolution.' });
    }

    // ── 2. CORE ENROLLMENT TRANSACTION ──────────────────────────────────────────
    // The core classroom membership/enrollment transaction is the authoritative success boundary.
    // Contains ONLY the operations required to establish membership:
    // - validate class lookup
    // - check / update / insert enrollment with idempotency (ON CONFLICT DO UPDATE SET status = 'active')
    // - commit
    try {
        targetClass = await executeTransaction(async () => {
            const tc = await db.prepare(`
            SELECT * FROM classes 
            WHERE UPPER(REPLACE(REPLACE(REPLACE(COALESCE(access_code, ''), '-', ''), ' ', ''), '\r', '')) = ? 
               OR UPPER(REPLACE(REPLACE(REPLACE(COALESCE(join_code, ''), '-', ''), ' ', ''), '\r', '')) = ?
               OR UPPER(COALESCE(access_code, '')) = ?
               OR UPPER(COALESCE(join_code, '')) = ?
        `).get(cleanCode, cleanCode, String(rawCode ?? '').trim().toUpperCase(), String(rawCode ?? '').trim().toUpperCase()) as any;
            if (!tc) return null;

            const existingEnrollment = await db.prepare(`
                SELECT id, status FROM enrollments WHERE class_id = ? AND student_id = ?
            `).get(tc.id, studentId) as any;
            
            if (existingEnrollment) {
                wasAlreadyEnrolled = true;
                enrollmentId = existingEnrollment.id;
                if (existingEnrollment.status !== 'active') {
                    await db.prepare(`
                        UPDATE enrollments SET status = 'active' WHERE id = ?
                    `).run(existingEnrollment.id);
                }
            } else {
                enrollmentId = randomUUID();
                await db.prepare(`
                    INSERT INTO enrollments (id, class_id, student_id, status, joined_at, enrolled_at)
                    VALUES (?, ?, ?, 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                    ON CONFLICT (class_id, student_id) DO UPDATE SET status = 'active'
                `).run(enrollmentId, tc.id, studentId);
            }

            // Sync in-memory demo enrollments for mock/test environments
            const isDemo = process.env.NODE_ENV !== 'production' && (DEMO_USER_IDS.has(studentId) || studentId.startsWith('student_') || studentId === 'student-123');
            if (isDemo && (memoryDb as any).enrollments) {
                const existingMemEnrollment = (memoryDb as any).enrollments.find((e: any) => 
                    (e.classroomId === tc.id || e.classId === tc.id) && (e.studentId === studentId || e.userId === studentId)
                );
                if (!existingMemEnrollment) {
                    (memoryDb as any).enrollments.push({
                        id: enrollmentId || randomUUID(),
                        classroomId: tc.id,
                        classId: tc.id,
                        studentId: studentId,
                        userId: studentId,
                        status: 'active',
                        joinedAt: new Date().toISOString(),
                        enrolledAt: new Date().toISOString()
                    });
                } else {
                    existingMemEnrollment.status = 'active';
                }
            }

            return tc;
        });

        if (enrollmentId) {
            console.log('[DB-WRITE-SUCCESS]', JSON.stringify({
                requestId,
                userId: studentId,
                table: 'enrollments',
                action: 'insert',
                recordId: enrollmentId,
                classId: targetClass?.id,
                timestamp: new Date().toISOString()
            }));
        }
    } catch (error: any) {
        console.error('[DB-WRITE-FAILURE]', JSON.stringify({
            requestId,
            userId: studentId,
            table: 'enrollments',
            action: 'insert',
            error: error.message || String(error),
            timestamp: new Date().toISOString()
        }));
        return res.status(500).json({ error: error.message });
    }

    if (!targetClass) {
        return res.status(404).json({ message: 'Invalid access code. Please check and try again.' });
    }

    cacheService.invalidatePattern(`copilot-context-${studentId}`);
    if (targetClass?.teacher_id) {
        cacheService.invalidatePattern(`copilot-context-${targetClass.teacher_id}`);
    }

    // ── 3. POST-COMMIT ATTEMPT INITIALIZATION ────────────────────────────────────
    // Assignment-attempt creation is secondary and runs strictly after enrollment commits.
    // If attempt initialization fails, enrollment remains committed and join response succeeds.
    let attemptInitSuccess = true;
    if (targetClass) {
        try {
            const publishedAssignments = await db.prepare(`
                SELECT id FROM assignments WHERE class_id = ? AND status = 'published'
            `).all(targetClass.id) as any[];
            for (const asg of (publishedAssignments || [])) {
                try {
                    const existingAttempt = await db.prepare(`
                        SELECT id FROM assignment_attempts WHERE assignment_id = ? AND student_id = ?
                    `).get(asg.id, studentId);
                    if (!existingAttempt) {
                        await db.prepare(`
                            INSERT INTO assignment_attempts (id, assignment_id, student_id, status, updated_at)
                            VALUES (?, ?, ?, 'not_started', CURRENT_TIMESTAMP)
                            ON CONFLICT (assignment_id, student_id) DO NOTHING
                        `).run(randomUUID(), asg.id, studentId);
                    }
                } catch (singleAttemptErr) {
                    console.warn(`[joinClass] Non-fatal warning initializing attempt for assignment ${asg.id}:`, singleAttemptErr);
                }
            }
        } catch (attemptErr) {
            attemptInitSuccess = false;
            console.warn('[joinClass] Non-fatal error during assignment attempts initialization:', attemptErr);
        }
    }

    const classThemeSettings = resolveClassThemeSettings({ subject: targetClass.subject });
    res.json({
        classroom: {
            id: targetClass.id,
            name: targetClass.name,
            subject: targetClass.subject,
            teacherId: targetClass.teacher_id,
            joinCode: targetClass.join_code,
            scheduleTime: targetClass.schedule_time,
            ...classThemeSettings,
            playfulBackground: false,
        },
        alreadyEnrolled: wasAlreadyEnrolled,
        attemptInitSuccess
    });
};

export const getStudentClasses = async (req: AuthRequest, res: Response) => {
    const studentId = req.user!.id;

    const rows = await db.prepare(`
        SELECT c.*, COALESCE(u.name, 'Teacher') as teacher_name, e.joined_at
        FROM classes c
        JOIN enrollments e ON c.id = e.class_id
        LEFT JOIN users u ON c.teacher_id = u.id
        WHERE e.student_id = ? AND e.status = 'active'
    `).all(studentId) as any[];

    res.json(rows.map(r => {
        const classThemeSettings = resolveClassThemeSettings({ subject: r.subject });
        return {
            id: r.id,
            name: r.name,
            subject: r.subject,
            teacherName: r.teacher_name,
            joinCode: r.join_code,
            enrolledAt: r.joined_at,
            ...classThemeSettings,
            playfulBackground: false,
        };
    }));
};

export const getClassById = async (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    const userRole = req.user!.role;
    const { classId } = req.params;

    if (!classId) {
        return res.status(400).json({ message: 'Class ID is required.' });
    }

    try {
        const c = await db.prepare(`
            SELECT c.*, COALESCE(u.name, 'Teacher') as teacher_name,
            (SELECT COUNT(*) FROM enrollments e WHERE e.class_id = c.id AND e.status = 'active') as student_count
            FROM classes c
            LEFT JOIN users u ON c.teacher_id = u.id
            WHERE c.id = ?
        `).get(classId) as any;

        if (!c) {
            return res.status(404).json({ message: 'Class not found' });
        }

        // Authorization check
        if (userRole === 'student') {
            const enrollment = await db.prepare(`
                SELECT * FROM enrollments WHERE class_id = ? AND student_id = ? AND status = 'active'
            `).get(classId, userId);
            if (!enrollment) {
                return res.status(403).json({ message: 'You are not enrolled in this class' });
            }
        } else if (userRole === 'teacher') {
            if (c.teacher_id !== userId) {
                const isCoTeacher = await db.prepare(`
                    SELECT 1 FROM enrollments e
                    JOIN users u ON e.student_id = u.id
                    WHERE u.role = 'teacher' AND e.class_id = ? AND e.student_id = ? AND e.status = 'active'
                `).get(classId, userId);
                if (!isCoTeacher) {
                    return res.status(403).json({ message: 'Access denied to this class' });
                }
            }
        }

        const classThemeSettings = resolveClassThemeSettings({ subject: c.subject });
        return res.json({
            id: c.id,
            name: c.name,
            subject: c.subject,
            teacherId: c.teacher_id,
            teacherName: c.teacher_name,
            studentsCount: c.student_count,
            joinCode: c.join_code,
            accessCode: c.access_code,
            scheduleTime: c.schedule_time,
            ...classThemeSettings,
            playfulBackground: false,
        });
    } catch (err: any) {
        console.error('[getClassById Error]', err);
        return res.status(500).json({ message: 'Failed to retrieve class details' });
    }
};

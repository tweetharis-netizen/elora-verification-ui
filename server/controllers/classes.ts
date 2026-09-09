import { Response } from 'express';
import { randomUUID } from 'crypto';
import { db, Classroom, Enrollment, users } from '../db.js';
import { sqliteDb, DEMO_USER_IDS, executeTransaction } from '../database.js';
import { AuthRequest } from '../middleware/auth.js';
import { resolveClassThemeSettings } from '../utils/classTheme.js';
import { cacheService } from '../services/cacheService.js';

export const getClasses = async (req: AuthRequest, res: Response) => {
    const teacherId = req.user!.id;

    if (DEMO_USER_IDS.has(teacherId)) {
        // Demo path: use existing in-memory logic (unchanged)
        const myClasses = db.classes.filter(c => c.teacherId === teacherId);
        const resolvedClasses = myClasses.length > 0
            ? myClasses
            : db.classes.filter((c) => c.teacherId === 'teacher_1');
        const now = new Date().toISOString();

        // Transform to match frontend expectations (studentsCount instead of studentIds)
        const uiClasses = resolvedClasses.map(c => {
            const classThemeSettings = resolveClassThemeSettings({
                subject: (c as any).subject ?? 'General',
                themeColor: (c as any).themeColor,
                bannerStyle: (c as any).bannerStyle,
            });

            // Compute activeAssignments
            const classAssignments = db.assignments.filter(a => a.classroomId === c.id);
            const todayStr = now.split('T')[0];
            const activeAssignments = classAssignments.filter(a => a.dueDate >= todayStr).length;

            // Compute averageScore
            let totalAccuracy = 0;
            let attemptCount = 0;

            for (const assignment of classAssignments) {
                const attempts = db.assignmentAttempts.filter(
                    a => a.assignmentId === assignment.id && a.bestAttemptId
                );

                for (const attempt of attempts) {
                    const gameSession = db.gameSessions.find(gs => gs.id === attempt.bestAttemptId);
                    if (gameSession && typeof gameSession.accuracy === 'number') {
                        totalAccuracy += gameSession.accuracy;
                        attemptCount++;
                    }
                }
            }

            const averageScore = attemptCount > 0 ? Math.round(totalAccuracy / attemptCount) : null;

            return {
                id: c.id,
                name: c.name,
                subject: (c as any).subject ?? 'General',
                joinCode: c.joinCode,
                studentsCount: c.studentIds.length,
                nextTopic: c.nextTopic,
                time: c.scheduleTime,
                status: c.status,
                statusMsg: c.statusMsg,
                accessCode: (c as any).accessCode,
                ...classThemeSettings,
                playfulBackground: (c as any).playfulBackground ?? false,
                activeAssignments,
                averageScore
            };
        });

        return res.json(uiClasses);
    }

    // Real path: query SQLite
    const rows = await sqliteDb.prepare(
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
            await sqliteDb.prepare(`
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

    if (DEMO_USER_IDS.has(teacherId)) {
        db.classes.push({
            id,
            name,
            subject: subjectValue,
            themeColor: classThemeSettings.themeColor as any,
            bannerStyle: classThemeSettings.bannerStyle as any,
            teacherId,
            joinCode,
            studentIds: [],
            nextTopic: 'TBD',
            scheduleTime: scheduleTime || 'TBD',
            status: 'info',
            statusMsg: 'Newly created',
        });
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
    const studentId = req.user!.id;
    const rawCode = req.body.accessCode || req.body.access_code;
    const cleanCode = String(rawCode ?? '').replace(/[^A-Z0-9]/g, '').trim().toUpperCase().substring(0, 6);

    if (!cleanCode) {
        return res.status(400).json({ message: 'Access code is required.' });
    }

    if (DEMO_USER_IDS.has(studentId)) {
        const targetClass = db.classes.find(c => (c as any).accessCode?.toUpperCase().replace(/[^A-Z0-9]/g, '') === cleanCode || c.joinCode.toUpperCase().replace(/[^A-Z0-9]/g, '') === cleanCode);
        if (!targetClass) {
            return res.status(404).json({ message: 'Invalid access code. Please check and try again.' });
        }

        const alreadyEnrolled = db.enrollments.find(e => e.classroomId === targetClass.id && e.studentId === studentId);
        if (!alreadyEnrolled) {
            const enrollment: Enrollment = {
                id: `enroll_${Date.now()}`,
                classroomId: targetClass.id,
                studentId,
                status: 'active',
                joinedAt: new Date().toISOString()
            };
            db.enrollments.push(enrollment);

            if (!targetClass.studentIds.includes(studentId)) {
                targetClass.studentIds.push(studentId);
            }
        }

        const classThemeSettings = resolveClassThemeSettings({
            subject: targetClass.subject,
            themeColor: (targetClass as any).themeColor,
            bannerStyle: (targetClass as any).bannerStyle,
        });

        return res.json({ classroom: {
            ...targetClass,
            ...classThemeSettings,
            playfulBackground: (targetClass as any).playfulBackground ?? false,
        } });
    }

    const requestId = (req as any).requestId;
    let targetClass: any = null;
    let enrollmentId: string | null = null;
    try {
        targetClass = await executeTransaction(async () => {
            const tc = await sqliteDb.prepare(`
            SELECT * FROM classes 
            WHERE UPPER(REPLACE(REPLACE(access_code, '-', ''), '\r', '')) = ? 
               OR UPPER(REPLACE(REPLACE(join_code, '-', ''), '\r', '')) = ?
        `).get(cleanCode, cleanCode) as any;
            if (!tc) return null;

            const alreadyEnrolled = await sqliteDb.prepare(`SELECT * FROM enrollments WHERE class_id = ? AND student_id = ?`).get(tc.id, studentId);
            
            if (!alreadyEnrolled) {
                enrollmentId = randomUUID();
                await sqliteDb.prepare(`
                INSERT INTO enrollments (id, class_id, student_id, status, joined_at, enrolled_at)
                VALUES (?, ?, ?, 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
            `).run(enrollmentId, tc.id, studentId);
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

    const classThemeSettings = resolveClassThemeSettings({ subject: targetClass.subject });
    res.json({ classroom: {
        id: targetClass.id,
        name: targetClass.name,
        subject: targetClass.subject,
        teacherId: targetClass.teacher_id,
        joinCode: targetClass.join_code,
        scheduleTime: targetClass.schedule_time,
        ...classThemeSettings,
        playfulBackground: false,
    } });
};

export const getStudentClasses = async (req: AuthRequest, res: Response) => {
    const studentId = req.user!.id;

    if (DEMO_USER_IDS.has(studentId)) {
        const myClasses = db.classes.filter(c => c.studentIds.includes(studentId));
        const resolvedClasses = myClasses.length > 0
            ? myClasses
            : db.classes.filter((c) => c.studentIds.includes('student_1'));
        return res.json(resolvedClasses.map(c => {
            const teacher = db.users.find(u => u.id === c.teacherId);
            const classThemeSettings = resolveClassThemeSettings({
                subject: (c as any).subject ?? 'General',
                themeColor: (c as any).themeColor,
                bannerStyle: (c as any).bannerStyle,
            });
            return {
                id: c.id,
                name: c.name,
                subject: (c as any).subject ?? 'General',
                teacherName: teacher?.name || 'Unknown',
                joinCode: c.joinCode,
                enrolledAt: new Date().toISOString(), // approximated for demo
                ...classThemeSettings,
                playfulBackground: (c as any).playfulBackground ?? false,
            };
        }));
    }

    const rows = await sqliteDb.prepare(`
        SELECT c.*, u.name as teacher_name, e.joined_at
        FROM classes c
        JOIN enrollments e ON c.id = e.class_id
        JOIN users u ON c.teacher_id = u.id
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

// server/services/classroomAuth.ts
// ─────────────────────────────────────────────────────────────────────────────
// Authoritative helper functions for classroom permissions & role validation.
// ─────────────────────────────────────────────────────────────────────────────

import { db } from '../database.js';
import { db as memoryDb } from '../db.js';

/**
 * Validates whether a user has the teacher role for a specific classroom.
 * Checks:
 * 1. Primary class owner (classes.teacher_id = userId)
 * 2. Active enrollment as teacher (enrollments.student_id = userId AND users.role = 'teacher')
 * 3. Explicit co-teacher record in class_teachers (if table exists)
 * 4. In-memory demo fallback for memoryDb / demo data
 */
export async function isTeacherInClass(userId: string, classId: string): Promise<boolean> {
    if (!userId || !classId) return false;

    try {
        // 1. Check primary class creator / owner
        const ownerRow = await db.get(`SELECT 1 FROM classes WHERE id = ? AND teacher_id = ?`, classId, userId);
        if (ownerRow) return true;

        // 2. Check active teacher enrollment
        const enrolledTeacher = await db.get(`
            SELECT 1 
            FROM enrollments e
            JOIN users u ON e.student_id = u.id
            WHERE e.class_id = ? AND e.student_id = ? AND e.status = 'active' AND u.role = 'teacher'
        `, classId, userId);
        if (enrolledTeacher) return true;

        // 3. Check class_teachers mapping table if present
        try {
            const classTeacher = await db.get(`
                SELECT 1 FROM class_teachers WHERE class_id = ? AND teacher_id = ?
            `, classId, userId);
            if (classTeacher) return true;
        } catch {
            // Table might not exist; safe to ignore
        }

        // 4. In-memory demo fallback for test and mock environments
        const memClass = (memoryDb as any).classes?.find((c: any) => c.id === classId);
        if (memClass) {
            if (memClass.teacherId === userId) return true;
            if (Array.isArray(memClass.teacherIds) && memClass.teacherIds.includes(userId)) return true;
        }

        const memEnrollment = (memoryDb as any).enrollments?.find(
            (e: any) => (e.classId === classId || e.classroomId === classId) && (e.studentId === userId || e.userId === userId) && e.status === 'active'
        );
        if (memEnrollment) {
            const memUser = (memoryDb as any).users?.find((u: any) => u.id === userId);
            if (memUser?.role === 'teacher') return true;
        }

        return false;
    } catch (err) {
        console.error(`[classroomAuth] Error checking teacher membership for user ${userId} in class ${classId}:`, err);
        return false;
    }
}

/**
 * Determines whether a teacher has permission to view results, edit, or delete an assignment.
 * Permitted if:
 * - User is the Assignment Owner (assignment.teacher_id === userId)
 * - User is a Classroom Teacher for the assignment's class (isTeacherInClass(userId, assignment.class_id))
 */
export async function canTeacherManageAssignment(
    userId: string,
    assignment: { teacher_id?: string; class_id?: string | null }
): Promise<boolean> {
    if (!userId) return false;

    // 1. Assignment owner always has management rights
    if (assignment.teacher_id && assignment.teacher_id === userId) {
        return true;
    }

    // 2. If assignment belongs to a class, check if user is a teacher in that class
    if (assignment.class_id) {
        return await isTeacherInClass(userId, assignment.class_id);
    }

    return false;
}

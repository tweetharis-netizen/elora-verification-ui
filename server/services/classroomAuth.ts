// server/services/classroomAuth.ts
// ─────────────────────────────────────────────────────────────────────────────
// Authoritative helper functions for classroom permissions & role validation.
// ─────────────────────────────────────────────────────────────────────────────

import { db, DEMO_USER_IDS } from '../database.js';
import { db as memoryDb } from '../db.js';

/**
 * Returns true if the user ID represents an explicit demo identity in non-production environments.
 */
function isDemoUser(userId: string): boolean {
    if (process.env.NODE_ENV === 'production') return false;
    return DEMO_USER_IDS.has(userId);
}

/**
 * Validates whether a user has the teacher role for a specific classroom.
 * Checks:
 * 1. Primary class owner (classes.teacher_id = userId)
 * 2. Active enrollment as teacher (enrollments.student_id = userId AND users.role = 'teacher')
 * 3. Explicit co-teacher record in class_teachers (if table exists)
 * 4. In-memory demo fallback ONLY for explicit demo identities in non-production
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

        // 4. In-memory demo fallback ONLY for explicit demo identities in non-production.
        // Stale or unpersisted in-memory records must never grant access to ordinary authenticated users.
        if (isDemoUser(userId)) {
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
        }

        return false;
    } catch (err) {
        console.error(`[classroomAuth] Error checking teacher membership for user ${userId} in class ${classId}:`, err);
        return false;
    }
}

export async function canUserAccessClass(userId: string, role: string, classId: string): Promise<boolean> {
    if (!userId || !classId) return false;
    if (role === 'teacher') return isTeacherInClass(userId, classId);

    try {
        if (role === 'student') {
            const row = await db.get(
                `SELECT 1 FROM enrollments WHERE class_id = ? AND student_id = ? AND status = 'active'`,
                classId,
                userId
            );
            if (row) return true;

            // In-memory demo fallback for explicit demo identities only
            if (isDemoUser(userId)) {
                const memEnrollment = (memoryDb as any).enrollments?.find(
                    (e: any) => (e.classId === classId || e.classroomId === classId) && (e.studentId === userId || e.userId === userId) && e.status === 'active'
                );
                if (memEnrollment) return true;
            }

            return false;
        }
        if (role === 'parent') {
            const row = await db.get(`
                SELECT 1
                FROM parent_children pc
                JOIN enrollments e ON e.student_id = pc.child_id
                WHERE pc.parent_id = ? AND e.class_id = ? AND e.status = 'active'
            `, userId, classId);
            if (row) return true;

            // In-memory demo fallback for explicit demo identities only
            if (isDemoUser(userId)) {
                const memChild = (memoryDb as any).parent_children?.find(
                    (pc: any) => pc.parentId === userId || pc.parent_id === userId
                ) || (memoryDb as any).parentChildren?.find(
                    (pc: any) => pc.parentId === userId
                );
                if (memChild) {
                    const childId = memChild.childId || memChild.child_id || memChild.studentId;
                    const memEnrollment = (memoryDb as any).enrollments?.find(
                        (e: any) => (e.classId === classId || e.classroomId === classId) && (e.studentId === childId || e.userId === childId) && e.status === 'active'
                    );
                    if (memEnrollment) return true;
                }
            }

            return false;
        }
    } catch (err) {
        console.error(`[classroomAuth] Error checking ${role} access for user ${userId} in class ${classId}:`, err);
    }

    return false;
}

/**
 * Returns true if an assignment is an unassigned library template (no owner, no class).
 * Library templates should only be accessed via the library catalog and assign-to-class flow.
 */
export function isLibraryTemplate(assignment: { teacher_id?: string | null; class_id?: string | null }): boolean {
    return !assignment.teacher_id && !assignment.class_id;
}

/**
 * Determines whether a teacher has permission to view results, edit, or delete an assignment.
 *
 * Authorization rules:
 * 1. Direct owner (assignment.teacher_id === userId)
 * 2. Classroom teacher for the assignment's class (isTeacherInClass)
 * 3. Library template (NULL teacher_id, NULL class_id) — unmanageable via this function;
 *    these rows go through the assign-to-class seeding path exclusively.
 *
 * NULL teacher_id WITH a class_id: treated as a seeded library assignment owned by the class;
 * the class teacher may manage it.
 */
export async function canTeacherManageAssignment(
    userId: string,
    assignment: { teacher_id?: string | null; class_id?: string | null }
): Promise<boolean> {
    if (!userId) return false;

    // Library templates (NULL owner, NULL class) are not manageable via this function.
    // They are only accessible through the library catalog endpoint.
    if (isLibraryTemplate(assignment)) {
        return false;
    }

    // 1. Assignment owner always has management rights
    if (assignment.teacher_id && assignment.teacher_id === userId) {
        return true;
    }

    // 2. If assignment belongs to a class (even with NULL teacher_id = seeded library item),
    //    check if the user is a teacher in that class.
    if (assignment.class_id) {
        return await isTeacherInClass(userId, assignment.class_id);
    }

    return false;
}

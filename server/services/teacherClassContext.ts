import { db as mockDb } from '../db.js';
import { db, DEMO_USER_IDS } from '../database.js';

export interface TeacherClassContextData {
    teacherId: string;
    selectedClassId?: string;
    classes: Array<{
        id: string;
        name: string;
        subject: string;
        studentCount: number;
    }>;
    upcomingAssignments: Array<{
        id: string;
        classId: string;
        className: string;
        title: string;
        dueDate: string;
        submittedCount: number;
        totalCount: number;
    }>;
    studentsNeedingAttention: Array<{
        studentId: string;
        studentName: string;
        className: string;
        topicTag?: string;
        reason: string;
    }>;
}

const WEAK_TOPIC_MIN_FAILURES = 2;
const RECENT_SESSIONS_WINDOW = 10;

export const fetchTeacherClassContext = async (
    teacherId: string,
    selectedClassId?: string | null
): Promise<TeacherClassContextData> => {
    const isDemo = DEMO_USER_IDS.has(teacherId);

    const contextData: TeacherClassContextData = {
        teacherId,
        selectedClassId: selectedClassId ?? undefined,
        classes: [],
        upcomingAssignments: [],
        studentsNeedingAttention: [],
    };

    const now = new Date();

    if (isDemo) {
        // --- DEMO / IN-MEMORY LOGIC ---
        // 1. Fetch Classes
        const myClasses = mockDb.classes.filter((c) => c.teacherId === teacherId);
        
        myClasses.forEach((c) => {
            if (selectedClassId && c.id !== selectedClassId) return;
            contextData.classes.push({
                id: c.id,
                name: c.name,
                subject: c.subject || 'General',
                studentCount: c.studentIds.length,
            });
        });

        const classIdsToTrack = new Set(contextData.classes.map((c) => c.id));

        // 2. Fetch Assignments
        const myAssignments = mockDb.assignments.filter(
            (a) => a.teacherId === teacherId && a.isPublished && classIdsToTrack.has(a.classroomId)
        );

        myAssignments.forEach((assignment) => {
            const dueDate = new Date(assignment.dueDate);
            const attempts = mockDb.assignmentAttempts.filter((aa) => aa.assignmentId === assignment.id);
            const submittedCount = attempts.filter((aa) => aa.status === 'submitted').length;
            const cls = myClasses.find((c) => c.id === assignment.classroomId);

            if (dueDate >= now || (dueDate < now && submittedCount === 0)) {
                contextData.upcomingAssignments.push({
                    id: assignment.id,
                    classId: assignment.classroomId,
                    className: cls?.name ?? 'Unknown Class',
                    title: assignment.title,
                    dueDate: assignment.dueDate,
                    submittedCount,
                    totalCount: cls?.studentIds.length ?? 0,
                });
            }
        });

        // 3. Fetch Students Needing Attention (Weak Topics)
        const enrolledStudentIds = new Set<string>();
        mockDb.enrollments
            .filter((e) => classIdsToTrack.has(e.classroomId) && e.status === 'active')
            .forEach((e) => enrolledStudentIds.add(e.studentId));

        enrolledStudentIds.forEach((studentId) => {
            const student = mockDb.users.find((u) => u.id === studentId);
            if (!student) return;

            const enrollment = mockDb.enrollments.find((e) => e.studentId === studentId && classIdsToTrack.has(e.classroomId));
            const cls = enrollment ? myClasses.find((c) => c.id === enrollment.classroomId) : undefined;
            const className = cls?.name ?? 'Unknown Class';

            const sessions = mockDb.gameSessions
                .filter((gs) => gs.studentId === studentId && gs.status === 'completed')
                .slice(0, RECENT_SESSIONS_WINDOW);

            const failCount: Record<string, number> = {};
            sessions.forEach((gs) =>
                gs.results?.forEach((r) => {
                    if (!r.isCorrect && r.topicTag) failCount[r.topicTag] = (failCount[r.topicTag] ?? 0) + 1;
                })
            );

            Object.entries(failCount).forEach(([topic, count]) => {
                if (count >= WEAK_TOPIC_MIN_FAILURES) {
                    contextData.studentsNeedingAttention.push({
                        studentId,
                        studentName: student.name,
                        className,
                        topicTag: topic,
                        reason: `Missed "${topic}" in ${count} of the last ${sessions.length} attempts.`,
                    });
                }
            });
        });
    } else {
        // --- REAL / SQLITE LOGIC ---
        // 1. Fetch Classes
        let classQuery = `
            SELECT c.id, c.name, c.subject, COUNT(e.student_id) as studentCount
            FROM classes c
            LEFT JOIN enrollments e ON c.id = e.class_id AND e.status = 'active'
            WHERE c.teacher_id = ?
        `;
        const queryParams: any[] = [teacherId];

        if (selectedClassId) {
            classQuery += ` AND c.id = ?`;
            queryParams.push(selectedClassId);
        }

        classQuery += ` GROUP BY c.id, c.name, c.subject`;

        const classRows = await db.all(classQuery, ...queryParams) as any[];
        
        classRows.forEach((r) => {
            contextData.classes.push({
                id: r.id,
                name: r.name,
                subject: r.subject || 'General',
                studentCount: r.studentCount,
            });
        });

        const classIdsToTrack = new Set(contextData.classes.map((c) => c.id));
        
        if (classIdsToTrack.size > 0) {
            const classIdsArray = Array.from(classIdsToTrack).map((id) => `'${id}'`).join(',');
            
            // 2. Fetch Assignments
            const assignments = await db.all(`
                SELECT a.id, a.title, a.due_date as dueDate, a.class_id as classId, c.name as className
                FROM assignments a
                JOIN classes c ON a.class_id = c.id
                WHERE a.teacher_id = ? AND a.status = 'published' AND a.class_id IN (${classIdsArray})
            `, teacherId) as any[];

            await Promise.all(assignments.map(async (asgn) => {
                const attemptSummary = await db.get(`
                    SELECT COUNT(*) as total, 
                           SUM(CASE WHEN status = 'submitted' THEN 1 ELSE 0 END) as submitted
                    FROM assignment_attempts
                    WHERE assignment_id = ?
                `, asgn.id) as any;

                const dueDate = new Date(asgn.dueDate);
                if (dueDate >= now || (dueDate < now && attemptSummary.submitted === 0)) {
                    contextData.upcomingAssignments.push({
                        id: asgn.id,
                        classId: asgn.classId,
                        className: asgn.className,
                        title: asgn.title,
                        dueDate: asgn.dueDate,
                        submittedCount: attemptSummary.submitted || 0,
                        totalCount: attemptSummary.total || 0,
                    });
                }
            }));

            // 3. Fetch Students Needing Attention (Weak Topics)
            const activeStudents = await db.all(`
                SELECT DISTINCT e.student_id, u.name as studentName, c.name as className
                FROM enrollments e
                JOIN classes c ON e.class_id = c.id
                JOIN users u ON e.student_id = u.id
                WHERE c.teacher_id = ? AND e.status = 'active' AND e.class_id IN (${classIdsArray})
            `, teacherId) as any[];

            await Promise.all(activeStudents.map(async (row) => {
                const sessions = await db.all(`
                    SELECT results FROM game_sessions 
                    WHERE student_id = ? AND score_verified = TRUE
                    ORDER BY played_at DESC 
                    LIMIT ?
                `, row.student_id, RECENT_SESSIONS_WINDOW) as any[];

                if (sessions.length === 0) return;

                const failCount: Record<string, number> = {};
                sessions.forEach((s) => {
                    try {
                        const results = JSON.parse(s.results || '[]');
                        results.forEach((r: any) => {
                            if (!r.isCorrect && r.topicTag) {
                                failCount[r.topicTag] = (failCount[r.topicTag] || 0) + 1;
                            }
                        });
                    } catch (e) {
                        console.error('Error parsing session results:', e);
                    }
                });

                Object.entries(failCount).forEach(([topic, count]) => {
                    if (count >= WEAK_TOPIC_MIN_FAILURES) {
                        contextData.studentsNeedingAttention.push({
                            studentId: row.student_id,
                            studentName: row.studentName,
                            className: row.className,
                            topicTag: topic,
                            reason: `Missed "${topic}" in ${count} of the last ${sessions.length} session(s).`,
                        });
                    }
                });
            }));
        }
    }

    return contextData;
};

export const buildTeacherClassContextText = async (
    teacherId: string,
    selectedClassId?: string | null
): Promise<string> => {
    const data = await fetchTeacherClassContext(teacherId, selectedClassId);

    if (data.classes.length === 0) {
        return `[System Note: The teacher currently has no classes configured or the selected class does not exist.]`;
    }

    let text = `--- TEACHER CLASS CONTEXT ---\n`;
    text += `Teacher manages ${data.classes.length} class(es) in this context.\n\n`;

    text += `### Classes\n`;
    data.classes.forEach((c) => {
        text += `- ${c.name} (${c.subject}): ${c.studentCount} student(s)\n`;
    });
    text += `\n`;

    text += `### Upcoming / Pending Assignments\n`;
    if (data.upcomingAssignments.length > 0) {
        data.upcomingAssignments.forEach((a) => {
            text += `- "${a.title}" for ${a.className} (Due: ${new Date(a.dueDate).toLocaleDateString()}). Progress: ${a.submittedCount}/${a.totalCount} submitted.\n`;
        });
    } else {
        text += `- No upcoming or pending assignments.\n`;
    }
    text += `\n`;

    text += `### Students Needing Attention (Weak Topics)\n`;
    if (data.studentsNeedingAttention.length > 0) {
        data.studentsNeedingAttention.forEach((s) => {
            text += `- ${s.studentName} (${s.className}): ${s.reason}\n`;
        });
    } else {
        text += `- All students are performing well on recent topics.\n`;
    }
    text += `\n`;

    text += `--- END TEACHER CLASS CONTEXT ---`;

    return text;
};

export const getAuthoritativeTeacherClasses = async (
    teacherId: string
): Promise<Array<{ id: string; name: string; subject: string; studentCount: number }>> => {
    const ctx = await fetchTeacherClassContext(teacherId, null);
    return ctx.classes;
};


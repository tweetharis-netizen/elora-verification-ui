export type UserRole = 'teacher' | 'student' | 'parent';

export interface User {
    id: string;
    name: string;
    email: string;
    role: UserRole;
    createdAt: string;
    lastActive: string;
    greetingSuffix?: string;
    score?: number;
    streak?: number;
    rank?: number;
    trend?: string;
    trendVal?: string;
    childrenIds?: string[];
}

export interface Classroom {
    id: string;
    name: string;
    subject: string; // e.g., "Mathematics"
    themeColor?: 'teal' | 'emerald' | 'indigo' | 'amber' | 'slate';
    bannerStyle?: 'default' | 'math' | 'science' | 'language' | 'arts';
    playfulBackground?: boolean;
    teacherId: string;
    joinCode: string;
    studentIds: string[];
    nextTopic: string;
    scheduleTime: string;
    status: 'success' | 'warning' | 'info';
    statusMsg: string;
}

export interface Assignment {
    id: string;
    classroomId: string;
    teacherId: string;
    gamePackId?: string;
    title: string;
    description?: string;
    subject?: string;
    level?: string;
    estimatedDurationMinutes?: number;
    sourceMaterial?: string;
    dueDate: string;
    isPublished: boolean;
    createdAt: string;
    status?: string;
    statusLabel?: string;
    count?: string;
    missionType?: string;
    difficulty?: string;
    reward?: {
        xp: number;
        badge?: string;
        label?: string;
    };
    standardIds?: string[];
}

export interface Enrollment {
    id: string;
    classroomId: string;
    studentId: string;
    status: 'active' | 'archived';
    joinedAt: string;
}

export interface AssignmentAttempt {
    id: string;
    assignmentId: string;
    studentId: string;
    status: 'not_started' | 'in_progress' | 'submitted' | 'overdue';
    bestAttemptId?: string;
    updatedAt: string;
}

export interface Submission {
    id: string;
    assignmentId: string;
    studentId: string;
    submittedAt: string;
    content: string;
    grade?: number;
    status: 'pending' | 'graded' | 'late';
}

export interface Activity {
    id: string;
    userId: string;
    title: string;
    timeLabel: string;
    createdAt: string;
}

export interface QuestionResult {
    questionId: number;
    isCorrect: boolean;
    timeSpentSeconds: number;
    studentAnswer: string;
    topicTag: string;
    explanation: string;
}

export interface GameSession {
    id: string;
    studentId: string;
    packId: string;
    score: number;
    totalQuestions: number;
    accuracy: number;
    playedAt: string;
    startTime: string;
    endTime: string;
    status: 'completed' | 'abandoned';
    results: QuestionResult[];
}

export interface ParentNudge {
    id: string;
    parentId: string;
    studentId: string;
    message: string;
    read: boolean;
    createdAt: string;
}

export interface TeacherNudge {
    id: string;
    teacherId: string;
    studentId: string;
    message: string;
    read: boolean;
    createdAt: string;
}

export interface CopilotTelemetry {
    id: string;
    userId: string;
    prompt: string;
    timestamp: string;
}

export interface TeacherHint {
    id: string;
    studentId: string;
    teacherId: string;
    overrideText: string;
    createdAt: string;
}

export interface AnalyticsEvent {
    id: string;
    eventName: string;
    userId: string;
    role: string;
    metadata: any;
    timestamp: string;
}

export interface CopilotFeedback {
    id: string;
    messageId: string;
    rating: string;
    context: string;
    timestamp: string;
}

// ── Curriculum Standards & Mastery ───────────────────────────────────────────
export type BloomLevel = 'Remember' | 'Understand' | 'Apply' | 'Analyze' | 'Evaluate' | 'Create';

export interface CurriculumStandard {
    id: string;          // e.g. "MOE-S3-MATH-2.3"
    code: string;        // short display code e.g. "S3M-ALG-2.3"
    subject: string;     // e.g. "Mathematics"
    level: string;       // e.g. "Sec 3"
    strand: string;      // e.g. "Algebra"
    description: string; // full standard text
    skillIds: string[];  // child skill IDs
}

export interface Skill {
    id: string;
    standardId: string;
    label: string;         // "Solve quadratic by factorisation"
    bloomLevel: BloomLevel;
}

/** One row per class × skill. masteryPct is derived from game session results. */
export interface ClassSkillMastery {
    classId: string;
    skillId: string;
    masteryPct: number;    // 0–100
    lastUpdatedAt: string;
}

import {
    createStudentSupportNotification,
    createSubmissionReadyNotification,
    createGeneralTeacherNotification,
    createAssignmentOverdueNotification,
    createTeacherMessageNotification,
    createWeeklyReportNotification
} from './notifications/factory.js';

// ── Unified Notification model ────────────────────────────────────────────────
// This is the canonical shape for the new notifications system.
// ParentNudge is kept as-is for backward compat with /api/student/nudges;
// it can be migrated into this model in a later sprint.

export type NotificationRole = 'teacher' | 'student' | 'parent';
export type NotificationEventType =
    | 'submission'
    | 'needs_attention'
    | 'general'
    | 'alert'
    | 'message';

export interface NotificationContext {
    classId?: string;
    assignmentId?: string;
    studentId?: string;
    /**
     * When set, the frontend can use this to pre-filter the assignments section
     * (e.g. 'completed', 'needs_attention').  Mirrors the statusFilter field
     * that lives on the legacy TeacherDashboardPage NotificationItem shape.
     */
    statusFilter?: string;
}

export interface Notification {
    id: string;
    userId: string;         // the recipient
    role: NotificationRole; // role of the recipient
    type: NotificationEventType;
    title: string | null;
    message: string;
    context?: NotificationContext;
    isRead: boolean;        // false by default
    createdAt: string;      // ISO-8601
}

export const analyticsEvents: AnalyticsEvent[] = [];
export const copilotFeedbacks: CopilotFeedback[] = [];

export const users: User[] = [];

export const classes: Classroom[] = [];

export const assignments: Assignment[] = [];

export const submissions: Submission[] = [];

export const activities: Activity[] = [
    { id: "1", userId: "teacher_1", title: "5 students submitted Algebra Quiz 1", timeLabel: "10m ago", createdAt: new Date().toISOString() },
    { id: "2", userId: "teacher_1", title: "Sarah Lee joined Sec 3 Mathematics", timeLabel: "1h ago", createdAt: new Date().toISOString() },
];

export const stats = [
    { label: "Total Classes", value: "5", trend: "Same as last semester", status: "info" },
    { label: "Active Students", value: "142", trend: "+12 this week", status: "success" },
    { label: "Assignments Due", value: "3", trend: "2 need review", status: "warning" },
    { label: "Avg. Class Score", value: "84%", trend: "Highest this semester! 🌟", status: "success" },
];

export const gameSessions: GameSession[] = [
    {
        // Alex Chen – older session, mostly correct
        id: "gs_1",
        studentId: "student_1",
        packId: "algebra-basics",
        score: 4,
        totalQuestions: 5,
        accuracy: 0.8,
        playedAt: new Date(Date.now() - 86400000 * 4).toISOString(),
        startTime: new Date(Date.now() - 86400000 * 4 - 300000).toISOString(),
        endTime: new Date(Date.now() - 86400000 * 4).toISOString(),
        status: 'completed',
        results: [
            { questionId: 0, isCorrect: true, timeSpentSeconds: 45, studentAnswer: "correct", topicTag: "Algebra – Factorisation", explanation: "" },
            { questionId: 1, isCorrect: false, timeSpentSeconds: 60, studentAnswer: "wrong", topicTag: "Algebra – Factorisation", explanation: "" },
            { questionId: 2, isCorrect: true, timeSpentSeconds: 30, studentAnswer: "correct", topicTag: "Quadratic Equations", explanation: "" },
            { questionId: 3, isCorrect: true, timeSpentSeconds: 35, studentAnswer: "correct", topicTag: "Linear Inequalities", explanation: "" },
            { questionId: 4, isCorrect: true, timeSpentSeconds: 40, studentAnswer: "correct", topicTag: "Quadratic Equations", explanation: "" }
        ]
    },
    {
        // Alex Chen – recent session, struggling with Algebra – Factorisation (low score 40%)
        id: "gs_1b",
        studentId: "student_1",
        packId: "algebra-basics",
        score: 2,
        totalQuestions: 5,
        accuracy: 0.4,
        playedAt: new Date(Date.now() - 86400000).toISOString(),
        startTime: new Date(Date.now() - 86400000 - 300000).toISOString(),
        endTime: new Date(Date.now() - 86400000).toISOString(),
        status: 'completed',
        results: [
            { questionId: 0, isCorrect: false, timeSpentSeconds: 70, studentAnswer: "wrong", topicTag: "Algebra – Factorisation", explanation: "" },
            { questionId: 1, isCorrect: false, timeSpentSeconds: 65, studentAnswer: "wrong", topicTag: "Algebra – Factorisation", explanation: "" },
            { questionId: 2, isCorrect: true, timeSpentSeconds: 40, studentAnswer: "correct", topicTag: "Quadratic Equations", explanation: "" },
            { questionId: 3, isCorrect: false, timeSpentSeconds: 80, studentAnswer: "wrong", topicTag: "Algebra – Factorisation", explanation: "" },
            { questionId: 4, isCorrect: true, timeSpentSeconds: 35, studentAnswer: "correct", topicTag: "Linear Inequalities", explanation: "" }
        ]
    },
    {
        id: "gs_2",
        studentId: "student_2",
        packId: "algebra-basics",
        score: 1,
        totalQuestions: 5,
        accuracy: 0.2,
        playedAt: new Date(Date.now() - 2 * 86400000).toISOString(),
        startTime: new Date(Date.now() - 2 * 86400000 - 300000).toISOString(),
        endTime: new Date(Date.now() - 2 * 86400000).toISOString(),
        status: 'completed',
        results: [
            { questionId: 0, isCorrect: false, timeSpentSeconds: 60, studentAnswer: "wrong", topicTag: "Algebra – Factorisation", explanation: "" },
            { questionId: 1, isCorrect: false, timeSpentSeconds: 55, studentAnswer: "wrong", topicTag: "Algebra – Factorisation", explanation: "" },
            { questionId: 2, isCorrect: false, timeSpentSeconds: 70, studentAnswer: "wrong", topicTag: "Quadratic Equations", explanation: "" },
            { questionId: 3, isCorrect: false, timeSpentSeconds: 80, studentAnswer: "wrong", topicTag: "Quadratic Equations", explanation: "" },
            { questionId: 4, isCorrect: true, timeSpentSeconds: 30, studentAnswer: "right", topicTag: "Linear Inequalities", explanation: "" }
        ]
    },
    {
        id: "gs_3",
        studentId: "student_3",
        packId: "algebra-basics",
        score: 1,
        totalQuestions: 5,
        accuracy: 0.2,
        playedAt: new Date(Date.now() - 3 * 86400000).toISOString(),
        startTime: new Date(Date.now() - 3 * 86400000 - 300000).toISOString(),
        endTime: new Date(Date.now() - 3 * 86400000).toISOString(),
        status: 'completed',
        results: [
            { questionId: 0, isCorrect: false, timeSpentSeconds: 50, studentAnswer: "wrong", topicTag: "Algebra – Factorisation", explanation: "" },
            { questionId: 1, isCorrect: false, timeSpentSeconds: 65, studentAnswer: "wrong", topicTag: "Algebra – Factorisation", explanation: "" },
            { questionId: 2, isCorrect: false, timeSpentSeconds: 90, studentAnswer: "wrong", topicTag: "Quadratic Equations", explanation: "" },
            { questionId: 3, isCorrect: true, timeSpentSeconds: 40, studentAnswer: "right", topicTag: "Linear Inequalities", explanation: "" },
            { questionId: 4, isCorrect: false, timeSpentSeconds: 75, studentAnswer: "wrong", topicTag: "Quadratic Equations", explanation: "" }
        ]
    }
];

export const enrollments: Enrollment[] = [
    { id: "e1", classroomId: "1", studentId: "student_1", status: 'active', joinedAt: new Date().toISOString() },
    { id: "e2", classroomId: "1", studentId: "student_2", status: 'active', joinedAt: new Date().toISOString() },
    { id: "e3", classroomId: "1", studentId: "student_3", status: 'active', joinedAt: new Date().toISOString() },
    { id: "e4", classroomId: "2", studentId: "student_1", status: 'active', joinedAt: new Date().toISOString() },
    { id: "e5", classroomId: "2", studentId: "student_2", status: 'active', joinedAt: new Date().toISOString() },
];

export const assignmentAttempts: AssignmentAttempt[] = [
    {
        // Alex Chen – older submitted attempt (parent sees 'recently completed' with low score)
        id: "aa_1", assignmentId: "101", studentId: "student_1", status: 'submitted', bestAttemptId: "gs_1b", updatedAt: new Date(Date.now() - 86400000).toISOString()
    },
    {
        // Alex Chen – upcoming (not yet started) assignment for assignment 102
        id: "aa_1c", assignmentId: "102", studentId: "student_1", status: 'not_started', bestAttemptId: undefined, updatedAt: new Date().toISOString()
    },
    {
        id: "aa_2", assignmentId: "101", studentId: "student_2", status: 'submitted', bestAttemptId: "gs_2", updatedAt: new Date().toISOString()
    },
    {
        id: "aa_3", assignmentId: "101", studentId: "student_3", status: 'submitted', bestAttemptId: "gs_3", updatedAt: new Date().toISOString()
    }
];

export const parentNudges: ParentNudge[] = [];
export const teacherNudges: TeacherNudge[] = [];

// ── In-memory notifications store ────────────────────────────────────────────
// Seeded once when the module loads. In a real app this would be a DB table.
export const notifications: Notification[] = [];

/**
 * Seeds a small set of initial teacher notifications that mirror the legacy
 * hardcoded mockNotifications in TeacherDashboardPage.tsx.  Called once on
 * startup (dev mode only) when the collection is empty.
 */
export function seedTeacherNotifications(teacherId: string): void {
    if (notifications.some(n => n.userId === teacherId && n.role === 'teacher')) {
        return; // already seeded
    }

    const now = Date.now();
    const seed: Notification[] = [
        createStudentSupportNotification({
            userId: teacherId,
            studentName: 'Aisyah',
            assignmentTitle: 'Algebra Quiz 1',
            classId: '1',
            studentId: 'student_1',
            createdAt: new Date(now - 5 * 60_000).toISOString()
        }),
        createSubmissionReadyNotification({
            userId: teacherId,
            studentName: 'Bobby',
            assignmentTitle: 'Physics Lab Report',
            classId: '2',
            createdAt: new Date(now - 60 * 60_000).toISOString()
        }),
        createGeneralTeacherNotification({
            userId: teacherId,
            count: 3,
            createdAt: new Date(now - 2 * 60 * 60_000).toISOString()
        })
    ];

    notifications.push(...seed);
}

/**
 * Seeds a small set of initial parent notifications that mirror the legacy
 * hardcoded parentNotifications in ParentDashboardPage.tsx.
 */
export function seedParentNotifications(parentId: string): void {
    if (notifications.some(n => n.userId === parentId && n.role === 'parent')) {
        return; // already seeded
    }

    const now = Date.now();
    const seed: Notification[] = [
        createAssignmentOverdueNotification({
            userId: parentId,
            studentName: 'Aqil',
            assignmentTitle: 'Surds & Indices Practice',
            subject: 'A-Maths',
            studentId: 'student_1',
            createdAt: new Date(now - 24 * 60 * 60_000).toISOString()
        }),
        createTeacherMessageNotification({
            userId: parentId,
            teacherName: 'Mr Tan Wei',
            subject: 'E-Maths',
            studentName: 'Aqil',
            studentId: 'student_1',
            createdAt: new Date(now - 2 * 60 * 60_000).toISOString()
        }),
        createWeeklyReportNotification({
            userId: parentId,
            studentName: 'Nadia',
            studentId: 'student_2',
            isRead: true,
            createdAt: new Date(now - 2 * 24 * 60 * 60_000).toISOString()
        })
    ];

    notifications.push(...seed);
}

// ── db object is defined AFTER all seed data (see bottom of file) ────────────

// ── Curriculum Standards seed data ────────────────────────────────────────────
export const curriculumSkills: Skill[] = [
    // Sec 3 Math – Algebra
    { id: 'sk-s3m-alg-1', standardId: 'MOE-S3-MATH-1.1', label: 'Expand and simplify algebraic expressions', bloomLevel: 'Apply' },
    { id: 'sk-s3m-alg-2', standardId: 'MOE-S3-MATH-1.1', label: 'Factorise quadratic expressions', bloomLevel: 'Apply' },
    { id: 'sk-s3m-alg-3', standardId: 'MOE-S3-MATH-1.2', label: 'Solve quadratic equations by factorisation', bloomLevel: 'Apply' },
    { id: 'sk-s3m-alg-4', standardId: 'MOE-S3-MATH-1.2', label: 'Solve quadratic equations using the formula', bloomLevel: 'Apply' },
    { id: 'sk-s3m-alg-5', standardId: 'MOE-S3-MATH-1.3', label: 'Interpret graphs of quadratic functions', bloomLevel: 'Analyze' },
    // Sec 3 Math – Geometry
    { id: 'sk-s3m-geo-1', standardId: 'MOE-S3-MATH-2.1', label: 'Apply properties of similar triangles', bloomLevel: 'Apply' },
    { id: 'sk-s3m-geo-2', standardId: 'MOE-S3-MATH-2.1', label: 'Calculate scale factors and missing lengths', bloomLevel: 'Apply' },
    { id: 'sk-s3m-geo-3', standardId: 'MOE-S3-MATH-2.2', label: 'Apply Pythagoras theorem in 2D and 3D problems', bloomLevel: 'Apply' },
    // Sec 3 Math – Statistics
    { id: 'sk-s3m-stat-1', standardId: 'MOE-S3-MATH-3.1', label: 'Calculate mean, median, mode for grouped data', bloomLevel: 'Understand' },
    { id: 'sk-s3m-stat-2', standardId: 'MOE-S3-MATH-3.1', label: 'Interpret and draw cumulative frequency graphs', bloomLevel: 'Analyze' },
    // Sec 4 Physics – Kinematics
    { id: 'sk-s4p-kin-1', standardId: 'MOE-S4-PHYS-1.1', label: 'Describe and interpret displacement-time graphs', bloomLevel: 'Analyze' },
    { id: 'sk-s4p-kin-2', standardId: 'MOE-S4-PHYS-1.1', label: 'Calculate velocity and acceleration from graphs', bloomLevel: 'Apply' },
    { id: 'sk-s4p-kin-3', standardId: 'MOE-S4-PHYS-1.2', label: 'Apply equations of uniformly accelerated motion', bloomLevel: 'Apply' },
    // Sec 4 Physics – Forces
    { id: 'sk-s4p-for-1', standardId: 'MOE-S4-PHYS-2.1', label: "State Newton's three laws of motion", bloomLevel: 'Remember' },
    { id: 'sk-s4p-for-2', standardId: 'MOE-S4-PHYS-2.1', label: "Apply Newton's 2nd law to solve problems", bloomLevel: 'Apply' },
    { id: 'sk-s4p-for-3', standardId: 'MOE-S4-PHYS-2.2', label: 'Analyse free-body diagrams and resultant forces', bloomLevel: 'Analyze' },
    // Sec 1 Science – Cells
    { id: 'sk-s1s-cel-1', standardId: 'MOE-S1-SCI-1.1', label: 'Identify parts of a plant and animal cell', bloomLevel: 'Remember' },
    { id: 'sk-s1s-cel-2', standardId: 'MOE-S1-SCI-1.1', label: 'Explain the function of each organelle', bloomLevel: 'Understand' },
    { id: 'sk-s1s-cel-3', standardId: 'MOE-S1-SCI-1.2', label: 'Compare plant and animal cells', bloomLevel: 'Analyze' },
    // Sec 1 Science – Matter
    { id: 'sk-s1s-mat-1', standardId: 'MOE-S1-SCI-2.1', label: 'Classify substances as elements, compounds, or mixtures', bloomLevel: 'Understand' },
    { id: 'sk-s1s-mat-2', standardId: 'MOE-S1-SCI-2.1', label: 'Describe physical and chemical changes', bloomLevel: 'Understand' },
    // Sec 2 Math – Geometry
    { id: 'sk-s2m-geo-1', standardId: 'MOE-S2-MATH-1.1', label: 'Calculate angles in polygons', bloomLevel: 'Apply' },
    { id: 'sk-s2m-geo-2', standardId: 'MOE-S2-MATH-1.1', label: 'Prove congruence and similarity conditions', bloomLevel: 'Analyze' },
    { id: 'sk-s2m-geo-3', standardId: 'MOE-S2-MATH-1.2', label: 'Calculate area and perimeter of composite figures', bloomLevel: 'Apply' },
];

// Re-export as `skills` for the db object
export const skills: Skill[] = curriculumSkills;

export const curriculumStandards: CurriculumStandard[] = [
    // Sec 3 Math
    { id: 'MOE-S3-MATH-1.1', code: 'S3M-ALG-1.1', subject: 'Mathematics', level: 'Sec 3', strand: 'Algebra', description: 'Manipulate and simplify algebraic expressions including quadratics', skillIds: ['sk-s3m-alg-1', 'sk-s3m-alg-2'] },
    { id: 'MOE-S3-MATH-1.2', code: 'S3M-ALG-1.2', subject: 'Mathematics', level: 'Sec 3', strand: 'Algebra', description: 'Solve quadratic equations and inequalities', skillIds: ['sk-s3m-alg-3', 'sk-s3m-alg-4'] },
    { id: 'MOE-S3-MATH-1.3', code: 'S3M-ALG-1.3', subject: 'Mathematics', level: 'Sec 3', strand: 'Algebra', description: 'Understand and interpret quadratic graphs', skillIds: ['sk-s3m-alg-5'] },
    { id: 'MOE-S3-MATH-2.1', code: 'S3M-GEO-2.1', subject: 'Mathematics', level: 'Sec 3', strand: 'Geometry', description: 'Similarity and congruence of triangles and other figures', skillIds: ['sk-s3m-geo-1', 'sk-s3m-geo-2'] },
    { id: 'MOE-S3-MATH-2.2', code: 'S3M-GEO-2.2', subject: 'Mathematics', level: 'Sec 3', strand: 'Geometry', description: "Pythagoras' theorem and its applications", skillIds: ['sk-s3m-geo-3'] },
    { id: 'MOE-S3-MATH-3.1', code: 'S3M-STAT-3.1', subject: 'Mathematics', level: 'Sec 3', strand: 'Statistics', description: 'Data analysis including measures of central tendency and cumulative frequency', skillIds: ['sk-s3m-stat-1', 'sk-s3m-stat-2'] },
    // Sec 4 Physics
    { id: 'MOE-S4-PHYS-1.1', code: 'S4P-KIN-1.1', subject: 'Physics', level: 'Sec 4', strand: 'Kinematics', description: 'Motion graphs and interpretation of displacement, velocity, and acceleration', skillIds: ['sk-s4p-kin-1', 'sk-s4p-kin-2'] },
    { id: 'MOE-S4-PHYS-1.2', code: 'S4P-KIN-1.2', subject: 'Physics', level: 'Sec 4', strand: 'Kinematics', description: 'Equations of uniformly accelerated motion', skillIds: ['sk-s4p-kin-3'] },
    { id: 'MOE-S4-PHYS-2.1', code: 'S4P-FOR-2.1', subject: 'Physics', level: 'Sec 4', strand: 'Forces', description: "Newton's laws of motion and their applications", skillIds: ['sk-s4p-for-1', 'sk-s4p-for-2'] },
    { id: 'MOE-S4-PHYS-2.2', code: 'S4P-FOR-2.2', subject: 'Physics', level: 'Sec 4', strand: 'Forces', description: 'Free-body diagrams and resultant forces', skillIds: ['sk-s4p-for-3'] },
    // Sec 1 Science
    { id: 'MOE-S1-SCI-1.1', code: 'S1S-CEL-1.1', subject: 'Science', level: 'Sec 1', strand: 'Biology – Cells', description: 'Cell structure and function in plant and animal cells', skillIds: ['sk-s1s-cel-1', 'sk-s1s-cel-2'] },
    { id: 'MOE-S1-SCI-1.2', code: 'S1S-CEL-1.2', subject: 'Science', level: 'Sec 1', strand: 'Biology – Cells', description: 'Differences and similarities between plant and animal cells', skillIds: ['sk-s1s-cel-3'] },
    { id: 'MOE-S1-SCI-2.1', code: 'S1S-MAT-2.1', subject: 'Science', level: 'Sec 1', strand: 'Chemistry – Matter', description: 'Classification and changes of matter', skillIds: ['sk-s1s-mat-1', 'sk-s1s-mat-2'] },
    // Sec 2 Math
    { id: 'MOE-S2-MATH-1.1', code: 'S2M-GEO-1.1', subject: 'Mathematics', level: 'Sec 2', strand: 'Geometry', description: 'Angles in polygons and properties of congruence and similarity', skillIds: ['sk-s2m-geo-1', 'sk-s2m-geo-2'] },
    { id: 'MOE-S2-MATH-1.2', code: 'S2M-GEO-1.2', subject: 'Mathematics', level: 'Sec 2', strand: 'Geometry', description: 'Area and perimeter of plane figures', skillIds: ['sk-s2m-geo-3'] },
];

/**
 * Computes class-level skill mastery from game session results.
 * Called once on startup so the Mission Builder always has mastery data.
 */
function computeClassSkillMastery(): ClassSkillMastery[] {
    const now = new Date().toISOString();
    const result: ClassSkillMastery[] = [];

    // Build a simple topic → skillId map from the skills seed
    const topicToSkillId: Record<string, string> = {
        'Algebra – Factorisation': 'sk-s3m-alg-2',
        'Quadratic Equations': 'sk-s3m-alg-3',
        'Linear Inequalities': 'sk-s3m-alg-4',
    };

    // Aggregate correct/total per classId × skillId
    type Agg = { correct: number; total: number };
    const agg: Record<string, Agg> = {};

    // Pull game sessions that belong to assignments linked to classrooms
    for (const attempt of assignmentAttempts) {
        const assignment = assignments.find(a => a.id === attempt.assignmentId);
        if (!assignment) continue;
        const classId = assignment.classroomId;

        const session = gameSessions.find(g => g.id === attempt.bestAttemptId);
        if (!session) continue;

        for (const r of session.results) {
            const skillId = topicToSkillId[r.topicTag];
            if (!skillId) continue;
            const key = `${classId}::${skillId}`;
            if (!agg[key]) agg[key] = { correct: 0, total: 0 };
            agg[key].total += 1;
            if (r.isCorrect) agg[key].correct += 1;
        }
    }

    for (const [key, { correct, total }] of Object.entries(agg)) {
        const [classId, skillId] = key.split('::');
        result.push({ classId, skillId, masteryPct: Math.round((correct / total) * 100), lastUpdatedAt: now });
    }

    return result;
}

export const classSkillMastery: ClassSkillMastery[] = computeClassSkillMastery();

export interface ClassroomPost {
    id: string;
    classId: string;
    title: string;
    content: string;
    author: string;
    createdAt: string;
}

export interface Material {
    id: string;
    classId: string;
    title: string;
    content: string;
    topic: string;
    filename?: string;
    createdAt: string;
}

export const classroomPosts: ClassroomPost[] = [
    {
        id: 'post_1',
        classId: '1',
        title: 'Revision Focus',
        content: 'We will focus on factorisation strategies this week. Bring your worksheet tomorrow.',
        author: 'Mr. Davis',
        createdAt: new Date(Date.now() - 3600000).toISOString()
    },
    {
        id: 'post_2',
        classId: '1',
        title: 'Algebra Quiz 1 overdue',
        content: '12 of 32 submissions received. Please remind students who have not submitted.',
        author: 'Mr. Davis',
        createdAt: new Date(Date.now() - 7200000).toISOString()
    }
];

export const materials: Material[] = [
    {
        id: 'mat_1',
        classId: '1',
        title: 'Algebra Factorisation Notes',
        content: 'To factorise quadratic expressions of the form ax^2 + bx + c, find two numbers that multiply to ac and add to b. E.g. x^2 + 5x + 6 = (x+2)(x+3).',
        topic: 'Algebra',
        filename: 'factorisation_notes.pdf',
        createdAt: new Date(Date.now() - 86400000).toISOString()
    },
    {
        id: 'mat_2',
        classId: '1',
        title: 'Quadratic Formula Guide',
        content: 'Use the quadratic formula x = (-b +- sqrt(b^2 - 4ac)) / 2a to solve any quadratic equation.',
        topic: 'Algebra',
        filename: 'quadratic_formula.pdf',
        createdAt: new Date(Date.now() - 172800000).toISOString()
    }
];

export interface DailySynthesis {
    id: string;
    studentId: string;
    classId: string | null;
    summaryContent: string;
    citationsJson: string;
    createdAt: string;
}

export const dailySyntheses: DailySynthesis[] = [];

// ── db aggregates all in-memory stores ────────────────────────────────────────
export const db = {
    users,
    classes,
    assignments,
    submissions,
    activities,
    stats,
    gameSessions,
    enrollments,
    assignmentAttempts,
    parentNudges,
}

// ── db object is defined AFTER all seed data (see bottom of file) ────────────

// ── Curriculum Standards seed data ────────────────────────────────────────────
export const curriculumSkills: Skill[] = [
    // Sec 3 Math – Algebra
    { id: 'sk-s3m-alg-1', standardId: 'MOE-S3-MATH-1.1', label: 'Expand and simplify algebraic expressions', bloomLevel: 'Apply' },
    { id: 'sk-s3m-alg-2', standardId: 'MOE-S3-MATH-1.1', label: 'Factorise quadratic expressions', bloomLevel: 'Apply' },
    { id: 'sk-s3m-alg-3', standardId: 'MOE-S3-MATH-1.2', label: 'Solve quadratic equations by factorisation', bloomLevel: 'Apply' },
    { id: 'sk-s3m-alg-4', standardId: 'MOE-S3-MATH-1.2', label: 'Solve quadratic equations using the formula', bloomLevel: 'Apply' },
    { id: 'sk-s3m-alg-5', standardId: 'MOE-S3-MATH-1.3', label: 'Interpret graphs of quadratic functions', bloomLevel: 'Analyze' },
    // Sec 3 Math – Geometry
    { id: 'sk-s3m-geo-1', standardId: 'MOE-S3-MATH-2.1', label: 'Apply properties of similar triangles', bloomLevel: 'Apply' },
    { id: 'sk-s3m-geo-2', standardId: 'MOE-S3-MATH-2.1', label: 'Calculate scale factors and missing lengths', bloomLevel: 'Apply' },
    { id: 'sk-s3m-geo-3', standardId: 'MOE-S3-MATH-2.2', label: 'Apply Pythagoras theorem in 2D and 3D problems', bloomLevel: 'Apply' },
    // Sec 3 Math – Statistics
    { id: 'sk-s3m-stat-1', standardId: 'MOE-S3-MATH-3.1', label: 'Calculate mean, median, mode for grouped data', bloomLevel: 'Understand' },
    { id: 'sk-s3m-stat-2', standardId: 'MOE-S3-MATH-3.1', label: 'Interpret and draw cumulative frequency graphs', bloomLevel: 'Analyze' },
    // Sec 4 Physics – Kinematics
    { id: 'sk-s4p-kin-1', standardId: 'MOE-S4-PHYS-1.1', label: 'Describe and interpret displacement-time graphs', bloomLevel: 'Analyze' },
    { id: 'sk-s4p-kin-2', standardId: 'MOE-S4-PHYS-1.1', label: 'Calculate velocity and acceleration from graphs', bloomLevel: 'Apply' },
    { id: 'sk-s4p-kin-3', standardId: 'MOE-S4-PHYS-1.2', label: 'Apply equations of uniformly accelerated motion', bloomLevel: 'Apply' },
    // Sec 4 Physics – Forces
    { id: 'sk-s4p-for-1', standardId: 'MOE-S4-PHYS-2.1', label: "State Newton's three laws of motion", bloomLevel: 'Remember' },
    { id: 'sk-s4p-for-2', standardId: 'MOE-S4-PHYS-2.1', label: "Apply Newton's 2nd law to solve problems", bloomLevel: 'Apply' },
    { id: 'sk-s4p-for-3', standardId: 'MOE-S4-PHYS-2.2', label: 'Analyse free-body diagrams and resultant forces', bloomLevel: 'Analyze' },
    // Sec 1 Science – Cells
    { id: 'sk-s1s-cel-1', standardId: 'MOE-S1-SCI-1.1', label: 'Identify parts of a plant and animal cell', bloomLevel: 'Remember' },
    { id: 'sk-s1s-cel-2', standardId: 'MOE-S1-SCI-1.1', label: 'Explain the function of each organelle', bloomLevel: 'Understand' },
    { id: 'sk-s1s-cel-3', standardId: 'MOE-S1-SCI-1.2', label: 'Compare plant and animal cells', bloomLevel: 'Analyze' },
    // Sec 1 Science – Matter
    { id: 'sk-s1s-mat-1', standardId: 'MOE-S1-SCI-2.1', label: 'Classify substances as elements, compounds, or mixtures', bloomLevel: 'Understand' },
    { id: 'sk-s1s-mat-2', standardId: 'MOE-S1-SCI-2.1', label: 'Describe physical and chemical changes', bloomLevel: 'Understand' },
    // Sec 2 Math – Geometry
    { id: 'sk-s2m-geo-1', standardId: 'MOE-S2-MATH-1.1', label: 'Calculate angles in polygons', bloomLevel: 'Apply' },
    { id: 'sk-s2m-geo-2', standardId: 'MOE-S2-MATH-1.1', label: 'Prove congruence and similarity conditions', bloomLevel: 'Analyze' },
    { id: 'sk-s2m-geo-3', standardId: 'MOE-S2-MATH-1.2', label: 'Calculate area and perimeter of composite figures', bloomLevel: 'Apply' },
];

// Re-export as `skills` for the db object
export const skills: Skill[] = curriculumSkills;

export const curriculumStandards: CurriculumStandard[] = [
    // Sec 3 Math
    { id: 'MOE-S3-MATH-1.1', code: 'S3M-ALG-1.1', subject: 'Mathematics', level: 'Sec 3', strand: 'Algebra', description: 'Manipulate and simplify algebraic expressions including quadratics', skillIds: ['sk-s3m-alg-1', 'sk-s3m-alg-2'] },
    { id: 'MOE-S3-MATH-1.2', code: 'S3M-ALG-1.2', subject: 'Mathematics', level: 'Sec 3', strand: 'Algebra', description: 'Solve quadratic equations and inequalities', skillIds: ['sk-s3m-alg-3', 'sk-s3m-alg-4'] },
    { id: 'MOE-S3-MATH-1.3', code: 'S3M-ALG-1.3', subject: 'Mathematics', level: 'Sec 3', strand: 'Algebra', description: 'Understand and interpret quadratic graphs', skillIds: ['sk-s3m-alg-5'] },
    { id: 'MOE-S3-MATH-2.1', code: 'S3M-GEO-2.1', subject: 'Mathematics', level: 'Sec 3', strand: 'Geometry', description: 'Similarity and congruence of triangles and other figures', skillIds: ['sk-s3m-geo-1', 'sk-s3m-geo-2'] },
    { id: 'MOE-S3-MATH-2.2', code: 'S3M-GEO-2.2', subject: 'Mathematics', level: 'Sec 3', strand: 'Geometry', description: "Pythagoras' theorem and its applications", skillIds: ['sk-s3m-geo-3'] },
    { id: 'MOE-S3-MATH-3.1', code: 'S3M-STAT-3.1', subject: 'Mathematics', level: 'Sec 3', strand: 'Statistics', description: 'Data analysis including measures of central tendency and cumulative frequency', skillIds: ['sk-s3m-stat-1', 'sk-s3m-stat-2'] },
    // Sec 4 Physics
    { id: 'MOE-S4-PHYS-1.1', code: 'S4P-KIN-1.1', subject: 'Physics', level: 'Sec 4', strand: 'Kinematics', description: 'Motion graphs and interpretation of displacement, velocity, and acceleration', skillIds: ['sk-s4p-kin-1', 'sk-s4p-kin-2'] },
    { id: 'MOE-S4-PHYS-1.2', code: 'S4P-KIN-1.2', subject: 'Physics', level: 'Sec 4', strand: 'Kinematics', description: 'Equations of uniformly accelerated motion', skillIds: ['sk-s4p-kin-3'] },
    { id: 'MOE-S4-PHYS-2.1', code: 'S4P-FOR-2.1', subject: 'Physics', level: 'Sec 4', strand: 'Forces', description: "Newton's laws of motion and their applications", skillIds: ['sk-s4p-for-1', 'sk-s4p-for-2'] },
    { id: 'MOE-S4-PHYS-2.2', code: 'S4P-FOR-2.2', subject: 'Physics', level: 'Sec 4', strand: 'Forces', description: 'Free-body diagrams and resultant forces', skillIds: ['sk-s4p-for-3'] },
    // Sec 1 Science
    { id: 'MOE-S1-SCI-1.1', code: 'S1S-CEL-1.1', subject: 'Science', level: 'Sec 1', strand: 'Biology – Cells', description: 'Cell structure and function in plant and animal cells', skillIds: ['sk-s1s-cel-1', 'sk-s1s-cel-2'] },
    { id: 'MOE-S1-SCI-1.2', code: 'S1S-CEL-1.2', subject: 'Science', level: 'Sec 1', strand: 'Biology – Cells', description: 'Differences and similarities between plant and animal cells', skillIds: ['sk-s1s-cel-3'] },
    { id: 'MOE-S1-SCI-2.1', code: 'S1S-MAT-2.1', subject: 'Science', level: 'Sec 1', strand: 'Chemistry – Matter', description: 'Classification and changes of matter', skillIds: ['sk-s1s-mat-1', 'sk-s1s-mat-2'] },
    // Sec 2 Math
    { id: 'MOE-S2-MATH-1.1', code: 'S2M-GEO-1.1', subject: 'Mathematics', level: 'Sec 2', strand: 'Geometry', description: 'Angles in polygons and properties of congruence and similarity', skillIds: ['sk-s2m-geo-1', 'sk-s2m-geo-2'] },
    { id: 'MOE-S2-MATH-1.2', code: 'S2M-GEO-1.2', subject: 'Mathematics', level: 'Sec 2', strand: 'Geometry', description: 'Area and perimeter of plane figures', skillIds: ['sk-s2m-geo-3'] },
];

/**
 * Computes class-level skill mastery from game session results.
 * Called once on startup so the Mission Builder always has mastery data.
 */
function computeClassSkillMastery(): ClassSkillMastery[] {
    const now = new Date().toISOString();
    const result: ClassSkillMastery[] = [];

    // Build a simple topic → skillId map from the skills seed
    const topicToSkillId: Record<string, string> = {
        'Algebra – Factorisation': 'sk-s3m-alg-2',
        'Quadratic Equations': 'sk-s3m-alg-3',
        'Linear Inequalities': 'sk-s3m-alg-4',
    };

    // Aggregate correct/total per classId × skillId
    type Agg = { correct: number; total: number };
    const agg: Record<string, Agg> = {};

    // Pull game sessions that belong to assignments linked to classrooms
    for (const attempt of assignmentAttempts) {
        const assignment = assignments.find(a => a.id === attempt.assignmentId);
        if (!assignment) continue;
        const classId = assignment.classroomId;

        const session = gameSessions.find(g => g.id === attempt.bestAttemptId);
        if (!session) continue;

        for (const r of session.results) {
            const skillId = topicToSkillId[r.topicTag];
            if (!skillId) continue;
            const key = `${classId}::${skillId}`;
            if (!agg[key]) agg[key] = { correct: 0, total: 0 };
            agg[key].total += 1;
            if (r.isCorrect) agg[key].correct += 1;
        }
    }

    for (const [key, { correct, total }] of Object.entries(agg)) {
        const [classId, skillId] = key.split('::');
        result.push({ classId, skillId, masteryPct: Math.round((correct / total) * 100), lastUpdatedAt: now });
    }

    return result;
}

export const classSkillMastery: ClassSkillMastery[] = computeClassSkillMastery();

export interface ClassroomPost {
    id: string;
    classId: string;
    title: string;
    content: string;
    author: string;
    createdAt: string;
}

export interface Material {
    id: string;
    classId: string;
    title: string;
    content: string;
    topic: string;
    filename?: string;
    createdAt: string;
}

export const classroomPosts: ClassroomPost[] = [
    {
        id: 'post_1',
        classId: '1',
        title: 'Revision Focus',
        content: 'We will focus on factorisation strategies this week. Bring your worksheet tomorrow.',
        author: 'Mr. Davis',
        createdAt: new Date(Date.now() - 3600000).toISOString()
    },
    {
        id: 'post_2',
        classId: '1',
        title: 'Algebra Quiz 1 overdue',
        content: '12 of 32 submissions received. Please remind students who have not submitted.',
        author: 'Mr. Davis',
        createdAt: new Date(Date.now() - 7200000).toISOString()
    }
];

export const materials: Material[] = [
    {
        id: 'mat_1',
        classId: '1',
        title: 'Algebra Factorisation Notes',
        content: 'To factorise quadratic expressions of the form ax^2 + bx + c, find two numbers that multiply to ac and add to b. E.g. x^2 + 5x + 6 = (x+2)(x+3).',
        topic: 'Algebra',
        filename: 'factorisation_notes.pdf',
        createdAt: new Date(Date.now() - 86400000).toISOString()
    },
    {
        id: 'mat_2',
        classId: '1',
        title: 'Quadratic Formula Guide',
        content: 'Use the quadratic formula x = (-b +- sqrt(b^2 - 4ac)) / 2a to solve any quadratic equation.',
        topic: 'Algebra',
        filename: 'quadratic_formula.pdf',
        createdAt: new Date(Date.now() - 172800000).toISOString()
    }
];

export interface DailySynthesis {
    id: string;
    studentId: string;
    classId: string | null;
    summaryContent: string;
    citationsJson: string;
    createdAt: string;
}

export const dailySyntheses: DailySynthesis[] = [];

// ── db aggregates all in-memory stores ────────────────────────────────────────
export const db = {
    users,
    classes,
    assignments,
    submissions,
    activities,
    stats,
    gameSessions,
    enrollments,
    assignmentAttempts,
    parentNudges,
    teacherNudges,
    notifications,
    curriculumStandards,
    skills,
    classSkillMastery,
    classroomPosts,
    materials,
    dailySyntheses,
    studentTelemetry: [],
    activeTeacherHints: [] as TeacherHint[],
};

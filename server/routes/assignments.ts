import { Router } from 'express';
import { randomUUID } from 'crypto';
import { db, withTransaction, executeTransaction } from '../database.js';
import { db as memoryDb } from '../db.js';
import { isValidUuid } from '../middleware/context.js';
import { requireAuth, requireRole, type AuthRequest } from '../middleware/auth.js';
import { getTeacherDashboardAnalytics, submitAssignment, submitAssignmentAttempt } from '../controllers/assignments.js';
import { canTeacherManageAssignment, isTeacherInClass } from '../services/classroomAuth.js';
import { recordLearnerEvidence } from '../services/learningProfileService.js';
import { evaluateSubmission } from '../services/aiGradingService.js';

const router = Router();

const STUDENT_QUESTION_KEYS = new Set([
    'correctanswer', 'correctoptionindex', 'correctindex', 'correctchoice',
    'answer', 'answertext', 'studentanswer', 'answerkey', 'expectedanswer', 'expectedoptionindex',
    'iscorrect', 'correctness', 'modelanswer', 'modelsolution', 'solution',
    'explanation', 'reasoning', 'correctexplanation', 'answerexplanation',
    'solutionsteps', 'workedsolution', 'rubric', 'rubriccriteria', 'gradingrubric', 'gradingkey',
]);

function toStudentQuestion(question: any): Record<string, unknown> {
    const strip = (value: any): any => {
        if (Array.isArray(value)) return value.map(strip);
        if (!value || typeof value !== 'object') return value;
        return Object.fromEntries(
            Object.entries(value)
                .filter(([key]) => {
                    const normalized = key.toLowerCase().replace(/[_\\s-]/g, '');
                    return !STUDENT_QUESTION_KEYS.has(normalized)
                        && !normalized.includes('correct')
                        && !normalized.includes('rubric')
                        && !normalized.includes('modelanswer')
                        && !normalized.includes('modelsolution')
                        && !normalized.includes('expectedanswer')
                        && !normalized.includes('expectedoption')
                        && !normalized.includes('answerkey')
                        && !normalized.includes('explanation')
                        && !normalized.includes('reasoning')
                        && !normalized.includes('solution')
                        && !normalized.startsWith('grading');
                })
                .map(([key, nested]) => [key, strip(nested)]),
        );
    };
    return strip(question && typeof question === 'object' ? question : {}) as Record<string, unknown>;
}

// student submits a quiz-based assignment attempt
router.post('/attempt/:attemptId/submit', requireAuth, requireRole('student'), submitAssignmentAttempt);

// student submits an assignment
router.post('/:id/submit', requireAuth, requireRole('student'), submitAssignment);

// GET /analytics - Teacher Dashboard Analytics
router.get('/analytics', requireAuth, requireRole('teacher'), getTeacherDashboardAnalytics);

// GET / - Fetch all assignments (optionally filtered by ?classId=)
// SECURITY: requireAuth is mandatory — no unauthenticated fallback.
router.get('/', requireAuth, async (req: AuthRequest, res) => {
    try {
        // ── 0. Resolve identity from authenticated session ONLY ─────────────────
        // NEVER trust query params (userId, studentId) as identity — they are informational only.
        const authenticatedUserId = req.user!.id;
        const userRole = req.user!.role;

        const { classId } = req.query as { classId?: string };

        // ── 1. Student path: return only assignments the student is enrolled in ─
        if (userRole === 'student') {
            let query = `
                SELECT a.*, c.name as class_name, t.name as teacher_name,
                       s.status as student_submission_status,
                       aa.id as attempt_id,
                       COALESCE(aa.status, s.status, 'not_started') as attempt_status,
                       COALESCE(aa.score, s.score) as score
                FROM assignments a
                JOIN enrollments e ON a.class_id = e.class_id
                    AND e.student_id = ? AND e.status = 'active'
                LEFT JOIN classes c ON a.class_id = c.id
                LEFT JOIN users t ON a.teacher_id = t.id
                LEFT JOIN submissions s ON a.id = s.assignment_id AND s.student_id = ?
                LEFT JOIN assignment_attempts aa ON a.id = aa.assignment_id AND aa.student_id = ?
                WHERE a.status = 'published'
            `;
            const dbParams: any[] = [authenticatedUserId, authenticatedUserId, authenticatedUserId];

            if (classId) {
                query += ` AND a.class_id = ?`;
                dbParams.push(classId);
            }

            query += ` ORDER BY a.created_at DESC`;

            const rawStream = await db.all(query, ...dbParams);
            console.log('[GET /api/assignments student]', { userRole, userId: authenticatedUserId, classId, count: (rawStream || []).length });

            const stream = (rawStream || []).map((row: any) => {
                let parsedQuestions: any[] = [];
                try {
                    if (row.questions) {
                        parsedQuestions = typeof row.questions === 'string' ? JSON.parse(row.questions) : (row.questions || []);
                    }
                } catch (e) {
                    console.error('Failed to parse questions for assignment', row.id, e);
                }

                // The student response omits assignment-wide rubrics and all grading keys.
                // Demo scenarios remain explicit and are not used for real accounts.
                const safeRow = (req.user as any)?.isDemo === true ? row : toStudentQuestion(row);
                return {
                    ...safeRow,
                    questions: (req.user as any)?.isDemo === true ? parsedQuestions : parsedQuestions.map(toStudentQuestion),
                    revision: Number(row.revision ?? 1),
                    updatedAt: row.updated_at || row.created_at || new Date().toISOString(),
                };
            });

            return res.status(200).json({ success: true, data: stream });
        }

        // ── 2. Teacher / Admin path ─────────────────────────────────────────────
        // SECURITY: only return assignments that belong to this teacher.
        //   - teacher_id = authenticatedUserId  (directly owned)
        //   - OR class_id is in the teacher's own classes (co-teacher scenario)
        // We do NOT include `OR teacher_id IS NULL` because NULL-owner rows are library
        // templates — they are only visible through the library catalog endpoint, not here.
        // We do NOT fall back to returning all rows.
        let rows: any[];

        if (classId) {
            // Scoped query: teacher must be in the class to filter by classId.
            const teacherIsInClass = await isTeacherInClass(authenticatedUserId, classId);
            if (!teacherIsInClass) {
                console.warn('[GET /api/assignments] classId filter rejected — teacher not in class', { userId: authenticatedUserId, classId });
                return res.status(403).json({ success: false, error: 'FORBIDDEN', message: 'You are not authorized to view assignments for this class.' });
            }
            rows = await db.all(
                `SELECT * FROM assignments WHERE class_id = ? ORDER BY created_at DESC`,
                classId
            );
        } else {
            rows = await db.all(`
                SELECT * FROM assignments
                WHERE teacher_id = ?
                   OR class_id IN (
                       SELECT id FROM classes WHERE teacher_id = ?
                       UNION
                       SELECT e.class_id FROM enrollments e
                           JOIN users u ON e.student_id = u.id
                           WHERE u.role = 'teacher' AND e.student_id = ? AND e.status = 'active'
                   )
                ORDER BY created_at DESC
            `, authenticatedUserId, authenticatedUserId, authenticatedUserId);
        }

        const assignments = rows.map(row => {
            let parsedQuestions: any[] = [];
            try {
                if (row.questions) {
                    parsedQuestions = typeof row.questions === 'string' ? JSON.parse(row.questions) : (row.questions || []);
                }
            } catch (e) {
                console.error('Failed to parse questions for assignment', row.id, e);
            }
            return {
                ...row,
                questions: parsedQuestions,
                revision: Number(row.revision ?? 1),
                status: (row.status === 'published' || row.status === 'draft') ? row.status : 'draft',
                updatedAt: row.updated_at || row.created_at || new Date().toISOString(),
            };
        });
        console.log('[GET /api/assignments teacher]', { userId: authenticatedUserId, classId, count: assignments.length });
        res.status(200).json({ success: true, data: assignments });
    } catch (error: any) {
        console.error('[DB] Error fetching assignments:', error);
        res.status(500).json({ success: false, error: 'Internal server error fetching assignments' });
    }
});

// GET /:id/results - Fetch assignment results for teacher
router.get('/:id/results', requireAuth, async (req: AuthRequest, res) => {
    try {
        const { id } = req.params;
        const authenticatedUserId = req.user?.id;
        if (!authenticatedUserId) {
            return res.status(401).json({ success: false, error: 'Authentication required' });
        }

        let assignment: any = await db.get(`SELECT a.*, c.name as class_name FROM assignments a LEFT JOIN classes c ON a.class_id = c.id WHERE a.id = ?`, id);
        if (!assignment) {
            const memAssignment = (memoryDb as any).assignments?.find((a: any) => a.id === id);
            if (!memAssignment) {
                return res.status(404).json({ success: false, error: 'Assignment not found' });
            }
            const memClass = (memoryDb as any).classes?.find((c: any) => c.id === memAssignment.classroomId);
            assignment = {
                id: memAssignment.id,
                title: memAssignment.title,
                class_name: memClass?.name || 'Unknown Class',
                due_date: memAssignment.dueDate,
                teacher_id: memAssignment.teacherId
            };
        }

        const canManage = await canTeacherManageAssignment(authenticatedUserId, assignment);
        if (!canManage) {
            return res.status(403).json({
                success: false,
                error: 'FORBIDDEN',
                message: "Forbidden: You do not have permission to view another teacher's assignment results."
            });
        }

        let submissions: any[] = [];
        try {
            submissions = await db.all(`
                SELECT s.*, u.name as student_name 
                FROM submissions s 
                LEFT JOIN users u ON s.student_id = u.id 
                WHERE s.assignment_id = ?
            `, id);
        } catch {
            submissions = [];
        }

        const studentScores = (submissions || []).map((sub: any) => ({
            studentId: sub.student_id,
            studentName: sub.student_name || 'Student',
            status: sub.status || 'submitted',
            score: sub.score ?? null,
            updatedAt: sub.updated_at || sub.created_at || new Date().toISOString()
        }));

        res.status(200).json({
            success: true,
            assignment: {
                id: assignment.id,
                title: assignment.title,
                className: assignment.class_name || 'Class',
                dueDate: assignment.due_date || assignment.dueDate || new Date().toISOString()
            },
            studentScores,
            students: studentScores,
            weakTopics: []
        });
    } catch (error: any) {
        console.error('[DB] Error fetching assignment results:', error);
        res.status(500).json({ success: false, error: 'Internal server error fetching assignment results' });
    }
});

// ─── GET /catalog — Authoritative Library Catalog ────────────────────────────
// Accessible to any authenticated user (teacher, student, parent).
// Serves canonical curated assignments, templates, and video resources.
// Student library submissions always resolve the template on the server. The
// browser sends only answers, never a question set or grading key.
router.post('/catalog/:id/submit', requireAuth, requireRole('student'), async (req: AuthRequest, res) => {
    try {
        const catalogItem = LIBRARY_CATALOG[req.params.id];
        const answers = req.body?.answers;
        const clientSubmissionId = req.body?.submissionId;
        if (!catalogItem || !Array.isArray(answers) || typeof clientSubmissionId !== 'string' || !clientSubmissionId.trim()) {
            return res.status(400).json({ error: 'A valid template, submissionId and answers array are required' });
        }
        if (
            answers.length > 100 ||
            answers.some((answer: any) => !answer || typeof answer.questionId !== 'string' || !answer.questionId.trim()) ||
            new Set(answers.map((answer: any) => answer.questionId)).size !== answers.length
        ) {
            return res.status(400).json({ error: 'Answers must contain unique, valid question IDs' });
        }
        if (clientSubmissionId.trim().length > 100 || !/^[a-zA-Z0-9_-]+$/.test(clientSubmissionId.trim())) {
            return res.status(400).json({ error: 'Invalid submission identifier' });
        }

        const attemptId = `library-${req.user!.id}-${req.params.id}-${clientSubmissionId.trim()}`;
        const existing = await db.get(
            `SELECT * FROM practice_attempts WHERE id = ? AND student_id = ?`,
            attemptId, req.user!.id,
        ) as any;
        if (existing?.status === 'submitted' || existing?.status === 'needs_review') {
            const awaitingReview = existing.percentage === null || existing.percentage === undefined;
            return res.json({
                submissionId: existing.submission_id,
                score: existing.score,
                correctCount: Number(existing.objective_correct ?? existing.score ?? 0),
                objectiveTotal: Number(existing.objective_total ?? existing.total_questions ?? 0),
                totalQuestions: existing.total_questions,
                percentage: awaitingReview ? null : existing.percentage,
                earnedXP: Number(existing.earned_xp || 0),
                awaitingReview,
                status: awaitingReview ? 'awaiting_review' : 'submitted',
                idempotent: true,
            });
        }

        const questions = catalogItem.questions;
        const answerMap = new Map(answers.map((answer: any) => [answer.questionId, answer.value]));
        const unknownQuestion = answers.some((answer: any) => !questions.some(question => question.id === answer.questionId));
        if (unknownQuestion || answers.length > questions.length) {
            return res.status(400).json({ error: 'Unknown or duplicate question submitted' });
        }

        for (const question of questions) {
            const value = answerMap.get(question.id);
            if (value === undefined || value === null || value === '') continue;
            if ((question.type === 'mcq' || question.type === 'interactive') &&
                typeof value !== 'string' && (!Number.isInteger(value) || Number(value) < 0 || Number(value) >= question.options.length)) {
                return res.status(400).json({ error: 'Invalid option value' });
            }
        }

        await db.run(
            `INSERT INTO practice_attempts (id, student_id, topic, questions, status)
             VALUES (?, ?, ?, ?, 'open') ON CONFLICT (id, student_id) DO NOTHING`,
            attemptId, req.user!.id, catalogItem.title, JSON.stringify(questions),
        );
        const submissionId = randomUUID();
        const isObjective = (question: any) =>
            ['mcq', 'interactive', 'multiple_choice', 'multiple-choice'].includes(String(question.type || '').toLowerCase()) ||
            (Array.isArray(question.options) && question.options.length > 0);

        const results = await Promise.all(questions.map(async (question: any) => {
            const value = answerMap.get(question.id);
            if (isObjective(question)) {
                const options: string[] = Array.isArray(question.options) ? question.options.map(String) : [];
                let expected = Number.isInteger(question.correctOptionIndex)
                    ? Number(question.correctOptionIndex)
                    : (Number.isInteger(question.correctIndex) ? Number(question.correctIndex) : -1);
                if ((expected < 0 || expected >= options.length) && question.correctAnswer !== undefined) {
                    expected = options.findIndex(option => option === String(question.correctAnswer));
                }
                if (expected < 0 || expected >= options.length) {
                    return {
                        question, value, kind: 'objective' as const, outcome: 'needs_review' as const,
                        points: 0, confidenceClass: 'low' as const, gradingSource: 'system' as const,
                        feedback: 'This question is awaiting review because a valid answer key is not configured.',
                    };
                }
                const hasAnswer = value !== undefined && value !== null && String(value).trim() !== '';
                const correct = hasAnswer && (value === expected || value === options[expected]);
                return {
                    question, value, kind: 'objective' as const,
                    outcome: correct ? 'correct' as const : 'incorrect' as const,
                    points: correct ? 100 : 0,
                    confidenceClass: 'high' as const, gradingSource: 'system' as const,
                    feedback: hasAnswer ? (correct ? 'Correct answer.' : 'Review this concept and try a similar question.')
                        : 'No answer was submitted for this question.',
                };
            }

            const answerText = String(value ?? '').trim();
            if (!answerText) {
                return {
                    question, value, kind: 'open_ended' as const, outcome: 'incorrect' as const,
                    points: 0, confidenceClass: 'high' as const, gradingSource: 'system' as const,
                    feedback: 'No response was submitted for this question.',
                };
            }

            const rubric = String(question.rubric || question.rubricCriteria || '').trim();
            const hasRubric = rubric.length >= 20 &&
                !/^no rubric provided\.?$/i.test(rubric) &&
                !['n/a', 'none', 'no rubric', 'not provided'].includes(rubric.toLowerCase());
            if (!hasRubric) {
                return {
                    question, value, kind: 'open_ended' as const, outcome: 'needs_review' as const,
                    points: 0, confidenceClass: 'low' as const, gradingSource: 'ai' as const,
                    feedback: 'This response is awaiting review because a usable grading rubric was not provided.',
                };
            }

            const expectedAnswer = question.modelAnswer || question.correctAnswer;
            const hasProvider = Boolean(process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY);
            if (!hasProvider) {
                return {
                    question, value, kind: 'open_ended' as const, outcome: 'needs_review' as const,
                    points: 0, confidenceClass: 'low' as const, gradingSource: 'ai' as const,
                    feedback: 'A grading provider is unavailable, so Elora has not assigned a numeric score.',
                };
            }

            try {
                const graded = await evaluateSubmission(rubric, answerText, false, {
                    id: String(question.id),
                    text: question.text || question.prompt || question.questionText,
                    rubric,
                    modelAnswer: expectedAnswer,
                    correctAnswer: question.correctAnswer,
                    maxPoints: 100,
                    conceptId: question.conceptId || catalogItem.subject || catalogItem.title,
                    topicTag: catalogItem.subject || catalogItem.title,
                });
                const confidence = Number(graded.confidence_score);
                const grade = graded.score === null || graded.score === undefined ? null : Number(graded.score);
                if (graded.needs_review === true || !Number.isFinite(confidence) || confidence < 70 || grade === null || !Number.isFinite(grade)) {
                    return {
                        question, value, kind: 'open_ended' as const, outcome: 'needs_review' as const,
                        points: 0, confidenceClass: 'low' as const, gradingSource: 'ai' as const,
                        feedback: graded.ai_feedback || 'Elora could not grade this response confidently. It is awaiting review.',
                    };
                }
                const points = Math.max(0, Math.min(100, grade));
                const outcome = ['correct', 'partial', 'incorrect'].includes(String(graded.outcome))
                    ? String(graded.outcome) as 'correct' | 'partial' | 'incorrect'
                    : (points >= 80 ? 'correct' as const : points > 0 ? 'partial' as const : 'incorrect' as const);
                return {
                    question, value, kind: 'open_ended' as const, outcome, points,
                    confidenceClass: confidence >= 85 ? 'high' as const : 'medium' as const,
                    gradingSource: 'ai' as const,
                    feedback: String(graded.ai_feedback || 'Your answer was assessed against the rubric.'),
                };
            } catch (gradingError) {
                console.error('[Library assessment] Open-ended grading requires review:', gradingError);
                return {
                    question, value, kind: 'open_ended' as const, outcome: 'needs_review' as const,
                    points: 0, confidenceClass: 'low' as const, gradingSource: 'ai' as const,
                    feedback: 'Automated grading was unavailable. This response is awaiting review.',
                };
            }
        }));

        const objectiveResults = results.filter(result => result.kind === 'objective');
        const objectiveCorrect = objectiveResults.filter(result => result.outcome === 'correct').length;
        const awaitingReview = results.some(result => result.outcome === 'needs_review');
        const totalPoints = results.reduce((sum, result) => sum + result.points, 0);
        const percentage = awaitingReview || questions.length === 0
            ? null
            : Math.round(totalPoints / (questions.length * 100) * 100);
        const baseXP = Number(catalogItem.reward_xp || 100);
        const earnedXP = percentage === null ? 0 : Math.round(baseXP * percentage / 100);
        const scoreForStorage = Math.round(objectiveCorrect + results
            .filter(result => result.kind === 'open_ended' && result.outcome !== 'needs_review')
            .reduce((sum, result) => sum + result.points / 100, 0));
        await executeTransaction(async () => {
            // A pending-review result is persisted as an attempt, not a scored grade.
            if (!awaitingReview && percentage !== null) {
                await db.run(
                    `INSERT INTO assessment_submissions (id, student_id, topic, score, total_questions)
                     VALUES (?, ?, ?, ?, ?)`,
                    submissionId, req.user!.id, catalogItem.title, scoreForStorage, questions.length,
                );
            }
            const updateResult = await db.run(
                `UPDATE practice_attempts
                 SET status = ?, answers = ?, score = ?, total_questions = ?, percentage = ?,
                     submission_id = ?, objective_correct = ?, objective_total = ?, earned_xp = ?,
                     submitted_at = CURRENT_TIMESTAMP
                 WHERE id = ? AND student_id = ? AND status = 'open'`,
                awaitingReview ? 'needs_review' : 'submitted',
                JSON.stringify(answers),
                scoreForStorage, questions.length, percentage, submissionId,
                objectiveCorrect, objectiveResults.length, earnedXP,
                attemptId, req.user!.id,
            );
            if (updateResult?.changes === 0 || updateResult?.rowCount === 0) {
                throw new Error('Assessment attempt was already submitted. Retry to retrieve its saved result.');
            }
            for (const result of results) {
                // Pending-review and unanswered responses do not become mastery evidence.
                if (result.outcome === 'needs_review' ||
                    result.value === undefined || result.value === null ||
                    String(result.value).trim() === '') continue;
                await recordLearnerEvidence({
                    studentId: req.user!.id,
                    assignmentId: req.params.id,
                    questionId: result.question.id,
                    attemptId,
                    conceptId: result.question.conceptId || catalogItem.subject || catalogItem.title,
                    outcome: result.outcome,
                    awardedPoints: result.points,
                    maxPoints: 100,
                    sourceType: result.kind === 'open_ended' ? 'open_ended_rubric' : 'library',
                    gradingSource: result.gradingSource,
                    confidenceClass: result.confidenceClass,
                    feedback: result.feedback || null,
                });
            }
            if (earnedXP > 0) {
                await db.run(
                    `UPDATE users SET total_xp = COALESCE(total_xp, 0) + ? WHERE id = ?`,
                    earnedXP,
                    req.user!.id,
                );
            }
        });
        return res.status(201).json({
            submissionId,
            score: scoreForStorage,
            correctCount: objectiveCorrect,
            objectiveTotal: objectiveResults.length,
            totalQuestions: questions.length,
            percentage,
            earnedXP,
            awaitingReview,
            status: awaitingReview ? 'awaiting_review' : 'submitted',
        });
    } catch (error: any) {
        const message = String(error?.message || error || '');
        if (message.includes('Assessment attempt was already submitted')) {
            try {
                // Concurrent retries can both pass the initial read. Once one wins
                // the conditional update, the other returns the committed result
                // instead of a spurious 500 or a second reward.
                const attemptId = `library-${req.user!.id}-${req.params.id}-${String(req.body?.submissionId || '').trim()}`;
                const existing = await db.get(
                    `SELECT * FROM practice_attempts WHERE id = ? AND student_id = ?`,
                    attemptId, req.user!.id,
                ) as any;
                if (existing && ['submitted', 'needs_review'].includes(existing.status)) {
                    const awaitingReview = existing.percentage === null || existing.percentage === undefined;
                    return res.status(200).json({
                        submissionId: existing.submission_id,
                        score: existing.score,
                        correctCount: Number(existing.objective_correct ?? existing.score ?? 0),
                        objectiveTotal: Number(existing.objective_total ?? existing.total_questions ?? 0),
                        totalQuestions: existing.total_questions,
                        percentage: awaitingReview ? null : existing.percentage,
                        earnedXP: Number(existing.earned_xp || 0),
                        awaitingReview,
                        status: awaitingReview ? 'awaiting_review' : 'submitted',
                        idempotent: true,
                    });
                }
            } catch (readError) {
                console.error('[Library assessment] Failed to load concurrent submission result:', readError);
            }
        }
        console.error('[POST /api/assignments/catalog/:id/submit] Error:', error);
        return res.status(500).json({ error: 'Unable to submit library assessment' });
    }
});

router.get('/catalog', requireAuth, async (req: AuthRequest, res) => {
    try {
        const catalogItems = Object.entries(LIBRARY_CATALOG).map(([id, item]) => ({
            id,
            title: item.title,
            description: item.description,
            type: 'assignment' as const,
            format: item.format || 'objective',
            role: item.role || 'student',
            channel: 'Elora Curriculum',
            category: item.subject ? item.subject.toLowerCase() : 'curriculum',
            tags: [item.subject || 'General', item.difficulty || 'Foundational'],
            yt_id: '',
            difficulty: item.difficulty || 'Foundational',
            xp: item.reward_xp || 100,
            questions: req.user?.role === 'teacher'
                ? item.questions || []
                : (item.questions || []).map(toStudentQuestion),
        }));

        const videoResources = [
            { id: 'res-series-1', title: 'But what is a neural network? | Chapter 1, Deep learning', channel: '3Blue1Brown', category: 'advanced', tags: ['Math', 'Computer Science', 'AI'], yt_id: 'aircAruvnKk', type: 'video' as const, series: { title: 'Deep Learning', part: 1, totalParts: 4, nextVideoId: 'IHZwWFHWa-w' } },
            { id: 'res-series-2', title: 'Gradient descent, how neural networks learn | Chapter 2', channel: '3Blue1Brown', category: 'advanced', tags: ['Math', 'Computer Science', 'AI'], yt_id: 'IHZwWFHWa-w', type: 'video' as const, series: { title: 'Deep Learning', part: 2, totalParts: 4, nextVideoId: 'Ilg3gGewQ5U' } },
            { id: 'res-series-3', title: 'What is backpropagation really doing? | Chapter 3', channel: '3Blue1Brown', category: 'advanced', tags: ['Math', 'Computer Science', 'AI'], yt_id: 'Ilg3gGewQ5U', type: 'video' as const, series: { title: 'Deep Learning', part: 3, totalParts: 4, nextVideoId: 'tIeHLnjs5U8' } },
            { id: 'res-series-4', title: 'Backpropagation calculus | Chapter 4', channel: '3Blue1Brown', category: 'advanced', tags: ['Math', 'Computer Science', 'AI'], yt_id: 'tIeHLnjs5U8', type: 'video' as const, series: { title: 'Deep Learning', part: 4, totalParts: 4, nextVideoId: null } },
            { id: 'res-2', title: "Math's Fatal Flaw", channel: 'Veritasium', category: 'enrichment', tags: ['Math', 'Logic'], yt_id: 'HeQX2HjkcNo', type: 'video' as const },
            { id: 'res-3', title: "Newton's Laws: Crash Course Physics #5", channel: 'CrashCourse', category: 'remediation', tags: ['Physics', 'Science'], yt_id: 'kKKM8Y-u7ds', type: 'video' as const },
            { id: 'res-4', title: 'The Immune System Explained I – Bacteria Infection', channel: 'Kurzgesagt', category: 'foundational', tags: ['Biology', 'Health'], yt_id: 'lXfEK8G8CUI', type: 'video' as const },
            { id: 'res-5', title: 'Ecology: Crash Course History of Science #38', channel: 'CrashCourse', category: 'remediation', tags: ['Ecology', 'Science', 'History'], yt_id: 'Yvt0_U5x1gQ', type: 'video' as const }
        ];

        return res.status(200).json({
            success: true,
            data: [...catalogItems, ...videoResources]
        });


    } catch (err: any) {
        console.error('[GET /api/assignments/catalog] Error:', err);
        return res.status(500).json({ success: false, error: 'CATALOG_ERROR', message: 'Failed to load library catalog.' });
    }
});

// GET /:id - Fetch a single assignment by ID
// SECURITY: requireAuth mandatory. All reads require a valid session.
// Authorization:
//   - Draft: only the owner teacher can read it.
//   - Published: owner teacher, co-teachers of the assignment's class, or enrolled students.
router.get('/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
        const { id } = req.params;
        const authenticatedUserId = req.user!.id;
        const authenticatedUserRole = req.user!.role;

        const assignment = await db.get(
            `SELECT a.*, c.name as class_name
             FROM assignments a
             LEFT JOIN classes c ON a.class_id = c.id
             WHERE a.id = ?`,
            id
        );

        if (!assignment) {
            return res.status(404).json({ success: false, error: 'Assignment not found' });
        }

        // ── Authorization: who can read this assignment? ────────────────────────
        const isOwner = assignment.teacher_id && assignment.teacher_id === authenticatedUserId;
        const isCoTeacherInClass = assignment.class_id
            ? await isTeacherInClass(authenticatedUserId, assignment.class_id)
            : false;
        const isEnrolledStudent = authenticatedUserRole === 'student'
            ? (!assignment.class_id || !!(await db.get(
                `SELECT 1 FROM enrollments WHERE class_id = ? AND student_id = ? AND status = 'active'`,
                assignment.class_id, authenticatedUserId
              )))
            : false;

        if (assignment.status === 'draft') {
            // Draft: only the owner teacher can read.
            if (!isOwner && !isCoTeacherInClass) {
                return res.status(403).json({
                    success: false,
                    error: 'FORBIDDEN',
                    message: "Forbidden: You do not have permission to view another teacher's draft assignment.",
                });
            }
        } else {
            // Published: owner teacher, co-teachers, or enrolled students.
            const canRead = isOwner || isCoTeacherInClass || isEnrolledStudent;
            if (!canRead) {
                return res.status(403).json({
                    success: false,
                    error: 'FORBIDDEN',
                    message: 'Forbidden: You do not have permission to access this assignment.',
                });
            }
        }

        let parsedQuestions: any[] = [];
        try {
            if (assignment.questions) {
                parsedQuestions = typeof assignment.questions === 'string' ? JSON.parse(assignment.questions) : (assignment.questions || []);
            }
        } catch (e) {
            console.error('Failed to parse questions for assignment', assignment.id, e);
        }

        const result = {
            ...assignment,
            className: assignment.class_name || 'General Class',
            questions: (authenticatedUserRole === 'teacher' || (req.user as any)?.isDemo === true) ? parsedQuestions : parsedQuestions.map(toStudentQuestion),
            revision: Number(assignment.revision ?? 1),
            updatedAt: assignment.updated_at || assignment.created_at || new Date().toISOString(),
        };

        const isTrustedTeacherOrDemo = authenticatedUserRole === 'teacher' || (req.user as any)?.isDemo === true;
        const publicResult = isTrustedTeacherOrDemo ? result : toStudentQuestion(result);
        res.status(200).json({ success: true, ...publicResult, data: publicResult });
    } catch (error: any) {
        console.error('[DB] Error fetching assignment by ID:', error);
        res.status(500).json({ success: false, error: 'Internal server error fetching assignment' });
    }
});

// POST / - Create a new assignment
router.post('/', requireAuth, async (req: AuthRequest, res) => {
    console.log('[Assignment Gen] 1. Request received');
    try {
        const dueDate = req.body.dueDate || req.body.due_date || null;
        const { title, description, rubric, class_id, classId, targetClassId, classroomId, questions, reward_xp, rewardXp, reward_badge, rewardBadge, reward, assignment_mode, assignmentMode, artifact_html, artifactHtml, status } = req.body;
        const id = req.body.id || randomUUID();
        // AUTHORIZATION SOURCE OF TRUTH:
        // Teacher ID is derived strictly from the authenticated server identity (req.user).
        // Any teacher_id or teacherId supplied in request body / params is ignored.
        const authenticatedUserId = req.user?.id;
        const { normalizeUserId } = await import('../middleware/context.js');
        const finalTeacherId = normalizeUserId(authenticatedUserId);
        if (!finalTeacherId || finalTeacherId === '00000000-0000-0000-0000-000000000000') {
            return res.status(401).json({ success: false, error: 'Authentication required. Invalid teacher ID.' });
        }

        const isExplicitPublish = req.body.publish === true || req.body.status === 'published' || status === 'published';
        const finalStatus = isExplicitPublish ? 'published' : 'draft';

        const classIdToSave = class_id || classId || targetClassId || classroomId || null;
        let finalClassId: string | null = null;

        if (classIdToSave && typeof classIdToSave === 'string' && classIdToSave.trim().length > 0) {
            const rawRef = classIdToSave.trim();
            const { isTeacherInClass } = await import('../services/classroomAuth.js');
            const isAuthorized = await isTeacherInClass(finalTeacherId, rawRef);
            if (isAuthorized) {
                finalClassId = rawRef;
            } else {
                // Authoritative server-side fallback: check if rawRef is a display name
                // for a class owned by this authenticated teacher
                const matchingClasses = await db.all(`
                    SELECT id FROM classes 
                    WHERE teacher_id = ? AND LOWER(TRIM(name)) = LOWER(TRIM(?))
                `, finalTeacherId, rawRef);

                if (matchingClasses && matchingClasses.length === 1) {
                    finalClassId = matchingClasses[0].id;
                } else if (matchingClasses && matchingClasses.length > 1) {
                    return res.status(400).json({ 
                        success: false, 
                        error: 'AMBIGUOUS_CLASS_NAME', 
                        message: 'Multiple classes match that name. Please select a specific class.' 
                    });
                } else {
                    return res.status(403).json({ 
                        success: false, 
                        error: 'Forbidden: You are not authorized to create assignments in this class.' 
                    });
                }
            }
        } else if (req.body.isClassroom || req.body.requireClassId || req.body.is_classroom || req.body.require_class_id) {
            return res.status(400).json({ success: false, error: 'class_id is required for classroom assignments.' });
        }

        const finalTitle = title || 'Untitled Assignment';
        const finalDueDate = dueDate || new Date(Date.now() + 86400000).toISOString();
        const finalMode = assignment_mode || assignmentMode || 'standard';
        const finalArtifact = artifact_html || artifactHtml || null;
        
        const finalRewardXp = reward_xp ?? rewardXp ?? (reward && typeof reward.xp === 'number' ? reward.xp : 100);
        const finalRewardBadge = reward_badge ?? rewardBadge ?? (reward && typeof reward.badge === 'string' ? reward.badge : 'Scholar');
        
        console.log('[Assignment Gen] 2. Parsing questions payload');
        let parsedQuestions = questions;
        if (typeof questions === 'string') {
            try {
                parsedQuestions = JSON.parse(questions);
            } catch (e) {
                console.error('[Assignment Gen] Questions parse warning:', e);
                parsedQuestions = [];
            }
        }
        console.log('[Assignment Gen] 3. Parsed successfully');

        // Self-healing: Ensure teacher exists for foreign key constraints
        try {
            await db.prepare(`
                INSERT INTO users (id, name, email, role) 
                VALUES (?, 'Elora Teacher', ?, 'teacher')
                ON CONFLICT (id) DO NOTHING
            `).run(finalTeacherId, `teacher_${finalTeacherId}@elora.com`);
        } catch (e) {
            console.warn('[Self-Healing DB] Warning on FK record creation:', e);
        }
        
        await db.run(
            `INSERT INTO assignments (id, teacher_id, title, description, rubric, due_date, class_id, questions, reward_xp, reward_badge, status, assignment_mode, artifact_html, revision, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
            id, finalTeacherId, finalTitle, description ?? null, rubric ?? null, finalDueDate, finalClassId, typeof parsedQuestions === 'string' ? parsedQuestions : JSON.stringify(parsedQuestions || []), finalRewardXp, finalRewardBadge, finalStatus, finalMode, finalArtifact ?? null
        );

        console.info('[Assignment Created]', {
            authenticatedTeacherId: finalTeacherId,
            validatedClassId: finalClassId,
            createdAssignmentId: id,
            title: finalTitle
        });

        console.log('[Assignment Gen] 4. DB Insert successful');
        
        const newAssignment = await db.get(`SELECT * FROM assignments WHERE id = ?`, id);
        const result = {
            ...newAssignment,
            questions: parsedQuestions,
            revision: 1,
            updatedAt: newAssignment?.updated_at || newAssignment?.created_at || new Date().toISOString()
        };
        res.status(201).json({ success: true, ...result, data: result, revision: 1 });
    } catch (error: any) {
        console.error('[Assignment Gen FATAL ERROR]:', error);
        console.error('[Assignment Generation/Insert Error]:', error);
        console.error("[DB INSERT ERROR] Failed to create assignment:", error);
        res.status(500).json({ success: false, error: "Failed to create assignment", details: error instanceof Error ? error.message : "Unknown DB Error" });
    }
});

// PUT /:id - Update an existing assignment with optimistic concurrency control
router.put('/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
        const { id } = req.params;
        const {
            title,
            description,
            rubric,
            due_date,
            dueDate,
            questions,
            artifact_html,
            artifactHtml,
            assignment_mode,
            assignmentMode,
            status,
            expectedRevision,
            expected_revision,
            class_id,
            classId,
            targetClassId,
            classroomId,
            reward_xp,
            rewardXp,
            reward_badge,
            rewardBadge,
            reward,
        } = req.body;

        // AUTHORIZATION SOURCE OF TRUTH:
        // Teacher ID is derived strictly from the authenticated server identity (req.user).
        // Any teacher_id or teacherId supplied in request body / params is ignored.
        const authenticatedUserId = req.user?.id;
        if (!authenticatedUserId) {
            return res.status(401).json({ success: false, error: 'Authentication required. Missing teacher ID.' });
        }
        const finalTeacherId = authenticatedUserId;

        const effectiveDueDate = due_date || dueDate;
        const effectiveArtifactHtml = artifact_html ?? artifactHtml;
        const effectiveAssignmentMode = assignment_mode || assignmentMode;
        const effectiveStatus = (status === 'draft' || status === 'published') ? status : null;
        const reqRevision = expectedRevision !== undefined ? expectedRevision : expected_revision;

        const classIdToSave = class_id || classId || targetClassId || classroomId;
        const effectiveClassId = (classIdToSave !== undefined && classIdToSave !== null && typeof classIdToSave === 'string' && classIdToSave.trim().length > 0)
            ? classIdToSave.trim()
            : null;

        const finalRewardXp = reward_xp ?? rewardXp ?? (reward && typeof reward.xp === 'number' ? reward.xp : null);
        const finalRewardBadge = reward_badge ?? rewardBadge ?? (reward && typeof reward.badge === 'string' ? reward.badge : null);

        // 1. Pre-check assignment existence & teacher authorization
        const existing = await db.get(`SELECT id, revision, updated_at, created_at, teacher_id, class_id, title FROM assignments WHERE id = ?`, id);
        if (!existing) {
            return res.status(404).json({ success: false, error: 'Assignment not found' });
        }

        const canManage = await canTeacherManageAssignment(finalTeacherId, existing);
        if (!canManage) {
            return res.status(403).json({
                success: false,
                error: 'FORBIDDEN',
                message: 'Forbidden: You do not have permission to modify another teacher\'s assignment.'
            });
        }

        // 2. Enforce expectedRevision requirement (No public force bypass allowed)
        if (
            reqRevision === undefined ||
            reqRevision === null ||
            typeof Number(reqRevision) !== 'number' ||
            isNaN(Number(reqRevision)) ||
            Number(reqRevision) < 1
        ) {
            return res.status(400).json({
                success: false,
                error: 'BAD_REQUEST',
                message: 'expectedRevision is required for optimistic concurrency control.'
            });
        }
        const clientRevision = Number(reqRevision);

        const currentServerRevision = Number(existing.revision ?? 1);

        // Pre-check revision conflict (early rejection optimization before DB lock)
        if (clientRevision !== currentServerRevision) {
            return res.status(409).json({
                success: false,
                error: 'CONFLICT',
                code: 'VERSION_CONFLICT',
                message: `Assignment update conflict: client expected revision ${clientRevision}, but current server revision is ${currentServerRevision}.`,
                conflict: {
                    id,
                    clientRevision,
                    currentServerRevision,
                    currentServerUpdatedAt: existing.updated_at || existing.created_at || new Date().toISOString()
                }
            });
        }

        // Self-healing: Ensure teacher and class exist for foreign key constraints
        try {
            await db.prepare(`
                INSERT INTO users (id, name, email, role) 
                VALUES (?, 'Elora Teacher', ?, 'teacher')
                ON CONFLICT (id) DO NOTHING
            `).run(finalTeacherId, `teacher_${finalTeacherId}@elora.com`);

            if (effectiveClassId) {
                await db.prepare(`
                    INSERT INTO classes (id, teacher_id, name, join_code) 
                    VALUES (?, ?, 'Target Class', ?)
                    ON CONFLICT (id) DO NOTHING
                `).run(effectiveClassId, finalTeacherId, `JC_${effectiveClassId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || 'CLASS'}`);
            }
        } catch (e) {
            console.warn('[Self-Healing DB] Warning on FK record creation:', e);
        }

        // 3. Format questions & rubric JSON
        let formattedQuestions: string | null = null;
        if (questions !== undefined) {
            formattedQuestions = typeof questions === 'string' ? questions : JSON.stringify(questions);
        }

        let formattedRubric: string | null = null;
        if (rubric !== undefined) {
            formattedRubric = typeof rubric === 'object' ? JSON.stringify(rubric) : rubric;
        }

        // 4. Atomic conditional update at query level:
        // Database update itself is the sole concurrency authority.
        const updateResult = await db.run(`
            UPDATE assignments
            SET title = COALESCE(?, title),
                description = COALESCE(?, description),
                status = COALESCE(?, status),
                rubric = COALESCE(?, rubric),
                due_date = COALESCE(?, due_date),
                questions = COALESCE(?, questions),
                artifact_html = COALESCE(?, artifact_html),
                assignment_mode = COALESCE(?, assignment_mode),
                class_id = COALESCE(?, class_id),
                reward_xp = COALESCE(?, reward_xp),
                reward_badge = COALESCE(?, reward_badge),
                teacher_id = COALESCE(teacher_id, ?),
                revision = COALESCE(revision, 1) + 1,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND (revision = ? OR (revision IS NULL AND ? = 1))
        `,
            title !== undefined ? title : null,
            description !== undefined ? description : null,
            effectiveStatus,
            formattedRubric,
            effectiveDueDate || null,
            formattedQuestions,
            effectiveArtifactHtml !== undefined ? effectiveArtifactHtml : null,
            effectiveAssignmentMode || null,
            effectiveClassId,
            finalRewardXp,
            finalRewardBadge,
            finalTeacherId,
            id,
            clientRevision,
            clientRevision
        );

        // 5. Verify affected-row semantics: If changes === 0, race condition or auth error occurred
        if (!updateResult || (typeof updateResult.changes === 'number' && updateResult.changes === 0)) {
            const refreshed = await db.get(`SELECT id, teacher_id, class_id, revision, updated_at, created_at FROM assignments WHERE id = ?`, id);
            if (!refreshed) {
                return res.status(404).json({ success: false, error: 'Assignment not found' });
            }
            const canManageRefreshed = await canTeacherManageAssignment(finalTeacherId, refreshed);
            if (!canManageRefreshed) {
                return res.status(403).json({
                    success: false,
                    error: 'FORBIDDEN',
                    message: 'Forbidden: You do not have permission to modify another teacher\'s assignment.'
                });
            }
            const latestRev = Number(refreshed.revision ?? (currentServerRevision + 1));
            return res.status(409).json({
                success: false,
                error: 'CONFLICT',
                code: 'VERSION_CONFLICT',
                message: `Assignment update conflict: concurrency collision. Server revision is now ${latestRev}.`,
                conflict: {
                    id,
                    clientRevision,
                    currentServerRevision: latestRev,
                    currentServerUpdatedAt: refreshed.updated_at || refreshed.created_at || new Date().toISOString()
                }
            });
        }

        const updatedAssignment = await db.get(`SELECT * FROM assignments WHERE id = ?`, id);
        let parsedQuestions = [];
        try {
            if (updatedAssignment?.questions) {
                parsedQuestions = typeof updatedAssignment.questions === 'string' ? JSON.parse(updatedAssignment.questions) : updatedAssignment.questions;
            }
        } catch {
            parsedQuestions = [];
        }

        const resultData = {
            ...updatedAssignment,
            questions: parsedQuestions,
            revision: Number(updatedAssignment?.revision ?? (currentServerRevision + 1)),
            updatedAt: updatedAssignment?.updated_at || new Date().toISOString(),
        };

        res.status(200).json({
            success: true,
            ...resultData,
            data: resultData,
            revision: resultData.revision
        });
    } catch (error: any) {
        console.error('[DB] Error updating assignment:', error);
        res.status(500).json({
            success: false,
            error: error instanceof Error ? error.message : 'Internal server error updating assignment',
            details: error instanceof Error ? error.stack || error.message : String(error)
        });
    }
});

async function safeRun(query: string, ...params: any[]) {
    try {
        await db.run(query, ...params);
    } catch (err: any) {
        const msg = err?.message || String(err);
        if (msg.includes('no such table') || msg.includes('does not exist') || msg.includes('no such column')) {
            return;
        }
        throw err;
    }
}

// Helper to safely cascade-delete all related records across both SQLite and Postgres
async function cascadeDeleteAssignmentRecords(id: string, teacherId?: string) {
    // 1. Unlink game sessions (preserves student game play history while avoiding FK constraints)
    await safeRun(`UPDATE game_sessions SET assignment_id = NULL WHERE assignment_id = ?`, id);
    // 2. Cascade delete submission answers for submissions linked to this assignment (if table exists)
    await safeRun(`DELETE FROM submission_answers WHERE submission_id IN (SELECT id FROM submissions WHERE assignment_id = ?)`, id);
    // 3. Delete submissions (if table exists)
    await safeRun(`DELETE FROM submissions WHERE assignment_id = ?`, id);
    // 4. Delete student attempts (if table exists)
    await safeRun(`DELETE FROM assignment_attempts WHERE assignment_id = ?`, id);
    // 5. Delete task-objective junctions (if table exists)
    await safeRun(`DELETE FROM assignment_task_objectives WHERE assignment_id = ?`, id);
    // 6. Delete tasks (if table exists)
    await safeRun(`DELETE FROM assignment_tasks WHERE assignment_id = ?`, id);
    // 7. Delete objectives (if table exists)
    await safeRun(`DELETE FROM assignment_objectives WHERE assignment_id = ?`, id);
    // 8. Delete attachments (if table exists)
    await safeRun(`DELETE FROM assignment_attachments WHERE assignment_id = ?`, id);
    // 9. Delete assignment record itself (authoritatively restricted by teacher_id when provided)
    if (teacherId) {
        return await db.run(`DELETE FROM assignments WHERE id = ? AND (teacher_id = ? OR teacher_id IS NULL)`, id, teacherId);
    }
    return await db.run(`DELETE FROM assignments WHERE id = ?`, id);
}

// POST /bulk-delete - Delete multiple assignments (strictly enforces ownership atomically)
router.post('/bulk-delete', requireAuth, requireRole('teacher'), async (req: AuthRequest, res) => {
    try {
        const { ids } = req.body;
        if (!Array.isArray(ids) || ids.length === 0) {
            return res.status(400).json({
                success: false,
                error: 'BAD_REQUEST',
                message: 'ids array is required and must not be empty'
            });
        }
        const authenticatedUserId = req.user?.id;
        if (!authenticatedUserId) {
            return res.status(401).json({
                success: false,
                error: 'UNAUTHORIZED',
                message: 'Authentication required. Missing teacher ID.'
            });
        }
        const finalTeacherId = authenticatedUserId;

        const uniqueIds = Array.from(new Set(ids.filter(id => typeof id === 'string' && id.trim()).map(id => id.trim())));
        const deletedIds: string[] = [];
        const failedIds: string[] = [];
        const errors: Array<{ id: string; error: string; message: string }> = [];
        const toDeleteIds: string[] = [];

        for (const id of uniqueIds) {
            const existing = await db.get(`SELECT id, teacher_id, class_id FROM assignments WHERE id = ?`, id);
            if (!existing) {
                // If not found, it is already deleted or never existed. Count as removed so UI stays clean.
                deletedIds.push(id);
                continue;
            }
            const canManage = await canTeacherManageAssignment(finalTeacherId, existing);
            if (!canManage) {
                failedIds.push(id);
                errors.push({
                    id,
                    error: 'FORBIDDEN',
                    message: "Forbidden: You do not have permission to delete another teacher's assignment."
                });
            } else {
                toDeleteIds.push(id);
            }
        }

        if (toDeleteIds.length > 0) {
            await withTransaction(async () => {
                for (const id of toDeleteIds) {
                    await cascadeDeleteAssignmentRecords(id);
                }
            });
            // Authoritative verification: ensure each row was truly deleted
            for (const id of toDeleteIds) {
                const stillExists = await db.get(`SELECT id FROM assignments WHERE id = ?`, id);
                if (!stillExists) {
                    deletedIds.push(id);
                } else {
                    failedIds.push(id);
                    errors.push({
                        id,
                        error: 'DELETE_FAILED',
                        message: 'Database failed to delete assignment record'
                    });
                }
            }
        }

        return res.status(200).json({
            success: true,
            message: `Successfully processed deletion for ${deletedIds.length} assignment(s)`,
            deletedCount: deletedIds.length,
            deletedIds,
            failedIds,
            errors: errors.length > 0 ? errors : undefined
        });
    } catch (error: any) {
        console.error('[DB] Error bulk deleting assignments:', error);
        return res.status(500).json({
            success: false,
            error: 'DATABASE_ERROR',
            message: error instanceof Error ? error.message : 'Internal server error bulk deleting assignments',
            details: error instanceof Error ? error.stack || error.message : String(error)
        });
    }
});

// DELETE /:id - Delete an assignment by ID (strictly enforces ownership)
router.delete('/:id', requireAuth, requireRole('teacher'), async (req: AuthRequest, res) => {
    try {
        const rawId = req.params.id;
        const id = decodeURIComponent(rawId || '').trim();
        const authenticatedUserId = req.user?.id;
        if (!authenticatedUserId) {
            return res.status(401).json({
                success: false,
                error: 'UNAUTHORIZED',
                message: 'Authentication required. Missing teacher ID.'
            });
        }
        const finalTeacherId = authenticatedUserId;

        const existing = await db.get(`SELECT id, teacher_id, class_id FROM assignments WHERE id = ?`, id);
        if (!existing) {
            return res.status(404).json({
                success: false,
                error: 'NOT_FOUND',
                message: 'Assignment not found or already deleted',
                alreadyDeleted: true,
                id
            });
        }

        const isMember = existing.class_id ? await isTeacherInClass(finalTeacherId, existing.class_id) : false;
        const canManage = await canTeacherManageAssignment(finalTeacherId, existing);

        console.info('[Assignment Delete] Authorization decision', {
            endpoint: `DELETE /api/assignments/${id}`,
            authenticatedTeacherId: finalTeacherId,
            actualAssignmentTeacherId: existing.teacher_id,
            actualAssignmentClassId: existing.class_id,
            classroomMembership: isMember,
            authorizationDecision: canManage ? 'ALLOWED' : 'DENIED'
        });

        if (!canManage) {
            return res.status(403).json({
                success: false,
                error: 'FORBIDDEN',
                message: "Forbidden: You do not have permission to delete another teacher's assignment."
            });
        }

        await withTransaction(async () => {
            await cascadeDeleteAssignmentRecords(id);
        });

        // Authoritative verification: ensure DB row is truly deleted
        const remaining = await db.get(`SELECT id FROM assignments WHERE id = ?`, id);
        if (remaining) {
            return res.status(500).json({
                success: false,
                error: 'DELETE_FAILED',
                message: 'Database failed to delete assignment record'
            });
        }

        return res.status(200).json({
            success: true,
            message: 'Assignment deleted successfully',
            id
        });
    } catch (error: any) {
        console.error('[DB] Error deleting assignment:', error);
        return res.status(500).json({
            success: false,
            error: 'DATABASE_ERROR',
            message: error instanceof Error ? error.message : 'Internal server error deleting assignment',
            details: error instanceof Error ? error.stack || error.message : String(error)
        });
    }
});

// ─── Library Catalog (source of truth for seeding) ───────────────────────────
// These are the canonical library item definitions. When a teacher assigns one
// to a class, it is seeded into the DB on-demand with the teacher as owner.
// Each item uses a deterministic lib- prefix for idempotency.
const LIBRARY_CATALOG: Record<string, {
    title: string;
    description: string;
    difficulty: string;
    reward_xp: number;
    questions: any[];
    subject?: string;
    role?: string;
    format?: 'objective' | 'open-ended' | 'interactive' | 'hybrid';
}> = {
    // ─── Student: 2 objective, 2 open-ended, 2 interactive, 2 hybrid ────────────
    // 1. Objective: Cellular Respiration Quiz
    'lib-assign-mcq-1': {
        title: 'Cellular Respiration & Energy Metabolism Quiz',
        description: 'Test your mastery of cellular respiration pathways, ATP synthesis, and cellular energetics in this 4-question objective quiz.',
        difficulty: 'Foundational', reward_xp: 150, subject: 'Biology', role: 'student', format: 'objective',
        questions: [
            { id: 'q1', type: 'mcq', prompt: 'Which organelle is primarily responsible for producing ATP through aerobic respiration?', options: ['Mitochondria', 'Nucleus', 'Ribosome', 'Chloroplast'], correctAnswer: 'Mitochondria', hint: 'It is often called the powerhouse of the cell.' },
            { id: 'q2', type: 'mcq', prompt: 'What is the primary input molecule broken down during glycolysis?', options: ['ATP', 'Glucose', 'Pyruvate', 'NADH'], correctAnswer: 'Glucose', hint: 'Think about the six-carbon sugar that enters the first stage of cellular respiration.' },
            { id: 'q3', type: 'mcq', prompt: 'Under aerobic conditions, approximately how many net ATP molecules are yielded per glucose molecule?', options: ['2 ATP', '4 ATP', '30–32 ATP', '100 ATP'], correctAnswer: '30–32 ATP', hint: 'Aerobic respiration yields far more ATP than anaerobic glycolysis alone.' },
            { id: 'q4', type: 'mcq', prompt: 'What molecule serves as the final electron acceptor in the mitochondrial electron transport chain?', options: ['Oxygen (O2)', 'Carbon dioxide (CO2)', 'Water (H2O)', 'Lactic acid'], correctAnswer: 'Oxygen (O2)', hint: 'This is why aerobic organisms must breathe oxygen.' },
        ],
    },
    // 2. Objective: Newton's Laws Quiz
    'lib-assign-mcq-2': {
        title: "Newton's Laws of Motion in Action Quiz",
        description: "Assess your understanding of Newton's three laws of motion through quantitative problems and conceptual scenarios.",
        difficulty: 'Foundational', reward_xp: 150, subject: 'Physics', role: 'student', format: 'objective',
        questions: [
            { id: 'q1', type: 'mcq', prompt: 'A rocket launches by expelling exhaust gases downward at high velocity. Which law of motion explains the upward thrust on the rocket?', options: ["Newton's First Law", "Newton's Second Law", "Newton's Third Law", 'Law of Universal Gravitation'], correctAnswer: "Newton's Third Law", hint: 'For every action, there is an equal and opposite reaction.' },
            { id: 'q2', type: 'mcq', prompt: 'An object moving at constant velocity in deep space continues moving in a straight line forever unless acted upon by a net force. This illustrates:', options: ["Newton's First Law (Law of Inertia)", "Newton's Second Law", "Newton's Third Law", "Kepler's Second Law"], correctAnswer: "Newton's First Law (Law of Inertia)", hint: 'Objects resist changes to their current state of motion without an unbalanced force.' },
            { id: 'q3', type: 'mcq', prompt: 'A net force of 20 N is applied to a 4 kg cart on a frictionless track. What is the acceleration of the cart?', options: ['0.2 m/s²', '5 m/s²', '16 m/s²', '80 m/s²'], correctAnswer: '5 m/s²', hint: 'Use Newton\'s Second Law: a = F / m.' },
            { id: 'q4', type: 'mcq', prompt: 'Why do passengers lurch forward when a bus suddenly brakes?', options: ['Friction pulls them forward', 'Inertia carries their bodies forward at the previous speed', 'Air pressure increases in the front of the bus', 'Gravity shifts momentarily'], correctAnswer: 'Inertia carries their bodies forward at the previous speed', hint: 'An object in motion tends to stay in motion at the same speed and direction.' },
        ],
    },
    // 3. Open-ended: AI Ethics Audit
    'lib-assign-2': {
        title: 'AI Ethics Audit: Bias Detection in Educational Recommendation Systems',
        description: 'Conduct a structured audit of a hypothetical AI-powered learning recommendation engine and propose concrete fairness interventions.',
        difficulty: 'Intermediate', reward_xp: 350, subject: 'Ethics', role: 'student', format: 'open-ended',
        questions: [
            { id: 'q1', type: 'open-ended', prompt: 'Explain how historical training data bias can lead an AI course-recommender to systematically steer female or minority students away from advanced STEM electives, even when their academic performance is identical to their peers.', hint: 'Think about historical course enrollment patterns and how predictive models replicate past human gatekeeping.' },
            { id: 'q2', type: 'open-ended', prompt: 'Compare the concepts of demographic parity (equal recommendation rates across groups) and equal opportunity (equal true positive rates for qualified students). Which standard is more appropriate for school course placement, and why?', hint: 'Consider the ethical trade-offs when group baseline enrollment rates differ versus individual qualification.' },
            { id: 'q3', type: 'open-ended', prompt: 'Draft a three-point algorithmic audit checklist that a school board should require an educational software vendor to satisfy before deploying an automated grading or tutoring system in public classrooms.', hint: 'Address transparency, error-rate parity across student demographics, and human appeal mechanisms.' },
        ],
    },
    // 4. Open-ended: Cellular Automata
    'lib-assign-3': {
        title: "Cellular Automata & Emergent Complex Systems",
        description: "Explore Conway's Game of Life and analyze how complex global behaviors emerge deterministically from simple local rules.",
        difficulty: 'Beginner', reward_xp: 200, subject: 'Computer Science', role: 'student', format: 'open-ended',
        questions: [
            { id: 'q1', type: 'open-ended', prompt: "In Conway's Game of Life, cells transition based purely on their 8 immediate neighbors. Explain how simple deterministic rules can produce emergent, lifelike behavior (such as gliders and self-replicating structures) that cannot be predicted from looking at an isolated cell.", hint: 'Contrast reductionism with emergence in complex dynamical systems.' },
            { id: 'q2', type: 'open-ended', prompt: 'Design a starting seed on a 5x5 coordinate grid (specifying live cell coordinates) that you hypothesize will result in a periodic oscillator. Trace the state across two generation steps to demonstrate your prediction.', hint: 'Try starting with a period-2 oscillator like a blinker or beacon and track birth/survival counts.' },
            { id: 'q3', type: 'open-ended', prompt: 'Discuss how computational cellular automata models are used in modern science outside of games, such as simulating wildfire spreading, vascular tissue growth, or urban traffic gridlock.', hint: 'Focus on how spatial grid cells model environmental conditions and local interactions over discrete time steps.' },
        ],
    },
    // 5. Interactive: Algebra Equation Balance Lab
    'lib-student-algebra': {
        title: 'Algebra Fundamentals: Interactive Equation Balance Lab',
        description: 'Solve and balance algebraic linear equations using interactive step matching, property classification, and solution analysis.',
        difficulty: 'Foundational', reward_xp: 200, subject: 'Mathematics', role: 'student', format: 'interactive',
        questions: [
            { id: 'q1', type: 'interactive', prompt: 'For the equation 4x - 8 = 16, which interactive algebraic operation correctly isolates the variable term on the left side?', options: ['Add 8 to both sides (Addition Property of Equality)', 'Subtract 8 from both sides', 'Divide both sides by 16', 'Multiply both sides by 4'], correctAnswer: 'Add 8 to both sides (Addition Property of Equality)', hint: 'Undo subtraction by applying the inverse operation to maintain equation balance.', interactiveType: 'match' },
            { id: 'q2', type: 'interactive', prompt: 'Classify the solution type of the equation 2(x + 3) = 2x + 6:', options: ['Identity (Infinitely many real solutions)', 'Contradiction (No solution exists)', 'Conditional (Unique solution x = 0)', 'Linear inequality'], correctAnswer: 'Identity (Infinitely many real solutions)', hint: 'Simplify both sides: when 2x + 6 = 2x + 6, the equality holds true for every real value of x.', interactiveType: 'classify' },
            { id: 'q3', type: 'interactive', prompt: 'Identify the correct chronological step sequence to solve 3(2x - 4) = 18:', options: ['1. Distribute 3 -> 6x - 12 = 18; 2. Add 12 -> 6x = 30; 3. Divide by 6 -> x = 5', '1. Subtract 18; 2. Multiply by 3; 3. Add 4', '1. Divide by 2; 2. Add 18; 3. Distribute 3', '1. Add 4; 2. Multiply by 3; 3. Subtract 6'], correctAnswer: '1. Distribute 3 -> 6x - 12 = 18; 2. Add 12 -> 6x = 30; 3. Divide by 6 -> x = 5', hint: 'Follow standard order of operations in reverse: simplify parentheses, isolate variable terms, then divide by coefficient.', interactiveType: 'sequence' },
        ],
    },
    // 6. Interactive: Literary Devices Lab
    'lib-student-reading': {
        title: 'Literary Devices Interactive Analysis Lab',
        description: 'Identify, classify, and match rhetorical and literary devices from excerpts of classical and modern prose.',
        difficulty: 'Intermediate', reward_xp: 250, subject: 'English', role: 'student', format: 'interactive',
        questions: [
            { id: 'q1', type: 'interactive', prompt: 'Match the quote to its literary device: "The classroom was a bustling beehive of frantic preparations before the final bell."', options: ['Metaphor (Direct figurative comparison without using "like" or "as")', 'Simile', 'Personification', 'Hyperbole'], correctAnswer: 'Metaphor (Direct figurative comparison without using "like" or "as")', hint: 'The classroom is stated to BE a beehive rather than being compared using "like".', interactiveType: 'match' },
            { id: 'q2', type: 'interactive', prompt: 'Classify the rhetorical appeal used in this argument: "According to a 5-year longitudinal study by the Department of Education, structured reading routines increased vocabulary retention by 37%."', options: ['Logos (Appeal to logic, empirical data, and verifiable evidence)', 'Ethos (Appeal to moral character)', 'Pathos (Appeal to emotional sympathy)', 'Kairos (Appeal to the urgency of the moment)'], correctAnswer: 'Logos (Appeal to logic, empirical data, and verifiable evidence)', hint: 'Focus on the use of empirical statistics and scientific research findings.', interactiveType: 'classify' },
            { id: 'q3', type: 'interactive', prompt: 'Sort and connect the author\'s sensory diction to the resulting atmospheric tone: "Dank moss crept over the cracked stone lintels, and the wind moaned through the hollow corridors."', options: ['Gothic / Foreboding atmosphere built through auditory and tactile decay imagery', 'Whimsical / Playful atmosphere built through bright imagery', 'Clinical / Objective tone built through neutral data', 'Satirical / Comic tone built through witty inversion'], correctAnswer: 'Gothic / Foreboding atmosphere built through auditory and tactile decay imagery', hint: 'Words like "dank", "cracked", "moaned", and "hollow" invoke decay and isolation.', interactiveType: 'sort' },
        ],
    },
    // 7. Hybrid: Machine Learning Paradigms
    'lib-assign-mcq-3': {
        title: 'Machine Learning: Supervised vs Unsupervised Paradigms',
        description: 'A comprehensive hybrid assessment blending objective machine learning classification with open-ended architecture defense.',
        difficulty: 'Intermediate', reward_xp: 350, subject: 'Computer Science', role: 'student', format: 'hybrid',
        questions: [
            { id: 'q1', type: 'mcq', prompt: 'Which of the following machine learning tasks is an example of unsupervised learning?', options: ['Email spam classification', 'Image recognition with labels', 'Customer segmentation by purchasing behavior', 'Predicting house prices from historical data'], correctAnswer: 'Customer segmentation by purchasing behavior', hint: 'Unsupervised learning groups data without pre-assigned ground-truth labels.' },
            { id: 'q2', type: 'mcq', prompt: 'Which algorithm is commonly used for partitioning data into clusters in unsupervised learning?', options: ['Linear Regression', 'K-Means', 'Logistic Regression', 'Support Vector Machine'], correctAnswer: 'K-Means', hint: 'This algorithm iteratively assigns points to the nearest cluster centroid.' },
            { id: 'q3', type: 'open-ended', prompt: 'You are designing an AI fraud detection pipeline for a regional credit union. Argue whether you would use a supervised model, an unsupervised anomaly detector, or an ensemble of both. Justify your training data strategy.', hint: 'Consider the extreme rarity of confirmed fraud cases and the risk of overfitting to historical fraud patterns.' },
            { id: 'q4', type: 'open-ended', prompt: 'Explain the phenomenon of concept drift in production machine learning models and describe two continuous telemetry metrics you would monitor to trigger automated retraining.', hint: 'Think about how consumer behavior shifts over time and causes input distribution drift.' },
        ],
    },
    // 8. Hybrid: Sustainable Bio-Plastics Engineering
    'lib-assign-1': {
        title: 'Advanced Bio-Plastics Implementation & Materials Science',
        description: 'A rigorous hybrid unit combining polymer chemistry MCQs, interactive property matching, and sustainable automotive engineering design.',
        difficulty: 'Advanced', reward_xp: 500, subject: 'Materials Science', role: 'student', format: 'hybrid',
        questions: [
            { id: 'q1', type: 'mcq', prompt: 'Which organic compound is most critical in nanocellulose extraction from plant biomass?', options: ['Lignin', 'Hemicellulose', 'Cellulose', 'Chitin'], correctAnswer: 'Cellulose', hint: 'It forms the primary structural crystalline polymer of the plant cell wall.' },
            { id: 'q2', type: 'mcq', prompt: 'What is a primary environmental advantage of cellulose nanofiber composites over petroleum-derived polypropylene?', options: ['Higher electrical conductivity', 'Biodegradability and significantly lower lifecycle carbon footprint', 'Immediate dissolution in cold water', 'Zero manufacturing cost'], correctAnswer: 'Biodegradability and significantly lower lifecycle carbon footprint', hint: 'Consider renewability of raw feedstocks and end-of-life environmental persistence.' },
            { id: 'q3', type: 'interactive', prompt: 'Match the polymer reinforcement mechanism to its mechanical benefit in automotive bio-composites:', options: ['High crystalline aspect ratio -> Exceptional tensile strength and stiffness per unit weight', 'Random amorphous voids -> Maximum thermal resistance', 'Water solubility -> High durability under rain', 'Polymer chain fragmentation -> Impact absorption'], correctAnswer: 'High crystalline aspect ratio -> Exceptional tensile strength and stiffness per unit weight', hint: 'Fiber aspect ratio dictates stress transfer efficiency from polymer matrix to reinforcing fibers.', interactiveType: 'match' },
            { id: 'q4', type: 'open-ended', prompt: 'Draft an engineering specification for replacing traditional automotive dashboard plastics with nanocellulose composites. Address: (1) weight reduction impact on electric vehicle battery range, (2) thermal stability under direct solar UV exposure, and (3) circular end-of-life recycling protocols.', hint: 'Quantify how curb-weight savings improve EV efficiency (Wh/km) and discuss thermal additives.' },
        ],
    },

    // ─── Teacher: 2 objective, 2 open-ended, 2 interactive, 2 hybrid ────────────
    // 1. Objective: Formative Assessment Principles
    'lib-teacher-formative': {
        title: 'Formative Assessment Principles & Diagnostic Techniques Quiz',
        description: 'Assess your knowledge of formative assessment frameworks, feedback loops, and actionable instructional diagnostics in this 4-question quiz.',
        difficulty: 'Intermediate', reward_xp: 300, subject: 'Assessment Design', role: 'teacher', format: 'objective',
        questions: [
            { id: 'q1', type: 'mcq', prompt: 'Which of the following BEST describes the primary purpose of formative assessment?', options: ['Assign a definitive end-of-term grade to students', 'Identify student understanding during the learning process to inform immediate instruction', 'Rank student performance against national percentile norms', 'Provide formal documentation for administrative evaluation'], correctAnswer: 'Identify student understanding during the learning process to inform immediate instruction', hint: 'Formative assessment is "assessment FOR learning", not "assessment OF learning".' },
            { id: 'q2', type: 'mcq', prompt: 'Which instructional technique is most consistent with formative assessment best practices?', options: ['A high-stakes cumulative end-of-year standardized exam', 'A 3-2-1 exit ticket reviewed that evening to adjust tomorrow\'s lesson', 'A surprise grading pop quiz worth 20% of the course grade', 'A term paper returned to students with only a numerical grade'], correctAnswer: 'A 3-2-1 exit ticket reviewed that evening to adjust tomorrow\'s lesson', hint: 'Formative tools are low-stakes, frequent, and directly drive teacher instructional adjustments.' },
            { id: 'q3', type: 'mcq', prompt: 'According to research on effective feedback (Hattie & Timperley), which type of teacher feedback has the highest effect size on student learning?', options: ['Praise directed at personal intelligence ("You are so smart")', 'Task- and process-level feedback showing how to close the gap between current work and the learning goal', 'General grades without written comments', 'Correcting every single spelling error immediately'], correctAnswer: 'Task- and process-level feedback showing how to close the gap between current work and the learning goal', hint: 'Feedback that answers: Where am I going? How am I doing? Where to next? produces greatest gains.' },
            { id: 'q4', type: 'mcq', prompt: 'When is the optimal time for an educator to analyze formative assessment evidence?', options: ['Immediately after collection, before planning or teaching the subsequent lesson', 'At the end of the semester when submitting report cards', 'Only when an administrator requests student growth data', 'During annual curriculum review meetings'], correctAnswer: 'Immediately after collection, before planning or teaching the subsequent lesson', hint: 'Formative data loses diagnostic utility if not acted upon while the topic is active.' },
        ],
    },
    // 2. Objective: Assessment Data Literacy
    'lib-teacher-data': {
        title: 'Classroom Data Literacy & Item Statistics Quiz',
        description: 'Test your mastery of item difficulty (p-values), discrimination indices, and normative score distributions in this 4-question quiz.',
        difficulty: 'Intermediate', reward_xp: 300, subject: 'Data Literacy', role: 'teacher', format: 'objective',
        questions: [
            { id: 'q1', type: 'mcq', prompt: 'A class of 25 students averages 58% on a unit test. Which response is most pedagogically sound?', options: ['Record the grades and proceed immediately to the next curricular unit', 'Analyze item-level response patterns to identify specific conceptual gaps and reteach before advancing', 'Inflate all student scores by 15% using a curve without reteaching', 'Send a reprimand note to all families regarding poor effort'], correctAnswer: 'Analyze item-level response patterns to identify specific conceptual gaps and reteach before advancing', hint: 'Item-level analysis reveals whether failure was systemic across specific concepts.' },
            { id: 'q2', type: 'mcq', prompt: 'In psychometric item analysis, an item difficulty index (p-value) of 0.25 indicates that:', options: ['75% of examinees answered the item correctly', '25% of examinees answered the item correctly (a difficult item)', 'The item had a 25% guessing probability', 'The item failed internal reliability checks'], correctAnswer: '25% of examinees answered the item correctly (a difficult item)', hint: 'p-value represents the proportion of correct responses; lower values denote harder items.' },
            { id: 'q3', type: 'mcq', prompt: 'A positive item discrimination index (+0.45) on a quiz item signifies that:', options: ['High-performing students overall answered the item correctly at higher rates than low-performing students', 'Low-performing students answered it correctly more often than top students', 'All students scored equally on the item', 'The question was overly ambiguous'], correctAnswer: 'High-performing students overall answered the item correctly at higher rates than low-performing students', hint: 'A positive discrimination index validates that the item differentiates ability along the target construct.' },
            { id: 'q4', type: 'mcq', prompt: 'On a standardized norm-referenced test, a student score in Stanine 5 corresponds to:', options: ['Well below grade level expectations', 'Average performance, representing the middle 20% of the normalized distribution', 'Top 5% nationally', 'Insufficient data for scoring'], correctAnswer: 'Average performance, representing the middle 20% of the normalized distribution', hint: 'Stanines range from 1 to 9, with 5 representing the exact center average band.' },
        ],
    },
    // 3. Open-ended: Misconception Analysis
    'lib-teacher-misconceptions': {
        title: 'Misconception Analysis & Cognitive Conflict Design',
        description: 'Diagnose deeply ingrained conceptual misconceptions in secondary students and architect structured cognitive-conflict interventions.',
        difficulty: 'Intermediate', reward_xp: 300, subject: 'Mathematics Pedagogy', role: 'teacher', format: 'open-ended',
        questions: [
            { id: 'q1', type: 'open-ended', prompt: 'A secondary algebra student consistently writes (a + b)² = a² + b². Analyze the intuitive mental model causing this error and construct a visual or numerical counterexample that produces productive cognitive conflict.', hint: 'Address the over-application of the distributive property of multiplication over addition, and use a geometric area model.' },
            { id: 'q2', type: 'open-ended', prompt: 'Explain how an educator can distinguish between a careless procedural slip (execution error) and an entrenched conceptual misconception during live classroom dialogue.', hint: 'Look at whether the student consistently justifies the erroneous step with a coherent, albeit incorrect, theory.' },
            { id: 'q3', type: 'open-ended', prompt: 'Design a 10-minute "My Favorite No" lesson opening protocol where you showcase an authentic anonymous student error on the board and guide the entire class to locate, analyze, and correct the thinking without stigma.', hint: 'Detail how you frame errors as intellectual assets and guide peer analysis of what the student did right first.' },
        ],
    },
    // 4. Open-ended: Rubric Design Workshop
    'lib-teacher-rubric': {
        title: 'Analytic Rubric Design & Calibrated Feedback Workshop',
        description: 'Author, refine, and calibrate analytic scoring rubrics for complex open-ended student demonstrations to ensure reliability and transparency.',
        difficulty: 'Advanced', reward_xp: 400, subject: 'Assessment Design', role: 'teacher', format: 'open-ended',
        questions: [
            { id: 'q1', type: 'open-ended', prompt: 'Author a 3-criterion analytic rubric with 4 performance bands (Exemplary, Proficient, Developing, Beginning) for evaluating a high school research proposal. Ensure descriptors use observable, qualitative indicators rather than vague adverbs like "somewhat" or "frequently".', hint: 'Criteria could include: Research Question Clarity, Synthesis of Empirical Evidence, and Methodological Feasibility.' },
            { id: 'q2', type: 'open-ended', prompt: 'Critique the common rubric pitfall of conflating compliance (e.g., "includes at least 5 sources") with intellectual quality (e.g., "critically evaluates competing theoretical claims"). Provide rewritten criteria that emphasize depth over counting.', hint: 'Explain why quantitative checklists fail to measure higher-order critical evaluation.' },
            { id: 'q3', type: 'open-ended', prompt: 'Describe an inter-rater moderation protocol for a department of 4 teachers grading common semester capstones to achieve 90%+ scoring reliability and minimize individual grading severity bias.', hint: 'Outline blind double-scoring, anchor paper benchmarking, and discrepancy resolution procedures.' },
        ],
    },
    // 5. Interactive: Bloom's Taxonomy Classification Lab
    'lib-teacher-bloom': {
        title: "Bloom's Cognitive Taxonomy Interactive Classification Lab",
        description: "Classify classroom assessment tasks, questions, and learning prompts into Bloom's six revised cognitive dimensions.",
        difficulty: 'Foundational', reward_xp: 250, subject: 'Assessment Design', role: 'teacher', format: 'interactive',
        questions: [
            { id: 'q1', type: 'interactive', prompt: 'Classify this task into its primary Bloom\'s cognitive level: "Examine two government economic stimulus packages during a recession and break down the underlying fiscal mechanisms differentiating them."', options: ['Analysis (Deconstructing organizational structures and relationships)', 'Remembering (Recalling factual definitions)', 'Applying (Executing a standard procedure)', 'Creating (Synthesizing elements into a novel product)'], correctAnswer: 'Analysis (Deconstructing organizational structures and relationships)', hint: 'Analysis requires distinguishing component parts and determining how they relate to an overall structure.', interactiveType: 'classify' },
            { id: 'q2', type: 'interactive', prompt: 'Classify this task: "Using the principles of kinetic energy and friction, calculate the required braking distance for a novel electric delivery truck on wet asphalt."', options: ['Applying (Implementing learned abstract principles to solve a concrete problem)', 'Remembering (Factual recall)', 'Evaluating (Making judgments based on criteria)', 'Understanding (Summarizing or paraphrasing)'], correctAnswer: 'Applying (Implementing learned abstract principles to solve a concrete problem)', hint: 'Application involves selecting and executing a procedure to solve an unfamiliar problem scenario.', interactiveType: 'classify' },
            { id: 'q3', type: 'interactive', prompt: 'Sort these biology assessment tasks in order from lowest to highest Bloom\'s cognitive complexity:', options: ['1. Recall cell parts -> 2. Explain osmosis -> 3. Predict cell behavior in saline -> 4. Design an artificial kidney filter', '1. Design an artificial filter -> 2. Predict behavior -> 3. Explain -> 4. Recall', '1. Explain osmosis -> 2. Recall cell parts -> 3. Design filter -> 4. Predict', '1. Predict behavior -> 2. Design filter -> 3. Recall -> 4. Explain'], correctAnswer: '1. Recall cell parts -> 2. Explain osmosis -> 3. Predict cell behavior in saline -> 4. Design an artificial kidney filter', hint: 'The continuum proceeds: Remember -> Understand -> Apply -> Create.', interactiveType: 'sort' },
        ],
    },
    // 6. Interactive: Assessment Bias Audit
    'lib-teacher-bias-audit': {
        title: 'Assessment Bias Audit: Interactive Item Fairness Lab',
        description: 'Audit test questions for cultural, linguistic, and socioeconomic bias using interactive item-fairness analysis protocols.',
        difficulty: 'Advanced', reward_xp: 400, subject: 'Assessment Design', role: 'teacher', format: 'interactive',
        questions: [
            { id: 'q1', type: 'interactive', prompt: 'Classify the bias vulnerability in this physics problem: "A polo player swings a mallet from a galloping horse. Calculate the torque required to strike the ball over a 12-foot hedge."', options: ['Socioeconomic / Cultural Familiarity Bias (Unfairly relies on non-universal background knowledge)', 'Construct-Irrelevant Mathematical Difficulty', 'Administration Timing Bias', 'Linguistic Syntax Inversion'], correctAnswer: 'Socioeconomic / Cultural Familiarity Bias (Unfairly relies on non-universal background knowledge)', hint: 'Students unfamiliar with polo culture expend cognitive capacity deciphering context rather than physics.', interactiveType: 'classify' },
            { id: 'q2', type: 'interactive', prompt: 'Classify the threat to validity when an English language learner with strong conceptual math skills misses a multi-step word problem due to complex nested idioms and passive voice:', options: ['Linguistic Bias & Construct-Irrelevant Language Load', 'Cultural Regionalism Bias', 'Procedural Calculation Deficit', 'Cognitive Overload from Graphic Layout'], correctAnswer: 'Linguistic Bias & Construct-Irrelevant Language Load', hint: 'The test is unintentionally measuring reading comprehension and English fluency rather than mathematical ability.', interactiveType: 'classify' },
            { id: 'q3', type: 'interactive', prompt: 'Match the Differential Item Functioning (DIF) finding to the correct corrective action for the test development committee:', options: ['Revise item vocabulary to universal terms without altering the underlying mathematical construct', 'Lower the passing score for the entire examination', 'Remove all word problems and test only abstract calculations', 'Ignore DIF if the overall test average is acceptable'], correctAnswer: 'Revise item vocabulary to universal terms without altering the underlying mathematical construct', hint: 'Fairness interventions remove construct-irrelevant barriers while preserving standard rigor.', interactiveType: 'match' },
        ],
    },
    // 7. Hybrid: Backward Design (UbD)
    'lib-teacher-backward-design': {
        title: 'Backward Design (UbD): Curricular Alignment Workshop',
        description: "Apply Wiggins & McTighe's Understanding by Design framework to align enduring understandings, authentic evidence, and instructional learning plans.",
        difficulty: 'Advanced', reward_xp: 400, subject: 'Curriculum Design', role: 'teacher', format: 'hybrid',
        questions: [
            { id: 'q1', type: 'mcq', prompt: 'In the Understanding by Design (UbD) backward design framework, what is the FIRST stage of planning?', options: ['Plan daily classroom learning experiences and activities', 'Determine acceptable assessment evidence and rubrics', 'Identify desired results, enduring understandings, and essential questions', 'Select the textbook and digital software tools'], correctAnswer: 'Identify desired results, enduring understandings, and essential questions', hint: 'Stage 1 asks: What should students understand, know, and be able to do long after the unit ends?' },
            { id: 'q2', type: 'mcq', prompt: 'An "enduring understanding" in UbD is defined as:', options: ['A specific factual item students must memorize for a weekly quiz', 'A big transferable idea that has lasting value beyond the classroom and connects disparate facts', 'The final exam essay prompt', 'A behavioral compliance objective for class management'], correctAnswer: 'A big transferable idea that has lasting value beyond the classroom and connects disparate facts', hint: 'Enduring understandings answer the student question: "Why does this topic matter in the real world?"' },
            { id: 'q3', type: 'open-ended', prompt: 'Select a core unit from your subject area. Formulate: (1) one central Enduring Understanding, (2) two provocative Essential Questions that cannot be answered with a simple fact, and (3) explain how these prevent "aimless activity planning".', hint: 'Ensure your essential questions foster ongoing inquiry and could be revisited at multiple points throughout the year.' },
            { id: 'q4', type: 'open-ended', prompt: 'Design a Stage 2 authentic performance task (using the GRASPS framework: Goal, Role, Audience, Situation, Product, Standards) that provides direct evidence of student transfer before you plan any daily worksheets or lectures.', hint: 'Place the student in an authentic real-world professional or civic scenario where they must apply learning.' },
        ],
    },
    // 8. Hybrid: Differentiated Instruction
    'lib-teacher-differentiation': {
        title: 'Differentiated Instruction Strategy Bank & Tiered Design',
        description: 'Architect multi-tiered instructional pathways and responsive scaffolding frameworks to address heterogeneous readiness in one classroom.',
        difficulty: 'Advanced', reward_xp: 400, subject: 'Pedagogy', role: 'teacher', format: 'hybrid',
        questions: [
            { id: 'q1', type: 'mcq', prompt: 'Differentiated instruction is BEST defined as:', options: ['Delivering completely separate curricula with lowered standards for struggling learners', 'Proactively planning varied pathways to the same rigorous learning targets based on student readiness, interest, and profile', 'Allowing students to choose whether or not to complete core academic work', 'Grouping students permanently by perceived ability track'], correctAnswer: 'Proactively planning varied pathways to the same rigorous learning targets based on student readiness, interest, and profile', hint: 'DI offers flexible means to shared high expectations, not watered-down expectations for some.' },
            { id: 'q2', type: 'mcq', prompt: 'How do tiered assignments in differentiated instruction differ from remedial worksheets?', options: ['Tiered tasks provide less total work to lower tiers', 'All tiers focus on the identical core essential understanding, but vary in task complexity, scaffolding, and abstraction', 'Tiered assignments are only used for gifted students', 'Remedial worksheets are always completed in groups while tiers are individual'], correctAnswer: 'All tiers focus on the identical core essential understanding, but vary in task complexity, scaffolding, and abstraction', hint: 'The learning destination remains constant; the degree of instructional support and scaffolding changes.' },
            { id: 'q3', type: 'open-ended', prompt: 'Design a 3-tier task breakdown for a challenging concept in your discipline. Each tier must target the same standard, but Tier 1 provides structured visual scaffolding, Tier 2 represents grade-level independence, and Tier 3 extends into open-ended transfer.', hint: 'Ensure Tier 1 is not "watered down" and Tier 3 is not merely "more of the same work".' },
            { id: 'q4', type: 'open-ended', prompt: 'Explain the classroom management routines and formative tracking systems you would deploy to manage 3 distinct tiered groups working simultaneously without classroom chaos.', hint: 'Detail independent student checklists, visual station cues, and anchor activities for early finishers.' },
        ],
    },

    // ─── Parent: 2 objective, 2 open-ended, 2 interactive, 2 hybrid ─────────────
    // 1. Objective: School Progress Reports
    'lib-parent-progress': {
        title: "Understanding Your Child's Progress Report: Terminology & Metrics Quiz",
        description: "Learn how to accurately interpret academic indicators, distinguish effort from achievement, and spot meaningful patterns in your child's report.",
        difficulty: 'Foundational', reward_xp: 100, subject: 'Parent Guidance', role: 'parent', format: 'objective',
        questions: [
            { id: 'q1', type: 'mcq', prompt: 'On a standards-based report card, what is the key difference between an "Achievement Mark" and an "Effort/Engagement Mark"?', options: ['They are identical and measure the same test scores', 'Achievement reflects mastery of grade-level academic standards; effort reflects classroom work habits, persistence, and participation', 'Effort marks are calculated automatically by test software', 'Only achievement marks are reviewed by teachers'], correctAnswer: 'Achievement reflects mastery of grade-level academic standards; effort reflects classroom work habits, persistence, and participation', hint: 'Separating effort from mastery gives families clear insight into whether struggles stem from motivation or conceptual gaps.' },
            { id: 'q2', type: 'mcq', prompt: 'A teacher writes: "Jayden shows strong conceptual understanding in class discussions but frequently loses marks for incomplete written working." What does this diagnostic comment indicate?', options: ['Jayden is failing the subject and needs urgent remediation', 'Jayden understands the mathematical principles but needs coaching on communicating multi-step reasoning sequentially on paper', 'The teacher has not observed Jayden in class', 'Jayden should be moved to a slower-paced class'], correctAnswer: 'Jayden understands the mathematical principles but needs coaching on communicating multi-step reasoning sequentially on paper', hint: 'Communicating steps is a distinct organizational skill separate from grasping the core mathematical concept.' },
            { id: 'q3', type: 'mcq', prompt: 'What is the most effective parental first response upon noticing a sudden grade drop in one subject on a mid-term progress update?', options: ['Immediately confiscate all devices indefinitely without discussion', 'Engage your child in calm, curious dialogue about what feels different or challenging before contacting the teacher collaboratively', 'Assume the teacher has made an administrative grading error', 'Tell the child they just need to study three more hours every night'], correctAnswer: 'Engage your child in calm, curious dialogue about what feels different or challenging before contacting the teacher collaboratively', hint: 'Curious, non-punitive questions uncover root obstacles much faster than immediate anger.' },
            { id: 'q4', type: 'mcq', prompt: 'How does a formative assignment score (like a homework practice check) differ from a summative assessment grade on a school report?', options: ['Formative checks inform ongoing practice and feedback; summative grades measure accumulated mastery at the end of an instructional cycle', 'Formative checks count for 90% of the final transcript', 'There is no pedagogical difference between the two', 'Summative grades are only given in university'], correctAnswer: 'Formative checks inform ongoing practice and feedback; summative grades measure accumulated mastery at the end of an instructional cycle', hint: 'Formative work is practice where mistakes are expected; summative is the final demonstration.' },
        ],
    },
    // 2. Objective: Standardized Testing & Percentiles
    'lib-parent-results': {
        title: 'Interpreting Standardized Assessment Scores & Percentiles Quiz',
        description: 'Demystify national percentiles, scaled scores, and stanines so you can understand your child’s assessment data without confusion or anxiety.',
        difficulty: 'Foundational', reward_xp: 100, subject: 'Parent Guidance', role: 'parent', format: 'objective',
        questions: [
            { id: 'q1', type: 'mcq', prompt: 'If a standardized test report indicates your child scored in the 78th percentile in reading comprehension, this means:', options: ['Your child answered exactly 78% of the test questions correctly', 'Your child performed equal to or higher than 78% of students in the national norm reference group', 'Your child scored a letter grade of C+', '78 questions were marked incorrect on the exam'], correctAnswer: 'Your child performed equal to or higher than 78% of students in the national norm reference group', hint: 'Percentile rank is a comparative measure of relative standing, not a percentage of correct answers.' },
            { id: 'q2', type: 'mcq', prompt: 'A score report lists a student in "Stanine 5" for Mathematics. How should a family interpret this result?', options: ['Severely below grade level, requiring immediate crisis intervention', 'Solidly average performance, positioned directly in the central middle band of the national distribution', 'Ranked in the top 5% of all students nationwide', 'A failing mark indicating test disqualification'], correctAnswer: 'Solidly average performance, positioned directly in the central middle band of the national distribution', hint: 'Stanines scale from 1 to 9, with Stanine 5 representing the exact middle average range (40th–60th percentiles).' },
            { id: 'q3', type: 'mcq', prompt: 'What does a large discrepancy between a high vocabulary percentile (85th) and a lower reading fluency percentile (42nd) suggest?', options: ['The student has poor vocabulary knowledge', 'The student understands rich words conceptually but may expend significant effort on physical decoding speed', 'The test was improperly scored', 'The student should not read advanced books'], correctAnswer: 'The student understands rich words conceptually but may expend significant effort on physical decoding speed', hint: 'When fluency lags behind vocabulary, decoding fatigue can slow reading speed without impairing word comprehension.' },
            { id: 'q4', type: 'mcq', prompt: 'What is the primary purpose of standardized benchmarking tests administered in autumn and spring?', options: ['To assign punitive summer school placements', 'To measure academic growth trajectories over time and identify instructional focus areas', 'To replace all classroom teacher evaluations permanently', 'To generate school marketing materials only'], correctAnswer: 'To measure academic growth trajectories over time and identify instructional focus areas', hint: 'Growth over time across benchmark windows is far more informative than any single isolated test snapshot.' },
        ],
    },
    // 3. Open-ended: Constructive Setbacks
    'lib-parent-mistakes': {
        title: 'Discussing Academic Setbacks Constructively with Your Child',
        description: 'Learn research-backed communication protocols to help your child process academic disappointment, analyze errors with curiosity, and build lasting resilience.',
        difficulty: 'Foundational', reward_xp: 100, subject: 'Parent Guidance', role: 'parent', format: 'open-ended',
        questions: [
            { id: 'q1', type: 'open-ended', prompt: 'Think of a recent instance where your child experienced an academic frustration or low test score. Reflect on your initial gut reaction in the first 5 minutes. What emotions did you express, and how did your child respond body-language wise?', hint: 'Honest self-reflection helps identify whether our instinct is to minimize ("it doesn\'t matter") or escalate ("this is unacceptable").' },
            { id: 'q2', type: 'open-ended', prompt: 'How can you guide your child to view a red mark on an assignment as a helpful diagnostic clue rather than a personal indictment of their intelligence? Write out a two-sentence question you could ask them.', hint: 'Focus on curiosity about the thinking: "Let\'s look at question 4 together — what was your strategy here and where did the track turn?"' },
            { id: 'q3', type: 'open-ended', prompt: 'Draft a short dialogue script of what you will say the next time your child says in defeat: "I give up, I\'m just dumb at science." Validate their genuine emotional frustration first before redirecting toward strategy.', hint: 'Acknowledge the feeling first ("It feels awful to work hard and not get the result you wanted") before bridging to strategy ("Let\'s see what part we can break down together").' },
        ],
    },
    // 4. Open-ended: Family Reading Routine
    'lib-parent-reading': {
        title: 'Building an Engaging Family Reading Routine at Home',
        description: 'Design an enjoyable, realistic family reading culture that builds intrinsic literacy motivation without turning reading into a coercive chore.',
        difficulty: 'Foundational', reward_xp: 100, subject: 'Parent Guidance', role: 'parent', format: 'open-ended',
        questions: [
            { id: 'q1', type: 'open-ended', prompt: 'Design a realistic 15-minute daily family reading routine tailored to your household\'s actual schedule. Address: what time of evening it occurs, where everyone sits, and how you minimize device interruptions during this window.', hint: 'Consistency in time and comfort matters more than length — even 15 minutes of uninterrupted shared literacy yields huge compound benefits.' },
            { id: 'q2', type: 'open-ended', prompt: 'Research shows student autonomy in book selection is the single strongest predictor of reading volume. How do you respond when your child chooses graphic novels, comic books, or magazines rather than traditional chapter books?', hint: 'Acknowledge the visual literacy, narrative structure, and vocabulary richness that quality graphic novels provide.' },
            { id: 'q3', type: 'open-ended', prompt: 'Write three open-ended dinner table questions you can ask your child about whatever they are currently reading that spark genuine curiosity rather than feeling like a pop quiz.', hint: 'Ask about character dilemmas, surprising plot turns, or what they would have done in the protagonist\'s shoes.' },
        ],
    },
    // 5. Interactive: Screen Time & Study Balance
    'lib-parent-screen': {
        title: 'Screen Time, Study Routines, and Digital Boundaries Decision Lab',
        description: 'Classify digital activities by cognitive value and establish sustainable family guidelines balancing creative technology use and rest.',
        difficulty: 'Foundational', reward_xp: 100, subject: 'Parent Guidance', role: 'parent', format: 'interactive',
        questions: [
            { id: 'q1', type: 'interactive', prompt: 'Classify this student technology use case: "A student spends 45 minutes using a block-coding simulator to build an interactive science animation for biology class."', options: ['Active Creative & Educational Production (High cognitive value; encourage and support)', 'Passive Dopamine Entertainment (Limit to free time)', 'Social Media Distraction (Restrict during study windows)', 'Mindless Scrolling'], correctAnswer: 'Active Creative & Educational Production (High cognitive value; encourage and support)', hint: 'Distinguish active digital creation (coding, digital art, research) from passive algorithmic video consumption.', interactiveType: 'classify' },
            { id: 'q2', type: 'interactive', prompt: 'Match the screen hygiene recommendation to its pediatric sleep science rationale:', options: ['Cease backlit blue-light screen exposure 60 minutes before sleep -> Preserves natural melatonin production and REM sleep cycles', 'Keep tablet under the pillow on silent mode -> Improves morning alarm response', 'Allow gaming in bed with blue-light glasses -> Maximizes relaxation', 'Study with multiple video streams running -> Builds multi-tasking neural pathways'], correctAnswer: 'Cease backlit blue-light screen exposure 60 minutes before sleep -> Preserves natural melatonin production and REM sleep cycles', hint: 'Short-wavelength blue light suppresses pineal melatonin secretion and delays sleep onset.', interactiveType: 'match' },
            { id: 'q3', type: 'interactive', prompt: 'Sort and sequence an optimal after-school weekday routine that reduces family homework friction:', options: ['1. Healthy snack & physical decompression -> 2. Focused homework in quiet study zone -> 3. Leisure screen time -> 4. Screen-free bedtime winddown', '1. Video games immediately -> 2. Late night homework -> 3. Snack in bed -> 4. Sleep', '1. Start homework at 9 PM -> 2. Screen time during dinner -> 3. Cramming -> 4. Sleep', '1. Continuous smartphone use -> 2. Quick homework skim -> 3. Late gaming -> 4. Sleep'], correctAnswer: '1. Healthy snack & physical decompression -> 2. Focused homework in quiet study zone -> 3. Leisure screen time -> 4. Screen-free bedtime winddown', hint: 'Physical decompression followed by predictable homework before leisure screen rewards creates a smooth routine.', interactiveType: 'sort' },
        ],
    },
    // 6. Interactive: Parent-Teacher Conference Strategic Planner
    'lib-parent-conference': {
        title: 'Parent-Teacher Meeting Strategic Action Planner',
        description: 'Prepare strategically for a high-impact parent-teacher meeting by matching meeting goals, formulating questions, and sequencing collaborative next steps.',
        difficulty: 'Foundational', reward_xp: 100, subject: 'Parent Guidance', role: 'parent', format: 'interactive',
        questions: [
            { id: 'q1', type: 'interactive', prompt: 'In a brief 10-to-15 minute parent-teacher conference, which meeting objective delivers the highest long-term academic impact for your child?', options: ['Align with the teacher on 1–2 specific growth goals and concrete shared home/school support actions', 'Review every single daily quiz grade from the past 4 months line-by-line', 'Compare your child\'s test percentiles against other specific students in the class', 'Lobby the teacher to alter historical assignment marks'], correctAnswer: 'Align with the teacher on 1–2 specific growth goals and concrete shared home/school support actions', hint: 'A focused, collaborative partnership around 1–2 actionable priorities produces far better outcomes than rushing through a grade survey.', interactiveType: 'match' },
            { id: 'q2', type: 'interactive', prompt: 'Classify this parent question: "When my child hits a frustrating roadblock during independent math problem-solving in class, what specific self-regulation cue or prompt helps them re-engage?"', options: ['High-Leverage Collaborative Diagnostic Question (Empowers coordinated home support)', 'Confrontational Defensive Question', 'Vague Non-actionable Inquiry', 'Administrative Procedural Question'], correctAnswer: 'High-Leverage Collaborative Diagnostic Question (Empowers coordinated home support)', hint: 'This question targets the learning process and asks for specific strategies you can replicate at the kitchen table.', interactiveType: 'classify' },
            { id: 'q3', type: 'interactive', prompt: 'Sequence the optimal four-step preparation and follow-up protocol for a parent-teacher conference:', options: ['1. Ask child what they feel proud of and what feels tough -> 2. Write 2 priority questions -> 3. Attend meeting with collaborative mindset -> 4. Debrief positively with child', '1. Arrive unannounced -> 2. Demand immediate grade changes -> 3. Blame the school -> 4. Ground child', '1. Check report card -> 2. Let teacher talk the whole time -> 3. Leave without notes -> 4. Take no action', '1. Solicit gossip from other parents -> 2. Confront teacher -> 3. Threaten administration -> 4. Avoid follow-up'], correctAnswer: '1. Ask child what they feel proud of and what feels tough -> 2. Write 2 priority questions -> 3. Attend meeting with collaborative mindset -> 4. Debrief positively with child', hint: 'Partnering with your child before and after the meeting reinforces that home and school are a unified support team.', interactiveType: 'sequence' },
        ],
    },
    // 7. Hybrid: Home Study Habits & Environment
    'lib-parent-study-habits': {
        title: 'Supporting Effective Study Habits & Home Environment',
        description: 'A hybrid guide and reflection on evidence-based study environments, spacing effects, and nurturing independent student self-direction.',
        difficulty: 'Foundational', reward_xp: 100, subject: 'Parent Guidance', role: 'parent', format: 'hybrid',
        questions: [
            { id: 'q1', type: 'mcq', prompt: 'Cognitive learning science demonstrates that "distributed spacing" (studying a topic in shorter sessions across several days) compared to "massed cramming" leads to:', options: ['Significantly higher long-term conceptual retention and durable retrieval strength', 'Lower test performance because the brain forgets between days', 'Identical outcomes regardless of spacing', 'Benefits exclusively for rote spelling, not mathematical problem-solving'], correctAnswer: 'Significantly higher long-term conceptual retention and durable retrieval strength', hint: 'The spacing effect is one of the most replicated findings in educational cognitive psychology.' },
            { id: 'q2', type: 'mcq', prompt: 'Which physical home study condition most consistently promotes sustained concentration in school-age children?', options: ['A dedicated, well-lit study surface with phones out of physical reach and sight', 'Studying on the bed with social media notifications buzzing on the pillow', 'Moving to a chaotic new spot in the house every 10 minutes to stay stimulated', 'Studying with loud television dialogue running in the same room'], correctAnswer: 'A dedicated, well-lit study surface with phones out of physical reach and sight', hint: 'Even passive presence of a smartphone in eyesight exerts a cognitive brain-drain on working memory.' },
            { id: 'q3', type: 'open-ended', prompt: 'Examine your child\'s current homework and study station at home. Identify one subtle environmental distraction (e.g., clutter, siblings, phone proximity) and propose one practical physical change you can co-create with your child this weekend.', hint: 'Involve your child in the physical reorganizing so they feel ownership over their focus zone.' },
            { id: 'q4', type: 'open-ended', prompt: 'When your child encounters a homework question they do not know how to solve, what scaffold or question can you offer that avoids doing the work for them while keeping frustration manageable?', hint: 'Try Socratic questions like: "Where does this problem look like something you did in your notes?" or "What is the first small piece we DO know?"' },
        ],
    },
    // 8. Hybrid: Growth Mindset in Family Conversations
    'lib-parent-growth-mindset': {
        title: 'Growth Mindset: Language, Framing, and Family Resilience',
        description: 'Learn how micro-interactions and daily parental feedback language reinforce perseverance and a healthy growth mindset in children.',
        difficulty: 'Foundational', reward_xp: 100, subject: 'Parent Guidance', role: 'parent', format: 'hybrid',
        questions: [
            { id: 'q1', type: 'mcq', prompt: 'Decades of research on growth mindset (Dr. Carol Dweck) reveal that praising a child\'s innate intelligence ("You\'re a natural genius!") rather than their strategy and effort tends to:', options: ['Increase long-term resilience and love of challenge', 'Decrease resilience because children subsequently avoid difficult challenges to protect their "smart" reputation', 'Have zero measurable impact on motivation', 'Only affect children under age 6'], correctAnswer: 'Decrease resilience because children subsequently avoid difficult challenges to protect their "smart" reputation', hint: 'When praise targets innate intelligence, any subsequent error feels like proof of unworthiness.' },
            { id: 'q2', type: 'mcq', prompt: 'When your child states with conviction: "I just can\'t do quadratic equations," which parental phrasing most effectively models a growth mindset?', options: ['"Don\'t worry, I was never a math person either."', '"You can\'t do them YET — let\'s figure out which specific step is tripping you up right now."', '"Math is just impossible for some people, just try to get a C."', '"If you don\'t get an A, you won\'t get into college."'], correctAnswer: '"You can\'t do them YET — let\'s figure out which specific step is tripping you up right now."', hint: 'The word "YET" reframes current struggle from a permanent limitation into a temporary stage of learning.' },
            { id: 'q3', type: 'open-ended', prompt: 'Describe an authentic moment this past month where you personally made an error or struggled with a difficult task in front of your child. How did you react in front of them, and how did that model handling mistakes?', hint: 'Children learn how to treat their own errors by observing how parents handle their own daily frustrations.' },
            { id: 'q4', type: 'open-ended', prompt: 'Write down two growth-mindset reflection questions you can bring to dinner conversations to normalize productive struggle and intellectual curiosity as a family value.', hint: 'For example: "What was something tricky you tried today?" or "What mistake taught you something interesting today?"' },
        ],
    },
};

// POST /:id/assign-to-class — Assign a Library item to a teacher's class
// ─────────────────────────────────────────────────────────────────────────────
// Authorization: authenticated teacher; must own the target class.
// Seeding: if the library item is not yet in the DB, inserts it with the
//          authenticated teacher as owner (on-demand seeding).
// Idempotency: assigning the same item to the same class twice is a no-op.
// Student access: sets status='published' + class_id so the existing student
//                 assignment query (JOIN enrollments) surfaces it automatically.
router.post('/:id/assign-to-class', requireAuth, requireRole('teacher'), async (req: AuthRequest, res) => {
    try {
        const libraryItemId = req.params.id;
        const { classId } = req.body;

        // ── 1. Validate inputs ────────────────────────────────────────────────
        if (!classId || typeof classId !== 'string' || classId.trim() === '') {
            return res.status(400).json({ success: false, error: 'BAD_REQUEST', message: 'classId is required.' });
        }
        const finalClassId = classId.trim();

        const authenticatedTeacherId = req.user?.id;
        if (!authenticatedTeacherId) {
            return res.status(401).json({ success: false, error: 'UNAUTHORIZED', message: 'Authentication required.' });
        }

        // ── 2. Server-side authorization: teacher must own/be in the class ────
        const teacherOwnsClass = await isTeacherInClass(authenticatedTeacherId, finalClassId);
        if (!teacherOwnsClass) {
            return res.status(403).json({
                success: false,
                error: 'FORBIDDEN',
                message: 'Forbidden: You are not authorized to assign to this class.',
            });
        }

        // ── 3. Verify the class exists ─────────────────────────────────────────
        const classRow = await db.get(
            `SELECT id, name, teacher_id FROM classes WHERE id = ?`,
            finalClassId
        );
        if (!classRow) {
            return res.status(404).json({ success: false, error: 'NOT_FOUND', message: 'Class not found.' });
        }

        // ── 4. Derive DB assignment ID scoped to this teacher and class ──────
        // Convention: lib-{cleanItemId}-{teacherId}-{classId}
        // This allows teachers to independently assign library items to each of
        // their classes without collisions or overwriting existing assignments.
        const cleanItemId = libraryItemId.replace(/^lib-/, '');
        const safeTeacherSuffix = authenticatedTeacherId.replace(/[^a-zA-Z0-9_-]/g, '');
        const safeClassSuffix = finalClassId.replace(/[^a-zA-Z0-9_-]/g, '');
        const dbAssignmentId = `lib-${cleanItemId}-${safeTeacherSuffix}-${safeClassSuffix}`;

        // ── 5. Look up the library catalog definition or existing assignment ──
        const canonicalLibraryId = libraryItemId.startsWith('lib-') ? libraryItemId : `lib-${libraryItemId}`;
        const catalogItem = LIBRARY_CATALOG[canonicalLibraryId]
            || LIBRARY_CATALOG[libraryItemId]
            || LIBRARY_CATALOG[cleanItemId];

        let sourceAssignment: any = null;
        if (!catalogItem) {
            sourceAssignment = await db.get(`SELECT * FROM assignments WHERE id = ?`, libraryItemId);
        }

        // ── 6. Check if assignment already exists in DB ────────────────────────
        let existing: any = null;

        if (sourceAssignment && !libraryItemId.startsWith('lib-')) {
            // Direct assignment (e.g., generated or created draft): update in-place without creating a duplicate
            existing = sourceAssignment;
        } else {
            existing = await db.get(
                `SELECT id, teacher_id, class_id, status, revision FROM assignments WHERE id = ?`,
                dbAssignmentId
            );

            if (!existing) {
                // Backward compatibility check for pre-scoped ID
                const legacyId = `lib-${libraryItemId}-${safeTeacherSuffix}`;
                const legacy = await db.get(
                    `SELECT id, teacher_id, class_id, status, revision FROM assignments WHERE id = ?`,
                    legacyId
                );
                if (legacy && legacy.class_id === finalClassId) {
                    existing = legacy;
                }
            }
        }

        const targetAssignmentId = existing ? existing.id : dbAssignmentId;

        if (!existing && (catalogItem || sourceAssignment)) {
            // ── 6a. Seed the assignment into DB for this teacher & class ───────
            try {
                await db.run(`
                    INSERT INTO users (id, name, email, role)
                    VALUES (?, 'Elora Teacher', ?, 'teacher')
                    ON CONFLICT (id) DO NOTHING
                `, authenticatedTeacherId, `teacher_${authenticatedTeacherId}@elora.com`);
            } catch (e) {
                console.warn('[assign-to-class] Self-healing user upsert warning:', e);
            }

            const title = catalogItem?.title || sourceAssignment?.title;
            const description = catalogItem?.description || sourceAssignment?.description || '';
            const difficulty = catalogItem?.difficulty || sourceAssignment?.difficulty || 'Foundational';
            const rewardXp = catalogItem?.reward_xp || sourceAssignment?.reward_xp || 150;
            const questions = catalogItem?.questions || (
                sourceAssignment?.questions
                    ? (typeof sourceAssignment.questions === 'string' ? JSON.parse(sourceAssignment.questions) : sourceAssignment.questions)
                    : []
            );
            const subject = catalogItem?.subject || sourceAssignment?.subject || 'General';

            const dueDate = new Date(Date.now() + 7 * 86400000).toISOString(); // 1 week from now
            await db.run(
                `INSERT INTO assignments
                    (id, teacher_id, class_id, title, description, difficulty, reward_xp, questions,
                     status, assignment_mode, due_date, revision, subject, source_material, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'published', 'standard', ?, 1, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
                dbAssignmentId,
                authenticatedTeacherId,
                finalClassId,
                title,
                description,
                difficulty,
                rewardXp,
                JSON.stringify(questions || []),
                dueDate,
                subject,
                `library:${canonicalLibraryId}`
            );

            console.info('[assign-to-class] Library item seeded and assigned', {
                dbAssignmentId, teacherId: authenticatedTeacherId, classId: finalClassId, title,
            });

            existing = await db.get(`SELECT id, teacher_id, class_id, status, revision FROM assignments WHERE id = ?`, dbAssignmentId);
        } else if (!existing) {
            // Library item not found in catalog and not in DB
            return res.status(404).json({
                success: false, error: 'NOT_FOUND', message: `Library item '${libraryItemId}' not found in catalog.`,
            });
        } else {
            // Assignment already in DB — validate teacher ownership before mutating
            const canManage = await canTeacherManageAssignment(authenticatedTeacherId, existing);
            if (!canManage) {
                return res.status(403).json({
                    success: false, error: 'FORBIDDEN',
                    message: "Forbidden: You do not have permission to modify this assignment.",
                });
            }

            // ── 6b. Idempotency: already assigned to the same class ────────────
            if (existing.class_id === finalClassId && existing.status === 'published') {
                const classInfo = await db.get(`SELECT name FROM classes WHERE id = ?`, finalClassId);
                return res.status(200).json({
                    success: true,
                    alreadyAssigned: true,
                    message: `Assignment is already assigned to this class.`,
                    assignmentId: existing.id,
                    classId: finalClassId,
                    className: classInfo?.name || classRow.name,
                });
            }

            // ── 6c. Update class_id and publish ──────────────────────────────
            await db.run(
                `UPDATE assignments SET class_id = ?, status = 'published', updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
                finalClassId, existing.id
            );
        }

        // ── 7. Initialize assignment_attempts for enrolled students (idempotent) ─
        try {
            const enrolledStudents = await db.all(
                `SELECT student_id FROM enrollments WHERE class_id = ? AND status = 'active'`,
                finalClassId
            );
            for (const row of enrolledStudents || []) {
                await db.run(
                    `INSERT INTO assignment_attempts (id, assignment_id, student_id, status, updated_at)
                     VALUES (?, ?, ?, 'not_started', CURRENT_TIMESTAMP)
                     ON CONFLICT (assignment_id, student_id) DO NOTHING`,
                    randomUUID(), targetAssignmentId, row.student_id
                );
            }
        } catch (attemptErr) {
            console.warn('[assign-to-class] assignment_attempts initialization warning:', attemptErr);
        }

        // ── 8. Return success ─────────────────────────────────────────────────
        const updatedAssignment = await db.get(`SELECT * FROM assignments WHERE id = ?`, targetAssignmentId);
        let parsedQuestions: any[] = [];
        try {
            if (updatedAssignment?.questions) {
                parsedQuestions = typeof updatedAssignment.questions === 'string'
                    ? JSON.parse(updatedAssignment.questions)
                    : updatedAssignment.questions;
            }
        } catch { parsedQuestions = []; }

        console.info('[assign-to-class] Success', {
            assignmentId: targetAssignmentId, teacherId: authenticatedTeacherId, classId: finalClassId, className: classRow.name,
        });

        return res.status(200).json({
            success: true,
            message: `Assignment successfully assigned to ${classRow.name}.`,
            assignmentId: targetAssignmentId,
            classId: finalClassId,
            className: classRow.name,
            assignment: {
                ...updatedAssignment,
                questions: parsedQuestions,
                revision: Number(updatedAssignment?.revision ?? 1),
                updatedAt: updatedAssignment?.updated_at || new Date().toISOString(),
            },
        });
    } catch (error: any) {
        console.error('[assign-to-class] Error:', error);
        return res.status(500).json({
            success: false, error: 'INTERNAL_ERROR',
            message: error instanceof Error ? error.message : 'Internal server error in assign-to-class.',
        });
    }
});

export default router;

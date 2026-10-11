import { Router, type Response } from 'express';
import { db, executeTransaction } from '../database.js';
import { evaluateSubmission, gradeSubmissionWithAI } from '../services/aiGradingService.js';
import { randomUUID } from 'crypto';
import { syncStudentSubmissionToGoogle } from '../controllers/googleClassroom.js';
import { recordLearnerEvidence } from '../services/learningProfileService.js';
import { requireAuth, requireRole, type AuthRequest } from '../middleware/auth.js';
import { canTeacherManageAssignment } from '../services/classroomAuth.js';

const router = Router();

// Submission endpoints are user-scoped. Client-provided student_id and status values
// are never an authorization source.

const STUDENT_FORBIDDEN_QUESTION_KEYS = new Set([
    "answer", "answers", "answertext", "studentanswer", "correctanswer", "correctoptionindex",
    "correctindex", "correctchoice", "answerkey", "expectedanswer", "expectedoptionindex",
    "iscorrect", "correctness", "modelanswer", "modelsolution", "rubric", "rubriccriteria",
    "gradingrubric", "gradingkey", "solution", "solutionsteps", "workedsolution",
    "explanation", "reasoning", "answerexplanation", "correctexplanation",
]);

function toStudentSafeQuestion(question: any): any {
    const sanitize = (value: any): any => {
        if (Array.isArray(value)) return value.map(sanitize);
        if (!value || typeof value !== "object") return value;
        return Object.fromEntries(Object.entries(value)
            .filter(([key]) => {
                const normalized = key.toLowerCase().replace(/[_\s-]/g, "");
                return !STUDENT_FORBIDDEN_QUESTION_KEYS.has(normalized)
                    && !normalized.includes("correct")
                    && !normalized.includes("rubric")
                    && !normalized.includes("modelanswer")
                    && !normalized.includes("modelsolution")
                    && !normalized.includes("expectedanswer")
                    && !normalized.includes("expectedoption")
                    && !normalized.includes("answerkey")
                    && !normalized.includes("grading")
                    && !normalized.includes("solution")
                    && !normalized.includes("explanation")
                    && !normalized.includes("reasoning");
            })
            .map(([key, nested]) => [key, sanitize(nested)]));
    };
    return sanitize(question && typeof question === "object" ? question : {});
}

async function getAssignmentForSubmission(assignmentId: string): Promise<any | null> {
    if (!assignmentId) return null;
    return await db.get("SELECT * FROM assignments WHERE id = ?", assignmentId) as any || null;
}

async function canStudentAccessAssignment(studentId: string, assignment: any): Promise<boolean> {
    if (!studentId || !assignment || assignment.status !== "published") return false;
    if (!assignment.class_id) return true;
    const enrollment = await db.get(
        "SELECT 1 FROM enrollments WHERE class_id = ? AND student_id = ? AND status = 'active'",
        assignment.class_id,
        studentId,
    );
    return Boolean(enrollment);
}

async function canTeacherAccessAssignment(teacherId: string, assignment: any): Promise<boolean> {
    if (!teacherId || !assignment) return false;
    return await canTeacherManageAssignment(teacherId, assignment);
}

// POST / - Create or update the authenticated student's own draft submission.
router.post("/", requireAuth, requireRole("student"), async (req: AuthRequest, res: Response) => {
    try {
        const studentId = req.user!.id;
        const assignmentId = typeof req.body?.assignment_id === "string" ? req.body.assignment_id.trim() : "";
        const content = typeof req.body?.content === "string" ? req.body.content : "";
        const requestedId = typeof req.body?.id === "string" ? req.body.id.trim() : "";

        if (!assignmentId || !content.trim()) {
            return res.status(400).json({ error: "assignment_id and non-empty content are required" });
        }
        if (content.length > 200000) {
            return res.status(413).json({ error: "Submission content exceeds the allowed size" });
        }

        const assignment = await getAssignmentForSubmission(assignmentId);
        if (!await canStudentAccessAssignment(studentId, assignment)) {
            return res.status(403).json({ error: "You do not have access to submit this assignment" });
        }

        const submissionId = requestedId || randomUUID();
        const existing = await db.get("SELECT * FROM submissions WHERE id = ?", submissionId) as any;
        if (existing && existing.student_id !== studentId) {
            return res.status(404).json({ error: "Submission not found" });
        }
        if (existing && existing.assignment_id !== assignmentId) {
            return res.status(400).json({ error: "Submission does not belong to this assignment" });
        }
        if (existing && ["submitted", "completed", "graded", "pending"].includes(String(existing.status).toLowerCase())) {
            return res.status(409).json({ error: "This submission has already been turned in" });
        }

        if (existing) {
            await db.run(
                "UPDATE submissions SET content = ?, status = 'draft' WHERE id = ? AND student_id = ? AND assignment_id = ? AND status NOT IN ('submitted', 'completed', 'graded', 'pending')",
                content, submissionId, studentId, assignmentId,
            );
        } else {
            await db.run(
                "INSERT INTO submissions (id, assignment_id, student_id, content, status) VALUES (?, ?, ?, ?, 'draft')",
                submissionId, assignmentId, studentId, content,
            );
        }

        const updated = await db.get(
            "SELECT id, assignment_id, student_id, content, status, score, total_score, feedback, submitted_at FROM submissions WHERE id = ? AND student_id = ?",
            submissionId, studentId,
        );
        return res.status(existing ? 200 : 201).json(updated);
    } catch (error: any) {
        console.error("Error saving submission draft:", error);
        return res.status(500).json({ error: "Failed to save submission draft" });
    }
});

// GET /assignment/:assignmentId/student/:studentId - own student submission or authorized teacher review.
router.get("/assignment/:assignmentId/student/:studentId", requireAuth, async (req: AuthRequest, res: Response) => {
    try {
        const { assignmentId, studentId } = req.params;
        const viewer = req.user!;
        const assignment = await getAssignmentForSubmission(assignmentId);
        if (!assignment) return res.status(404).json({ error: "Assignment not found" });

        if (viewer.role === "student") {
            if (viewer.id !== studentId) return res.status(404).json({ error: "Submission not found" });
        } else if (viewer.role === "teacher") {
            if (!await canTeacherAccessAssignment(viewer.id, assignment)) {
                return res.status(403).json({ error: "You do not have permission to view these submissions" });
            }
        } else {
            return res.status(403).json({ error: "Role is not permitted to view submissions" });
        }

        const submission = await db.get(
            "SELECT * FROM submissions WHERE assignment_id = ? AND student_id = ?",
            assignmentId, studentId,
        ) as any;
        if (!submission) return res.status(404).json({ error: "Submission not found" });

        // Evaluation records are optional in some supported database fixtures
        // and older installs. Submission detail must still return the saved work.
        let evaluation: any = null;
        try {
            evaluation = await db.get(
                "SELECT * FROM evaluations WHERE submission_id = ? ORDER BY created_at DESC LIMIT 1",
                submission.id,
            );
        } catch (evaluationError: any) {
            const message = String(evaluationError?.message || evaluationError || '').toLowerCase();
            if (!message.includes('no such table') && !message.includes('does not exist')) {
                throw evaluationError;
            }
        }
        const questions = assignment.questions
            ? (typeof assignment.questions === "string" ? JSON.parse(assignment.questions) : assignment.questions)
            : [];
        const visibleQuestions = viewer.role === "teacher"
            ? questions
            : (Array.isArray(questions) ? questions.map(toStudentSafeQuestion) : []);

        return res.json({ submission, questions: visibleQuestions, evaluation: evaluation || null });
    } catch (error: any) {
        console.error("Error fetching submission detail:", error);
        return res.status(500).json({ error: "Failed to fetch submission detail" });
    }
});

// GET /assignment/:assignmentId - only the owning/classroom teacher may list submissions.
router.get("/assignment/:assignmentId", requireAuth, requireRole("teacher"), async (req: AuthRequest, res: Response) => {
    try {
        const assignment = await getAssignmentForSubmission(req.params.assignmentId);
        if (!assignment) return res.status(404).json({ error: "Assignment not found" });
        if (!await canTeacherAccessAssignment(req.user!.id, assignment)) {
            return res.status(403).json({ error: "You do not have permission to view these submissions" });
        }

        const submissions = await db.all(
            "SELECT id, assignment_id, student_id, status, score, total_score, feedback, submitted_at, created_at FROM submissions WHERE assignment_id = ?",
            req.params.assignmentId,
        );
        return res.json(submissions);
    } catch (error: any) {
        console.error("Error fetching submissions:", error);
        return res.status(500).json({ error: "Failed to fetch submissions" });
    }
});

// POST /:id/ai-check - formative feedback on the authenticated student's own draft.
router.post("/:id/ai-check", requireAuth, requireRole("student"), async (req: AuthRequest, res: Response) => {
    try {
        const submissionId = req.params.id;
        const studentId = req.user!.id;
        const submission = await db.get("SELECT * FROM submissions WHERE id = ? AND student_id = ?", submissionId, studentId) as any;
        if (!submission) return res.status(404).json({ error: "Submission not found" });
        if (String(submission.status).toLowerCase() !== "draft") {
            return res.status(409).json({ error: "Formative checks are available only for draft work" });
        }
        if (Number(submission.ai_check_count || 0) >= 3) {
            return res.status(403).json({ error: "Check limit reached" });
        }
        const assignment = await getAssignmentForSubmission(submission.assignment_id);
        if (!await canStudentAccessAssignment(studentId, assignment)) {
            return res.status(403).json({ error: "You do not have access to this assignment" });
        }

        const rubric = String(assignment.rubric || "").trim();
        if (rubric.length < 20) {
            return res.status(422).json({ error: "A usable grading rubric is not configured for this assignment" });
        }
        const currentContent = String(submission.content || "").trim();
        if (!currentContent) return res.status(400).json({ error: "There is no draft content to review" });

        const evaluation = await evaluateSubmission(rubric, currentContent, true);
        const updated = await db.run(
            "UPDATE submissions SET ai_check_count = COALESCE(ai_check_count, 0) + 1 WHERE id = ? AND student_id = ? AND status = 'draft' AND COALESCE(ai_check_count, 0) < 3",
            submissionId, studentId,
        ) as any;
        const changed = typeof updated?.changes === "number" ? updated.changes : updated?.rowCount;
        if (changed === 0) return res.status(409).json({ error: "Draft state changed. Reload your submission and retry." });

        const evalId = randomUUID();
        await db.run(
            "INSERT INTO evaluations (id, submission_id, score, ai_feedback, evaluation_type, draft_content) VALUES (?, ?, ?, ?, ?, ?)",
            evalId, submissionId, evaluation.score ?? null, evaluation.ai_feedback || "", "formative", currentContent,
        );
        return res.json(evaluation);
    } catch (error: any) {
        console.error("Error performing AI check:", error);
        return res.status(502).json({ error: "Failed to perform AI check" });
    }
});

// POST /:id/submit - submit and grade only the authenticated student's own work.
router.post("/:id/submit", requireAuth, requireRole("student"), async (req: AuthRequest, res: Response) => {
    try {
        const submissionId = req.params.id;
        const studentId = req.user!.id;
        const submission = await db.get("SELECT * FROM submissions WHERE id = ? AND student_id = ?", submissionId, studentId) as any;
        if (!submission) return res.status(404).json({ error: "Submission not found" });

        const currentStatus = String(submission.status || "").toLowerCase();
        if (["graded", "completed", "submitted", "pending"].includes(currentStatus)) {
            return res.status(200).json({
                success: true,
                submission: {
                    id: submission.id,
                    assignment_id: submission.assignment_id,
                    status: submission.status,
                    score: submission.score ?? null,
                    total_score: submission.total_score ?? null,
                    feedback: submission.feedback ?? null,
                },
                score: submission.score ?? null,
                feedback: submission.feedback ?? null,
                xpAwarded: 0,
                awarded_xp: 0,
                status: currentStatus === "pending" || currentStatus === "submitted" ? "pending" : "graded",
                idempotent: true,
            });
        }

        const assignment = await getAssignmentForSubmission(submission.assignment_id);
        if (!await canStudentAccessAssignment(studentId, assignment)) {
            return res.status(403).json({ error: "You do not have access to submit this assignment" });
        }

        const submittedContent = typeof req.body?.content === "string"
            ? req.body.content
            : String(submission.content || "");
        if (!submittedContent.trim()) return res.status(400).json({ error: "Submission content is required" });
        if (submittedContent.length > 200000) return res.status(413).json({ error: "Submission content exceeds the allowed size" });

        const rubric = String(assignment.rubric || "").trim();
        if (rubric.length < 20) {
            await db.run(
                "UPDATE submissions SET content = ?, status = 'pending', score = NULL, total_score = NULL, feedback = ?, submitted_at = CURRENT_TIMESTAMP WHERE id = ? AND student_id = ? AND status = 'draft'",
                submittedContent, "This submission is awaiting review because a usable grading rubric was not provided.", submissionId, studentId,
            );
            return res.status(200).json({
                submissionId, score: null, feedback: "This submission is awaiting review because a usable grading rubric was not provided.",
                xpAwarded: 0, awarded_xp: 0, status: "pending", awaitingReview: true,
            });
        }

        const aiResult = await gradeSubmissionWithAI(
            {
                title: assignment.title,
                description: assignment.description,
                rubric,
                questions: assignment.questions,
            },
            submittedContent,
        );
        const rawScore = aiResult?.score;
        const numericScore = rawScore === null || rawScore === undefined ? null : Number(rawScore);
        const validScore = numericScore !== null && Number.isFinite(numericScore) && numericScore >= 0 && numericScore <= 100
            ? numericScore
            : null;
        const feedback = String(aiResult?.feedback || "");

        const persisted = await executeTransaction(async () => {
            const finalStatus = validScore === null ? "pending" : "graded";
            const update = await db.run(
                "UPDATE submissions SET content = ?, status = ?, score = ?, total_score = ?, feedback = ?, submitted_at = CURRENT_TIMESTAMP WHERE id = ? AND student_id = ? AND status = 'draft'",
                submittedContent, finalStatus, validScore, validScore, feedback, submissionId, studentId,
            ) as any;
            const changed = typeof update?.changes === "number" ? update.changes : update?.rowCount;
            if (changed === 0) return false;

            const evalId = randomUUID();
            await db.run(
                "INSERT INTO evaluations (id, submission_id, score, ai_feedback, evaluation_type) VALUES (?, ?, ?, ?, ?)",
                evalId, submissionId, validScore, feedback, "summative",
            );

            if (validScore !== null) {
                const rewardXp = Number(assignment.reward_xp || 100);
                const xpToAward = Math.round(Math.max(0, Math.min(100, validScore)) / 100 * rewardXp);
                await db.run(
                    "UPDATE users SET total_xp = COALESCE(total_xp, 0) + ? WHERE id = ?",
                    xpToAward, studentId,
                );
            }
            return true;
        });

        if (!persisted) {
            const latest = await db.get(
                "SELECT id, assignment_id, status, score, total_score, feedback FROM submissions WHERE id = ? AND student_id = ?",
                submissionId, studentId,
            ) as any;
            return res.status(200).json({
                success: true, submission: latest, score: latest?.score ?? null, feedback: latest?.feedback ?? null,
                xpAwarded: 0, awarded_xp: 0, status: "graded", idempotent: true,
            });
        }

        const updatedUser = await db.get("SELECT total_xp FROM users WHERE id = ?", studentId) as any;
        const xpAwarded = validScore === null ? 0 : Math.round(Math.max(0, Math.min(100, validScore)) / 100 * Number(assignment.reward_xp || 100));
        const updatedSubmission = await db.get(
            "SELECT id, assignment_id, student_id, status, score, total_score, feedback, submitted_at FROM submissions WHERE id = ? AND student_id = ?",
            submissionId, studentId,
        ) as any;
        return res.json({
            success: true,
            submission: updatedSubmission,
            score: validScore,
            feedback,
            isPassing: validScore !== null && validScore >= 50,
            xpAwarded,
            awarded_xp: xpAwarded,
            new_total_xp: Number(updatedUser?.total_xp || 0),
            badge: assignment.reward_badge,
            status: validScore === null ? "pending" : "graded",
            awaitingReview: validScore === null,
            wrongItems: [],
        });
    } catch (error: any) {
        console.error("Error submitting and grading assignment:", error);
        return res.status(500).json({ error: "Failed to submit assignment" });
    }
});

// POST /:id/grade - Summative grading by teacher (auth required: teacher only)
router.post('/:id/grade', requireAuth, requireRole('teacher'), async (req: AuthRequest, res: Response) => {
    try {
        const submissionId = req.params.id;
        const { score: reqScore, feedback: reqFeedback } = req.body || {};
        const submission = await db.get(`SELECT * FROM submissions WHERE id = ?`, submissionId);
        
        if (!submission) {
            return res.status(404).json({ error: 'Submission not found' });
        }

        const assignment = await getAssignmentForSubmission(submission.assignment_id);
        if (!assignment) {
            return res.status(404).json({ error: 'Assignment not found' });
        }
        if (!await canTeacherAccessAssignment(req.user!.id, assignment)) {
            return res.status(403).json({ error: 'You do not have permission to grade this assignment' });
        }
        if (submission.status === 'graded' || submission.status === 'completed') {
            return res.status(409).json({ error: 'This submission has already been graded' });
        }

        let finalScore = reqScore;
        let finalFeedback = reqFeedback;

        // If no score was explicitly provided by teacher, run LLM auto-grading
        if (finalScore === undefined || finalScore === null || isNaN(Number(finalScore))) {
            const aiResult = await gradeSubmissionWithAI(
                {
                    title: assignment?.title,
                    description: assignment?.description,
                    rubric: assignment?.rubric,
                    questions: assignment?.questions,
                },
                submission.content || ''
            );
            finalScore = aiResult.score;
            finalFeedback = aiResult.feedback;
        }

        const isTeacherExplicit = reqScore !== undefined && reqScore !== null;
        if (finalScore === null) {
            const persisted = await executeTransaction(async () => {
                const update = await db.run(
                    "UPDATE submissions SET status = 'pending', score = NULL, total_score = NULL, feedback = ? WHERE id = ? AND status NOT IN ('graded', 'completed')",
                    finalFeedback || '', submissionId,
                ) as any;
                const changed = typeof update?.changes === "number" ? update.changes : update?.rowCount;
                if (changed === 0) return false;

                const evalId = randomUUID();
                await db.run(
                    "INSERT INTO evaluations (id, submission_id, score, ai_feedback, evaluation_type) VALUES (?, ?, ?, ?, ?)",
                    evalId, submissionId, null, finalFeedback || "", "summative",
                );
                return true;
            });
            if (!persisted) {
                return res.status(409).json({ error: "This submission was already finalized by another request" });
            }
            return res.json({
                evaluation: { score: null, ai_feedback: finalFeedback },
                score: null,
                feedback: finalFeedback,
                xpAwarded: 0,
                status: "pending",
            });
        }

        const numScore = Number(finalScore);
        if (!Number.isFinite(numScore) || numScore < 0 || numScore > 100) {
            return res.status(400).json({ error: "Teacher score must be between 0 and 100" });
        }

        const conceptId = assignment?.topic_tag || assignment?.subject || "Core Concept";
        const rewardXp = Number(assignment?.reward_xp || 100);
        const xpToAward = Math.round(Math.max(0, Math.min(100, numScore)) / 100 * rewardXp);
        // Claim the grade and award XP in one transaction, so concurrent requests
        // cannot both grade the same pending submission and award duplicate rewards.
        const persisted = await executeTransaction(async () => {
            const update = await db.run(
                "UPDATE submissions SET status = 'graded', score = ?, total_score = ?, feedback = ? WHERE id = ? AND status NOT IN ('graded', 'completed')",
                numScore, numScore, finalFeedback || "", submissionId,
            ) as any;
            const changed = typeof update?.changes === "number" ? update.changes : update?.rowCount;
            if (changed === 0) return false;

            const evalId = randomUUID();
            await db.run(
                "INSERT INTO evaluations (id, submission_id, score, ai_feedback, evaluation_type) VALUES (?, ?, ?, ?, ?)",
                evalId, submissionId, numScore, finalFeedback || "", "summative",
            );
            await db.run(
                "UPDATE users SET total_xp = COALESCE(total_xp, 0) + ? WHERE id = ?",
                xpToAward, submission.student_id,
            );
            return true;
        });
        if (!persisted) {
            return res.status(409).json({ error: "This submission was already graded by another request" });
        }

        await recordLearnerEvidence({
            studentId: submission.student_id,
            assignmentId: submission.assignment_id,
            questionId: "overall",
            attemptId: submissionId,
            conceptId,
            outcome: numScore >= 80 ? "correct" : (numScore >= 40 ? "partial" : "incorrect"),
            awardedPoints: numScore,
            maxPoints: 100,
            sourceType: isTeacherExplicit ? "teacher_review" : "open_ended_rubric",
            gradingSource: isTeacherExplicit ? "teacher" : "ai",
            confidenceClass: "high",
            isTeacherOverride: isTeacherExplicit,
            feedback: finalFeedback,
        });

        const isPassing = numScore >= 50;
        const scorePercent = numScore;
        const updatedUser = await db.get("SELECT total_xp FROM users WHERE id = ?", submission.student_id) as any;

        // If assignment is synced to Google Classroom, push grade back to Google Classroom in background
        if (assignment?.google_coursework_id) {
            (async () => {
                try {
                    const student = await db.get(`SELECT email FROM users WHERE id = ?`, submission.student_id);
                    if (student?.email) {
                        await syncStudentSubmissionToGoogle(
                            assignment.teacher_id,
                            assignment.class_id,
                            assignment.google_coursework_id,
                            student.email,
                            numScore,
                            finalFeedback
                        );
                    }
                } catch (err) {
                    console.error('[Google Grade Sync Error]', err);
                }
            })();
        }

        res.json({
            success: true,
            evaluation: { score: numScore, ai_feedback: finalFeedback },
            score: numScore,
            feedback: finalFeedback,
            xpAwarded: xpToAward,
            awarded_xp: xpToAward,
            new_total_xp: updatedUser?.total_xp || 0,
            badge: assignment?.reward_badge,
            status: 'graded'
        });
    } catch (error: any) {
        console.error('Error grading:', error);
        res.status(500).json({ error: 'Failed to grade submission' });
    }
});

export default router;

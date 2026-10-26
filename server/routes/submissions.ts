import { Router } from 'express';
import { db } from '../database.js';
import { evaluateSubmission, gradeSubmissionWithAI } from '../services/aiGradingService.js';
import { randomUUID } from 'crypto';
import { syncStudentSubmissionToGoogle } from '../controllers/googleClassroom.js';
import { recordLearnerEvidence } from '../services/learningProfileService.js';
import { requireAuth, requireRole, type AuthRequest } from '../middleware/auth.js';
import { isTeacherInClass } from '../services/classroomAuth.js';

const router = Router();

// ── Local helpers ────────────────────────────────────────────────────────────

/** True if the caller is the owner of assignment or a co-teacher of its class.
 *  Mirrors the same rule used in GET /:id of assignments.ts.
 */
async function callerCanManageAssignment(
    userId: string,
    assignment: { teacher_id?: string | null; class_id?: string | null }
): Promise<boolean> {
    if (!userId) return false;
    if (assignment.teacher_id && assignment.teacher_id === userId) return true;
    if (assignment.class_id) {
        return isTeacherInClass(userId, assignment.class_id);
    }
    return false;
}

/** True if student is actively enrolled in the assignment's class.
 *  If class_id is null the assignment has no class restriction → treat as enrolled.
 */
async function studentIsEnrolled(studentId: string, assignment: { class_id?: string | null }): Promise<boolean> {
    if (!assignment.class_id) return true;
    const row = await db.get(
        `SELECT 1 FROM enrollments WHERE class_id = ? AND student_id = ? AND status = 'active'`,
        assignment.class_id, studentId
    );
    return !!row;
}

// ── B1: POST / — students only, strong ownership enforcement ─────────────────
// POST / - Create or update a draft submission
router.post('/', requireAuth, requireRole('student'), async (req: AuthRequest, res) => {
    try {
        const callerId = req.user!.id;
        const { id, assignment_id, content, status } = req.body;

        if (status !== undefined && status !== 'draft') {
            return res.status(400).json({ error: 'INVALID_STATUS' });
        }

        // Ignore any body student_id — always use the authenticated caller.
        const bodyStudentId = req.body.student_id;
        if (bodyStudentId && bodyStudentId !== callerId) {
            return res.status(403).json({ error: 'FORBIDDEN' });
        }
        const student_id = callerId;

        if (!assignment_id || !content) {
            return res.status(400).json({ error: 'Missing required fields' });
        }

        // Assignment must exist and be published.
        const assignment = await db.get(`SELECT * FROM assignments WHERE id = ?`, assignment_id);
        if (!assignment) {
            return res.status(404).json({ error: 'Assignment not found' });
        }
        if (assignment.status !== 'published') {
            return res.status(403).json({ error: 'FORBIDDEN' });
        }

        // Student must be actively enrolled (null class_id → no restriction).
        const enrolled = await studentIsEnrolled(student_id, assignment);
        if (!enrolled) {
            return res.status(403).json({ error: 'FORBIDDEN' });
        }

        const submissionId = id || randomUUID();
        const submissionStatus = status || 'draft';

        // If an existing submission id is supplied it must belong to this student
        // and must not be 'completed' or 'graded'.
        const existing = await db.get(`SELECT * FROM submissions WHERE id = ?`, submissionId);
        if (existing) {
            if (existing.student_id !== student_id) {
                return res.status(403).json({ error: 'FORBIDDEN' });
            }
            if (existing.status === 'completed' || existing.status === 'graded') {
                return res.status(403).json({ error: 'FORBIDDEN' });
            }
            await db.run(
                `UPDATE submissions SET content = ?, status = ? WHERE id = ?`,
                content, submissionStatus, submissionId
            );
        } else {
            await db.run(
                `INSERT INTO submissions (id, assignment_id, student_id, content, status) VALUES (?, ?, ?, ?, ?)`,
                submissionId, assignment_id, student_id, content, submissionStatus
            );
        }

        const updated = await db.get(`SELECT * FROM submissions WHERE id = ?`, submissionId);
        res.json(updated);
    } catch (error: any) {
        console.error('Error saving submission:', error);
        res.status(500).json({ error: 'Failed to save submission' });
    }
});

// ── B2: GET /assignment/:assignmentId/student/:studentId ─────────────────────
// requireAuth + requireRole('teacher') + owner or co-teacher of assignment's class.
router.get('/assignment/:assignmentId/student/:studentId', requireAuth, requireRole('teacher'), async (req: AuthRequest, res) => {
    try {
        const { assignmentId, studentId } = req.params;

        const assignment = await db.get(`SELECT * FROM assignments WHERE id = ?`, assignmentId);
        if (!assignment) {
            return res.status(404).json({ error: 'Assignment not found' });
        }

        const canManage = await callerCanManageAssignment(req.user!.id, assignment);
        if (!canManage) {
            return res.status(403).json({ error: 'FORBIDDEN' });
        }

        const submission = await db.get(
            `SELECT * FROM submissions WHERE assignment_id = ? AND student_id = ?`,
            assignmentId, studentId
        );

        if (!submission) {
            return res.status(404).json({ error: 'Submission not found' });
        }

        const evaluation = await db.get(
            `SELECT * FROM evaluations WHERE submission_id = ? ORDER BY created_at DESC LIMIT 1`,
            submission.id
        );

        res.json({
            submission,
            questions: assignment?.questions ? JSON.parse(assignment.questions) : [],
            evaluation: evaluation || null
        });
    } catch (error: any) {
        console.error('Error fetching submission detail:', error);
        res.status(500).json({ error: 'Failed to fetch submission detail' });
    }
});

// ── B3: GET /assignment/:assignmentId — all submissions for an assignment ─────
// requireAuth + requireRole('teacher') + owner or co-teacher check.
router.get('/assignment/:assignmentId', requireAuth, requireRole('teacher'), async (req: AuthRequest, res) => {
    try {
        const { assignmentId } = req.params;

        const assignment = await db.get(`SELECT * FROM assignments WHERE id = ?`, assignmentId);
        if (!assignment) {
            return res.status(404).json({ error: 'Assignment not found' });
        }

        const canManage = await callerCanManageAssignment(req.user!.id, assignment);
        if (!canManage) {
            return res.status(403).json({ error: 'FORBIDDEN' });
        }

        const submissions = await db.all(
            `SELECT * FROM submissions WHERE assignment_id = ?`,
            assignmentId
        );
        res.json(submissions);
    } catch (error: any) {
        console.error('Error fetching submissions:', error);
        res.status(500).json({ error: 'Failed to fetch submissions' });
    }
});

// ── B4: POST /:id/ai-check — student who owns the submission only ─────────────
router.post('/:id/ai-check', requireAuth, async (req: AuthRequest, res) => {
    try {
        const submissionId = req.params.id;
        const submission = await db.get(`SELECT * FROM submissions WHERE id = ?`, submissionId);
        
        if (!submission) {
            return res.status(404).json({ error: 'Submission not found' });
        }

        if (submission.student_id !== req.user!.id) {
            return res.status(403).json({ error: 'FORBIDDEN' });
        }

        if (submission.ai_check_count >= 3) {
            return res.status(403).json({ error: 'Check limit reached' });
        }

        const assignment = await db.get(`SELECT * FROM assignments WHERE id = ?`, submission.assignment_id);
        if (!assignment) {
            return res.status(404).json({ error: 'Assignment not found' });
        }

        const rubric = assignment.rubric || '';
        const current_content = submission.content;

        const evaluation = await evaluateSubmission(rubric, current_content, true);

        // Increment check count
        await db.run(
            `UPDATE submissions SET ai_check_count = ai_check_count + 1 WHERE id = ?`,
            submissionId
        );

        // Record the formative evaluation
        const evalId = randomUUID();
        await db.run(
            `INSERT INTO evaluations (id, submission_id, score, ai_feedback, evaluation_type, draft_content) VALUES (?, ?, ?, ?, ?, ?)`,
            evalId, submissionId, evaluation.score, evaluation.ai_feedback, 'formative', current_content
        );

        res.json(evaluation);
    } catch (error: any) {
        console.error('Error performing AI check:', error);
        res.status(502).json({ error: 'Failed to perform AI check' });
    }
});

// ── B5: POST /:id/submit — student who owns the submission only ───────────────
router.post('/:id/submit', requireAuth, async (req: AuthRequest, res) => {
    try {
        const submissionId = req.params.id;
        const submission = await db.get(`SELECT * FROM submissions WHERE id = ?`, submissionId);
        
        if (!submission) {
            return res.status(404).json({ error: 'Submission not found' });
        }

        if (submission.student_id !== req.user!.id) {
            return res.status(403).json({ error: 'FORBIDDEN' });
        }

        if (submission.status === 'completed' || submission.status === 'graded') {
            return res.status(400).json({ 
                error: 'Assignment already completed.',
                submission 
            });
        }

        const assignment = await db.get(`SELECT * FROM assignments WHERE id = ?`, submission.assignment_id);
        const studentAnswers = submission.content || req.body.content || '';

        // STEP 1: AI Evaluation Hook
        const aiResult = await gradeSubmissionWithAI(
            {
                title: assignment?.title,
                description: assignment?.description,
                rubric: assignment?.rubric,
                questions: assignment?.questions,
            },
            studentAnswers
        );
        const score = aiResult.score;
        const feedback = aiResult.feedback;

        // Record summative evaluation in evaluations table
        const evalId = randomUUID();
        await db.run(
            `INSERT INTO evaluations (id, submission_id, score, ai_feedback, evaluation_type) VALUES (?, ?, ?, ?, ?)`,
            evalId, submissionId, score, feedback, 'summative'
        );

        if (score === null) {
            // Fallback state: AI auto-grading failed, set status to 'pending' and skip XP deposit
            await db.run(
                `UPDATE submissions SET status = 'pending', score = NULL, total_score = NULL, feedback = ?, submitted_at = CURRENT_TIMESTAMP WHERE id = ?`,
                feedback, submissionId
            );

            const updated = await db.get(`SELECT * FROM submissions WHERE id = ?`, submissionId);
            return res.json({
                submission: updated,
                score: null,
                feedback,
                isPassing: false,
                xpAwarded: 0,
                status: 'pending'
            });
        }

        // Update submissions table to store status, score, and feedback natively
        await db.run(
            `UPDATE submissions SET status = 'graded', score = ?, total_score = ?, feedback = ?, submitted_at = CURRENT_TIMESTAMP WHERE id = ?`,
            score, score, feedback, submissionId
        );

        // STEP 2: Conditional XP Distribution
        const isFirstTimeGrading = submission.status !== 'graded';
        const isPassing = score >= 50;
        const rewardXp = assignment?.reward_xp || 100;
        const scorePercent = Math.max(0, Math.min(100, Number(score || 0)));
        const xpToAward = Math.round(rewardXp * (scorePercent / 100));

        if (isFirstTimeGrading) {
            await db.run(
                `UPDATE users SET total_xp = total_xp + ? WHERE id = ?`,
                xpToAward, submission.student_id
            );
        }

        const updatedUser = await db.prepare('SELECT total_xp FROM users WHERE id = ?').get(submission.student_id);
        const updated = await db.get(`SELECT * FROM submissions WHERE id = ?`, submissionId);
        res.json({
            success: true,
            submission: updated,
            score,
            feedback,
            isPassing,
            xpAwarded: isFirstTimeGrading ? xpToAward : 0,
            awarded_xp: isFirstTimeGrading ? xpToAward : 0,
            new_total_xp: updatedUser?.total_xp || 0,
            badge: assignment?.reward_badge,
            status: 'graded',
            wrongItems: Array.isArray(req.body.wrongItems) ? req.body.wrongItems : (Array.isArray(req.body.results) ? req.body.results.filter((r: any) => !r.isCorrect) : []),
        });
    } catch (error: any) {
        console.error('Error submitting and grading assignment:', error);
        res.status(500).json({ error: 'Failed to submit assignment' });
    }
});

// ── B6: POST /:id/grade — teacher only + owner or co-teacher check ────────────
router.post('/:id/grade', requireAuth, requireRole('teacher'), async (req: AuthRequest, res) => {
    try {
        const submissionId = req.params.id;
        const { score: reqScore, feedback: reqFeedback } = req.body || {};
        const submission = await db.get(`SELECT * FROM submissions WHERE id = ?`, submissionId);
        
        if (!submission) {
            return res.status(404).json({ error: 'Submission not found' });
        }

        const assignment = await db.get(`SELECT * FROM assignments WHERE id = ?`, submission.assignment_id);

        // Owner or co-teacher check.
        const canManage = await callerCanManageAssignment(req.user!.id, assignment || {});
        if (!canManage) {
            return res.status(403).json({ error: 'FORBIDDEN' });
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

        if (finalScore === null) {
            const evalId = randomUUID();
            await db.run(
                `INSERT INTO evaluations (id, submission_id, score, ai_feedback, evaluation_type) VALUES (?, ?, ?, ?, ?)`,
                evalId, submissionId, null, finalFeedback || '', 'summative'
            );

            await db.run(
                `UPDATE submissions SET status = 'pending', score = NULL, total_score = NULL, feedback = ? WHERE id = ?`,
                finalFeedback || '', submissionId
            );

            return res.json({
                evaluation: { score: null, ai_feedback: finalFeedback },
                score: null,
                feedback: finalFeedback,
                xpAwarded: 0,
                status: 'pending'
            });
        }

        const numScore = Number(finalScore);

        // Record the summative evaluation
        const evalId = randomUUID();
        await db.run(
            `INSERT INTO evaluations (id, submission_id, score, ai_feedback, evaluation_type) VALUES (?, ?, ?, ?, ?)`,
            evalId, submissionId, numScore, finalFeedback || '', 'summative'
        );

        // Update submission status, score, and feedback in submissions table
        await db.run(
            `UPDATE submissions SET status = 'graded', score = ?, total_score = ?, feedback = ? WHERE id = ?`,
            numScore, numScore, finalFeedback || '', submissionId
        );

        // Record authoritative learner evidence
        const isTeacherExplicit = reqScore !== undefined && reqScore !== null;
        const conceptId = assignment?.topic_tag || assignment?.subject || 'Core Concept';
        await recordLearnerEvidence({
            studentId: submission.student_id,
            assignmentId: submission.assignment_id,
            questionId: 'overall',
            attemptId: submissionId,
            conceptId,
            outcome: numScore >= 80 ? 'correct' : (numScore >= 40 ? 'partial' : 'incorrect'),
            awardedPoints: numScore,
            maxPoints: 100,
            sourceType: isTeacherExplicit ? 'teacher_review' : 'open_ended_rubric',
            gradingSource: isTeacherExplicit ? 'teacher' : 'ai',
            confidenceClass: 'high',
            isTeacherOverride: isTeacherExplicit,
            feedback: finalFeedback,
        });

        // STEP 2: Conditional XP Distribution
        const isFirstTimeGrading = submission.status !== 'graded';
        const isPassing = numScore >= 50;
        const rewardXp = assignment?.reward_xp || 100;
        const scorePercent = Math.max(0, Math.min(100, Number(numScore || 0)));
        const xpToAward = Math.round(rewardXp * (scorePercent / 100));

        if (isFirstTimeGrading) {
            await db.run(
                `UPDATE users SET total_xp = total_xp + ? WHERE id = ?`,
                xpToAward, submission.student_id
            );
        }
        const updatedUser = await db.prepare('SELECT total_xp FROM users WHERE id = ?').get(submission.student_id);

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
            xpAwarded: isFirstTimeGrading ? xpToAward : 0,
            awarded_xp: isFirstTimeGrading ? xpToAward : 0,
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

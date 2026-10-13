import { Router } from 'express';
import { db } from '../database.js';
import { evaluateSubmission, gradeSubmissionWithAI } from '../services/aiGradingService.js';
import { randomUUID } from 'crypto';
import { syncStudentSubmissionToGoogle } from '../controllers/googleClassroom.js';
import { recordLearnerEvidence } from '../services/learningProfileService.js';
import { requireAuth, requireRole, type AuthRequest } from '../middleware/auth.js';
import { canTeacherManageAssignment } from '../services/classroomAuth.js';

const router = Router();

// Every submission endpoint handles private student work or grading data.
router.use(requireAuth);

async function canManageAssignment(userId: string, assignment: any): Promise<boolean> {
    return Boolean(assignment && await canTeacherManageAssignment(userId, assignment));
}

async function canAccessSubmission(user: AuthRequest['user'], submission: any): Promise<boolean> {
    if (!user || !submission) return false;
    if (user.role === 'student') return submission.student_id === user.id;
    if (user.role !== 'teacher') return false;
    const assignment = await db.get('SELECT * FROM assignments WHERE id = ?', submission.assignment_id);
    return canManageAssignment(user.id, assignment);
}

// POST / - Create or update a student's draft submission.
router.post('/', requireRole('student'), async (req, res) => {
    const authReq = req as AuthRequest;
    try {
        const { id, assignment_id, student_id, content, status } = req.body || {};
        const studentId = authReq.user!.id;

        if (!assignment_id || typeof assignment_id !== 'string' || typeof content !== 'string' || !content.trim()) {
            return res.status(400).json({ error: 'Missing required fields' });
        }
        if (student_id && student_id !== studentId) {
            return res.status(403).json({ error: 'You cannot create a submission for another student' });
        }

        const existing = typeof id === 'string' && id.trim()
            ? await db.get('SELECT * FROM submissions WHERE id = ?', id)
            : null;

        if (existing) {
            if (existing.student_id !== studentId) {
                return res.status(404).json({ error: 'Submission not found' });
            }
            if (existing.assignment_id !== assignment_id) {
                return res.status(400).json({ error: 'Submission assignment cannot be changed' });
            }
            if (['submitted', 'completed', 'graded'].includes(String(existing.status).toLowerCase())) {
                return res.status(409).json({ error: 'Submitted work cannot be edited as a draft' });
            }

            const requestedStatus = status === 'in_progress' ? 'in_progress' : 'draft';
            await db.run(
                'UPDATE submissions SET content = ?, status = ? WHERE id = ? AND student_id = ?',
                content, requestedStatus, existing.id, studentId
            );
            const updated = await db.get('SELECT * FROM submissions WHERE id = ? AND student_id = ?', existing.id, studentId);
            return res.json(updated);
        }

        const assignment = await db.get('SELECT id, class_id, status FROM assignments WHERE id = ?', assignment_id);
        if (!assignment || !assignment.class_id || String(assignment.status).toLowerCase() !== 'published') {
            return res.status(404).json({ error: 'Assignment not found' });
        }

        const enrollment = await db.get(
            "SELECT 1 FROM enrollments WHERE class_id = ? AND student_id = ? AND status = 'active'",
            assignment.class_id,
            studentId
        );
        if (!enrollment) {
            return res.status(404).json({ error: 'Assignment not found' });
        }

        const submissionId = randomUUID();
        const submissionStatus = status === 'in_progress' ? 'in_progress' : 'draft';
        await db.run(
            'INSERT INTO submissions (id, assignment_id, student_id, content, status) VALUES (?, ?, ?, ?, ?)',
            submissionId, assignment_id, studentId, content, submissionStatus
        );

        const created = await db.get('SELECT * FROM submissions WHERE id = ? AND student_id = ?', submissionId, studentId);
        return res.status(201).json(created);
    } catch (error: any) {
        console.error('Error saving submission:', error);
        return res.status(500).json({ error: 'Failed to save submission' });
    }
});

// GET /assignment/:assignmentId/student/:studentId - Fetch a submission only for its student or managing teacher.
router.get('/assignment/:assignmentId/student/:studentId', async (req, res) => {
    const authReq = req as AuthRequest;
    try {
        const { assignmentId, studentId } = req.params;
        const submission = await db.get(
            'SELECT * FROM submissions WHERE assignment_id = ? AND student_id = ?',
            assignmentId, studentId
        );

        if (!submission || !(await canAccessSubmission(authReq.user, submission))) {
            return res.status(404).json({ error: 'Submission not found' });
        }

        const assignment = await db.get('SELECT questions FROM assignments WHERE id = ?', assignmentId);
        const evaluation = await db.get(
            'SELECT * FROM evaluations WHERE submission_id = ? ORDER BY created_at DESC LIMIT 1',
            submission.id
        );

        return res.json({
            submission,
            questions: assignment?.questions ? JSON.parse(assignment.questions) : [],
            evaluation: evaluation || null
        });
    } catch (error: any) {
        console.error('Error fetching submission detail:', error);
        return res.status(500).json({ error: 'Failed to fetch submission detail' });
    }
});

// GET /assignment/:assignmentId - Teacher-only list, scoped to the teacher's assignment.
router.get('/assignment/:assignmentId', requireRole('teacher'), async (req, res) => {
    const authReq = req as AuthRequest;
    try {
        const assignment = await db.get('SELECT * FROM assignments WHERE id = ?', req.params.assignmentId);
        if (!assignment || !(await canManageAssignment(authReq.user!.id, assignment))) {
            return res.status(404).json({ error: 'Assignment not found' });
        }

        const submissions = await db.all(
            'SELECT * FROM submissions WHERE assignment_id = ?',
            req.params.assignmentId
        );
        return res.json(submissions);
    } catch (error: any) {
        console.error('Error fetching submissions:', error);
        return res.status(500).json({ error: 'Failed to fetch submissions' });
    }
});

// POST /:id/ai-check - Formative loop request
router.post('/:id/ai-check', requireRole('student'), async (req, res) => {
    const authReq = req as AuthRequest;
    try {
        const submissionId = req.params.id;
        const submission = await db.get(`SELECT * FROM submissions WHERE id = ?`, submissionId);
        
        if (!submission || submission.student_id !== authReq.user!.id) {
            return res.status(404).json({ error: 'Submission not found' });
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

// POST /:id/submit - Turn in submission & execute AI Auto-Grading pipeline
router.post('/:id/submit', requireRole('student'), async (req, res) => {
    const authReq = req as AuthRequest;
    try {
        const submissionId = req.params.id;
        const submission = await db.get(`SELECT * FROM submissions WHERE id = ?`, submissionId);
        
        if (!submission || submission.student_id !== authReq.user!.id) {
            return res.status(404).json({ error: 'Submission not found' });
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

// POST /:id/grade - Summative grading by teacher (auth required: teacher only)
router.post('/:id/grade', requireRole('teacher'), async (req, res) => {
    const authReq = req as AuthRequest;
    try {
        const submissionId = req.params.id;
        const { score: reqScore, feedback: reqFeedback } = req.body || {};
        const submission = await db.get(`SELECT * FROM submissions WHERE id = ?`, submissionId);
        
        if (!submission) {
            return res.status(404).json({ error: 'Submission not found' });
        }

        const assignment = await db.get('SELECT * FROM assignments WHERE id = ?', submission.assignment_id);
        if (!assignment || !(await canManageAssignment(authReq.user!.id, assignment))) {
            return res.status(404).json({ error: 'Submission not found' });
        }

        if (reqScore !== undefined && reqScore !== null) {
            const scoreValue = typeof reqScore === 'number'
                ? reqScore
                : (typeof reqScore === 'string' && reqScore.trim() ? Number(reqScore) : Number.NaN);
            if (!Number.isFinite(scoreValue) || scoreValue < 0 || scoreValue > 100) {
                return res.status(400).json({ error: 'Score must be a number between 0 and 100' });
            }
        }
        if (reqFeedback !== undefined && typeof reqFeedback !== 'string') {
            return res.status(400).json({ error: 'Feedback must be text' });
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

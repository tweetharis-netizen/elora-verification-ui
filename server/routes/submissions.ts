import { Router } from 'express';
import { db } from '../database.js';
import { evaluateSubmission } from '../services/aiGradingService.js';
import { randomUUID } from 'crypto';
import { syncStudentSubmissionToGoogle } from '../controllers/googleClassroom.js';

const router = Router();

// POST / - Create or update a draft submission
router.post('/', async (req, res) => {
    try {
        const { id, assignment_id, student_id, content, status } = req.body;
        if (!assignment_id || !student_id || !content) {
            return res.status(400).json({ error: 'Missing required fields' });
        }

        const submissionId = id || randomUUID();
        const submissionStatus = status || 'draft';

        // Check if submission exists
        const existing = await db.get(`SELECT * FROM submissions WHERE id = ?`, submissionId);
        
        if (existing) {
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

// GET /assignment/:assignmentId/student/:studentId - Fetch a specific student's submission with evaluation
router.get('/assignment/:assignmentId/student/:studentId', async (req, res) => {
    try {
        const { assignmentId, studentId } = req.params;
        const submission = await db.get(
            `SELECT * FROM submissions WHERE assignment_id = ? AND student_id = ?`,
            assignmentId, studentId
        );
        
        if (!submission) {
            return res.status(404).json({ error: 'Submission not found' });
        }

        const assignment = await db.get(`SELECT questions FROM assignments WHERE id = ?`, assignmentId);
        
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

// GET /assignment/:assignmentId - Fetch all submissions for an assignment
router.get('/assignment/:assignmentId', async (req, res) => {
    try {
        const submissions = await db.all(
            `SELECT * FROM submissions WHERE assignment_id = ?`,
            req.params.assignmentId
        );
        res.json(submissions);
    } catch (error: any) {
        console.error('Error fetching submissions:', error);
        res.status(500).json({ error: 'Failed to fetch submissions' });
    }
});

// POST /:id/ai-check - Formative loop request
router.post('/:id/ai-check', async (req, res) => {
    try {
        const submissionId = req.params.id;
        const submission = await db.get(`SELECT * FROM submissions WHERE id = ?`, submissionId);
        
        if (!submission) {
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

// POST /:id/submit - Update submission status to submitted
router.post('/:id/submit', async (req, res) => {
    try {
        const submissionId = req.params.id;
        await db.run(
            `UPDATE submissions SET status = 'submitted', submitted_at = CURRENT_TIMESTAMP WHERE id = ?`,
            submissionId
        );
        
        const updated = await db.get(`SELECT * FROM submissions WHERE id = ?`, submissionId);
        res.json(updated);
    } catch (error: any) {
        console.error('Error submitting:', error);
        res.status(500).json({ error: 'Failed to submit' });
    }
});

// POST /:id/grade - Summative grading by teacher
router.post('/:id/grade', async (req, res) => {
    try {
        const submissionId = req.params.id;
        const { score: reqScore, feedback: reqFeedback } = req.body || {};
        const submission = await db.get(`SELECT * FROM submissions WHERE id = ?`, submissionId);
        
        if (!submission) {
            return res.status(404).json({ error: 'Submission not found' });
        }

        const assignment = await db.get(`SELECT * FROM assignments WHERE id = ?`, submission.assignment_id);
        const rubric = assignment?.rubric || '';

        let finalScore = reqScore;
        let finalFeedback = reqFeedback;

        if (finalScore === undefined || finalScore === null || isNaN(Number(finalScore))) {
            const evaluation = await evaluateSubmission(rubric, submission.content, false);
            finalScore = evaluation.score;
            finalFeedback = evaluation.ai_feedback;
        }

        // Record the summative evaluation
        const evalId = randomUUID();
        await db.run(
            `INSERT INTO evaluations (id, submission_id, score, ai_feedback, evaluation_type) VALUES (?, ?, ?, ?, ?)`,
            evalId, submissionId, finalScore, finalFeedback || '', 'summative'
        );

        // Update submission status
        await db.run(
            `UPDATE submissions SET status = 'graded' WHERE id = ?`,
            submissionId
        );

        // Prevent Double-XP Exploit & Conditionally Award XP based on AI evaluation score
        const isFirstTimeGrading = submission.status !== 'graded';
        const numScore = Number(finalScore) || 85;
        const isPassing = numScore >= 50; // Must pass (>= 50%) to get full XP

        if (isFirstTimeGrading) {
            const baseReward = assignment?.reward_xp || 100;
            const xpToAward = isPassing ? baseReward : Math.floor(baseReward * 0.1); // 10% for trying
            await db.run(
                `UPDATE users SET total_xp = total_xp + ? WHERE id = ?`,
                xpToAward, submission.student_id
            );
        }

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
                            finalScore,
                            finalFeedback
                        );
                    }
                } catch (err) {
                    console.error('[Google Grade Sync Error]', err);
                }
            })();
        }

        res.json({ evaluation: { score: finalScore, ai_feedback: finalFeedback }, status: 'graded' });
    } catch (error: any) {
        console.error('Error grading:', error);
        res.status(500).json({ error: 'Failed to grade submission' });
    }
});

export default router;

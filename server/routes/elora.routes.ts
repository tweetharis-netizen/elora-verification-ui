import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
	getAssignmentObjectiveSuggestions,
	getAssignmentTaskSuggestions,
	getAssignmentReviewFeedback,
	getClassSupportSuggestion,
	getStudentSupportSuggestion,
	getWizardCopilotSuggestion,
} from '../controllers/elora.js';

const router = Router();

// POST /api/elora/suggestions/class
router.post('/suggestions/class', requireAuth, requireRole('teacher'), getClassSupportSuggestion);

// POST /api/elora/suggestions/student
router.post('/suggestions/student', requireAuth, getStudentSupportSuggestion);

// POST /api/elora/assignments/suggest-objectives
router.post('/assignments/suggest-objectives', requireAuth, requireRole('teacher'), getAssignmentObjectiveSuggestions);

// POST /api/elora/assignments/suggest-tasks
router.post('/assignments/suggest-tasks', requireAuth, requireRole('teacher'), getAssignmentTaskSuggestions);

// POST /api/elora/assignments/review-feedback
router.post('/assignments/review-feedback', requireAuth, requireRole('teacher'), getAssignmentReviewFeedback);

// POST /api/elora/wizard-copilot — adaptive, step-aware copilot for the wizard
router.post('/wizard-copilot', requireAuth, requireRole('teacher'), getWizardCopilotSuggestion);

export default router;



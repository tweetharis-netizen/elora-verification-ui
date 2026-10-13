import { Router } from 'express';
import { fetchRemediationBundles, dispatchRemediation, resolveRemediation } from '../controllers/remediation.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

// Fetch remediation bundles only for the authenticated teacher or student.
router.get('/', requireAuth, fetchRemediationBundles);

// Only a teacher can dispatch remediation for their own students/bundles.
router.post('/dispatch', requireAuth, requireRole('teacher'), dispatchRemediation);

// Student or teacher may resolve a bundle only when they own the related record.
router.post('/resolve', requireAuth, resolveRemediation);

export default router;

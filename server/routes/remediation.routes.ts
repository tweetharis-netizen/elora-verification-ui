import { Router } from 'express';
import { fetchRemediationBundles, dispatchRemediation, resolveRemediation } from '../controllers/remediation.controller.js';

const router = Router();

// GET /api/remediation
// Fetches bundles for the current user (teacher or student)
router.get('/', fetchRemediationBundles);

// POST /api/remediation/dispatch
// Teacher dispatches a bundle to a student
router.post('/dispatch', dispatchRemediation);

// POST /api/remediation/resolve
// Mark a bundle as resolved
router.post('/resolve', resolveRemediation);

export default router;

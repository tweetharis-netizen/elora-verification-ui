import { Router } from 'express';
import { submitMlFeedbackHandler } from '../controllers/mlFeedback.js';

const router = Router();

router.post('/', submitMlFeedbackHandler);

export default router;

import express from 'express';
import { requireAuth } from '../middleware/auth.js';
import { 
    createDocument, 
    getUserDocuments, 
    getDocument, 
    updateDocument 
} from '../controllers/document.controller.js';

const router = express.Router();

router.use(requireAuth);

router.post('/', createDocument);
router.get('/', getUserDocuments);
router.get('/:id', getDocument);
router.put('/:id', updateDocument);

export default router;

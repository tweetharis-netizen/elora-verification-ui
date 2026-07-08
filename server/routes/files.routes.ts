import { Router } from 'express';
import multer from 'multer';
import { uploadFileHandler } from '../controllers/files.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

// Configure multer (memory storage)
const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 500 * 1024, // 500 KB
    },
});

router.post('/upload', requireAuth, (req, res, next) => {
    upload.single('file')(req, res, (err: any) => {
        if (err instanceof multer.MulterError) {
            if (err.code === 'LIMIT_FILE_SIZE') {
                return res.status(413).json({ error: 'FILE_TOO_LARGE', message: 'File exceeds the 500KB limit.' });
            }
            return res.status(400).json({ error: 'UPLOAD_ERROR', message: err.message });
        } else if (err) {
            return res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Unknown upload error.' });
        }
        next();
    });
}, uploadFileHandler);

export default router;

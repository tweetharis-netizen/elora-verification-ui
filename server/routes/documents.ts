import express from 'express';
import multer from 'multer';
import { extractText, getDocumentProxy } from 'unpdf';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../database.js';
import { requireAuth, requireRole, AuthRequest } from '../middleware/auth.js';
import { isTeacherInClass } from '../services/classroomAuth.js';
import {
  DOCUMENT_UPLOAD_MAX_BYTES,
  hasPdfSignature,
  safeOriginalFilename,
} from '../services/uploadSecurity.js';

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: DOCUMENT_UPLOAD_MAX_BYTES },
});

router.post('/upload', requireAuth, requireRole('teacher'), (req, res, next) => {
  upload.single('file')(req, res, (error) => {
    if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'FILE_TOO_LARGE', message: 'Document exceeds the upload size limit.' });
    }
    if (error) {
      return res.status(400).json({ error: 'UPLOAD_ERROR', message: 'Malformed document upload.' });
    }
    return next();
  });
}, async (req: AuthRequest, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Missing file' });

    const targetClassId = req.body.classId || req.body.class_id;
    if (typeof targetClassId !== 'string' || !targetClassId.trim()) {
      return res.status(400).json({ error: 'Missing classId' });
    }
    if (!(await isTeacherInClass(req.user!.id, targetClassId.trim()))) {
      return res.status(403).json({ error: 'Forbidden: you are not authorized to upload to this class' });
    }
    if (!hasPdfSignature(req.file.buffer)) {
      return res.status(400).json({ error: 'INVALID_FILE_TYPE', message: 'Only valid PDF documents are supported.' });
    }

    // Extract Text using modern unpdf
    const buffer = new Uint8Array(req.file.buffer);
    let text: string;
    try {
      const pdf = await getDocumentProxy(buffer);
      ({ text } = await extractText(pdf, { mergePages: true }));
    } catch (error) {
      console.warn('Rejected invalid PDF upload:', error instanceof Error ? error.message : 'Unknown parser error');
      return res.status(400).json({ error: 'INVALID_FILE_CONTENT', message: 'The uploaded file is not a readable PDF.' });
    }

    // Generate the document ID once so the value stored in the database
    // and the value returned to the caller are always identical.
    const documentId = uuidv4();
    const insertStmt = db.prepare(
      'INSERT INTO class_knowledge (id, class_id, file_name, extracted_text) VALUES (?, ?, ?, ?)'
    );
    await insertStmt.run(documentId, targetClassId.trim(), safeOriginalFilename(req.file.originalname), text);

    // Regression guard: confirm the record was actually persisted with this ID.
    // db.prepare().get() returns a Promise in all database backends (Postgres + SQLite adapter).
    const persisted = await db.prepare('SELECT id FROM class_knowledge WHERE id = ?').get(documentId) as { id: string } | undefined;
    if (!persisted || persisted.id !== documentId) {
      return res.status(500).json({ error: 'Document storage failed: ID mismatch after insert.' });
    }

    // Chunking (Approx 500 characters, respecting word boundaries)
    const chunks = text.match(/.{1,500}(\s|$)/g) || [];

    res.json({ success: true, documentId, chunksProcessed: chunks.length, filename: req.file.originalname });
  } catch (error) {
    console.error('PDF Processing Error:', error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: 'Failed to process document' });
  }
});
export default router;

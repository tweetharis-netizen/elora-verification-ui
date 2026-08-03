import express from 'express';
import multer from 'multer';
import { extractText, getDocumentProxy } from 'unpdf';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../database.js';

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage() });

router.post('/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Missing file' });
    
    // Extract Text using modern unpdf
    const buffer = new Uint8Array(req.file.buffer);
    const pdf = await getDocumentProxy(buffer);
    const { text } = await extractText(pdf, { mergePages: true });
    
    try {
      const targetClassId = req.body.classId || req.body.class_id || 'general';
      const insertStmt = db.prepare(
        'INSERT INTO class_knowledge (id, class_id, file_name, extracted_text) VALUES (?, ?, ?, ?)'
      );
      insertStmt.run(uuidv4(), targetClassId, req.file.originalname, text);
    } catch (saveErr) {
      console.error('Failed to save to class_knowledge:', saveErr);
    }

    // Chunking (Approx 500 characters, respecting word boundaries)
    const chunks = text.match(/.{1,500}(\s|$)/g) || [];
    
    res.json({ success: true, chunksProcessed: chunks.length, filename: req.file.originalname });
  } catch (error) {
    console.error('PDF Processing Error:', error);
    res.status(500).json({ error: 'Failed to process document' });
  }
});
export default router;


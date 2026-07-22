import express from 'express';
import multer from 'multer';
// @ts-expect-error pdf-parse has no default export in its types but works at runtime
import pdfParse from 'pdf-parse/lib/pdf-parse.js';
import { v4 as uuidv4 } from 'uuid';

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage() });

router.post('/upload', upload.single('document'), async (req: any, res: any) => {
  try {
    if (!req.file || !req.body.classId) return res.status(400).json({ error: 'Missing document or classId' });
    
    // 1. Extract Text using lightweight pdf-parse
    // Safely resolve the parsing function whether it's a default export or direct function
    const parse = typeof pdfParse === 'function' ? pdfParse : (pdfParse as any).default || pdfParse;
    const pdfData = await parse(req.file.buffer);
    const rawText = pdfData.text;
    
    // 2. Chunking (Approx 500 characters, respecting word boundaries)
    const chunks = rawText.match(/.{1,500}(\s|$)/g) || [];
    
    // 3. (Agent Note: The embeddings generation and SQLite insertion logic will go here. 
    // For this strike, just return the chunk success to verify the pipeline).
    
    res.json({ success: true, chunksProcessed: chunks.length, filename: req.file.originalname });
  } catch (error) {
    console.error('PDF Processing Error:', error);
    res.status(500).json({ error: 'Failed to process document' });
  }
});

export default router;

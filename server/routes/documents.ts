import express from 'express';
import multer from 'multer';
import { extractText, getDocumentProxy } from 'unpdf';

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage() });

router.post('/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Missing file' });
    
    // Extract Text using modern unpdf
    const buffer = new Uint8Array(req.file.buffer);
    const pdf = await getDocumentProxy(buffer);
    const { text } = await extractText(pdf, { mergePages: true });
    
    // Chunking (Approx 500 characters, respecting word boundaries)
    const chunks = text.match(/.{1,500}(\s|$)/g) || [];
    
    res.json({ success: true, chunksProcessed: chunks.length, filename: req.file.originalname });
  } catch (error) {
    console.error('PDF Processing Error:', error);
    res.status(500).json({ error: 'Failed to process document' });
  }
});
export default router;

import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { db } from '../database.js';
import { callModel } from '../llm/eloraLlmClient.js';

const router = Router();

// POST /api/messages/draft-intervention
router.post('/draft-intervention', requireAuth, requireRole('teacher'), async (req: any, res: any) => {
    try {
        const { studentId, targetTopic, score } = req.body;

        if (!studentId || !targetTopic) {
            return res.status(400).json({ error: 'studentId and targetTopic are required' });
        }

        // Fetch student name from DB for personalization
        const studentRow = await db.get('SELECT name FROM users WHERE id = ? AND role = ?', studentId, 'student') as any;
        const studentName = studentRow?.name || 'student';

        // Construct LLM Prompts exactly as requested
        const systemPrompt = `Draft a short, encouraging, and highly empathetic 3-sentence message from a Teacher to a 16-year-old student who recently struggled with ${targetTopic}. The tone must be supportive, offering a specific tip or inviting them to office hours. Do not be punitive. Return a JSON object with { "draftContent": "..." }.`;

        const userPrompt = `Draft the message for student "${studentName}" who scored ${score !== undefined ? score : 'a low score'}% on topic "${targetTopic}".`;

        const rawOutput = await callModel({
            agentName: 'teacher-intervention',
            messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: userPrompt }
            ],
            temperature: 0.7,
            maxTokens: 4096,
            complexity: 'fast',
        });

        // Parse LLM JSON output to grab draftContent
        let draftContent = '';
        try {
            const cleaned = rawOutput
                .replace(/^```(?:json)?\s*/i, '')
                .replace(/```\s*$/i, '')
                .trim();
            const parsed = JSON.parse(cleaned);
            draftContent = parsed.draftContent || cleaned;
        } catch {
            draftContent = rawOutput;
        }

        res.json({ draftContent });
    } catch (error: any) {
        console.error('[messages/draft-intervention] LLM call failed:', error);
        res.status(500).json({ error: error.message || 'Failed to draft intervention' });
    }
});

export default router;

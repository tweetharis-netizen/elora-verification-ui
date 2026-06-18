import type { Request, Response } from 'express';
import { callModel } from '../llm/eloraLlmClient.js';
import { db } from '../db.js';
import crypto from 'crypto';

export const generateQuestHandler = async (req: Request, res: Response) => {
    try {
        const { topic, gradeLevel, classId } = req.body;

        if (!topic || !gradeLevel) {
            return res.status(400).json({ error: 'topic and gradeLevel are required' });
        }

        const systemInstruction = `
You are an elite educational game designer.
Your task is to generate a high-end, gamified assignment loop (a "Prism Quest") based on the topic and grade level provided.
Output STRICT JSON matching exactly this schema:
{
  "questions": [
    {
      "prompt": "...",
      "correctAnswer": "...",
      "distractors": ["...", "...", "..."],
      "factoid": "..."
    }
  ]
}
Generate exactly 3 questions. Ensure distractors are plausible. Factoids should be an interesting tidbit about the correct answer.
        `.trim();

        const userInstruction = `Topic: ${topic}\nGrade Level: ${gradeLevel}`;

        const responseText = await callModel({
            agentName: 'prism-quest-generator',
            messages: [
                { role: 'system', content: systemInstruction },
                { role: 'user', content: userInstruction }
            ],
            temperature: 0.6,
            maxTokens: 1500,
            complexity: 'reasoning'
        });

        // The LLM might return markdown JSON block, so clean it
        const cleanedText = responseText.replace(/```json/g, '').replace(/```/g, '').trim();
        const parsed = JSON.parse(cleanedText);

        if (!parsed.questions || !Array.isArray(parsed.questions)) {
            throw new Error('Invalid JSON format from LLM');
        }

        const newQuest = {
            id: crypto.randomUUID(),
            topic,
            gradeLevel,
            targetClassId: classId,
            status: 'draft' as const,
            questions: parsed.questions,
            createdAt: new Date().toISOString()
        };

        db.prismQuests.push(newQuest);

        return res.status(200).json(newQuest);
    } catch (error) {
        console.error('[quest.controller] Failed to generate quest:', error);
        return res.status(500).json({ error: 'Failed to generate Prism Quest' });
    }
};

export const getQuestsHandler = async (req: Request, res: Response) => {
    try {
        return res.status(200).json(db.prismQuests);
    } catch (error) {
        console.error('[quest.controller] Failed to fetch quests:', error);
        return res.status(500).json({ error: 'Failed to fetch Prism Quests' });
    }
};

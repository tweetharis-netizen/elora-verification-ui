// server/routes/analytics.routes.ts
// ─────────────────────────────────────────────────────────────────────────────
// GET /api/analytics/insights?classId={id}
//
// Reads the last 7 days of assessment_submissions for the class, passes the
// aggregated data to the EloraLlmClient, and returns 1-3 actionable insights.
// Falls back to a deterministic insight set when no live data exists or the
// LLM provider is unavailable.
// ─────────────────────────────────────────────────────────────────────────────

import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { db } from '../database.js';
import { callModel } from '../llm/eloraLlmClient.js';
import { supabase } from '../supabase.js';

const router = Router();

// ── Types ─────────────────────────────────────────────────────────────────────
interface AiClassInsight {
    type: 'alert' | 'success' | 'info';
    message: string;
    targetTopic: string;
    studentId?: string;
    studentName?: string;
    score?: number;
}

// ── Deterministic fallback ────────────────────────────────────────────────────

function buildFallbackInsights(classId: string | null): AiClassInsight[] {
    if (!classId) {
        return [
            {
                type: 'info',
                message: 'No assessment data yet for this class. Assign a practice session to start tracking progress.',
                targetTopic: 'General',
            },
        ];
    }
    return [
        {
            type: 'info',
            message: 'Students have recently completed practice sessions. Review the scores below for detailed breakdowns.',
            targetTopic: 'General',
        },
    ];
}

// ── Helper: parse LLM output into AiClassInsight[] ───────────────────────────

function parseInsights(raw: string, rows: any[]): AiClassInsight[] {
    const cleaned = raw
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/```\s*$/i, '')
        .trim();

    let parsed: unknown;
    try {
        parsed = JSON.parse(cleaned);
    } catch {
        console.warn('[analytics/insights] LLM output not valid JSON – using fallback');
        return [];
    }

    if (!Array.isArray(parsed) || parsed.length === 0) return [];

    const valid: AiClassInsight[] = [];
    for (const item of parsed) {
        if (
            typeof item?.message === 'string' &&
            item.message.trim().length > 0
        ) {
            let studentId: string | undefined = undefined;
            let score: number | undefined = undefined;

            const matchedRow = rows.find(r => r.student_name && item.message.toLowerCase().includes(r.student_name.toLowerCase()));
            if (matchedRow) {
                studentId = matchedRow.student_id;
                score = Math.round((matchedRow.score / (matchedRow.total_questions || 3)) * 100);
                valid.push({
                    type: ['alert', 'success', 'info'].includes(item?.type) ? item.type : 'info',
                    message: String(item.message).trim(),
                    targetTopic: typeof item?.targetTopic === 'string' ? item.targetTopic.trim() : 'General',
                    studentId,
                    studentName: matchedRow.student_name,
                    score,
                });
            } else {
                valid.push({
                    type: ['alert', 'success', 'info'].includes(item?.type) ? item.type : 'info',
                    message: String(item.message).trim(),
                    targetTopic: typeof item?.targetTopic === 'string' ? item.targetTopic.trim() : 'General',
                });
            }
        }
    }
    return valid.slice(0, 3);
}

// ── GET /api/analytics/insights ───────────────────────────────────────────────

router.get('/insights', requireAuth, requireRole('teacher'), async (req: any, res: any) => {
    try {
        const classId = (req.query.classId as string | undefined)?.trim() || null;

        // 1. Query last 7 days of assessment_submissions for this class
        const rows = classId
            ? (await db.all(
                            `SELECT s.id, s.student_id, u.name AS student_name,
                        s.topic, s.score, s.total_questions, s.created_at
                 FROM assessment_submissions s
                 LEFT JOIN users u ON u.id = s.student_id
                 WHERE s.class_id = ?
                   AND s.created_at >= datetime('now', '-7 days')
                 ORDER BY s.created_at DESC
                 LIMIT 50`,
                            classId,
                          ) as any[])
            : (await db.all(
                            `SELECT s.id, s.student_id, u.name AS student_name,
                        s.topic, s.score, s.total_questions, s.created_at
                 FROM assessment_submissions s
                 LEFT JOIN users u ON u.id = s.student_id
                 WHERE s.created_at >= datetime('now', '-7 days')
                 ORDER BY s.created_at DESC
                 LIMIT 50`,
                          ) as any[]);

        // 2. If no data, return fallback immediately (save an LLM call)
        if (rows.length === 0) {
            return res.json(buildFallbackInsights(classId));
        }

        // 3. Build a concise text summary for the LLM
        const summaryLines = rows.map(r => {
            const pct = Math.round((r.score / (r.total_questions || 3)) * 100);
            return `- ${r.student_name ?? r.student_id}: ${pct}% on "${r.topic}" (${r.score}/${r.total_questions ?? 3})`;
        });
        const dataText = summaryLines.join('\n');

        // 4. Call LLM
        const systemPrompt = [
            'You are an educational data analyst assistant for a classroom teacher.',
            'Analyze these recent assessment scores from student practice sessions.',
            'Identify struggling students or widespread topic misunderstandings.',
            'Return ONLY a valid JSON array (no markdown, no prose) of 1-3 concise, actionable insights.',
            'Each element must have exactly these fields:',
            '  "type": one of "alert", "success", "info"',
            '  "message": a 1-2 sentence actionable observation for the teacher',
            '  "targetTopic": the main topic or student name this insight relates to',
            'Use "alert" for problems, "success" for positive trends, "info" for neutral observations.',
            'Be specific and mention student names or topics where relevant.',
        ].join('\n');

        const userPrompt = `Assessment data (last 7 days):\n${dataText}\n\nGenerate 1-3 actionable insights now.`;

        let rawOutput: string;
        try {
            rawOutput = await callModel({
                agentName: 'daily-synthesis', // reuse existing agent slot (fast, low-temperature)
                messages: [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: userPrompt },
                ],
                temperature: 0.25,
                maxTokens: 600,
                complexity: 'fast',
            });
        } catch (llmError) {
            console.warn('[analytics/insights] LLM call failed, using rule-based fallback:', llmError);
            rawOutput = '';
        }

        // 5. Parse and respond
        const aiInsights = parseInsights(rawOutput, rows);
        if (aiInsights.length === 0) {
            // Rule-based fallback: derive simple insights from raw scores
            const avgPct = rows.reduce((acc, r) => acc + Math.round((r.score / (r.total_questions || 3)) * 100), 0) / rows.length;
            const ruleInsights: AiClassInsight[] = [];

            if (avgPct < 60) {
                ruleInsights.push({
                    type: 'alert',
                    message: `Class average is ${Math.round(avgPct)}% — below the 60% threshold. Consider scheduling a targeted review session.`,
                    targetTopic: rows[0]?.topic ?? 'General',
                });
            } else if (avgPct >= 80) {
                ruleInsights.push({
                    type: 'success',
                    message: `Strong performance overall — class average is ${Math.round(avgPct)}%. Students are showing solid understanding of recent material.`,
                    targetTopic: rows[0]?.topic ?? 'General',
                });
            } else {
                ruleInsights.push({
                    type: 'info',
                    message: `Class average is ${Math.round(avgPct)}% across ${rows.length} submissions in the last 7 days. Some students may benefit from additional practice.`,
                    targetTopic: rows[0]?.topic ?? 'General',
                });
            }

            // Flag any student below 50%
            const struggling = rows.filter(r => Math.round((r.score / (r.total_questions || 3)) * 100) < 50);
            if (struggling.length > 0) {
                const s = struggling[0];
                const pct = Math.round((s.score / (s.total_questions || 3)) * 100);
                ruleInsights.push({
                    type: 'alert',
                    message: `${s.student_name ?? s.student_id} scored ${pct}% on "${s.topic}" — below the 50% threshold. They may need targeted support.`,
                    targetTopic: s.topic ?? 'General',
                    studentId: s.student_id,
                    score: pct
                });
                          ) as any[]);

        // 2. If no data, return fallback immediately (save an LLM call)
        if (rows.length === 0) {
            return res.json(buildFallbackInsights(classId));
        }

        // 3. Build a concise text summary for the LLM
        const summaryLines = rows.map(r => {
            const pct = Math.round((r.score / (r.total_questions || 3)) * 100);
            return `- ${r.student_name ?? r.student_id}: ${pct}% on "${r.topic}" (${r.score}/${r.total_questions ?? 3})`;
        });
        const dataText = summaryLines.join('\n');

        // 4. Call LLM
        const systemPrompt = [
            'You are an educational data analyst assistant for a classroom teacher.',
            'Analyze these recent assessment scores from student practice sessions.',
            'Identify struggling students or widespread topic misunderstandings.',
            'Return ONLY a valid JSON array (no markdown, no prose) of 1-3 concise, actionable insights.',
            'Each element must have exactly these fields:',
            '  "type": one of "alert", "success", "info"',
            '  "message": a 1-2 sentence actionable observation for the teacher',
            '  "targetTopic": the main topic or student name this insight relates to',
            'Use "alert" for problems, "success" for positive trends, "info" for neutral observations.',
            'Be specific and mention student names or topics where relevant.',
        ].join('\n');

        const userPrompt = `Assessment data (last 7 days):\n${dataText}\n\nGenerate 1-3 actionable insights now.`;

        let rawOutput: string;
        try {
            rawOutput = await callModel({
                agentName: 'daily-synthesis', // reuse existing agent slot (fast, low-temperature)
                messages: [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: userPrompt },
                ],
                temperature: 0.25,
                maxTokens: 600,
                complexity: 'fast',
            });
        } catch (llmError) {
            console.warn('[analytics/insights] LLM call failed, using rule-based fallback:', llmError);
            rawOutput = '';
        }

        // 5. Parse and respond
        const aiInsights = parseInsights(rawOutput, rows);
        if (aiInsights.length === 0) {
            // Rule-based fallback: derive simple insights from raw scores
            const avgPct = rows.reduce((acc, r) => acc + Math.round((r.score / (r.total_questions || 3)) * 100), 0) / rows.length;
            const ruleInsights: AiClassInsight[] = [];

            if (avgPct < 60) {
                ruleInsights.push({
                    type: 'alert',
                    message: `Class average is ${Math.round(avgPct)}% — below the 60% threshold. Consider scheduling a targeted review session.`,
                    targetTopic: rows[0]?.topic ?? 'General',
                });
            } else if (avgPct >= 80) {
                ruleInsights.push({
                    type: 'success',
                    message: `Strong performance overall — class average is ${Math.round(avgPct)}%. Students are showing solid understanding of recent material.`,
                    targetTopic: rows[0]?.topic ?? 'General',
                });
            } else {
                ruleInsights.push({
                    type: 'info',
                    message: `Class average is ${Math.round(avgPct)}% across ${rows.length} submissions in the last 7 days. Some students may benefit from additional practice.`,
                    targetTopic: rows[0]?.topic ?? 'General',
                });
            }

            // Flag any student below 50%
            const struggling = rows.filter(r => Math.round((r.score / (r.total_questions || 3)) * 100) < 50);
            if (struggling.length > 0) {
                const s = struggling[0];
                const pct = Math.round((s.score / (s.total_questions || 3)) * 100);
                ruleInsights.push({
                    type: 'alert',
                    message: `${s.student_name ?? s.student_id} scored ${pct}% on "${s.topic}" — below the 50% threshold. They may need targeted support.`,
                    targetTopic: s.topic ?? 'General',
                    studentId: s.student_id,
                    score: pct
                });
            }

            return res.json(ruleInsights.slice(0, 3));
        }

        res.json(aiInsights);
    } catch (error: any) {
        console.error('[analytics/insights] Unexpected error:', error);
        res.status(500).json({ error: error.message || 'Failed to generate insights' });
    }
});

// ── POST /api/analytics/track ────────────────────────────────────────────────
router.post('/track', requireAuth, async (req: any, res: any) => {
    try {
        const { eventName, userId, role, metadata } = req.body;
        
        if (!eventName || !userId) {
            return res.status(400).json({ error: 'Missing required fields' });
        }

        const { error: insertError } = await supabase.from('analytics_events').insert({
            event_name: eventName,
            user_id: userId,
            role: role || req.user?.role || 'unknown',
            metadata: metadata || {}
        });

        if (insertError) {
            console.error('Failed to track analytics event in Supabase:', insertError);
            throw new Error('Database insertion failed');
        }
        
        // Non-blocking response
        res.status(202).json({ success: true });
    } catch (error: any) {
        console.error('[analytics/track] Error:', error);
        res.status(500).json({ error: 'Failed to track event' });
    }
});

// ── POST /api/analytics/feedback ─────────────────────────────────────────────
router.post('/feedback', requireAuth, async (req: any, res: any) => {
    try {
        const { messageId, rating, context } = req.body;
        
        if (!messageId || !rating) {
            return res.status(400).json({ error: 'Missing messageId or rating' });
        }

        const { error: insertError } = await supabase.from('copilot_feedback').insert({
            message_id: messageId,
            user_id: req.user?.id,
            rating: String(rating),
            context: context || ''
        });

        if (insertError) {
            console.error('Failed to submit copilot feedback to Supabase:', insertError);
            throw new Error('Database insertion failed');
        }
        
        // Non-blocking response
        res.status(202).json({ success: true });
    } catch (error: any) {
        console.error('[analytics/feedback] Error:', error);
        res.status(500).json({ error: 'Failed to submit feedback' });
    }
});

export default router;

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
import { db as mockDb } from '../db.js';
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
                   AND s.created_at >= CURRENT_TIMESTAMP - INTERVAL '7 days'
                 ORDER BY s.created_at DESC
                 LIMIT 50`,
                            classId,
                          ) as any[])
            : (await db.all(
                            `SELECT s.id, s.student_id, u.name AS student_name,
                        s.topic, s.score, s.total_questions, s.created_at
                 FROM assessment_submissions s
                 LEFT JOIN users u ON u.id = s.student_id
                 WHERE s.created_at >= CURRENT_TIMESTAMP - INTERVAL '7 days'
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
                maxTokens: 4096,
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

import * as crypto from 'crypto';

// ── POST /api/analytics/track ────────────────────────────────────────────────
router.post('/track', requireAuth, (req: any, res: any) => {
    try {
        const { eventName, userId, role, metadata } = req.body;
        
        if (!eventName || !userId) {
            return res.status(400).json({ error: 'Missing required fields' });
        }

        const newEvent = {
            id: crypto.randomUUID(),
            eventName,
            userId,
            role: role || req.user?.role || 'unknown',
            metadata: metadata || {},
            timestamp: new Date().toISOString()
        };

        mockDb.analyticsEvents.push(newEvent);
        
        // Non-blocking response
        res.status(202).json({ success: true, id: newEvent.id });
    } catch (error: any) {
        console.error('[analytics/track] Error:', error);
        res.status(500).json({ error: 'Failed to track event' });
    }
});

// ── POST /api/analytics/feedback ─────────────────────────────────────────────
router.post('/feedback', requireAuth, (req: any, res: any) => {
    try {
        const { messageId, rating, context } = req.body;
        
        if (!messageId || !rating) {
            return res.status(400).json({ error: 'Missing messageId or rating' });
        }

        const newFeedback = {
            id: crypto.randomUUID(),
            messageId,
            rating: String(rating),
            context: context || '',
            timestamp: new Date().toISOString()
        };

        mockDb.copilotFeedbacks.push(newFeedback);
        
        // Non-blocking response
        res.status(202).json({ success: true, id: newFeedback.id });
    } catch (error: any) {
        console.error('[analytics/feedback] Error:', error);
        res.status(500).json({ error: 'Failed to submit feedback' });
    }
});

// ── Types ─────────────────────────────────────────────────────────────────────

export interface CompositionMetrics {
    studentId: string;
    studentName: string;
    /** 0–100. Derived from: active typing events vs total content length. */
    authenticityScore: number;
    /** Count of completed Socratic AI critique interlocks from the session log. */
    socraticInterlocks: number;
    /** Count of paste events (large-clipboard injections detected server-side). */
    pasteEvents: number;
    /** Active composition time in minutes (estimated). */
    activeMinutes: number;
    /** Human-readable verdict. */
    status: 'Verified' | 'Review Required';
}

// ── Deterministic demo seed ───────────────────────────────────────────────────

const DEMO_COMPOSITION_METRICS: CompositionMetrics[] = [
    {
        studentId: 'student_1',
        studentName: 'Alex Chen',
        authenticityScore: 91,
        socraticInterlocks: 4,
        pasteEvents: 0,
        activeMinutes: 38,
        status: 'Verified',
    },
    {
        studentId: 'student_2',
        studentName: 'Priya Nair',
        authenticityScore: 74,
        socraticInterlocks: 2,
        pasteEvents: 1,
        activeMinutes: 22,
        status: 'Verified',
    },
    {
        studentId: 'student_3',
        studentName: 'Jordan Lee',
        authenticityScore: 38,
        socraticInterlocks: 0,
        pasteEvents: 3,
        activeMinutes: 7,
        status: 'Review Required',
    },
    {
        studentId: 'student_4',
        studentName: 'Sarah Lim',
        authenticityScore: 88,
        socraticInterlocks: 3,
        pasteEvents: 0,
        activeMinutes: 31,
        status: 'Verified',
    },
    {
        studentId: 'student_5',
        studentName: 'Marcus Tan',
        authenticityScore: 55,
        socraticInterlocks: 1,
        pasteEvents: 2,
        activeMinutes: 14,
        status: 'Review Required',
    },
];

// ── GET /api/analytics/composition/:assignmentId ──────────────────────────────
//
// Aggregates PrismDocument telemetry + analyticsEvents into per-student
// CompositionMetrics. Falls back to rich synthetic demo data when the
// in-memory store has no matching documents for this assignment.
//
router.get('/composition/:assignmentId', requireAuth, requireRole('teacher'), async (req: any, res: any) => {
    try {
        const { assignmentId } = req.params as { assignmentId: string };

        // ── 1. Pull documents linked to this assignment from the in-memory store.
        //       (In production this would be a Supabase query on prism_documents.)
        const docs = mockDb.prismDocuments.filter(
            (d: any) => !d.assignmentId || d.assignmentId === assignmentId
        );

        // ── 2. Pull SOCRATIC_CRITIQUE_GENERATED events from the analytics store.
        const socraticEvents = mockDb.analyticsEvents.filter(
            (e: any) =>
                e.eventName === 'SOCRATIC_CRITIQUE_GENERATED' &&
                (!e.metadata?.assignmentId || e.metadata?.assignmentId === assignmentId)
        );

        // ── 3. If there are no real documents, return empty array for real users.
        //       Demo users receive sample demo metrics.
        if (docs.length === 0) {
            const isDemo = Boolean(req.user?.isDemo);
            return res.json({
                assignmentId,
                isDemo,
                students: isDemo ? DEMO_COMPOSITION_METRICS : [],
                generatedAt: new Date().toISOString(),
            });
        }

        // ── 4. Aggregate metrics per student.
        const studentMap = new Map<string, CompositionMetrics>();

        for (const doc of docs) {
            const studentId: string = (doc as any).studentId;
            const content: string = (doc as any).content ?? '';

            // Find the user display name from db.users (falls back gracefully).
            const userRecord = mockDb.users.find((u: any) => u.id === studentId);
            const studentName: string = userRecord?.name ?? studentId;

            // ── Authenticity heuristic:
            //    contentLength ≥ 100 chars → full organic score baseline 80.
            //    Each 10-char block of organic content adds 0.2 pts up to 95.
            //    Paste events subtract 15 pts each. Floor is 5.
            const contentLength = content.length;
            const pasteEvents = socraticEvents
                .filter((e: any) => e.userId === studentId && e.metadata?.eventClass === 'paste')
                .length;

            const socraticInterlocks = socraticEvents
                .filter((e: any) => e.userId === studentId && e.metadata?.eventClass !== 'paste')
                .length;

            const baseScore = Math.min(95, 60 + Math.floor(contentLength / 10) * 0.2);
            const pasteDeduction = pasteEvents * 15;
            const socraticBonus = socraticInterlocks * 3;
            const rawAuthenticity = baseScore - pasteDeduction + socraticBonus;
            const authenticityScore = Math.max(5, Math.min(100, Math.round(rawAuthenticity)));

            // ── Active time estimate: ~1 min per 25 chars typed organically.
            const activeMinutes = Math.max(1, Math.round((contentLength * (1 - pasteEvents * 0.2)) / 25));

            const status: 'Verified' | 'Review Required' =
                pasteEvents >= 2 || authenticityScore < 50 ? 'Review Required' : 'Verified';

            studentMap.set(studentId, {
                studentId,
                studentName,
                authenticityScore,
                socraticInterlocks,
                pasteEvents,
                activeMinutes,
                status,
            });
        }

        const students = Array.from(studentMap.values()).sort(
            (a, b) => a.authenticityScore - b.authenticityScore // Surface lowest-authenticity students first
        );

        return res.json({
            assignmentId,
            isDemo: false,
            students,
            generatedAt: new Date().toISOString(),
        });
    } catch (error: any) {
        console.error('[analytics/composition] Error:', error);
        res.status(500).json({ error: error.message ?? 'Failed to compute composition metrics' });
    }
});

export default router;

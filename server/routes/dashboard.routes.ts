import { Router, Request, Response } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { supabase, isSupabaseConfigured } from '../supabase.js';
import { sqliteDb } from '../database.js';

const router = Router();

// Student-only evidence summary. Identity is always taken from the session.
router.get('/student-evidence', requireAuth, requireRole('student'), async (req: Request, res: Response): Promise<void> => {
    try {
        const studentId = (req as any).user.id;
        const rows = await sqliteDb.prepare(`
            SELECT concept_id, concept_name, mastery_score, total_attempts,
                   signal_status, trend, confidence, recent_accuracy, last_assessed_at
            FROM learner_evidence
            WHERE student_id = ?
            ORDER BY last_assessed_at DESC
        `).all(studentId) as any[];
        const evidence = await Promise.all(rows.map(async row => {
            // Compare complete, distinct attempts rather than treating every
            // question as an independent assessment or a personal best.
            const records = await sqliteDb.prepare(`
                SELECT ev.attempt_id, ev.awarded_points, ev.max_points, ev.created_at
                FROM learner_evidence_records ev
                WHERE ev.student_id = ?
                  AND ev.concept_id = ?
                  AND ev.outcome != 'needs_review'
                  AND ev.attempt_id IS NOT NULL
                  AND TRIM(ev.attempt_id) != ''
                  AND NOT EXISTS (
                    SELECT 1 FROM practice_attempts pa
                    WHERE pa.id = ev.attempt_id AND pa.status = 'needs_review'
                  )
                  AND NOT EXISTS (
                    SELECT 1 FROM assignment_attempts aa
                    WHERE aa.id = ev.attempt_id AND aa.status = 'submitted' AND aa.score IS NULL
                  )
                ORDER BY ev.created_at ASC
            `).all(studentId, row.concept_id) as any[];

            const byAttempt = new Map<string, { awarded: number; possible: number; timestamp: number }>();
            for (const record of records) {
                const attemptId = String(record.attempt_id);
                const maxPoints = Number(record.max_points);
                const awardedPoints = Number(record.awarded_points);
                const timestamp = new Date(record.created_at).getTime();
                if (!attemptId || maxPoints <= 0 || !Number.isFinite(maxPoints) ||
                    !Number.isFinite(awardedPoints) || !Number.isFinite(timestamp)) continue;
                const attempt = byAttempt.get(attemptId) || { awarded: 0, possible: 0, timestamp };
                attempt.awarded += awardedPoints;
                attempt.possible += maxPoints;
                attempt.timestamp = Math.max(attempt.timestamp, timestamp);
                byAttempt.set(attemptId, attempt);
            }

            const attempts = Array.from(byAttempt.values())
                .filter(attempt => attempt.possible > 0)
                .map(attempt => ({
                    value: Math.max(0, Math.min(100, Math.round(attempt.awarded / attempt.possible * 100))),
                    timestamp: attempt.timestamp,
                }));
            const now = new Date();
            const currentWeekStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
            currentWeekStart.setUTCDate(currentWeekStart.getUTCDate() - ((currentWeekStart.getUTCDay() + 6) % 7));
            const previousWeekStart = new Date(currentWeekStart);
            previousWeekStart.setUTCDate(previousWeekStart.getUTCDate() - 7);
            const currentWeekValues = attempts
                .filter(attempt => attempt.timestamp >= currentWeekStart.getTime() && attempt.timestamp <= now.getTime())
                .map(attempt => attempt.value);
            const previousWeekValues = attempts
                .filter(attempt => attempt.timestamp >= previousWeekStart.getTime() && attempt.timestamp < currentWeekStart.getTime())
                .map(attempt => attempt.value);
            const average = (items: number[]) => items.length === 0
                ? null
                : Math.round(items.reduce((sum, value) => sum + value, 0) / items.length);
            const enoughBaseline = attempts.length >= 4;
            return {
                conceptId: row.concept_id,
                subject: row.concept_name || row.concept_id,
                currentWeek: currentWeekValues.length >= 2 ? average(currentWeekValues) : null,
                previousWeek: previousWeekValues.length >= 2 ? average(previousWeekValues) : null,
                personalBest: enoughBaseline ? Math.max(...attempts.map(attempt => attempt.value)) : null,
                signalStatus: row.signal_status || 'INSUFFICIENT_EVIDENCE',
                trend: row.trend || 'INSUFFICIENT_DATA',
                confidence: row.confidence || 'low',
                attempts: attempts.length,
                lastAssessedAt: row.last_assessed_at,
            };
        }));
        res.json({ evidence });
    } catch (error) {
        console.error('[dashboard] Failed to fetch student evidence:', error);
        res.status(500).json({ error: 'Unable to load learning evidence' });
    }
});

// GET /api/dashboard/teacher-metrics
router.get('/teacher-metrics', requireAuth, requireRole('teacher'), async (req: Request, res: Response): Promise<void> => {
    try {
        const teacherId = (req as any).user.id;
        const requestedClassId = typeof req.query.classId === 'string' && req.query.classId.trim()
            ? req.query.classId.trim()
            : null;

        // 1. Get classes for this teacher (scoped to requestedClassId if provided)
        let classesData: Array<{ id: string; name: string }> = [];

        if (requestedClassId) {
            let target = await sqliteDb.prepare('SELECT id, name FROM classes WHERE id = ? AND teacher_id = ?').get(requestedClassId, teacherId) as any;
            if (!target && isSupabaseConfigured()) {
                try {
                    const { data } = await supabase
                        .from('classes')
                        .select('id, name')
                        .eq('id', requestedClassId)
                        .eq('teacher_id', teacherId)
                        .single();
                    if (data) target = data;
                } catch {}
            }
            if (!target) {
                res.status(404).json({ error: 'Class not found or unauthorized' });
                return;
            }
            classesData = [target];
        } else {
            classesData = (await sqliteDb.prepare('SELECT id, name FROM classes WHERE teacher_id = ?').all(teacherId) as any[]) || [];
            if (classesData.length === 0 && isSupabaseConfigured()) {
                try {
                    const { data, error } = await supabase
                        .from('classes')
                        .select('id, name')
                        .eq('teacher_id', teacherId);
                    if (!error && data) classesData = data;
                } catch (e) {
                    console.warn('[dashboard] Supabase query failed, falling back to SQLite');
                }
            }
        }

        if (classesData.length === 0) {
            res.json({
                className: null,
                classId: null,
                studentsNeedingSupport: 0,
                pendingGrading: 0,
                classesToday: 0,
                activeStudents: 0,
                averageScore: null,
                topStruggleTopic: null,
                topStruggleDetail: null,
                supportInitials: [],
                hasActivity: false,
                hasGradedSubmissions: false,
                hasClassesTodayScheduled: false,
                statusMessage: 'No classes found - Create your first class to get started.'
            });
            return;
        }

        const classIds = classesData.map(c => c.id);
        const placeholders = classIds.map(() => '?').join(',');

        // 2. Query total active students for the scoped class(es)
        let studentRows = (await sqliteDb.prepare(
            `SELECT DISTINCT student_id FROM enrollments WHERE class_id IN (${placeholders}) AND status = 'active'`
        ).all(...classIds) as any[]) || [];

        if (studentRows.length === 0 && isSupabaseConfigured()) {
            try {
                const res = await supabase
                    .from('enrollments')
                    .select('student_id')
                    .in('class_id', classIds)
                    .eq('status', 'active');
                if (!res.error && res.data) studentRows = res.data;
            } catch (e) {}
        }
        const activeStudentIds = Array.from(new Set(studentRows.map(s => s.student_id)));
        const activeStudents = activeStudentIds.length;

        // 3. Query pending grading for the scoped class(es)
        let pendingGrading = 0;
        try {
            const pendingRow = await sqliteDb.prepare(`
                SELECT COUNT(*) as count 
                FROM submissions s
                JOIN assignments a ON a.id = s.assignment_id
                WHERE a.teacher_id = ? AND a.class_id IN (${placeholders}) AND s.status IN ('pending', 'submitted')
            `).get(teacherId, ...classIds) as any;
            pendingGrading = Number(pendingRow?.count || 0);
        } catch (e) {
            console.warn('[dashboard] Error querying pending submissions:', e);
        }

        // 4. Calculate average score from real graded submissions
        let averageScore: number | null = null;
        let gradedCount = 0;
        try {
            const gradedRow = await sqliteDb.prepare(`
                SELECT AVG(COALESCE(s.total_score, s.score)) as avg_score, COUNT(*) as graded_count
                FROM submissions s
                JOIN assignments a ON a.id = s.assignment_id
                WHERE a.teacher_id = ? AND a.class_id IN (${placeholders}) AND (s.total_score IS NOT NULL OR s.score IS NOT NULL)
            `).get(teacherId, ...classIds) as any;
            gradedCount = Number(gradedRow?.graded_count || 0);
            if (gradedCount > 0 && gradedRow.avg_score !== null && gradedRow.avg_score !== undefined) {
                averageScore = Math.round(Number(gradedRow.avg_score));
            }
        } catch (e) {
            console.warn('[dashboard] Error querying graded submissions:', e);
        }

        // 5. Query students needing support and struggle topics using real evidence
        const strugglingStudentIds = new Set<string>();
        const studentStruggleTopics: Record<string, number> = {};

        if (activeStudentIds.length > 0) {
            const studentPlaceholders = activeStudentIds.map(() => '?').join(',');

            // Check pre-aggregated learner evidence
            try {
                const evidenceRows = await sqliteDb.prepare(`
                    SELECT student_id, concept_name, concept_id, mastery_score, total_attempts, signal_status
                    FROM learner_evidence
                    WHERE student_id IN (${studentPlaceholders})
                `).all(...activeStudentIds) as any[];

                evidenceRows.forEach((row) => {
                    const isStruggling = row.signal_status === 'DEVELOPING' || (row.total_attempts >= 2 && row.mastery_score < 50);
                    if (isStruggling) {
                        strugglingStudentIds.add(row.student_id);
                        const topic = row.concept_name || row.concept_id;
                        if (topic) {
                            studentStruggleTopics[topic] = (studentStruggleTopics[topic] || 0) + 1;
                        }
                    }
                });
            } catch (e) {}

            // Check recent submission answers flagged for review or failing
            try {
                const answerRows = await sqliteDb.prepare(`
                    SELECT s.student_id, sa.score, sa.is_correct, sa.needs_review, ler.concept_name
                    FROM submission_answers sa
                    JOIN submissions s ON sa.submission_id = s.id
                    LEFT JOIN learner_evidence_records ler ON ler.question_id = sa.question_id
                    WHERE s.student_id IN (${studentPlaceholders}) AND s.class_id IN (${placeholders})
                `).all(...activeStudentIds, ...classIds) as any[];

                answerRows.forEach((row) => {
                    if (row.needs_review || (row.is_correct === 0 && Number(row.score || 0) < 50)) {
                        strugglingStudentIds.add(row.student_id);
                        if (row.concept_name) {
                            studentStruggleTopics[row.concept_name] = (studentStruggleTopics[row.concept_name] || 0) + 1;
                        }
                    }
                });
            } catch (e) {}

            // Check game sessions for repeated failures
            try {
                const sessionRows = await sqliteDb.prepare(`
                    SELECT student_id, results FROM game_sessions
                    WHERE score_verified = TRUE AND student_id IN (${studentPlaceholders})
                    ORDER BY played_at DESC
                    LIMIT 50
                `).all(...activeStudentIds) as any[];

                sessionRows.forEach((s) => {
                    try {
                        const parsed = JSON.parse(s.results || '[]');
                        parsed.forEach((r: any) => {
                            if (!r.isCorrect && r.topicTag) {
                                studentStruggleTopics[r.topicTag] = (studentStruggleTopics[r.topicTag] || 0) + 1;
                                strugglingStudentIds.add(s.student_id);
                            }
                        });
                    } catch {}
                });
            } catch (e) {}
        }

        const studentsNeedingSupport = strugglingStudentIds.size;

        // Fetch real initials of struggling students
        let supportInitials: string[] = [];
        if (studentsNeedingSupport > 0) {
            try {
                const strugglingList = Array.from(strugglingStudentIds);
                const sPlaceholders = strugglingList.map(() => '?').join(',');
                const userRows = await sqliteDb.prepare(
                    `SELECT id, name FROM users WHERE id IN (${sPlaceholders})`
                ).all(...strugglingList) as any[];

                supportInitials = userRows.slice(0, 3).map((u: any) => {
                    const parts = String(u.name || '').trim().split(/\s+/).filter(Boolean);
                    if (parts.length >= 2) {
                        return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
                    }
                    if (parts.length === 1 && parts[0].length >= 2) {
                        return parts[0].slice(0, 2).toUpperCase();
                    }
                    return parts[0]?.[0]?.toUpperCase() || 'ST';
                });
            } catch (e) {}
        }

        // Determine top struggle topic based on real evidence
        let topStruggleTopic: string | null = null;
        let topStruggleDetail: string | null = null;
        const topicEntries = Object.entries(studentStruggleTopics).sort((a, b) => b[1] - a[1]);
        if (topicEntries.length > 0 && topicEntries[0][1] >= 1) {
            topStruggleTopic = topicEntries[0][0];
            const struggleCount = topicEntries[0][1];
            topStruggleDetail = `${struggleCount} student${struggleCount === 1 ? '' : 's'} encountering difficulty`;
        }

        // Classes Today: Only display if authoritative session schedule exists
        // Currently no recurring timetable session engine is implemented for classes.
        const classesToday = null;
        const hasClassesTodayScheduled = false;

        const hasActivity = activeStudents > 0 && (gradedCount > 0 || pendingGrading > 0);
        let statusMessage = 'Active';
        if (activeStudents === 0) {
            statusMessage = 'No students enrolled yet - Invite students to your class.';
        } else if (!hasActivity) {
            statusMessage = 'No submissions yet - Get started by posting an assignment.';
        }

        res.json({
            className: classesData.length === 1 ? classesData[0].name : 'All Classes',
            classId: classesData.length === 1 ? classesData[0].id : null,
            studentsNeedingSupport,
            pendingGrading,
            classesToday,
            activeStudents,
            averageScore,
            topStruggleTopic,
            topStruggleDetail,
            supportInitials,
            hasActivity,
            hasGradedSubmissions: gradedCount > 0,
            hasClassesTodayScheduled,
            statusMessage
        });

    } catch (error: any) {
        console.error('Error fetching teacher metrics:', error);
        res.status(500).json({ error: error.message || 'Failed to fetch teacher metrics' });
    }
});

export default router;

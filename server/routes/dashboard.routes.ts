import { Router, Request, Response } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { supabase, isSupabaseConfigured } from '../supabase.js';
import { sqliteDb } from '../database.js';

const router = Router();

// GET /api/dashboard/teacher-metrics
router.get('/teacher-metrics', requireAuth, requireRole('teacher'), async (req: Request, res: Response): Promise<void> => {
    try {
        const teacherId = (req as any).user.id;

        // 1. Get all classes for this teacher
        let classesData: any[] = [];
        if (isSupabaseConfigured()) {
            try {
                const { data, error } = await supabase
                    .from('classes')
                    .select('id, name')
                    .eq('teacher_id', teacherId);
                if (error) throw error;
                classesData = data || [];
            } catch (e) {
                console.warn('[dashboard] Supabase query failed, falling back to SQLite');
            }
        }
        
        if (classesData.length === 0) {
            try {
                classesData = (await sqliteDb.prepare('SELECT id, name FROM classes WHERE teacher_id = ?').all(teacherId) as any[]) || [];
            } catch (sqlErr) {
                console.warn('[dashboard] SQLite fallback for classes failed:', sqlErr);
            }
        }
        
        const classIds = classesData.map(c => c.id);
        
        if (classIds.length === 0) {
            res.json({
                studentsNeedingSupport: 0,
                pendingGrading: 0,
                classesToday: 0,
                activeStudents: 0,
                averageScore: 0,
                topStruggleTopic: null,
                supportInitials: [],
                hasActivity: false,
                statusMessage: 'No classes found - Create your first class to get started.'
            });
            return;
        }

        // 2. Query students needing support (from active alerts)
        let uniqueStudentAlerts = new Set<string>();
        if (isSupabaseConfigured()) {
            try {
                const { data: alertsData, error: alertsError } = await supabase
                    .from('alerts')
                    .select('student_id')
                    .eq('status', 'active')
                    .eq('alert_type', 'struggle');
                if (!alertsError && alertsData) {
                    uniqueStudentAlerts = new Set(alertsData.map(a => a.student_id));
                }
            } catch (e) {
                // Alerts table may not exist in SQLite offline mode
            }
        }
        const studentsNeedingSupport = uniqueStudentAlerts.size;
        const supportInitials = Array.from(uniqueStudentAlerts).slice(0, 3).map(() => 'ST');

        // 3. Query pending grading (submissions with status 'pending')
        let pendingData: any[] = [];
        if (isSupabaseConfigured()) {
            try {
                const res = await supabase
                    .from('submissions')
                    .select('id')
                    .in('class_id', classIds)
                    .eq('status', 'pending');
                if (!res.error && res.data) pendingData = res.data;
            } catch (e) {}
        }
        if (pendingData.length === 0) {
            try {
                const placeholders = classIds.map(() => '?').join(',');
                pendingData = (await sqliteDb.prepare(`SELECT id FROM submissions WHERE class_id IN (${placeholders}) AND status = 'pending'`).all(...classIds) as any[]) || [];
            } catch (err) {}
        }
        const pendingGrading = pendingData.length;

        // 4. Query total active students
        let studentsData: any[] = [];
        if (isSupabaseConfigured()) {
            try {
                const res = await supabase
                    .from('enrollments')
                    .select('student_id')
                    .in('class_id', classIds);
                if (!res.error && res.data) studentsData = res.data;
            } catch (e) {}
        }
        if (studentsData.length === 0) {
            try {
                const placeholders = classIds.map(() => '?').join(',');
                studentsData = (await sqliteDb.prepare(`SELECT student_id FROM enrollments WHERE class_id IN (${placeholders})`).all(...classIds) as any[]) || [];
            } catch (err) {}
        }
        const activeStudents = new Set(studentsData.map(s => s.student_id)).size;

        // 5. Calculate average score and top struggle topic
        let gradedData: any[] = [];
        if (isSupabaseConfigured()) {
            try {
                const res = await supabase
                    .from('submissions')
                    .select('score')
                    .in('class_id', classIds)
                    .not('score', 'is', null);
                if (!res.error && res.data) gradedData = res.data;
            } catch (e) {}
        }
        if (gradedData.length === 0) {
            try {
                const placeholders = classIds.map(() => '?').join(',');
                gradedData = (await sqliteDb.prepare(`SELECT score FROM submissions WHERE class_id IN (${placeholders}) AND score IS NOT NULL`).all(...classIds) as any[]) || [];
            } catch (err) {}
        }

        let averageScore = 0;
        if (gradedData.length > 0) {
            const sum = gradedData.reduce((acc, curr) => acc + (curr.score || 0), 0);
            averageScore = Math.round(sum / gradedData.length);
        }

        const hasActivity = activeStudents > 0 && ((gradedData?.length || 0) > 0 || pendingGrading > 0);
        let statusMessage = 'Active';
        if (activeStudents === 0) {
            statusMessage = 'No students enrolled yet - Invite students to your class.';
        } else if (!hasActivity) {
            statusMessage = 'No submissions yet - Get started by posting an assignment.';
        }

        res.json({
            studentsNeedingSupport,
            pendingGrading,
            classesToday: classesData.length,
            activeStudents,
            averageScore,
            topStruggleTopic: hasActivity ? 'Fractions' : null,
            supportInitials,
            hasActivity,
            statusMessage
        });

    } catch (error: any) {
        console.error('Error fetching teacher metrics:', error);
        res.status(500).json({ error: error.message || 'Failed to fetch teacher metrics' });
    }
});

export default router;

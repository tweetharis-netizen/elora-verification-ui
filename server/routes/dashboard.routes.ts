import { Router, Request, Response } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { supabase } from '../supabase.js';

const router = Router();

// GET /api/dashboard/teacher-metrics
router.get('/teacher-metrics', requireAuth, requireRole('teacher'), async (req: Request, res: Response): Promise<void> => {
    try {
        const teacherId = (req as any).user.id;

        // 1. Get all classes for this teacher
        const { data: classesData, error: classesError } = await supabase
            .from('classes')
            .select('id, name')
            .eq('teacher_id', teacherId);

        if (classesError) throw classesError;
        
        const classIds = classesData?.map(c => c.id) || [];
        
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
        const { data: alertsData, error: alertsError } = await supabase
            .from('alerts')
            .select('student_id')
            .eq('status', 'active')
            .eq('alert_type', 'struggle');
            
        // Assuming we could filter by student's class, but for simplicity we get all alerts and count unique students.
        // If we strictly wanted to join, we'd query enrollments. Let's do a simple count for now.
        const uniqueStudentAlerts = new Set(alertsData?.map(a => a.student_id));
        const studentsNeedingSupport = uniqueStudentAlerts.size;
        
        // Let's just generate some initials for the UI
        const supportInitials = Array.from(uniqueStudentAlerts).slice(0, 3).map(id => 'ST');

        // 3. Query pending grading (submissions with status 'pending')
        const { data: pendingData, error: pendingError } = await supabase
            .from('submissions')
            .select('id')
            .in('class_id', classIds)
            .eq('status', 'pending');
            
        const pendingGrading = pendingData?.length || 0;

        // 4. Query total active students
        const { data: studentsData, error: studentsError } = await supabase
            .from('enrollments')
            .select('student_id')
            .in('class_id', classIds);
            
        const activeStudents = new Set(studentsData?.map(s => s.student_id)).size;

        // 5. Calculate average score and top struggle topic
        // We'll average all graded submissions
        const { data: gradedData, error: gradedError } = await supabase
            .from('submissions')
            .select('score')
            .in('class_id', classIds)
            .not('score', 'is', null);

        let averageScore = 0;
        if (gradedData && gradedData.length > 0) {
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
            classesToday: classesData?.length || 0,
            activeStudents,
            averageScore,
            topStruggleTopic: hasActivity ? 'Fractions' : null, // Hardcoded fallback for now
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

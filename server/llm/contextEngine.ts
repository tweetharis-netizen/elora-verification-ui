import { sqliteDb } from '../database.js';

export const getClassContextForAi = async (classId: string): Promise<string> => {
    try {
        const classInfo = await sqliteDb.prepare(`SELECT name, subject FROM classes WHERE id = ?`).get(classId) as { name: string; subject: string; } | undefined;
        if (!classInfo) return '';

        const assignments = await sqliteDb.prepare(`
            SELECT title, due_date,
            (SELECT AVG(score) FROM assignment_attempts WHERE assignment_attempts.assignment_id = assignments.id AND score IS NOT NULL) as avg_score
            FROM assignments
            WHERE class_id = ? AND status = 'published' AND due_date >= CURRENT_TIMESTAMP - INTERVAL '14 days'
            ORDER BY due_date DESC LIMIT 3
        `).all(classId) as any[];

        const flaggedInsights = await sqliteDb.prepare(`
            SELECT student_id, score, played_at
            FROM game_sessions
            WHERE class_id = ? AND score_verified = TRUE AND score < 70 AND played_at >= CURRENT_TIMESTAMP - INTERVAL '14 days'
            ORDER BY played_at DESC LIMIT 3
        `).all(classId) as any[];

        let contextStr = `[Class Context: ${classInfo.name} (${classInfo.subject})]\n`;

        if (assignments.length > 0) {
            contextStr += `Active Assignments:\n`;
            for (const a of assignments) {
                const scoreStr = a.avg_score !== null ? `${Math.round(a.avg_score)}%` : 'N/A';
                const dueStr = a.due_date ? new Date(a.due_date).toLocaleDateString() : 'No due date';
                contextStr += `- ${a.title} (Due: ${dueStr}) - Avg Score: ${scoreStr}\n`;
            }
        }

        if (flaggedInsights.length > 0) {
            contextStr += `Recent Flagged Insights (Scores < 70):\n`;
            
            // Map student IDs to names
            const studentIds = [...new Set(flaggedInsights.map((f: any) => f.student_id))];
            if (studentIds.length > 0) {
                const placeholders = studentIds.map(() => '?').join(',');
                const students = await sqliteDb.prepare(`SELECT id, name FROM users WHERE id IN (${placeholders})`).all(...studentIds) as { id: string; name: string; }[];
                const nameMap = new Map(students.map(s => [s.id, s.name]));
                
                for (const f of flaggedInsights) {
                    const studentName = nameMap.get(f.student_id) || 'Unknown Student';
                    const dateStr = new Date(f.played_at).toLocaleDateString();
                    contextStr += `- ${studentName} scored ${f.score}% on ${dateStr}\n`;
                }
            }
        }

        return contextStr.trim();
    } catch (err) {
        console.error('[contextEngine] Failed to fetch class context for AI:', err);
        return '';
    }
};

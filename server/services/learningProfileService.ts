import { sqliteDb } from '../database.js';

export interface LearnerEvidence {
    id: string;
    studentId: string;
    conceptId: string;
    totalAttempts: number;
    successfulAttempts: number;
    masteryScore: number;
    lastAssessedAt: string;
}

/**
 * Updates the learner's evidence profile with new submission results.
 */
export async function updateLearnerEvidence(studentId: string, conceptId: string, isCorrect: boolean): Promise<void> {
    if (!studentId || !conceptId) return;

    // We'll use SQLite UPSERT (ON CONFLICT) to update the record.
    const now = new Date().toISOString();
    
    // Simple mastery calculation: (successful / total) * 100, but we just increment here and calculate mastery later or in the trigger/code.
    
    try {
        const existing = await sqliteDb.prepare(
            `SELECT * FROM learner_evidence WHERE student_id = ? AND concept_id = ?`
        ).get(studentId, conceptId) as any;

        if (existing) {
            const newTotal = existing.total_attempts + 1;
            const newSuccess = existing.successful_attempts + (isCorrect ? 1 : 0);
            const newMastery = newTotal > 0 ? (newSuccess / newTotal) * 100 : 0;
            
            await sqliteDb.prepare(`
                UPDATE learner_evidence
                SET total_attempts = ?, successful_attempts = ?, mastery_score = ?, last_assessed_at = ?
                WHERE id = ?
            `).run(newTotal, newSuccess, newMastery, now, existing.id);
        } else {
            const newId = `ev_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
            const newSuccess = isCorrect ? 1 : 0;
            const newMastery = isCorrect ? 100 : 0;
            
            await sqliteDb.prepare(`
                INSERT INTO learner_evidence (id, student_id, concept_id, total_attempts, successful_attempts, mastery_score, last_assessed_at)
                VALUES (?, ?, ?, 1, ?, ?, ?)
            `).run(newId, studentId, conceptId, newSuccess, newMastery, now);
        }
    } catch (err) {
        console.error('[learningProfileService] Error updating learner evidence:', err);
    }
}

/**
 * Returns a summarized profile of strengths and growth areas for the student to prevent hallucinations.
 */
export async function getStudentLearningProfile(studentId: string): Promise<string> {
    try {
        const evidences = await sqliteDb.prepare(`
            SELECT concept_id, mastery_score, total_attempts
            FROM learner_evidence
            WHERE student_id = ?
            ORDER BY mastery_score DESC
        `).all(studentId) as any[];

        if (!evidences || evidences.length === 0) {
            return "No prior learning evidence available for this student.";
        }

        const strengths: string[] = [];
        const growthAreas: string[] = [];

        for (const ev of evidences) {
            // Only count if they've attempted it a few times or we just use any data we have
            const conceptName = formatConceptName(ev.concept_id);
            if (ev.mastery_score >= 70) {
                strengths.push(conceptName);
            } else if (ev.mastery_score <= 40) {
                growthAreas.push(conceptName);
            }
        }

        let summary = "Learner Profile Summary:\n";
        
        if (strengths.length > 0) {
            summary += `- Strengths (Concepts mastered): ${strengths.slice(0, 5).join(', ')}\n`;
        } else {
            summary += `- Strengths: Keep practicing to build mastery in new concepts.\n`;
        }

        if (growthAreas.length > 0) {
            summary += `- Growth Areas (Needs practice): ${growthAreas.slice(0, 5).join(', ')}\n`;
        } else {
            summary += `- Growth Areas: No major weaknesses identified currently.\n`;
        }
        
        return summary;
    } catch (err) {
        console.error('[learningProfileService] Error fetching student learning profile:', err);
        return "Learning profile currently unavailable.";
    }
}

function formatConceptName(conceptId: string): string {
    // Basic formatting: "algebra-factorisation" -> "Algebra Factorisation"
    return conceptId
        .split(/[-_]/)
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
}

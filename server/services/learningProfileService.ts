import { sqliteDb } from '../database.js';

export type LearnerSignalStatus = 'INSUFFICIENT_EVIDENCE' | 'EMERGING_STRENGTH' | 'STRENGTH' | 'DEVELOPING';
export type LearnerTrend = 'IMPROVING' | 'STABLE' | 'DECLINING' | 'INSUFFICIENT_DATA';
export type EvidenceConfidence = 'high' | 'medium' | 'low';
export type EvidenceSourceType = 'mcq' | 'open_ended_rubric' | 'game' | 'hybrid' | 'teacher_review' | 'library';
export type GradingSource = 'ai' | 'teacher' | 'system' | 'game';
export type EvidenceOutcome = 'correct' | 'partial' | 'incorrect' | 'needs_review';

export interface LearnerEvidenceInput {
    studentId: string;
    assignmentId?: string | null;
    questionId?: string | null;
    attemptId?: string | null;
    conceptId: string;
    conceptName?: string | null;
    objective?: string | null;
    outcome: EvidenceOutcome;
    awardedPoints?: number;
    maxPoints?: number;
    sourceType: EvidenceSourceType;
    gradingSource?: GradingSource;
    confidenceClass?: EvidenceConfidence;
    isTeacherOverride?: boolean;
    misconceptionSignal?: string | null;
    missingElements?: string[] | null;
    feedback?: string | null;
    timestamp?: string;
}

export interface ConceptEvidenceAggregate {
    conceptId: string;
    conceptName: string;
    meaningfulAttempts: number;
    correctCount: number;
    partialCount: number;
    incorrectCount: number;
    needsReviewCount: number;
    weightedAccuracy: number; // 0 to 100
    olderAccuracy: number | null;
    recentAccuracy: number | null;
    trend: LearnerTrend;
    signalStatus: LearnerSignalStatus;
    evidenceConfidence: EvidenceConfidence;
    consistency: number; // 0 to 1 (1 = very consistent)
    lastAssessedAt: string;
    hasAcademicEvidence: boolean;
}

export function formatConceptName(conceptId: string): string {
    if (!conceptId) return 'General';
    return conceptId
        .split(/[-_]/)
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
}

/**
 * Returns source weight representing evidence quality
 */
export function getSourceWeight(sourceType: EvidenceSourceType, confidenceClass: EvidenceConfidence = 'high'): number {
    switch (sourceType) {
        case 'teacher_review':
            return 1.0;
        case 'mcq':
            return 1.0;
        case 'library':
            return 0.95;
        case 'open_ended_rubric':
            return confidenceClass === 'high' ? 0.95 : confidenceClass === 'medium' ? 0.70 : 0.40;
        case 'hybrid':
            return 0.85;
        case 'game':
            // Game score alone MUST NEVER establish academic mastery
            return 0.35;
        default:
            return 0.80;
    }
}

/**
 * Inserts or updates an individual learner evidence record with strict idempotency and teacher override protection.
 */
export async function recordLearnerEvidence(input: LearnerEvidenceInput): Promise<void> {
    const studentId = input.studentId;
    const conceptId = input.conceptId?.trim();
    if (!studentId || !conceptId) return;

    const assignmentId = input.assignmentId || '';
    const questionId = input.questionId || '';
    const attemptId = input.attemptId || '';
    const conceptName = input.conceptName || formatConceptName(conceptId);
    const awardedPoints = input.awardedPoints ?? (input.outcome === 'correct' ? 100 : input.outcome === 'partial' ? 50 : 0);
    const maxPoints = input.maxPoints ?? 100;
    const sourceType = input.sourceType || 'mcq';
    const gradingSource = input.gradingSource || 'system';
    const confidenceClass = input.confidenceClass || 'high';
    const isTeacherOverride = input.isTeacherOverride === true;
    const misconceptionSignal = input.misconceptionSignal || null;
    const missingElements = Array.isArray(input.missingElements) ? JSON.stringify(input.missingElements) : null;
    const feedback = input.feedback || null;
    const now = input.timestamp || new Date().toISOString();

    try {
        // Check for existing record for idempotency
        const existing = await sqliteDb.prepare(`
            SELECT id, is_teacher_override FROM learner_evidence_records
            WHERE student_id = ? AND assignment_id = ? AND question_id = ? AND attempt_id = ?
        `).get(studentId, assignmentId, questionId, attemptId) as any;

        if (existing) {
            // Safety invariant: Once a teacher overrides an AI result, future automated grading must not overwrite it!
            if (existing.is_teacher_override && !isTeacherOverride) {
                console.log(`[LearnerEvidence] Skipping automated overwrite of teacher-overridden record ${existing.id}`);
                return;
            }

            // Update existing record
            await sqliteDb.prepare(`
                UPDATE learner_evidence_records
                SET outcome = ?, awarded_points = ?, max_points = ?, source_type = ?,
                    grading_source = ?, confidence_class = ?, is_teacher_override = ?,
                    misconception_signal = ?, missing_elements = ?, feedback = ?, created_at = ?
                WHERE id = ?
            `).run(
                input.outcome, awardedPoints, maxPoints, sourceType,
                gradingSource, confidenceClass, isTeacherOverride ? 1 : 0,
                misconceptionSignal, missingElements, feedback, now, existing.id
            );
        } else {
            const newId = `ev_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
            await sqliteDb.prepare(`
                INSERT INTO learner_evidence_records (
                    id, student_id, assignment_id, question_id, attempt_id,
                    concept_id, concept_name, objective, outcome, awarded_points,
                    max_points, source_type, grading_source, confidence_class,
                    is_teacher_override, misconception_signal, missing_elements,
                    feedback, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `).run(
                newId, studentId, assignmentId, questionId, attemptId,
                conceptId, conceptName, input.objective || null, input.outcome, awardedPoints,
                maxPoints, sourceType, gradingSource, confidenceClass,
                isTeacherOverride ? 1 : 0, misconceptionSignal, missingElements,
                feedback, now
            );
        }

        // Recompute pre-aggregated summary for this concept
        await refreshConceptAggregate(studentId, conceptId, conceptName);
    } catch (err) {
        console.error('[learningProfileService] Error recording learner evidence:', err);
    }
}

/**
 * Recomputes and persists the aggregated concept patterns for a student.
 */
export async function refreshConceptAggregate(
    studentId: string,
    conceptId: string,
    conceptName?: string
): Promise<ConceptEvidenceAggregate | null> {
    try {
        // Bounded recency query: last 20 attempts for this concept
        const records = await sqliteDb.prepare(`
            SELECT * FROM learner_evidence_records
            WHERE student_id = ? AND concept_id = ?
            ORDER BY created_at ASC
            LIMIT 20
        `).all(studentId, conceptId) as any[];

        if (!records || records.length === 0) {
            return null;
        }

        const agg = aggregateEvidenceRecords(conceptId, conceptName || formatConceptName(conceptId), records);

        // Upsert into pre-aggregated learner_evidence table
        const existingSummary = await sqliteDb.prepare(`
            SELECT id FROM learner_evidence WHERE student_id = ? AND concept_id = ?
        `).get(studentId, conceptId) as any;

        const now = new Date().toISOString();
        if (existingSummary) {
            await sqliteDb.prepare(`
                UPDATE learner_evidence
                SET total_attempts = ?, successful_attempts = ?, mastery_score = ?,
                    signal_status = ?, trend = ?, confidence = ?, concept_name = ?,
                    partial_attempts = ?, incorrect_attempts = ?, recent_accuracy = ?,
                    last_assessed_at = ?
                WHERE id = ?
            `).run(
                agg.meaningfulAttempts,
                agg.correctCount,
                agg.weightedAccuracy,
                agg.signalStatus,
                agg.trend,
                agg.evidenceConfidence,
                agg.conceptName,
                agg.partialCount,
                agg.incorrectCount,
                agg.recentAccuracy ?? agg.weightedAccuracy,
                now,
                existingSummary.id
            );
        } else {
            const summaryId = `agg_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
            await sqliteDb.prepare(`
                INSERT INTO learner_evidence (
                    id, student_id, concept_id, total_attempts, successful_attempts,
                    mastery_score, signal_status, trend, confidence, concept_name,
                    partial_attempts, incorrect_attempts, recent_accuracy, last_assessed_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `).run(
                summaryId,
                studentId,
                conceptId,
                agg.meaningfulAttempts,
                agg.correctCount,
                agg.weightedAccuracy,
                agg.signalStatus,
                agg.trend,
                agg.evidenceConfidence,
                agg.conceptName,
                agg.partialCount,
                agg.incorrectCount,
                agg.recentAccuracy ?? agg.weightedAccuracy,
                now
            );
        }

        return agg;
    } catch (err) {
        console.error('[learningProfileService] Error refreshing concept aggregate:', err);
        return null;
    }
}

/**
 * Pure aggregation logic with conservative thresholds, source weighting, and bounded recency decay.
 */
export function aggregateEvidenceRecords(
    conceptId: string,
    conceptName: string,
    records: any[]
): ConceptEvidenceAggregate {
    if (!records || records.length === 0) {
        return {
            conceptId,
            conceptName,
            meaningfulAttempts: 0,
            correctCount: 0,
            partialCount: 0,
            incorrectCount: 0,
            needsReviewCount: 0,
            weightedAccuracy: 0,
            olderAccuracy: null,
            recentAccuracy: null,
            trend: 'INSUFFICIENT_DATA',
            signalStatus: 'INSUFFICIENT_EVIDENCE',
            evidenceConfidence: 'low',
            consistency: 0,
            lastAssessedAt: new Date().toISOString(),
            hasAcademicEvidence: false,
        };
    }

    let correctCount = 0;
    let partialCount = 0;
    let incorrectCount = 0;
    let needsReviewCount = 0;
    let hasAcademicEvidence = false;

    // Filter out unconfirmed needs_review records from mastery/weakness conclusions
    const evaluatedRecords: {
        scoreFraction: number; // 0.0 to 1.0
        weight: number;
        outcome: EvidenceOutcome;
        isAcademic: boolean;
        timestamp: string;
    }[] = [];

    const totalN = records.length;

    for (let i = 0; i < totalN; i++) {
        const r = records[i];
        const outcome = r.outcome as EvidenceOutcome;
        const sourceType = (r.source_type || 'mcq') as EvidenceSourceType;
        const confidenceClass = (r.confidence_class || 'high') as EvidenceConfidence;
        const isAcademic = sourceType !== 'game';

        if (isAcademic) {
            hasAcademicEvidence = true;
        }

        if (outcome === 'needs_review') {
            needsReviewCount++;
            continue; // Excluded from strong mastery/weakness conclusions
        }

        if (outcome === 'correct') correctCount++;
        else if (outcome === 'partial') partialCount++;
        else incorrectCount++;

        const maxPoints = r.max_points > 0 ? r.max_points : 100;
        const awarded = r.awarded_points ?? (outcome === 'correct' ? maxPoints : outcome === 'partial' ? maxPoints * 0.5 : 0);
        const scoreFraction = Math.max(0, Math.min(1, awarded / maxPoints));

        // Source weight
        const baseSourceWeight = r.is_teacher_override ? 1.0 : getSourceWeight(sourceType, confidenceClass);

        // Recency decay factor within window: oldest = 0.75, newest = 1.35
        const recencyFactor = totalN > 1 ? 0.75 + 0.60 * (i / (totalN - 1)) : 1.0;
        const finalWeight = baseSourceWeight * recencyFactor;

        evaluatedRecords.push({
            scoreFraction,
            weight: finalWeight,
            outcome,
            isAcademic,
            timestamp: r.created_at || new Date().toISOString(),
        });
    }

    const meaningfulAttempts = evaluatedRecords.length;

    // If no meaningful attempts or exclusively non-academic/needs_review
    if (meaningfulAttempts === 0) {
        return {
            conceptId,
            conceptName,
            meaningfulAttempts: 0,
            correctCount,
            partialCount,
            incorrectCount,
            needsReviewCount,
            weightedAccuracy: 0,
            olderAccuracy: null,
            recentAccuracy: null,
            trend: 'INSUFFICIENT_DATA',
            signalStatus: 'INSUFFICIENT_EVIDENCE',
            evidenceConfidence: 'low',
            consistency: 0,
            lastAssessedAt: records && records.length > 0 ? (records[records.length - 1]?.created_at || new Date().toISOString()) : new Date().toISOString(),
            hasAcademicEvidence: false,
        };
    }

    // Compute weighted accuracy
    let sumScoreWeights = 0;
    let sumWeights = 0;
    for (const item of evaluatedRecords) {
        sumScoreWeights += item.scoreFraction * item.weight;
        sumWeights += item.weight;
    }
    const weightedAccuracy = sumWeights > 0 ? Math.round((sumScoreWeights / sumWeights) * 100) : 0;

    // Trend detection: compare older half vs recent half
    let trend: LearnerTrend = 'INSUFFICIENT_DATA';
    let olderAccuracy: number | null = null;
    let recentAccuracy: number | null = null;

    if (meaningfulAttempts >= 3) {
        const mid = Math.floor(meaningfulAttempts / 2);
        const olderSlice = evaluatedRecords.slice(0, mid);
        const recentSlice = evaluatedRecords.slice(mid);

        const olderAvg = olderSlice.reduce((s, it) => s + it.scoreFraction, 0) / olderSlice.length;
        const recentAvg = recentSlice.reduce((s, it) => s + it.scoreFraction, 0) / recentSlice.length;

        olderAccuracy = Math.round(olderAvg * 100);
        recentAccuracy = Math.round(recentAvg * 100);

        const diff = recentAvg - olderAvg;
        if (diff >= 0.25) {
            trend = 'IMPROVING';
        } else if (diff <= -0.25) {
            trend = 'DECLINING';
        } else {
            trend = 'STABLE';
        }
    }

    // Consistency calculation (standard deviation of score fraction)
    const avgFraction = sumWeights > 0 ? sumScoreWeights / sumWeights : 0;
    let varianceSum = 0;
    for (const item of evaluatedRecords) {
        varianceSum += Math.pow(item.scoreFraction - avgFraction, 2);
    }
    const stdDev = Math.sqrt(varianceSum / meaningfulAttempts);
    const consistency = Math.max(0, Math.min(1, Number((1 - stdDev).toFixed(2))));

    // Evidence confidence
    let evidenceConfidence: EvidenceConfidence = 'low';
    if (meaningfulAttempts >= 4 && hasAcademicEvidence) {
        evidenceConfidence = 'high';
    } else if (meaningfulAttempts >= 2) {
        evidenceConfidence = 'medium';
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Conservative Thresholds
    // ─────────────────────────────────────────────────────────────────────────
    // Rules:
    // 1. One question MUST NEVER produce "student is weak at X" or "student has mastered X".
    // 2. Game score alone MUST NEVER establish academic mastery.
    // 3. One recent mistake must not erase a strong history.
    // 4. Repeated recent difficulty must be reflected as DEVELOPING.

    let signalStatus: LearnerSignalStatus = 'INSUFFICIENT_EVIDENCE';

    // Must have at least 3 meaningful academic attempts to declare STRENGTH or DEVELOPING
    if (meaningfulAttempts < 3 || !hasAcademicEvidence) {
        if (meaningfulAttempts >= 2 && weightedAccuracy >= 70 && hasAcademicEvidence) {
            signalStatus = 'EMERGING_STRENGTH';
        } else {
            signalStatus = 'INSUFFICIENT_EVIDENCE';
        }
    } else {
        // We have >= 3 meaningful academic attempts
        const recentRecords = evaluatedRecords.slice(-3);
        const recentCorrect = recentRecords.filter(r => r.scoreFraction >= 0.75).length;
        const recentIncorrect = recentRecords.filter(r => r.scoreFraction < 0.35).length;

        const isRecentSingleMistakeOnStrongHistory = correctCount >= 3 && incorrectCount === 1 && weightedAccuracy >= 65;
        const isSustainedRecentSuccessOverOldWeakness = trend === 'IMPROVING' && recentCorrect >= 3 && weightedAccuracy >= 68;

        if (
            (weightedAccuracy >= 78 && (recentCorrect >= 2 || trend === 'IMPROVING' || trend === 'STABLE')) ||
            isRecentSingleMistakeOnStrongHistory ||
            isSustainedRecentSuccessOverOldWeakness
        ) {
            signalStatus = 'STRENGTH';
        } else if (weightedAccuracy <= 50 || (recentIncorrect >= 2 && weightedAccuracy <= 60)) {
            // Repeated meaningful difficulty
            signalStatus = 'DEVELOPING';
        } else if (weightedAccuracy >= 65 || (trend === 'IMPROVING' && recentCorrect >= 2)) {
            signalStatus = 'EMERGING_STRENGTH';
        } else {
            signalStatus = 'INSUFFICIENT_EVIDENCE';
        }
    }

    return {
        conceptId,
        conceptName,
        meaningfulAttempts,
        correctCount,
        partialCount,
        incorrectCount,
        needsReviewCount,
        weightedAccuracy,
        olderAccuracy,
        recentAccuracy,
        trend,
        signalStatus,
        evidenceConfidence,
        consistency,
        lastAssessedAt: records[records.length - 1].created_at || new Date().toISOString(),
        hasAcademicEvidence,
    };
}

/**
 * Backward-compatible helper for simple call sites
 */
export async function updateLearnerEvidence(studentId: string, conceptId: string, isCorrect: boolean): Promise<void> {
    if (!studentId || !conceptId) return;
    await recordLearnerEvidence({
        studentId,
        conceptId,
        outcome: isCorrect ? 'correct' : 'incorrect',
        sourceType: 'mcq',
        gradingSource: 'system',
    });
}

/**
 * Compiles a rich, conservative, evidence-backed learner profile string for Student Copilot.
 */
export async function getStudentLearningProfile(studentId: string): Promise<string> {
    try {
        // Query recent individual answers for specific grounding
        const recentAnswers = await sqliteDb.prepare(`
            SELECT sa.question_id, sa.answer_text, sa.is_correct, sa.score, sa.ai_feedback, sa.needs_review,
                   a.title as assignment_title, sa.created_at, ler.concept_name, ler.concept_id, ler.misconception_signal
            FROM submission_answers sa
            JOIN submissions s ON sa.submission_id = s.id
            JOIN assignments a ON s.assignment_id = a.id
            LEFT JOIN learner_evidence_records ler ON ler.student_id = s.student_id AND ler.question_id = sa.question_id
            WHERE s.student_id = ?
            ORDER BY sa.created_at DESC
            LIMIT 5
        `).all(studentId) as any[];

        // Query pre-aggregated concept summaries
        const summaries = await sqliteDb.prepare(`
            SELECT * FROM learner_evidence
            WHERE student_id = ?
            ORDER BY mastery_score DESC
        `).all(studentId) as any[];

        if ((!summaries || summaries.length === 0) && (!recentAnswers || recentAnswers.length === 0)) {
            return "No prior learning evidence available yet for this student. Respond cautiously and collect practice before making claims.";
        }

        let output = "[LEARNER PROFILE & EVIDENCE PATTERNS]\n";
        output += "IMPORTANT GUIDELINES FOR ELORA:\n";
        output += "- Do not make absolute claims ('You are terrible at X' or 'You are a master of Y').\n";
        output += "- Use evidence-grounded phrasing: 'Recent work suggests...', 'Your recent results show...'.\n";
        output += "- For 'What should I work on?', suggest the top Developing concept with specific context.\n";
        output += "- For 'What am I good at?', cite only verified Strong concepts.\n";
        output += "- For 'Why did I get this wrong?', explain using the actual student response and feedback below.\n";
        output += "- If a question has needs_review, state: 'I\\'m not confident the question was graded clearly enough to explain the result yet.'\n\n";

        // Group concepts by signal status
        const strong: string[] = [];
        const developing: string[] = [];
        const emerging: string[] = [];
        const insufficient: string[] = [];

        for (const sum of summaries) {
            const name = sum.concept_name || formatConceptName(sum.concept_id);
            const status = sum.signal_status || (sum.mastery_score >= 75 ? 'STRENGTH' : sum.mastery_score <= 45 ? 'DEVELOPING' : 'INSUFFICIENT_EVIDENCE');
            const detail = `(${sum.total_attempts} attempts, ${Math.round(sum.mastery_score)}% accuracy, trend: ${sum.trend || 'STABLE'})`;

            if (status === 'STRENGTH') {
                strong.push(`${name} ${detail}`);
            } else if (status === 'DEVELOPING') {
                developing.push(`${name} ${detail}`);
            } else if (status === 'EMERGING_STRENGTH') {
                emerging.push(`${name} ${detail}`);
            } else {
                insufficient.push(`${name} (Insufficient data: ${sum.total_attempts} attempt${sum.total_attempts === 1 ? '' : 's'})`);
            }
        }

        output += "DERIVED LEARNER SIGNALS:\n";
        if (strong.length > 0) output += `- Strong: ${strong.join('; ')}\n`;
        if (developing.length > 0) output += `- Developing: ${developing.join('; ')}\n`;
        if (emerging.length > 0) output += `- Emerging: ${emerging.join('; ')}\n`;
        if (insufficient.length > 0) output += `- Insufficient Evidence: ${insufficient.join('; ')}\n`;

        if (recentAnswers && recentAnswers.length > 0) {
            output += "\nRECENT EVIDENCE (Highest Priority for Grounding):\n";
            for (const ans of recentAnswers) {
                const status = ans.needs_review
                    ? 'Needs Review (Uncertain / Flagged)'
                    : ans.is_correct
                        ? 'Correct'
                        : (ans.score > 0 ? `Partial (${ans.score}%)` : 'Incorrect');

                output += `- Assignment: ${ans.assignment_title}\n`;
                if (ans.concept_name) output += `  Concept: ${ans.concept_name}\n`;
                output += `  Student Answer: "${ans.answer_text}"\n`;
                output += `  Outcome: ${status}\n`;
                if (ans.misconception_signal) {
                    output += `  Misconception: ${ans.misconception_signal}\n`;
                }
                if (ans.ai_feedback) {
                    output += `  Feedback: ${ans.ai_feedback}\n`;
                }
                output += '\n';
            }
        }

        return output;
    } catch (err) {
        console.error('[learningProfileService] Error building learning profile:', err);
        return "Learning profile currently unavailable.";
    }
}

import { Request, Response } from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'crypto';
import crypto from 'crypto';
import { db, Submission, Assignment, AssignmentAttempt } from '../db.js';
import { AuthRequest } from '../middleware/auth.js';
import { sqliteDb, executeTransaction } from '../database.js';
import { isDemoContext, normalizeUserId, isValidUuid } from '../middleware/context.js';
import { createGoogleCoursework } from './googleClassroom.js';
import { handleIncorrectSubmission } from '../services/errorCardService.js';
import { ensureValidUuid } from '../utils/uuid.js';
import { cacheService } from '../services/cacheService.js';
import { updateLearnerEvidence, recordLearnerEvidence, formatConceptName } from '../services/learningProfileService.js';

const STUDENT_VISIBLE_QUESTION_KEYS = new Set([
  'correctanswer', 'correctoptionindex', 'correctindex', 'correctchoice',
  'answer', 'answertext', 'studentanswer', 'answerkey', 'expectedanswer', 'expectedoptionindex',
  'modelanswer', 'modelsolution', 'solution', 'explanation', 'reasoning',
  'correctexplanation', 'answerexplanation', 'solutionsteps', 'workedsolution',
  'iscorrect', 'correctness', 'rubric', 'rubriccriteria', 'gradingrubric', 'gradingkey',
]);

function toStudentVisibleQuestion(question: any): any {
  const strip = (value: any): any => {
    if (Array.isArray(value)) return value.map(strip);
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value)
      .filter(([key]) => {
        const normalized = key.toLowerCase().replace(/[_\\s-]/g, '');
        return !STUDENT_VISIBLE_QUESTION_KEYS.has(normalized)
          && !normalized.includes('correct')
          && !normalized.includes('rubric')
          && !normalized.includes('modelanswer')
          && !normalized.includes('modelsolution')
          && !normalized.includes('expectedanswer')
          && !normalized.includes('expectedoption')
          && !normalized.includes('answerkey')
          && !normalized.includes('explanation')
          && !normalized.includes('reasoning')
          && !normalized.includes('solution')
          && !normalized.startsWith('grading');
      })
      .map(([key, nested]) => [key, strip(nested)]));
  };
  return strip(question && typeof question === 'object' ? question : {});
}

export const getAssignments = async (req: AuthRequest, res: Response) => {
  const teacherId = normalizeUserId(req.user?.id) || req.user?.id || '';
  const classId = (req.query.classId || req.query.class_id || req.query.classroomId) as string | undefined;

  if (isDemoContext(req)) {
    // existing in-memory logic unchanged
    const myAssignments = db.assignments.filter(a => a.teacherId === teacherId && (!classId || !a.classroomId || a.classroomId === classId));
    const result = myAssignments.map(a => {
      const cls = db.classes.find(c => c.id === a.classroomId);
      return { ...a, className: cls ? cls.name : 'Unknown Class' };
    });
    return res.json(result);
  }

  // Real path
  let query = `
    SELECT a.*, c.name as class_name,
      (SELECT COUNT(*) FROM assignment_attempts aa 
       WHERE aa.assignment_id = a.id) as total_students,
      (SELECT COUNT(*) FROM assignment_attempts aa 
       WHERE aa.assignment_id = a.id AND aa.status = 'submitted') as submitted_count
    FROM assignments a
    LEFT JOIN classes c ON c.id = a.class_id
    WHERE a.teacher_id = ?
  `;
  const params: any[] = [teacherId];

  if (classId) {
    query += ` AND a.class_id = ?`;
    params.push(classId);
  }

  query += ` ORDER BY a.created_at DESC`;
  const rows = await sqliteDb.prepare(query).all(...params) as any[];

  const result = rows.map(r => ({
    id: r.id,
    classroomId: r.class_id,
    teacherId: r.teacher_id,
    gamePackId: r.game_pack_id,
    title: r.title,
    description: r.description,
    questionCount: (() => {
      try {
        const q = typeof r.questions === 'string' ? JSON.parse(r.questions) : r.questions;
        return Array.isArray(q) ? q.length : 0;
      } catch {
        return 0;
      }
    })(),
    questions: (() => {
      try {
        return r.questions ? (typeof r.questions === 'string' ? JSON.parse(r.questions) : r.questions) : [];
      } catch {
        return [];
      }
    })(),
    dueDate: r.due_date,
    isPublished: r.status === 'published',
    createdAt: r.created_at,
    className: r.class_name,
    status: r.status === 'draft' ? 'info' : 
            new Date(r.due_date) < new Date() ? 'warning' : 'info',
    statusLabel: r.status === 'draft' ? 'DRAFT' : 
                 new Date(r.due_date) < new Date() ? 'OVERDUE' : 'DUE SOON',
    count: `${r.submitted_count} / ${r.total_students} submitted`,
    missionType: r.mission_type || undefined,
    difficulty: r.difficulty || undefined,
    reward: r.reward_xp ? {
      xp: r.reward_xp,
      badge: r.reward_badge || undefined,
      label: r.reward_label,
    } : undefined,
    standardIds: r.standard_ids ? (() => {
      try {
        return JSON.parse(r.standard_ids);
      } catch {
        return [];
      }
    })() : undefined,
    assignmentMode: r.assignment_mode || 'standard',
    artifactHtml: r.artifact_html || null,
    revision: Number(r.revision ?? 1),
    updatedAt: r.updated_at || r.created_at || new Date().toISOString(),
  }));

  res.json(result);

};

import { evaluateSubmission, checkSemanticEquivalence } from '../services/aiGradingService.js';

export const submitAssignment = async (req: AuthRequest, res: Response) => {
    try {
        const studentId = req.user!.id;
        const assignmentId = req.params.id;
        const answers = Array.isArray(req.body.answers) ? req.body.answers : (Array.isArray(req.body.results) ? req.body.results : []);

        if (!Array.isArray(answers)) {
            return res.status(400).json({ error: 'answers array is required' });
        }

        // Fetch assignment and its questions
        let assignment;
        if (isDemoContext(req)) {
            assignment = db.assignments.find(a => a.id === assignmentId);
        } else {
            assignment = await sqliteDb.prepare(`SELECT * FROM assignments WHERE id = ?`).get(assignmentId) as any;
        }

        if (!assignment) {
            return res.status(404).json({ error: 'Assignment not found' });
        }

        if (!isDemoContext(req)) {
            const existingSubmission = await sqliteDb.prepare(`
                SELECT id FROM submissions WHERE assignment_id = ? AND student_id = ? AND status IN ('submitted', 'completed', 'graded')
            `).get(assignmentId, studentId);
            
            if (existingSubmission) {
                return res.status(400).json({ error: 'Assignment already completed.' });
            }
        }

        let questions: any[] = [];
        if (assignment.questions) {
            questions = typeof assignment.questions === 'string' ? JSON.parse(assignment.questions) : assignment.questions;
        }
        if (!Array.isArray(questions) || questions.length === 0) {
            return res.status(422).json({ error: 'Assessment has no scoreable questions.' });
        }
        const submittedIds = new Set<string>();
        for (const answer of answers) {
            if (!answer || typeof answer !== 'object') {
                return res.status(400).json({ error: 'Malformed answer.' });
            }
            if (answer.questionId !== undefined) {
                if (typeof answer.questionId !== 'string' || submittedIds.has(answer.questionId) ||
                    !questions.some((question: any) => question.id === answer.questionId)) {
                    return res.status(400).json({ error: 'Unknown or duplicate question.' });
                }
                submittedIds.add(answer.questionId);
            }
        }

        let totalScore = 0;
        let maxScore = questions.length * 100; // Assume each question is 100 pts max
        const evaluatedAnswers: any[] = [];
        const wrongItems: any[] = [];
        const submissionId = `sub_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

        for (let i = 0; i < answers.length; i++) {
            const answer = answers[i];
            const question = questions.find((q: any) => q.id === answer.questionId) || questions[i]; // Fallback to index if no questionId

            if (!question) {
                continue;
            }

            let score = 0;
            let isCorrect: boolean | null = false;
            let aiFeedback = '';
            let confidenceScore: number | null = null;
            let needsReview = false;
            let misconceptionSignal: string | null = null;
            let missingElements: string[] | null = null;

            if (question.type === 'multiple_choice' || question.type === 'mcq' || question.type === 'interactive') {
                const rawValue = answer.value ?? answer.studentAnswer;
                const hasAnswer = rawValue !== undefined && rawValue !== null && String(rawValue).trim() !== '';
                const expectedIndex = Number.isInteger(question.correctOptionIndex)
                    ? question.correctOptionIndex
                    : (Number.isInteger(question.correctIndex) ? question.correctIndex : -1);
                const studentVal = String(rawValue ?? '');
                const expectedVal = String(question.options?.[expectedIndex] ?? question.correctAnswer ?? '');
                const semCheck = hasAnswer ? checkSemanticEquivalence(studentVal, expectedVal) : { isEquivalent: false };
                isCorrect = hasAnswer && (
                    rawValue === expectedIndex ||
                    rawValue === question.options?.[expectedIndex] ||
                    (expectedIndex >= 0 && semCheck.isEquivalent)
                );
                score = isCorrect ? 100 : 0;
                confidenceScore = 100;
                aiFeedback = isCorrect ? 'Correct selection.' : (question.explanation || 'Incorrect option selected.');
                totalScore += score;
            } else if (question.type === 'open_ended' || question.type === 'open-ended') {
                const rubric = String(question.rubric || question.rubricCriteria || '').trim();
                if (rubric.length < 20 || /^no rubric provided\.?$/i.test(rubric)) {
                    score = 0;
                    aiFeedback = 'This response is awaiting review because a usable grading rubric was not provided.';
                    needsReview = true;
                    isCorrect = null;
                    evaluatedAnswers.push({
                        id: `ans_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
                        submissionId,
                        questionId: question.id || `q_${i}`,
                        type: question.type || 'open_ended',
                        answerText: String(answer.value ?? answer.studentAnswer ?? ''),
                        isCorrect,
                        score,
                        aiFeedback,
                        confidenceScore: null,
                        needsReview,
                        misconceptionSignal: null,
                        missingElements: null,
                        createdAt: new Date().toISOString()
                    });
                    continue;
                }
                const studentAnswerText = String(answer.value ?? answer.studentAnswer ?? '').trim();
                const expectedAnswer = question.modelAnswer || question.correctAnswer;
                const hasProvider = Boolean(process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY);
                if (!hasProvider) {
                    const semantic = expectedAnswer
                        ? checkSemanticEquivalence(studentAnswerText, String(expectedAnswer))
                        : null;
                    if (semantic?.isEquivalent && semantic.confidence >= 90) {
                        score = 100;
                        isCorrect = true;
                        needsReview = false;
                        confidenceScore = semantic.confidence;
                        aiFeedback = 'Your response matches the expected answer.';
                        totalScore += score;
                    } else {
                        score = 0;
                        isCorrect = null;
                        needsReview = true;
                        confidenceScore = semantic?.confidence ?? null;
                        aiFeedback = 'Automated grading is unavailable, so this response is awaiting review.';
                    }
                    evaluatedAnswers.push({
                        id: `ans_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
                        submissionId,
                        questionId: question.id || `q_${i}`,
                        type: question.type || 'open_ended',
                        answerText: studentAnswerText,
                        isCorrect,
                        score,
                        aiFeedback,
                        confidenceScore,
                        needsReview,
                        misconceptionSignal: null,
                        missingElements: null,
                        createdAt: new Date().toISOString()
                    });
                    if (isCorrect === false) {
                        const wrongItem = {
                            id: String(question.id || `q_${i}`),
                            questionText: question.text || question.prompt || question.title || 'Question',
                            studentAnswer: studentAnswerText,
                            correctAnswer: String(expectedAnswer || 'N/A'),
                            explanation: aiFeedback,
                        };
                        wrongItems.push(wrongItem);
                    }
                    continue;
                }

                try {
                    const aiResult = await evaluateSubmission(
                        rubric,
                        String(answer.value ?? answer.studentAnswer ?? ''),
                        false,
                        {
                            id: question.id,
                            text: question.text || question.prompt,
                            rubric,
                            modelAnswer: question.modelAnswer || question.correctAnswer,
                            correctAnswer: question.correctAnswer,
                            maxPoints: 100,
                            conceptId: question.conceptId || question.topicTag || assignment?.topicTag,
                            topicTag: question.topicTag || assignment?.topicTag,
                        }
                    );
                    needsReview = aiResult.needs_review === true;
                    confidenceScore = aiResult.confidence_score;
                    misconceptionSignal = aiResult.misconception_signal || null;
                    missingElements = aiResult.missing_elements || null;

                    if (
                        needsReview ||
                        confidenceScore === null ||
                        !Number.isFinite(confidenceScore) ||
                        confidenceScore < 70 ||
                        aiResult.score === null ||
                        !Number.isFinite(Number(aiResult.score))
                    ) {
                        score = 0; // Don't penalize, teacher will grade
                        isCorrect = null; // null means needs review
                        aiFeedback = aiResult.ai_feedback;
                    } else {
                        score = aiResult.score !== null ? aiResult.score : 0;
                        aiFeedback = aiResult.ai_feedback;
                        isCorrect = aiResult.outcome === 'correct' || score >= 80;
                        totalScore += score;
                    }
                } catch (e) {
                    console.error('AI Grading failed for question', question.id, e);
                    score = 0;
                    aiFeedback = 'Grading failed due to an internal error. Flagged for review.';
                    needsReview = true;
                    isCorrect = null;
                }
            } else {
                // Unknown question formats have no trusted scoring contract.
                // Never accept client-supplied isCorrect as authoritative.
                score = 0;
                isCorrect = null;
                needsReview = true;
                aiFeedback = 'This response is awaiting review because Elora does not have a trusted scoring rule for this question type.';
            }

            if (isCorrect === false) {
                const wrongItem = {
                    id: String(question.id || `q_${i}`),
                    questionText: question.text || question.prompt || question.title || 'Question',
                    studentAnswer: String(answer.value || answer.answerText || answer.userAnswer || answer.studentAnswer || ''),
                    correctAnswer: question.correctAnswer || (question.options && question.correctOptionIndex !== undefined ? question.options[question.correctOptionIndex] : undefined) || 'N/A',
                    explanation: aiFeedback || question.explanation || 'Concept review recommended.',
                };
                wrongItems.push(wrongItem);

                // Fire background FSRS error-card generation asynchronously without blocking response
                handleIncorrectSubmission({
                    userId: studentId,
                    questionId: ensureValidUuid(wrongItem.id),
                    questionText: wrongItem.questionText,
                    studentAnswer: wrongItem.studentAnswer,
                    correctAnswer: wrongItem.correctAnswer,
                    explanation: wrongItem.explanation,
                    subject: assignment?.subject || 'General',
                    topicTag: assignment?.topicTag || question.topicTag || 'Core Concept',
                }).catch(err => console.warn('[ErrorCardService] Non-blocking background card generation failed:', err));
            }

            evaluatedAnswers.push({
                id: `ans_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
                submissionId,
                questionId: question.id || `q_${i}`,
                type: question.type || 'multiple_choice',
                answerText: String(answer.value || answer.studentAnswer || ''),
                isCorrect,
                score,
                aiFeedback,
                confidenceScore,
                needsReview,
                misconceptionSignal,
                missingElements,
                createdAt: new Date().toISOString()
            });
        }

        const awaitingReview = evaluatedAnswers.some((answer: any) => answer.needsReview === true || answer.isCorrect === null);
        const finalScore = awaitingReview ? null : (maxScore > 0 ? Math.round((totalScore / maxScore) * 100) : null);

        if (isDemoContext(req)) {
            // Update in-memory fallback
            const newSubmission = {
                id: submissionId,
                assignmentId,
                studentId,
                totalScore: finalScore,
                submittedAt: new Date().toISOString(),
                status: awaitingReview ? 'pending' as const : 'completed' as const
            };
            db.submissions.push(newSubmission);
            cacheService.invalidatePattern(`copilot-context-${studentId}`);
        }

        // Real SQLite path
        try {
        await executeTransaction(async () => {
            await sqliteDb.prepare(`
                INSERT INTO submissions (id, assignment_id, student_id, total_score, status, submitted_at)
                VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
            `).run(submissionId, assignmentId, studentId, finalScore, awaitingReview ? 'submitted' : 'completed');

            for (const ans of evaluatedAnswers) {
                await sqliteDb.prepare(`
                    INSERT INTO submission_answers (id, submission_id, question_id, type, answer_text, is_correct, score, ai_feedback, confidence_score, needs_review, grading_source, misconception_signal, missing_elements, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                `).run(ans.id, submissionId, ans.questionId, ans.type, ans.answerText, ans.isCorrect === null ? null : (ans.isCorrect ? 1 : 0), ans.score, ans.aiFeedback, ans.confidenceScore, ans.needsReview ? 1 : 0, ans.type === 'open_ended' || ans.type === 'open-ended' ? 'ai' : 'system', ans.misconceptionSignal, ans.missingElements ? JSON.stringify(ans.missingElements) : null, ans.createdAt);
            }

            // Also update assignment_attempts if it exists, or insert it
            const existingAttempt = await sqliteDb.prepare(`
                SELECT id FROM assignment_attempts WHERE assignment_id = ? AND student_id = ?
            `).get(assignmentId, studentId) as any;
            if (existingAttempt) {
                await sqliteDb.prepare(`
                    UPDATE assignment_attempts
                    SET status = 'submitted', score = ?, submitted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
                    WHERE id = ?
                `).run(finalScore, existingAttempt.id);
            } else {
                await sqliteDb.prepare(`
                    INSERT INTO assignment_attempts (id, assignment_id, student_id, status, score, submitted_at, updated_at)
                    VALUES (?, ?, ?, 'submitted', ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                `).run(randomUUID(), assignmentId, studentId, finalScore);
            }
        });
        } catch (dbErr: any) {
            if (!isDemoContext(req)) throw dbErr;
            console.warn('[submitAssignment] SQLite sync notice:', dbErr?.message);
        }
        
        // Fire background learner evidence update
        (async () => {
            for (const ans of evaluatedAnswers) {
                const q = questions.find((item: any) => item.id === ans.questionId);
                const conceptId = q?.conceptId || q?.topicTag || assignment?.topicTag || 'Core Concept';
                const conceptName = q?.conceptName || q?.concept || formatConceptName(conceptId);
                const outcome = ans.needsReview || ans.isCorrect === null
                    ? 'needs_review'
                    : (ans.isCorrect ? 'correct' : (ans.score > 0 ? 'partial' : 'incorrect'));
                // Unresolved responses remain in submission_answers for teacher review,
                // but do not become learner mastery evidence.
                if (outcome === 'needs_review') continue;

                await recordLearnerEvidence({
                    studentId,
                    assignmentId,
                    questionId: ans.questionId,
                    attemptId: submissionId,
                    conceptId,
                    conceptName,
                    objective: q?.objective || assignment?.objectives || null,
                    outcome,
                    awardedPoints: ans.score,
                    maxPoints: 100,
                    sourceType: (assignment?.source === 'library' || (assignment as any)?.isLibrary || assignment?.source_material?.startsWith('library:') || assignmentId.startsWith('lib-'))
                        ? 'library'
                        : (ans.type === 'multiple_choice' || ans.type === 'mcq' ? 'mcq' : 'open_ended_rubric'),
                    gradingSource: 'ai',
                    confidenceClass: ans.confidenceScore && ans.confidenceScore >= 85 ? 'high' : (ans.confidenceScore && ans.confidenceScore >= 70 ? 'medium' : 'low'),
                    isTeacherOverride: false,
                    misconceptionSignal: ans.misconceptionSignal,
                    missingElements: ans.missingElements,
                    feedback: ans.aiFeedback,
                });
            }
        })().catch(err => console.warn('[LearnerEvidence] Background update failed:', err));

        cacheService.invalidatePattern(`copilot-context-${studentId}`);
        res.status(201).json({
            success: true,
            submissionId,
            score: finalScore,
            totalQuestions: questions.length,
            awaitingReview,
            status: awaitingReview ? 'submitted' : 'completed',
            answers: evaluatedAnswers,
            wrongItems
        });

    } catch (error: any) {
        console.error('[DB] Error submitting assignment:', error);
        res.status(500).json({ success: false, error: 'Internal server error processing submission' });
    }
};

export const createAssignment = async (req: AuthRequest, res: Response) => {
  console.log('[Assignment Gen] 1. Request received');
  console.log("🚨 INCOMING CREATE PAYLOAD:", JSON.stringify(req.body).substring(0, 500));

  try {
    const authenticatedUserId = req.user?.id;
    const finalTeacherId = normalizeUserId(authenticatedUserId);
    if (!finalTeacherId || finalTeacherId === '00000000-0000-0000-0000-000000000000') {
      return res.status(401).json({ error: 'Authentication required. Invalid teacher ID.' });
    }
    const teacherId = finalTeacherId;
    const dueDate = req.body?.dueDate || req.body?.due_date || null;
    const {
      id: reqId,
      classId,
      class_id,
      targetClassId,
      gamePackId,
      title,
      description,
      questions,
      publish,
      status: reqStatus,
      subject,
      subjectName,
      level,
      estimatedDurationMinutes,
      sourceMaterial,
      objectives,
      tasks,
      taskObjectives,
      attachments,
      missionType,
      difficulty,
      reward,
      reward_xp,
      rewardXp,
      reward_badge,
      rewardBadge,
      standardIds,
      assignmentMode,
      assignment_mode,
      artifactHtml,
      artifact_html,
    } = req.body || {};

    const normalizedObjectives = Array.isArray(objectives) ? objectives : [];
    const normalizedTasks = Array.isArray(tasks) ? tasks : [];
    const normalizedTaskObjectives = Array.isArray(taskObjectives) ? taskObjectives : [];
    const normalizedAttachments = Array.isArray(attachments) ? attachments : [];
    const isExplicitPublish = publish === true || reqStatus === 'published';
    const finalStatus = isExplicitPublish ? 'published' : 'draft';

    const classIdToSave = class_id || classId || targetClassId || req.body?.classroomId || req.body?.class_id || req.body?.classId || null;
    let resolvedClassId: string | null = null;

    if (classIdToSave && typeof classIdToSave === 'string' && classIdToSave.trim().length > 0) {
      resolvedClassId = classIdToSave.trim();
      const { isTeacherInClass } = await import('../services/classroomAuth.js');
      let isAuthorized = await isTeacherInClass(finalTeacherId, resolvedClassId);
      
      // Authoritative fallback: if raw string is not a valid class ID, check if authenticated teacher owns a unique class matching name
      if (!isAuthorized) {
        try {
          const ownedClasses: any[] = isDemoContext(req)
            ? (db.classes || []).filter((c: any) => c.teacher_id === finalTeacherId || c.teacherId === finalTeacherId)
            : (sqliteDb.prepare ? (sqliteDb.prepare(`SELECT id, name FROM classes WHERE teacher_id = ?`).all(finalTeacherId) as any[]) : []);
          
          if (Array.isArray(ownedClasses) && ownedClasses.length > 0) {
            const query = resolvedClassId.trim().toLowerCase();
            const matches = ownedClasses.filter((c: any) => c.name && c.name.trim().toLowerCase() === query);
            if (matches.length === 1) {
              resolvedClassId = matches[0].id;
              isAuthorized = true;
            }
          }
        } catch (_) {
          // Keep isAuthorized false
        }
      }

      if (!isAuthorized) {
        return res.status(403).json({ error: 'Forbidden: You are not authorized to create assignments in this class.' });
      }
    } else if (isExplicitPublish) {
      return res.status(400).json({ error: 'class_id is required for published assignments.' });
    }
    const resolvedSubject = subject || subjectName;
    const finalTitle = title || 'Untitled Assignment';
    const finalDueDate = dueDate || new Date(Date.now() + 86400000).toISOString();
    const finalRewardXp = reward_xp ?? rewardXp ?? (reward && typeof reward.xp === 'number' ? reward.xp : 100);
    const finalRewardBadge = reward_badge ?? rewardBadge ?? (reward && typeof reward.badge === 'string' ? reward.badge : 'Scholar');
    const finalAssignmentMode = assignmentMode || assignment_mode || 'standard';
    const finalArtifactHtml = artifactHtml || artifact_html || null;

    if (!title) {
      return res.status(400).json({ error: 'title is required' });
    }

    console.log('[Assignment Gen] 2. LLM response received');
    let parsedQuestions = questions;
    if (typeof questions === 'string') {
      try {
        parsedQuestions = JSON.parse(questions);
      } catch (pErr) {
        console.error('[Assignment Gen] Questions parse error/warning:', pErr);
        parsedQuestions = [];
      }
    }
    console.log('[Assignment Gen] 3. Parsed successfully');

    // Demo path: use existing in-memory logic unchanged
    if (isDemoContext(req)) {
      const isPublished = publish !== false && reqStatus !== 'draft';
      const newAssignment: Assignment = {
          id: reqId || `assign_${Date.now()}`,
          classroomId: resolvedClassId,
          teacherId: finalTeacherId,
          gamePackId,
          title: finalTitle,
          description,
          questions: typeof questions === 'string' ? questions : (questions || []),
          subject: typeof resolvedSubject === 'string' ? resolvedSubject : undefined,
          level: typeof level === 'string' ? level : undefined,
          estimatedDurationMinutes: typeof estimatedDurationMinutes === 'number' ? estimatedDurationMinutes : undefined,
          sourceMaterial: typeof sourceMaterial === 'string' ? sourceMaterial : undefined,
          dueDate: finalDueDate,
          isPublished,
          status: isPublished ? 'published' : 'draft',
          statusLabel: isPublished ? 'DUE SOON' : 'DRAFT',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          revision: 1,
          missionType: typeof missionType === 'string' ? missionType : undefined,
          difficulty: typeof difficulty === 'string' ? difficulty : undefined,
          reward: finalRewardXp ? {
            xp: finalRewardXp,
            badge: finalRewardBadge || undefined,
            label: reward && typeof reward.label === 'string' ? reward.label : undefined,
          } : undefined,
          standardIds: Array.isArray(standardIds) ? standardIds : undefined,
          assignmentMode: finalAssignmentMode as any,
          artifactHtml: finalArtifactHtml,
      };

      db.assignments.push(newAssignment);

      // Seed student attempts in demo DB if published
      if (isPublished && resolvedClassId) {
        const studentIds = new Set<string>();
        db.enrollments.forEach(e => {
          if (e.classroomId === resolvedClassId && !studentIds.has(e.studentId)) {
            studentIds.add(e.studentId);
            const attempt: AssignmentAttempt = {
              id: `att_${Date.now()}_${e.studentId}`,
              assignmentId: newAssignment.id,
              studentId: e.studentId,
              status: 'not_started',
              updatedAt: new Date().toISOString()
            };
            db.assignmentAttempts.push(attempt);
          }
        });
        newAssignment.count = `${studentIds.size} students assigned`;
      } else {
        newAssignment.count = 'Draft - Not published yet';
      }

      console.log('[Assignment Gen] 4. DB Insert successful');
      cacheService.invalidatePattern(`copilot-context-${finalTeacherId}`);
      return res.status(201).json(newAssignment);
    }

    // Real path:
    const id = reqId || `assign_${Date.now()}_${Math.random().toString(36).slice(2,7)}`;
    // If the frontend erroneously sent not_started for the assignment status, map it to published.
    const mappedReqStatus = reqStatus === 'not_started' ? 'published' : reqStatus;
    const status = mappedReqStatus || (publish ? 'published' : 'draft');
    const insertAssignment = sqliteDb.prepare(`
      INSERT INTO assignments 
        (id, class_id, teacher_id, title, description, game_pack_id, subject, level, estimated_duration_minutes, source_material, due_date, status,
         mission_type, difficulty, reward_xp, reward_badge, reward_label, standard_ids, assignment_mode, artifact_html, questions, revision, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    `);

    const insertObjective = sqliteDb.prepare(`
      INSERT INTO assignment_objectives
        (assignment_id, objective_id, text, bloom_level, category, order_index)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    const insertTask = sqliteDb.prepare(`
      INSERT INTO assignment_tasks
        (assignment_id, task_id, title, description, type, estimated_minutes, order_index)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const insertTaskObjective = sqliteDb.prepare(`
      INSERT INTO assignment_task_objectives
        (assignment_id, task_id, objective_id)
      VALUES (?, ?, ?)
    `);

    const insertAttachment = sqliteDb.prepare(`
      INSERT INTO assignment_attachments
        (assignment_id, attachment_id, file_name, mime_type, size_bytes, storage_path, uploaded_at)
      VALUES (?, ?, ?, ?, ?, NULL, NULL)
      ON CONFLICT DO NOTHING
    `);

    const insertAttempt = sqliteDb.prepare(`
      INSERT INTO assignment_attempts 
        (id, assignment_id, student_id, status, updated_at)
      VALUES (?, ?, ?, 'not_started', NOW())
      ON CONFLICT DO NOTHING
    `);

    const requestId = (req as any).requestId;

    // 1. Ensure the teacher exists to satisfy the users FK constraint
    sqliteDb.prepare(`
      INSERT INTO users (id, name, email, role) 
      VALUES (?, 'Elora Teacher', ?, 'teacher')
      ON CONFLICT (id) DO NOTHING
    `).run(finalTeacherId, `teacher_${finalTeacherId}@elora.com`);

    await executeTransaction(() => {
      insertAssignment.run(
        id,
        resolvedClassId,
        finalTeacherId,
        finalTitle,
        description || null,
        gamePackId || null,
        typeof resolvedSubject === 'string' ? resolvedSubject : null,
        typeof level === 'string' ? level : null,
        typeof estimatedDurationMinutes === 'number' ? estimatedDurationMinutes : null,
        typeof sourceMaterial === 'string' ? sourceMaterial : null,
        finalDueDate,
        finalStatus,
        typeof missionType === 'string' ? missionType : null,
        typeof difficulty === 'string' ? difficulty : null,
        finalRewardXp,
        finalRewardBadge,
        reward && typeof reward.label === 'string' ? reward.label : null,
        Array.isArray(standardIds) ? JSON.stringify(standardIds) : null,
        finalAssignmentMode,
        finalArtifactHtml,
        JSON.stringify(parsedQuestions || [])
      );

      for (const objective of normalizedObjectives) {
        if (!objective || typeof objective.id !== 'string' || typeof objective.text !== 'string') continue;
        insertObjective.run(
          id,
          objective.id,
          objective.text,
          typeof objective.bloomLevel === 'string' ? objective.bloomLevel : null,
          typeof objective.category === 'string' ? objective.category : null,
          typeof objective.order === 'number' ? objective.order : 0,
        );
      }

      for (const task of normalizedTasks) {
        if (!task || typeof task.id !== 'string' || typeof task.title !== 'string' || typeof task.description !== 'string') continue;
        insertTask.run(
          id,
          task.id,
          task.title,
          task.description,
          typeof task.type === 'string' ? task.type : null,
          typeof task.estimatedMinutes === 'number' ? task.estimatedMinutes : null,
          typeof task.order === 'number' ? task.order : 0,
        );
      }

      for (const taskObjective of normalizedTaskObjectives) {
        if (!taskObjective || typeof taskObjective.taskId !== 'string' || typeof taskObjective.objectiveId !== 'string') continue;
        insertTaskObjective.run(id, taskObjective.taskId, taskObjective.objectiveId);
      }

      for (const attachment of normalizedAttachments) {
        if (!attachment || typeof attachment.id !== 'string' || typeof (attachment as any).filename !== 'string') continue;
        insertAttachment.run(
          id,
          attachment.id,
          (attachment as any).filename,
          typeof attachment.mimeType === 'string' ? attachment.mimeType : null,
          typeof attachment.sizeBytes === 'number' ? attachment.sizeBytes : null,
        );
      }

      if (status === 'published') {
        const enrolled = sqliteDb.prepare(
                  `SELECT student_id FROM enrollments WHERE class_id = ? AND status = 'active'`
                ).all(resolvedClassId) as { student_id: string }[];

        for (let index = 0; index < enrolled.length; index++) {
          const student = enrolled[index];
          insertAttempt.run(
            `att_${Date.now()}_${student.student_id.slice(0,6)}_${index}`,
            id,
            student.student_id,
          );
        }
      }
    });

    console.info('[Assignment Created]', {
      authenticatedTeacherId: finalTeacherId,
      validatedClassId: resolvedClassId,
      createdAssignmentId: id,
      title: finalTitle
    });

    console.log('[Assignment Gen] 4. DB Insert successful');
    console.log('[DB-WRITE-SUCCESS]', JSON.stringify({
      requestId,
      userId: teacherId,
      table: 'assignments',
      action: 'insert',
      recordId: id,
      timestamp: new Date().toISOString()
    }));

    if (finalStatus === 'published') {
      (async () => {
        try {
          const googleCourseworkId = await createGoogleCoursework(
            teacherId,
            resolvedClassId,
            { title: finalTitle, description, dueDate: finalDueDate }
          );
          if (googleCourseworkId) {
            sqliteDb.prepare(`UPDATE assignments SET google_coursework_id = ? WHERE id = ?`).run(googleCourseworkId, id);
          }
        } catch (e) {
          console.error('[Google Sync Error] Failed background coursework sync on create:', e);
        }
      })();
    }

    const assignment = await sqliteDb.prepare(
        `SELECT * FROM assignments WHERE id = ?`
      ).get(id) as any;

    // Count enrolled students for response
    const studentCount = await sqliteDb.prepare(
        `SELECT COUNT(*) as count FROM enrollments WHERE class_id = ? AND status = 'active'`
      ).get(resolvedClassId) as { count: number };

    cacheService.invalidatePattern(`copilot-context-${finalTeacherId}`);
    return res.status(201).json({
      id: assignment.id,
      classroomId: assignment.class_id,
      teacherId: assignment.teacher_id,
      title: assignment.title,
      description: assignment.description,
      questions: assignment.questions ? (typeof assignment.questions === 'string' ? JSON.parse(assignment.questions) : assignment.questions) : [],
      gamePackId: assignment.game_pack_id,
      subject: assignment.subject,
      level: assignment.level,
      estimatedDurationMinutes: assignment.estimated_duration_minutes,
      sourceMaterial: assignment.source_material,
      dueDate: assignment.due_date,
      isPublished: assignment.status === 'published',
      status: assignment.status === 'published' ? 'warning' : 'info',
      statusLabel: assignment.status === 'published' ? 'DUE SOON' : 'DRAFT',
      count: `${studentCount?.count ?? 0} students assigned`,
      createdAt: assignment.created_at,
      missionType: assignment.mission_type || undefined,
      difficulty: assignment.difficulty || undefined,
      assignmentMode: assignment.assignment_mode || finalAssignmentMode,
      artifactHtml: assignment.artifact_html || finalArtifactHtml,
      reward_xp: assignment.reward_xp || undefined,
      reward_badge: assignment.reward_badge || undefined,
      rewardXp: assignment.reward_xp || undefined,
      rewardBadge: assignment.reward_badge || undefined,
      reward: assignment.reward_xp ? {
        xp: assignment.reward_xp,
        badge: assignment.reward_badge || undefined,
        label: assignment.reward_label,
      } : undefined,
      standardIds: assignment.standard_ids ? (() => {
        try {
          return JSON.parse(assignment.standard_ids);
        } catch {
          return [];
        }
      })() : undefined,
      revision: Number(assignment.revision ?? 1),
      updatedAt: assignment.updated_at || assignment.created_at || new Date().toISOString(),
    });

  } catch (error: any) {
    console.error('[Assignment Gen FATAL ERROR]:', error);
    console.error('[Assignment Generation/Insert Error]:', error);
    return res.status(500).json({ success: false, error: "Failed to create assignment", details: error instanceof Error ? error.message : String(error) });
  }
};

export const uploadAssignmentAttachment = async (req: AuthRequest, res: Response) => {
  const teacherId = req.user!.id;
  const assignmentId = req.params.id;
  const uploadFile = (req as Request & { file?: Express.Multer.File }).file;
  const attachmentId = typeof req.body?.attachmentId === 'string' && req.body.attachmentId.trim()
    ? req.body.attachmentId.trim()
    : `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  if (!uploadFile) {
    return res.status(400).json({ error: 'No file uploaded' });
  }

  if (isDemoContext(req)) {
    const assignment = db.assignments.find((item) => item.id === assignmentId && item.teacherId === teacherId);
    if (!assignment) {
      return res.status(404).json({ error: 'Assignment not found' });
    }
  } else {
    const assignment = await sqliteDb.prepare(
          `SELECT id FROM assignments WHERE id = ? AND teacher_id = ?`
        ).get(assignmentId, teacherId);

    if (!assignment) {
      return res.status(404).json({ error: 'Assignment not found' });
    }
  }

  const uploadRoot = process.env.VERCEL
    ? path.join('/tmp', 'elora-assignment-attachments')
    : path.resolve(process.cwd(), 'uploads', 'assignment-attachments');

  const safeFilename = uploadFile.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storedFilename = `${assignmentId}-${attachmentId}-${Date.now()}-${safeFilename}`;
  const storagePath = path.join(uploadRoot, storedFilename);

  await fs.mkdir(uploadRoot, { recursive: true });
  await fs.writeFile(storagePath, uploadFile.buffer);

  if (!isDemoContext(req)) {
    const requestId = (req as any).requestId;
    try {
      await sqliteDb.prepare(`
        INSERT INTO assignment_attachments
          (assignment_id, attachment_id, file_name, mime_type, size_bytes, storage_path, uploaded_at)
        VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(assignment_id, attachment_id)
        DO UPDATE SET
          file_name = excluded.file_name,
          mime_type = excluded.mime_type,
          size_bytes = excluded.size_bytes,
          storage_path = excluded.storage_path,
          uploaded_at = excluded.uploaded_at
      `).run(
              assignmentId,
              attachmentId,
              uploadFile.originalname,
              uploadFile.mimetype || null,
              uploadFile.size,
              storagePath,
            );
      console.log('[DB-WRITE-SUCCESS]', JSON.stringify({
        requestId,
        userId: teacherId,
        table: 'assignment_attachments',
        action: 'upsert',
        recordId: attachmentId,
        assignmentId,
        timestamp: new Date().toISOString()
      }));
    } catch (error: any) {
      console.error('[DB-WRITE-FAILURE]', JSON.stringify({
        requestId,
        userId: teacherId,
        table: 'assignment_attachments',
        action: 'upsert',
        recordId: attachmentId,
        assignmentId,
        error: error.message || String(error),
        timestamp: new Date().toISOString()
      }));
      return res.status(500).json({ error: 'Failed to upload attachment' });
    }
  }

  return res.status(201).json({
    assignmentId,
    attachmentId,
    filename: uploadFile.originalname,
    sizeBytes: uploadFile.size,
    storagePath,
  });
};

export const publishAssignment = async (req: AuthRequest, res: Response) => {
  const teacherId = req.user!.id;
  const { id } = req.params;
  const { class_id } = req.body;

  if (isDemoContext(req)) {
    return res.status(403).json({ error: 'Cannot publish demo assignments' });
  }

  if (class_id) {
    const { isTeacherInClass } = await import('../services/classroomAuth.js');
    const isAuthorized = await isTeacherInClass(teacherId, class_id);
    if (!isAuthorized) {
      return res.status(403).json({ error: 'Forbidden: You are not authorized to manage this class' });
    }
  }

  const assignment = await sqliteDb.prepare(
      `SELECT * FROM assignments WHERE id = ? AND teacher_id = ?`
    ).get(id, teacherId) as any;

  if (!assignment) {
    return res.status(404).json({ error: 'Assignment not found' });
  }

  if (assignment.status === 'published' && (!class_id || class_id === assignment.class_id)) {
    return res.json({ message: 'Already published' });
  }

  const targetClassId = class_id || assignment.class_id;

  const requestId = (req as any).requestId;
  try {
    await executeTransaction(() => {
      if (class_id) {
        sqliteDb.prepare(
          `UPDATE assignments SET status = 'published', class_id = ? WHERE id = ?`
        ).run(class_id, id);
      } else {
        sqliteDb.prepare(
          `UPDATE assignments SET status = 'published' WHERE id = ?`
        ).run(id);
      }

      // Auto-create attempts for enrolled students not yet having one
      const enrolled = sqliteDb.prepare(
        `SELECT student_id FROM enrollments WHERE class_id = ? AND status = 'active'`
      ).all(targetClassId) as { student_id: string }[];

      const insertAttempt = sqliteDb.prepare(`
        INSERT INTO assignment_attempts
          (id, assignment_id, student_id, status, updated_at)
        VALUES (?, ?, ?, 'not_started', NOW())
        ON CONFLICT DO NOTHING
      `);

      for (let index = 0; index < enrolled.length; index++) {
        const s = enrolled[index];
        insertAttempt.run(
          `att_${Date.now()}_${s.student_id.slice(0,6)}_${index}_pub`,
          id,
          s.student_id
        );
      }
    });

    console.log('[DB-WRITE-SUCCESS]', JSON.stringify({
      requestId,
      userId: teacherId,
      table: 'assignments',
      action: 'publish',
      recordId: id,
      timestamp: new Date().toISOString()
    }));

    // Trigger background sync to Google Classroom if class is linked
    (async () => {
      try {
        const googleCourseworkId = await createGoogleCoursework(
          teacherId,
          assignment.class_id,
          { title: assignment.title, description: assignment.description, dueDate: assignment.due_date }
        );
        if (googleCourseworkId) {
          sqliteDb.prepare(`UPDATE assignments SET google_coursework_id = ? WHERE id = ?`).run(googleCourseworkId, id);
        }
      } catch (e) {
        console.error('[Google Sync Error] Failed to sync published assignment to Google:', e);
      }
    })();
  } catch (error: any) {
    console.error('[DB-WRITE-FAILURE]', JSON.stringify({
      requestId,
      userId: teacherId,
      table: 'assignments',
      action: 'publish',
      recordId: id,
      error: error.message || String(error),
      timestamp: new Date().toISOString()
    }));
    return res.status(500).json({ error: 'Failed to publish assignment' });
  }

  res.json({ id, status: 'published' });
};

export const getStudentAssignments = async (req: AuthRequest, res: Response) => {
  const studentId = req.user!.id;

  if (isDemoContext(req)) {
    const attempts = db.assignmentAttempts.filter(aa => aa.studentId === studentId);

    const uiAssignments = attempts.map(attempt => {
        const assignment = db.assignments.find(a => a.id === attempt.assignmentId);
        const classroom = db.classes.find(c => c?.id === assignment?.classroomId);

        let bestScore = null;
        let maxScore = null;
        if (attempt.bestAttemptId) {
            const gameSession = db.gameSessions.find(gs => gs.id === attempt.bestAttemptId);
            if (gameSession) {
                bestScore = Math.round(gameSession.accuracy * 100);
                maxScore = 100;
            }
        }

        return {
            id: attempt.id,
            attemptId: attempt.id,
            assignmentId: assignment?.id,
            classroomId: assignment?.classroomId,
            className: classroom?.name || 'Unknown Class',
            gamePackId: assignment?.gamePackId,
            title: assignment?.title || 'Unknown Assignment',
            description: assignment?.description,
            dueDate: assignment?.dueDate,
            status: attempt.status,
            bestScore,
            maxScore,
            missionType: (assignment as any)?.missionType,
            difficulty: (assignment as any)?.difficulty,
            assignmentMode: (assignment as any)?.assignmentMode || 'standard',
            artifactHtml: (assignment as any)?.artifactHtml || null,
            reward: (assignment as any)?.reward,
            standardIds: (assignment as any)?.standardIds,
            questionCount: (() => {
                try {
                    const q = typeof (assignment as any)?.questions === 'string' ? JSON.parse((assignment as any)?.questions) : (assignment as any)?.questions;
                    return Array.isArray(q) ? q.length : 0;
                } catch {
                    return 0;
                }
            })(),
            questions: (() => {
              try {
                const q = typeof (assignment as any)?.questions === 'string' ? JSON.parse((assignment as any)?.questions) : (assignment as any)?.questions;
                return Array.isArray(q) ? q : [];
              } catch {
                return [];
              }
            })(),
        };
    }).filter(a => a.assignmentId);

    // Compute recent performance and weak topics
    const studentSessions = db.gameSessions
        .filter(gs => gs.studentId === studentId && gs.status === 'completed')
        .sort((a, b) => new Date(b.endTime || 0).getTime() - new Date(a.endTime || 0).getTime());

    const recentScores = studentSessions.slice(0, 5).map(gs => ({
        score: Math.round(gs.accuracy * 100),
        date: gs.endTime || new Date().toISOString()
    }));

    const weakTopicCounts: Record<string, number> = {};
    studentSessions.slice(0, 10).forEach(gs => {
        if (gs.results) {
            gs.results.forEach(res => {
                if (!res.isCorrect && res.topicTag) {
                    weakTopicCounts[res.topicTag] = (weakTopicCounts[res.topicTag] || 0) + 1;
                }
            });
        }
    });

    const weakTopics = Object.entries(weakTopicCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(entry => entry[0]);

    return res.json({
        assignments: uiAssignments,
        recentPerformance: {
            scores: recentScores,
            weakTopics
        }
    });
  }

  const classId = req.query.classId as string | undefined;

  let attemptsQuery = `
    SELECT 
      aa.id as attempt_id,
      aa.status as attempt_status,
      aa.score,
      aa.submitted_at,
      aa.best_session_id,
      a.id as assignment_id,
      a.class_id,
      a.title,
      a.description,
      a.due_date,
      a.game_pack_id,
      a.assignment_mode,
      a.artifact_html,
      a.mission_type,
      a.difficulty,
      a.reward_xp,
      a.reward_badge,
      a.reward_label,
      a.standard_ids,
      a.questions,
      c.name as class_name
    FROM assignment_attempts aa
    JOIN assignments a ON a.id = aa.assignment_id
    LEFT JOIN classes c ON c.id = a.class_id
    WHERE aa.student_id = ? AND a.status = 'published'
  `;
  const attemptsParams: any[] = [studentId];

  if (classId) {
    attemptsQuery += ` AND a.class_id = ?`;
    attemptsParams.push(classId);
  }

  attemptsQuery += ` ORDER BY a.due_date ASC`;

  const attempts = await sqliteDb.prepare(attemptsQuery).all(...attemptsParams) as any[];

  const now = new Date();

  const assignments = attempts.map(r => {
    const due = new Date(r.due_date);
    const diffDays = Math.ceil((due.getTime() - now.getTime()) / 86400000);
    let status = 'info';
    let statusLabel = 'DUE SOON';

    if (r.attempt_status === 'submitted') {
      status = 'success';
      statusLabel = 'SUBMITTED';
    } else if (due < now) {
      status = 'danger';
      statusLabel = 'OVERDUE';
    } else if (diffDays <= 3) {
      status = 'warning';
      statusLabel = 'DUE SOON';
    }

    return {
      id: r.attempt_id,
      attemptId: r.attempt_id,
      assignmentId: r.assignment_id,
      classroomId: r.class_id,
      className: r.class_name,
      gamePackId: r.game_pack_id,
      title: r.title,
      description: r.description,
      dueDate: r.due_date,
      status,
      statusLabel,
      bestScore: r.score,
      maxScore: r.score !== null ? 100 : null,
      missionType: r.mission_type || undefined,
      difficulty: r.difficulty || undefined,
      assignmentMode: r.assignment_mode || 'standard',
      artifactHtml: r.artifact_html || null,
      reward: r.reward_xp ? {
        xp: r.reward_xp,
        badge: r.reward_badge || undefined,
        label: r.reward_label,
      } : undefined,
      standardIds: r.standard_ids ? (() => {
        try {
          return JSON.parse(r.standard_ids);
        } catch {
          return [];
        }
      })() : undefined,
      questionCount: (() => {
        try {
          const q = typeof r.questions === 'string' ? JSON.parse(r.questions) : r.questions;
          return Array.isArray(q) ? q.length : 0;
        } catch {
          return 0;
        }
      })(),
      questions: r.questions
        ? (Array.isArray(typeof r.questions === 'string' ? JSON.parse(r.questions) : r.questions)
            ? (typeof r.questions === 'string' ? JSON.parse(r.questions) : r.questions).map(toStudentVisibleQuestion)
            : [])
        : [],
      metrics: {
        completed: r.attempt_status === 'submitted' ? (() => {
          try {
            const q = typeof r.questions === 'string' ? JSON.parse(r.questions) : r.questions;
            return Array.isArray(q) ? q.length : 0;
          } catch {
            return 0;
          }
        })() : 0,
        progress: r.attempt_status === 'submitted' ? 100 : 0
      }
    };
  });

  // ── RECENT PERFORMANCE (Real path) ──
  const studentSessions = await sqliteDb.prepare(`
    SELECT score, played_at, results
    FROM game_sessions
    WHERE student_id = ? AND score_verified = TRUE
    ORDER BY played_at DESC
    LIMIT 10
  `).all(studentId) as any[];

  const recentScores = studentSessions.slice(0, 5).map(gs => ({
    score: gs.score,
    date: gs.played_at
  }));

  const topicStats: Record<string, { correct: number, total: number }> = {};
  studentSessions.forEach(gs => {
    try {
      const results = JSON.parse(gs.results || '[]');
      results.forEach((r: any) => {
        if (r.topicTag) {
          if (!topicStats[r.topicTag]) topicStats[r.topicTag] = { correct: 0, total: 0 };
          topicStats[r.topicTag].total++;
          if (r.isCorrect) topicStats[r.topicTag].correct++;
        }
      });
    } catch (e) {
      console.error('Error parsing session results:', e);
    }
  });

  const weakTopics = Object.entries(topicStats)
    .map(([topic, stats]) => ({ topic, score: (stats.correct / stats.total) * 100 }))
    .filter(t => t.score < 70)
    .sort((a, b) => a.score - b.score)
    .slice(0, 3)
    .map(t => t.topic);

  res.json({
    assignments,
    recentPerformance: {
      scores: recentScores,
      weakTopics,
    },
  });
};

export const getAssignmentById = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const row = await sqliteDb.prepare(`SELECT id, title, description, questions, class_id, teacher_id, game_pack_id, subject, level, estimated_duration_minutes, source_material, due_date, status, assignment_mode, artifact_html, reward_xp, reward_badge, reward_label FROM assignments WHERE id = ?`).get(id) as any;
    
    if (!row) {
      return res.status(404).json({ error: 'Assignment not found' });
    }
    
    let parsedQuestions = [];
    try {
      if (row.questions) {
        parsedQuestions = typeof row.questions === 'string' ? JSON.parse(row.questions) : (row.questions || []);
      }
    } catch (e) {
      console.error('Failed to parse questions for assignment', id, e);
    }
    
    const assignment = {
      id: row.id,
      title: row.title,
      description: row.description,
      questions: req.user?.role === 'teacher'
        ? parsedQuestions
        : parsedQuestions.map(toStudentVisibleQuestion),
      classroomId: row.class_id,
      teacherId: row.teacher_id,
      gamePackId: row.game_pack_id,
      subject: row.subject,
      level: row.level,
      estimatedDurationMinutes: row.estimated_duration_minutes,
      sourceMaterial: row.source_material,
      dueDate: row.due_date,
      status: row.status,
      assignmentMode: row.assignment_mode || 'standard',
      artifactHtml: row.artifact_html || null,
      reward_xp: row.reward_xp,
      reward_badge: row.reward_badge,
      rewardXp: row.reward_xp,
      rewardBadge: row.reward_badge,
      reward: row.reward_xp ? {
        xp: row.reward_xp,
        badge: row.reward_badge || undefined,
        label: row.reward_label,
      } : undefined,
    };
    
    console.log("🚨 FETCHED ASSIGNMENT:", assignment.title, assignment.description);
    res.json(assignment);
  } catch (error) {
    console.error('[DB] Error fetching assignment by ID:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const getAssignmentResults = (req: AuthRequest, res: Response) => {
    const teacherId = req.user!.id;
    const assignmentId = req.params.id;

    const assignment = db.assignments.find(a => a.id === assignmentId && a.teacherId === teacherId);
    if (!assignment) {
        res.status(404).json({ message: 'Assignment not found' });
        return;
    }

    const classroom = db.classes.find(c => c.id === assignment.classroomId);
    const attempts = db.assignmentAttempts.filter(aa => aa.assignmentId === assignmentId);
    const weakTopicCounts: Record<string, number> = {};

    const studentResults = attempts.map(attempt => {
        const student = db.users.find(u => u.id === attempt.studentId);

        let score = null;
        if (attempt.bestAttemptId) {
            const gameSession = db.gameSessions.find(gs => gs.id === attempt.bestAttemptId);
            if (gameSession) {
                score = Math.round(gameSession.accuracy * 100);
                if (gameSession.results) {
                    gameSession.results.forEach(r => {
                        if (!r.isCorrect && r.topicTag) {
                            weakTopicCounts[r.topicTag] = (weakTopicCounts[r.topicTag] || 0) + 1;
                        }
                    });
                }
            }
        }

        return {
            studentId: attempt.studentId,
            studentName: student?.name || 'Unknown Student',
            status: attempt.status,
            updatedAt: attempt.updatedAt,
            score
        };
    });

    const weakTopics = Object.entries(weakTopicCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(entry => entry[0]);

    res.json({
        assignment: {
            id: assignment.id,
            title: assignment.title,
            className: classroom?.name || 'Unknown Class',
            dueDate: assignment.dueDate
        },
        students: studentResults,
        weakTopics
    });
};

export const submitAssignmentAttempt = async (req: AuthRequest, res: Response) => {
  const rawStudentId = req.user!.id;
  const studentId = rawStudentId;
  const { attemptId } = req.params;
  const { gameSessionId, score } = req.body;

  if (isDemoContext(req)) {
    let attempt = db.assignmentAttempts.find(aa => (aa.id === attemptId || aa.assignmentId === attemptId) && aa.studentId === rawStudentId);
    if (!attempt) {
        attempt = {
            id: attemptId || randomUUID(),
            assignmentId: attemptId,
            studentId: rawStudentId,
            status: 'in_progress',
            updatedAt: new Date().toISOString()
        };
        db.assignmentAttempts.push(attempt);
    }

    const assignment = db.assignments.find(a => a.id === attempt.assignmentId);
    const rewardXp = (assignment as any)?.reward_xp || (assignment as any)?.rewardXp || 100;
    const scorePercent = Math.max(0, Math.min(100, Number(score || 0)));
    const xpToAward = Math.round(rewardXp * (scorePercent / 100));
    const isFirstTimeSubmitting = attempt.status !== 'submitted';

    attempt.status = 'submitted';
    attempt.updatedAt = new Date().toISOString();
    if (gameSessionId) {
        attempt.bestAttemptId = gameSessionId;
    }

    const user = db.users.find(u => u.id === rawStudentId);
    if (user && isFirstTimeSubmitting) {
        (user as any).total_xp = ((user as any).total_xp || (user as any).totalXp || 0) + xpToAward;
        (user as any).totalXp = (user as any).total_xp;
    }
    const newTotalXp = user ? ((user as any).total_xp || (user as any).totalXp || 0) : 0;

    const wrongItems: any[] = [];
    const resultsList = Array.isArray(req.body.results) ? req.body.results : (Array.isArray(req.body.answers) ? req.body.answers : []);
    for (const r of resultsList) {
      const isItemCorrect = r.isCorrect ?? (r.score && r.score >= 50);
      if (!isItemCorrect) {
        const wrongItem = {
          id: String(r.questionId ?? r.id ?? wrongItems.length),
          questionText: r.questionText || r.prompt || r.text || 'Question',
          studentAnswer: String(r.studentAnswer || r.answerText || r.value || ''),
          correctAnswer: r.correctAnswer || 'N/A',
          explanation: r.explanation || 'Concept breakdown available.',
        };
        wrongItems.push(wrongItem);
        handleIncorrectSubmission({
          userId: studentId,
          questionId: ensureValidUuid(wrongItem.id),
          questionText: wrongItem.questionText,
          studentAnswer: wrongItem.studentAnswer,
          correctAnswer: wrongItem.correctAnswer,
          explanation: wrongItem.explanation,
          subject: (assignment as any)?.subject || 'General',
          topicTag: r.topicTag || (assignment as any)?.topicTag || 'Core Concept',
        }).catch(err => console.warn('[ErrorCardService] Non-blocking background card generation failed:', err));
      }
    }

    // If not in SQLite and pure demo, return in-memory result
    const shouldReturnDemo = isDemoContext(req);
    // Continue below to update SQLite if present
  }

  // Real / SQLite path
  let attempt = await sqliteDb.prepare(
      `SELECT * FROM assignment_attempts WHERE id = ? AND student_id = ?`
    ).get(attemptId, rawStudentId) as any;

  if (!attempt) {
    attempt = await sqliteDb.prepare(
      `SELECT * FROM assignment_attempts WHERE assignment_id = ? AND student_id = ?`
    ).get(attemptId, rawStudentId) as any;
  }

  if (!attempt) {
    const asg = await sqliteDb.prepare(`SELECT * FROM assignments WHERE id = ?`).get(attemptId) as any;
    if (asg) {
      const newAttemptId = randomUUID();
      await sqliteDb.prepare(`
        INSERT INTO assignment_attempts (id, assignment_id, student_id, status, updated_at)
        VALUES (?, ?, ?, 'not_started', CURRENT_TIMESTAMP)
      `).run(newAttemptId, asg.id, rawStudentId);
      attempt = await sqliteDb.prepare(`SELECT * FROM assignment_attempts WHERE id = ?`).get(newAttemptId) as any;
    }
  }

  if (!attempt) {
    if (isDemoContext(req)) {
      let demoAttempt = db.assignmentAttempts.find(aa => (aa.id === attemptId || aa.assignmentId === attemptId) && aa.studentId === rawStudentId);
      const user = db.users.find(u => u.id === rawStudentId);
      return res.json({
        success: true,
        attemptId: demoAttempt?.id || attemptId,
        status: 'submitted',
        score,
        totalQuestions: 1,
        awarded_xp: 100,
        new_total_xp: (user as any)?.total_xp || 100,
        wrongItems: [],
      });
    }
    return res.status(404).json({ error: 'Attempt not found' });
  }

  const assignment = await sqliteDb.prepare("SELECT * FROM assignments WHERE id = ?").get(attempt.assignment_id) as any;
  if (!assignment) return res.status(404).json({ error: "Assignment not found" });

  let canonicalQuestions: any[] = [];
  try {
    canonicalQuestions = typeof assignment.questions === "string"
      ? JSON.parse(assignment.questions || "[]")
      : (assignment.questions || []);
  } catch {
    return res.status(422).json({ error: "Assignment questions are invalid." });
  }
  if (!Array.isArray(canonicalQuestions) || canonicalQuestions.length === 0) {
    return res.status(422).json({ error: "Assignment has no scoreable questions." });
  }

  if (attempt.status === "submitted") {
    const currentUser = await sqliteDb.prepare("SELECT total_xp FROM users WHERE id = ?").get(rawStudentId) as any;
    const savedPercent = attempt.score === null || attempt.score === undefined ? null : Number(attempt.score);
    return res.json({
      success: true,
      attemptId: attempt.id,
      status: "submitted",
      score: savedPercent === null ? null : (savedPercent * canonicalQuestions.length) / 100,
      scorePercent: savedPercent,
      totalQuestions: canonicalQuestions.length,
      awaitingReview: savedPercent === null,
      awarded_xp: 0,
      new_total_xp: Number(currentUser?.total_xp || 0),
      badge: assignment.reward_badge,
      wrongItems: [],
      idempotent: true,
    });
  }

  // Results are accepted only as answer content. Client-supplied score,
  // isCorrect, correctness, and answer-key fields are deliberately ignored.
  const incomingResults = Array.isArray(req.body.results)
    ? req.body.results
    : (Array.isArray(req.body.answers) ? req.body.answers : []);
  const answerByIndex = new Map<number, any>();
  for (const raw of incomingResults) {
    if (!raw || typeof raw !== "object") {
      return res.status(400).json({ error: "Malformed submitted answer." });
    }
    const ref = raw.questionId ?? raw.id;
    const questionIndex = canonicalQuestions.findIndex((question: any, index: number) =>
      String(question.id ?? index) === String(ref) || String(index) === String(ref)
    );
    if (questionIndex < 0 || answerByIndex.has(questionIndex)) {
      return res.status(400).json({ error: "Unknown or duplicate question submitted." });
    }
    answerByIndex.set(questionIndex, raw);
  }

  const resultsList: any[] = [];
  for (const [index, question] of canonicalQuestions.entries()) {
    const raw = answerByIndex.get(index) || {};
    const rawAnswer = raw.studentAnswer ?? raw.answerText ?? raw.value ?? raw.answer ?? "";
    const studentAnswer = typeof rawAnswer === "string" ? rawAnswer.trim() : rawAnswer;
    const questionText = String(question.text || question.prompt || question.questionText || ("Question " + (index + 1)));
    const topicTag = String(question.topicTag || question.conceptId || assignment.topic_tag || assignment.subject || "Core Concept");
    const result: any = {
      questionId: String(question.id ?? index),
      questionIndex: index,
      type: String(question.type || ((Array.isArray(question.options) || Array.isArray(question.choices)) ? "multiple_choice" : "open_ended")),
      questionText,
      studentAnswer: String(studentAnswer ?? ""),
      topicTag,
      conceptId: question.conceptId || topicTag,
      explanation: String(question.explanation || question.hint || ""),
      isCorrect: null,
      score: 0,
      outcome: "needs_review",
      needsReview: true,
      confidenceScore: null,
      gradingSource: "system",
      misconceptionSignal: null,
      missingElements: null,
      aiFeedback: "This response needs review because a reliable answer key or grading rubric was not available.",
      correctAnswer: question.correctAnswer || (
        Array.isArray(question.options) && Number.isInteger(question.correctOptionIndex)
          ? question.options[question.correctOptionIndex]
          : undefined
      ),
      timeSpentSeconds: Number(raw.timeSpentSeconds || 0),
    };

    const options: string[] = Array.isArray(question.options)
      ? question.options.map(String)
      : (Array.isArray(question.choices) ? question.choices.map(String) : []);
    const questionType = String(question.type || "").toLowerCase();
    const isObjective = ["mcq", "multiple_choice", "multiple-choice", "interactive"].includes(questionType)
      || options.length > 0;

    if (isObjective) {
      let expectedIndex = Number.isInteger(question.correctOptionIndex)
        ? Number(question.correctOptionIndex)
        : (Number.isInteger(question.correctIndex) ? Number(question.correctIndex) : -1);
      if ((expectedIndex < 0 || expectedIndex >= options.length) && question.correctAnswer !== undefined) {
        expectedIndex = options.findIndex(option => option === String(question.correctAnswer));
      }

      if (expectedIndex >= 0 && expectedIndex < options.length) {
        let selectedIndex = -1;
        if (Number.isInteger(raw.selectedIndex) && raw.selectedIndex >= 0 && raw.selectedIndex < options.length) {
          selectedIndex = Number(raw.selectedIndex);
        } else if (Number.isInteger(studentAnswer) && Number(studentAnswer) >= 0 && Number(studentAnswer) < options.length) {
          selectedIndex = Number(studentAnswer);
        } else {
          selectedIndex = options.findIndex(option => option === String(studentAnswer));
        }
        const correct = selectedIndex >= 0 && selectedIndex === expectedIndex;
        result.isCorrect = correct;
        result.score = correct ? 100 : 0;
        result.confidenceScore = 100;
        result.gradingSource = "system";
        result.outcome = correct ? "correct" : "incorrect";
        result.needsReview = false;
        result.aiFeedback = correct ? "Correct answer." : "Review this concept and try a similar question.";
        result.correctAnswer = options[expectedIndex];
      }
    } else {
      const answerText = String(studentAnswer ?? "").trim();
      if (!answerText) {
        result.isCorrect = false;
        result.score = 0;
        result.outcome = "incorrect";
        result.needsReview = false;
        result.aiFeedback = "No response was submitted for this question.";
      } else {
        const rubric = String(question.rubric || question.rubricCriteria || "").trim();
        const hasRubric = rubric.length >= 20
          && !/^no rubric provided\.?$/i.test(rubric)
          && rubric.toLowerCase() !== "n/a"
          && rubric.toLowerCase() !== "none";
        if (hasRubric) {
          try {
            const aiResult = await evaluateSubmission(
              rubric,
              answerText,
              false,
              {
                id: String(question.id ?? index),
                text: question.text || question.prompt || question.questionText,
                rubric,
                modelAnswer: question.modelAnswer || question.correctAnswer,
                correctAnswer: question.correctAnswer,
                maxPoints: 100,
                conceptId: question.conceptId || topicTag,
                topicTag,
              }
            );
            const confidence = Number(aiResult.confidence_score);
            result.confidenceScore = Number.isFinite(confidence) ? confidence : null;
            result.gradingSource = "ai";
            result.misconceptionSignal = aiResult.misconception_signal || null;
            result.missingElements = Array.isArray(aiResult.missing_elements) ? aiResult.missing_elements : null;
            const grade = aiResult.score === null || aiResult.score === undefined ? null : Number(aiResult.score);
            if (aiResult.needs_review === true || !Number.isFinite(confidence) || confidence < 70 || grade === null || !Number.isFinite(grade)) {
              result.outcome = "needs_review";
              result.needsReview = true;
              result.isCorrect = null;
              result.score = 0;
              result.aiFeedback = aiResult.ai_feedback || "This response is awaiting review because Elora could not grade it confidently.";
            } else {
              const safeScore = Math.max(0, Math.min(100, grade));
              const outcome = ["correct", "partial", "incorrect"].includes(String(aiResult.outcome))
                ? String(aiResult.outcome)
                : (safeScore >= 80 ? "correct" : safeScore > 0 ? "partial" : "incorrect");
              result.score = safeScore;
              result.outcome = outcome;
              result.isCorrect = outcome === "correct";
              result.needsReview = false;
              result.aiFeedback = String(aiResult.ai_feedback || "Your response was assessed against the rubric.");
            }
          } catch (gradingError) {
            console.error("[submitAssignmentAttempt] Open-ended grading requires review:", gradingError);
            result.outcome = "needs_review";
            result.needsReview = true;
            result.isCorrect = null;
            result.score = 0;
            result.aiFeedback = "This response is awaiting review because automated grading was unavailable.";
          }
        }
      }
    }
    resultsList.push(result);
  }

  const awaitingReview = resultsList.some((result: any) => result.needsReview === true || result.outcome === "needs_review");
  const totalPoints = resultsList.reduce((sum: number, result: any) => sum + Number(result.score || 0), 0);
  const scoreUnits = totalPoints / 100;
  const scorePercent = awaitingReview
    ? null
    : (canonicalQuestions.length > 0 ? Math.round(totalPoints / (canonicalQuestions.length * 100) * 100) : null);
  const rewardXp = Number(assignment.reward_xp || assignment.rewardXp || 100);
  const xpToAward = !awaitingReview && scorePercent !== null
    ? Math.round(rewardXp * (scorePercent / 100))
    : 0;

  const wrongItems: any[] = resultsList
    .filter((result: any) => result.outcome === "incorrect" && String(result.studentAnswer ?? "").trim().length > 0)
    .map((result: any) => ({
      id: String(result.questionId),
      questionText: result.questionText,
      studentAnswer: result.studentAnswer,
      correctAnswer: String(result.correctAnswer || "Review the explanation."),
      explanation: result.aiFeedback || result.explanation || "Concept review recommended.",
    }));

  const requestId = (req as any).requestId;
  try {
    await executeTransaction(async () => {
      const latestAttempt = await sqliteDb.prepare(
        "SELECT status FROM assignment_attempts WHERE id = ? AND student_id = ?"
      ).get(attempt.id, rawStudentId) as any;
      if (!latestAttempt) throw new Error("Attempt no longer exists.");
      if (latestAttempt.status === "submitted") throw new Error("Attempt has already been submitted.");

      const claimedAttempt = await sqliteDb.prepare(
        "UPDATE assignment_attempts SET status = ?, best_session_id = ?, score = ?, submitted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND student_id = ? AND status != 'submitted'"
      ).run("submitted", gameSessionId || null, scorePercent, attempt.id, rawStudentId) as any;
      const affectedRows = typeof claimedAttempt?.changes === "number"
        ? claimedAttempt.changes
        : (typeof claimedAttempt?.rowCount === "number" ? claimedAttempt.rowCount : null);
      if (affectedRows === 0) throw new Error("Attempt has already been submitted.");

      if (xpToAward > 0) {
        await sqliteDb.prepare("UPDATE users SET total_xp = COALESCE(total_xp, 0) + ? WHERE id = ?")
          .run(xpToAward, rawStudentId);
      }

      if (gameSessionId && awaitingReview) {
        // Do not persist a session if this submission does not have a trusted score.
        await sqliteDb.prepare("DELETE FROM game_sessions WHERE id = ? AND student_id = ?")
          .run(gameSessionId, rawStudentId);
      } else if (gameSessionId && scorePercent !== null) {
        const topicTags = Array.from(new Set(
          resultsList.map((item: any) => item.topicTag)
            .filter((tag: any): tag is string => typeof tag === "string" && tag.trim().length > 0)
        ));
        const existingGameSession = await sqliteDb.prepare(
          "SELECT id FROM game_sessions WHERE id = ? AND student_id = ?"
        ).get(gameSessionId, rawStudentId) as any;

        if (existingGameSession) {
          await sqliteDb.prepare(
            "UPDATE game_sessions SET assignment_id = ?, class_id = ?, score = ?, topic_tags = ?, results = ?, score_verified = TRUE WHERE id = ? AND student_id = ?"
          ).run(
            attempt.assignment_id,
            assignment.class_id || null,
            scorePercent,
            JSON.stringify(topicTags),
            JSON.stringify(resultsList),
            gameSessionId,
            rawStudentId,
          );
        } else {
          await sqliteDb.prepare(
            "INSERT INTO game_sessions (id, student_id, assignment_id, class_id, pack_id, score, topic_tags, results, score_verified, played_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, TRUE, CURRENT_TIMESTAMP)"
          ).run(
            gameSessionId,
            rawStudentId,
            attempt.assignment_id,
            assignment.class_id || null,
            assignment.game_pack_id || null,
            scorePercent,
            JSON.stringify(topicTags),
            JSON.stringify(resultsList),
          );
        }
      }

      const submissionStatus = awaitingReview ? "submitted" : "completed";
      let persistedSubmissionId: string;
      const existingSub = await sqliteDb.prepare(
        "SELECT id FROM submissions WHERE assignment_id = ? AND student_id = ?"
      ).get(attempt.assignment_id, rawStudentId) as any;
      if (existingSub) {
        persistedSubmissionId = String(existingSub.id);
        await sqliteDb.prepare(
          "UPDATE submissions SET status = ?, total_score = ?, submitted_at = CURRENT_TIMESTAMP WHERE id = ?"
        ).run(submissionStatus, scorePercent, existingSub.id);
        await sqliteDb.prepare("DELETE FROM submission_answers WHERE submission_id = ?")
          .run(persistedSubmissionId);
      } else {
        persistedSubmissionId = randomUUID();
        await sqliteDb.prepare(
          "INSERT INTO submissions (id, assignment_id, student_id, total_score, status, submitted_at) VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)"
        ).run(persistedSubmissionId, attempt.assignment_id, rawStudentId, scorePercent, submissionStatus);
      }

      // Preserve the actual submitted work, including unresolved answers, so a
      // teacher can review them even when the overall attempt has no final score.
      for (const result of resultsList) {
        await sqliteDb.prepare(`
          INSERT INTO submission_answers
            (id, submission_id, question_id, type, answer_text, is_correct, score,
             ai_feedback, confidence_score, needs_review, grading_source,
             misconception_signal, missing_elements, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
        `).run(
          randomUUID(),
          persistedSubmissionId,
          String(result.questionId),
          String(result.type || "unknown"),
          String(result.studentAnswer ?? ""),
          result.isCorrect === null || result.isCorrect === undefined ? null : (result.isCorrect ? 1 : 0),
          Number.isFinite(Number(result.score)) ? Number(result.score) : null,
          String(result.aiFeedback || ""),
          result.confidenceScore !== null && result.confidenceScore !== undefined && Number.isFinite(Number(result.confidenceScore)) ? Number(result.confidenceScore) : null,
          result.needsReview === true ? 1 : 0,
          String(result.gradingSource || "system"),
          result.misconceptionSignal || null,
          Array.isArray(result.missingElements) ? JSON.stringify(result.missingElements) : null,
        );
      }
    });

    console.log("[DB-WRITE-SUCCESS]", JSON.stringify({
      requestId,
      userId: studentId,
      table: "assignment_attempts",
      action: "update",
      recordId: attempt.id,
      gameSessionId,
      timestamp: new Date().toISOString()
    }));
  } catch (error: any) {
    console.error("[DB-WRITE-FAILURE]", JSON.stringify({
      requestId,
      userId: studentId,
      table: "assignment_attempts",
      action: "update",
      recordId: attempt.id,
      error: error.message || String(error),
      timestamp: new Date().toISOString()
    }));
    if (error?.message === "Attempt has already been submitted.") {
      const latest = await sqliteDb.prepare("SELECT * FROM assignment_attempts WHERE id = ? AND student_id = ?").get(attempt.id, rawStudentId) as any;
      return res.json({
        success: true, attemptId: attempt.id, status: "submitted",
        scorePercent: latest?.score ?? null, score: latest?.score == null ? null : (Number(latest.score) * canonicalQuestions.length) / 100,
        totalQuestions: canonicalQuestions.length, awaitingReview: latest?.score == null,
        awarded_xp: 0, new_total_xp: Number((await sqliteDb.prepare("SELECT total_xp FROM users WHERE id = ?").get(rawStudentId) as any)?.total_xp || 0),
        badge: assignment.reward_badge, wrongItems: [], idempotent: true
      });
    }
    return res.status(500).json({ error: "Failed to submit assignment attempt" });
  }

  const updatedUser = await sqliteDb.prepare("SELECT total_xp FROM users WHERE id = ?").get(rawStudentId) as any;
  const updatedUserTotalXp = Number(updatedUser?.total_xp || 0);

  (async () => {
    for (const result of resultsList) {
      if (result.outcome === "needs_review" || result.needsReview === true ||
          String(result.studentAnswer ?? "").trim().length === 0) continue;
      const conceptId = result.conceptId || result.topicTag || assignment.topic_tag || "Core Concept";
      const conceptName = formatConceptName(conceptId);
      const sourceType = ["open_ended", "open-ended"].includes(String(canonicalQuestions[result.questionIndex]?.type || "").toLowerCase())
        ? "open_ended_rubric"
        : "mcq";
      await recordLearnerEvidence({
        studentId,
        assignmentId: attempt.assignment_id,
        questionId: String(result.questionId),
        attemptId: attempt.id,
        conceptId,
        conceptName,
        outcome: result.outcome,
        awardedPoints: Number(result.score || 0),
        maxPoints: 100,
        sourceType,
        gradingSource: sourceType === "open_ended_rubric" ? "ai" : "system",
        confidenceClass: "high",
        isTeacherOverride: false,
        misconceptionSignal: null,
        missingElements: null,
        feedback: result.aiFeedback || result.explanation || null,
      });
    }
  })().catch(err => console.warn("[LearnerEvidence Attempt] Background update failed:", err));

  for (const result of resultsList.filter((item: any) => item.outcome === "incorrect")) {
    handleIncorrectSubmission({
      userId: studentId,
      questionId: ensureValidUuid(String(result.questionId)),
      questionText: result.questionText,
      studentAnswer: result.studentAnswer,
      correctAnswer: String(result.correctAnswer || "N/A"),
      explanation: result.aiFeedback || result.explanation || "Concept review recommended.",
      subject: assignment.subject || "General",
      topicTag: result.topicTag || "Core Concept",
    }).catch(err => console.warn("[ErrorCardService] Non-blocking background card generation failed:", err));
  }

  cacheService.invalidatePattern("copilot-context-" + studentId);
  res.json({
    success: true,
    attemptId: attempt.id,
    status: "submitted",
    score: scorePercent === null ? null : (scorePercent * canonicalQuestions.length) / 100,
    scorePercent,
    totalQuestions: canonicalQuestions.length,
    awaitingReview,
    results: resultsList,
    awarded_xp: xpToAward,
    new_total_xp: updatedUserTotalXp,
    badge: assignment.reward_badge,
    wrongItems,
  });
};export const getAttemptsByAssignment = async (req: AuthRequest, res: Response) => {
  const teacherId = req.user!.id;
  const { id: assignmentId } = req.params;

  if (isDemoContext(req)) {
    const attempts = db.assignmentAttempts.filter(aa => aa.assignmentId === assignmentId);
    return res.json(attempts.map(aa => ({
      id: aa.id,
      studentId: aa.studentId,
      status: aa.status,
      bestScore: null,
      submittedAt: null,
    })));
  }

  const rows = await sqliteDb.prepare(`
    SELECT 
      aa.id,
      aa.student_id as studentId,
      aa.status,
      aa.score as bestScore,
      aa.submitted_at as submittedAt
    FROM assignment_attempts aa
    WHERE aa.assignment_id = ?
  `).all(assignmentId) as any[];

  res.json(rows);
};

export const getTeacherDashboardAnalytics = async (req: AuthRequest, res: Response) => {
  const teacherId = req.user!.id;
  const classId = typeof req.query.classId === 'string' && req.query.classId.trim() ? req.query.classId.trim() : null;

  if (isDemoContext(req)) {
     return res.json({
        averageScore: 82,
        pendingGrading: 3,
        upcomingAssignments: db.assignments.filter(a => a.teacherId === teacherId && (!classId || a.classroomId === classId)).slice(0, 5)
     });
  }

  const classFilterSql = classId ? 'AND a.class_id = ?' : '';
  const queryParams = classId ? [teacherId, classId] : [teacherId];

  const avgScoreRow = await sqliteDb.prepare(`
    SELECT AVG(COALESCE(s.total_score, s.score)) as avg_score, COUNT(*) as graded_count
    FROM submissions s
    JOIN assignments a ON a.id = s.assignment_id
    WHERE a.teacher_id = ? ${classFilterSql} AND (s.total_score IS NOT NULL OR s.score IS NOT NULL)
  `).get(...queryParams) as any;

  const pendingGradingRow = await sqliteDb.prepare(`
    SELECT COUNT(*) as count 
    FROM submissions s
    JOIN assignments a ON a.id = s.assignment_id
    WHERE a.teacher_id = ? ${classFilterSql} AND s.status IN ('pending', 'submitted')
  `).get(...queryParams) as any;

  const upcomingAssignments = await sqliteDb.prepare(`
    SELECT a.*, c.name as class_name,
      (SELECT COUNT(*) FROM assignment_attempts aa WHERE aa.assignment_id = a.id) as total_students,
      (SELECT COUNT(*) FROM assignment_attempts aa WHERE aa.assignment_id = a.id AND aa.status = 'submitted') as submitted_count
    FROM assignments a
    LEFT JOIN classes c ON c.id = a.class_id
    WHERE a.teacher_id = ? ${classFilterSql}
    ORDER BY a.created_at DESC
    LIMIT 5
  `).all(...queryParams) as any[];

  const mappedUpcoming = upcomingAssignments.map(r => ({
    id: r.id,
    classroomId: r.class_id,
    teacherId: r.teacher_id,
    gamePackId: r.game_pack_id,
    title: r.title,
    description: r.description,
    questionCount: (() => {
      try {
        const q = typeof r.questions === 'string' ? JSON.parse(r.questions) : r.questions;
        return Array.isArray(q) ? q.length : 0;
      } catch {
        return 0;
      }
    })(),
    questions: (() => {
      try {
        return r.questions ? (typeof r.questions === 'string' ? JSON.parse(r.questions) : r.questions) : [];
      } catch {
        return [];
      }
    })(),
    dueDate: r.due_date,
    isPublished: r.status === 'published',
    createdAt: r.created_at,
    className: r.class_name,
    status: r.status === 'draft' ? 'info' : 
            new Date(r.due_date) < new Date() ? 'warning' : 'info',
    statusLabel: r.status === 'draft' ? 'DRAFT' : 
                 new Date(r.due_date) < new Date() ? 'OVERDUE' : 'DUE SOON',
    count: `${r.submitted_count} / ${r.total_students} submitted`,
    missionType: r.mission_type || undefined,
    difficulty: r.difficulty || undefined,
    reward: r.reward_xp ? {
      xp: r.reward_xp,
      badge: r.reward_badge || undefined,
      label: r.reward_label,
    } : undefined,
    standardIds: r.standard_ids ? (() => {
      try {
        return JSON.parse(r.standard_ids);
      } catch {
        return [];
      }
    })() : undefined,
  }));

  const hasGraded = Number(avgScoreRow?.graded_count || 0) > 0 && avgScoreRow?.avg_score !== null && avgScoreRow?.avg_score !== undefined;

  res.json({
    averageScore: hasGraded ? Math.round(Number(avgScoreRow.avg_score)) : null,
    pendingGrading: pendingGradingRow?.count || 0,
    upcomingAssignments: mappedUpcoming
  });
};

export const getAttemptsByAssignment = async (req: AuthRequest, res: Response) => {
  const teacherId = req.user!.id;
  const { id: assignmentId } = req.params;

  if (isDemoContext(req)) {
    const attempts = db.assignmentAttempts.filter(aa => aa.assignmentId === assignmentId);
    return res.json(attempts.map(aa => ({
      id: aa.id,
      studentId: aa.studentId,
      status: aa.status,
      bestScore: null,
      submittedAt: null,
    })));
  }

  const rows = await sqliteDb.prepare(`
    SELECT 
      aa.id,
      aa.student_id as studentId,
      aa.status,
      aa.score as bestScore,
      aa.submitted_at as submittedAt
    FROM assignment_attempts aa
    WHERE aa.assignment_id = ?
  `).all(assignmentId) as any[];

  res.json(rows);
};

export const getTeacherDashboardAnalytics = async (req: AuthRequest, res: Response) => {
  const teacherId = req.user!.id;
  const classId = typeof req.query.classId === 'string' && req.query.classId.trim() ? req.query.classId.trim() : null;

  if (isDemoContext(req)) {
     return res.json({
        averageScore: 82,
        pendingGrading: 3,
        upcomingAssignments: db.assignments.filter(a => a.teacherId === teacherId && (!classId || a.classroomId === classId)).slice(0, 5)
     });
  }

  const classFilterSql = classId ? 'AND a.class_id = ?' : '';
  const queryParams = classId ? [teacherId, classId] : [teacherId];

  const avgScoreRow = await sqliteDb.prepare(`
    SELECT AVG(COALESCE(s.total_score, s.score)) as avg_score, COUNT(*) as graded_count
    FROM submissions s
    JOIN assignments a ON a.id = s.assignment_id
    WHERE a.teacher_id = ? ${classFilterSql} AND (s.total_score IS NOT NULL OR s.score IS NOT NULL)
  `).get(...queryParams) as any;

  const pendingGradingRow = await sqliteDb.prepare(`
    SELECT COUNT(*) as count 
    FROM submissions s
    JOIN assignments a ON a.id = s.assignment_id
    WHERE a.teacher_id = ? ${classFilterSql} AND s.status IN ('pending', 'submitted')
  `).get(...queryParams) as any;

  const upcomingAssignments = await sqliteDb.prepare(`
    SELECT a.*, c.name as class_name,
      (SELECT COUNT(*) FROM assignment_attempts aa WHERE aa.assignment_id = a.id) as total_students,
      (SELECT COUNT(*) FROM assignment_attempts aa WHERE aa.assignment_id = a.id AND aa.status = 'submitted') as submitted_count
    FROM assignments a
    LEFT JOIN classes c ON c.id = a.class_id
    WHERE a.teacher_id = ? ${classFilterSql}
    ORDER BY a.created_at DESC
    LIMIT 5
  `).all(...queryParams) as any[];

  const mappedUpcoming = upcomingAssignments.map(r => ({
    id: r.id,
    classroomId: r.class_id,
    teacherId: r.teacher_id,
    gamePackId: r.game_pack_id,
    title: r.title,
    description: r.description,
    questionCount: (() => {
      try {
        const q = typeof r.questions === 'string' ? JSON.parse(r.questions) : r.questions;
        return Array.isArray(q) ? q.length : 0;
      } catch {
        return 0;
      }
    })(),
    questions: (() => {
      try {
        return r.questions ? (typeof r.questions === 'string' ? JSON.parse(r.questions) : r.questions) : [];
      } catch {
        return [];
      }
    })(),
    dueDate: r.due_date,
    isPublished: r.status === 'published',
    createdAt: r.created_at,
    className: r.class_name,
    status: r.status === 'draft' ? 'info' : 
            new Date(r.due_date) < new Date() ? 'warning' : 'info',
    statusLabel: r.status === 'draft' ? 'DRAFT' : 
                 new Date(r.due_date) < new Date() ? 'OVERDUE' : 'DUE SOON',
    count: `${r.submitted_count} / ${r.total_students} submitted`,
    missionType: r.mission_type || undefined,
    difficulty: r.difficulty || undefined,
    reward: r.reward_xp ? {
      xp: r.reward_xp,
      badge: r.reward_badge || undefined,
      label: r.reward_label,
    } : undefined,
    standardIds: r.standard_ids ? (() => {
      try {
        return JSON.parse(r.standard_ids);
      } catch {
        return [];
      }
    })() : undefined,
  }));

  const hasGraded = Number(avgScoreRow?.graded_count || 0) > 0 && avgScoreRow?.avg_score !== null && avgScoreRow?.avg_score !== undefined;

  res.json({
    averageScore: hasGraded ? Math.round(Number(avgScoreRow.avg_score)) : null,
    pendingGrading: pendingGradingRow?.count || 0,
    upcomingAssignments: mappedUpcoming
  });
};

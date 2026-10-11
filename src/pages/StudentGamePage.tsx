import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams, useParams } from 'react-router-dom';
import { getGamePackById, GamePack, createStudentGameSession, submitAssignmentAttempt, QuestionResult, getAuthHeaders } from '../services/dataService';
import { DeepFocusAssignmentView } from '../components/assignments/DeepFocusAssignmentView';
import { ErrorRemediationModal } from '../components/assignments/ErrorRemediationModal';
import toast from 'react-hot-toast';
import { Trophy, Flame, Star, ArrowRight, RotateCcw } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { API_BASE } from '../config/api';
import { isDemoUserId } from '../utils/demoContext';

export default function StudentGamePage() {
    const navigate = useNavigate();
    const { updateProfile, currentUser } = useAuth();
    const { packId, id } = useParams();
    const [searchParams] = useSearchParams();
    // If launched from an assignment: ?attemptId=aa_1
    const attemptId = searchParams.get('attemptId');
    const searchAssignmentId = searchParams.get('assignmentId');
    const assignmentId = searchAssignmentId || id;

    const [gamePack, setGamePack] = useState<GamePack | null>(null);
    const [assignmentMode, setAssignmentMode] = useState<'standard' | 'hybrid' | 'gamified' | 'questions'>('standard');
    const [artifactHtml, setArtifactHtml] = useState<string | null>(null);
    const [title, setTitle] = useState<string>('');
    const [description, setDescription] = useState<string>('');
    const assignmentData = gamePack as any;
    const selectedPack = gamePack as any;
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const [awardedXp, setAwardedXp] = useState<number | null>(null);
    const [awardedBadge, setAwardedBadge] = useState<string | undefined>(undefined);
    const [awaitingReview, setAwaitingReview] = useState(false);
    const [unscoredPractice, setUnscoredPractice] = useState(false);

    // Gameplay state
    const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
    const [selectedOptionIndex, setSelectedOptionIndex] = useState<number | null>(null);
    const [isAnswerChecked, setIsAnswerChecked] = useState(false);
    const [score, setScore] = useState(0);
    const [isFinished, setIsFinished] = useState(false);
    const [livesLeft, setLivesLeft] = useState(3);
    const [retryAvailable, setRetryAvailable] = useState(false);
    const [retryMessage, setRetryMessage] = useState<string | null>(null);

    const [sessionStartTime, setSessionStartTime] = useState<string>('');
    const [questionStartTime, setQuestionStartTime] = useState<number>(0);
    const [results, setResults] = useState<QuestionResult[]>([]);

    const [openEndedAnswer, setOpenEndedAnswer] = useState<string>('');
    const [showXpToast, setShowXpToast] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);

    const [wrongItems, setWrongItems] = useState<any[]>([]);
    const [isModalOpen, setIsModalOpen] = useState(false);

    /**
     * Double-submit guard. Set to true after the first successful server-side
     * submission so rapid clicks or re-renders cannot create duplicate attempts.
     * Also backed by sessionStorage for same-session page re-renders.
     */
    const effectiveAttemptId = attemptId || assignmentId;

    const isSubmittedRef = useRef<boolean>(
        effectiveAttemptId ? sessionStorage.getItem(`elora_submitted_${effectiveAttemptId}`) === '1' : false
    );

    useEffect(() => {
        const fetchGame = async () => {
            try {
                setLoading(true);
                let data: GamePack;
                
                const dbId = searchParams.get('assignmentId') || id;
                if (dbId) {
                    const res = await fetch(`${API_BASE}/assignments/${dbId}`, {
                        headers: getAuthHeaders(),
                    });
                    if (!res.ok) throw new Error('Failed to load assignment');
                    const jsonResponse = await res.json();
                    const json = jsonResponse.data || jsonResponse;
                    
                    let parsedQuestions = [];
                    if (json.questions) {
                        try {
                            parsedQuestions = typeof json.questions === 'string' 
                                ? JSON.parse(json.questions) 
                                : json.questions;
                        } catch (e) {
                            console.error('Failed to parse questions JSON', e);
                        }
                    }
                    
                    const mappedQuestions = parsedQuestions.map((q: any, index: number) => {
                        let correctIndex = -1;
                        if (typeof q.correctIndex === 'number' && q.correctIndex >= 0) {
                            correctIndex = q.correctIndex;
                        } else if (typeof q.correctOptionIndex === 'number') {
                            correctIndex = q.correctOptionIndex;
                        } else if (q.correctAnswer !== undefined && (q.options || q.choices)) {
                            const opts = q.options || q.choices || [];
                            const idx = opts.indexOf(q.correctAnswer);
                            if (idx !== -1) {
                                correctIndex = idx;
                            }
                        }

                        return {
                            id: q.id || String(index),
                            prompt: q.text || q.prompt || q.questionText || 'Question text missing',
                            options: q.options || q.choices || [],
                            correctIndex,
                            correctOptionIndex: q.correctOptionIndex,
                            correctAnswer: q.correctAnswer,
                            difficulty: q.difficulty || 'medium',
                            topic: q.topic || json.subject || 'Assignment',
                            explanation: q.explanation || q.hint || q.reasoning || 'No explanation provided.',
                            hint: q.hint || q.explanation || q.reasoning || '',
                            reasoning: q.reasoning || ''
                        };
                    });

                    const mode = json.assignment_mode || json.assignmentMode || 'standard';
                    setAssignmentMode(mode);
                    setArtifactHtml(json.artifact_html || json.artifactHtml || null);

                    data = {
                        id: json.id,
                        title: json.title || 'Assignment',
                        topic: json.subject || json.topic || 'Assignment',
                        level: json.level || 'mixed',
                        description: json.description || '',
                        rewardXp: (json.reward_xp !== undefined && json.reward_xp !== null) ? Number(json.reward_xp) : (json.rewardXp !== undefined && json.rewardXp !== null ? Number(json.rewardXp) : (json.reward?.xp !== undefined && json.reward?.xp !== null ? Number(json.reward.xp) : 100)),
                        rewardBadge: json.reward_badge ?? json.rewardBadge ?? json.reward?.badge ?? '🏆',
                        questions: mappedQuestions,
                        assignmentMode: mode,
                        artifactHtml: json.artifact_html || json.artifactHtml || null,
                    } as any;

                    const statusLower = String(json.status || json.attemptStatus || json.studentStatus || '').toLowerCase();
                    if (statusLower === 'completed' || statusLower === 'submitted' || statusLower === 'scored') {
                        setIsFinished(true);
                        const completedScore = json.score !== undefined ? json.score : mappedQuestions.length;
                        setScore(completedScore);
                        setAwardedXp(Math.round(((data as any).rewardXp || 100) * (completedScore / Math.max(1, mappedQuestions.length))));
                        // Mark as submitted in sessionStorage for same-session re-renders
                        if (attemptId) {
                            sessionStorage.setItem(`elora_submitted_${attemptId}`, '1');
                            isSubmittedRef.current = true;
                        }
                    }
                } else if (packId) {
                    data = await getGamePackById(packId);
                    setAssignmentMode(data.assignmentMode || 'standard');
                    setArtifactHtml(data.artifactHtml || null);
                } else {
                    throw new Error('Missing game pack or assignment id.');
                }
                
                setGamePack(data);
                setTitle(data.title || '');
                setDescription(data.description || '');
                setSessionStartTime(new Date().toISOString());
                setQuestionStartTime(Date.now());
            } catch (err: any) {
                setError(err.message || 'Failed to load game');
            } finally {
                setLoading(false);
            }
        };
        fetchGame();
    }, [id, packId, searchParams]);

    const questions = gamePack?.questions || [];
    const question = questions[currentQuestionIndex];
    const isLastQuestion = questions.length > 0 && currentQuestionIndex === questions.length - 1;
    const isOpenEnded = question?.options?.length === 0;

    const handleOptionSelect = (index: number) => {
        if (isAnswerChecked) return;
        setSelectedOptionIndex(index);
    };

    const handleTextAnswerChange = (val: string) => {
        if (isAnswerChecked) return;
        setOpenEndedAnswer(val);
    };

    const handleCheckAnswer = () => {
        if (isAnswerChecked) return;
        if (!isOpenEnded && selectedOptionIndex === null) return;
        if (isOpenEnded && !openEndedAnswer.trim()) return;

        // Real learners must not receive right/wrong signals from client-held
        // question objects. Their canonical result is returned after submission.
        if (!isDemoUserId(currentUser?.id)) {
            setIsAnswerChecked(true);
            setRetryAvailable(false);
            setRetryMessage(isOpenEnded
                ? 'Response recorded. Elora will assess it against the server-side rubric after submission.'
                : 'Answer recorded. Elora will confirm correctness after you submit.');
            return;
        }

        if (isOpenEnded) {
            setIsAnswerChecked(true);
            setRetryAvailable(false);
            setRetryMessage(null);
            setScore(prev => prev + 1);
            return;
        }

        const selectedOption = question.options[selectedOptionIndex];
        const isCorrect =
            (question.correctOptionIndex !== undefined && selectedOptionIndex === question.correctOptionIndex) ||
            (question.correctAnswer !== undefined && selectedOption === question.correctAnswer) ||
            (question.correctIndex >= 0 && selectedOptionIndex === question.correctIndex);

        if (isCorrect) {
            setIsAnswerChecked(true);
            setRetryAvailable(false);
            setRetryMessage(null);
            setScore(prev => prev + 1);
        } else if (!retryAvailable) {
            setRetryAvailable(true);
            setRetryMessage('Not quite. Try again, one attempt left.');
        } else {
            setIsAnswerChecked(true);
            setRetryAvailable(false);
            setRetryMessage(null);
            setLivesLeft(prev => Math.max(0, prev - 1));
        }
    };

    const handleNext = async () => {
        const timeSpentSeconds = Math.round((Date.now() - questionStartTime) / 1000);
        const selectedOption = question?.options[selectedOptionIndex ?? 0];
        const isCorrect = isDemoUserId(currentUser?.id) && (isOpenEnded ? true : (
            (question.correctOptionIndex !== undefined && selectedOptionIndex === question.correctOptionIndex) ||
            (question.correctAnswer !== undefined && selectedOption === question.correctAnswer) ||
            (question.correctIndex >= 0 && selectedOptionIndex === question.correctIndex)
        ));

        const newResult: QuestionResult = {
            questionId: currentQuestionIndex,
            isCorrect,
            timeSpentSeconds,
            studentAnswer: isOpenEnded ? openEndedAnswer : (question?.options[selectedOptionIndex ?? 0] || ''),
            selectedIndex: selectedOptionIndex,
            topicTag: question?.topic || '',
            explanation: question?.explanation || 'No explanation available.'
        };

        // A submission can fail after this result has already entered state. On retry,
        // replace the current question's result instead of appending a duplicate that
        // the canonical server endpoint correctly rejects.
        const updatedResults = [
            ...results.filter(result => result.questionId !== currentQuestionIndex),
            newResult,
        ];
        setResults(updatedResults);

        // Calculate if game ends this turn
        const willEnd = isLastQuestion || (livesLeft === 0 && !isCorrect && isAnswerChecked);

        if (willEnd) {
            // Wait for the server-authoritative result before rendering completion.
            // A failed request leaves the final response available for retry.

            // Note: modal is available via DeepFocusAssignmentView but not auto-opened — student sees calm completion screen.

            // Calculate final state
            const totalQuestions = questions.length;
            const finalScore = isCorrect ? score + 1 : score;
            const endTime = new Date().toISOString();
            const status = (livesLeft === 0 && !isCorrect && !isLastQuestion) ? 'abandoned' : 'completed';

            if (!effectiveAttemptId && !isDemoUserId(currentUser?.id)) {
                setIsFinished(true);
                setAwardedXp(null);
                setUnscoredPractice(true);
                setResults([]);
                toast('Practice complete. This standalone activity is not connected to a server-validated assessment, so Elora has not issued a score or XP reward.');
                return;
            }

            try {
                setIsSubmitting(true);
                // 1. Save the game session
                const session = await createStudentGameSession({
                    packId: gamePack?.id || '',
                    score: isDemoUserId(currentUser?.id) ? finalScore : 0,
                    totalQuestions: totalQuestions,
                    accuracy: isDemoUserId(currentUser?.id) ? finalScore / totalQuestions : 0,
                    startTime: sessionStartTime,
                    endTime,
                    status,
                    results: isDemoUserId(currentUser?.id) ? updatedResults : []
                });

                // 2. If this was launched from an assignment, mark the attempt as submitted
                const scorePercent = totalQuestions > 0 ? Math.round((finalScore / totalQuestions) * 100) : 100;
                const calculatedXp = Math.round((gamePack?.rewardXp ?? 100) * (scorePercent / 100));

                if (effectiveAttemptId) {
                    // Guard against double-submit from rapid clicks or stale retries
                    if (isSubmittedRef.current) {
                        console.warn('[StudentGamePage] Submission already recorded — skipping duplicate submit.');
                        setIsSubmitting(false);
                        return;
                    }
                    let calculatedNewTotal: number | null = null;
                    try {
                        const response = await submitAssignmentAttempt(effectiveAttemptId, {
                            gameSessionId: session.id,
                            score: scorePercent,
                            results: updatedResults
                        });
                        if (!response || response.success === false) {
                            throw new Error('The server did not confirm assessment submission.');
                        }
                        if (response.wrongItems && response.wrongItems.length > 0) {
                            setWrongItems(response.wrongItems);
                            // Note: modal available but not auto-opened.
                        }
                        if (response.badge !== undefined) {
                            setAwardedBadge(response.badge);
                        }
                        if (response.new_total_xp !== undefined) {
                            calculatedNewTotal = response.new_total_xp;
                        }
                        const reviewRequired = response.awaitingReview === true || response.scorePercent === null;
                        setAwaitingReview(reviewRequired);
                        setUnscoredPractice(false);
                        setAwardedXp(Number(response.awarded_xp ?? 0));
                        if (Array.isArray(response.results)) {
                            setResults(response.results.map((item: any) => ({
                                questionId: Number(item.questionIndex ?? 0),
                                isCorrect: item.outcome === 'correct',
                                outcome: item.outcome,
                                aiFeedback: String(item.aiFeedback || ''),
                                timeSpentSeconds: Number(item.timeSpentSeconds || 0),
                                studentAnswer: String(item.studentAnswer || ''),
                                topicTag: String(item.topicTag || ''),
                                explanation: String(item.aiFeedback || item.explanation || ''),
                            })));
                        }
                        setScore(response.score === null || response.score === undefined ? 0 : Number(response.score));
                        setIsFinished(true);
                    } catch (submitErr: any) {
                        isSubmittedRef.current = false;
                        console.error('[StudentGamePage] Authoritative assignment submission failed:', submitErr);
                        setIsFinished(false);
                        toast.error('Your result was not saved. Please retry while your game result is still available.');
                        setIsSubmitting(false);
                        return;
                    }

                    isSubmittedRef.current = true;
                    sessionStorage.setItem(`elora_submitted_${effectiveAttemptId}`, '1');
                    if (calculatedNewTotal !== null && updateProfile) {
                        updateProfile({ total_xp: calculatedNewTotal, totalXp: calculatedNewTotal } as any);
                    }
                    setIsSubmitting(false);
                } else {
                    // Practice / standalone game session without an assigned assessment.
                    setIsFinished(true);
                    if (!isDemoUserId(currentUser?.id)) {
                        setAwardedXp(null);
                        toast('Practice saved. XP is awarded only after an authoritative assessment submission.');
                        setIsSubmitting(false);
                        return;
                    }
                    setAwardedXp(calculatedXp);
                    const currentXp = parseInt(localStorage.getItem('elora_student_xp') || '0', 10);
                    const newTotal = currentXp + calculatedXp;
                    localStorage.setItem('elora_student_xp', String(newTotal));
                    if (updateProfile) {
                        updateProfile({ total_xp: newTotal, totalXp: newTotal } as any);
                    }
                    setIsSubmitting(false);
                }
            } catch (err) {
                console.error('Failed to save game session:', err);
                setIsSubmitting(false);
                // Fail silently to keep the game playable
            }
        } else {
            setCurrentQuestionIndex(prev => prev + 1);
            setSelectedOptionIndex(null);
            setOpenEndedAnswer('');
            setIsAnswerChecked(false);
            setRetryAvailable(false);
            setRetryMessage(null);
            setQuestionStartTime(Date.now());
        }
    };

    const handleQuit = () => {
        navigate(-1);
    };

    let status: 'idle' | 'answering' | 'checked' | 'finished' = 'idle';
    if (isFinished) status = 'finished';
    else if (isAnswerChecked) status = 'checked';
    else if (selectedOptionIndex !== null) status = 'answering';

    const triggerSynthesisGeneration = () => {
        // Mock equivalent to refresh the session state and replay a new variant
        setResults([]);
        setCurrentQuestionIndex(0);
        setScore(0);
        setIsFinished(false);
        setLivesLeft(3);
        setRetryAvailable(false);
        setRetryMessage(null);
        setQuestionStartTime(Date.now());
    };

    const detailedResults = results.map(r => ({
        questionText: questions[r.questionId]?.prompt || '',
        studentAnswer: r.studentAnswer,
        isCorrect: r.isCorrect,
        outcome: r.outcome,
        aiFeedback: r.aiFeedback,
        topicTag: r.topicTag,
        explanation: r.explanation
    }));

    return (
        <>
            <DeepFocusAssignmentView
                isLoading={loading}
                questions={questions}
                gameTitle={title || assignmentData?.title || selectedPack?.title || 'Assignment'}
                topicLabel={gamePack?.topic || ''}
                description={description || assignmentData?.description || selectedPack?.description}
                xp={gamePack?.rewardXp ?? 100}
                totalQuestions={questions.length}
                currentQuestionIndex={currentQuestionIndex}
                score={score}
                maxScore={questions.length}
                livesLeft={livesLeft}
                assignmentMode={assignmentMode}
                artifactHtml={artifactHtml}
                assignmentId={assignmentId}
                isFinished={isFinished}
                retryAvailable={retryAvailable}
                retryMessage={retryMessage}
                onTelemetrySync={(telemetry) => {
                    if (typeof telemetry?.score === 'number') {
                        setScore(telemetry.score);
                    }
                    if (telemetry?.isComplete) {
                        setIsFinished(true);
                    }
                }}
                question={question ? {
                    text: question.prompt || 'No question text',
                    choices: question.options || [],
                    selectedIndex: selectedOptionIndex,
                    correctIndex: question.correctIndex ?? -1,
                    correctOptionIndex: question.correctOptionIndex,
                    correctAnswer: question.correctAnswer,
                    explanation: question.explanation || 'No explanation available.',
                    reasoning: question.reasoning,
                    hint: question.hint
                } : undefined}
                revealCorrectAnswer={isDemoUserId(currentUser?.id)}
                awaitingReview={awaitingReview}
                unscoredPractice={unscoredPractice}
                confirmedXp={awardedXp}
                status={status}
                onSelectChoice={handleOptionSelect}
                textValue={openEndedAnswer}
                onTextChange={handleTextAnswerChange}
                onCheckAnswer={handleCheckAnswer}
                onNextQuestion={handleNext}
                onQuit={handleQuit}
                results={detailedResults}
                onReplayVariant={triggerSynthesisGeneration}
                isSubmitting={isSubmitting}
            />
        </>
    );

}

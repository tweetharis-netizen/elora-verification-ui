import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams, useParams } from 'react-router-dom';
import { getGamePackById, GamePack, createStudentGameSession, submitAssignmentAttempt, QuestionResult } from '../services/dataService';
import { DeepFocusAssignmentView } from '../components/assignments/DeepFocusAssignmentView';
import { Trophy, Flame, Star, ArrowRight, RotateCcw } from 'lucide-react';

export default function StudentGamePage() {
    const navigate = useNavigate();
    const { packId, id } = useParams();
    const [searchParams] = useSearchParams();
    // If launched from an assignment: ?attemptId=aa_1
    const attemptId = searchParams.get('attemptId');
    const searchAssignmentId = searchParams.get('assignmentId');
    const assignmentId = searchAssignmentId || id;

    const [gamePack, setGamePack] = useState<GamePack | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    // Gameplay state
    const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
    const [selectedOptionIndex, setSelectedOptionIndex] = useState<number | null>(null);
    const [isAnswerChecked, setIsAnswerChecked] = useState(false);
    const [score, setScore] = useState(0);
    const [isFinished, setIsFinished] = useState(false);
    const [livesLeft, setLivesLeft] = useState(3);

    const [sessionStartTime, setSessionStartTime] = useState<string>('');
    const [questionStartTime, setQuestionStartTime] = useState<number>(0);
    const [results, setResults] = useState<QuestionResult[]>([]);

    const [openEndedAnswer, setOpenEndedAnswer] = useState<string>('');

    useEffect(() => {
        const fetchGame = async () => {
            try {
                setLoading(true);
                let data: GamePack;
                
                if (assignmentId) {
                    const res = await fetch(`/api/assignments/${assignmentId}`);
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
                    
                    const mappedQuestions = parsedQuestions.map((q: any, index: number) => ({
                        id: q.id || String(index),
                        prompt: q.text || q.prompt || q.questionText || 'Question text missing',
                        options: q.options || q.choices || [],
                        correctIndex: q.correctIndex !== undefined ? q.correctIndex : 0,
                        difficulty: q.difficulty || 'medium',
                        topic: q.topic || json.subject || 'Assignment',
                        explanation: q.explanation || 'No explanation provided.'
                    }));

                    data = {
                        id: json.id,
                        title: json.title || 'Assignment',
                        topic: json.subject || 'Assignment',
                        level: json.level || 'mixed',
                        description: json.description,
                        rewardXp: 150,
                        questions: mappedQuestions
                    };
                } else if (packId) {
                    data = await getGamePackById(packId);
                } else {
                    throw new Error('Missing game pack or assignment id.');
                }
                
                setGamePack(data);
                setSessionStartTime(new Date().toISOString());
                setQuestionStartTime(Date.now());
            } catch (err: any) {
                setError(err.message || 'Failed to load game');
            } finally {
                setLoading(false);
            }
        };
        fetchGame();
    }, []);

    // Remove early returns so we always render the modal shell.
    // DeepFocusAssignmentView will handle loading and empty states inside its Right Column.
    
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

        setIsAnswerChecked(true);
        if (isOpenEnded) {
            // For now, open-ended counts as correct
            setScore(prev => prev + 1);
        } else {
            if (selectedOptionIndex === question.correctIndex) {
                setScore(prev => prev + 1);
            } else {
                setLivesLeft(prev => Math.max(0, prev - 1));
            }
        }
    };

    const handleNext = async () => {
        // Record QuestionResult
        const timeSpentSeconds = Math.round((Date.now() - questionStartTime) / 1000);
        const isCorrect = isOpenEnded ? true : selectedOptionIndex === question.correctIndex;

        const newResult: QuestionResult = {
            questionId: currentQuestionIndex,
            isCorrect,
            timeSpentSeconds,
            studentAnswer: isOpenEnded ? openEndedAnswer : (question?.options[selectedOptionIndex ?? 0] || ''),
            topicTag: question?.topic || '',
            explanation: question?.explanation || 'No explanation available.'
        };

        const updatedResults = [...results, newResult];
        setResults(updatedResults);

        // Calculate if game ends this turn
        const willEnd = isLastQuestion || (livesLeft === 0 && !isCorrect && isAnswerChecked);

        if (willEnd) {
            setIsFinished(true);

            // Calculate final state
            const totalQuestions = questions.length;
            const finalScore = isCorrect ? score + 1 : score;
            const endTime = new Date().toISOString();
            const status = (livesLeft === 0 && !isCorrect && !isLastQuestion) ? 'abandoned' : 'completed';

            try {
                // 1. Save the game session
                const session = await createStudentGameSession({
                    packId: gamePack?.id || '',
                    score: finalScore,
                    totalQuestions: totalQuestions,
                    accuracy: finalScore / totalQuestions,
                    startTime: sessionStartTime,
                    endTime,
                    status,
                    results: updatedResults
                });

                // 2. If this was launched from an assignment, mark the attempt as submitted
                if (attemptId) {
                    await submitAssignmentAttempt(attemptId, {
                        gameSessionId: session.id,
                        score: Math.round((finalScore / totalQuestions) * 100)
                    });
                }
            } catch (err) {
                console.error('Failed to save game session:', err);
                // Fail silently to keep the game playable
            }
        } else {
            setCurrentQuestionIndex(prev => prev + 1);
            setSelectedOptionIndex(null);
            setOpenEndedAnswer('');
            setIsAnswerChecked(false);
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
        setQuestionStartTime(Date.now());
    };

    const detailedResults = results.map(r => ({
        questionText: questions[r.questionId]?.prompt || '',
        studentAnswer: r.studentAnswer,
        isCorrect: r.isCorrect,
        topicTag: r.topicTag,
        explanation: r.explanation
    }));



    return (
        <DeepFocusAssignmentView
            isLoading={loading}
            questions={questions}
            gameTitle={gamePack?.title || (loading ? 'Loading...' : 'Assignment')}
            topicLabel={gamePack?.topic || ''}
            description={gamePack?.description || ''}
            xp={gamePack?.rewardXp || 150}
            totalQuestions={questions.length}
            currentQuestionIndex={currentQuestionIndex}
            score={score}
            maxScore={questions.length}
            livesLeft={livesLeft}
            question={question ? {
                text: question.prompt || 'No question text',
                choices: question.options || [],
                selectedIndex: selectedOptionIndex,
                correctIndex: question.correctIndex || 0,
                explanation: question.explanation || 'No explanation available.'
            } : undefined}
            status={status}
            onSelectChoice={handleOptionSelect}
            textValue={openEndedAnswer}
            onTextChange={handleTextAnswerChange}
            onCheckAnswer={handleCheckAnswer}
            onNextQuestion={handleNext}
            onQuit={handleQuit}
            results={detailedResults}
            onReplayVariant={triggerSynthesisGeneration}
        />
    );
}

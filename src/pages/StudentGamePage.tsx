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

    useEffect(() => {
        const fetchGame = async () => {
            try {
                setLoading(true);
                let data: GamePack;
                
                if (packId) {
                    data = await getGamePackById(packId);
                } else if (id) {
                    const res = await fetch(`/api/assignments/${id}`);
                    if (!res.ok) throw new Error('Failed to load assignment');
                    const json = await res.json();
                    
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
                        prompt: q.text || q.prompt || 'Question text missing',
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

    if (loading) {
        return (
            <div className="fixed inset-0 z-[100] flex justify-center items-center bg-slate-900/60 backdrop-blur-sm text-white">
                <p>Loading game...</p>
            </div>
        );
    }

    if (error || !gamePack) {
        return (
            <div className="fixed inset-0 z-[100] flex flex-col justify-center items-center bg-slate-900/60 backdrop-blur-sm">
                <div className="bg-white p-8 rounded-2xl shadow-xl flex flex-col items-center">
                    <p className="text-red-600 mb-6 font-medium">{error || 'Game not found'}</p>
                    <button onClick={() => navigate(-1)} className="px-6 py-2 bg-slate-900 text-white rounded-full font-bold hover:bg-slate-800 transition-colors">
                        Go Back
                    </button>
                </div>
            </div>
        );
    }

    const question = gamePack.questions[currentQuestionIndex];
    const isLastQuestion = currentQuestionIndex === gamePack.questions.length - 1;

    const handleOptionSelect = (index: number) => {
        if (isAnswerChecked) return;
        setSelectedOptionIndex(index);
    };

    const handleCheckAnswer = () => {
        if (selectedOptionIndex === null || isAnswerChecked) return;

        setIsAnswerChecked(true);
        if (selectedOptionIndex === question.correctIndex) {
            setScore(prev => prev + 1);
        } else {
            setLivesLeft(prev => Math.max(0, prev - 1));
        }
    };

    const handleNext = async () => {
        // Record QuestionResult
        const timeSpentSeconds = Math.round((Date.now() - questionStartTime) / 1000);
        const isCorrect = selectedOptionIndex === question.correctIndex;

        const newResult: QuestionResult = {
            questionId: currentQuestionIndex,
            isCorrect,
            timeSpentSeconds,
            studentAnswer: question.options[selectedOptionIndex ?? 0],
            topicTag: question.topic,
            explanation: question.explanation || 'No explanation available.'
        };

        const updatedResults = [...results, newResult];
        setResults(updatedResults);

        // Calculate if game ends this turn
        const willEnd = isLastQuestion || (livesLeft === 0 && !isCorrect && isAnswerChecked);

        if (willEnd) {
            setIsFinished(true);

            // Calculate final state
            const totalQuestions = gamePack.questions.length;
            const finalScore = isCorrect ? score + 1 : score;
            const endTime = new Date().toISOString();
            const status = (livesLeft === 0 && !isCorrect && !isLastQuestion) ? 'abandoned' : 'completed';

            try {
                // 1. Save the game session
                const session = await createStudentGameSession({
                    packId: gamePack.id,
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
        questionText: gamePack.questions[r.questionId].prompt,
        studentAnswer: r.studentAnswer,
        isCorrect: r.isCorrect,
        topicTag: r.topicTag,
        explanation: r.explanation
    }));



    return (
        <DeepFocusAssignmentView
            gameTitle={gamePack.title}
            topicLabel={gamePack.topic}
            description={gamePack.description}
            xp={gamePack.rewardXp}
            totalQuestions={gamePack.questions?.length || 0}
            currentQuestionIndex={currentQuestionIndex}
            score={score}
            maxScore={gamePack.questions.length}
            livesLeft={livesLeft}
            question={{
                text: question?.prompt || 'No question text',
                choices: question?.options || [],
                selectedIndex: selectedOptionIndex,
                correctIndex: question?.correctIndex || 0,
                explanation: question?.explanation || 'No explanation available.'
            }}
            status={status}
            onSelectChoice={handleOptionSelect}
            onCheckAnswer={handleCheckAnswer}
            onNextQuestion={handleNext}
            onQuit={handleQuit}
            results={detailedResults}
            onReplayVariant={triggerSynthesisGeneration}
        />
    );
}

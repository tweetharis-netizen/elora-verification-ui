import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Bot } from 'lucide-react';

export interface QuestQuestion {
    prompt: string;
    correctAnswer: string;
    distractors: string[];
    factoid: string;
}

interface FocusRunwayProps {
    questions: QuestQuestion[];
    onComplete?: () => void;
}

export const FocusRunway: React.FC<FocusRunwayProps> = ({ questions, onComplete }) => {
    const [currentIndex, setCurrentIndex] = useState(0);
    const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);

    if (!questions || questions.length === 0) {
        return (
            <div className="min-h-screen bg-slate-950 flex items-center justify-center text-white">
                <p>No questions available.</p>
            </div>
        );
    }

    const currentQuestion = questions[currentIndex];
    
    // Shuffle answers
    const allAnswers = React.useMemo(() => {
        const answers = [currentQuestion.correctAnswer, ...currentQuestion.distractors];
        return answers.sort(() => Math.random() - 0.5);
    }, [currentQuestion]);

    const handleSelect = (answer: string) => {
        if (selectedAnswer) return; // Prevent multiple clicks
        setSelectedAnswer(answer);
        
        // If correct, wait longer to read factoid, then move next
        const isCorrect = answer === currentQuestion.correctAnswer;
        setTimeout(() => {
            if (currentIndex < questions.length - 1) {
                setCurrentIndex(prev => prev + 1);
                setSelectedAnswer(null);
            } else {
                onComplete?.();
            }
        }, isCorrect ? 4000 : 2000);
    };

    return (
        <div className="fixed inset-0 z-50 bg-slate-950 flex flex-col items-center justify-center font-sans overflow-hidden">
            <AnimatePresence mode="wait">
                <motion.div
                    key={currentIndex}
                    initial={{ opacity: 0, y: 30 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -30 }}
                    transition={{ duration: 0.6, ease: "easeOut" }}
                    className="w-full max-w-4xl px-6 flex flex-col items-center"
                >
                    <h2 className="text-3xl md:text-5xl font-light text-white text-center mb-16 tracking-tight leading-tight">
                        {currentQuestion.prompt}
                    </h2>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full max-w-2xl">
                        {allAnswers.map((answer, i) => {
                            const isSelected = selectedAnswer === answer;
                            const isCorrect = answer === currentQuestion.correctAnswer;
                            const showCorrectness = selectedAnswer !== null;

                            let blockStateClasses = "bg-white/5 backdrop-blur-xl border border-white/10 text-slate-200 hover:bg-white/10";
                            
                            if (showCorrectness) {
                                if (isSelected && isCorrect) {
                                    blockStateClasses = "bg-teal-500/20 border-teal-500/50 text-teal-100 shadow-[0_0_20px_rgba(20,184,166,0.3)]";
                                } else if (isSelected && !isCorrect) {
                                    blockStateClasses = "bg-purple-500/20 border-purple-500/50 text-purple-100";
                                } else if (!isSelected && isCorrect) {
                                    blockStateClasses = "bg-teal-500/10 border-teal-500/30 text-teal-200/50"; // reveal correct slightly
                                } else {
                                    blockStateClasses = "bg-white/5 border-white/5 text-slate-500 opacity-50";
                                }
                            }

                            return (
                                <motion.button
                                    key={i}
                                    whileHover={!showCorrectness ? { scale: 1.02 } : {}}
                                    whileTap={!showCorrectness ? { scale: 0.98 } : {}}
                                    animate={
                                        showCorrectness && isSelected && !isCorrect 
                                        ? { x: [-5, 5, -5, 5, 0] } // Pulse/shake for incorrect
                                        : showCorrectness && isSelected && isCorrect 
                                        ? { scale: 1.05 } // Expand for correct
                                        : {}
                                    }
                                    transition={{ duration: 0.3 }}
                                    onClick={() => handleSelect(answer)}
                                    disabled={showCorrectness}
                                    className={`relative p-8 rounded-2xl transition-colors duration-300 flex flex-col items-center justify-center text-center overflow-hidden ${blockStateClasses}`}
                                >
                                    <span className="text-xl font-medium">{answer}</span>
                                    
                                    <AnimatePresence>
                                        {showCorrectness && isSelected && isCorrect && (
                                            <motion.div
                                                initial={{ opacity: 0, height: 0, marginTop: 0 }}
                                                animate={{ opacity: 1, height: 'auto', marginTop: 16 }}
                                                className="text-sm text-teal-200/80 font-light"
                                            >
                                                {currentQuestion.factoid}
                                            </motion.div>
                                        )}
                                    </AnimatePresence>
                                </motion.button>
                            );
                        })}
                    </div>
                </motion.div>
            </AnimatePresence>

            <motion.div 
                className="absolute bottom-8 left-1/2 -translate-x-1/2"
                animate={{
                    boxShadow: ["0 0 0px rgba(168,85,247,0)", "0 0 20px rgba(168,85,247,0.4)", "0 0 0px rgba(168,85,247,0)"]
                }}
                transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
            >
                <button className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/20 hover:bg-purple-500/30 transition-colors backdrop-blur-md">
                    <Bot className="w-4 h-4" />
                    <span className="text-sm font-medium tracking-wide">Need a hint?</span>
                </button>
            </motion.div>
        </div>
    );
};

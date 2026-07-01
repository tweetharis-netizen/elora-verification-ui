import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AssignmentCanvas } from '../components/assignments/AssignmentCanvas';
import { generateAssignmentQuestions, type GeneratedQuestion } from '../services/assignmentGenerator';
import * as dataService from '../services/dataService';
import { useDemoMode } from '../hooks/useDemoMode';
import { Sparkles } from 'lucide-react';
import toast from 'react-hot-toast';

export default function AssignmentStudioPage({ embeddedInShell }: { embeddedInShell?: boolean }) {
    const location = useLocation();
    const navigate = useNavigate();
    const isDemo = useDemoMode();

    const { intent, generatedQuestions, className } = (location.state || {}) as {
        intent?: string;
        generatedQuestions?: GeneratedQuestion[];
        className?: string;
    };

    const [searchParams] = useSearchParams();
    const topicParam = searchParams.get('topic');
    const classParam = searchParams.get('className');

    const safeIntent = topicParam || intent || 'Explore Chemistry Concepts';
    const safeClassName = classParam || className || 'Class';

    const [questions, setQuestions] = useState<GeneratedQuestion[]>(generatedQuestions || []);
    const [isGenerating, setIsGenerating] = useState(!generatedQuestions || generatedQuestions.length === 0);
    const [isPublishing, setIsPublishing] = useState(false);

    useEffect(() => {
        if (!generatedQuestions || generatedQuestions.length === 0) {
            let isMounted = true;
            generateAssignmentQuestions(safeIntent, safeClassName).then(res => {
                if (isMounted) {
                    setQuestions(res);
                    setIsGenerating(false);
                }
            }).catch(err => {
                console.error("Failed to generate assignment:", err);
                if (isMounted) {
                    setQuestions([
                        {
                            id: 'error-1',
                            questionText: '⚠️ Elora encountered an error analyzing your intent. Please try tweaking your prompt in the Copilot.',
                            rubricCriteria: 'Generation Error State'
                        }
                    ]);
                    setIsGenerating(false);
                }
            });
            return () => { isMounted = false; };
        }
    }, [generatedQuestions, safeIntent]);

    const handleBack = () => {
        navigate(isDemo ? '/teacher/demo/assignments' : '/teacher/assignments');
    };

    const handlePublish = async (finalQuestions: GeneratedQuestion[], finalTitle: string) => {
        setIsPublishing(true);
        try {
            // We create a dummy game pack but we can attach a description with stringified final questions or logic
            // In a real app we'd have a createAssignment endpoint that takes raw questions
            const pack = await dataService.generateGamePack({
                topic: finalTitle,
                level: safeClassName,
                questionCount: finalQuestions.length,
                difficulty: 'mixed'
            });

            await dataService.createTeacherAssignment({
                classId: 'mock-class-id', // Would lookup real ID based on safeClassName
                gamePackId: pack.id,
                title: finalTitle,
                dueDate: new Date(Date.now() + 86400000).toISOString(),
                description: JSON.stringify(finalQuestions) // Storing the actual final questions
            });

            toast.success("✨ Published to Class!", {
                style: {
                    background: '#14b8a6', // teal-500
                    color: '#fff',
                },
                iconTheme: {
                    primary: '#fff',
                    secondary: '#14b8a6',
                },
            });
            setTimeout(() => {
                navigate(isDemo ? '/teacher/demo/assignments' : '/teacher/assignments');
            }, 800);
        } catch (err) {
            console.error("Failed to publish assignment", err);
            setIsPublishing(false);
            // Even if it fails, go back to dashboard in demo
            navigate(isDemo ? '/teacher/demo/assignments' : '/teacher/assignments');
        }
    };

    return (
        <div className={`min-h-screen bg-slate-50 ${embeddedInShell ? 'pt-0' : ''}`}>
            {isGenerating ? (
                <div className="flex flex-col items-center justify-center h-[calc(100vh-4rem)] relative overflow-hidden">
                    <div className="absolute inset-0 bg-gradient-to-b from-teal-50/50 to-slate-50 pointer-events-none"></div>
                    <div className="w-16 h-16 rounded-2xl bg-teal-100 border border-teal-200 flex items-center justify-center animate-pulse mb-6 relative z-10 shadow-sm">
                        <Sparkles className="text-teal-600 w-8 h-8" />
                    </div>
                    <h2 className="text-xl font-bold text-slate-800 mb-2 relative z-10">✨ Elora is structuring your curriculum...</h2>
                    <p className="text-sm text-slate-500 relative z-10 mb-10">Analyzing intent and crafting pedagogical blocks.</p>
                    
                    {/* Skeleton Cards */}
                    <div className="w-full max-w-3xl space-y-4 px-6 relative z-10">
                        {[1, 2, 3].map(i => (
                            <div key={i} className="bg-white rounded-2xl border border-slate-200/80 p-6 flex gap-4 opacity-70">
                                <div className="w-6 h-6 rounded-full bg-slate-100 shrink-0"></div>
                                <div className="flex-1 space-y-4">
                                    <div className="h-4 bg-slate-100 rounded w-3/4 animate-pulse"></div>
                                    <div className="h-4 bg-slate-100 rounded w-1/2 animate-pulse" style={{ animationDelay: `${i * 150}ms` }}></div>
                                    <div className="bg-slate-50 rounded-xl p-4 border border-slate-100 space-y-2 mt-4">
                                        <div className="h-3 bg-slate-200 rounded w-1/4 animate-pulse"></div>
                                        <div className="h-3 bg-slate-200 rounded w-5/6 animate-pulse" style={{ animationDelay: `${i * 200}ms` }}></div>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            ) : (
                <AssignmentCanvas
                    intent={safeIntent}
                    className={safeClassName}
                    initialQuestions={questions}
                    onBack={handleBack}
                    onPublish={handlePublish}
                    isPublishing={isPublishing}
                />
            )}
        </div>
    );
}

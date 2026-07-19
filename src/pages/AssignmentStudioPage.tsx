import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AssignmentCanvas } from '../components/assignments/AssignmentCanvas';
import { generateAssignmentQuestions, type GeneratedQuestion } from '../services/assignmentGenerator';
import { createAssignment } from '../services/dataService';

import { useDemoMode } from '../hooks/useDemoMode';
import { Sparkles, CheckCircle, Loader2 } from 'lucide-react';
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
    const classIdParam = searchParams.get('classId') || searchParams.get('class') || searchParams.get('className');
    const classDescParam = searchParams.get('classDesc');
    const studentIdParam = searchParams.get('studentId') || searchParams.get('student');

    let resolvedClassName = 'General Class';
    let resolvedSubjectName = 'General Subject';
    let resolvedClassId = classIdParam || 'general';

    try {
        const rawClasses = localStorage.getItem('elora_classes');
        if (rawClasses) {
            const classes = JSON.parse(rawClasses);
            const matchedClass = classes.find((c: any) => 
                (classIdParam && c.id === classIdParam) || 
                (classIdParam && c.name.toLowerCase() === classIdParam.toLowerCase())
            );
            if (matchedClass) {
                resolvedClassName = matchedClass.name;
                resolvedSubjectName = matchedClass.subject || 'General Subject';
                resolvedClassId = matchedClass.id;
            }
        }
    } catch (e) {
        console.error('Failed to parse elora_classes from localStorage', e);
    }

    const safeIntent = topicParam || intent || 'Explore Concepts';
    const safeClassName = resolvedClassName;
    const safeSubjectName = resolvedSubjectName;

    const [questions, setQuestions] = useState<GeneratedQuestion[]>(generatedQuestions || []);
    const [isGenerating, setIsGenerating] = useState(!generatedQuestions || generatedQuestions.length === 0);
    const [isPublishing, setIsPublishing] = useState(false);
    
    const [showPublishModal, setShowPublishModal] = useState(false);
    const [publishSuccess, setPublishSuccess] = useState(false);
    const [publishData, setPublishData] = useState<{questions: GeneratedQuestion[], title: string, description: string} | null>(null);

    useEffect(() => {
        if (!generatedQuestions || generatedQuestions.length === 0) {
            let isMounted = true;
            // Pass subject as classDesc if not provided, or combine them
            generateAssignmentQuestions(safeIntent, safeClassName, classDescParam || safeSubjectName).then(res => {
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

    const handlePublish = (finalQuestions: GeneratedQuestion[], finalTitle: string, finalDescription: string) => {
        setPublishData({ questions: finalQuestions, title: finalTitle, description: finalDescription });
        setShowPublishModal(true);
    };

    const executePublish = async () => {
        try {
            if (!publishData) return;
            setIsPublishing(true);

            const assignmentId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
            
            const payload = { 
                title: publishData.title || 'Untitled Assignment', 
                description: publishData.description || '', 
                questions: publishData?.questions 
            };
            
            console.log("🚨 REAL FRONTEND SENDING:", payload);

            await createAssignment({
                id: assignmentId,
                title: publishData.title || 'Untitled Assignment',
                class_id: safeClassName || resolvedClassId || 'General Class',
                classId: resolvedClassId || safeClassName || 'General Class',
                targetClassId: resolvedClassId,
                subjectName: safeSubjectName,
                studentId: studentIdParam || null,
                dueDate: new Date(Date.now() + 86400000).toISOString(),
                status: 'not_started',
                type: 'ASSIGNMENT',
                gamePackId: 'practice-general',
                description: publishData.description || '',
                questions: JSON.stringify(publishData?.questions?.map(q => q) || []),
                createdAt: new Date().toISOString(),
            });

            // UI polish delay
            await new Promise(resolve => setTimeout(resolve, 800));

            setIsPublishing(false);
            setPublishSuccess(true);

            setTimeout(() => {
                navigate(isDemo ? '/teacher/demo/assignments' : '/teacher/assignments');
            }, 600);
        } catch (error: any) {
            setIsPublishing(false);
            console.error("🚨 PUBLISH CRASH:", error);
            alert("Publish failed to send! Error: " + (error.message || JSON.stringify(error)));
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
                    isPublishing={isPublishing} // We can pass false here since the modal handles its own loading state, or let it stay. Let's pass false so the button doesn't spin since it just opens a modal now.
                />
            )}
            
            {showPublishModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm">
                    <div className="bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl p-8 w-full max-w-sm border border-slate-200/60 transform transition-all">
                        {publishSuccess ? (
                            <div className="flex flex-col items-center py-6">
                                <CheckCircle className="w-16 h-16 text-teal-500 mb-4 animate-[bounce_0.5s_ease-out]" />
                                <h3 className="text-xl font-bold text-slate-800">Successfully Published!</h3>
                                <p className="text-slate-500 mt-2 text-center text-sm">Your students have been notified.</p>
                            </div>
                        ) : (
                            <div className="flex flex-col">
                                <h3 className="text-xl font-bold text-slate-800 mb-2">Publish to Classroom</h3>
                                <p className="text-slate-600 mb-6 text-sm">
                                    You are about to publish <span className="font-semibold">{publishData?.questions.length}</span> question{publishData?.questions.length !== 1 ? 's' : ''} to <span className="font-semibold text-teal-700">{safeClassName}</span>.
                                </p>
                                
                                <div className="flex gap-3 justify-end mt-2">
                                    <button 
                                        onClick={() => setShowPublishModal(false)}
                                        disabled={isPublishing}
                                        className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-medium transition-colors disabled:opacity-50"
                                    >
                                        Cancel
                                    </button>
                                    <button 
                                        onClick={executePublish}
                                        disabled={isPublishing}
                                        className="px-5 py-2 rounded-xl bg-teal-500 hover:bg-teal-600 text-white font-medium shadow-md shadow-teal-500/20 transition-all flex items-center gap-2 disabled:opacity-80"
                                    >
                                        {isPublishing ? (
                                            <>
                                                <Loader2 className="w-4 h-4 animate-spin" />
                                                Publishing...
                                            </>
                                        ) : (
                                            'Confirm & Publish'
                                        )}
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}

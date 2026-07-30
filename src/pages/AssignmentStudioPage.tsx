import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AssignmentCanvas } from '../components/assignments/AssignmentCanvas';
import { generateAssignmentQuestions, getTopicAwareFallbackQuestions, type GeneratedQuestion } from '../services/assignmentGenerator';
import { createAssignment } from '../services/dataService';
import { askElora } from '../services/askElora';
import { ArtifactContext, useArtifactState } from '../components/Copilot/CopilotShared';

import { useDemoMode } from '../hooks/useDemoMode';
import { Sparkles, CheckCircle, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';

const parseQuestionsFromMarkdown = (text: string): GeneratedQuestion[] => {
    const questions: GeneratedQuestion[] = [];
    const qRegex = /(?:^|\n)(?:\d+\.|Q\d+:|Question \d+:)\s*([^\n]+)([\s\S]*?)(?=(?:\n(?:\d+\.|Q\d+:|Question \d+:))|$)/gi;
    let match;
    let index = 0;
    while ((match = qRegex.exec(text)) !== null) {
        const questionText = match[1].trim();
        const body = match[2];
        const options: string[] = [];
        
        const optRegex = /(?:^|\n)\s*(?:[A-D][\.\)]|[a-d][\.\)]|-)\s*([^\n]+)/g;
        let optMatch;
        while ((optMatch = optRegex.exec(body)) !== null) {
             const optText = optMatch[1].trim();
             if (optText) options.push(optText);
        }
        
        if (options.length > 0) {
            questions.push({
                id: `fallback-${Date.now()}-${index++}`,
                questionText,
                type: 'multiple_choice',
                options: options.slice(0, 4),
                correctOptionIndex: 0,
                points: 10
            } as any);
        }
    }
    return questions;
};

export default function AssignmentStudioPage({ embeddedInShell }: { embeddedInShell?: boolean }) {
    const location = useLocation();
    const navigate = useNavigate();
    const isDemo = useDemoMode();

    const { intent, generatedQuestions, className, assignmentMode: stateAssignmentMode } = (location.state || {}) as {
        intent?: string;
        generatedQuestions?: GeneratedQuestion[];
        className?: string;
        assignmentMode?: 'hybrid' | 'gamified' | 'questions' | 'standard';
    };

    const [searchParams] = useSearchParams();
    const topicParam = searchParams.get('topic');
    const urlClassId = searchParams.get('classId'); // Gets the true UUID
    const urlClassName = searchParams.get('className') || searchParams.get('class');
    const classIdParam = urlClassId || urlClassName;
    const classDescParam = searchParams.get('classDesc');
    const studentIdParam = searchParams.get('studentId') || searchParams.get('student');
    const rewardXpParam = searchParams.get('reward_xp');
    const rewardBadgeParam = searchParams.get('reward_badge');
    
    type AssignmentMode = 'hybrid' | 'gamified' | 'questions' | 'standard';
    const initialMode = (stateAssignmentMode || searchParams.get('assignmentMode') || searchParams.get('mode') || 'hybrid') as AssignmentMode;
    const [activeAssignmentMode, setActiveAssignmentMode] = useState<AssignmentMode>(initialMode);
    const artifactState = useArtifactState();

    let resolvedClassName = urlClassName || 'General Class';
    let resolvedSubjectName = 'General Subject';
    let resolvedClassId = urlClassId || classIdParam || 'general';

    try {
        const rawClasses = localStorage.getItem('elora_classes');
        if (rawClasses) {
            const classes = JSON.parse(rawClasses);
            const matchedClass = classes.find((c: any) => 
                (urlClassId && c.id === urlClassId) || 
                (urlClassName && c.name.toLowerCase() === urlClassName.toLowerCase()) ||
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
        let isMounted = true;
        
        const fetchQuestions = async () => {
            try {
                if (activeAssignmentMode === 'gamified' || activeAssignmentMode === 'hybrid') {
                    let modePrefix = '';
                    if (activeAssignmentMode === 'gamified') {
                        modePrefix = 'CRITICAL REQUIREMENT: You MUST generate a 100% interactive visual HTML5 Canvas game/simulation inside a ```artifact code block. Do NOT return text forms. ';
                    } else if (activeAssignmentMode === 'hybrid') {
                        modePrefix = 'CRITICAL REQUIREMENT: You MUST start your response with an executable HTML5 Canvas visual simulation game inside a ```artifact code block, followed by 3-4 reflection questions below it. ';
                    }

                    const userPrompt = `${modePrefix}Generate an assignment for class "${safeClassName || 'General'}" targeting objective: "${safeIntent || 'General Practice'}".`;

                    let currentText = '';
                    try {
                        await askElora({
                            message: userPrompt,
                            role: 'teacher',
                            useCase: 'artifact_canvas',
                            contextMeta: {
                                assignmentMode: activeAssignmentMode,
                                selectedClassName: safeClassName,
                                selectedSubject: safeSubjectName,
                                assignmentTargetClass: safeClassName,
                                assignmentLearningObjective: safeIntent,
                                assignmentRewardXp: rewardXpParam ? parseInt(rewardXpParam, 10) : undefined,
                                assignmentRewardBadge: rewardBadgeParam || undefined
                            },
                            onChunk: (chunk) => {
                                currentText += chunk;
                                const ARTIFACT_FENCE_RE = /```(?:artifact|html)[^\n]*\n?([\s\S]*?)(?:```|$)/gi;
                                let extractedArtifactCode = '';
                                let firstMatch;
                                ARTIFACT_FENCE_RE.lastIndex = 0;
                                while ((firstMatch = ARTIFACT_FENCE_RE.exec(currentText)) !== null) {
                                    const content = firstMatch[1].trim();
                                    if (firstMatch[0].toLowerCase().includes('```artifact') || /<!DOCTYPE html>|<canvas/i.test(content)) {
                                        extractedArtifactCode = content;
                                        break;
                                    }
                                }

                                if (extractedArtifactCode) {
                                    artifactState.setActiveArtifact(extractedArtifactCode);
                                    if (!artifactState.isBuilding) artifactState.setIsBuilding(true);
                                }

                                // Parse structured JSON questions (arrays)
                                const JSON_FENCE_RE = /```(?:json)?\s*([\s\S]*?)(?:```|$)/gi;
                                let jsonMatch;
                                JSON_FENCE_RE.lastIndex = 0;
                                while ((jsonMatch = JSON_FENCE_RE.exec(currentText)) !== null) {
                                    const rawJson = jsonMatch[1].trim();
                                    try {
                                        if (rawJson.startsWith('[') && rawJson.endsWith(']')) {
                                            const parsed = JSON.parse(rawJson);
                                            if (Array.isArray(parsed) && parsed.length > 0 && parsed[0].questionText) {
                                                const stableQuestions = parsed.map((q: any, idx: number) => ({
                                                    ...q,
                                                    id: q.id || `q-stream-${idx}-${q.questionText?.slice(0, 10) || ''}`
                                                }));
                                                if (isMounted) {
                                                    setQuestions(stableQuestions);
                                                }
                                            }
                                        }
                                    } catch (e) {
                                        // Ignore parse errors on incomplete stream chunks
                                    }
                                }
                            }
                        });
                    } catch (err) {
                        console.error("Initial askElora artifact generation error:", err);
                        toast.error("⚠️ Failed to generate assignment. Please check API provider connection or try again.");
                    } finally {
                        artifactState.setIsBuilding(false);
                        if (isMounted) {
                            setQuestions((prev) => {
                                if (prev.length === 0) {
                                    const fallback = parseQuestionsFromMarkdown(currentText);
                                    if (fallback.length > 0) return fallback;
                                }
                                return prev;
                            });
                            setIsGenerating(false);
                        }
                    }
                }

                if (!generatedQuestions || generatedQuestions.length === 0) {
                    const res = await generateAssignmentQuestions(safeIntent, safeClassName, classDescParam || safeSubjectName);
                    if (isMounted) {
                        setQuestions(res);
                    }
                }
            } catch (err) {
                console.error("Failed to generate assignment:", err);
                if (isMounted && (!generatedQuestions || generatedQuestions.length === 0)) {
                    setQuestions(getTopicAwareFallbackQuestions(safeIntent, 4));
                }
            } finally {
                if (isMounted) {
                    setIsGenerating(false);
                }
            }
        };

        fetchQuestions();

        return () => { isMounted = false; };
    }, [generatedQuestions, safeIntent, activeAssignmentMode, safeClassName, safeSubjectName, classDescParam, rewardXpParam, rewardBadgeParam]);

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
            
            const targetClassId = urlClassId || resolvedClassId || null;
            
            const payload = {
                id: assignmentId,
                title: publishData.title || 'Untitled Assignment',
                class_id: targetClassId,
                classId: targetClassId,
                targetClassId: targetClassId,
                subjectName: safeSubjectName,
                studentId: studentIdParam || null,
                dueDate: new Date(Date.now() + 86400000).toISOString(),
                status: 'not_started',
                type: 'ASSIGNMENT',
                gamePackId: 'practice-general',
                description: publishData.description || '',
                questions: publishData?.questions || [],
                reward_xp: rewardXpParam ? parseInt(rewardXpParam, 10) : 100,
                reward_badge: rewardBadgeParam || 'Scholar',
                createdAt: new Date().toISOString(),
            };
            
            console.log("🚨 REAL FRONTEND SENDING:", payload);

            await createAssignment(payload);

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
        <ArtifactContext.Provider value={artifactState}>
            <div className={`min-h-screen bg-slate-50 ${embeddedInShell ? 'pt-0' : ''}`}>
                <AssignmentCanvas
                    intent={safeIntent}
                    className={safeClassName}
                    initialQuestions={questions}
                    onBack={handleBack}
                    onPublish={handlePublish}
                    isPublishing={isPublishing}
                    isGenerating={isGenerating}
                    assignmentMode={activeAssignmentMode}
                    assignmentTargetClass={urlClassName || safeClassName}
                    assignmentObjective={topicParam || safeIntent}
                    assignmentRewardXp={rewardXpParam ? parseInt(rewardXpParam, 10) : undefined}
                    assignmentRewardBadge={rewardBadgeParam || undefined}
                />
                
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
        </ArtifactContext.Provider>
    );
}

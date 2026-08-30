import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AssignmentCanvas } from '../components/assignments/AssignmentCanvas';
import { generateAssignmentQuestions, getTopicAwareFallbackQuestions, type GeneratedQuestion } from '../services/assignmentGenerator';
import { createAssignment } from '../services/dataService';
import { askElora } from '../services/askElora';
import { getAuthoritativeTimeContext } from '../lib/timeContext';
import { ArtifactContext, useArtifactState } from '../components/Copilot/CopilotShared';
import { parseStudioStreamChunk } from '../lib/llm/studioStreamParser';
import type { AssignmentMode } from '../types/assignmentTypes';

import { useDemoMode } from '../hooks/useDemoMode';
import { Sparkles, CheckCircle, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';

import { validateGamifiedArtifact, buildArtifactRepairPrompt, type GamifiedArtifactValidationContext } from '../lib/llm/gamifiedArtifactQuality';
import { extractArtifact } from '../lib/llm/studioStreamParser';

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

    const [searchParams] = useSearchParams();

    // Fallback order: URL searchParams FIRST, then location.state
    const topic = searchParams.get('topic') || location.state?.topic || location.state?.learningObjective || location.state?.intent || 'General Practice';
    const targetClass = searchParams.get('className') || searchParams.get('class') || location.state?.targetClass || location.state?.className || 'General Class';
    const activeAssignmentMode = searchParams.get('assignmentMode') || searchParams.get('mode') || location.state?.assignmentMode || location.state?.mode || 'hybrid';

    const generatedQuestions = location.state?.generatedQuestions || [];
    const urlClassId = searchParams.get('classId'); // Gets the true UUID
    const classIdParam = urlClassId || targetClass;
    const classDescParam = searchParams.get('classDesc');
    const studentIdParam = searchParams.get('studentId') || searchParams.get('student');
    const rewardXpParam = searchParams.get('reward_xp');
    const rewardBadgeParam = searchParams.get('reward_badge');
    
    const artifactState = useArtifactState();
    const artifactStateRef = React.useRef(artifactState);
    artifactStateRef.current = artifactState;

    useEffect(() => {
        artifactStateRef.current = artifactState;
    }, [artifactState]);

    let resolvedClassName = targetClass;
    let resolvedSubjectName = 'General Subject';
    let resolvedClassId = urlClassId || classIdParam || 'general';

    try {
        const rawClasses = localStorage.getItem('elora_classes');
        if (rawClasses) {
            const classes = JSON.parse(rawClasses);
            const matchedClass = classes.find((c: any) => 
                (urlClassId && c.id === urlClassId) || 
                (targetClass && c.name.toLowerCase() === targetClass.toLowerCase()) ||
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

    const safeIntent = topic;
    const safeClassName = resolvedClassName;
    const safeSubjectName = resolvedSubjectName;

    const [questions, setQuestions] = useState<GeneratedQuestion[]>(generatedQuestions || []);
    const [isGenerating, setIsGenerating] = useState(Boolean(topic) && (!generatedQuestions || generatedQuestions.length === 0));
    const [isPublishing, setIsPublishing] = useState(false);
    
    const [showPublishModal, setShowPublishModal] = useState(false);
    const [publishSuccess, setPublishSuccess] = useState(false);
    const [publishData, setPublishData] = useState<{questions: GeneratedQuestion[], title: string, description: string} | null>(null);

    const [autoRetryCount, setAutoRetryCount] = useState(0);
    const [isSelfHealing, setIsSelfHealing] = useState(false);

    const hasAutoGenerated = React.useRef(false);

    useEffect(() => {
        if (!topic || hasAutoGenerated.current) return;
        if (generatedQuestions && generatedQuestions.length > 0) return;
        
        hasAutoGenerated.current = true;
        setIsGenerating(true);

        let modePrefix = '';
        if (activeAssignmentMode === 'gamified') {
            modePrefix = 'CRITICAL REQUIREMENT: Execute silent internal game design, then generate a polished, self-contained educational game inside a ```artifact code block where the learning objective is the core gameplay mechanic. ';
        } else if (activeAssignmentMode === 'hybrid') {
            modePrefix = 'CRITICAL REQUIREMENT: You MUST start your response with an executable HTML5 Canvas visual simulation game inside a ```artifact code block, followed by 3-4 reflection questions below it. ';
        }

        const userPrompt = `${modePrefix}Generate an assignment for class "${safeClassName || 'General'}" targeting objective: "${safeIntent || 'General Practice'}".`;

        let currentText = '';

        const handleStreamUpdate = (fullText: string) => {
            currentText = fullText;
            const { artifactCode, questions: parsedQuestions } = parseStudioStreamChunk(fullText);

            if (artifactCode !== undefined && artifactCode !== null && artifactCode.trim().length > 0) {
                artifactStateRef.current.setActiveArtifact(artifactCode);
                if (!artifactStateRef.current.isBuilding) artifactStateRef.current.setIsBuilding(true);
            }

            if (parsedQuestions && parsedQuestions.length > 0) {
                setQuestions(parsedQuestions as any);
            }
        };

        // Fire and forget without an AbortController so Strict Mode unmounting
        // doesn't assassinate the request before the component remounts.
        askElora({
            message: userPrompt,
            role: 'teacher',
            useCase: 'assignment_studio',
            contextMeta: {
                assignmentMode: activeAssignmentMode,
                selectedClassName: safeClassName,
                selectedSubject: safeSubjectName,
                assignmentTargetClass: safeClassName,
                assignmentLearningObjective: safeIntent,
                assignmentRewardXp: rewardXpParam ? parseInt(rewardXpParam, 10) : undefined,
                assignmentRewardBadge: rewardBadgeParam || undefined,
                timeContext: getAuthoritativeTimeContext(),
            },
            onChunk: (accumulated) => handleStreamUpdate(accumulated),
            onAssignmentGenerated: (assignment: any) => {
                if (!assignment) return;

                const artifactHtml = assignment.artifact_html || assignment.artifactHtml;
                if (typeof artifactHtml === 'string' && artifactHtml.trim().length > 0) {
                    artifactStateRef.current.setActiveArtifact(artifactHtml);
                    artifactStateRef.current.setIsBuilding(false);
                }

                if (assignment.questions) {
                    try {
                        const parsedQuestions = typeof assignment.questions === 'string'
                            ? JSON.parse(assignment.questions)
                            : assignment.questions;
                        if (Array.isArray(parsedQuestions)) {
                            setQuestions(parsedQuestions as any);
                        }
                    } catch {
                        // Do not crash generation because questions are malformed.
                        // Preserve artifact rendering.
                    }
                }
            },
            onComplete: async (finalText) => {
                let currentArtifact = artifactStateRef.current.activeArtifact;

                if (!currentArtifact || !currentArtifact.trim()) {
                    const { artifactCode } = parseStudioStreamChunk(finalText);
                    if (artifactCode && artifactCode.trim().length > 0) {
                        currentArtifact = artifactCode;
                        artifactStateRef.current.setActiveArtifact(artifactCode);
                    }
                }

                // ── GAMIFIED ARTIFACT QUALITY PIPELINE ───────────────────────
                if (activeAssignmentMode === 'gamified' && currentArtifact && currentArtifact.trim().length > 0) {
                    const validationStartTime = Date.now();
                    const validationContext: GamifiedArtifactValidationContext = {
                        learningObjective: safeIntent,
                        subject: safeSubjectName,
                        targetClass: safeClassName,
                        topic: safeIntent,
                        assignmentMode: 'gamified'
                    };

                    const report = validateGamifiedArtifact(currentArtifact, validationContext);
                    console.log(`[Gamified Quality Validation] Initial Score: ${report.score}/100, Valid: ${report.valid}, Blocking: ${report.blockingIssues.length}, Warnings: ${report.warnings.length}`);

                    if (report.valid) {
                        artifactStateRef.current.setActiveArtifact(currentArtifact);
                        artifactStateRef.current.setIsBuilding(false);
                        setIsSelfHealing(false);
                        setAutoRetryCount(0);
                        setIsGenerating(false);

                        console.info('[telemetry:gamified_artifact_quality]', {
                            type: 'gamified_artifact_quality',
                            initialScore: report.score,
                            finalScore: report.score,
                            repairUsed: false,
                            blockingIssueCount: report.blockingIssues.length,
                            warningCount: report.warnings.length,
                            durationMs: Date.now() - validationStartTime,
                            attempt: 1,
                            issues: report.warnings.map(w => w.id)
                        });
                        return;
                    }

                    // Artifact failed quality checks: trigger single structured repair generation pass
                    console.warn('[Gamified Quality Gate] Artifact failed contract. Triggering 1-pass repair...');
                    const repairPrompt = report.repairPrompt || buildArtifactRepairPrompt(currentArtifact, report, validationContext);

                    try {
                        await askElora({
                            message: repairPrompt,
                            role: 'teacher',
                            useCase: 'assignment_studio',
                            contextMeta: {
                                assignmentMode: activeAssignmentMode,
                                selectedClassName: safeClassName,
                                selectedSubject: safeSubjectName,
                                assignmentTargetClass: safeClassName,
                                assignmentLearningObjective: safeIntent,
                                assignmentRewardXp: rewardXpParam ? parseInt(rewardXpParam, 10) : undefined,
                                assignmentRewardBadge: rewardBadgeParam || undefined,
                                timeContext: getAuthoritativeTimeContext(),
                            },
                            onChunk: (accumulated) => handleStreamUpdate(accumulated),
                            onAssignmentGenerated: (repairedAssignment: any) => {
                                if (repairedAssignment) {
                                    const repairedHtml = repairedAssignment.artifact_html || repairedAssignment.artifactHtml;
                                    if (typeof repairedHtml === 'string' && repairedHtml.trim().length > 0) {
                                        artifactStateRef.current.setActiveArtifact(repairedHtml);
                                    }
                                }
                            },
                            onComplete: (repairFinalText) => {
                                const repairedArtifact = extractArtifact(repairFinalText) || parseStudioStreamChunk(repairFinalText).artifactCode;
                                let chosenArtifact = currentArtifact;
                                let finalReport = report;

                                if (repairedArtifact && repairedArtifact.trim().length > 0) {
                                    const repairReport = validateGamifiedArtifact(repairedArtifact, validationContext);
                                    console.log(`[Gamified Quality Validation] Repair Attempt 2 Score: ${repairReport.score}/100, GD Score: ${repairReport.gameDesignReport?.score ?? 'N/A'}/100, Valid: ${repairReport.valid}`);

                                    // Artifact selection priority:
                                    // 1. Prefer artifact with fewer total blockers (structural + game design).
                                    // 2. If blocker counts are equal, prefer higher combined score (+5 margin favors original on ties).
                                    // 3. If very close, prefer original to avoid unnecessary rewrites.
                                    const originalBlockers =
                                        report.blockingIssues.length + (report.gameDesignReport?.blockers.length ?? 0);
                                    const repairedBlockers =
                                        repairReport.blockingIssues.length + (repairReport.gameDesignReport?.blockers.length ?? 0);
                                    const combinedOriginal =
                                        report.score + (report.gameDesignReport?.score ?? 50);
                                    const combinedRepaired =
                                        repairReport.score + (repairReport.gameDesignReport?.score ?? 50);

                                    const repairedIsBetter =
                                        repairedBlockers < originalBlockers ||
                                        (repairedBlockers === originalBlockers && combinedRepaired > combinedOriginal + 5);

                                    if (repairedIsBetter) {
                                        chosenArtifact = repairedArtifact;
                                        finalReport = repairReport;
                                        console.log('[Gamified Quality Validation] Repaired artifact selected (fewer blockers or meaningfully higher score).');
                                    } else {
                                        console.log('[Gamified Quality Validation] Original artifact retained (repair did not improve blockers or combined score sufficiently).');
                                    }
                                }

                                artifactStateRef.current.setActiveArtifact(chosenArtifact);
                                artifactStateRef.current.setIsBuilding(false);
                                setIsSelfHealing(false);
                                setAutoRetryCount(0);
                                setIsGenerating(false);

                                console.info('[telemetry:gamified_artifact_quality]', {
                                    type: 'gamified_artifact_quality',
                                    initialScore: report.score,
                                    finalScore: finalReport.score,
                                    repairUsed: true,
                                    blockingIssueCount: finalReport.blockingIssues.length,
                                    warningCount: finalReport.warnings.length,
                                    durationMs: Date.now() - validationStartTime,
                                    attempt: 2,
                                    issues: [...report.blockingIssues, ...report.warnings, ...finalReport.blockingIssues, ...finalReport.warnings].map(i => i.id)
                                });
                            }
                        });
                    } catch (repairErr) {
                        console.error('[Studio] Quality repair error:', repairErr);
                        artifactStateRef.current.setActiveArtifact(currentArtifact);
                        artifactStateRef.current.setIsBuilding(false);
                        setIsSelfHealing(false);
                        setAutoRetryCount(0);
                        setIsGenerating(false);
                    }
                    return;
                }

                artifactStateRef.current.setIsBuilding(false);
                setIsSelfHealing(false);
                setAutoRetryCount(0);

                if (activeAssignmentMode !== 'gamified') {
                    setQuestions((prev) => {
                        if (prev.length === 0) {
                            const fallback = parseQuestionsFromMarkdown(finalText);
                            if (fallback.length > 0) return fallback;
                            return getTopicAwareFallbackQuestions(safeIntent, 4);
                        }
                        return prev;
                    });
                }
                setIsGenerating(false);
            }
        }).catch((err) => {
            console.error('[Studio] Initial generation error:', err);
            artifactStateRef.current.setIsBuilding(false);
            setIsSelfHealing(false);
            if (activeAssignmentMode !== 'gamified') {
                setQuestions(getTopicAwareFallbackQuestions(safeIntent, 4));
            }
            setIsGenerating(false);
        });

        // NO cleanup function returning abort() here!
    }, [topic, targetClass, activeAssignmentMode]);

    const handleArtifactError = (errorPayload: { msg: string, line: any, stack: string }) => {
        if (autoRetryCount < 1) {
            setIsSelfHealing(true);
            setAutoRetryCount(prev => prev + 1);

            let currentText = '';
            const handleStreamUpdate = (fullText: string) => {
                currentText = fullText;
                const { artifactCode, questions: parsedQuestions } = parseStudioStreamChunk(fullText);
                if (artifactCode !== undefined && artifactCode !== null && artifactCode.trim().length > 0) {
                    artifactStateRef.current.setActiveArtifact(artifactCode);
                    if (!artifactStateRef.current.isBuilding) artifactStateRef.current.setIsBuilding(true);
                }
                if (parsedQuestions && parsedQuestions.length > 0) {
                    setQuestions(parsedQuestions as any);
                }
            };

            const userPrompt = `The previous generated simulation threw this JavaScript error: ${errorPayload.msg} on line ${errorPayload.line}. Stack: ${errorPayload.stack}. Fix the code and output the corrected artifact and JSON.`;

            askElora({
                message: userPrompt,
                role: 'teacher',
                useCase: 'assignment_studio',
                contextMeta: {
                    assignmentMode: activeAssignmentMode,
                    selectedClassName: safeClassName,
                    selectedSubject: safeSubjectName,
                    assignmentTargetClass: safeClassName,
                    assignmentLearningObjective: safeIntent,
                    assignmentRewardXp: rewardXpParam ? parseInt(rewardXpParam, 10) : undefined,
                    assignmentRewardBadge: rewardBadgeParam || undefined,
                    timeContext: getAuthoritativeTimeContext(),
                },
                onChunk: (accumulated) => handleStreamUpdate(accumulated),
                onAssignmentGenerated: (assignment: any) => {
                    if (!assignment) return;

                    const artifactHtml = assignment.artifact_html || assignment.artifactHtml;
                    if (typeof artifactHtml === 'string' && artifactHtml.trim().length > 0) {
                        artifactStateRef.current.setActiveArtifact(artifactHtml);
                        artifactStateRef.current.setIsBuilding(false);
                    }

                    if (assignment.questions) {
                        try {
                            const parsedQuestions = typeof assignment.questions === 'string'
                                ? JSON.parse(assignment.questions)
                                : assignment.questions;
                            if (Array.isArray(parsedQuestions)) {
                                setQuestions(parsedQuestions as any);
                            }
                        } catch {
                            // Do not crash generation because questions are malformed.
                            // Preserve artifact rendering.
                        }
                    }
                },
                onComplete: (finalText) => {
                    const currentArtifact = artifactStateRef.current.activeArtifact;

                    if (!currentArtifact || !currentArtifact.trim()) {
                        const { artifactCode } = parseStudioStreamChunk(finalText);
                        if (artifactCode && artifactCode.trim().length > 0) {
                            artifactStateRef.current.setActiveArtifact(artifactCode);
                        }
                    }

                    artifactStateRef.current.setIsBuilding(false);
                    setIsSelfHealing(false);
                    setAutoRetryCount(0);

                    if (activeAssignmentMode !== 'gamified') {
                        setQuestions((prev) => {
                            if (prev.length === 0) {
                                const fallback = parseQuestionsFromMarkdown(finalText);
                                if (fallback.length > 0) return fallback;
                                return getTopicAwareFallbackQuestions(safeIntent, 4);
                            }
                            return prev;
                        });
                    }
                }
            }).catch((err) => {
                console.error('[Studio] Self-healing generation error:', err);
                artifactStateRef.current.setIsBuilding(false);
                setIsSelfHealing(false);
            });
        }
    };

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
            
            // Capture the current artifact HTML (for hybrid / gamified modes)
            const currentArtifactHtml = artifactStateRef.current.activeArtifact || artifactState.activeArtifact || null;

            const safeMode: AssignmentMode =
                (activeAssignmentMode === 'gamified' ||
                 activeAssignmentMode === 'hybrid' ||
                 activeAssignmentMode === 'standard' ||
                 activeAssignmentMode === 'questions')
                    ? (activeAssignmentMode === 'questions' ? 'standard' : activeAssignmentMode as AssignmentMode)
                    : 'standard';

            const payload = {
                id: assignmentId,
                title: publishData.title || 'Untitled Assignment',
                // ── canonical mode field (Phase 7.1) ──────────────────────────
                // Must be persisted so the student play route and Copilot know
                // which render path to use.
                assignmentMode: safeMode,
                // ─────────────────────────────────────────────────────────────
                class_id: targetClassId,
                classId: targetClassId,
                targetClassId: targetClassId,
                subjectName: safeSubjectName,
                studentId: studentIdParam || null,
                dueDate: new Date(Date.now() + 86400000).toISOString(),
                status: 'not_started',
                type: 'ASSIGNMENT',
                // gamePackId intentionally omitted — it is unused by the student
                // play route and was previously hardcoded to 'practice-general'.
                description: publishData.description || '',
                questions: publishData?.questions || [],
                // Persist the artifact HTML for hybrid / gamified assignments
                // so the student play route can render it without regeneration.
                artifactHtml: (safeMode === 'hybrid' || safeMode === 'gamified') ? currentArtifactHtml : null,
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
                    assignmentMode={activeAssignmentMode as 'hybrid' | 'gamified' | 'questions' | 'standard'}
                    assignmentTargetClass={resolvedClassName}
                    assignmentObjective={topic}
                    assignmentRewardXp={rewardXpParam ? parseInt(rewardXpParam, 10) : undefined}
                    assignmentRewardBadge={rewardBadgeParam || undefined}
                    onArtifactError={handleArtifactError}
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
                                        {activeAssignmentMode === 'gamified' ? (
                                            <>You are about to publish an <span className="font-semibold text-teal-700">interactive gamified arcade assignment</span> to <span className="font-semibold text-teal-700">{safeClassName}</span>.</>
                                        ) : (
                                            <>You are about to publish <span className="font-semibold">{publishData?.questions.length}</span> question{publishData?.questions.length !== 1 ? 's' : ''} to <span className="font-semibold text-teal-700">{safeClassName}</span>.</>
                                        )}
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

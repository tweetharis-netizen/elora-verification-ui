import React, { useState, useRef, useEffect } from 'react';
import { Sparkles, ArrowLeft, Send, Play, Type, Settings2, GripVertical, CheckCircle2, ChevronRight, Check, Pencil, ThumbsUp, ThumbsDown, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import TextareaAutosize from 'react-textarea-autosize';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { GeneratedQuestion } from '../../services/assignmentGenerator';
import { callEloraCopilot } from '../../lib/api/eloraCopilotClient';
import { parseStudioStreamChunk, extractArtifact } from '../../lib/llm/studioStreamParser';
import * as dataService from '../../services/dataService';
import { useAuth } from '../../auth/AuthContext';
import { LibraryMCQ } from '../ui/LibraryMCQ';
import { useArtifact } from '../Copilot/CopilotShared';
import { InteractiveCanvas } from '../Copilot/InteractiveCanvas';
import { API_BASE } from '../../config/api';
import { buildGamifiedAssignmentPrompt } from '../../lib/llm/gamifiedPrompt';
import { selectGameArchetype } from '../../lib/llm/gamifiedGameArchetypes';
import {
    classifyStudioCopilotIntent,
    buildStudioCopilotSystemPrompt,
    type StudioCopilotIntentDecision,
} from '../../lib/llm/studioCopilotIntent';

export interface CopilotChatMessage {
    role: 'user' | 'assistant';
    content: string;
    options?: string[];
    gameUpdated?: boolean;
}

interface AssignmentCanvasProps {
    intent: string;
    className: string;
    initialQuestions: GeneratedQuestion[];
    onBack: () => void;
    onPublish: (questions: GeneratedQuestion[], title: string, description: string) => void;
    isPublishing?: boolean;
    isGenerating?: boolean;
    // Assignment wizard context — used to inject mode-specific directives
    assignmentMode?: 'hybrid' | 'gamified' | 'questions' | 'standard';
    assignmentTargetClass?: string;
    assignmentObjective?: string;
    assignmentRewardXp?: number;
    assignmentRewardBadge?: string;
    onArtifactError?: (errorPayload: { msg: string, line: any, stack: string }) => void;
}

export const AssignmentCanvas: React.FC<AssignmentCanvasProps> = ({
    intent,
    className,
    initialQuestions,
    onBack,
    onPublish,
    isPublishing = false,
    isGenerating = false,
    assignmentMode,
    assignmentTargetClass,
    assignmentObjective,
    assignmentRewardXp,
    assignmentRewardBadge,
    onArtifactError,
}) => {
    const [title, setTitle] = useState(intent || 'Untitled Assignment');
    const [description, setDescription] = useState('');
    const [questions, setQuestions] = useState<GeneratedQuestion[]>(initialQuestions);

    useEffect(() => {
        if (Array.isArray(initialQuestions)) {
            setQuestions(initialQuestions);
        }
    }, [initialQuestions]);
    const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
    const [activeQuestionId, setActiveQuestionId] = useState<string | null>(null);
    const [isMutatingQuestionId, setIsMutatingQuestionId] = useState<string | null | 'all'>(null);
    const [messages, setMessages] = useState<CopilotChatMessage[]>([]);
    const [input, setInput] = useState('');
    const [isTyping, setIsTyping] = useState(false);
    const [isCopilotOpen, setIsCopilotOpen] = useState(true);
    const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
    const messagesEndRef = useRef<HTMLDivElement>(null);
    const artifactCtx = useArtifact();

    const { currentUser } = useAuth();
    const role = currentUser?.role || 'teacher';

    const [feedbackGiven, setFeedbackGiven] = useState<number | null>(null);
    const [telemetryBadge, setTelemetryBadge] = useState<string | null>(null);

    const handleTelemetrySync = (data: { score: number; maxScore: number; isComplete: boolean; customEventName?: string }) => {
        console.log('[Assignment Telemetry Synced]:', data);
        const label = data.customEventName ? `🎯 Assessment Data Synced: ${data.customEventName}` : '🎯 Assessment Data Synced';
        setTelemetryBadge(`${label} (${data.score}/${data.maxScore})`);
        setTimeout(() => setTelemetryBadge(null), 4000);
    };

    const submitFeedback = async (score: number) => {
        setFeedbackGiven(score);
        try {
            await fetch(`${API_BASE}/ml/feedback`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    teacherId: currentUser?.id,
                    contextPayload: JSON.stringify({ intent, className }),
                    generatedOutput: JSON.stringify(questions),
                    score
                })
            });
        } catch (e) {
            console.error("Silent fail for ML feedback", e); // Never disrupt the user
        }
    };

    const getThemeClasses = () => {
        // The Assignment Studio is strictly a Teacher tool. We enforce the original Teal theme
        // regardless of any leaked user role state from the global app context.
        return {
            userBubble: 'bg-teal-600 text-white',
            aiBubble: 'bg-slate-50 border-slate-200/60 text-slate-700',
            icons: 'text-teal-600',
            aiBubbleIconBg: 'bg-teal-50 border-teal-100',
            accent: 'bg-teal-600 hover:bg-teal-700 disabled:bg-slate-300',
            option: 'bg-teal-50 text-teal-700 border-teal-100 hover:bg-teal-100',
            inputFocus: 'focus-within:ring-teal-500/20 focus-within:border-teal-400',
            dot: 'bg-teal-400',
            bgGradient: 'from-teal-500/5',
            headerText: 'text-teal-600',
            targetBg: 'bg-teal-50 border-teal-100 text-teal-800'
        };
    };
    const theme = getThemeClasses();

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages]);

    const handleCopilotSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!input.trim()) return;

        const userMsg = input;
        setInput('');
        setMessages(prev => [...prev, { role: 'user', content: userMsg }]);
        setIsTyping(true);

        // Classify intent deterministically
        const archetypeDecision = selectGameArchetype({
            learningObjective: assignmentObjective || intent,
            targetClass: assignmentTargetClass || className,
        });

        const intentDecision = classifyStudioCopilotIntent(userMsg, {
            assignmentMode,
            hasActiveArtifact: Boolean(artifactCtx?.activeArtifact),
            currentArchetype: archetypeDecision.archetype,
            learningObjective: assignmentObjective || intent,
            targetClass: assignmentTargetClass || className,
        });

        // Build mode-specific directive prefix for the system prompt
        const modeContext = [
            assignmentTargetClass ? `Target Class: "${assignmentTargetClass}"` : (className ? `Target Class: "${className}"` : ''),
            (assignmentObjective || intent) ? `Learning Objective: "${assignmentObjective || intent}"` : '',
            assignmentRewardXp ? `XP Reward: ${assignmentRewardXp} XP` : '',
            assignmentRewardBadge ? `Completion Badge: ${assignmentRewardBadge}` : '',
        ].filter(Boolean).join('\n');

        let modeDirective = '';
        if (assignmentMode === 'gamified') {
            modeDirective = buildGamifiedAssignmentPrompt({
                targetClass: assignmentTargetClass || className,
                learningObjective: assignmentObjective || intent,
                topic: assignmentObjective || intent,
                rewardXp: assignmentRewardXp,
                rewardBadge: assignmentRewardBadge,
                isModification: true,
                archetypeDecision: intentDecision.intent === 'mechanic_change' && intentDecision.requestedArchetype
                    ? selectGameArchetype({ learningObjective: userMsg })
                    : archetypeDecision,
            });
        } else if (assignmentMode === 'hybrid') {
            modeDirective = `\n<Hybrid_Assignment_Directive>\nHYBRID MODE: ${modeContext}\nGenerate BOTH: (1) an interactive HTML5 simulation in a \`\`\`artifact block, then (2) 3-4 reflection questions referencing what the student experienced in the simulation. Clearly label section "## 📝 Reflection Questions".\n</Hybrid_Assignment_Directive>\n`;
        } else if (assignmentMode === 'questions' || assignmentMode === 'standard') {
            modeDirective = `\n<Standard_Assignment_Directive>\nSTANDARD QUESTIONS MODE: ${modeContext}\nGenerate a structured Markdown assessment ONLY. Output: Part A (Multiple Choice), Part B (Short Answer), Part C (Conceptual Analysis), Grading Rubric, Step-by-Step Answer Key. FORBIDDEN: Do NOT generate a \`\`\`artifact block or any HTML/JS code.\n</Standard_Assignment_Directive>\n`;
        }

        try {
            let systemPrompt = '';
            if (activeQuestionId) {
                const targetQ = questions.find(q => q.id === activeQuestionId);
                systemPrompt = modeDirective + '\n' + buildStudioCopilotSystemPrompt({
                    intentDecision,
                    assignmentMode,
                    targetClass: className,
                    learningObjective: intent,
                    activeArtifact: artifactCtx?.activeArtifact || null,
                    currentQuestions: questions,
                    activeQuestionId,
                    archetypeDecision,
                    userMessage: userMsg,
                }) + `\nTarget Question (ID: ${activeQuestionId}):\n${JSON.stringify(targetQ, null, 2)}`;
                setIsMutatingQuestionId(activeQuestionId);
            } else if (assignmentMode === 'gamified') {
                systemPrompt = modeDirective + `\nYou are ELORA Copilot in Assignment Studio for Gamified Arcade Mode.
The teacher is refining this educational game. You can modify both learning content and interactive gameplay:
- NORMAL CONTENT REFINEMENT: Preserve the dominant game archetype and mechanic; update text, content, or questions.
- GAMEPLAY TUNING (e.g. difficulty, scoring, rewards, lives, timer, penalties, feedback, pacing): Preserve the dominant mechanic, but update gameplay parameters, rules, scoring, and feedback logic in the artifact.
- EXPLICIT MECHANIC / ARCHETYPE CHANGE (e.g. change to sorting, matching, timeline, simulation, building, drag-and-drop): Adopt the requested archetype and mechanic, generating the complete updated game.

CRITICAL INSTRUCTIONS:
1. Whenever the teacher requests changes to the game, rules, scoring, difficulty, timers, mechanics, or archetype, you MUST generate and return the complete, updated HTML5 Canvas game inside a single \`\`\`artifact code block.
2. In addition to or enclosing the artifact, provide a clear, helpful confirmation explaining what was adjusted, along with 2-3 suggested follow-up options.

Target Class: "${className}"
Original Objective: "${assignmentObjective || intent}"
Current Artifact Loaded: ${Boolean(artifactCtx?.activeArtifact)}

${buildStudioCopilotSystemPrompt({
    intentDecision,
    assignmentMode,
    targetClass: className,
    learningObjective: assignmentObjective || intent,
    activeArtifact: artifactCtx?.activeArtifact || null,
    currentQuestions: questions,
    activeQuestionId: null,
    archetypeDecision,
    userMessage: userMsg,
})}`;
                setIsMutatingQuestionId(intentDecision.requiresArtifactUpdate ? 'all' : null);
            } else {
                systemPrompt = modeDirective + '\n' + buildStudioCopilotSystemPrompt({
                    intentDecision,
                    assignmentMode,
                    targetClass: className,
                    learningObjective: intent,
                    activeArtifact: null,
                    currentQuestions: questions,
                    activeQuestionId: null,
                    archetypeDecision,
                    userMessage: userMsg,
                });
                setIsMutatingQuestionId('all');
            }

            const conversationHistory = messages.map(m => ({ role: m.role, content: m.content }));
            const res = await callEloraCopilot({
                role: 'teacher',
                useCase: 'teacher_chat',
                messages: [
                    { role: 'system', content: systemPrompt },
                    ...conversationHistory,
                    { role: 'user', content: userMsg }
                ]
            });

            // Parse response
            try {
                const extractFromLLM = (rawText: string) => {
                    try {
                        const match = rawText.match(/```(?:json|assignment)?\s*([\s\S]*?)```/i);
                        if (match) {
                            const parsed = JSON.parse(match[1]);
                            return Array.isArray(parsed) ? { updatedQuestions: parsed } : parsed;
                        }
                        
                        // 1. Strip markdown
                        const cleaned = rawText.replace(/```(?:json|assignment)?/gi, '').replace(/```/g, '').trim();
                        
                        // 2. Find the FIRST opening bracket/brace and LAST closing bracket/brace
                        const firstBrace = cleaned.indexOf('{');
                        const firstBracket = cleaned.indexOf('[');
                        
                        // Determine if it's an Object or Array based on which comes first
                        const isObject = firstBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket);
                        const firstChar = isObject ? '{' : '[';
                        
                        // Find the last corresponding closing character
                        let endIndex = -1;
                        if (isObject) {
                           endIndex = cleaned.lastIndexOf('}');
                        } else {
                           // Search backwards from the end for the array closing bracket, avoiding trailing markdown lists like [Action 1]
                           endIndex = cleaned.lastIndexOf(']');
                           while (endIndex > 0 && cleaned.substring(endIndex - 15, endIndex + 1).includes('Action')) {
                               endIndex = cleaned.lastIndexOf(']', endIndex - 1);
                           }
                        }
                        
                        const startIndex = cleaned.indexOf(firstChar);
                        
                        if (startIndex === -1 || endIndex === -1) throw new Error("No JSON boundaries found");
                        
                        const parsed = JSON.parse(cleaned.substring(startIndex, endIndex + 1));
                        return Array.isArray(parsed) ? { updatedQuestions: parsed } : parsed;
                    } catch (e) {
                        return {
                            reply: rawText || "I couldn't quite parse that update into structured questions, but I'm ready to help! Could you try rephrasing what you'd like changed?",
                            updatedQuestions: []
                        };
                    }
                };
                
                const parsed = extractFromLLM(res);

                // Extract artifact if Copilot returned or modified game code
                const { artifactCode } = parseStudioStreamChunk(res);
                const extractedArtifact = (artifactCode && artifactCode.trim().length > 0)
                    ? artifactCode
                    : extractArtifact(res);

                // Phase 10 Gate: Only apply artifact update when the intent requires it AND valid artifact code is present
                let gameUpdated = false;
                if (intentDecision.requiresArtifactUpdate && artifactCode && artifactCode.trim().length > 0 && artifactCtx) {
                    artifactCtx.setActiveArtifact(artifactCode);
                    artifactCtx.setIsBuilding(false);
                    gameUpdated = true;
                } else if (intentDecision.requiresArtifactUpdate && extractedArtifact && extractedArtifact.trim().length > 0 && artifactCtx) {
                    artifactCtx.setActiveArtifact(extractedArtifact);
                    artifactCtx.setIsBuilding(false);
                    gameUpdated = true;
                }

                let replyContent = parsed.reply || '';
                if (replyContent.includes('```artifact')) {
                    replyContent = replyContent.replace(/```artifact[\s\S]*?```/gi, '').trim();
                }

                if (replyContent.length > 0) {
                    setMessages(prev => [...prev, {
                        role: 'assistant',
                        content: replyContent,
                        options: parsed.suggestedOptions || (assignmentMode === 'gamified'
                            ? ['Make the game harder', 'Add lives', 'Change scoring', 'Change the game mechanic']
                            : ['Make this easier', 'Add more challenge', 'Improve the explanation', 'Add hints']),
                        gameUpdated,
                    }]);
                } else if (gameUpdated) {
                    setMessages(prev => [...prev, {
                        role: 'assistant',
                        content: "I've updated the interactive game with your requested adjustments! 🎮",
                        options: (assignmentMode === 'gamified'
                            ? ['Make the game harder', 'Add lives', 'Change scoring', 'Change the game mechanic']
                            : ['Make this easier', 'Add more challenge', 'Improve the explanation', 'Add hints']),
                        gameUpdated: true,
                    }]);
                } else {
                    setMessages(prev => [...prev, {
                        role: 'assistant',
                        content: "I've updated the canvas for you! ✨ What else should we tweak?",
                        options: parsed.suggestedOptions || []
                    }]);
                }
                
                if (parsed.updatedQuestions && Array.isArray(parsed.updatedQuestions) && parsed.updatedQuestions.length > 0) {
                    if (activeQuestionId) {
                        const targetUpdate = parsed.updatedQuestions[0];
                        if (targetUpdate && targetUpdate.questionText) {
                            setQuestions(prev => prev.map(q => q.id === activeQuestionId ? { ...q, ...targetUpdate, id: activeQuestionId } : q));
                        }
                    } else {
                        setQuestions(parsed.updatedQuestions.map((uq: any) => ({
                            ...uq,
                            id: uq.id || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substr(2, 9))
                        })));
                    }
                }
            } catch (err) {
                console.error("LLM Raw Response Failed to Parse:", res);
                console.error("Parse Error Details:", err);
                setMessages(prev => [...prev, { role: 'assistant', content: "I'm having trouble connecting to the logic engine. Let's try rephrasing that." }]);
            }
        } catch (e) {
            setMessages(prev => [...prev, { role: 'assistant', content: "Oops, I encountered an error. Please try again." }]);
        } finally {
            setIsTyping(false);
            setIsMutatingQuestionId(null);
        }
    };

    const handleQuestionChange = (id: string, field: keyof GeneratedQuestion, value: any) => {
        setQuestions(prev => prev.map(q => q.id === id ? { ...q, [field]: value } : q));
    };

    return (
        <div className="flex h-[calc(100vh-4rem)] bg-slate-50 overflow-hidden font-sans">
            {/* Left: Canvas */}
            <div className="flex-1 flex flex-col relative min-w-0">
                {/* Hero Header */}
                <div className="h-16 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 flex items-center justify-between sticky top-0 z-10 shrink-0 shadow-sm">
                    <div className="flex items-center gap-4">
                        <button onClick={onBack} className="p-2 -ml-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
                            <ArrowLeft size={18} />
                        </button>
                        <div className="flex flex-col">
                            <input 
                                value={title}
                                onChange={(e) => setTitle(e.target.value)}
                                className="text-lg font-bold text-slate-800 dark:text-slate-100 bg-transparent border-none focus:outline-none focus:ring-0 p-0 hover:bg-slate-50 dark:hover:bg-slate-800 rounded transition-colors"
                            />
                            <div className="flex items-center gap-3 mt-0.5">
                                <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                                    <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                                        {assignmentMode === 'gamified' ? '🎮 Gamified Arcade' : assignmentMode === 'hybrid' ? '🔀 Visual Hybrid' : '📝 Standard Quiz'}
                                    </span>
                                </div>
                                <span className="bg-teal-50 dark:bg-teal-900/30 text-teal-700 dark:text-teal-400 px-2 py-0.5 rounded uppercase tracking-wider text-[9px] font-bold border border-teal-100 dark:border-teal-800">{className}</span>
                                {assignmentRewardXp && (
                                    <span className="text-[10px] font-bold text-amber-600 dark:text-amber-500 tracking-wider">
                                        +{assignmentRewardXp} XP
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>
                    <div className="flex items-center gap-3">
                        {!isCopilotOpen && (
                            <button
                                type="button"
                                onClick={() => setIsCopilotOpen(true)}
                                aria-label="Open Copilot"
                                title="Open Copilot"
                                className="flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/50 transition-colors shadow-sm cursor-pointer"
                            >
                                <Sparkles size={14} className="text-teal-600 dark:text-teal-400" />
                                <span>Copilot</span>
                            </button>
                        )}
                        <button 
                            onClick={() => onPublish(questions, title, description)}
                            disabled={isPublishing}
                            className={`${isPublishing ? 'bg-slate-300 cursor-not-allowed' : 'bg-teal-600 hover:bg-teal-700 active:scale-95'} text-white text-sm font-semibold px-5 py-2 rounded-xl shadow-sm transition-all flex items-center gap-2`}
                        >
                            <Sparkles size={16} />
                            {isPublishing ? 'Publishing...' : 'Publish ✨'}
                        </button>
                    </div>
                </div>

                {/* Canvas Body */}
                <div className="flex-1 overflow-y-auto p-8 relative bg-slate-50 dark:bg-slate-950">
                    <div className="max-w-3xl mx-auto space-y-6 pb-20">
                        {/* Interactive Game Card — mounts immediately as stream chunks arrive.
                            Rendered whenever activeArtifact contains non-whitespace code.
                            NOT gated on isGenerating so the iframe updates progressively. */}
                        {Boolean(artifactCtx?.activeArtifact && artifactCtx.activeArtifact.trim().length > 0) && (
                            <div className="w-full max-w-full overflow-hidden rounded-2xl border border-slate-800 bg-slate-950 aspect-video min-h-[380px] max-h-[600px] flex flex-col relative">
                                {telemetryBadge && (
                                    <div className="absolute top-4 left-4 flex items-center gap-2 bg-indigo-600/90 text-white text-xs font-semibold px-3.5 py-1.5 rounded-full border border-indigo-400/30 shadow-lg backdrop-blur-md z-20 animate-bounce">
                                        {telemetryBadge}
                                    </div>
                                )}
                                <div className="flex-1 relative w-full h-full min-h-0">
                                    <InteractiveCanvas
                                        code={artifactCtx.activeArtifact}
                                        isOpen={true}
                                        isBuilding={artifactCtx.isBuilding}
                                        onClose={() => {}}
                                        title="🎮 Play Test Game"
                                        onArtifactError={onArtifactError}
                                        isTracked={true}
                                        onTelemetrySync={handleTelemetrySync}
                                    />
                                </div>
                            </div>
                        )}
                        
                        {/* Shimmer Skeleton Loader */}
                        {isGenerating && questions.length === 0 && (!artifactCtx?.activeArtifact || artifactCtx.activeArtifact.trim().length === 0) && (
                            assignmentMode === 'gamified' ? (
                                <div className="animate-pulse w-full rounded-2xl border border-slate-800 bg-slate-900/50 aspect-video min-h-[380px] max-h-[600px] flex flex-col items-center justify-center p-8 text-center">
                                    <div className="w-12 h-12 rounded-full bg-slate-800 mb-4 flex items-center justify-center">
                                        <Sparkles className="w-6 h-6 text-teal-400 animate-spin" />
                                    </div>
                                    <div className="h-5 bg-slate-800 rounded w-48 mb-3" />
                                    <div className="h-3 bg-slate-800/60 rounded w-64" />
                                </div>
                            ) : (
                                <div className="animate-pulse space-y-6">
                                    {[1, 2, 3].map(i => (
                                        <div key={i} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8">
                                            <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-1/4 mb-4" />
                                            <div className="h-6 bg-slate-200 dark:bg-slate-800 rounded w-3/4 mb-6" />
                                            <div className="space-y-3">
                                                <div className="h-12 bg-slate-100 dark:bg-slate-800/50 rounded-xl w-full" />
                                                <div className="h-12 bg-slate-100 dark:bg-slate-800/50 rounded-xl w-full" />
                                                <div className="h-12 bg-slate-100 dark:bg-slate-800/50 rounded-xl w-full" />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )
                        )}
                        
                        {/* Clean Canvas Stage Fallback */}
                        {!isGenerating && questions.length === 0 && (!artifactCtx?.activeArtifact || artifactCtx.activeArtifact.trim().length === 0) && (
                            <div className="flex flex-col items-center justify-center p-12 bg-white border border-slate-200 rounded-2xl text-center shadow-sm">
                                <h3 className="text-xl font-bold text-slate-800 mb-2">
                                    {assignmentMode === 'gamified' ? 'No Simulation Rendered Yet' : 'No Questions Rendered Yet'}
                                </h3>
                                <p className="text-sm text-slate-500 mb-6 max-w-md mx-auto">
                                    {assignmentMode === 'gamified' 
                                        ? 'Copilot generated an initial response. Click below to retry generating the interactive game.'
                                        : 'Copilot generated a conversational note. Click below to add your first question or prompt Copilot to generate structured questions.'}
                                </p>
                                <div className="flex justify-center gap-4">
                                    {assignmentMode !== 'gamified' && (
                                        <button 
                                            onClick={() => {
                                                const newId = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : Math.random().toString(36).substr(2, 9);
                                                setQuestions([{
                                                    id: newId,
                                                    type: 'multiple_choice',
                                                    questionText: '',
                                                    rubricCriteria: '',
                                                    options: ['', '', '', ''],
                                                    correctOptionIndex: 0
                                                } as any]);
                                                setCurrentQuestionIndex(0);
                                                setEditingQuestionId(newId);
                                            }}
                                            className="px-5 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-medium hover:bg-slate-50 transition-colors"
                                        >
                                            + Add Question Manually
                                        </button>
                                    )}
                                    <button 
                                        onClick={() => window.location.reload()}
                                        className="px-5 py-2.5 rounded-xl bg-teal-50 text-teal-700 font-medium hover:bg-teal-100 transition-colors"
                                    >
                                        ⚡ Retry Auto-Generation
                                    </button>
                                </div>
                            </div>
                        )}
                        
                        {(() => {
                            if (assignmentMode === 'gamified' && questions.length === 0) return null;
                            const activeIndex = Math.min(currentQuestionIndex, questions.length - 1);
                            const q = questions[activeIndex];
                            if (!q) return null;
                            const i = activeIndex;

                             return (
                              <div key={q.id} className={`group bg-white border ${activeQuestionId === q.id ? 'border-teal-500 ring-4 ring-teal-500/10' : 'border-slate-200'} rounded-2xl shadow-sm p-6 sm:p-8 transition-all hover:shadow-md relative overflow-hidden`}>
                                 {(isMutatingQuestionId === q.id || isMutatingQuestionId === 'all') && (
                                     <div className="absolute inset-0 bg-teal-50/50 backdrop-blur-[1px] animate-pulse border-2 border-teal-400 z-10 flex items-center justify-center transition-all rounded-2xl">
                                         <div className="flex flex-col items-center gap-3">
                                             <div className="w-10 h-10 rounded-full bg-teal-100 flex items-center justify-center shadow-sm border border-teal-200">
                                                 <Sparkles className="w-5 h-5 text-teal-600" />
                                             </div>
                                             <span className="text-xs font-bold text-teal-700 tracking-wide uppercase">Refining...</span>
                                         </div>
                                     </div>
                                 )}
                                 <div className="flex items-start gap-4">
                                     <div className="flex-1 space-y-5">
                                         <div className="flex flex-col gap-2 mb-2">
                                             <div className="flex items-center justify-between">
                                                 <div className="flex items-center gap-3">
                                                     <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">Question {i + 1} of {questions.length}</span>
                                                     <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-500 tracking-wider">Level 1</span>
                                                     <span className="px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-800 text-[10px] font-bold text-amber-600 tracking-wider">+10 XP</span>
                                                 </div>
                                                 <div className="flex items-center gap-4">
                                                     <span className="text-xs font-bold text-slate-400">{Math.round(((i + 1) / questions.length) * 100)}%</span>
                                                     <button 
                                                         onClick={() => setEditingQuestionId(prev => prev === q.id ? null : q.id)}
                                                         className={`p-1.5 rounded-lg transition-colors ${editingQuestionId === q.id ? 'bg-teal-50 text-teal-600' : 'text-slate-300 hover:text-teal-600 hover:bg-slate-50'}`}
                                                         title={editingQuestionId === q.id ? "Done Editing" : "Edit Question"}
                                                     >
                                                         <Pencil size={14} />
                                                     </button>
                                                 </div>
                                             </div>
                                             <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                                                 <div 
                                                     className="h-full bg-teal-500 rounded-full transition-all duration-500"
                                                     style={{ width: `${((i + 1) / questions.length) * 100}%` }}
                                                 />
                                             </div>
                                         </div>

                                         {editingQuestionId === q.id ? (
                                           <div className="space-y-5 animate-in fade-in duration-200">
                                             <TextareaAutosize
                                             value={q.questionText}
                                             onChange={(e) => handleQuestionChange(q.id, 'questionText', e.target.value)}
                                             onFocus={() => setActiveQuestionId(q.id)}
                                             onBlur={() => {
                                                 // Small delay to allow clicking copilot buttons before losing focus state
                                                 setTimeout(() => {
                                                     setActiveQuestionId(curr => curr === q.id ? null : curr);
                                                 }, 200);
                                             }}
                                             className="w-full text-2xl font-bold text-slate-800 dark:text-slate-100 bg-transparent border-none focus:outline-none focus:ring-0 p-0 resize-none"
                                             minRows={q.type === 'multiple_choice' ? 2 : 4}
                                             placeholder="Enter your question here..."
                                         />
                                         
                                         {q.type === 'multiple_choice' ? (
                                             <div className="mt-5 space-y-4">
                                                 {/* Editable option rows — authoring mode styled inputs */}
                                                 <div role="radiogroup" aria-label="Answer choices edit mode">
                                                     {(q.options || ['', '', '', '']).map((opt, optIdx) => {
                                                         const isCorrect = q.correctOptionIndex === optIdx;
                                                         const optString = typeof opt === 'string' ? opt : (opt && typeof opt === 'object' ? ((opt as any).text || (opt as any).label || (opt as any).value || '') : String(opt || ''));
                                                         return (
                                                             <div 
                                                                 key={optIdx} 
                                                                 className={`group flex items-center gap-3 mb-3 border border-slate-200 rounded-xl p-4 transition-colors ${
                                                                     isCorrect
                                                                         ? 'border-teal-500 bg-teal-50/50 dark:bg-teal-950/20'
                                                                         : 'bg-white dark:bg-zinc-900 hover:border-teal-500'
                                                                 }`}
                                                             >
                                                                 <button
                                                                     type="button"
                                                                     onClick={() => handleQuestionChange(q.id, 'correctOptionIndex', optIdx)}
                                                                     className={`w-5 h-5 rounded-full shrink-0 flex items-center justify-center transition-colors ${
                                                                         isCorrect
                                                                             ? 'bg-teal-500 border-2 border-teal-500'
                                                                             : 'border-2 border-slate-300 dark:border-zinc-700 group-hover:border-teal-500'
                                                                     }`}
                                                                 >
                                                                     {isCorrect && <div className="w-2 h-2 rounded-full bg-white" />}
                                                                 </button>
                                                                 <div className="flex-1 flex items-center gap-3">
                                                                     <input
                                                                         type="text"
                                                                         value={optString}
                                                                         onChange={(e) => {
                                                                             const newOptions = [...(q.options || ['', '', '', ''])];
                                                                             newOptions[optIdx] = e.target.value;
                                                                             handleQuestionChange(q.id, 'options', newOptions);
                                                                         }}
                                                                         onFocus={() => setActiveQuestionId(q.id)}
                                                                         onBlur={() => {
                                                                             setTimeout(() => setActiveQuestionId(curr => curr === q.id ? null : curr), 200);
                                                                         }}
                                                                         placeholder={`Option ${String.fromCharCode(65 + optIdx)}`}
                                                                         className="w-full bg-transparent border-none focus:outline-none focus:ring-0 p-0 text-slate-800 dark:text-zinc-150 font-medium placeholder:text-slate-300 text-sm leading-relaxed"
                                                                     />
                                                                 </div>
                                                             </div>
                                                         );
                                                     })}
                                                 </div>

                                                 {/* LibraryMCQ — hint authoring with teal teacher accent */}
                                                 <LibraryMCQ
                                                     question=""
                                                     options={[]}
                                                     onSelect={() => {}}
                                                     selectedIndex={null}
                                                     role="teacher"
                                                     isAuthoring={true}
                                                     hint={q.hint || ''}
                                                     onHintChange={(val) => handleQuestionChange(q.id, 'hint', val)}
                                                     onGenerateHint={() => {
                                                         setInput(`Generate a concise Socratic hint for: "${q.questionText}"`);
                                                         setActiveQuestionId(q.id);
                                                     }}
                                                     borderless={true}
                                                     className=""
                                                 />

                                                 {/* Correct Answer badge */}
                                                 <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-4 mt-4 flex items-center gap-2 text-emerald-700 font-medium text-sm">
                                                     <CheckCircle2 className="text-emerald-600" size={16}/>
                                                     <span>
                                                         Correct Answer: {
                                                             q.options && q.options[q.correctOptionIndex ?? 0] !== undefined
                                                                 ? (typeof q.options[q.correctOptionIndex ?? 0] === 'string'
                                                                     ? q.options[q.correctOptionIndex ?? 0]
                                                                     : ((q.options[q.correctOptionIndex ?? 0] as any)?.text || (q.options[q.correctOptionIndex ?? 0] as any)?.label || (q.options[q.correctOptionIndex ?? 0] as any)?.value || ''))
                                                                 : (q.correctAnswer || '')
                                                         }
                                                     </span>
                                                 </div>
                                             </div>
                                        ) : (
                                            <div 
                                                className="mt-4 p-4 rounded-lg bg-slate-50 border border-slate-100 cursor-pointer"
                                                onClick={() => setActiveQuestionId(q.id)}
                                            >
                                                <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Model Response / Key</h4>
                                                <div className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                                                    {(q.rubric || q.rubricCriteria || '').replace(/\*\*/g, '').trim()}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                 ) : (
                                   <div className="animate-in fade-in duration-200 mt-2">
                                       {q.type === 'multiple_choice' ? (
                                           <div>
                                               <LibraryMCQ
                                                   question={q.questionText}
                                                   options={q.options || []}
                                                   onSelect={() => {}}
                                                   selectedIndex={q.correctOptionIndex}
                                                   role="teacher"
                                                   status="idle"
                                                   isAuthoring={false}
                                                   hint={q.hint || ''}
                                                   borderless={true}
                                                   className=""
                                               />
                                               <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-4 mt-4 flex items-center gap-2 text-emerald-700 font-medium text-sm">
                                                   <CheckCircle2 className="text-emerald-600" size={16}/>
                                                   <span>
                                                       Correct Answer: {
                                                           q.options && q.options[q.correctOptionIndex ?? 0] !== undefined
                                                               ? (typeof q.options[q.correctOptionIndex ?? 0] === 'string'
                                                                   ? q.options[q.correctOptionIndex ?? 0]
                                                                   : ((q.options[q.correctOptionIndex ?? 0] as any)?.text || (q.options[q.correctOptionIndex ?? 0] as any)?.label || (q.options[q.correctOptionIndex ?? 0] as any)?.value || ''))
                                                               : (q.correctAnswer || '')
                                                       }
                                                   </span>
                                               </div>
                                           </div>
                                       ) : (
                                           <div>
                                               <p className="text-2xl font-bold text-slate-800 leading-relaxed mb-6">
                                                   {q.questionText}
                                               </p>
                                               <div className="mt-4 p-4 rounded-lg bg-slate-50 border border-slate-100">
                                                   <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Model Response / Key</h4>
                                                   <div className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                                                       {(q.rubric || q.rubricCriteria || '').replace(/\*\*/g, '').trim()}
                                                   </div>
                                               </div>
                                           </div>
                                       )}
                                   </div>
                                 )}
                                    </div>
                                </div>
                            </div>
                            );
                        })()}
                        
                        {assignmentMode !== 'gamified' && questions.length > 0 && (
                            <>
                                <div className="flex items-center justify-between mt-6">
                                    <button
                                        onClick={() => setCurrentQuestionIndex(Math.max(0, currentQuestionIndex - 1))}
                                        disabled={currentQuestionIndex === 0}
                                        className="px-4 py-2 rounded-xl border border-slate-200 dark:border-zinc-800 text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        Previous
                                    </button>
                                    <button
                                        onClick={() => setCurrentQuestionIndex(Math.min(questions.length - 1, currentQuestionIndex + 1))}
                                        disabled={currentQuestionIndex >= questions.length - 1}
                                        className="px-4 py-2 rounded-xl border border-slate-200 dark:border-zinc-800 text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        Next
                                    </button>
                                </div>
                                
                                <button 
                                    onClick={() => {
                                        const newId = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : Math.random().toString(36).substr(2, 9);
                                        setQuestions(prev => [
                                            ...prev, 
                                            {
                                                id: newId,
                                                type: 'multiple_choice',
                                                questionText: '',
                                                rubricCriteria: '',
                                                options: ['', '', '', ''],
                                                correctOptionIndex: 0
                                            }
                                        ]);
                                        setCurrentQuestionIndex(questions.length);
                                        setEditingQuestionId(newId);
                                    }}
                                    className="w-full py-4 border-2 border-dashed border-slate-200 rounded-2xl text-sm font-semibold text-slate-400 hover:text-teal-600 hover:border-teal-200 hover:bg-teal-50/50 transition-colors flex items-center justify-center gap-2">
                                    <Type size={16} />
                                    Add another question
                                </button>
                            </>
                        )}

                        {/* ML Feedback Widget */}
                        <div className="flex items-center gap-4 mt-6 p-4 bg-gray-50 rounded-xl border border-gray-100">
                          <span className="text-sm text-gray-500 font-medium">How did Elora do?</span>
                          <button 
                            onClick={() => submitFeedback(1)}
                            disabled={feedbackGiven !== null}
                            className={`p-2 rounded-lg transition-colors ${feedbackGiven === 1 ? 'bg-teal-100 text-teal-700' : 'hover:bg-gray-200 text-gray-400'}`}
                          >
                            <ThumbsUp className="w-5 h-5"/>
                          </button>
                          <button 
                            onClick={() => submitFeedback(-1)}
                            disabled={feedbackGiven !== null}
                            className={`p-2 rounded-lg transition-colors ${feedbackGiven === -1 ? 'bg-red-100 text-red-700' : 'hover:bg-gray-200 text-gray-400'}`}
                          >
                            <ThumbsDown className="w-5 h-5"/>
                          </button>
                        </div>
                    </div>
                </div>
            </div>

            {/* Right: Copilot Panel */}
            {isCopilotOpen && (
                <div className="w-[400px] border-l border-slate-200/60 bg-white/80 backdrop-blur-xl flex flex-col shrink-0 shadow-[-4px_0_24px_rgba(0,0,0,0.02)] z-20">
                    <div className={`h-16 border-b border-slate-100 flex items-center justify-between px-5 shrink-0 bg-gradient-to-r ${theme.bgGradient} to-transparent`}>
                        <div className="flex items-center gap-2.5">
                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center shadow-sm ${theme.aiBubbleIconBg}`}>
                                <Sparkles className={`w-4 h-4 ${theme.icons}`} />
                            </div>
                            <div>
                                <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100 leading-tight">ELORA Copilot</h3>
                                <p className={`text-[10px] font-semibold uppercase tracking-wider ${theme.headerText}`}>
                                    {assignmentMode === 'gamified' ? 'Assignment & Game Editor' : 'Assignment Studio'}
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => setIsCopilotOpen(false)}
                            aria-label="Close Copilot"
                            title="Close Copilot"
                            className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                        >
                            <X size={16} />
                        </button>
                    </div>

                    <div className="flex-1 overflow-y-auto p-5 space-y-4">
                        {/* Generation Active Status (appears only while generation is genuinely running) */}
                        {isGenerating && (
                            <div className="flex gap-3 items-start animate-in fade-in duration-200">
                                <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-1 shadow-sm p-1 ${theme.aiBubbleIconBg}`}>
                                    <Sparkles className={`w-4 h-4 ${theme.icons} animate-spin`} />
                                </div>
                                <div className="flex flex-col gap-1 max-w-[85%]">
                                    <div className={`rounded-2xl p-4 shadow-sm border ${theme.aiBubble} rounded-bl-sm flex flex-col gap-1`}>
                                        <p className="text-sm font-bold text-slate-800">
                                            {assignmentMode === 'gamified'
                                                ? '🎮 Designing your learning game...'
                                                : '⚡ Generating custom assignment & simulation...'}
                                        </p>
                                        <p className="text-xs text-slate-500 leading-relaxed">
                                            {assignmentMode === 'gamified'
                                                ? 'Synthesizing educational mechanics and interactive canvas...'
                                                : 'Creating assessment questions, rubrics, and interactive preview...'}
                                        </p>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Empty/Intro State: Capabilities & Guidance */}
                        {messages.length === 0 && !isGenerating && (
                            <div className="flex flex-col items-center text-center p-4 bg-gradient-to-b from-teal-50/50 to-transparent border border-teal-100/60 rounded-2xl animate-in fade-in duration-200">
                                <div className={`w-10 h-10 rounded-xl flex items-center justify-center mb-2.5 shadow-sm ${theme.aiBubbleIconBg}`}>
                                    <Sparkles className={`w-5 h-5 ${theme.icons}`} />
                                </div>
                                <h4 className="text-sm font-bold text-slate-800 mb-1">Ask ELORA to improve this assignment</h4>
                                <p className="text-xs text-slate-500 mb-3 max-w-[280px] leading-relaxed">
                                    Improve this assignment or adjust the interactive experience.
                                </p>
                                <div className="w-full text-left bg-white/90 backdrop-blur-sm border border-slate-200/80 rounded-xl p-3 shadow-xs space-y-1.5 text-xs text-slate-600">
                                    <div className="font-semibold text-slate-700 text-[11px] uppercase tracking-wider">You can ask me to:</div>
                                    <ul className="space-y-1 text-[11px] text-slate-600 leading-snug">
                                        <li className="flex items-start gap-1.5">
                                            <span className="text-teal-500 font-bold">•</span>
                                            <span>simplify or increase difficulty</span>
                                        </li>
                                        <li className="flex items-start gap-1.5">
                                            <span className="text-teal-500 font-bold">•</span>
                                            <span>improve questions or explanations</span>
                                        </li>
                                        <li className="flex items-start gap-1.5">
                                            <span className="text-teal-500 font-bold">•</span>
                                            <span>change the learning focus</span>
                                        </li>
                                        <li className="flex items-start gap-1.5">
                                            <span className="text-teal-500 font-bold">•</span>
                                            <span>adjust the game mechanics</span>
                                        </li>
                                        <li className="flex items-start gap-1.5">
                                            <span className="text-teal-500 font-bold">•</span>
                                            <span>change scoring, feedback, timing, or rules</span>
                                        </li>
                                        <li className="flex items-start gap-1.5">
                                            <span className="text-teal-500 font-bold">•</span>
                                            <span>make the interactive experience simpler or more challenging</span>
                                        </li>
                                    </ul>
                                </div>
                            </div>
                        )}

                        {/* Conversational Message Stream */}
                        {messages.map((m, i) => {
                            if (m.role === 'assistant' && (!m.content || m.content.trim() === '')) return null;
                            return (
                                <div key={i} className={`flex gap-3 ${m.role === 'user' ? 'flex-row-reverse justify-start' : 'flex-row justify-start'}`}>
                                    {m.role === 'assistant' && (
                                        <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-1 shadow-sm p-1 ${theme.aiBubbleIconBg}`}>
                                            <Sparkles className={`w-5 h-5 ${theme.icons}`} />
                                        </div>
                                    )}
                                    <div className={`flex flex-col gap-2 max-w-[85%] ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                                        <div className={`rounded-2xl p-4 shadow-sm w-full border ${
                                            m.role === 'user' 
                                            ? `${theme.userBubble} rounded-br-sm border-transparent` 
                                            : `${theme.aiBubble} rounded-bl-sm`
                                        }`}>
                                            {m.gameUpdated && (
                                                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-teal-700 dark:text-teal-400 bg-teal-50 dark:bg-teal-950/40 border border-teal-200/80 dark:border-teal-800/60 px-2.5 py-1 rounded-lg w-fit shadow-xs mb-2">
                                                    <CheckCircle2 size={13} className="text-teal-600 dark:text-teal-400" />
                                                    <span>✓ Interactive game updated</span>
                                                </div>
                                            )}
                                            {m.role === 'user' ? (
                                                <p className="text-sm leading-relaxed whitespace-pre-wrap">{m.content}</p>
                                            ) : (
                                                <div className="text-sm leading-relaxed">
                                                    <ReactMarkdown
                                                        remarkPlugins={[remarkGfm]}
                                                        components={{
                                                            p: ({ children }) => <p className="text-sm leading-relaxed mb-2 last:mb-0 text-slate-700 dark:text-slate-200">{children}</p>,
                                                            strong: ({ children }) => <strong className="font-bold text-slate-900 dark:text-white">{children}</strong>,
                                                            em: ({ children }) => <em className="italic">{children}</em>,
                                                            ul: ({ children }) => <ul className="list-disc list-outside pl-4 space-y-1 text-sm text-slate-700 dark:text-slate-200 mb-2">{children}</ul>,
                                                            ol: ({ children }) => <ol className="list-decimal list-outside pl-4 space-y-1 text-sm text-slate-700 dark:text-slate-200 mb-2">{children}</ol>,
                                                            li: ({ children }) => <li className="text-sm leading-snug">{children}</li>,
                                                            h1: ({ children }) => <h4 className="font-bold text-sm text-slate-900 dark:text-white mt-2 mb-1 first:mt-0">{children}</h4>,
                                                            h2: ({ children }) => <h4 className="font-bold text-sm text-slate-900 dark:text-white mt-2 mb-1 first:mt-0">{children}</h4>,
                                                            h3: ({ children }) => <h5 className="font-bold text-xs uppercase tracking-wider text-slate-800 dark:text-slate-200 mt-2 mb-1 first:mt-0">{children}</h5>,
                                                            code: ({ children }) => <code className="bg-slate-200/70 dark:bg-slate-800 text-teal-800 dark:text-teal-300 px-1.5 py-0.5 rounded text-xs font-mono">{children}</code>,
                                                        }}
                                                    >
                                                        {m.content}
                                                    </ReactMarkdown>
                                                </div>
                                            )}
                                        </div>
                                    
                                        {m.options && m.options.length > 0 && (
                                            <div className="flex flex-wrap gap-2 mt-1 px-1 justify-center">
                                                {m.options.map((opt, idx) => (
                                                    <button 
                                                        key={idx}
                                                        onClick={() => setInput(opt)}
                                                        className={`text-xs font-medium px-3 py-1.5 rounded-full border transition-colors shadow-sm cursor-pointer ${theme.option}`}
                                                    >
                                                        {opt}
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                        {isTyping && (
                            <div className="flex justify-start">
                                <div className={`border rounded-2xl rounded-bl-sm p-4 flex gap-1 items-center ${theme.aiBubble}`}>
                                    <div className={`w-1.5 h-1.5 rounded-full animate-bounce ${theme.dot}`}></div>
                                    <div className={`w-1.5 h-1.5 rounded-full animate-bounce ${theme.dot}`} style={{ animationDelay: '0.15s' }}></div>
                                    <div className={`w-1.5 h-1.5 rounded-full animate-bounce ${theme.dot}`} style={{ animationDelay: '0.3s' }}></div>
                                </div>
                            </div>
                        )}
                        <div ref={messagesEndRef} />
                    </div>

                    {activeQuestionId && (
                        <div className={`px-5 py-2.5 border-t text-xs font-semibold flex items-center gap-2 shrink-0 ${theme.targetBg}`}>
                            <Sparkles size={14} className={theme.icons} />
                            <span>Targeting Question {questions.findIndex(q => q.id === activeQuestionId) + 1}</span>
                        </div>
                    )}
                    
                    <div className="p-4 bg-white border-t border-slate-100 shrink-0">
                        <form onSubmit={handleCopilotSubmit} className={`relative flex flex-col bg-slate-50 border border-slate-200 rounded-2xl p-4 transition-all shadow-inner focus-within:border-teal-600 focus-within:ring-1 focus-within:ring-teal-600`}>
                            <div className="flex flex-col gap-2">
                                <input 
                                    type="text" 
                                    value={title}
                                    onChange={(e) => setTitle(e.target.value)}
                                    className="w-full text-sm font-bold text-slate-800 bg-transparent border-none focus:outline-none focus:ring-0 p-0 placeholder:text-slate-400 transition-colors" 
                                    placeholder="Assignment Title (e.g., Past & Present Tense)" 
                                />
                                <textarea 
                                    value={description}
                                    onChange={(e) => setDescription(e.target.value)}
                                    className="w-full text-xs text-slate-600 bg-transparent border-none focus:outline-none focus:ring-0 p-0 placeholder:text-slate-400 transition-colors resize-none" 
                                    placeholder="Mission Briefing / Bio (Optional)" 
                                    rows={2} 
                                />
                            </div>
                            
                            <div className="h-px w-full bg-slate-100 my-4" />
                            
                            <div className="relative flex items-end gap-2">
                                <textarea
                                    value={input}
                                    onChange={(e) => setInput(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' && !e.shiftKey) {
                                            e.preventDefault();
                                            handleCopilotSubmit(e);
                                        }
                                    }}
                                    placeholder="Ask Elora to tweak this assignment..."
                                    className="w-full bg-white border border-teal-500 rounded-3xl focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600 resize-none text-sm px-4 py-2.5 text-slate-700 placeholder:text-slate-400 max-h-32 min-h-[44px]"
                                    rows={1}
                                />
                                <button
                                    type="submit"
                                    disabled={!input.trim() || isTyping}
                                    className={`shrink-0 w-9 h-9 rounded-xl flex items-center justify-center text-white transition-colors shadow-sm mb-0.5 mr-0.5 ${theme.accent}`}
                                >
                                    <Send size={14} className="ml-0.5" />
                                </button>
                            </div>
                        </form>
                        <div className="mt-3 flex flex-wrap gap-1.5">
                            {(activeQuestionId 
                                ? ['✨ Add Singapore Context', '🎲 Make MCQ', 'Simplify Language']
                                : assignmentMode === 'gamified'
                                    ? [
                                        'Make the game harder',
                                        'Add lives',
                                        'Change scoring',
                                        'Change the game mechanic',
                                        'Simplify gameplay',
                                        'Change scoring system',
                                        'Add a timer',
                                        'Make wrong answers less punishing',
                                        'Turn this into a sorting game',
                                        'Change interaction to drag and drop',
                                        'Improve feedback after mistakes'
                                      ]
                                    : [
                                        'Make this easier',
                                        'Add more challenge',
                                        'Improve the explanation',
                                        'Add hints',
                                        'Make questions harder',
                                        'Simplify explanations',
                                        'Add real-world examples',
                                        'Focus on core concepts',
                                        'Add Socratic hints'
                                      ]
                            ).map(chip => (
                                <button
                                    key={chip}
                                    type="button"
                                    onClick={(e) => {
                                        e.preventDefault();
                                        setInput(chip);
                                    }}
                                    className="text-[10px] font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 px-2.5 py-1 rounded-full transition-colors border border-slate-200/60 cursor-pointer"
                                >
                                    {chip}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

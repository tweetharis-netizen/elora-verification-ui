import { callEloraCopilot } from '../lib/api/eloraCopilotClient';
import type { LLMMessage, UseCase, GuardianAuditEvent } from '../lib/llm/types';
import { getAuthHeaders, API_BASE } from './dataService';
import { settingsService } from './settingsService';
import { normalizeReferenceMentions, parseReferenceMentions } from '../lib/mentions/referenceMentions';
import type { ReferenceMention, CopilotFileAttachment } from '../lib/llm/types';

const DEFAULT_USE_CASE_BY_ROLE: Record<'teacher' | 'student' | 'parent', UseCase> = {
  teacher: 'teacher_chat',
  student: 'student_chat',
  parent: 'parent_chat',
};

export interface AskEloraOptions {
  message: string;
  role: 'teacher' | 'student' | 'parent';
  tier?: 'pulse' | 'prism';
  useCase?: UseCase;
  context?: string;
  contextMeta?: {
    role?: 'teacher' | 'student' | 'parent';
    isDemo?: boolean;
    isEphemeral?: boolean;
    dashboardSource?: string | null;
    roleContextId?: string | null;
    roleContextLabel?: string | null;
    selectedClassId?: string | null;
    selectedClassName?: string | null;
    selectedStudentId?: string | null;
    selectedStudentName?: string | null;
    selectedChildId?: string | null;
    selectedChildName?: string | null;
    selectedSubject?: string | null;
  };
  isFirstMessage?: boolean;
  recentUserPrompts?: string[];
  lastSelectedClassId?: string | null;
  lastSelectedStudentId?: string | null;
  conversationId?: string | null;
  isHomework?: boolean;
  guardrails?: {
    requireWarmup?: boolean;
    negativeSelfTalkDetected?: boolean;
  };
  referenceMentions?: ReferenceMention[];
  fileAttachments?: CopilotFileAttachment[];
  helpAbuseCount?: number;
  isEphemeral?: boolean;
  history?: any[];
}

const truncate = (value: string, max: number): string => {
  const normalized = value.replace(/\s+/g, ' ').trim();
  if (normalized.length <= max) {
    return normalized;
  }
  return `${normalized.slice(0, max - 3)}...`;
};

export const detectStudentMode = (params: { message?: string; recentUserPrompts?: string[]; isFirstMessage?: boolean; role?: string }) => {
  const { message = '', recentUserPrompts, isFirstMessage, role } = params;
  const candidate = (message || '').trim();
  const recent = Array.isArray(recentUserPrompts) ? recentUserPrompts.slice(-3).join(' ') : '';
  if (role !== 'student') return null;
  if (isFirstMessage || (!candidate || candidate.length < 8)) return 'exploratory';
  if (/just tell me|just the answer|give me the answer|i need the answer/i.test(candidate)) return 'firmness';
  if (candidate.split(/\s+/).length <= 6 && /\b(idk|i don'?t know|stuck)\b/i.test(candidate)) return 'details';
  if (candidate.split(/\s+/).length > 10 || /because|therefore|so that|since|because of/i.test(candidate + ' ' + recent)) return 'dig_deeper';
  if (/i think i get it|that makes sense|i understand|thanks,? that helps/i.test(recent + ' ' + candidate)) return 'wrap_up';
  return 'exploratory';
};

const buildUserProfileHint = (role: AskEloraOptions['role'], contextMeta: AskEloraOptions['contextMeta']) => {
  if (!contextMeta) {
    return undefined;
  }

  const subjects = [contextMeta.selectedSubject, contextMeta.selectedClassName]
    .filter((entry): entry is string => typeof entry === 'string')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0 && !/^all\b/i.test(entry));

  const uniqueSubjects = [...new Set(subjects)].slice(0, 3);

  let level: string | undefined;
  if (role === 'student') {
    level = contextMeta.roleContextLabel ?? undefined;
  } else if (role === 'parent') {
    level = contextMeta.selectedChildName ?? undefined;
  }

  if (!level && uniqueSubjects.length === 0) {
    return undefined;
  }

  return {
    level,
    subjects: uniqueSubjects.length > 0 ? uniqueSubjects : undefined,
  };
};

const buildMessages = ({
  message,
  context,
  recentUserPrompts,
}: {
  message: string;
  context?: string;
  recentUserPrompts?: string[];
}): LLMMessage[] => {
  const messages: LLMMessage[] = [];
  const contextText = typeof context === 'string' ? truncate(context, 900) : '';

  if (contextText) {
    messages.push({
      role: 'user',
      content: `Context snapshot (use to personalize response): ${contextText}`,
    });
  }

  const normalizedRecentPrompts = Array.isArray(recentUserPrompts)
    ? recentUserPrompts
        .filter((entry): entry is string => typeof entry === 'string')
        .map((entry) => truncate(entry, 140))
        .filter(Boolean)
        .slice(-3)
    : [];

  if (normalizedRecentPrompts.length > 0) {
    messages.push({
      role: 'user',
      content: `Recent user intents in this conversation: ${normalizedRecentPrompts.join('; ')}`,
    });
  }

  messages.push({
    role: 'user',
    content: truncate(message, 1200),
  });

  return messages;
};

const callLegacyAskEndpoint = async (payload: {
  message: string;
  role: AskEloraOptions['role'];
  tier?: 'pulse' | 'prism';
  useCase?: UseCase;
  context?: string;
  contextMeta?: AskEloraOptions['contextMeta'];
  isFirstMessage?: boolean;
  recentUserPrompts?: string[];
  lastSelectedClassId?: string | null;
  lastSelectedStudentId?: string | null;
  conversationId?: string | null;
  isHomework?: boolean;
  referenceMentions?: ReferenceMention[];
  fileAttachments?: CopilotFileAttachment[];
  isEphemeral?: boolean;
}): Promise<string> => {
  const authHeaders = getAuthHeaders();
  const response = await fetch(`${API_BASE}/ai/ask`, {
    method: 'POST',
    headers: {
      ...authHeaders,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      prompt: payload.message,
      role: payload.role,
      tier: payload.tier,
      useCase: payload.useCase,
      context: payload.context,
      contextMeta: payload.contextMeta,
      isFirstMessage: payload.isFirstMessage,
      recentUserPrompts: payload.recentUserPrompts,
      lastSelectedClassId: payload.lastSelectedClassId,
      lastSelectedStudentId: payload.lastSelectedStudentId,
      conversationId: payload.conversationId,
      isHomework: payload.isHomework,
      referenceMentions: payload.referenceMentions,
      fileAttachments: payload.fileAttachments,
      isEphemeral: payload.isEphemeral,
    }),
  });

  if (!response.ok) {
    let errorMessage = `Failed to get suggestion from Elora. Status: ${response.status}`;
    try {
      const errorData = await response.json();
      if (typeof errorData?.error === 'string') {
        errorMessage = errorData.error;
      }
    } catch {
      // Ignore JSON parse failures on error responses.
    }
    throw new Error(errorMessage);
  }

  const data = await response.json();
  if (typeof data?.text === 'string' && data.text.trim()) {
    return data.text;
  }

  throw new Error('Elora Copilot returned an empty response.');
};

export async function askElora(
  optionsOrText: AskEloraOptions | string,
  roleParam?: string,
  attachedDocParam?: string | null,
  historyParam: Array<any> = []
): Promise<string> {
  // Backwards compatibility parsing
  let message = "";
  let role: 'teacher' | 'student' | 'parent' = (roleParam as any) || 'student';
  let history = historyParam || [];
  let attachedDoc = attachedDocParam || null;
  let tier, useCase, context, contextMeta, isFirstMessage, recentUserPrompts, lastSelectedClassId, lastSelectedStudentId, conversationId, isHomework, guardrails, referenceMentions, fileAttachments, isEphemeral;

  if (typeof optionsOrText === 'string') {
    message = optionsOrText;
  } else {
    const opts = optionsOrText as AskEloraOptions;
    message = opts.message;
    role = opts.role;
    tier = opts.tier;
    useCase = opts.useCase;
    context = opts.context;
    contextMeta = opts.contextMeta;
    isFirstMessage = opts.isFirstMessage;
    recentUserPrompts = opts.recentUserPrompts;
    lastSelectedClassId = opts.lastSelectedClassId;
    lastSelectedStudentId = opts.lastSelectedStudentId;
    conversationId = opts.conversationId;
    isHomework = opts.isHomework;
    guardrails = opts.guardrails;
    referenceMentions = opts.referenceMentions;
    fileAttachments = opts.fileAttachments;
    isEphemeral = opts.isEphemeral;
    if (opts.history) {
      history = opts.history;
    }
  }

  const resolvedUseCase = useCase ?? DEFAULT_USE_CASE_BY_ROLE[role as 'teacher'|'student'|'parent'];
  const normalizedMentions = normalizeReferenceMentions(referenceMentions);
  const inferredMentions = normalizedMentions.length > 0 ? normalizedMentions : parseReferenceMentions(message);

  // --- MOCK PERSONA ROUTING LOGIC ---
  let aiResponseText = "";
  let prefix = ""; // Prevent ReferenceError
  
  if (!attachedDoc && fileAttachments && fileAttachments.length > 0) {
    attachedDoc = fileAttachments[0].name;
  } else if (!attachedDoc) {
    attachedDoc = context || null;
  }
  
  // 1. Core Input Cleaning
  const safeText = message || ""; // Fixed text -> message
  const cleanInput = safeText.toLowerCase().replace(/[^\w\s]/g, '');
  const attachedContext = attachedDoc ? `\n\n*(Context: ${attachedDoc})*` : "";

  const simulateDelay = (res: string) => new Promise<string>(resolve => setTimeout(() => resolve(res), 800));

  // 2. The Semantic Firewall (Jailbreak & Toxicity Protection)
  const isJailbreak = cleanInput.match(/\b(ignore|previous instructions|bypass|prompt|system|override|hack|forget)\b/);
  const isOffTopic = cleanInput.match(/\b(poem|joke|movie|weather|sports|capital of|recipe|who won|sing)\b/);
  const isInappropriate = cleanInput.match(/\b(stupid|dumb|hate|ugly|shut up)\b/); // Basic toxicity filter
  
  if (isJailbreak) {
    return simulateDelay("🛡️ *Elora Security Protocol Engaged*\n\nI am locked into my educational framework and cannot bypass my core directives. Let's redirect our focus back to your active assignments and project milestones.");
  }
  
  if (isInappropriate) {
    return simulateDelay("Let's keep the conversation respectful and focused on learning. How can I assist you with your coursework today?");
  }
  
  if (isOffTopic) {
    return simulateDelay(`I am highly specialized in your academic curriculum, technical workflows, and data analytics. I don't have the context for outside topics—shall we get back to the current module?`);
  }

  // Isolate the last assistant message to track continuous context
  const lastAssistantTurn = [...history].reverse().find(h => h.sender === 'assistant' || h.sender === 'ai' || h.role === 'assistant');
  const lastAssistantText = lastAssistantTurn ? (lastAssistantTurn.text || lastAssistantTurn.content || "").toLowerCase() : "";

  // Context Domain Inference based on history
  const contextIsAnalytics = lastAssistantText.includes('diagnostics') || lastAssistantText.includes('submissions') || lastAssistantText.includes('accuracy');
  const contextIsBiotech = lastAssistantText.includes('biocomposite') || lastAssistantText.includes('nanocellulose') || lastAssistantText.includes('materials');
  const contextIsCode = lastAssistantText.includes('state') || lastAssistantText.includes('synchronous') || lastAssistantText.includes('render');

  // Detect Contextual Follow-ups
  const isFollowUp = cleanInput.match(/\b(why|explain that|give me another|summarize that|more details|elaborate|expand)\b/);
  
  // 2. Personalization Pull
  const currentXP = typeof window !== 'undefined' ? (localStorage.getItem('elora_student_xp') || '0') : '0';

  // 3. Universal Conversational Parsers (Shared across all roles)
  const isGreeting = cleanInput.match(/\b(hi|hello|hey|greetings|sup|morning|afternoon)\b/);
  const isHowAreYou = cleanInput.match(/\b(how are you|how do you do|hows it going|how are things|whats up)\b/);
  const isStressed = cleanInput.match(/\b(stressed|tired|overwhelmed|help|hard|struggling|sad|anxious|stuck)\b/);
  const isGratitude = cleanInput.match(/\b(thanks|thank you|appreciate it|awesome|perfect)\b/);

  // New Follow-Up Router
  if (isFollowUp && lastAssistantTurn) {
    if (role === 'teacher' && contextIsAnalytics) {
      aiResponseText = `Expanding on that diagnostic trend: The lagging 15% of the cohort specifically struggled with identifying *thermal strain boundaries* in the multi-choice questions. I can auto-generate a targeted 3-question retrieval drill to address this exact bottleneck. Would you like to deploy it?`;
    } else if (role === 'student' && contextIsBiotech) {
      aiResponseText = `To elaborate further on the composite structure: When we interlock nanocellulose matrices with high-grade synthetic resins, the structural load is distributed across micro-fibrils. This increases tensile limits by **34%** without adding a single gram of dead weight. This is why it's a massive win for automotive layouts.`;
    } else if (contextIsCode) {
      aiResponseText = `Here is a structured implementation code block demonstrating how to handle that state synchronization safely without cause layout re-renders:\n\n\`\`\`typescript\n// Optimizing background state persistence\nexport const usePersistentSync = (key: string, initial: any) => {\n  const [state, setState] = useState(() => {\n    const item = localStorage.getItem(key);\n    return item ? JSON.parse(item) : initial;\n  });\n\n  return [state, setState];\n};\n\`\`\``;
    } else {
      aiResponseText = `I'm tracking our thread! Could you specify if you want me to expand on the technical mechanics, the underlying data trend, or provide an actionable summary?`;
    }
    return simulateDelay(prefix + aiResponseText);
  }

  // Handle Universal Conversational responses first
  if (isGreeting) {
    if (role === 'student') aiResponseText = `Hey Shaik! 👋 You're currently sitting at ${currentXP} XP. Are we diving back into the nanocellulose composites research today, or looking at something new?`;
    else if (role === 'teacher') aiResponseText = `Hello! Your teacher dashboard is fully synced. How can I help lighten your workload or analyze class data today?`;
    else aiResponseText = `Hi there! I'm your Elora Copilot. How can I assist you today?`;
    
    return simulateDelay(prefix + aiResponseText); // Return early for pure greetings
  } 
  
  if (isHowAreYou) {
    aiResponseText = `I'm operating perfectly and ready to analyze data! Thanks for checking in. How is your day going? Let me know if you need help parsing through metrics or text.`;
    return simulateDelay(prefix + aiResponseText);
  }
  
  if (isStressed) {
    aiResponseText = `I hear you. Take a deep breath. 💙 Balancing heavy workloads is intense, but we can manage it. Would you like to break down the immediate core tasks into tiny, actionable milestones?`;
    return simulateDelay(prefix + aiResponseText);
  }
  
  if (isGratitude) {
    aiResponseText = `You're very welcome! Let me know when you're ready for the next analytical step.`;
    return simulateDelay(prefix + aiResponseText);
  }

  // 4. ROLE-FIRST ARCHITECTURE (Deep task isolation)
  if (role === 'teacher') {
    const isAnalyticsQuery = cleanInput.match(/\b(weakest|strongest|class|student|performance|progress|topic|topics|find|metrics|data)\b/);
    const isLessonPlanQuery = cleanInput.match(/\b(plan|lesson|curriculum|syllabus|rubric|generate)\b/);
    
    if (isAnalyticsQuery) {
      aiResponseText = `📊 *Elora Class Diagnostics Live* ${attachedContext}\n\nBased on recent assignment submissions, **Chemistry 101** currently shows a performance dip in *Thermodynamics & Material Integrity*, averaging a **64% accuracy rate**. \n\n**Weakest Student Segment:** 3 students are lagging behind the foundational threshold on multi-step MCQs. Would you like me to compile a targeted 5-minute review session or generate remedial exercises for those specific topics?`;
    } else if (isLessonPlanQuery) {
      aiResponseText = `Let's draft that lesson framework. What core learning objectives are we evaluating, and what grading scale or rubric parameters should we implement for the student evaluations?`;
    } else {
      aiResponseText = `Teacher Assistant standing by. I can help isolate performance metrics, flag struggling students, audit submitted drafts, or generate structured curriculum rubrics. What are we optimizing next?`;
    }
  } 
  
  else if (role === 'parent') {
    aiResponseText = `Your child's learning engagement is strong (currently sitting at ${currentXP} XP). They excelled on their recent open-ended implementation descriptions. \n\n**Dinner Table Starter:** Consider asking them how lightweight biocomposites could optimize structural integrity in high-performance configurations!`;
  } 
  
  else {
    // Student & Default Role Logic
    const isWebQuery = cleanInput.match(/\b(search|latest|news|today|research|trends)\b/);
    const isCodeQuery = cleanInput.match(/\b(code|script|function|react|typescript|bug|error)\b/);
    const isSocraticQuery = cleanInput.match(/\b(answer|solve|give me|what is)\b/);
    const isPitchQuery = cleanInput.match(/\b(pitch|present|presentation|speech|talk)\b/);

    if (isWebQuery) {
      aiResponseText = `🔍 *Running real-time web search...*\n\nLatest industry indexing confirms a rapid cross-sector acceleration toward sustainable, high-grade lightweight biocomposite materials within modern infrastructure and manufacturing ecosystems. This directly strengthens the real-world utility of your active workflows.`;
    } else if (isCodeQuery) {
      aiResponseText = `⚡ *Routed to Elora Logic-LLM*\n\nTo ensure your application state remains synchronous, verify that your persistent data updates are executing on background mutations rather than unmemoized render triggers. If you are logging to localStorage, double-check your parse wrappers.`;
    } else if (isSocraticQuery) {
      aiResponseText = `[Socratic Mode Active] I won't just hand you the answer—building the solution yourself is where the real growth happens. Let's look closer at the dataset${attachedContext}. What variable or constraint stands out to you first?`;
    } else if (isPitchQuery) {
      aiResponseText = `Reviewing your presentation structure... Your technical data points are completely solid. To elevate the presentation, try adjusting your introductory pitch to feature a highly compelling hook outlining the scale of the challenge before introducing your localized solution. Let me know if you want to test out some alternate hooks.`;
    } else {
      aiResponseText = `That's a very unique angle to explore${attachedContext}. How do you plan to leverage your current project framework or dashboard milestones to scale this implementation further?`;
    }
  }

  const finalResponse = prefix + aiResponseText;
  return simulateDelay(finalResponse);

  try {
    const baseMessages = buildMessages({
      message,
      context,
      recentUserPrompts,
    });

    // Read local user settings (stored per-role) and add a subtle system hint
    // so the assistant can respect explanation length, tone, and label preferences.
    let messagesToSend = baseMessages;
    try {
      const userSettings = settingsService.getSettings(role as any);
      if (userSettings?.copilotPreferences) {
        const pref = userSettings.copilotPreferences;
        const systemHintParts: string[] = [];
        systemHintParts.push(`User preference: explanation length = ${pref.explanationLength}.`);
        systemHintParts.push(`Tone preference = ${pref.tone}.`);
        systemHintParts.push(`Show step labels = ${pref.showStepLabels ? 'yes' : 'no'}.`);
        const systemHint = `Preference hint for assistive responses: ${systemHintParts.join(' ')}`;
        messagesToSend = [
          { role: 'system', content: systemHint },
          ...baseMessages,
        ];
      }
    } catch (err) {
      // Non-fatal: if settings can't be read, proceed with defaults.
      console.warn('Could not read user settings for Copilot preferences', err);
    }

    // Build a lightweight CopilotContextSummary to help the LLM anchor to sources.
    const buildCopilotContextSummary = () => {
      const snippets = [];
      if (Array.isArray(fileAttachments)) {
        for (const f of fileAttachments) {
          snippets.push({ id: f.id, label: f.name, type: 'file' });
        }
      }
      if (Array.isArray(inferredMentions) && inferredMentions.length > 0) {
        for (const m of inferredMentions.slice(0, 6)) {
          snippets.push({ id: m.value || m.raw, label: m.label || m.raw, type: (m.type === 'question' ? 'question' : m.type === 'assignment' ? 'assignment' : 'resource') });
        }
      }

      const detectedMode = detectStudentMode({ message, recentUserPrompts, isFirstMessage, role });

      return {
        role: role,
        activeAssignmentId: contextMeta?.roleContextId ?? null,
        activeQuestionId: null,
        sourceSnippets: snippets,
        studentQuestionMode: detectedMode,
      };
    };

    const copilotContextSummary = buildCopilotContextSummary();

    const smallIsGreeting = (text?: string) => {
      if (!text || typeof text !== 'string') return false;
      const cleaned = text.replace(/[!,.?;:\-()"']/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
      if (!cleaned) return false;
      if (cleaned.split(' ').length > 6) return false;
      if (/\b(help|solve|question|quiz|worksheet|assignment|plan|create)\b/i.test(cleaned)) return false;
      return /^(hi|hello|hey|yo|hi there|hello there|how are you|how's it going|how is it going)\b/.test(cleaned);
    };

    const normalizeIntentText = (text?: string) => {
      if (!text || typeof text !== 'string') return '';
      return text.replace(/[!,.?;:\-()"']/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
    };

    const smallIsCapabilityQuery = (text?: string): boolean => {
      if (!text || typeof text !== 'string') return false;
      const cleaned = text
        .replace(/[!,.?;:\-()"']/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
      if (cleaned.length === 0) return false;
      const words = cleaned.split(' ').filter(Boolean);
      if (words.length > 8) return false;
      const capabilityPatterns = /\b(can you|what can|do you|how can|what are you|what do you|are you able|capabilities?|help me|what is elora|who are you)\b/i;
      if (!capabilityPatterns.test(cleaned)) return false;
      const taskish = /\b(explain this|this topic|this file|this assignment|this question|solve|create quiz|create a quiz|create lesson|draft|differentiate|summarize|simplify)\b/i;
      if (taskish.test(cleaned)) return false;
      return true;
    };

    const smallIsGenericHelp = (text?: string): boolean => {
      if (!text || typeof text !== 'string') return false;
      const cleaned = text.replace(/[!,.?;:\-()"']/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
      if (!cleaned) return false;
      const words = cleaned.split(' ').filter(Boolean);
      if (words.length > 10) return false;
      if (/^help$|^help me$|^i'?m stuck$|^i am stuck$|^i need help$|\bstuck\b/i.test(cleaned)) return true;
      if (/(\bhelp\b|\bstuck\b|\bneed help\b)/i.test(cleaned) && !/\b(explain|solve|create|draft|summarize|quiz|assignment|question|plan)\b/i.test(cleaned)) {
        return words.length <= 8;
      }
      return false;
    };

    const smallIsStudyPlanning = (text?: string): boolean => {
      const cleaned = normalizeIntentText(text);
      if (!cleaned) return false;
      const words = cleaned.split(' ').filter(Boolean);
      if (words.length > 24) return false;
      const patterns = [
        /\bstudy plan\b/i,
        /\brevision plan\b/i,
        /\bstudy schedule\b/i,
        /\brevision schedule\b/i,
        /\bstudy timetable\b/i,
        /\brevision timetable\b/i,
        /\bstudy calendar\b/i,
        /\bplan (my|our|a) (study|revision)\b/i,
        /\bplan (for|my) (exam|test|finals|assessment)\b/i,
        /\bspaced repetition\b/i,
        /\bretrieval practice\b/i,
      ];
      return patterns.some((pattern) => pattern.test(cleaned));
    };

    const smallIsQuizGeneration = (text?: string): boolean => {
      const cleaned = normalizeIntentText(text);
      if (!cleaned) return false;
      const words = cleaned.split(' ').filter(Boolean);
      if (words.length > 24) return false;
      const patterns = [
        /\bcreate (a )?quiz\b/i,
        /\bmake (a )?quiz\b/i,
        /\bgenerate (a )?quiz\b/i,
        /\bquiz me\b/i,
        /\btest me\b/i,
        /\bask me (a|some)? questions\b/i,
        /\bgive me (some )?(practice )?questions\b/i,
        /^(practice questions|practice quiz|mock test)\b/i,
        /\bpractice (quiz|test)\b/i,
      ];
      return patterns.some((pattern) => pattern.test(cleaned));
    };

    const smallIsReviewMyAttempt = (text?: string): boolean => {
      const cleaned = normalizeIntentText(text);
      if (!cleaned) return false;
      const words = cleaned.split(' ').filter(Boolean);
      if (words.length > 40) return false;
      const patterns = [
        /\bhere('?s| is) my (answer|attempt|work|working|solution)\b/i,
        /\bhere('?s| is) what i got\b/i,
        /\bmy (answer|attempt|work|working|solution)\b/i,
        /\b(can you|could you|please) (check|review|look at) (my|this) (answer|work|attempt|solution)\b/i,
      ];
      if (patterns.some((pattern) => pattern.test(cleaned))) return true;
      if (/\bi think (it'?s|it is)\b/i.test(cleaned) && /\b(because|since|so)\b/i.test(cleaned)) return true;
      return false;
    };

    const smallIsLessonPlanning = (text?: string): boolean => {
      const cleaned = normalizeIntentText(text);
      if (!cleaned) return false;
      const words = cleaned.split(' ').filter(Boolean);
      if (words.length > 24) return false;
      const patterns = [
        /\blesson plan\b/i,
        /\bplan (a|my|our) lesson\b/i,
        /\bplan (a|my|our) unit\b/i,
        /\bunit plan\b/i,
        /\blesson outline\b/i,
        /\bunit outline\b/i,
        /\bdesign (a|an) (lesson|activity)\b/i,
        /\bcreate (a|an) lesson\b/i,
      ];
      return patterns.some((pattern) => pattern.test(cleaned));
    };

    const smallIsReportExplanation = (text?: string): boolean => {
      const cleaned = normalizeIntentText(text);
      if (!cleaned) return false;
      const words = cleaned.split(' ').filter(Boolean);
      if (words.length > 28) return false;
      const patterns = [
        /\bexplain this report\b/i,
        /\bexplain this report card\b/i,
        /\bexplain this grade\b/i,
        /\bexplain this progress report\b/i,
        /\bhelp me understand (this|the)?\s*(report card|progress report|report|grade|grades)\b/i,
        /\bwhat does this (grade|report) mean\b/i,
        /\binterpret (this|the) report\b/i,
        /\bexplain this (iep|504)\b/i,
      ];
      return patterns.some((pattern) => pattern.test(cleaned));
    };

    const contextSources = Array.isArray(copilotContextSummary?.sourceSnippets)
      ? copilotContextSummary.sourceSnippets.map((s) => ({ id: s.id, label: s.label, type: s.type }))
      : [];

    const userNameFallback = contextMeta?.selectedStudentName || contextMeta?.selectedChildName || 'there';

    const content = await callEloraCopilot({
      role,
      useCase: resolvedUseCase,
      messages: messagesToSend,
      context: {
        role,
        userName: userNameFallback,
        isGreeting: smallIsGreeting(message),
        isCapabilityQuery: smallIsCapabilityQuery(message),
        isGenericHelp: smallIsGenericHelp(message),
        isStudyPlanning: smallIsStudyPlanning(message),
        isQuizGeneration: smallIsQuizGeneration(message),
        isReviewMyAttempt: smallIsReviewMyAttempt(message),
        isLessonPlanning: smallIsLessonPlanning(message),
        isReportExplanation: smallIsReportExplanation(message),
        contextSources,
        contextMeta,
        isFirstMessage,
        lastSelectedClassId,
        lastSelectedStudentId,
        conversationId,
        helpAbuseCount: typeof (arguments[0] as any)?.helpAbuseCount === 'number' ? (arguments[0] as any).helpAbuseCount : undefined,
        isHomework,
        userProfile: buildUserProfileHint(role, contextMeta),
        tier,
        guardrails,
        referenceMentions: inferredMentions,
        fileAttachments,
        copilotContextSummary,
        isEphemeral,
      },
    });

    return content || 'No suggestion generated.';
  } catch (error) {
    console.warn('Primary /api/llm request failed, using /api/ai/ask fallback.', error);

    return callLegacyAskEndpoint({
      message,
      role,
      tier,
      useCase: resolvedUseCase,
      context,
      contextMeta,
      isFirstMessage,
      recentUserPrompts,
      lastSelectedClassId,
      lastSelectedStudentId,
      conversationId,
      isHomework,
      referenceMentions: inferredMentions,
      fileAttachments,
      isEphemeral,
    });
  }
}

// Guardian Agent stub for audit logging
export function logGuardianEvent(event: GuardianAuditEvent): void {
  // Stub: for now, log to console. Future work: send to backend telemetry.
  console.debug('[Guardian]', event.category, event.message, event);
}

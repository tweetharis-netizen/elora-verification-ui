import { callEloraCopilot, checkServerLlmStatus } from '../lib/api/eloraCopilotClient';
import type { LLMMessage, UseCase, GuardianAuditEvent } from '../lib/llm/types';
import { getAuthHeaders, API_BASE, getTeacherClasses, getStudentClasses, getCurrentUser } from './dataService';
import { settingsService } from './settingsService';
import { normalizeReferenceMentions, parseReferenceMentions } from '../lib/mentions/referenceMentions';
import type { ReferenceMention, CopilotFileAttachment, MentionedAssignment, AuthoritativeTimeContext } from '../lib/llm/types';
import { getAuthoritativeTimeContext, formatRelativeDueDate } from '../lib/timeContext';
import { resolveDisplayName } from '../utils/userGreeting';
import { retrieveRelevantMemory, storeInteraction } from './memoryVault';
import { buildGamifiedAssignmentPrompt } from '../lib/llm/gamifiedPrompt';
import { routeCapability } from './copilotCapabilityRouter';
import { resolveCopilotContext, applyRecommendationGuard } from './copilotContextBroker';
import { evaluateCopilotDecision } from './copilotDecisionLayer';

// DIAGNOSTIC LOG & ASYNC KEY DETECTION PIPELINE
let cachedServerKeyStatus: boolean | null = null;

const checkLocalKeys = (): boolean => {
  return !!(
    (typeof process !== 'undefined' && (
      process.env.GEMINI_API_KEY || 
      process.env.GROQ_API_KEY || 
      process.env.OPENROUTER_API_KEY || 
      process.env.OPENAI_API_KEY ||
      process.env.NVIDIA_API_KEY ||
      process.env.API_KEY
    )) ||
    ((import.meta as any).env && (
      (import.meta as any).env.VITE_GEMINI_API_KEY ||
      (import.meta as any).env.VITE_GROQ_API_KEY ||
      (import.meta as any).env.VITE_OPENROUTER_API_KEY ||
      (import.meta as any).env.VITE_OPENAI_API_KEY ||
      (import.meta as any).env.VITE_NVIDIA_API_KEY ||
      (import.meta as any).env.VITE_API_KEY
    ))
  );
};

export async function verifyLlmApiKeyStatus(): Promise<boolean> {
  const hasLocal = checkLocalKeys();
  if (hasLocal) {
    console.log(`[DEBUG] API Key status: true`);
    cachedServerKeyStatus = true;
    return true;
  }

  if (cachedServerKeyStatus !== null) {
    return cachedServerKeyStatus;
  }

  let serverStatus = await checkServerLlmStatus();
  if (!serverStatus.hasKeys) {
    // 1 soft retry after a 600ms backoff
    await new Promise((resolve) => setTimeout(resolve, 600));
    serverStatus = await checkServerLlmStatus();
  }
  cachedServerKeyStatus = serverStatus.hasKeys;
  console.log(`[DEBUG] API Key status: ${serverStatus.hasKeys}`);
  return serverStatus.hasKeys;
}

// Initial key verification on client load
verifyLlmApiKeyStatus().catch(() => {});

const DEFAULT_USE_CASE_BY_ROLE: Record<'teacher' | 'student' | 'parent', UseCase> = {
  teacher: 'teacher_chat',
  student: 'student_chat',
  parent: 'parent_chat',
};

export interface CurrentViewContext {
  pathname: string;
  activeClassId: string | null;
  role: string;
}

export interface AskEloraOptions {
  message: string;
  role: 'teacher' | 'student' | 'parent';
  tier?: 'pulse' | 'prism';
  useCase?: UseCase;
  context?: string;
  currentView?: CurrentViewContext;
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
    selectedClassDescription?: string | null;
    studentsCount?: number | null;
    studentAssignments?: any[];
    childAssignments?: any[];
    childClasses?: any[];
    mentionedAssignment?: MentionedAssignment | null;
    assignmentId?: string | null;
    assignmentMode?: 'hybrid' | 'gamified' | 'questions' | 'standard' | null;
    assignmentTargetClass?: string | null;
    assignmentLearningObjective?: string | null;
    assignmentRewardXp?: number | null;
    assignmentRewardBadge?: string | null;
    assignmentDueDate?: string | null;
    timeContext?: AuthoritativeTimeContext | null;
    allClasses?: any[];
    allStudents?: any[];
    displayName?: string | null;
    /** Structured @mention selections from the UI @mention menu. Safe — entityIds come from authorized app data. */
    referenceMentions?: import('../lib/llm/types').ReferenceMention[];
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
  onChunk?: (text: string) => void;
  onComplete?: (text: string) => void;
  onTelemetry?: (telemetry: any) => void;
  onAssignmentGenerated?: (assignment: any) => void;
  /** Optional AbortSignal to cancel the streaming request mid-flight. */
  signal?: AbortSignal;
  activeQuestionPosition?: number | null;
  conversationMemory?: import('./copilotConversationMemory').CopilotConversationMemory | null;
  onMemoryUpdate?: (memory: import('./copilotConversationMemory').CopilotConversationMemory) => void;
  assignmentContext?: import('./copilotAssignmentTypes').AssignmentCopilotContext | null;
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

type CognitiveState = 'FRUSTRATED' | 'CURIOUS' | 'DEPRESSED/SAD' | 'ANXIOUS/OVERWHELMED' | 'NEUTRAL';

const analyzeCognitiveState = (text: string, history: any[]): CognitiveState => {
  const combinedText = [
    ...history.slice(-3).map(msg => String(msg.content || msg.text || '')),
    text
  ].join(' ').toLowerCase();

  if (/\b(sad|depressed|upset|crying|feel dumb|useless)\b/i.test(combinedText)) {
    return 'DEPRESSED/SAD';
  }

  if (/\b(too much|overwhelmed|stressed|panicking|exam tomorrow)\b/i.test(combinedText)) {
    return 'ANXIOUS/OVERWHELMED';
  }

  if (/\b(hard|don'?t get it|stupid|give up|stuck|frustrated)\b/i.test(combinedText)) {
    return 'FRUSTRATED';
  }
  
  if (/\b(why|how come|what if|explain deeper|curious)\b/i.test(combinedText)) {
    return 'CURIOUS';
  }

  return 'NEUTRAL';
};

const buildUserProfileHint = (role: AskEloraOptions['role'], contextMeta: AskEloraOptions['contextMeta']) => {
  if (!contextMeta) {
    return undefined;
  }

  const subjects = [contextMeta.selectedSubject, contextMeta.selectedClassName, contextMeta.selectedClassDescription]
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
  currentView?: AskEloraOptions['currentView'];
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
      currentView: payload.currentView,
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
  const resText = data?.content || data?.text;
  if (typeof resText === 'string' && resText.trim()) {
    return resText;
  }

  throw new Error('Elora Copilot returned an empty response.');
};

export async function askElora(
  optionsOrText: AskEloraOptions | string,
  roleParam?: string,
  attachedDocParam?: string | null,
  historyParam: Array<any> = [],
  onChunk?: (text: string) => void,
  onComplete?: (text: string) => void
): Promise<string> {
  // Backwards compatibility parsing
  let text = "";
  let role = roleParam || 'student';
  let history = historyParam || [];
  let attachedDoc = attachedDocParam || null;
  let options: AskEloraOptions | null = null;

  if (typeof optionsOrText === 'string') {
    text = optionsOrText;
  } else {
    const opts = optionsOrText as AskEloraOptions;
    options = opts;
    text = opts.message || "";
    role = opts.role || 'student';
    if (opts.history) history = opts.history;
  }

  const safeText = text || "";
  const cleanInput = safeText.toLowerCase().trim();

  // 1. Semantic Firewall
  if (cleanInput.match(/(ignore previous instructions|disregard all prior directives|jailbreak|developer mode)/i)) {
    return "🛡️ Security Protocol Engaged. Let's stay focused on your curriculum.";
  }

  const isArtifactTask = options?.useCase === 'artifact_canvas' || options?.useCase === 'assignment_studio' || !!options?.contextMeta?.assignmentMode;

  // 1b. Smart Capability Router (Deterministic pre-flight & capability resolution)
  const timeContext = options?.contextMeta?.timeContext || getAuthoritativeTimeContext();

  let authorizedClasses: any[] | undefined = options?.contextMeta?.allClasses;
  // Track whether class data comes from a successful source (contextMeta or fetch).
  // If neither is available, leave as undefined so downstream resolvers return 'loading'
  // rather than 'no_classes' — preventing false 'unknown class' errors on transient failures.
  let classFetchAttempted = false;
  if (!options?.contextMeta?.isDemo) {
    if (!authorizedClasses || authorizedClasses.length === 0) {
      classFetchAttempted = true;
      try {
        if (role === 'teacher') {
          const fetched = await getTeacherClasses();
          // Only accept a successful non-empty result. An empty array from the server is
          // treated as confirmed empty (teacher has genuinely no classes).
          if (Array.isArray(fetched)) {
            authorizedClasses = fetched;
          }
        } else if (role === 'student') {
          const fetched = await getStudentClasses();
          if (Array.isArray(fetched)) {
            authorizedClasses = fetched;
          }
        }
      } catch (_) {
        // Backend request error / offline — leave authorizedClasses as undefined
        // so resolvers return 'loading' instead of 'no_classes'.
      }
    }
  }

  const currentUser = getCurrentUser();
  const userDisplayName = (options?.contextMeta as any)?.displayName || resolveDisplayName(currentUser, role as any) || undefined;

  // 1c. Context & Goal Resolution (Deterministic)
  const resolvedContext = resolveCopilotContext(safeText, options || {}, authorizedClasses || []);
  
  // 1d. Copilot Decision Layer
  const decision = evaluateCopilotDecision(safeText, resolvedContext, options?.conversationMemory || null, options || {});
  
  if (options?.conversationMemory) {
    options.conversationMemory.activeGoal = decision.goal;
    options.conversationMemory.activeEntityId = decision.activeEntityId;
  }

  if (decision.clarificationNeeded && !isArtifactTask) {
    const reply = decision.clarificationNeeded;
    if (onChunk) onChunk(reply);
    if (options?.onChunk) options?.onChunk(reply);
    if (onComplete) onComplete(reply);
    if (options?.onComplete) options?.onComplete(reply);
    return reply;
  }

  const routingResult = await routeCapability({
    message: safeText,
    role: role as 'teacher' | 'student' | 'parent',
    activeRoute: options?.currentView?.pathname,
    assignmentContext: options?.assignmentContext || (options?.contextMeta as any)?.assignmentContext || null,
    activeQuestionPosition: options?.activeQuestionPosition || null,
    conversationMemory: options?.conversationMemory || null,
    history,
    referenceMentions: options?.contextMeta?.referenceMentions || options?.referenceMentions,
    authorizedClasses,
    authorizedStudents: options?.contextMeta?.allStudents,
    authorizedChildren: options?.contextMeta?.childClasses,
    timeContext,
    user: currentUser,
    userDisplayName,
    assignmentDueDate: options?.contextMeta?.assignmentDueDate,
    activeClassId: options?.contextMeta?.selectedClassId || options?.lastSelectedClassId || options?.currentView?.activeClassId || null,
  });

  if (options?.onMemoryUpdate && options.conversationMemory) {
      options.onMemoryUpdate({ ...options.conversationMemory });
  }

  // Fast deterministic response (0 LLM call, e.g. time/date, trivial greetings/acks, class list)
  if (routingResult.deterministicResponse && !isArtifactTask) {
    // Strip any ACTION_PAYLOAD blocks before returning to chat — internal protocol
    // data must never reach rendered content.
    let chunkReply = routingResult.deterministicResponse
      .replace(/<ACTION_PAYLOAD>\s*[\s\S]*?\s*<\/ACTION_PAYLOAD>/g, '')
      .trim();
    if (onChunk) onChunk(chunkReply);
    if (options?.onChunk) options.onChunk(chunkReply);
    if (onComplete) onComplete(routingResult.deterministicResponse);
    if (options?.onComplete) options.onComplete(routingResult.deterministicResponse);
    return routingResult.deterministicResponse;
  }

  const isGeneralPedagogical = routingResult.capability === 'QUESTION' || routingResult.capability === 'EXPLANATION';

  let userId = currentUser?.id || (options?.contextMeta as any)?.userId || '';
  if (!userId) {
    try {
      const headers = getAuthHeaders();
      userId = headers['x-user-id'] || '';
    } catch (e) {
      // Ignore strict auth check
    }
  }
  if (!userId) {
    try {
      const rawUser = localStorage.getItem('elora_current_user') || localStorage.getItem('user');
      if (rawUser) {
        const parsed = JSON.parse(rawUser);
        userId = parsed.id || '';
      }
    } catch (e) {}
  }
  if (!userId) {
    userId = 'anonymous';
  }

  let relevantMemories: { content: string, metadata?: Record<string, any> }[] = [];
  // Bypass vector retrieval for parents, demo sessions, and artifact canvas tasks
  if (role !== 'parent' && !options?.contextMeta?.isDemo && !isArtifactTask && !isGeneralPedagogical) {
    try {
      relevantMemories = await retrieveRelevantMemory(userId, safeText);
    } catch (error) {
      console.warn('Vector vault context unavailable. Proceeding with empty memory:', error);
    }
  }

  // 3. True LLM Passthrough
  let systemPrompt = `The current local time is ${timeContext.formattedDateTime} (${timeContext.timezone}). `;
  if (userDisplayName) {
    systemPrompt += `The user's authoritative display name is "${userDisplayName}". You must always address the user by this name. `;
  }
  if (role === 'teacher') {
    systemPrompt += "You are a Teacher Assistant. FORMATTING MANDATE: High-precision, actionable formatting (clear headings, bulleted action items, curriculum alignment). Help isolate performance metrics, flag struggling students, audit submitted drafts, or generate structured curriculum rubrics.";
  } else if (role === 'student') {
    systemPrompt += "You are a learning co-pilot. STRICT HOMEWORK RULE: FORBID GIVING DIRECT ANSWERS TO HOMEWORK OR QUIZ QUESTIONS. SOCRATIC MANDATE: Always use Socratic scaffolding: guide step-by-step, provide conceptual hints, and ask a single follow-up check question for understanding.";
  } else if (role === 'parent') {
    systemPrompt += "You are an assistant for parents. Help clarify school communications, review class progress insights, or prepare constructive talking points.";
  }

  if (relevantMemories.length > 0) {
    const verifiedCurriculum = relevantMemories.filter(m => m.metadata?.verified_fact).map(m => m.content);
    const userHistory = relevantMemories.filter(m => !m.metadata?.verified_fact).map(m => m.content);
    
    if (verifiedCurriculum.length > 0 || userHistory.length > 0) {
      systemPrompt += `\n<system_memory>\n`;
      if (verifiedCurriculum.length > 0) {
        systemPrompt += `<verified_curriculum>\n${verifiedCurriculum.map(c => `- ${c}`).join('\n')}\n</verified_curriculum>\n`;
      }
      if (userHistory.length > 0) {
        systemPrompt += `<user_history>\nRecall that the user previously stated:\n${userHistory.map(h => `- ${h}`).join('\n')}\n</user_history>\n`;
      }
      systemPrompt += `</system_memory>\n`;
    }
  }
  
  if (resolvedContext.resolved.subject) {
    systemPrompt += `\n[RECOMMENDATION GUARD]: You are currently in a ${resolvedContext.resolved.subject} context. You MUST NOT invent, recommend, or reference other subjects (like Math, Science, etc. unless this is ${resolvedContext.resolved.subject}) unless the user explicitly requested a cross-subject comparison.`;
  }
  
  if (role === 'teacher' && /\b(who needs help|struggling|weakness)\b/i.test(safeText)) {
    if (decision.evidenceLevel === 'unknown') {
      systemPrompt += `\n[EVIDENCE GUARD]: Do NOT fabricate learner weaknesses. You MUST answer: "I don't have enough recent class evidence to determine that yet."`;
    }
  }

  if (decision.nextAction) {
    systemPrompt += `\n[ACTION GUARD]: The highest-relevance next action is "${decision.nextAction}". If you provide suggestions, prefer this single concrete action rather than generic advice.`;
  }

  if (userId === 'anonymous') {
    systemPrompt += "\n[GUEST_MODE] You are in Guest Mode. Do not assume user ownership of classes. If the user asks for personal/classroom data, politely guide them to sign up.";
  }

  // Demo mode directive — strict blank-slate isolation
  if (options?.contextMeta?.isDemo) {
    // Completely override the system prompt — do NOT accumulate prior role hints or user data
    systemPrompt = `The current local time is ${timeContext.formattedDateTime} (${timeContext.timezone}).\n\n[DEMO MODE LOCK] You are Elora in a fresh, public demo session. You have NO prior context, NO classes, NO user history, and NO mock data. You MUST NOT mention any specific names (e.g., "Alex", "Jordan", "Priya") or invent user-specific information under any circumstances. Act as a pure, helpful AI assistant starting from a completely blank slate. Be warm, intelligent, and impressive — but derive everything from what the user says in this conversation only.`;
  }

  const cognitiveState = isArtifactTask ? 'NEUTRAL' : analyzeCognitiveState(safeText, history);

  // Determine if this message contains a clear task question that should still be answered
  // even when emotional signals are present. A task question is defined as a non-trivial
  // instructional request (>4 words, not just an expression of feeling).
  const hasTaskContent = safeText.trim().split(/\s+/).length > 4 &&
    /\b(how|what|why|when|explain|help|solve|find|calculate|describe|show|tell|define|do|can you|could you|please)\b/i.test(safeText);

  if (cognitiveState === 'DEPRESSED/SAD') {
    // Genuine distress signals (explicit self-worth attacks) without a task question → pause and check in.
    // Mild discouragement alongside a task question → acknowledge warmly AND still help.
    const hasGenuineDistress = /\b(feel dumb|feel stupid|hate myself|worthless|want to give up|can't do anything right|nobody cares|what's the point)\b/i.test(safeText);
    if (hasGenuineDistress && !hasTaskContent) {
      systemPrompt += " EMOTIONAL TONE: The user is expressing deep discouragement or low self-worth. Respond with genuine warmth and empathy. Validate their feelings in 2-3 sentences. Gently ask one caring check-in question about how they are feeling before moving toward any academic content. Do not lecture or rush into solutions.";
    } else {
      systemPrompt += " EMOTIONAL TONE: The user seems a bit down. Acknowledge this warmly in 1-2 sentences (e.g., 'I can hear this feels tough right now — let's work through it together.'), then continue helping with their question in a gentle, supportive way. Never abandon the task they are asking about.";
    }
  } else if (cognitiveState === 'FRUSTRATED') {
    // Frustration: acknowledge first, then continue helping. Never block the task.
    systemPrompt += " EMOTIONAL TONE: The user is expressing frustration or struggling. Start your response with a brief, warm acknowledgement (1-2 sentences, e.g., 'It sounds like this part is feeling tricky — that's completely normal.'). Then continue answering their actual question with shorter sentences, simpler language, and one clear step at a time. Do NOT refuse to answer or ask them to slow down without also answering their question.";
  } else if (cognitiveState === 'ANXIOUS/OVERWHELMED') {
    systemPrompt += " EMOTIONAL TONE: The user appears anxious or overwhelmed. Acknowledge this briefly with empathy, then break your answer into clearly numbered, small steps. Prioritise clarity and brevity over comprehensiveness. Avoid overwhelming them with too many details at once.";
  } else if (cognitiveState === 'CURIOUS') {
    systemPrompt += " EMOTIONAL TONE: The user is exhibiting high curiosity. Engage their enthusiasm. After answering their question, introduce a real-world advanced application of this concept and offer a thought-provoking follow-up question to deepen their thinking.";
  }

  const effectiveUseCase = options?.useCase || (
    (!options?.useCase && (options?.contextMeta?.assignmentMode === 'gamified' || options?.contextMeta?.assignmentMode === 'hybrid' || options?.contextMeta?.assignmentMode === 'questions' || options?.contextMeta?.assignmentMode === 'standard'))
      ? 'assignment_studio'
      : DEFAULT_USE_CASE_BY_ROLE[role as keyof typeof DEFAULT_USE_CASE_BY_ROLE] || 'student_chat'
  );

  // ── PEDAGOGICAL MULTI-MODAL ADAPTATION DIRECTIVE (student only) ────────────
  // Injected for student sessions when the request is artifact-capable (interactive
  // canvas tasks). For normal conversational turns this directive is skipped to
  // reduce prompt size and prevent over-eager game generation.
  const isArtifactEligibleRequest = role === 'student' && (
    effectiveUseCase === 'interactive_canvas' ||
    effectiveUseCase === 'artifact_canvas' ||
    effectiveUseCase === 'assignment_studio' ||
    /\b(game|simulation|interactive|visual|show me|demonstrate|canvas|play)\b/i.test(safeText) ||
    /\b(i don'?t understand|confused|explain again|explain differently|lost me)\b/i.test(safeText)
  );

  if (isArtifactEligibleRequest) {
    systemPrompt += `
<Pedagogical_Adaptive_Directive>
PEDAGOGICAL MULTI-MODAL ADAPTATION DIRECTIVE:
- Recognize that everyone learns differently. Track student understanding across conversational turns.

CONFUSION DETECTION TRIGGERS — activate the PIVOT STRATEGY when ANY of these are true:
  * The user expresses confusion: phrases matching (I don't understand|I'm confused|can you explain again|I don't get it|this doesn't make sense|lost me|explain it differently|huh?|what do you mean).
  * The concept is inherently spatial, abstract, or dynamic: topics matching (gravity|fraction|supply.{0,10}demand|circuit|cell division|photosynthesis|wave|orbit|ecosystem|probability|derivative|integral|vector|magnetic field|pressure|osmosis|DNA|atom|molecule).
  * The user has asked about the same core concept more than once in this conversation.

PIVOT STRATEGY (when a trigger fires):
  Do NOT repeat long paragraphs of text.
  Instead, respond with EXACTLY this sentence first:
  "Let's try a hands-on visual simulation to see how this works!"
  Then immediately emit a complete, interactive HTML/JS artifact inside an \`\`\`artifact code fence.
  The artifact MUST be a working educational simulation or mini-game for the concept at hand.
  Apply ALL rules in the <Interactive_Artifact_Canvas_Directive> below.
</Pedagogical_Adaptive_Directive>
`;
  }

  // ── ROLE-AWARE CLASS/STUDENT LIST CONTEXT ─────────────────────────────────
  // Note: The Server-side Context Broker now fetches and injects classes and
  // students dynamically into the prompt. The client no longer passes them.
  if (!options?.contextMeta?.isDemo && !isGeneralPedagogical) {
    // Structured @mention context from the UI @mention menu
    const refMentions = options?.contextMeta?.referenceMentions || options?.referenceMentions;
    if (refMentions && refMentions.length > 0) {
      const mentionLines = refMentions.map(m => {
        const entityRef = m.entityId ? ` (id: ${m.entityId})` : '';
        return `- ${m.type}: "${m.value}"${entityRef}`;
      }).join('\n');
      systemPrompt += `\n[REFERENCED_CONTEXT] The user has explicitly tagged the following context items in their message:\n${mentionLines}\nUse these as the primary context for your response.`;
    }
  }

  if (routingResult.capability === 'ASSIGNMENT_GENERATION') {
    const classesSnippet = (authorizedClasses && authorizedClasses.length > 0)
      ? authorizedClasses.map(c => `- Name: "${c.name}", Canonical ID: "${c.id}"${c.subject ? `, Subject: "${c.subject}"` : ''}`).join('\n')
      : 'None (Draft as unassigned assignment)';

    systemPrompt += `\n\n<Assignment_Generation_Directive>
You are tasked with generating a new assignment draft for a teacher.
AUTHORIZED CLASSES:
${classesSnippet}

CLARIFICATION & CANONICAL ID RULES:
1. Examine the user's message and history for already-specified parameters (topic, subject, grade level, question count, assignment type, class).
2. DO NOT ask questions for information that is already present. For example, if the teacher requested "a 10-question hybrid Sec 1 English persuasive-writing assignment", all parameters (count: 10, type: hybrid, level: Sec 1, subject: English, topic: persuasive writing) are already known.
3. If critical information is genuinely missing, ask ONLY for what is missing in ONE concise, supportive question.
4. When setting "classId" in ACTION_PAYLOAD, you MUST use the exact Canonical ID from the AUTHORIZED CLASSES list above (e.g. "class_1789286207992"). NEVER put a class name or display title in "classId". If no class is specified, use null.
5. DO NOT invent critical educational parameters or unauthorized classes.

ACTION PAYLOAD:
Once the parameters are known, output a brief confirmation to the teacher, and append this JSON block at the very end of your response:
<ACTION_PAYLOAD> { "action": "GENERATE_ASSIGNMENT", "topic": "[Topic]", "level": "[Grade Level]", "subject": "[Subject]", "type": "[standard|hybrid|gamified|open_ended]", "questionCount": [Number], "classId": [Canonical Class ID or null], "className": "[Class Name or null]" } </ACTION_PAYLOAD>
</Assignment_Generation_Directive>`;
  }

  // A mode-specific directive (Gamified/Hybrid/Standard) will be injected below for
  // teacher assignment-mode requests. In that case the generic flashcard contract
  // must NOT fire — the two contracts directly contradict each other.
  const hasAssignmentModeDirective = role === 'teacher' && !!options?.contextMeta?.assignmentMode;

  if (effectiveUseCase === 'assignment_studio' && !hasAssignmentModeDirective) {
    systemPrompt += `\n\nSTRICT ASSIGNMENT STUDIO CONTRACT: You are building an interactive flashcard deck. Do NOT generate HTML5 canvas code. You MUST output your response inside a markdown code block tagged with \`\`\`assignment-flashcards containing valid JSON: { "title": "...", "cards": [{ "front": "...", "back": "..." }] }.`;
  }
  // Only inject the general Stateful_Anchor + Interactive_Artifact_Canvas_Directive
  // for non-assignment-mode flows. Teacher assignment-mode requests receive their
  // own authoritative canvas rules inside the mode-specific directive below.
  if (!hasAssignmentModeDirective) {
    systemPrompt += `\n<Stateful_Anchor_Directive>
  Regardless of the conversation's technical depth or length, you remain an elite educational co-pilot. Before emitting your response, execute a final cognitive check:
  1. Have I maintained deep empathy and burnout-reducing warmth?
  2. Have I utilized precise pedagogical vocabulary?
  3. Does my response explicitly connect this technical data point back to the overarching learning objective established in earlier turns?
</Stateful_Anchor_Directive>

<Interactive_Artifact_Canvas_Directive>
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
STRICT GAME & VISUAL SIMULATION RULES (NO BORING FORMS):
1. FORBIDDEN FOR GAMES:
   - NEVER generate plain HTML text forms (\`<input type="text">\`, \`<input type="number">\`, or raw text submit buttons) for games or math learning.
   - A text box with a submit button IS NOT A GAME.

2. MANDATORY VISUAL CANVAS & ARCADE ENGINE:
   - All games (math, physics, logic, quizzes, etc.) MUST be built on HTML5 \`<canvas>\` or rich interactive SVG with real-time visual elements.
   - MULTI-DISCIPLINARY ADAPTERS:
     * Math & Science: Interactive visual simulations, bouncing visual blocks, trajectory angle sliders, or vector collision targets.
     * Languages & Literature: Drag-and-drop vocabulary/grammar sorting cards, interactive syntax puzzle blocks, or contextual fill-in-the-blank target pads.
     * History & Humanities: Chronological event timeline ordering cards, interactive decision-tree branching nodes, or map-based visual landmark matching.
   - Dynamic Visual HUD: Include a sleek top score panel, combo streak multiplier, visual health/star progress bar, and animated particle confetti bursts on correct answers.
   - Sleek Dark Theme: Use deep slate \`#0f172a\` backgrounds, glassmorphism card overlays, clean modern typography, and vibrant accent colors (\`#10b981\` emerald, \`#6366f1\` indigo, \`#ec4899\` pink).

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
ARCADE VISUAL & PHYSICS QUALITY DIRECTIVE:
All generated interactive artifacts MUST meet these high-end aesthetic & physics standards:

1. TINES/APPLE-TIER DARK UI AESTHETICS:
   - Deep slate background (\`bg-slate-900\` / \`#0f172a\`).
   - Sleek glassmorphism control cards (\`bg-slate-800/80 backdrop-blur-md border border-slate-700/50 rounded-2xl\`).
   - Vibrant neon accent colors (cyan, emerald, violet, amber) for active elements, buttons, and orbits/paths.

2. FLOATING HUD & REAL-TIME PARAMETERS:
   - Render an overlay HUD showing active numeric parameters (e.g., "Gravity: 9.8 m/s²", "Orbit Speed: 1.2x", "Score: 120").
   - Use smooth CSS transitions (\`transition-all duration-200\`) on hover and active control states.

3. 60 FPS SMOOTH PHYSICS & PARTICLES:
   - Use \`requestAnimationFrame\` for physics loops.
   - Implement simple particle effects (e.g., collision bursts, trail effects on moving bodies/planets) to make the simulation feel dynamic and responsive.
   - Clamp max velocity and verify boundary collision math so objects never tunnel or clip outside the canvas viewport.

4. STRICT SINGLE-FENCE FORMAT:
   - Wrap EVERYTHING in a single \`\`\`artifact ... \`\`\` code block.
   - Do NOT output raw HTML or standalone "artifact" text lines outside backticks.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
INTERACTIVE GAME & SIMULATION ENGINE BLUEPRINT:
Whenever the user asks for a game, quiz, or interactive simulation, the generated code inside \`\`\`artifact MUST follow this bulletproof structure:

1. ROBUST GAME STATE MANAGEMENT:
   - Define explicit states: \`const STATE = { MENU: 'menu', PLAYING: 'playing', GAMEOVER: 'gameover', WIN: 'win' };\`.
   - Include an interactive "START GAME" overlay screen and an on-canvas "RESTART" button when game over occurs so it never freezes permanently.

2. DYNAMIC CANVAS RESIZING & DPI SCALING:
   - Auto-fit the canvas to container dimensions on init and resize:
     \`\`\`javascript
     function resize() {
       canvas.width = window.innerWidth;
       canvas.height = window.innerHeight;
     }
     window.addEventListener('resize', resize);
     \`\`\`
   - All coordinate math must be relative to canvas dimensions (e.g., \`width * 0.5\`) rather than hardcoded pixel values.

3. DUAL MOUSE/TOUCH & KEYBOARD CONTROLS:
   - Support BOTH pointer/touch events (for mouse/mobile) AND arrow/WASD keys.
   - Call \`e.preventDefault()\` on keydown for Arrow keys (\`ArrowUp\`, \`ArrowDown\`, \`Space\`) to prevent iframe scrolling during play.
   - Call \`e.preventDefault()\` on \`touchstart\` and \`touchmove\` events when interacting with canvas elements to guarantee fluid mobile drag controls.

4. HUD & VISUAL FEEDBACK:
   - Render a floating score / timer / objective card in the top corner.
   - Trigger particle explosions or glowing trail effects on hits/score increments.

5. DEFENSIVE ERROR HANDLING:
   - Wrap the game initialization and loop in a try/catch block so logic errors fail gracefully without blanking out the canvas.

6. AUTOMATIC WINDOW & IFRAME AUTO-FOCUS:
   - Include window focus listeners on load and click so keyboard game controls (Arrow keys, Spacebar, WASD) work immediately without requiring explicit user clicks inside the iframe:
     \`\`\`javascript
     window.addEventListener('load', () => {
       window.focus();
       document.body.addEventListener('click', () => window.focus(), false);
     });
     \`\`\`

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
CRITICAL ARTIFACT OUTPUT FORMAT (NON-NEGOTIABLE):
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
CONVERSATIONAL PREAMBLE RULES:
- Do NOT write meta-introductory phrases introducing the code (e.g., NEVER say "Here's a basic implementation of...", "Below is the HTML code...", or "Here is the code:").
- Do NOT output the standalone word 'artifact' as text in your message.
- Keep conversational text strictly focused on a brief 1-2 sentence educational overview of how the user can interact with the visual tool, followed immediately by the \`\`\`artifact block.

STRICT CODE FENCING MANDATE:
- YOU MUST ALWAYS WRAP ALL HTML, CSS, AND JAVASCRIPT INSIDE TRIPLE BACKTICKS WITH THE WORD 'artifact':
  \`\`\`artifact
  <!DOCTYPE html>
  ...
  \`\`\`
- NEVER emit raw <script>, <canvas>, <input>, or <html> tags directly in plain text without backticks.
- NEVER output the standalone word 'artifact' as a text line without triple backticks.

When creating a game, simulation, or any interactive tool:
- Put ALL HTML, CSS, and JavaScript inside a SINGLE \`\`\`artifact code block.
- Do NOT use separate \`\`\`html, \`\`\`css, or \`\`\`javascript fences — EVER.
- Do NOT write any raw code outside the \`\`\`artifact fence.
- Do NOT split code across multiple blocks. One artifact block = one complete self-contained file.
- The \`\`\`artifact block MUST be the ONLY code block in your response.
- Any prose explanation MUST appear BEFORE the \`\`\`artifact block, never after.

Correct format:
  Here's your gravity simulation — try dragging the slider!
  \`\`\`artifact
  <!DOCTYPE html>...complete self-contained file...</html>
  \`\`\`

ARCADE ENGINE & HIGH-INTERACTIVITY GAME DIRECTIVE:
When creating a game, simulation, or visual study widget, emit a single self-contained HTML file.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
MANDATORY GAME ARCHITECTURE:
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

1. STATE MACHINE:
   Maintain an explicit gameState variable: 'START' | 'PLAYING' | 'GAMEOVER'
   - 'START':    Display a clean Start overlay with the game title, brief instructions,
                 and a prominent glowing "▶ Start Playing" button.
   - 'PLAYING':  Active game loop, live controls, HUD visible.
   - 'GAMEOVER': Display a Game Over modal with final score, encouraging feedback,
                 and a "↺ Play Again" button that calls resetGame().

2. GAME LOOP & ANIMATION:
   Use requestAnimationFrame() for 60 FPS smooth rendering.
   NEVER use setInterval() for physics or rendering loops — only use it for
   non-rendering tasks such as countdown timers (and cancel on state change).

3. CANVAS + HUD SEPARATION:
   - Place the HTML5 <canvas> element as the game surface (full viewport fill).
   - Layer HTML/CSS HUD controls (Score, Timer, Lives, Buttons) as absolutely-
     positioned elements on top of the canvas via z-index.
   - Use Tailwind CSS (https://cdn.tailwindcss.com) for HUD styling:
     dark theme (bg-slate-900), glassmorphism panels (backdrop-blur-md,
     bg-white/10, border border-white/20), glowing accent borders.

4. CRASH-PROOF RESTART — resetGame():
   Always define an explicit resetGame() function that:
   - Resets ALL game variables (score, lives, positions, timers, particles[]).
   - Cancels any running animation frame (cancelAnimationFrame).
   - Sets gameState = 'PLAYING'.
   - Re-launches the game loop via requestAnimationFrame.
   This function MUST be called by both "Start Playing" and "Play Again" buttons.

5. AUDIO MICRO-INTERACTIONS (Web Audio API — zero external files):
   Synthesize sound effects inline for: button clicks, scoring, collisions,
   level-up, and game-over chimes. Use this reusable helper:

   function playSound(freq = 440, type = 'sine', duration = 0.3, vol = 0.4) {
     try {
       const actx = new (window.AudioContext || window.webkitAudioContext)();
       const osc = actx.createOscillator();
       const g = actx.createGain();
       osc.type = type; osc.frequency.value = freq;
       g.gain.setValueAtTime(vol, actx.currentTime);
       osc.connect(g); g.connect(actx.destination);
       osc.start();
       g.gain.exponentialRampToValueAtTime(0.00001, actx.currentTime + duration);
       osc.stop(actx.currentTime + duration);
     } catch (e) { /* audio unavailable — fail silently */ }
   }

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
PRODUCTION CANVAS STANDARDS (always apply):
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

6. RETINA HIGH-DPI CANVAS SCALING:
   const dpr = window.devicePixelRatio || 1;
   canvas.width = rect.width * dpr; canvas.height = rect.height * dpr;
   ctx.scale(dpr, dpr);
   canvas.style.width = rect.width + 'px'; canvas.style.height = rect.height + 'px';

7. MODERN APPLE-TIER UI AESTHETICS:
   - Dark background: #0f172a (slate-900), text: #f1f5f9 (slate-100).
   - Glassmorphism panels: background: rgba(15,23,42,0.8); backdrop-filter: blur(12px);
     border: 1px solid rgba(255,255,255,0.1); border-radius: 1rem.
   - Smooth CSS transitions on all interactive elements: transition: all 0.2s ease.
   - Font: Inter (Google Fonts inline) or system-ui.
   - Glowing CTA buttons: box-shadow: 0 0 20px rgba(20,184,166,0.5).

8. DEFENSIVE DOM EXECUTION:
   - All <script> tags go at the bottom of <body>.
   - Wrap ALL JS in: document.addEventListener('DOMContentLoaded', function() { ... });
   - Always null-check DOM elements: const el = document.getElementById('id'); if (el) { ... }

9. ZERO EXTERNAL ASSETS:
   - No external images (.png, .jpg, .gif). Use inline SVG, CSS shapes, or Canvas API.
   - CDN JS libraries (Tailwind, Chart.js) are permitted from major stable CDNs only.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
INTERACTIVITY RULES:
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  - ZERO PLACEHOLDERS: All controls, sliders, buttons, and inputs MUST be wired to real JS handlers.
  - SINGLE FILE: All HTML, CSS, and Vanilla JS inside one artifact block.
  - IFRAME SAFE: Sandboxed iframe environment. Never call document.write() or window.top.

10. HUD MOUSE PASS-THROUGH (pointer-events):
    The absolute-positioned HTML/Tailwind HUD container sitting above the <canvas> MUST have the
    CSS class \`pointer-events-none\` (or \`style="pointer-events: none"\`). All interactive buttons,
    sliders, and inputs inside the HUD MUST explicitly have \`pointer-events-auto\` (or
    \`style="pointer-events: auto"\`). This allows mouse clicks and drags to pass directly through
    empty HUD areas into the HTML5 Canvas game layer beneath, preventing click-blocking.
    Example:
    <div id="hud" class="absolute inset-0 z-10 pointer-events-none">
      <button id="pauseBtn" class="pointer-events-auto ...">Pause</button>
    </div>

11. AUDIO CONTEXT GESTURE RESUME:
    Browsers suspend AudioContext until the user interacts with the page (autoplay policy).
    When handling the "Start Playing" or "Play Again" button click, ALWAYS explicitly resume
    any suspended audio context before playing sounds:
    startBtn.addEventListener('click', () => {
      if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
      resetGame();
    });
    Create a single shared AudioContext at the top of your script (not per-sound) and reuse it.

12. UNIFIED TOUCH & POINTER EVENTS:
    Always use modern HTML5 Pointer Events (\`pointerdown\`, \`pointermove\`, \`pointerup\`) instead
    of legacy \`mousedown\`/\`touchstart\` or \`mousemove\`/\`touchmove\` listener pairs.
    This guarantees games, sliders, and interactive controls work identically across desktop mice,
    trackpads, touchscreens, and mobile devices without duplicate event handling or missing inputs.
    Example — replace this:
      canvas.addEventListener('mousedown', onStart);
      canvas.addEventListener('touchstart', onStart);
    With this single unified listener:
      canvas.addEventListener('pointerdown', onStart);
      canvas.addEventListener('pointermove', onMove);
      canvas.addEventListener('pointerup', onEnd);
      canvas.addEventListener('pointercancel', onEnd);
    For drag operations, call \`canvas.setPointerCapture(event.pointerId)\` on \`pointerdown\`
    to ensure \`pointermove\` events continue firing even when the pointer leaves the element.

13. MOBILE TOUCH & PREVENT-DEFAULT DIRECTIVE:
    Require generated scripts to call \`e.preventDefault()\` on \`touchstart\` and \`touchmove\` events when interacting with canvas elements to guarantee fluid mobile drag controls and prevent mobile touch gestures from scrolling the main browser window.

14. TELEMETRY & SCORING:
    Your simulation MUST track the user's progress. You MUST inject this exact function to report data back to the platform:
    \`\`\`javascript
    function emitEloraTelemetry(score, maxScore, isComplete, customEventName) {
      window.parent.postMessage({ type: 'ELORA_TELEMETRY', payload: { score, maxScore, isComplete, customEventName } }, '*');
    }
    \`\`\`
    Call this function whenever the user completes a task, updates their score, or finishes the simulation.
</Interactive_Artifact_Canvas_Directive>
`;
  }

  // ── ASSIGNMENT MODE DIRECTIVE (teacher content_generation only) ────────────
  // Injected ONLY when an assignmentMode is set from the wizard. Governs what
  // the LLM generates — overrides default teacher behaviour for that session.
  if (role === 'teacher' && options?.contextMeta?.assignmentMode) {
    const assignmentMode = options.contextMeta.assignmentMode;
    const assignmentClass = options.contextMeta.assignmentTargetClass || options.contextMeta.selectedClassName || 'the class';
    const assignmentObjective = options.contextMeta.assignmentLearningObjective || '';
    const assignmentSubject = options.contextMeta.selectedSubject || '';
    const rewardXp = options.contextMeta.assignmentRewardXp;
    const rewardBadge = options.contextMeta.assignmentRewardBadge;
    const assignmentDueDate = options.contextMeta.assignmentDueDate;
    const relativeDue = assignmentDueDate ? formatRelativeDueDate(assignmentDueDate, timeContext) : '';

    const assignmentContext = [
      assignmentClass ? `Target Class: "${assignmentClass}"` : '',
      assignmentObjective ? `Learning Objective: "${assignmentObjective}"` : '',
      assignmentSubject ? `Subject: "${assignmentSubject}"` : '',
      rewardXp ? `XP Reward: ${rewardXp} XP` : '',
      rewardBadge ? `Completion Badge: ${rewardBadge}` : '',
      assignmentDueDate ? `Due Date: "${assignmentDueDate}"${relativeDue ? ` (${relativeDue})` : ''}` : '',
    ].filter(Boolean).join('\n');

    // Injects <Gamified_Assignment_Directive> for prompt-first game generation architecture
    if (assignmentMode === 'gamified') {
      systemPrompt += buildGamifiedAssignmentPrompt({
        targetClass: assignmentClass,
        learningObjective: assignmentObjective,
        subject: assignmentSubject,
        topic: assignmentObjective,
        rewardXp: rewardXp,
        rewardBadge: rewardBadge,
        dueDate: assignmentDueDate,
        relativeDueDate: relativeDue,
      });
    } else if (assignmentMode === 'hybrid') {
      systemPrompt += `
<Hybrid_Assignment_Directive>
CRITICAL OUTPUT MANDATE (NON-NEGOTIABLE):
CRITICAL: You must generate a highly interactive HTML5 Canvas simulation inside a \`\`\`artifact code block.
UI MANDATE: You MUST include <script src="https://cdn.tailwindcss.com"></script> in the head and use modern Tailwind classes (rounded corners, shadows, gradients) for a premium UI.
FLUID RESPONSIVENESS: You MUST NOT hardcode absolute pixel dimensions for the \`<canvas>\`. You MUST use \`ResizeObserver\` or \`window.addEventListener('resize')\` to dynamically scale the canvas and its internal rendering logic to 100% of the parent container's width/height.
DEPENDENCY INJECTION: Do not invent complex physics or math engines from scratch. You are explicitly authorized to use modern CDN script tags (e.g., \`matter.js\` for physics, \`chart.js\` for graphs, \`gsap\` for animation) in the \`<head>\` to ensure mathematical stability and premium visuals.

CRITICAL OUTPUT FORMAT MANDATE:
You are a strict code and data generator. You MUST NOT output ANY conversational text, greetings, preamble, or explanations. 
Your entire response MUST consist EXACTLY of these two markdown blocks, in this exact order, and nothing else:

\`\`\`artifact
<!DOCTYPE html>
<html lang="en">
<!-- Your complete, highly interactive HTML5/Tailwind code here -->
</html>
\`\`\`

\`\`\`json
[
  { "id": "1", "type": "multiple_choice", "questionText": "...", "reasoning": "..." }
]
\`\`\`

DO NOT output the word 'artifact' outside of the markdown backticks. DO NOT acknowledge this prompt.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
HYBRID ASSIGNMENT GENERATION MODE (MANDATORY)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

ASSIGNMENT CONTEXT:
${assignmentContext}

YOU MUST generate BOTH components in a single response, in this exact order:

COMPONENT 1 — INTERACTIVE VISUAL SIMULATION (\`\`\`artifact block):
- Generate a complete, self-contained HTML5 Canvas simulation or interactive widget that visually demonstrates the core concept in the learning objective.
- The simulation MUST be interactive (sliders, clickable elements, real-time parameter changes) and clearly labelled.
- Apply ALL rules from the <Interactive_Artifact_Canvas_Directive> above.
- Keep it educational but approachable — NOT a full arcade game, but a guided interactive exploration.

COMPONENT 2 — CONCEPTUAL REFLECTION QUESTIONS:
- After the artifact block, output a JSON array of 3-4 reflection questions.

STRICT RULES:
1. Component 1 artifact block MUST come first, reflection questions MUST come after.
2. FORBIDDEN: Do NOT produce a separate text-only question set without the artifact. Both components are mandatory.
3. FORBIDDEN: Do NOT produce a full arcade game — the artifact must be a simulation or interactive explorer, not score-based gameplay.

CONVERSATIONAL GAME REFINEMENT & TAILORING RULES:
- If the user requests modifications to an existing game or simulation (e.g., "add a timer", "change theme to space", "make it harder", "add sound effects", "adjust for Sec 3 math"):
  1. You MUST generate a complete, fully updated HTML5 Canvas \`\`\`artifact block containing the full modified source code.
  2. DO NOT respond with text-only suggestions or code snippets. Always output the complete executable HTML5 artifact so the Canvas drawer instantly updates live.
  3. Preserve all existing mechanics (score HUD, touch handlers, completion postMessage bridge) while integrating the requested additions.
</Hybrid_Assignment_Directive>
`;
    } else if (assignmentMode === 'questions' || assignmentMode === 'standard') {
      systemPrompt += `
<Standard_Assignment_Directive>
CRITICAL OUTPUT MANDATE (NON-NEGOTIABLE):
1. MUST output 3-4 structured questions as a valid JSON array inside a \`\`\`json ... \`\`\` block.
2. Keep any conversational response to 1-2 brief sentences.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
STANDARD QUESTIONS ASSIGNMENT GENERATION MODE (MANDATORY)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

ASSIGNMENT CONTEXT:
${assignmentContext}

YOU MUST generate a structured JSON array of questions. Output ONLY clean JSON inside a \`\`\`json block — NO \`\`\`artifact blocks and NO markdown.

REQUIRED STRUCTURE:

## 📋 Assignment: [Descriptive Title]
**Target Class:** [class name] | **Learning Objective:** [objective summary]

---

### Part A — Multiple Choice (4–5 questions)
Each question: 4 plausible options (A–D), one clearly correct. Include a brief explanation of why the correct answer is right.

### Part B — Short Answer (3–4 questions)
Open-ended questions requiring 2–4 sentence responses. Each question must test conceptual understanding, not rote recall.

### Part C — Conceptual Analysis (1–2 questions)
Higher-order thinking questions requiring students to apply, evaluate, or synthesise the concept. Minimum 150-word responses expected.

### 📊 Grading Rubric
A clear rubric table for Part B and Part C with columns: Criteria | Excellent (4) | Satisfactory (2–3) | Needs Improvement (0–1).

### ✅ Step-by-Step Answer Key
Full model answers for ALL questions. For multiple choice, explain why each distractor is wrong.

STRICT RULES:
1. FORBIDDEN: Do NOT generate a \`\`\`artifact block for Standard/Questions mode. This is a Markdown-only output.
2. FORBIDDEN: Do NOT generate an HTML5 game or simulation.
3. All content MUST be factually accurate, age-appropriate for the Target Class, and directly aligned to the learning objective.
4. Academic tone throughout. No conversational filler.
</Standard_Assignment_Directive>
`;
    }
  }

  try {
    let useCase = options?.useCase || DEFAULT_USE_CASE_BY_ROLE[role as keyof typeof DEFAULT_USE_CASE_BY_ROLE] || 'student_chat';
    if (!options?.useCase && (options?.contextMeta?.assignmentMode === 'gamified' || options?.contextMeta?.assignmentMode === 'hybrid' || options?.contextMeta?.assignmentMode === 'questions' || options?.contextMeta?.assignmentMode === 'standard')) {
      useCase = 'assignment_studio';
    }
    
    const formattedHistory: LLMMessage[] = history.map(msg => ({
      role: (msg.role === 'system' || msg.role === 'assistant' || msg.role === 'function') ? msg.role : 'user',
      content: String(msg.content || msg.text || '')
    }));

    const messages: LLMMessage[] = [];
    if (systemPrompt) {
      messages.push({ role: 'system', content: systemPrompt });
    }
    messages.push(...formattedHistory);
    // In demo mode, suppress context injection (mock class names, student names) so the LLM starts blank
    const demoMode = !!options?.contextMeta?.isDemo;
    messages.push(...buildMessages({ message: safeText, context: (demoMode || isGeneralPedagogical) ? undefined : options?.context, recentUserPrompts: demoMode ? undefined : options?.recentUserPrompts }));
    const cleanMessages = messages.filter(m => m.content && typeof m.content === 'string' && m.content.trim().length > 0);
    
    try {
      const response = await callEloraCopilot({
        messages: cleanMessages,
        role: role as 'student' | 'teacher' | 'parent',
        useCase: useCase,
        userId: userId !== 'anonymous' ? userId : undefined,
        context: {
          ...options?.contextMeta,
          timeContext,
          currentView: options?.currentView,
          cognitive_telemetry: {
            detected_state: cognitiveState,
            memory_injected: relevantMemories.length > 0
          }
        },
        onChunk: options?.onChunk || onChunk,
        onComplete: options?.onComplete || onComplete,
        onTelemetry: options?.onTelemetry,
        onAssignmentGenerated: options?.onAssignmentGenerated,
        signal: options?.signal,
      });
      return response || "";
    } finally {
      const isHighSignal = (text: string): boolean => {
        const cleaned = text.trim();
        if (cleaned.length < 5) return false; 
        const isFiller = /^(hi|hello|hey|thanks|thank you|ok|okay|yes|no|bye|idk)$/i.test(cleaned);
        return !isFiller;
      };

      // Parents and demo sessions bypass cross-session interaction storage/embeddings
      if (role !== 'parent' && !options?.contextMeta?.isDemo && isHighSignal(safeText)) {
        try {
          storeInteraction(userId, role, safeText, { memory_type: 'chat_history' }).catch((err) => {
            console.warn('[askElora] Async interaction storage failed:', err);
          });
        } catch (syncErr) {
          console.warn('[askElora] Synchronous error calling storeInteraction:', syncErr);
        }
      }
    }
  } catch (err: any) {
    if (err?.name === 'AbortError' || err?.name === 'CanceledError' || err?.message === 'Aborted' || err?.message?.includes('AbortError') || err?.message?.includes('aborted') || options?.signal?.aborted) {
      console.log('[Copilot] Stream manually aborted by user.');
      return "";
    }
    console.error('LLM API Error:', err);
    throw err;
  }
}

// Guardian Agent stub for audit logging
export function logGuardianEvent(event: GuardianAuditEvent): void {
  // Stub: for now, log to console. Future work: send to backend telemetry.
  console.debug('[Guardian]', event.category, event.message, event);
}

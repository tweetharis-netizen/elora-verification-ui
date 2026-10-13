import type { Request, Response } from 'express';
import { db } from '../database.js';
import { isUseCase } from '../../src/lib/llm/config.js';
import { llmRouter, LLMTemporarilyUnavailableError } from '../../src/lib/llm/router.js';
import type { LLMMessage, UseCase, UserRole } from '../../src/lib/llm/types.js';
import { normalizeReferenceMentions } from '../../src/lib/mentions/referenceMentions.js';
import type { AuthRequest } from '../middleware/auth.js';
import { canUserAccessClass } from '../services/classroomAuth.js';
import { compileSystemPrompt } from '../services/promptEngine.js';
import { privacyFirewall } from '../services/securityFirewall.js';
import { semanticRouter } from '../services/semanticRouter.js';
import { getAiTelemetryStats } from '../llm/telemetry.js';
import { getKnowledgeGraph } from '../services/memoryStore.js';
import { memoryTools, handleMemoryToolCall } from '../lib/mcpMemoryBridge.js';
import { initWorkspaceClient, handleWorkspaceToolCall, isWorkspaceInitialized, isGoogleWorkspaceConfigured, getActiveWorkspaceTools } from '../lib/mcpWorkspaceBridge.js';
import { checkSemanticCache, setSemanticCache } from '../services/cacheService.js';
import { getStudentLearningProfile } from '../services/learningProfileService.js';

const USER_ROLES: UserRole[] = ['teacher', 'student', 'parent'];

export const getLlmStatusHandler = async (_req: Request, res: Response): Promise<void> => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  const env = process.env;
  const availableProviders: string[] = [];
  if (env.GROQ_API_KEY || env.ELORA_GROQ_API_KEY || env.ELORA_LLM_GROQ_API_KEY) availableProviders.push('groq');
  if (env.GEMINI_API_KEY || env.ELORA_GEMINI_API_KEY || env.ELORA_LLM_GEMINI_API_KEY) availableProviders.push('gemini');
  if (env.PLUGSKY_API_KEY || env.ELORA_PLUGSKY_API_KEY || env.ELORA_LLM_PLUGSKY_API_KEY) availableProviders.push('plugsky');
  if (env.EDENAI_API_KEY || env.ELORA_EDENAI_API_KEY || env.ELORA_LLM_EDENAI_API_KEY) availableProviders.push('edenai');
  if (env.OPENROUTER_API_KEY || env.ELORA_OPENROUTER_API_KEY || env.ELORA_LLM_OPENROUTER_API_KEY || env.OPENAI_API_KEY) availableProviders.push('openrouter');
  if (env.COHERE_API_KEY || env.ELORA_COHERE_API_KEY) availableProviders.push('cohere');
  if (env.NVIDIA_API_KEY || env.ELORA_NVIDIA_API_KEY || env.ELORA_LLM_NVIDIA_API_KEY) availableProviders.push('nvidia');
  if (env.CEREBRAS_API_KEY || env.ELORA_CEREBRAS_API_KEY || env.ELORA_LLM_API_KEY) availableProviders.push('cerebras');
  if (env.SAMBANOVA_API_KEY || env.ELORA_SAMBANOVA_API_KEY || env.ELORA_LLM_API_KEY) availableProviders.push('sambanova');
  if (env.DEEPSEEK_API_KEY || env.ELORA_DEEPSEEK_API_KEY || env.ELORA_LLM_API_KEY) availableProviders.push('deepseek');
  if (env.ZAI_API_KEY || env.ELORA_ZAI_API_KEY || env.ELORA_LLM_API_KEY) availableProviders.push('zai');
  if (env.MOONSHOT_API_KEY) availableProviders.push('moonshot');

  const hasKeys = availableProviders.length > 0 || !!env.ELORA_LLM_API_KEY || !!env.API_KEY;

  res.status(200).json({
    hasKeys,
    status: hasKeys ? 'online' : 'offline',
    providers: availableProviders,
  });
};

export const getLlmTelemetryHandler = async (_req: Request, res: Response): Promise<void> => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  const stats = getAiTelemetryStats();
  res.status(200).json(stats);
};

export const postEmbedLLMHandler = async (_req: AuthRequest, res: Response): Promise<void> => {
  res.status(200).json({ success: true, embedding: [], disabled: true });
};


const isRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
};

const isUserRole = (value: unknown): value is UserRole => {
  return typeof value === 'string' && USER_ROLES.includes(value as UserRole);
};

const isLLMMessage = (value: unknown): value is LLMMessage => {
  if (!isRecord(value)) {
    return false;
  }

  return (
    (value.role === 'system' || value.role === 'user' || value.role === 'assistant') &&
    typeof value.content === 'string'
  );
};

const isLLMMessageArray = (value: unknown): value is LLMMessage[] => {
  return Array.isArray(value) && value.every((entry) => isLLMMessage(entry));
};

const normalizeContext = (value: unknown): Record<string, unknown> | undefined => {
  if (!isRecord(value)) {
    return undefined;
  }

  const context = { ...value };
  if ('referenceMentions' in context) {
    context.referenceMentions = normalizeReferenceMentions(context.referenceMentions);
  }

  return context;
};

const USE_CASE_SUGGESTIONS: Record<UseCase, string[]> = {
  teacher_chat: [
    'Show me who needs attention this week.',
    'Turn this into a short classroom action list.',
    'Draft a parent update for priority students.',
  ],
  teacher_planning: [
    'Turn this into a detailed 30-minute lesson.',
    'Add differentiation for mixed-ability learners.',
    'Draft a quick exit ticket for this lesson.',
  ],
  teacher_unit_planner: [
    'Turn week 1 into detailed lessons.',
    'Draft a quiz for topic X.',
    'Add checkpoint assessments by week.',
  ],
  teacher_data_triage: [
    'Turn this into a small-group plan.',
    'Draft parent messages for struggling students.',
    'Prioritise interventions for next week.',
  ],
  student_chat: [
    'Give me one practice question now.',
    'Summarise this topic in 3 points.',
    'Help me plan what to revise next.',
  ],
  student_study_help: [
    'Give me one easier practice question first.',
    'Now ask me a harder follow-up question.',
    'Summarise what I should revise tonight.',
  ],
  student_study_mode: [
    'Ask me a harder question.',
    'Give me a mixed mini-quiz.',
    'Summarise what I have learned so far.',
  ],
  parent_chat: [
    'Draft a message to the teacher about this.',
    'Suggest questions for the next meeting.',
    'Outline a 1-week support plan at home.',
  ],
  parent_support_mode: [
    'Draft a message to the teacher about this.',
    'Suggest questions for the next meeting.',
    'Outline a 1-week support plan at home.',
  ],
  grading_feedback: [
    'Rewrite this feedback for a gentler tone.',
    'Convert this into rubric-aligned bullets.',
    'Add one actionable next step for the student.',
  ],
  content_generation: [
    'Adapt this for a shorter lesson.',
    'Create a higher-difficulty version.',
    'Add a quick assessment section.',
  ],
  rag_query: [
    'Show the evidence used for this answer.',
    'Summarise the key facts in simple terms.',
    'List what additional data would improve confidence.',
  ],
  teacher_wizard_copilot: [
    'Suggest different objectives.',
    'Make the tasks harder.',
    'Add an exit ticket.',
  ],
  generate_artifact: [],
  interactive_canvas: [],
  artifact_canvas: [],
  assignment_studio: [],
  large_context_analysis: [],
};

const extractLastUserMessage = (messages: LLMMessage[]): string => {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message.role === 'user' && message.content.trim().length > 0) {
      return message.content.trim();
    }
  }

  return '';
};

const determineOptimalModel = (prompt: string, history: LLMMessage[]): { provider: any; model: string; thinkingBudget?: number } => {
  const envModel = process.env.ELORA_GEMINI_MODEL || process.env.GEMINI_MODEL;
  if (envModel) {
    return { provider: 'gemini', model: envModel.trim() };
  }
  return { provider: 'gemini', model: 'gemini-2.5-flash', thinkingBudget: 0 };
};

const isLikelyVaguePrompt = ({
  useCase,
  userMessage,
}: {
  useCase: UseCase;
  userMessage: string;
}): boolean => {
  const lower = userMessage.toLowerCase();
  const compactLength = lower.replace(/\s+/g, ' ').trim().length;

  if (compactLength === 0) {
    return true;
  }

  if (useCase === 'teacher_unit_planner') {
    return compactLength < 80 || /plan a unit for me|help me plan a unit/.test(lower);
  }

  if (useCase === 'teacher_data_triage') {
    return compactLength < 60 || /class is struggling|students are weak/.test(lower);
  }

  if (useCase === 'student_study_mode') {
    return compactLength < 70 || /bad at math|bad at maths|need help with math/.test(lower);
  }

  if (useCase === 'parent_support_mode') {
    return compactLength < 75 || /worried about my child|need help as a parent/.test(lower);
  }

  return false;
};

const buildClarificationFallback = (useCase: UseCase): string => {
  if (useCase === 'teacher_unit_planner') {
    return 'To plan your unit well, could you share the subject/topic, number of weeks, exam date, and typical lesson length?';
  }

  if (useCase === 'teacher_data_triage') {
    return 'Could you share which class and topic are most affected, plus what signals you are seeing (low quiz scores, missing work, or confidence drops)?';
  }

  if (useCase === 'student_study_mode') {
    return 'I can run a study session. Which topic do you want to practise first, and what level are you at?';
  }

  if (useCase === 'parent_support_mode') {
    return 'I can help you prepare. What is your main concern right now, and what outcome do you want from the meeting?';
  }

  return 'Could you share a bit more detail so I can tailor this for your context?';
};

const buildDegradedModeContent = ({
  useCase,
  role,
  userMessage,
}: {
  useCase: UseCase;
  role: UserRole;
  userMessage: string;
}): string => {
  if (isLikelyVaguePrompt({ useCase, userMessage })) {
    return buildClarificationFallback(useCase);
  }

  const baseByUseCase: Partial<Record<UseCase, string>> = {
    teacher_chat: 'Quick teacher triage: identify the students with missing work, low recent performance, and low participation, then plan targeted follow-up for each group.',
    teacher_planning: 'Starter lesson frame: define one clear objective, add a 5-minute diagnostic check, run guided practice, then close with a short exit ticket.',
    teacher_unit_planner: 'Starter unit outline: set weekly goals, map lesson themes per week, and place assessment checkpoints to track progress toward the exam.',
    teacher_data_triage: 'Targeted intervention plan: group learners by topic gap and confidence level, assign focused practice, and monitor outcomes with a short weekly checkpoint.',
    student_chat: 'Simple study step: focus on one concept at a time, learn the method, then do a short practice set and review mistakes.',
    student_study_help: 'I cannot predict grades, but I can help you improve. Start with your weakest topic, do 2-3 guided questions, then review errors and retry.',
    student_study_mode: 'Great, let us start practice. First question: for the topic you selected, explain the core rule in one sentence, then I will check it and raise or lower difficulty.',
    parent_chat: 'Parent support plan: set a calm homework routine, check in on confidence daily, and partner with the teacher using clear and respectful updates.',
    parent_support_mode: 'Meeting coach plan: prepare your key concerns, share concrete examples, and agree with the teacher on one short support plan for this week.',
  };

  const defaultBase = "I am Elora, ready to help. How can I support your learning or teaching right now?";

  const baseText = baseByUseCase[useCase] ?? defaultBase;
  const suggestions = USE_CASE_SUGGESTIONS[useCase] ?? USE_CASE_SUGGESTIONS.parent_chat;

  return [
    baseText,
    '',
    'Suggestions:',
    ...suggestions.slice(0, 3).map((entry) => `- ${entry}`),
  ].join('\n');
};

export const postUseCaseLLMHandler = async (req: AuthRequest, res: Response): Promise<void> => {
  const rawUseCase = req.body?.useCase || req.params.useCase;
  if (rawUseCase === 'embed') {
    res.status(200).json({ success: true, embedding: [], disabled: true });
    return;
  }
  if (!isUseCase(rawUseCase)) {
    res.status(400).json({ error: 'Invalid useCase path parameter.' });
    return;
  }

  const { role: requestedRole, messages, context, temperature } = req.body ?? {};

  if (!req.user || !req.user.id || !isUserRole(req.user.role)) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  if (!isUserRole(requestedRole)) {
    res.status(400).json({ error: 'Field "role" must be one of teacher, student, parent.' });
    return;
  }

  if (requestedRole !== req.user.role) {
    res.status(403).json({ error: 'Role mismatch for authenticated request.' });
    return;
  }

  if (!isLLMMessageArray(messages)) {
    res.status(400).json({ error: 'Field "messages" must be an array of { role, content }.' });
    return;
  }

  // Identity and role are server-derived. Body fields cannot select an account.
  const role: UserRole = req.user.role;
  const authRole: UserRole = req.user.role;
  const resolvedUserId = req.user.id;
  const normalizedContext = normalizeContext(context);
  const normalizedMentions = Array.isArray(normalizedContext?.referenceMentions)
    ? normalizedContext.referenceMentions
    : [];
  let streamStarted = false;

  try {
    // ── Failsafe: temp-conversation guard ──────────────────────────────────
    // If the client sends a conversationId prefixed with 'temp-' it is an
    // optimistic client-side placeholder that has no persisted DB row yet.
    // Wrap any DB operations involving it in a soft try-catch so transient
    // DB lock / foreign-key errors NEVER prevent the AI stream from reaching
    // the client. The LLM call always proceeds regardless of persistence state.
    const rawConversationId: string | undefined =
      typeof req.body?.conversationId === 'string' ? req.body.conversationId : undefined;
    const isTempConversation = rawConversationId?.startsWith('temp-') ?? false;
    if (isTempConversation) {
      console.warn(
        '[llm-route][temp-conv] Received temp conversationId:',
        rawConversationId,
        '— any DB persistence for this turn will be attempted in a non-blocking soft try-catch.'
      );
    }

    const isStream = req.body?.stream === true;

    if (isStream) {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders();

      // Fire a silent heartbeat to satisfy any network proxies
      res.write(': heartbeat\n\n');

      // Stream immediate visual status event to improve TTFT perception
      res.write(`data: ${JSON.stringify({ type: "status", message: "Analyzing..." })}\n\n`);

      if (typeof (res as any).flush === 'function') (res as any).flush();
    }

    // ── Stage: PII sanitization ────────────────────────────────────────────
    // Pass every user-role message through the dual-stage firewall (regex + NER).
    // Platform-authored system messages are intentionally skipped.
    let sanitizedMessages: LLMMessage[];
    try {
      sanitizedMessages = await Promise.all(
        messages.map(async (msg: LLMMessage): Promise<LLMMessage> => {
          if (msg.role !== 'user') return msg;
          const sanitizedContent = await privacyFirewall.sanitize(msg.content);
          return { role: msg.role, content: sanitizedContent };
        }),
      );
    } catch (err) {
      console.error('[privacy-firewall] unexpected error, falling back to raw prompt', err);
      sanitizedMessages = messages;
    }

    // ── Stage: Embedding-Based Semantic Cache Check (Cosine Similarity > 0.95) ──────
    const rawLastUserPrompt = [...sanitizedMessages].reverse().find((m) => m.role === 'user')?.content ?? '';
    const cleanUserPrompt = rawLastUserPrompt.replace(/^\[System Context:[\s\S]*?\]\s*\n*/gi, '').trim();

    // Extract activeContext if embedded in prompt tag or passed in req.body.context
    const contextMatch = rawLastUserPrompt.match(/^\[System Context:\s*(?:User is currently on\s*)?([\s\S]*?)\]/i);
    const extractedContext = contextMatch ? contextMatch[1].trim() : undefined;
    const activeContext = (typeof req.body?.context?.activeContext === 'string' && req.body.context.activeContext.trim().length > 0)
      ? req.body.context.activeContext.trim()
      : (extractedContext || 'global');

    const lowerPrompt = cleanUserPrompt.toLowerCase();
    const isBypassedFromCache =
      rawUseCase === 'teacher_chat' ||
      rawUseCase === 'student_chat' ||
      rawUseCase === 'parent_chat' ||
      rawUseCase === 'assignment_studio' ||
      rawUseCase === 'artifact_canvas' ||
      rawUseCase === 'generate_artifact' ||
      rawUseCase === 'interactive_canvas' ||
      rawUseCase === 'teacher_wizard_copilot' ||
      rawUseCase === 'content_generation' ||
      lowerPrompt.includes('assignment') ||
      lowerPrompt.includes('create assignment') ||
      lowerPrompt.includes('generate assignment') ||
      lowerPrompt.includes('artifact');

    if (!isBypassedFromCache) {
      const cacheCheck = await checkSemanticCache(rawUseCase, cleanUserPrompt, resolvedUserId, activeContext);
      if (cacheCheck.hit && cacheCheck.response) {
        console.info(`[SemanticCache] Replaying cached response for useCase: ${rawUseCase}`);
        if (isStream) {
          res.write(`data: ${JSON.stringify({ chunk: cacheCheck.response, text: cacheCheck.response })}\n\n`);
          res.write(`data: ${JSON.stringify({ final: true, reviewUsed: false, cognitive_telemetry: { semanticCacheHit: true } })}\n\n`);
          res.write('data: [DONE]\n\n');
          res.end();
          return;
        }

        res.status(200).json({
          content: cacheCheck.response,
          reviewUsed: false,
          cognitive_telemetry: { semanticCacheHit: true },
        });
        return;
      }
    } else {
      console.info(`[SemanticCache] BYPASSED for conversational/mutation request (useCase: ${rawUseCase})`);
    }

    // ── Stage: Local Semantic Router ─────────────────────────────────────────
    // If useCase is explicitly passed in the request body or path (e.g. artifact_canvas, teacher_chat, assignment_studio),
    // DIRECTLY skip pre-flight classification/routing to eliminate rate-limit errors and delays.
    const hasExplicitUseCase = Boolean(rawUseCase && typeof rawUseCase === 'string' && rawUseCase.length > 0);
    let route = 'escalate_llm';

    if (!hasExplicitUseCase) {
      const lastUserText = [...sanitizedMessages].reverse().find((m) => m.role === 'user')?.content ?? '';
      try {
        const routePromise = semanticRouter.determineRoute(lastUserText);
        let timeoutId: any;
        const timeoutPromise = new Promise<string>((_, reject) => {
          timeoutId = setTimeout(() => reject(new Error('LLM request timed out')), 4000);
        });
        route = await Promise.race([routePromise, timeoutPromise]).finally(() => {
          if (timeoutId) clearTimeout(timeoutId);
        });
      } catch (routerErr) {
        console.warn('[semantic-router] Timed out or failed, using local regex routing fallback');
        route = 'escalate_llm';
      }
    }

    if (route !== 'escalate_llm') {
      const localAnswer = semanticRouter.localResponses[route] ?? '';
      console.info('[semantic-router] local hit', { route, useCase: rawUseCase, role });

      if (isStream) {
        // Emit the local answer as a single chunk then close the SSE stream.
        res.write(`data: ${JSON.stringify({ chunk: localAnswer, text: localAnswer })}\n\n`);
        res.write(`data: ${JSON.stringify({ final: true, reviewUsed: false, reviewOutcome: undefined, reviewRemarks: undefined, cognitive_telemetry: {} })}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
        return;
      }

      // Non-stream: mirror the exact shape returned by the cloud LLM path.
      res.status(200).json({
        content: localAnswer,
        reviewUsed: false,
        reviewOutcome: undefined,
        reviewRemarks: undefined,
        cognitive_telemetry: {},
      });
      return;
    }

    // ── Stage: Persona prefix ─────────────────────────────────────────────
    // Inject the multi-role persona prefix as the first message in the conversation.
    // This is additive: the existing buildSystemPrompt logic in llmRouter runs after.
    let stateAwareness = "";
    if (req.body.appContext) {
      stateAwareness = `\n[LIVE CONTEXT]: The user is currently viewing route: ${req.body.appContext.activeRoute || 'unknown'}. Active Class ID: ${req.body.appContext.selectedClassId || 'none'}. Use this situational awareness to predict their needs without asking for basic details.`;
    }

    const classId = req.body.classId || req.body.appContext?.selectedClassId || req.body.appContext?.classId || (normalizedContext as any)?.classId || (normalizedContext as any)?.selectedClassId;

    let documentContext = "";
    try {
      const canReadClassKnowledge = typeof classId === 'string'
        && await canUserAccessClass(req.user!.id, role, classId);
      if (!canReadClassKnowledge) {
        documentContext = "";
      } else {
        const docs = db.prepare("SELECT COALESCE(file_name, filename, 'Untitled') AS filename, COALESCE(filename, file_name, 'Untitled') AS file_name, COALESCE(extracted_text, content, '') AS extracted_text FROM class_knowledge WHERE class_id = ?").all(classId) as Array<{ file_name?: string, filename?: string, extracted_text: string }>;
      if (docs && docs.length > 0) {
        if (role === 'student') {
          documentContext = "\n\n<KNOWLEDGE_BASE>\nThe following syllabus and course materials have been provided by the teacher for this class. Rely strictly on these documents to answer the student's questions regarding class rules, schedules, and materials:\n" +
            docs.map(d => `--- DOCUMENT: ${d.file_name || d.filename || 'Untitled'} ---\n${d.extracted_text.slice(0, 15000)}`).join('\n\n') +
            "\n</KNOWLEDGE_BASE>";
        } else {
          documentContext = "\n\n<KNOWLEDGE_BASE>\nThe following uploaded syllabus/documents are available for this class:\n" +
            docs.map(d => `--- DOCUMENT: ${d.file_name || d.filename || 'Untitled'} ---\n${d.extracted_text.slice(0, 15000)}`).join('\n\n') +
            "\n</KNOWLEDGE_BASE>";
        }
      }
      }
    } catch (err) {
      console.warn('[llm-route] Knowledge base context injection skipped:', err);
    }

    // ── Context Hierarchy: Priority Weighting for Active Screen Context ─────
    let systemContextPriorityBlock = "";
    const activeUserMsgObj = sanitizedMessages.filter(m => m.role === 'user').pop();
    const systemContextMatch = activeUserMsgObj?.content.match(/^\[System Context: (.*?)\]/i);
    if (systemContextMatch) {
      systemContextPriorityBlock = `\n\n[IMMEDIATE ACTIVE SCREEN CONTEXT (HIGHEST PRIORITY)]: The user is currently looking at "${systemContextMatch[1]}". You MUST prioritize this active view context above older global chat history turns when formulating your response.`;
    }

    const assignmentMode = (normalizedContext as any)?.assignmentMode || req.body?.contextMeta?.assignmentMode || req.body?.assignmentMode || req.body?.context?.assignmentMode || 'standard';

    const referrer = (req.headers.referer || req.headers.referrer || '') as string;
    const isStudioRequest =
      rawUseCase === 'assignment_studio' ||
      req.params?.useCase === 'assignment_studio' ||
      req.path?.includes('assignment_studio') ||
      referrer.includes('/assignments/studio') ||
      referrer.includes('assignment_studio');

    let teacherClassContextBlock = "";
    if (role === 'teacher' && (req.user?.id || resolvedUserId)) {
      const effectiveTeacherId = req.user?.id || resolvedUserId;
      const effectiveClassId = (normalizedContext as any)?.selectedClassId || (normalizedContext as any)?.activeClassId || (req.body?.contextMeta as any)?.selectedClassId;
      try {
        const { buildTeacherClassContextText } = await import('../services/teacherClassContext.js');
        teacherClassContextBlock = "\n" + await buildTeacherClassContextText(effectiveTeacherId, effectiveClassId);
      } catch (err) {
        console.warn('[llm-route] Failed to build teacher class context:', err);
      }
    }

    const personaPrefix = compileSystemPrompt({
      role: role as 'teacher' | 'student' | 'admin' | 'parent',
      userDisplayName: req.user?.name ?? 'User',
      subjectContext: typeof normalizedContext?.subjectContext === 'string'
        ? normalizedContext.subjectContext
        : undefined,
      deviceContext: req.deviceContext,
      isStudio: isStudioRequest,
      assignmentMode: assignmentMode,
      learnerEvidenceProfile: role === 'student' && req.user?.id
        ? await getStudentLearningProfile(req.user.id)
        : (role === 'student' && resolvedUserId ? await getStudentLearningProfile(resolvedUserId) : undefined),
    }) + stateAwareness + documentContext + systemContextPriorityBlock + teacherClassContextBlock;

    let knowledgeContext = "";
    try {
      const summary = await getKnowledgeGraph(resolvedUserId);
      if (summary) {
        knowledgeContext = `\n[PERSISTENT KNOWLEDGE GRAPH]:\n${summary}`;
      }
    } catch (e) {
      console.warn('[llm-route] Failed to fetch knowledge graph:', e);
    }

    // ── Token Sliding Window: Prune oldest history first while preserving screen context & active prompt
    let prunedMessages = [...sanitizedMessages];
    const MAX_HISTORY_PAYLOAD_CHARS = 12000;
    let totalPayloadChars = prunedMessages.reduce((sum, m) => sum + m.content.length, 0);

    if (totalPayloadChars > MAX_HISTORY_PAYLOAD_CHARS && prunedMessages.length > 2) {
      const activeUserTurn = prunedMessages.pop()!;
      while (prunedMessages.length > 1 && totalPayloadChars > MAX_HISTORY_PAYLOAD_CHARS) {
        const dropped = prunedMessages.shift();
        if (dropped) totalPayloadChars -= dropped.content.length;
      }
      prunedMessages.push(activeUserTurn);
    }

    const messagesWithPersona: LLMMessage[] = [
      { role: 'system', content: personaPrefix + knowledgeContext },
      ...prunedMessages,
    ];

    let finalUseCase = rawUseCase as UseCase;

    if (isStudioRequest || finalUseCase === 'assignment_studio') {
      finalUseCase = 'assignment_studio';
      if (assignmentMode === 'standard' || assignmentMode === 'questions') {
        messagesWithPersona.push({
          role: 'system',
          content: `STRICT ASSIGNMENT STUDIO CONTRACT: You are generating an assignment. You MUST return ONLY a raw JSON object and absolutely NO conversational filler (e.g., "Here is your assignment..."). Do NOT output any introductory markdown preamble or conversational text outside of the JSON object. You MUST output valid JSON matching the exact schema: { "title": string, "description": string, "content": string, "questions": Array<{ "id": string, "questionText": string, "type": string, "options"?: string[], "correctAnswer"?: string }> }. CRITICAL: You must return strictly valid JSON. ALL newlines inside string values MUST be escaped as \\n. DO NOT use raw line breaks, tabs, or unescaped control characters inside any JSON string.`
        });
      }
    }

    // ── STEP 1: DYNAMIC INTENT ROUTING ──────────────────────────────────────
    const latestUserMsg = sanitizedMessages.filter(m => m.role === 'user').pop()?.content || '';

    const optimalModelConfig = determineOptimalModel(latestUserMsg, sanitizedMessages);

    const hasGameIntent = /(game|simulation|interactive|canvas)/i.test(latestUserMsg);

    if (hasGameIntent && ['teacher_chat', 'student_chat', 'parent_chat'].includes(finalUseCase)) {
      finalUseCase = 'artifact_canvas';
      messagesWithPersona.push({
        role: 'system',
        content: `[Hybrid_Assignment_Directive]: Respond strictly with an HTML artifact containing a tailwind-styled fluid canvas game or simulation. You must format your response wrapped inside an \`\`\`artifact ... \`\`\` block.

TELEMETRY & SCORING: Your simulation MUST track the user's progress. You MUST inject this exact function to report data back to the platform:
\`\`\`javascript
function emitEloraTelemetry(score, maxScore, isComplete, customEventName) {
  window.parent.postMessage({ type: 'ELORA_TELEMETRY', payload: { score, maxScore, isComplete, customEventName } }, '*');
}
\`\`\`
Call this function whenever the user completes a task, updates their score, or finishes the simulation.`
      });
    }

    let finalTemperature = typeof temperature === 'number' ? temperature : undefined;

    if (finalUseCase === 'artifact_canvas' || finalUseCase === 'generate_artifact' || finalUseCase === 'interactive_canvas') {
      finalTemperature = typeof temperature === 'number' ? temperature : 0.25;
    }

    // ── Tool Scoping & Conditional Workspace Init ────────────────────────────
    // Only pay the init cost when the request explicitly requires workspace functionality
    // (e.g. workspace queries, Google Drive / Calendar mentions, or workspace flags).
    // Eliminates unnecessary 5s MCP startup overhead and token pollution on standard chat requests.
    const isWorkspaceRequest = Boolean(
      (normalizedContext as any)?.isWorkspaceRequest === true ||
      finalUseCase === 'rag_query' ||
      /(@workspace|google\s*drive|drive\s*file|google\s*doc|google\s*sheet|calendar)/i.test(latestUserMsg) ||
      (Array.isArray(normalizedMentions) && normalizedMentions.some((m: any) => m.type === 'file' || m.type === 'workspace'))
    );

    let workspaceTools: any[] = [];
    if (isWorkspaceRequest) {
      if (isWorkspaceInitialized()) {
        // Fast path: already running — grab cached tools
        workspaceTools = getActiveWorkspaceTools();
      } else if (isGoogleWorkspaceConfigured()) {
        // Safe lazy init only when explicitly needed by this request
        try {
          const wsRes = await initWorkspaceClient();
          workspaceTools = wsRes.tools || [];
        } catch (wsErr) {
          console.warn('[llm-controller] Non-blocking MCP workspace init skipped:', wsErr);
        }
      }
    }

    // Scoped tool set based on request type
    let combinedTools: any[] = [];
    if (isStudioRequest || finalUseCase === 'assignment_studio') {
      // Studio requests return strict JSON only
      combinedTools = [];
    } else if (finalUseCase === 'artifact_canvas' || finalUseCase === 'generate_artifact' || finalUseCase === 'interactive_canvas') {
      // Artifact/canvas requests generate visual code/simulations only
      combinedTools = [];
    } else if (isWorkspaceRequest) {
      // Workspace queries get memory tools + workspace MCP tools
      combinedTools = [...memoryTools, ...workspaceTools];
    } else {
      // Standard conversational requests get memory tools (no workspace overhead)
      combinedTools = [...memoryTools];
    }

    let generatedResponseText = '';

    // ── Studio abandonment detection ──────────────────────────────────────────
    // Register the close listener BEFORE the LLM call so we can detect genuine
    // client abandonment (user navigated away before generation finished).
    //
    // CRITICAL: We must NOT use req.destroyed / res.destroyed after the LLM call
    // completes.  For SSE streams the browser closes the connection as soon as it
    // receives the final [DONE] frame, which causes req.destroyed to become true
    // BEFORE the server reaches the persistence block.  Checking req.destroyed at
    // that point incorrectly treats every successful generation as "cancelled".
    //
    // The flag below is only set if the socket closes WHILE the LLM is still
    // running, which is the true "user abandoned mid-generation" case.
    let clientAbandoned = false;
    const onClientClose = () => { clientAbandoned = true; };
    req.once('close', onClientClose);

    const routerFn = (global as any).__mockLlmRouter || llmRouter;
    const result = await routerFn({
      role,
      useCase: finalUseCase,
      messages: messagesWithPersona,
      userId: resolvedUserId,
      context: normalizedContext,
      temperature: finalTemperature,
      tools: combinedTools,
      provider: optimalModelConfig.provider,
      model: optimalModelConfig.model,
      thinkingBudget: optimalModelConfig.thinkingBudget,
      onChunk: isStream ? (chunk: string) => {
        streamStarted = true;
        generatedResponseText += chunk;
        res.write(`data: ${JSON.stringify({ chunk, text: chunk })}\n\n`);
        if (typeof (res as any).flush === 'function') {
          (res as any).flush();
        }
      } : undefined,
    });

    // Remove the close listener — generation is done, we no longer care about
    // the socket closing (it will close normally after we end the response).
    req.removeListener('close', onClientClose);

    const finalCachedText = generatedResponseText || result.content;
    let savedAssignmentRecord: any = null;
    if (isStudioRequest || finalUseCase === 'assignment_studio') {
      // Only skip persistence if the client genuinely abandoned the request
      // before the LLM finished (e.g. browser navigated away mid-generation).
      // A completed SSE stream that is now closing normally is NOT abandonment.
      if (clientAbandoned) {
        console.log('[AI Assignment Studio] Client disconnected before generation completed; skipping DB insert.');
        return;
      }
      try {
        const { extractArtifact, extractQuestions } = await import('../../src/lib/llm/studioStreamParser.js');
        const { sanitizeAndParseJson } = await import('../llm/jsonSanitizer.js');
        const { sqliteDb } = await import('../database.js');
        const { isValidUuid, normalizeUserId } = await import('../middleware/context.js');
        const { isTeacherInClass } = await import('../services/classroomAuth.js');

        const rawClassId = req.body?.classId || req.body?.class_id || req.body?.targetClassId || req.body?.context?.selectedClassId || req.body?.contextMeta?.selectedClassId || req.body?.context?.targetClassId || null;
        const classId = (typeof rawClassId === 'string' && rawClassId.trim().length > 0) ? rawClassId.trim() : null;
        const rawTeacherId = (req as any).user?.id || resolvedUserId;
        const teacherId = normalizeUserId(rawTeacherId);
        if (!teacherId || teacherId === '00000000-0000-0000-0000-000000000000') {
          console.warn('[AI Assignment Studio] Missing or sentinel authenticated teacher ID, skipping database persist.');
          return;
        }

        if (!classId) {
          console.warn('[AI Assignment Studio] Missing or invalid classId for classroom assignment studio persistence, skipping database persist.');
          return;
        }

        const isAuthorized = await isTeacherInClass(teacherId, classId);
        if (!isAuthorized) {
          console.warn(`[AI Assignment Studio] Teacher ${teacherId} is not authorized for class ${classId}, skipping database persist.`);
          return;
        }

        let parsedAssignment: any = null;
        let artifactHtml: string | null = null;
        let questions: any[] = [];
        let title: string = req.body?.title || 'Studio Generated Assignment';
        let description: string = '';
        const textWithoutArtifact = finalCachedText.replace(/```(?:artifact|html)\s*[\s\S]*?(?:```|$)/gi, '').trim();

        if (assignmentMode === 'gamified') {
          // Gamified mode: extract HTML5 Canvas artifact, questions are optional
          artifactHtml = extractArtifact(finalCachedText);
          const parsed = sanitizeAndParseJson(textWithoutArtifact || finalCachedText, null);
          if (parsed && typeof parsed === 'object') {
            if (parsed.title) title = parsed.title;
            if (parsed.description) description = parsed.description;
            if (Array.isArray(parsed.questions)) questions = parsed.questions;
          }
          parsedAssignment = {
            id: `assign_studio_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            title,
            description,
            artifactHtml,
            questions,
          };
        } else if (assignmentMode === 'hybrid') {
          // Hybrid mode: extract both simulation artifact and companion questions
          artifactHtml = extractArtifact(finalCachedText);
          questions = extractQuestions(finalCachedText);
          const parsed = sanitizeAndParseJson(textWithoutArtifact || finalCachedText, null);
          if (parsed && typeof parsed === 'object') {
            if (parsed.title) title = parsed.title;
            if (parsed.description) description = parsed.description;
            if (Array.isArray(parsed.questions) && questions.length === 0) questions = parsed.questions;
          }
          parsedAssignment = {
            id: `assign_studio_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            title,
            description,
            artifactHtml,
            questions,
          };
        } else {
          // Standard / Questions mode: standard structured JSON parsing with defensive fallback
          const parsed = sanitizeAndParseJson(finalCachedText, null);
          if (parsed && typeof parsed === 'object') {
            parsedAssignment = parsed;
            title = parsed.title || title;
            description = parsed.description || parsed.content || '';
            questions = parsed.questions || parsed.cards || (Array.isArray(parsed) ? parsed : []);
          } else {
            questions = extractQuestions(finalCachedText);
            parsedAssignment = {
              id: `assign_studio_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
              title,
              description,
              questions,
            };
          }
        }

        if (parsedAssignment && (questions.length > 0 || artifactHtml || parsedAssignment.id)) {
          const assignmentId = parsedAssignment.id || `assign_studio_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
          const questionsJson = JSON.stringify(questions);

          try {
            await sqliteDb.prepare(`
              INSERT INTO users (id, name, email, role) 
              VALUES (?, 'Elora Teacher', ?, 'teacher')
              ON CONFLICT (id) DO NOTHING
            `).run(teacherId, `teacher_${teacherId}@elora.com`);

          } catch (fkErr) {
            console.warn('[AI Assignment Studio] FK self-healing warning:', fkErr);
          }

          const dueDate = new Date(Date.now() + 7 * 86400000).toISOString();
          await sqliteDb.prepare(`
            INSERT INTO assignments 
              (id, class_id, teacher_id, title, description, questions, assignment_mode, artifact_html, due_date, status, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', CURRENT_TIMESTAMP)
            ON CONFLICT (id) DO UPDATE SET title = excluded.title, description = excluded.description, questions = excluded.questions, assignment_mode = excluded.assignment_mode, artifact_html = excluded.artifact_html
          `).run(assignmentId, classId, teacherId, title, description, questionsJson, assignmentMode, artifactHtml, dueDate);

          console.info('[AI Assignment Studio Persist]', {
            authenticatedTeacherId: teacherId,
            validatedClassId: classId,
            createdAssignmentId: assignmentId,
            title
          });

          savedAssignmentRecord = await sqliteDb.prepare(`
            SELECT * FROM assignments WHERE id = ?
          `).get(assignmentId);

          if (!isStream) {
            res.status(200).json({
              role: 'assistant',
              content: `I've successfully generated and saved the assignment: **${title}**.`,
              assignment: savedAssignmentRecord
            });
            return;
          }
        }
      } catch (saveErr) {
        console.error('[AI Assignment Studio] Persistence error:', saveErr);
      }
    }

    if (cleanUserPrompt && finalCachedText && !isBypassedFromCache) {
      await setSemanticCache(rawUseCase, cleanUserPrompt, finalCachedText, resolvedUserId, activeContext);
    }

    if (result.toolCalls && result.toolCalls.length > 0) {
      Promise.all(result.toolCalls.map(async (tc: any) => {
        const name = tc.functionCall?.name || tc.function?.name;
        const rawArgs = tc.functionCall?.arguments || tc.function?.arguments || {};
        const argsStr = typeof rawArgs === 'string' ? rawArgs : JSON.stringify(rawArgs);
        if (name) {
          if (workspaceTools.some(t => t.function.name === name)) {
            await handleWorkspaceToolCall(name, argsStr);
          } else {
            await handleMemoryToolCall(name, argsStr, resolvedUserId);
          }
        }
      })).catch(e => console.error('[llm-route] Error in async tool execution:', e));
    }

    console.info('[copilot-mentions]', JSON.stringify({
      role,
      source: 'copilot',
      hasMentions: normalizedMentions.length > 0,
      mentionsCount: normalizedMentions.length,
    }));

    if (isStream) {
      const tools_used = result.toolCalls ? result.toolCalls.map((tc: any) => tc.functionCall?.name || tc.function?.name).filter(Boolean) : [];
      res.write(`data: ${JSON.stringify({
        final: true,
        reviewUsed: result.reviewUsed ?? false,
        reviewOutcome: result.reviewOutcome,
        reviewRemarks: result.reviewRemarks,
        assignment: savedAssignmentRecord,
        cognitive_telemetry: {
          ...((normalizedContext?.cognitive_telemetry as any) || {}),
          tools_used
        }
      })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }

    const tools_used = result.toolCalls ? result.toolCalls.map((tc: any) => tc.functionCall?.name || tc.function?.name).filter(Boolean) : [];
    res.status(200).json({
      content: result.content,
      reviewUsed: result.reviewUsed ?? false,
      reviewOutcome: result.reviewOutcome,
      reviewRemarks: result.reviewRemarks,
      cognitive_telemetry: {
        ...((normalizedContext?.cognitive_telemetry as any) || {}),
        tools_used
      }
    });
  } catch (error) {
    console.error('[llm-route] LLM execution error or timeout', {
      useCase: rawUseCase,
      role,
      userId: resolvedUserId ?? null,
      error,
    });

    const fallbackContent = buildDegradedModeContent({
      useCase: rawUseCase as UseCase,
      role,
      userMessage: extractLastUserMessage(messages),
    });

    const isStream = req.body?.stream === true;
    if (isStream) {
      try {
        if (!res.headersSent) {
          res.setHeader('Content-Type', 'text/event-stream');
          res.setHeader('Cache-Control', 'no-cache');
          res.setHeader('Connection', 'keep-alive');
        }
        if (streamStarted) {
          console.warn('[llm-route] Stream failed mid-generation after tokens sent; emitting error frame');
          res.write(`data: ${JSON.stringify({ error: 'Stream interrupted mid-generation' })}\n\n`);
        } else {
          res.write(`data: ${JSON.stringify({ chunk: fallbackContent, text: fallbackContent })}\n\n`);
          res.write(`data: ${JSON.stringify({ final: true, cognitive_telemetry: {} })}\n\n`);
        }
        res.write('data: [DONE]\n\n');
        res.end();
        return;
      } catch (streamErr) {
        console.error('[llm-route] Error writing fallback to stream', streamErr);
        return;
      }
    }

    res.status(200).json({
      content: fallbackContent,
      reviewUsed: false,
      cognitive_telemetry: {},
    });
  }
};

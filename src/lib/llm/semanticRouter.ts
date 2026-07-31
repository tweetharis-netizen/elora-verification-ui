import { callModel } from '../../../server/llm/eloraLlmClient.js';
import { matchFaqCache } from './faqCache.js';
import { sanitizeAndParseJson } from './jsonSanitizer.js';
import {
  isGreeting,
  isCapabilityQuery,
  isGenericHelp,
  isStudyPlanning,
  isQuizGeneration,
  isReviewMyAttempt,
  isLessonPlanning,
  isReportExplanation,
  shouldPrioritizeClarification,
} from './router.js';

export interface SemanticIntent {
  intent: string;
  isGreeting: boolean;
  isCapabilityQuery: boolean;
  isGenericHelp: boolean;
  isStudyPlanning: boolean;
  isQuizGeneration: boolean;
  isReviewMyAttempt: boolean;
  isLessonPlanning: boolean;
  isReportExplanation: boolean;
  shouldPrioritizeClarification: boolean;
  confidence: number;
  /** When true, the response was served from the local FAQ cache (0ms latency). */
  isCached?: boolean;
  /** Pre-crafted response from the FAQ cache. Only present when isCached is true. */
  cachedResponse?: string;
}

const SYSTEM_PROMPT = `You are a fast, highly accurate semantic router for the Elora Copilot.
Your job is to read the user's message and classify its intent into boolean flags.

Respond ONLY with a valid JSON object matching this schema:
{
  "intent": "greeting|capability_query|generic_help|study_planning|quiz_generation|review_attempt|lesson_planning|report_explanation|general_task",
  "isGreeting": boolean,
  "isCapabilityQuery": boolean,
  "isGenericHelp": boolean,
  "isStudyPlanning": boolean,
  "isQuizGeneration": boolean,
  "isReviewMyAttempt": boolean,
  "isLessonPlanning": boolean,
  "isReportExplanation": boolean,
  "shouldPrioritizeClarification": boolean, // true if vague, short, or missing context
  "confidence": number // 0.0 to 1.0
}

Definitions:
- isGreeting: "hello", "hi", "how are you" (no task attached).
- isCapabilityQuery: "what can you do?", "who are you?".
- isGenericHelp: "help me", "I am stuck" (vague, no specific subject).
- isStudyPlanning: "make a revision schedule", "how should I study?".
- isQuizGeneration: "give me practice questions", "test me on fractions".
- isReviewMyAttempt: "here is my answer, is it right?".
- isLessonPlanning: "plan a lesson on...", "create an activity for...".
- isReportExplanation: "what does this grade mean?", "explain this report card".

IMPORTANT: Return raw JSON only, no markdown blocks.`;

export async function classifyIntent(userMessage: string): Promise<SemanticIntent> {
  if (!userMessage || userMessage.trim().length === 0) {
    return buildFallbackIntent(userMessage);
  }

  // 0ms FAQ cache — intercept common platform/pedagogical queries before LLM call
  const faqHit = matchFaqCache(userMessage);
  if (faqHit) {
    const cached = buildFallbackIntent(userMessage);
    cached.intent = faqHit.intent;
    cached.confidence = 1.0;
    cached.isCached = true;
    cached.cachedResponse = faqHit.response;
    return cached;
  }

  // Fast-path bypass for very obvious simple greetings to save tokens
  const lower = userMessage.trim().toLowerCase();
  if (['hi', 'hello', 'hey', 'yo', 'hi there'].includes(lower)) {
    const fallback = buildFallbackIntent(userMessage);
    fallback.isGreeting = true;
    fallback.intent = 'greeting';
    return fallback;
  }

  try {
    const callPromise = callModel({
      agentName: 'semantic-router',
      complexity: 'fast',
      temperature: 0.1,
      maxTokens: 4096,
      retries: 1, // Only retry once to keep latency low
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userMessage }
      ]
    });

    let timeoutId: any;
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => {
        reject(new Error('LLM request timed out'));
      }, 4000);
    });

    const rawResult = await Promise.race([callPromise, timeoutPromise]).finally(() => {
      if (timeoutId) clearTimeout(timeoutId);
    });

    const parsed = sanitizeAndParseJson<Record<string, any>>(rawResult, {});

    return {
      intent: String(parsed.intent || 'general_task'),
      isGreeting: Boolean(parsed.isGreeting),
      isCapabilityQuery: Boolean(parsed.isCapabilityQuery),
      isGenericHelp: Boolean(parsed.isGenericHelp),
      isStudyPlanning: Boolean(parsed.isStudyPlanning),
      isQuizGeneration: Boolean(parsed.isQuizGeneration),
      isReviewMyAttempt: Boolean(parsed.isReviewMyAttempt),
      isLessonPlanning: Boolean(parsed.isLessonPlanning),
      isReportExplanation: Boolean(parsed.isReportExplanation),
      shouldPrioritizeClarification: Boolean(parsed.shouldPrioritizeClarification),
      confidence: Number(parsed.confidence ?? 1.0)
    };
  } catch (routerErr) {
    console.warn('[semantic-router] Timed out or failed, using local regex routing fallback');
    return buildFallbackIntent(userMessage);
  }
}

function buildFallbackIntent(userMessage?: string): SemanticIntent {
  if (!userMessage || userMessage.trim().length === 0) {
    return {
      intent: 'general_task',
      isGreeting: false,
      isCapabilityQuery: false,
      isGenericHelp: false,
      isStudyPlanning: false,
      isQuizGeneration: false,
      isReviewMyAttempt: false,
      isLessonPlanning: false,
      isReportExplanation: false,
      shouldPrioritizeClarification: false,
      confidence: 0.0
    };
  }

  const greeting = isGreeting(userMessage);
  const capQuery = isCapabilityQuery(userMessage);
  const genHelp = isGenericHelp(userMessage);
  const studyPlan = isStudyPlanning(userMessage);
  const quizGen = isQuizGeneration(userMessage);
  const reviewAttempt = isReviewMyAttempt(userMessage);
  const lessonPlan = isLessonPlanning(userMessage);
  const reportExp = isReportExplanation(userMessage);
  const prioClarify = shouldPrioritizeClarification(userMessage);

  let intent = 'general_task';
  if (greeting) intent = 'greeting';
  else if (capQuery) intent = 'capability_query';
  else if (genHelp) intent = 'generic_help';
  else if (studyPlan) intent = 'study_planning';
  else if (quizGen) intent = 'quiz_generation';
  else if (reviewAttempt) intent = 'review_attempt';
  else if (lessonPlan) intent = 'lesson_planning';
  else if (reportExp) intent = 'report_explanation';

  return {
    intent,
    isGreeting: greeting,
    isCapabilityQuery: capQuery,
    isGenericHelp: genHelp,
    isStudyPlanning: studyPlan,
    isQuizGeneration: quizGen,
    isReviewMyAttempt: reviewAttempt,
    isLessonPlanning: lessonPlan,
    isReportExplanation: reportExp,
    shouldPrioritizeClarification: prioClarify,
    confidence: 0.5
  };
}

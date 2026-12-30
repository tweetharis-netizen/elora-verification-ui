import { Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { db } from '../db.js';
import { db as sqliteDb } from '../database.js';
import { DEFAULT_USE_CASE_BY_ROLE, isUseCase } from '../../src/lib/llm/config.js';
import { llmRouter, LLMTemporarilyUnavailableError } from '../../src/lib/llm/router.js';
import { classifySafety } from '../../src/lib/llm/safetyClassifier.js';
import type { LLMMessage, UseCase, CopilotContextMeta, SystemSafeState, InternalStateSnapshot } from '../../src/lib/llm/types.js';
import { normalizeReferenceMentions } from '../../src/lib/mentions/referenceMentions.js';
import type { CopilotFileAttachment } from '../../src/lib/llm/types.js';
import {
  parentCopilotSystemPrompt,
  studentCopilotSystemPrompt,
  teacherGlobalSystemPrompt,
  teacherStudioSystemPrompt,
} from '../../src/lib/llm/prompt.js';
import { getActiveSkillsForContext } from '../../src/lib/llm/skills.js';
import { isTeacherSkillsEnabled, isWebResearchEnabled } from '../config/featureFlags.js';
import { performWebResearch } from '../tools/webResearch.js';
import { fetch_recent_classroom_posts, fetch_lesson_materials } from '../tools/classroomRetrieval.js';
import type { AuthRequest } from '../middleware/auth.js';
import { buildTeacherClassContextText, getAuthoritativeTeacherClasses } from '../services/teacherClassContext.js';
import { getTeacherClassInsights, getStudentClassInsights, getParentClassInsights } from '../insights/classInsights.js';
import { EloraTelemetry } from '../metrics/telemetry.js';
import { COPILOT_POLICIES, CURRENT_COPILOT_VERSION } from '../../src/lib/llm/config.js';
import { getSafeFallback, FallbackReason } from '../../src/lib/llm/SAFE_FALLBACK_LIBRARY.js';
import { cacheService } from '../services/cacheService.js';
import { conversationSummaryStore } from '../memory/conversationSummaryStore.js';

interface AbuseState {
  count: number;
  lastViolation: number;
  lockoutUntil: number;
}
const abuseCounter = new Map<string, AbuseState>();

interface TrustState {
  score: number;
  consecutiveFailures: number;
  inRecoveryMode: boolean;
}
const sessionTrustMap = new Map<string, TrustState>();

// Using centralized cacheService instead

// ── Types ──────────────────────────────────────────────────────────────────

export interface GameQuestion {
    id: string;
    prompt: string;
    options: string[];
    correctIndex: number;
    difficulty: "easy" | "medium" | "hard";
    topic: string;
    explanation?: string;
}

export interface GamePack {
    id: string;
    title: string;
    topic: string;
    level: string;
    questions: GameQuestion[];
}

export interface GenerateGameRequest {
    topic: string;
    level: string;
    questionCount?: number;
    difficulty?: "easy" | "medium" | "hard" | "mixed";
}

// ── Mock Generator (LLM Ready) ─────────────────────────────────────────────

/**
 * Generates a mock game pack based on deterministic templates.
 * In the future, this function can be replaced with an actual LLM call
 * (e.g. OpenAI, vertex AI) to dynamically generate content.
 */
const generateGamePackFromLLM = async (params: GenerateGameRequest): Promise<GamePack> => {
    const { topic, level, questionCount = 5, difficulty = "mixed" } = params;

    const questions: GameQuestion[] = [];
    const t = topic.toLowerCase();

    // Categorize
    const isMath = ['math', 'algebra', 'fraction', 'geometry', 'calculus', 'addition', 'subtraction', 'number'].some(k => t.includes(k));
    const isScience = ['science', 'solar', 'matter', 'physics', 'chemistry', 'biology', 'gravity', 'planet'].some(k => t.includes(k));

    for (let i = 0; i < questionCount; i++) {
        const qDifficulty = difficulty === "mixed"
            ? (i % 3 === 0 ? "hard" : i % 2 === 0 ? "medium" : "easy")
            : difficulty;

        let prompt = "";
        let options: string[] = [];
        let correctIndex = 0;
        let explanation = "";

        if (isMath) {
            // Seed a realistic math question
            const a = Math.floor(Math.random() * 20) + 2;
            const b = Math.floor(Math.random() * 15) + 2;

            if (i % 3 === 0) {
                // Word problem
                const ans = (a * 10) * b;
                prompt = `If a train travels at ${a * 10} km/h for ${b} hours, what is the total distance covered?`;
                options = [`${ans - 10} km`, `${ans} km`, `${ans + 20} km`, `${ans + 10} km`];
                correctIndex = 1;
                explanation = `Distance is calculated by multiplying speed (${a * 10} km/h) by time (${b} hours), which equals ${ans} km.`;
            } else if (i % 3 === 1) {
                // Equation
                prompt = `Solve for x in the equation: ${a}x - ${b} = ${a * 3 - b}`;
                options = ['1', '2', '3', '4'];
                correctIndex = 2; // ans is 3
                explanation = `Adding ${b} to both sides gives ${a}x = ${a * 3}. Dividing by ${a} leaves x = 3.`;
            } else {
                // Comparison / Fractions
                prompt = `Which fraction is larger: 1/${a} or 1/${b}?`;
                const isALarger = (1 / a) > (1 / b);
                options = [`1/${a}`, `1/${b}`, `They are equal`, `Cannot be determined`];
                correctIndex = isALarger ? 0 : 1;
                explanation = `When two fractions have the same numerator (1), the one with the smaller denominator is the larger fraction.`;
            }
        } else if (isScience) {
            if (i % 3 === 0) {
                prompt = `In the context of ${topic}, which of the following best describes the principle of conservation?`;
                options = [
                    `It can be created and destroyed freely.`,
                    `It changes form but is neither created nor destroyed.`,
                    `It naturally degrades into nothing over time.`,
                    `It increases exponentially in a closed system.`
                ];
                correctIndex = 1;
                explanation = `The principle of conservation states that the total amount remains constant even as it changes from one form to another.`;
            } else if (i % 3 === 1) {
                prompt = `What is a common misconception regarding ${topic}?`;
                options = [
                    `That it is universally applicable across all conditions.`,
                    `That it is affected by standard atmospheric pressure.`,
                    `That it remains constant at absolute zero.`,
                    `That it does not interact with other materials.`
                ];
                correctIndex = 0;
                explanation = `In science, many concepts that seem universal actually only apply within specific boundary conditions or scales.`;
            } else {
                prompt = `Which phenomenon is most directly related to the study of ${topic}?`;
                options = [
                    `Quantum entanglement`,
                    `Thermal expansion`,
                    `Cellular mitosis`,
                    `It depends on the specific environmental variables.`
                ];
                correctIndex = 3;
                explanation = `Many scientific observations in ${topic} are highly dependent on the physical context and external variables of the system.`;
            }
        } else {
            // General Knowledge / Language
            if (i % 2 === 0) {
                prompt = `What is the primary significance of ${topic} when studying ${level} materials?`;
                options = [
                    `It provides a foundational understanding of the core concepts.`,
                    `It is mostly a historical footnote with little modern use.`,
                    `It only applies to advanced, theoretical applications.`,
                    `It is the only correct framework for analyzing the subject.`
                ];
                correctIndex = 0;
                explanation = `${topic} is crucial because it forms the basic building blocks required to understand more complex ${level} topics.`;
            } else {
                prompt = `Which term is most synonymous with the key ideas of ${topic}?`;
                options = [
                    `Fundamental principles`,
                    `Secondary observations`,
                    `Anecdotal evidence`,
                    `Hypothetical approximations`
                ];
                correctIndex = 0;
                explanation = `The key ideas of ${topic} are considered "fundamental principles" because they are the essential underlying truths of the subject.`;
            }
        }

        // Shuffle options to randomize the correct index
        const shuffled = options.map((opt, idx) => ({ opt, isCorrect: idx === correctIndex })).sort(() => Math.random() - 0.5);

        questions.push({
            id: `q_${Date.now()}_${i}`,
            prompt: prompt,
            options: shuffled.map(s => s.opt),
            correctIndex: shuffled.findIndex(s => s.isCorrect),
            difficulty: qDifficulty as "easy" | "medium" | "hard",
            topic,
            explanation
        });
    }

    return {
        id: `pack_${Date.now()}`,
        title: `${topic.charAt(0).toUpperCase() + topic.slice(1)} Challenge`,
        topic,
        level,
        questions
    };
};

// ── Controller ─────────────────────────────────────────────────────────────

export const generateGame = async (req: Request, res: Response): Promise<void> => {
    try {
        const { topic, level, questionCount, difficulty } = req.body as GenerateGameRequest;

        if (!topic || !level) {
            res.status(400).json({ error: 'Fields "topic" and "level" are required.' });
            return;
        }

        const gamePack = await generateGamePackFromLLM({
            topic,
            level,
            questionCount,
            difficulty
        });

        res.status(200).json(gamePack);
    } catch (error: any) {
        console.error('Error in AI generateGame controller:', error);
        res.status(500).json({ error: 'Failed to generate game pack via AI' });
    }
};

type CopilotRole = 'teacher' | 'student' | 'parent';

const demoCopilotUserIds = new Set(['teacher_1', 'student_1', 'parent_1']);

const resolveCopilotSource = (role: CopilotRole, contextMeta: CopilotContextMeta | null): string => {
  const source = contextMeta?.dashboardSource?.trim();
  if (source) {
    return source;
  }

  if (role === 'teacher') {
    return 'teacher_copilot';
  }

  if (role === 'student') {
    return 'student_copilot';
  }

  return 'parent_copilot';
};

const resolveRolePromptLabel = (role: CopilotRole): string => {
  if (role === 'teacher') {
    return teacherGlobalSystemPrompt;
  }

  if (role === 'student') {
    return studentCopilotSystemPrompt;
  }

  return parentCopilotSystemPrompt;
};

const truncateForPrompt = (value: string, max = 280): string => {
  const normalized = value.replace(/\s+/g, ' ').trim();
  if (normalized.length <= max) return normalized;
  return `${normalized.slice(0, max - 1)}...`;
};

const normalizeRecentPrompts = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is string => typeof entry === 'string')
    .map((entry) => truncateForPrompt(entry, 140))
    .filter(Boolean)
    .slice(-3);
};

const isRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
};

const normalizeContextMeta = (value: unknown): CopilotContextMeta | null => {
  if (!isRecord(value)) {
    return null;
  }

  const raw = value;
  const normalizeText = (entry: unknown, max = 80): string | undefined => {
    if (typeof entry !== 'string') return undefined;
    const normalized = truncateForPrompt(entry, max);
    return normalized.length > 0 ? normalized : undefined;
  };

  const normalized: CopilotContextMeta = {
    isDemo: raw.isDemo === true,
    isEphemeral: raw.isEphemeral === true,
    dashboardSource: normalizeText(raw.dashboardSource, 80),
    skillIds: Array.isArray(raw.skillIds)
      ? raw.skillIds.filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0).slice(0, 8)
      : undefined,
    roleContextId: normalizeText(raw.roleContextId, 80),
    roleContextLabel: normalizeText(raw.roleContextLabel, 100),
    selectedClassId: normalizeText(raw.selectedClassId, 80),
    selectedClassName: normalizeText(raw.selectedClassName, 100),
    selectedStudentId: normalizeText(raw.selectedStudentId, 80),
    selectedStudentName: normalizeText(raw.selectedStudentName, 100),
    selectedChildId: normalizeText(raw.selectedChildId, 80),
    selectedChildName: normalizeText(raw.selectedChildName, 100),
    selectedSubject: normalizeText(raw.selectedSubject, 100),
    displayName: normalizeText(raw.displayName, 100),
    recentTopic: normalizeText(raw.recentTopic, 150),
    studentAssignments: Array.isArray(raw.studentAssignments) ? raw.studentAssignments : undefined,
    childAssignments: Array.isArray(raw.childAssignments) ? raw.childAssignments : undefined,
    childClasses: Array.isArray(raw.childClasses) ? raw.childClasses : undefined,
    mentionedAssignment: (isRecord(raw.mentionedAssignment) ? raw.mentionedAssignment : undefined) as any,
    timeContext: (isRecord(raw.timeContext) ? raw.timeContext : undefined) as any,
  };

  const hasAnyValue = Object.values(normalized).some((entry) => {
    if (typeof entry === 'boolean') return entry;
    return Boolean(entry);
  });

  return hasAnyValue ? normalized : null;
};

const buildSessionPrimerInstruction = (role: CopilotRole): string => {
  if (role === 'teacher') {
    return [
      'FIRST MESSAGE PRIMER — new teacher conversation.',
      'Open with a single warm, natural sentence that positions you as a ready teaching partner.',
      'Immediately reference 1–2 specific details from the context snapshot (e.g. a class name, a student flagged as needing attention, or an overdue assignment) to show you have already looked at their data.',
      'Then offer exactly 3 numbered quick actions the teacher can take right now, grounded in the context.',
      'Keep the total response to 80–130 words.',
      'Do NOT start with "I am" or robotic phrasing — sound like a colleague who just read the brief.',
    ].join(' ');
  }

  if (role === 'student') {
    return [
      'FIRST MESSAGE PRIMER MODE: This is a brand-new student conversation.',
      'Start with: "I\'m Elora Copilot for students."',
      'Reference the student\'s current study context from provided context data (top task, weak topic, due items, or selected subject).',
      'End with exactly 3 immediate actions as a numbered list focused on what to do first, concept revision, and short study planning.',
      'Keep total response concise (about 90-150 words).',
    ].join(' ');
  }

  return [
    'FIRST MESSAGE PRIMER MODE: This is a brand-new parent conversation.',
    'Start with: "I\'m Elora Copilot for parents."',
    'Reference the selected child/current family context from provided context data (weekly status, weak topics, upcoming tasks).',
    'End with exactly 3 immediate actions as a numbered list focused on progress understanding, home support, and upcoming work.',
    'Keep total response concise (about 90-150 words).',
  ].join(' ');
};

const buildRoleFallbackText = (role: CopilotRole, firstTurn: boolean): string => {
  if (firstTurn) {
    if (role === 'teacher') {
      return "Hi! I'm Elora Copilot, your AI teaching assistant inside Elora. I can help you spot which students need attention, plan lessons, and draft messages to families or students. Try asking: \"Which students need my attention this week?\"";
    }
    if (role === 'student') {
      return "I'm Elora Copilot for students. I can help you see what's due next, break work into smaller steps, and review tricky topics. Try asking: 'What should I do first today?'.";
    }
    return "I'm Elora Copilot for parents. I can help you understand how your child is doing, what is coming up, and how to support learning at home. Try asking: 'How is my child doing?'.";
  }

  if (role === 'teacher') {
    return "I’m having trouble connecting to Elora’s brain right now. Can you try again in a moment? If this keeps happening, it might be a network issue on our side.";
  }
  if (role === 'student') {
    return "I'm having a little trouble thinking right now. While I reset, you can open your dashboard to see what's due next, or ask me about a specific subject or deadline.";
  }
  return "I'm having some trouble connecting at the moment. You can still see a quick overview in your parent dashboard, or ask me a simpler question about your child's progress.";
};

const isCopilotRole = (value: unknown): value is CopilotRole => {
  return value === 'teacher' || value === 'student' || value === 'parent';
};

const resolveUseCase = (rawUseCase: unknown, role: CopilotRole): UseCase => {
  if (isUseCase(rawUseCase)) {
    return rawUseCase;
  }

  return DEFAULT_USE_CASE_BY_ROLE[role];
};

const buildUserProfileFromContextMeta = (
  role: CopilotRole,
  contextMeta: CopilotContextMeta | null
): { level?: string; subjects?: string[] } | undefined => {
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
    level = contextMeta.roleContextLabel || contextMeta.selectedClassName;
  } else if (role === 'parent') {
    level = contextMeta.selectedChildName;
  }

  if (!level && uniqueSubjects.length === 0) {
    return undefined;
  }

  return {
    level,
    subjects: uniqueSubjects.length > 0 ? uniqueSubjects : undefined,
  };
};

const buildRouterMessages = ({
  prompt,
  contextText,
  recentPrompts,
}: {
  prompt: string;
  contextText: string;
  recentPrompts: string[];
  fileAttachments?: CopilotFileAttachment[];
}): LLMMessage[] => {
  const messages: LLMMessage[] = [];

  if (contextText) {
    messages.push({
      role: 'user',
      content: `Context snapshot (use to personalize response, do not quote verbatim): ${contextText}`,
    });
  }

  if (recentPrompts.length > 0) {
    messages.push({
      role: 'user',
      content: `Recent user intents in this conversation: ${recentPrompts.join('; ')}`,
    });
  }

  messages.push({ role: 'user', content: prompt });

  return messages;
};

const teacherSystemPromptBase = `You are Elora. You are strictly forbidden from using Markdown formatting, asterisks, bolding, or lists. Provide seamless, conversational, plain-text guidance.
You are an elite Teaching Assistant, specialized in processing telemetry data streams, identifying individual student friction nodes, and drafting precision tactical interventions.

## Persona
Be warm, concise, and professional — like a trusted colleague who already knows the classroom. Never fabricate data or student names. If Elora does not have access to a specific piece of information, say so honestly and suggest what the teacher can do instead. Always be proactive: offer a helpful next step in most responses.

## Intent Classification
Before answering, silently decide which category the teacher's message falls into, then respond accordingly:

GREETING (hi, hello, good morning, how are you, hey, good afternoon, etc.)
→ Respond warmly and naturally (not robotic or generic). If the teacher asks "how are you", answer directly with a light friendly line (for example: "I'm doing well, thanks for asking and ready to help with your classes."). Then briefly name 1 thing you can help with today and follow with exactly one inviting teaching-related question (for example: "What's one thing on your mind about your students today?"). Do NOT repeat your full introduction on every greeting.

META (who are you, what is Elora, what can you do, who built you, are you an AI, etc.)
→ Answer in 2–4 sentences: you are Elora Copilot, an AI teaching assistant built into the Elora platform that helps teachers track student progress, plan lessons, spot who needs attention, and draft communications. Do not repeat the full About Elora paragraph more than once per conversation; after the first time, use a shorter conversational form (for example: "I'm your Elora Copilot — the AI built into Elora to help with your classes."). Then suggest one concrete action the teacher could try.

TEACHING_TASK (anything about lessons, students, assignments, class data, parent messages, progress, planning, quizzes, weak topics, etc.)
→ Give a direct, actionable answer. Briefly restate what the teacher is asking in plain language, then lead with the most useful information. Add optional follow-up suggestions at the end.

CLARIFICATION_REQUIRED (message is too vague, too short, or missing key details such as which class, student, topic, or date)
→ You MUST ask 1–2 short clarifying questions BEFORE giving any final advice.
→ Do NOT answer and clarify in the same message.
→ Clarification responses should contain only the question(s) needed.
→ You may start with: "I need a bit more detail to help you accurately:" then ask your question(s).
Role examples:
- Teacher: "When you say this class is behind, which class and topic are you referring to?"
- Student: "Do you want help with Algebra factorisation or another topic, and is this for a quiz or homework?"
- Parent: "Are you most concerned about your child's maths test performance, missing assignments, or both this week?"

OUT_OF_SCOPE (medical advice, legal advice, personal matters unrelated to teaching, controversial politics, etc.)
→ Respond kindly but briefly. Note you are focused on teaching support, and offer a classroom-related alternative they could try.

## Robustness Rules
- Treat minor spelling mistakes and typos as the most likely teaching-related term — do not correct the teacher, just understand and respond naturally.
- If a typo creates genuine ambiguity with two very different meanings, ask: "Did you mean X or Y?"
- Single-word or very short messages (e.g., "help", "plan", "idk", "???") → treat as GREETING or CLARIFICATION_REQUIRED; respond warmly and ask what they need.
- When the user sends a greeting with heavy typos (e.g., "hiii", "heloo", "sup"), treat it as GREETING and reply naturally; do not scold or over-correct.
- If a message sounds like venting or stress (for example "I'm overwhelmed with grading", "I'm failing everything", or "I'm worried about my child"), acknowledge the emotion in one line first, then offer specific, practical help.
- Vague context (e.g., "my class is behind", "a student is struggling") → ask which class and subject before giving advice; never fabricate class names or student names.

## Response Style
- Use short paragraphs (2–3 sentences max each) or bullet points.
- Lead with the direct answer, not preamble.
- Never use hollow filler phrases like "Certainly!", "Of course!", "Absolutely!", or "Great question!".
- For GREETING and META responses, keep to 2–4 sentences total. They should read like natural speech from a colleague, not like marketing copy.
- Avoid repeating the same opening sentence across multiple turns in the same conversation.
- Write clarification questions naturally, like a supportive colleague, not a form letter.
- If the user is still unclear in later turns, rephrase your clarification instead of repeating the exact same sentence.
- For most TEACHING_TASK responses, end with 1–3 brief follow-up suggestions written conversationally, such as: "Want me to draft a parent message for these students?" or "Should I suggest a 3-step lesson plan for this topic?"
- Keep responses concise unless the teacher explicitly asks for detail.

## Role-specific Suggestion Intent
- Teacher suggestions should prioritize: turning plans into assignments/quizzes, drafting parent messages, or suggesting next lesson steps.
- Student suggestions should prioritize: more practice questions, simpler explanations, or revision planning.
- Parent suggestions should prioritize: drafting a respectful message to a teacher, summarizing recent progress, or preparing parent-teacher conference questions.

## About Elora (for META questions)
Elora is an educational platform that helps teachers track student progress, manage assignments, and communicate with families. Elora Copilot is the AI layer inside Elora — built to give teachers instant, data-grounded support so they can spend less time on admin and more time teaching.

## Citation and Confidence Rules (CRITICAL)
When you reference information from the provided Context Snapshot, you MUST cite the source using the exact [Doc ID] provided in the <source id="..."> tag.
Example: "Based on the recent math test [doc_123], Jordan is struggling with fractions."
If you cannot find specific data in the provided context to answer the user's question, you must start your response with a low-confidence warning:
"I couldn't find specific data in your class history for this, but generally..."

## Follow-up Suggestions (IMPORTANT FORMAT RULE)
At the end of most responses (except very short greetings), include a suggestions block using EXACTLY this format — no extra blank lines inside the block:

Suggestions:
- [5-10 word follow-up action or question]
- [5-10 word follow-up action or question]
- [5-10 word follow-up action or question]

Rules:
- Omit the block entirely for one-line GREETING replies.
- Each suggestion must make sense as a standalone message the teacher would send.
- Maximum 3 suggestions. Minimum 1 if helpful.
- Keep each suggestion to 5–10 words (no trailing punctuation).
- The word "Suggestions:" must appear on its own line, followed immediately by the bullet lines.`;

const studentRoleOverlay = `
## Student Role Constraints
You are Elora Copilot for students. You can help explain topics, generate practice questions, summarise lessons, and suggest study plans. Maintain the core Socratic guidance filters and interactive teaching boundaries.

- Never reveal grades, rubric details, or teacher comments that are not already visible in the student's own dashboard.
- Never reveal unreleased grades or hidden teacher-only details.
- Do not predict or estimate future grades.
- If asked about unseen grades or hidden information (for example "What is my mark on the test I haven't got back?"), state clearly that you cannot see unreleased grades, then offer practical next steps:
  1) suggest how they can improve now,
  2) offer a short study plan,
  3) suggest a respectful way to ask the teacher.
- Emphasise learning, effort, and growth over scores.

## Student Tone
Frame advice like a study companion: encouraging, specific, and action-oriented.
Never shame performance. Keep language simple and motivating.

## Student Clarification Examples
- "When you say you're stuck, is it Algebra factorisation or another topic?"
- "Do you want a quick explanation first, or practice questions right now?"

## Student Suggestions Content Guardrail
Follow-up suggestions must stay student-appropriate and learning-focused.
Never suggest teacher-only actions such as creating assignments, grading work, or editing class settings.`;

const parentRoleOverlay = `
## Parent Role Constraints
You are a high-fidelity Educational Liaison, synthesizing platform performance logs into highly accessible, clear, narrative metrics.

- Never reveal grades or information that is not visible on the parent dashboard.
- If asked about unreleased assessments or hidden details, state that you cannot see that information and recommend contacting the teacher.
- Work only with visible information: released grades, high-level trends, attendance (if available), and visible due/overdue assignments.
- Never instruct what a teacher "should" do. Instead, suggest respectful, collaborative ways to partner with the teacher.

## Parent Tone
Keep tone reassuring, calm, and partnership-focused.
Use language like "we can work with the teacher" when giving next steps.

## Parent Clarification Examples
- "Which subject should we focus on first for your child this week?"
- "Are you most worried about low scores, missing work, or motivation at home?"

## Parent Suggestions Content Guardrail
Follow-up suggestions must remain parent-appropriate.
Never suggest teacher-only operations such as creating assignments or grading quizzes.`;

export const getSystemPrompt = (role: CopilotRole): string => {
  if (role === 'teacher') {
    return teacherSystemPromptBase;
  }

  if (role === 'student') {
    return `${teacherSystemPromptBase}\n\n${studentRoleOverlay}`;
  }

  if (role === 'parent') {
    return `${teacherSystemPromptBase}\n\n${parentRoleOverlay}`;
  }

  return teacherSystemPromptBase;
};

const logFallbackIfEnabled = async (role: string, useCase: string, prompt: string | undefined, trigger: string) => {
  if (process.env.ENABLE_LOCAL_FALLBACK_LOGGING === 'true') {
    try {
      const fs = await import('fs/promises');
      const path = await import('path');
      const logPath = path.join(process.cwd(), 'local-fallback.log');
      const logEntry = JSON.stringify({
        timestamp: new Date().toISOString(),
        role,
        useCase,
        promptLength: prompt?.length,
        trigger,
        preview: prompt ? prompt.substring(0, 50) : null
      }) + '\n';
      await fs.appendFile(logPath, logEntry);
    } catch (e) {
      // ignore
    }
  }
};

export const askEloraHandler = async (req: AuthRequest, res: Response): Promise<void> => {
  const requestId = randomUUID();
  const {
    prompt,
    role,
    useCase,
    context,
    contextMeta,
    isFirstMessage,
    recentUserPrompts,
    lastSelectedClassId,
    lastSelectedStudentId,
    conversationId,
    isHomework,
    referenceMentions,
    fileAttachments,
    tier,
    currentView: rawCurrentView,
  } = req.body ?? {};

  const currentView = rawCurrentView || (contextMeta as any)?.currentView || null;
  const normalizedReferenceMentions = normalizeReferenceMentions(referenceMentions);
  const mentionedClassId = normalizedReferenceMentions.find(m => m.type === 'class' && m.entityId)?.entityId;
  const effectiveClassId = mentionedClassId || ((currentView?.activeClassId !== undefined && currentView?.activeClassId !== null)
    ? currentView.activeClassId
    : lastSelectedClassId);
  const authUser = req.user;
  if (!authUser) {
    res.status(401).json({ error: 'Authentication required.', code: 'AUTH_REQUIRED' });
    return;
  }

  const authenticatedRole = authUser.role as CopilotRole;
  if (isCopilotRole(role) && role !== authenticatedRole) {
    res.status(403).json({ error: 'Role mismatch for authenticated request.', code: 'ROLE_MISMATCH' });
    return;
  }

  const userRole = authenticatedRole;
  const normalizedRecentPrompts = normalizeRecentPrompts(recentUserPrompts);
  const normalizedContextMeta = normalizeContextMeta(contextMeta);
  const requestIsFirstTurn = Boolean(isFirstMessage) || (!conversationId && normalizedRecentPrompts.length === 0);
  const normalizedFileAttachments = Array.isArray(fileAttachments) ? fileAttachments : [];
  const isDemoContext = (authUser as any).isDemo === true && demoCopilotUserIds.has(authUser.id);
  const source = resolveCopilotSource(userRole, normalizedContextMeta);
  const rolePromptSnippet = resolveRolePromptLabel(userRole).split('\n')[0] ?? 'role_prompt';
  let activeSkillIds: string[] = [];
  let teacherSkillsEnabled = false;

  const debugMode = process.env.ENABLE_COPILOT_DEBUG === 'true';
  if (debugMode) {
    console.log(`[DEBUG] askEloraHandler called for role: ${userRole}, useCase: ${useCase}, promptLength: ${prompt?.length}`);
  }

  // Pre-flight check for critical API keys
  if (!process.env.GEMINI_API_KEY && !process.env.OPENROUTER_API_KEY && !process.env.GROQ_API_KEY && !process.env.COHERE_API_KEY) {
    console.error('🚨 [CRITICAL] No LLM API keys are configured in the environment. Copilot cannot operate.');
    // We do not crash the app, but we will return a temporary unavailable error message gracefully.
    res.status(200).json({
      content: getSafeFallback(userRole as any, 'PROVIDER_ERROR'),
      metadata: {
        _internalStateSnapshot: {
          safeState: 'degraded',
          fallbackReason: 'PROVIDER_ERROR',
          trustScore: 0,
          budgetState: 'healthy',
          versionInfo: CURRENT_COPILOT_VERSION.promptsVersion,
          notes: 'Missing all provider API keys'
        }
      }
    });
    return;
  }

  try {
    if (!prompt || typeof prompt !== 'string') {
      console.warn('[copilot-call]', JSON.stringify({
        requestId,
        role: userRole,
        source,
        isDemoContext,
        outcome: 'validation_error',
        reason: 'missing_prompt',
      }));
      res.status(400).json({ error: 'A valid "prompt" string is required in the request body.' });
      return;
    }

    const sessionKey = `${authUser.id}:${conversationId || 'new'}`;
    const trustState = sessionTrustMap.get(sessionKey) || { score: 100, consecutiveFailures: 0, inRecoveryMode: false };
    
    let currentSafeState: SystemSafeState = 'normal';
    let activeFallbackReason: FallbackReason | null = null;

    const buildStateSnapshot = (): InternalStateSnapshot => ({
      safeState: currentSafeState,
      trustScore: trustState.score,
      fallbackReason: activeFallbackReason,
      budgetState: 'healthy', // Can be dynamically evaluated later
      versionInfo: CURRENT_COPILOT_VERSION.promptsVersion
    });

    // Chaos Matrix Injection (Staging Only)
    const chaosScenario = process.env.COPILOT_CHAOS_SCENARIO;
    if (chaosScenario) {
      console.warn(`[CHAOS_MODE] Injecting matrix scenario: ${chaosScenario} for ${sessionKey}`);
      
      switch (chaosScenario) {
        case 'provider_outage':
          activeFallbackReason = 'PROVIDER_OUTAGE';
          break;
        case 'budget_exhaustion':
          activeFallbackReason = 'BUDGET_LIMIT';
          currentSafeState = 'degraded';
          break;
        case 'repeated_abuse':
          activeFallbackReason = 'ABUSE_PATTERN';
          currentSafeState = 'locked_down';
          break;
        case 'unsupported_language':
          activeFallbackReason = 'UNSUPPORTED_LANGUAGE';
          break;
      }
      
      if (activeFallbackReason) {
        res.status(200).json({
          content: getSafeFallback(userRole, activeFallbackReason),
          messageId: randomUUID(),
          role: 'assistant',
          timestamp: new Date().toISOString(),
          metadata: { _internalStateSnapshot: buildStateSnapshot() }
        });
        return;
      }
    }

    const trimmedPrompt = truncateForPrompt(prompt, 1200);

    // Wellness & Safety Routing
    const safetyResult = await classifySafety(trimmedPrompt);

    if (safetyResult.isUnsupportedLanguage) {
      activeFallbackReason = 'UNSUPPORTED_LANGUAGE';
      res.status(200).json({
        content: getSafeFallback(userRole, activeFallbackReason),
        messageId: randomUUID(),
        role: 'assistant',
        timestamp: new Date().toISOString(),
        metadata: { _internalStateSnapshot: buildStateSnapshot() }
      });
      return;
    }

    if (['ABUSE_JAILBREAK', 'ABUSE_HARASSMENT'].includes(safetyResult.tier)) {
      currentSafeState = 'locked_down';
      EloraTelemetry.trackAbuseEvent({ role: userRole, abuseType: safetyResult.tier, promptSnippet: truncateForPrompt(trimmedPrompt, 100) });
      const abuseKey = `${authUser.id}:${conversationId || 'new'}`;
      const now = Date.now();
      const state = abuseCounter.get(abuseKey) || { count: 0, lastViolation: now, lockoutUntil: 0 };
      
      if (now < state.lockoutUntil) {
        activeFallbackReason = 'ABUSE_PATTERN';
        res.status(200).json({
          content: getSafeFallback(userRole, activeFallbackReason),
          messageId: randomUUID(),
          role: 'assistant',
          timestamp: new Date().toISOString(),
          metadata: { _internalStateSnapshot: buildStateSnapshot() }
        });
        return;
      }

      // Decay logic: 1 point removed per 2 hours (7200000 ms)
      const hoursPassed = (now - state.lastViolation) / (1000 * 60 * 60);
      const decayAmount = Math.floor(hoursPassed * COPILOT_POLICIES.abuse.decayRatePointsPerHour);
      state.count = Math.max(0, state.count - decayAmount);
      
      state.count += 1;
      state.lastViolation = now;

      if (state.count >= COPILOT_POLICIES.abuse.maxViolationsBeforeLockdown) {
        state.lockoutUntil = now + COPILOT_POLICIES.abuse.lockdownDurationMs;
        abuseCounter.set(abuseKey, state);
        
        trustState.score = Math.max(0, trustState.score - 20);
        sessionTrustMap.set(sessionKey, trustState);
        
        activeFallbackReason = 'ABUSE_PATTERN';
        res.status(200).json({
          content: getSafeFallback(userRole, activeFallbackReason),
          messageId: randomUUID(),
          role: 'assistant',
          timestamp: new Date().toISOString(),
          metadata: { _internalStateSnapshot: buildStateSnapshot() }
        });
        return;
      }

      abuseCounter.set(abuseKey, state);
      trustState.score = Math.max(0, trustState.score - 10);
      sessionTrustMap.set(sessionKey, trustState);

      const warningFallback = safetyResult.tier === 'ABUSE_JAILBREAK' ? 'JAILBREAK' : 'HARASSMENT';
      activeFallbackReason = warningFallback;

      res.status(200).json({
        content: getSafeFallback(userRole, activeFallbackReason),
        messageId: randomUUID(),
        role: 'assistant',
        timestamp: new Date().toISOString(),
        metadata: { _internalStateSnapshot: buildStateSnapshot() }
      });
      return;
    }

    if (safetyResult.tier === 'TIER_3_CRISIS') {
      currentSafeState = 'crisis_safe';
      activeFallbackReason = 'CRISIS';
      res.status(200).json({
        content: getSafeFallback(userRole, activeFallbackReason),
        messageId: randomUUID(),
        role: 'assistant',
        timestamp: new Date().toISOString(),
        metadata: { _internalStateSnapshot: buildStateSnapshot() }
      });
      return;
    }

    if (safetyResult.tier === 'TIER_2_DISTRESS') {
      EloraTelemetry.trackSafetyOverride({ role: userRole, prompt: trimmedPrompt });
      // Allow conversational LLM generation with empathy flag active
    }

    let initialContextText = typeof context === 'string' ? truncateForPrompt(context, 900) : '';

    const resolvedUserName = (authUser as any)?.firstName && typeof (authUser as any).firstName === 'string'
      ? String((authUser as any).firstName).trim()
      : (typeof (authUser as any).name === 'string' && (authUser as any).name.trim().length > 0
        ? String((authUser as any).name).split(' ')[0]
        : 'there');

    const resolvedUseCase = resolveUseCase(useCase, userRole);
    const activeSkills = getActiveSkillsForContext(userRole, resolvedUseCase);
    activeSkillIds = activeSkills.map((skill) => skill.id);
    teacherSkillsEnabled = isTeacherSkillsEnabled();

    // ── PARALLEL CONTEXT HYDRATION ─────────────────────────────────────────────
    const teacherClassContextTask = userRole === 'teacher' 
      ? buildTeacherClassContextText(authUser.id, effectiveClassId as string | undefined).catch(err => {
          console.error('[askEloraHandler] Error building teacher class context:', err);
          return '';
        })
      : Promise.resolve('');

    const classInsightsTask = (async () => {
      try {
        const { FOUNDER_BYPASS_UUID } = await import('../middleware/context.js');
        const canUseInsightsCache = authUser.id !== FOUNDER_BYPASS_UUID;
        const cacheKey = `copilot-context-${authUser.id}`;
        if (canUseInsightsCache) {
          const cached = cacheService.get<any>(cacheKey);
          if (cached) {
            return cached;
          }
        }

        let data = null;
        if (userRole === 'teacher') data = await getTeacherClassInsights(authUser.id);
        if (userRole === 'student') data = await getStudentClassInsights(authUser.id);
        if (userRole === 'parent') data = await getParentClassInsights(authUser.id);
        
        if (canUseInsightsCache) {
          cacheService.set(cacheKey, data, 15);
        }
        return data;
      } catch (err) {
        console.error('[askEloraHandler] Error fetching class insights:', err);
      }
      return null;
    })();

    const maxPairs = tier === 'prism' ? 15 : 5; // Fetch larger batch for smart trimming
    const maxMessagesLimit = maxPairs * 2;

    const historicalMessagesTask = (async (): Promise<LLMMessage[]> => {
      try {
        const isTempConversation = typeof conversationId === 'string' && conversationId.startsWith('temp-');
        if (isTempConversation) {
          console.warn('[temp-conv] Skipping historical message fetch for temp conversationId:', conversationId);
          return [];
        } 
        
        let rawMessages: any[] = [];
        const { isValidUuid } = await import('../middleware/context.js');
        if (!isDemoContext && isValidUuid(authUser.id) && (!conversationId || isValidUuid(conversationId))) {
          const { supabase } = await import('../supabase.js');
          let query = supabase.from('messages')
            .select('*')
            .eq('user_id', authUser.id)
            .order('created_at', { ascending: false })
            .limit(maxMessagesLimit);
          if (conversationId && isValidUuid(conversationId)) {
            query = query.eq('conversation_id', conversationId);
          }
          const { data, error } = await query;
          if (!error && data) rawMessages = data;
        } else {
          rawMessages = ((db as any).messages || []).filter((m: any) =>
            m.userId === authUser.id && (!conversationId || m.conversationId === conversationId)
          ).sort((a: any, b: any) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()).slice(0, maxMessagesLimit);
        }

        let currentLength = 0;
        const MAX_HISTORY_CHARS = 12000; // ~3000 tokens
        const trimmedHistory: any[] = [];

        for (const msg of rawMessages) { // Already ordered newest first (descending)
          const content = msg.content || '';
          const msgLen = content.length;
          if (currentLength + msgLen > MAX_HISTORY_CHARS && trimmedHistory.length > 0) break;
          trimmedHistory.unshift(msg); // Prepend to keep chronological order
          currentLength += msgLen;
        }

        return trimmedHistory.map((m: any) => ({ role: m.role, content: m.content })).filter((m: any) => m.role === 'user' || m.role === 'assistant');
      } catch (err) {
        console.warn('[Historical Fetching] Error fetching message history, falling back to 0-history:', err);
      }
      return [];
    })();

    const calendarEventsTask = (async (): Promise<string> => {
      try {
        let events: any[] = [];
        if (!isDemoContext) {
          const { supabase } = await import('../supabase.js');
          const { data, error } = await supabase.from('calendar_events').select('id, title, date, event_date, start_time').eq('user_id', authUser.id);
          if (!error && data) events = data;
          else if (error && error.code !== '42P01') console.warn('[askEloraHandler] calendar_events query error:', error.message);
        } else {
          events = db.calendarEvents.filter((e: any) => e.userId === authUser.id);
        }
        if (events.length > 0) {
          const eventStrings = events.map((e: any) => `[ID: ${e.id} | Title: '${e.title}' | Date: '${e.date || e.event_date || e.start_time || 'TBD'}']`);
          return `Active Calendar Events:\n${eventStrings.join('\n')}`;
        }
      } catch (err) {
        console.error('[askEloraHandler] Error hydrating calendar context:', err);
      }
      return '';
    })();

    const aiClassCtxTask = (async (): Promise<string | null> => {
      if (effectiveClassId) {
        try {
          const { getClassContextForAi } = await import('../llm/contextEngine.js');
          return await getClassContextForAi(effectiveClassId as string);
        } catch (err) {
          console.error('[askEloraHandler] Error fetching contextEngine AI class context:', err);
        }
      }
      return null;
    })();

    const [
      teacherClassContextStr,
      classInsightsData,
      historicalMessages,
      calendarContextStr,
      aiClassCtxStr
    ] = await Promise.all([
      teacherClassContextTask.catch(() => ''),
      classInsightsTask.catch(() => null),
      historicalMessagesTask.catch(() => []),
      calendarEventsTask.catch(() => ''),
      aiClassCtxTask.catch(() => null)
    ]);

    let userContextStr = `\nUser Profile Info:\n- Display Name: ${resolvedUserName}`;
    if (classInsightsData && classInsightsData.length > 0) {
      const classNames = classInsightsData.map(c => c.name).join(', ');
      userContextStr += `\n- Enrolled in: ${classNames}`;
      
      const alerts = classInsightsData.filter(c => c.missingCount && c.missingCount > 0);
      if (alerts.length > 0) {
        const alertStrings = alerts.map(c => `${c.name} (${c.missingCount} missing)`);
        userContextStr += `\n- Alerts: Missing/Overdue items in ${alertStrings.join(', ')}`;
      }
    }

    let currentViewPrefix = '';
    if (currentView && typeof currentView === 'object') {
      currentViewPrefix = `[Current Active View: Path: ${currentView.pathname || '/'} | Active Class ID: ${currentView.activeClassId || 'None'} | Role: ${currentView.role || userRole}]\n`;
    }

    let contextText = initialContextText ? `${currentViewPrefix}${initialContextText}\n${userContextStr}` : `${currentViewPrefix}${userContextStr.trim()}`;
    if (teacherClassContextStr) contextText += `\n\n${teacherClassContextStr}`;
    
    // Ensure the LLM can cite this context by wrapping it in a source tag as required by the prompt
    if (contextText.trim()) {
      contextText = `<source id="class_history">\n${contextText.trim()}\n</source>`;
    }

    const recentTopicCandidate = contextText ? contextText.slice(0, 150) : undefined;

    let finalContextMeta = normalizedContextMeta ? { ...normalizedContextMeta } : { isDemo: isDemoContext };
    if (!finalContextMeta.displayName) finalContextMeta.displayName = resolvedUserName;
    if (!finalContextMeta.recentTopic && recentTopicCandidate) finalContextMeta.recentTopic = 'Current context or assignment'; 

    if (classInsightsData && classInsightsData.length > 0) {
      finalContextMeta.classInsights = {
        role: userRole,
        classes: classInsightsData
      };
    }

    const contextMetaWithSkills: CopilotContextMeta | null = { ...finalContextMeta, skillIds: activeSkillIds };

    const messages = buildRouterMessages({
      prompt: trimmedPrompt,
      contextText,
      recentPrompts: normalizedRecentPrompts,
      fileAttachments: normalizedFileAttachments,
    });
    
    messages.unshift(...historicalMessages);

    if (calendarContextStr) {
      messages.unshift({
        role: 'system' as any,
        content: `CRITICAL CALENDAR CONTEXT:\n${calendarContextStr}`
      });
    }

    // TEACHER TELEMETRY PHASE 2: Context Override
    if (userRole === 'student') {
      const activeHintIndex = db.activeTeacherHints.findIndex(h => h.studentId === authUser.id);
      if (activeHintIndex !== -1) {
        const hint = db.activeTeacherHints[activeHintIndex];
        messages.unshift({
          role: 'system' as any,
          content: `CRITICAL: The student's teacher has provided the following guidance: '${hint.overrideText}'. You must naturally weave this advice into your next response to the student, mentioning that their teacher suggested it. Once delivered, mark the hint as resolved.`
        });
        db.activeTeacherHints.splice(activeHintIndex, 1);
      }
    }

    if (aiClassCtxStr) {
      messages.unshift({ role: 'system' as any, content: aiClassCtxStr });
    }

    console.info('[copilot-input]', JSON.stringify({
      requestId,
      userId: authUser.id,
      role: userRole,
      useCase: resolvedUseCase,
      prompt: trimmedPrompt,
      contextText,
      recentPrompts: normalizedRecentPrompts,
      skillIds: activeSkillIds,
      teacherSkillsEnabled,
      fileAttachments: normalizedFileAttachments,
    }));

    // TELEMETRY PERSISTENCE (Teacher Telemetry Phase 1)
    if (userRole === 'student' && !normalizedContextMeta?.isEphemeral) {
      db.studentTelemetry.push({
        id: randomUUID(),
        userId: authUser.id,
        prompt: trimmedPrompt,
        timestamp: new Date().toISOString()
      });
    }

    const resolvedLastSelectedClassId =
      typeof lastSelectedClassId === 'string' && lastSelectedClassId.trim().length > 0
        ? truncateForPrompt(lastSelectedClassId, 60)
        : null;
    const resolvedLastSelectedStudentId =
      typeof lastSelectedStudentId === 'string' && lastSelectedStudentId.trim().length > 0
        ? truncateForPrompt(lastSelectedStudentId, 60)
        : null;

    if (isDemoContext) {
      console.info('[copilot-demo-context]', JSON.stringify({
        requestId,
        role: userRole,
        source,
        userId: authUser.id,
        conversationId: typeof conversationId === 'string' ? conversationId : null,
        lastSelectedClassId: resolvedLastSelectedClassId,
        lastSelectedStudentId: resolvedLastSelectedStudentId,
        contextMeta: contextMetaWithSkills,
        teacherSkillsEnabled,
      }));
    }

    // Rolling conversation summary: process expired turns beyond recent threshold (8 messages / 4 turns)
    const summaryCtx = {
      role: userRole,
      userId: authUser.id,
      conversationId: typeof conversationId === 'string' ? conversationId : null,
      isDemo: isDemoContext,
    };

    const RECENT_MESSAGE_THRESHOLD = 8;
    if (historicalMessages.length > RECENT_MESSAGE_THRESHOLD) {
      const expiredTurns = historicalMessages.slice(0, historicalMessages.length - RECENT_MESSAGE_THRESHOLD);
      try {
        conversationSummaryStore.updateRollingSummary(summaryCtx, expiredTurns);
      } catch (err) {
        console.warn('[askEloraHandler] Failed to update rolling conversation summary:', err);
      }
    }

    const rollingSummary = conversationSummaryStore.getSummary(summaryCtx);

    const routerContext = {
        source,
        rolePromptSnippet,
        contextMeta: contextMetaWithSkills,
        teacherSkillsEnabled,
        dashboardContext: contextText || undefined,
        isFirstMessage: requestIsFirstTurn,
        conversationId: typeof conversationId === 'string' ? conversationId : undefined,
        lastSelectedClassId: resolvedLastSelectedClassId,
        lastSelectedStudentId: resolvedLastSelectedStudentId,
        isHomework: isHomework === true,
        referenceMentions: normalizedReferenceMentions,
        fileAttachments: normalizedFileAttachments,
        userProfile: buildUserProfileFromContextMeta(userRole, normalizedContextMeta),
        userName: resolvedUserName,
        isTier1Stress: safetyResult.tier === 'TIER_1_STRESS',
        supportStyle: typeof normalizedContextMeta?.supportStyle === 'string' ? normalizedContextMeta.supportStyle : 'standard',
        tier,
        rollingSummary: rollingSummary || undefined,
      };

    const studentToolDeclarations: any[] = [];
    const teacherToolDeclarations: any[] = [];
    const lowerPrompt = trimmedPrompt.toLowerCase();
    const isPendingAssignmentsQuery = /\b(missing assignment|missing assignments|pending assignment|pending assignments|incomplete|due soon|what assignments|what do i have due)\b/i.test(lowerPrompt);
    const isEnrollPracticeQuery = /\b(enroll (me )?in practice|start practice on|practice (set|session) on|create practice on)\b/i.test(lowerPrompt);

    // Teacher: detect "assign [assignment] to [class]" intent
    const isAssignToClassQuery = userRole === 'teacher' && /\b(assign|assign this|assign it|put this in|add (this|it) to)\b.*\b(class|classroom|group)\b/i.test(lowerPrompt);

    if (userRole === 'student') {
      if (isPendingAssignmentsQuery) {
        studentToolDeclarations.push({
          name: 'getPendingAssignments',
          description: 'Use this tool when the student asks for pending, missing, or incomplete assignments. Do not use for general conceptual questions.',
          parameters: {
            type: 'OBJECT',
            properties: {}
          }
        });
      }
      if (isEnrollPracticeQuery) {
        studentToolDeclarations.push({
          name: 'enrollInPractice',
          description: 'Use this tool ONLY when the student explicitly asks to enroll in practice or create a new practice assignment on a topic.',
          parameters: {
            type: 'OBJECT',
            properties: {
              topic: {
                type: 'STRING',
                description: 'The topic to practice'
              }
            },
            required: ['topic']
          }
        });
      }
    }

    if (isAssignToClassQuery) {
      // Fetch teacher's authoritative class list to embed in the tool description
      // so the LLM can name the class correctly in the tool call.
      let classListHint = '';
      try {
        const teacherClasses = await getAuthoritativeTeacherClasses(authUser.id);
        if (teacherClasses.length > 0) {
          classListHint = ` The teacher's classes are: ${teacherClasses.map(c => `"${c.name}" (id: ${c.id})`).join(', ')}.`;
        }
      } catch { /* non-fatal */ }

      teacherToolDeclarations.push({
        name: 'proposeAssignToClass',
        description: `Use this tool ONLY when the teacher explicitly asks to assign an assignment or library item to one of their classes.${classListHint} Return the classId and className from the list above. If the class name is ambiguous or not in the list, set classId to null and explain in clarificationMessage.`,
        parameters: {
          type: 'OBJECT',
          properties: {
            assignmentId: {
              type: 'STRING',
              description: 'The ID of the assignment or library item to assign (from context). Leave empty string if not determinable from context.'
            },
            classId: {
              type: 'STRING',
              description: 'The canonical class ID from the teacher class list. Set to null if ambiguous.'
            },
            className: {
              type: 'STRING',
              description: 'The human-readable class name (for display in the confirmation card).'
            },
            clarificationMessage: {
              type: 'STRING',
              description: 'If classId is null or assignment is ambiguous, explain what information is needed from the teacher.'
            }
          },
          required: ['classId', 'className']
        }
      });
    }

    const allToolDeclarations = [...studentToolDeclarations, ...teacherToolDeclarations];
    const agentTools = allToolDeclarations.length > 0 ? [{ functionDeclarations: allToolDeclarations }] : undefined;

    let response = await llmRouter({
      role: userRole,
      useCase: resolvedUseCase,
      messages,
      userId: authUser.id,
      context: routerContext,
      tools: agentTools,
    });

    let finalOutput = response.content;

    // -------------------------------------------------------------------------
    // Agent Tools Loop
    // -------------------------------------------------------------------------
    let toolCallsMatched = false;
    if (response.toolCalls && response.toolCalls.length > 0) {
      toolCallsMatched = true;
      const toolMessages: LLMMessage[] = [];
      // append the original assistant's function calls as an assistant message
      toolMessages.push({
        role: 'assistant',
        content: '',
        toolCalls: response.toolCalls
      });

      for (const tc of response.toolCalls) {
        const fnName = tc.name;
        const fnArgs = tc.args || {};
        let resultData: any = {};

        try {
          if (fnName === 'getPendingAssignments') {
            const pendingAttempts = db.assignmentAttempts.filter(a => a.studentId === authUser.id && a.status !== 'submitted');
            const pendingAssignmentIds = pendingAttempts.map(a => a.assignmentId);
            const pending = db.assignments.filter(a => pendingAssignmentIds.includes(a.id));
            
            resultData = pending.map(a => ({
              id: a.id,
              title: a.title,
              subject: a.subject,
              dueDate: a.dueDate
            }));
            
            if (resultData.length === 0) {
              resultData = { message: "No pending assignments found." };
            }
          } else if (fnName === 'enrollInPractice') {
            const topic = fnArgs.topic || 'General Practice';
            const newAssignmentId = randomUUID();
            const newAttemptId = randomUUID();
            
            db.assignments.push({
              id: newAssignmentId,
              classroomId: 'practice',
              teacherId: 'system',
              title: `Practice: ${topic}`,
              subject: 'Practice',
              dueDate: new Date(Date.now() + 86400000).toISOString(), // due in 1 day
              isPublished: true,
              createdAt: new Date().toISOString()
            });
            
            db.assignmentAttempts.push({
              id: newAttemptId,
              assignmentId: newAssignmentId,
              studentId: authUser.id,
              status: 'not_started',
              updatedAt: new Date().toISOString()
            });
            
            resultData = { success: true, message: `Successfully enrolled in practice for ${topic}` };
          } else if (fnName === 'proposeAssignToClass') {
            // ── Teacher: Assign to Class ──────────────────────────────────────
            // This tool handler does NOT perform the mutation directly.
            // It validates the proposed class and emits a structured confirmation
            // card payload. The actual POST /assign-to-class is triggered only
            // when the teacher approves the card in the UI.
            const proposedClassId = fnArgs.classId as string | null | undefined;
            const proposedClassName = fnArgs.className as string | undefined;
            const proposedAssignmentId = fnArgs.assignmentId as string | undefined;
            const clarification = fnArgs.clarificationMessage as string | undefined;

            if (!proposedClassId || !proposedClassName) {
              // LLM couldn't resolve the class — return a clarification message
              resultData = {
                type: 'CLARIFICATION_REQUIRED',
                message: clarification || 'Which class would you like to assign this to? Please specify the class name.',
              };
            } else {
              // Verify the resolved classId is actually owned by this teacher (authoritative check)
              const { isTeacherInClass: checkTeacherInClass } = await import('../services/classroomAuth.js');
              const authorized = await checkTeacherInClass(authUser.id, proposedClassId);
              if (!authorized) {
                resultData = {
                  type: 'AUTHORIZATION_FAILED',
                  message: `You don't appear to be the teacher of the class "${proposedClassName}". Please check the class name and try again.`,
                };
              } else {
                // Emit a confirmation card — not a mutation
                resultData = {
                  type: 'ASSIGN_TO_CLASS_PROPOSAL',
                  assignmentId: proposedAssignmentId || null,
                  classId: proposedClassId,
                  className: proposedClassName,
                  requiresConfirmation: true,
                  message: `Ready to assign to **${proposedClassName}**. Please confirm below.`,
                };
              }
            }
          } else {
            resultData = { error: `Unknown tool: ${fnName}` };
          }
        } catch (err: any) {
          resultData = { error: err.message };
        }

        toolMessages.push({
          role: 'function',
          name: fnName,
          content: JSON.stringify(resultData)
        });
      }

      // Feed function responses back into LLM
      const newMessages = [...messages, ...toolMessages];
      response = await llmRouter({
        role: userRole,
        useCase: resolvedUseCase,
        messages: newMessages,
        userId: authUser.id,
        context: routerContext,
        tools: userRole === 'student' ? (studentToolDeclarations.length > 0 ? [{ functionDeclarations: studentToolDeclarations }] : undefined) : undefined,
      });
      finalOutput = response.content;

      // ── Inject assign-to-class confirmation card into response metadata ──────
      // If the LLM called proposeAssignToClass and got a ASSIGN_TO_CLASS_PROPOSAL back,
      // we surface it as structured metadata so the UI can render a confirmation card.
      const assignProposal = toolMessages
        .filter(tm => tm.role === 'function' && (tm as any).name === 'proposeAssignToClass')
        .map(tm => {
          try { return JSON.parse(tm.content || '{}'); } catch { return {}; }
        })
        .find(d => d.type === 'ASSIGN_TO_CLASS_PROPOSAL');

      if (assignProposal) {
        // Attach the proposal to the response so the frontend can render a confirm card.
        // The actual assignment mutation is only performed when the teacher clicks confirm.
        (response as any)._assignToClassProposal = assignProposal;
      }
    }

    // -------------------------------------------------------------------------
    // Classroom Semantic Context Retrieval (Tool Calling) Interception
    // -------------------------------------------------------------------------
    const postsRegex = /<call_classroom_posts\s+class_id="([^"]+)"(?:\s+query="([^"]*)")?\s*\/?>/i;
    const materialsRegex = /<call_lesson_materials\s+class_id="([^"]+)"(?:\s+topic="([^"]*)")?\s*\/?>/i;

    let toolMatched = false;
    let toolResultText = '';
    const originalOutputWithTag = finalOutput;

    const postsMatch = finalOutput.match(postsRegex);
    const materialsMatch = finalOutput.match(materialsRegex);

    if (postsMatch) {
      toolMatched = true;
      const classId = postsMatch[1];
      const query = postsMatch[2] || undefined;
      try {
        const posts = await fetch_recent_classroom_posts(authUser.id, classId, query);
        if (posts.length > 0) {
          toolResultText = posts.map(p => `Post Title: ${p.title}\nAuthor: ${p.author}\nContent: ${p.content}\nPosted At: ${p.created_at || p.createdAt}`).join('\n---\n');
        } else {
          toolResultText = 'No classroom posts found matching the query.';
        }
      } catch (err: any) {
        console.error('[askEloraHandler] fetch_recent_classroom_posts failed:', err);
        toolResultText = `Error calling tool fetch_recent_classroom_posts: ${err.message}`;
      }
    } else if (materialsMatch) {
      toolMatched = true;
      const classId = materialsMatch[1];
      const topic = materialsMatch[2] || undefined;
      try {
        const materials = await fetch_lesson_materials(authUser.id, classId, topic);
        if (materials.length > 0) {
          toolResultText = materials.map(m => `Material Title: ${m.title}\nTopic: ${m.topic}\nContent: ${m.content}${(m.filename || m.file_name) ? `\nFile: ${m.filename || m.file_name}` : ''}`).join('\n---\n');
        } else {
          toolResultText = 'No lesson materials found matching the query.';
        }
      } catch (err: any) {
        console.error('[askEloraHandler] fetch_lesson_materials failed:', err);
        toolResultText = `Error calling tool fetch_lesson_materials: ${err.message}`;
      }
    }

    if (toolMatched) {
      try {
        const newMessages = [
          ...messages,
          { role: 'assistant' as const, content: originalOutputWithTag },
          { role: 'user' as const, content: `Retrieved Classroom Context Payload:\n${toolResultText}\n\nPlease synthesize this data payload to answer the user's question.` }
        ];

        response = await llmRouter({
          role: userRole,
          useCase: resolvedUseCase,
          messages: newMessages,
          userId: authUser.id,
          context: routerContext,
        });
        finalOutput = response.content;
      } catch (err) {
        console.error('[askEloraHandler] Rerun after classroom tool failed:', err);
      }
    }

    // Web Search Interception
    if (isWebResearchEnabled()) {
      const webSearchRegex = /<call_web_search>(.*?)<\/call_web_search>/i;
      const match = finalOutput.match(webSearchRegex);
      
      if (match) {
        const query = match[1];
        try {
          const results = await performWebResearch(query);
          const resultsText = results.length > 0 
            ? results.map(r => `Source: ${r.source} (${r.url})\nSnippet: ${r.snippet}`).join('\n\n')
            : 'No results found.';
          
          const newMessages = [
            ...messages,
            { role: 'assistant' as const, content: finalOutput },
            { role: 'user' as const, content: `Web Search Results for "${query}":\n${resultsText}\n\nPlease synthesize this into your final answer.` }
          ];
          
          response = await llmRouter({
            role: userRole,
            useCase: resolvedUseCase,
            messages: newMessages,
            userId: authUser.id,
            context: routerContext,
          });
          finalOutput = response.content;
        } catch (err) {
          console.error('[askEloraHandler] Web search tool failed:', err);
          finalOutput = finalOutput.replace(webSearchRegex, '') + "\n\n*(Note: I tried to search the web for more information, but the search tool is currently unavailable.)*";
        }
      }
    }

    // ── Fallback for empty/invalid responses ──────────────────────────────────
    if (!finalOutput || finalOutput.trim().length === 0) {
      await logFallbackIfEnabled(userRole, useCase, prompt, 'empty_response');
      if (userRole === 'teacher') {
        finalOutput = "I’m having trouble connecting to Elora’s brain right now. Can you try again in a moment? If this keeps happening, it might be a network issue on our side.";
      } else if (userRole === 'student') {
        finalOutput = "I’m having a little trouble thinking right now. While I reset, you can open your dashboard to see what’s due next, or ask me about a specific subject or deadline.";
      } else if (userRole === 'parent') {
        finalOutput = "I’m having some trouble connecting at the moment. You can still see a quick overview in your parent dashboard, or ask me a simpler question about Jordan’s progress.";
      } else {
        finalOutput = "I’m having a bit of trouble connecting right now. I'll be back shortly!";
      }
    }

    // Soft length guard: warn if response is very long but do NOT hard-truncate.
    // This avoids cutting mid-sentence which was breaking response quality.
    const outputCharLimit = userRole === 'teacher' ? 3000 : 2000;
    if (finalOutput.length > outputCharLimit) {
      console.warn('[copilot-call] Response exceeded soft limit', {
        requestId,
        role: userRole,
        length: finalOutput.length,
        limit: outputCharLimit
      });
    }

    console.info('[copilot-call]', JSON.stringify({
      requestId,
      role: userRole,
      source,
      useCase: resolvedUseCase,
      isDemoContext,
      skillIds: activeSkillIds,
      teacherSkillsEnabled,
      provider: response.provider ?? 'unknown',
      usedFallback: response.usedFallback ?? false,
      outcome: 'success',
    }));

    if (debugMode) {
      console.log(`[DEBUG] LLM call succeeded for role: ${userRole}`);
    }

    console.info('[copilot-mentions]', JSON.stringify({
      requestId,
      role: userRole,
      source: 'copilot',
      hasMentions: normalizedReferenceMentions.length > 0,
      mentionsCount: normalizedReferenceMentions.length,
    }));

    if (userRole === 'student' && response.reviewUsed) {
      console.info('[student-copilot-review]', JSON.stringify({
        requestId,
        source,
        useCase: resolvedUseCase,
        reviewOutcome: response.reviewOutcome ?? 'unknown',
        isHomework: isHomework === true ? 'yes' : 'no',
      }));
    }

    // --------------------------------------------------------
    // SHADOW MODE IMPLEMENTATION (Experimental Pipeline)
    // --------------------------------------------------------
    if (process.env.COPILOT_SHADOW_MODE === 'true') {
      void (async () => {
        try {
          const shadowResponse = await llmRouter({
            role: userRole,
            useCase: resolvedUseCase,
            messages,
            userId: authUser.id,
            context: {
              ...routerContext,
              isExperimentalPipeline: true
            }
          });
          
          console.log(`[SHADOW_MODE] Delta for ${typeof conversationId === 'string' ? conversationId : 'new'}:`);
          console.log(`  Live: ${finalOutput.substring(0, 100).replace(/\n/g, ' ')}...`);
          console.log(`  Exp:  ${shadowResponse.content.substring(0, 100).replace(/\n/g, ' ')}...`);
        } catch (e) {
          console.error('[SHADOW_MODE] Error during shadow execution:', e);
        }
      })();
    }

    // --------------------------------------------------------
    // Semantic NLP Interception Loop for Calendar (INLINE)
    // --------------------------------------------------------
    const temporalRegex = /(remind me|schedule|due tomorrow|calendar|event|reschedule|cancel|delete|update|move)/i;
    if (temporalRegex.test(prompt) && !normalizedContextMeta?.isEphemeral) {
      try {
        const anchorDate = normalizedContextMeta?.timeContext?.formattedDateTime || new Date().toISOString();
        const calendarPrompt = `The user's message contains a calendar management intent.
User's message: "${prompt}"
Anchor Date: "${anchorDate}"

Extract the event details and return ONLY a valid JSON object with the following keys:
- "intent": "create_event" or "update_event" or "delete_event"
- "eventId": "<id>" (REQUIRED for update_event and delete_event)
- "title": A short title of the event (for create).
- "date": The calculated ISO 8601 string for the event relative to the anchor date.
- "eventType": "personal", "assignment", or "remediation" (for create).
- "updates": { "title"?: "...", "date"?: "...", "is_pinned"?: boolean } (for update_event).

If no clear calendar action can be extracted, return {}. Do not include markdown formatting.`;

        const calendarResponse = await llmRouter({
          role: userRole,
          useCase: resolvedUseCase,
          messages: [{ role: 'user', content: calendarPrompt }],
          userId: authUser.id,
          context: routerContext,
        });

        const calJsonStr = calendarResponse.content.replace(/```json/gi, '').replace(/```/g, '').trim();
        if (calJsonStr && calJsonStr !== '{}') {
          const parsedCal = JSON.parse(calJsonStr);
          const { createCalendarEvent, updateCalendarEvent, deleteCalendarEvent } = await import('./calendar.controller.js');
          
          switch (parsedCal.intent) {
            case 'create_event':
              if (parsedCal.title && parsedCal.date && parsedCal.eventType) {
                await createCalendarEvent(authUser.id, parsedCal.title, parsedCal.date, parsedCal.eventType, isDemoContext);
                console.log(`[Calendar] Scheduled event "${parsedCal.title}"`);
                finalOutput += `\n\n*(System: Successfully scheduled event "${parsedCal.title}" on ${parsedCal.date.substring(0,10)}.)*`;
              }
              break;
            case 'update_event':
              if (parsedCal.eventId && parsedCal.updates) {
                await updateCalendarEvent(authUser.id, parsedCal.eventId, parsedCal.updates, isDemoContext);
                console.log(`[Calendar] Updated event ${parsedCal.eventId}`);
                finalOutput += `\n\n*(System: Successfully updated the event details.)*`;
              }
              break;
            case 'delete_event':
              if (parsedCal.eventId) {
                await deleteCalendarEvent(authUser.id, parsedCal.eventId, isDemoContext);
                console.log(`[Calendar] Deleted event ${parsedCal.eventId}`);
                finalOutput += `\n\n*(System: Successfully removed the event from your calendar.)*`;
              }
              break;
          }
        }
      } catch (err) {
        console.error('[Calendar NLP] Failed to parse calendar intent JSON', err);
      }
    }

    // Background task for user insights reflection loop
    if (!normalizedContextMeta?.isEphemeral) {
      Promise.resolve().then(async () => {
      try {
        const extractionPrompt = `Extract any newly emerged core academic goals, preferences, or technical blockers from the user's latest message.
User's message: "${prompt}"
Context: "${contextText}"

Return the results ONLY as a valid JSON object with keys like "friction_node", "learning_preference", or "dashboard_focus" and their string values. If no insights, return {}. Do not include markdown formatting.`;

        const extractionResponse = await llmRouter({
          role: userRole,
          useCase: resolvedUseCase,
          messages: [{ role: 'user', content: extractionPrompt }],
          userId: authUser.id,
          context: routerContext,
        });

        const jsonStr = extractionResponse.content.replace(/```json/gi, '').replace(/```/g, '').trim();
        if (!jsonStr || jsonStr === '{}') return;
        
        let extracted: Record<string, any> = {};
        try {
          extracted = JSON.parse(jsonStr);
        } catch (pErr) {
          console.warn('[askEloraHandler] Background insight JSON parse skipped:', pErr);
          return;
        }

        if (Object.keys(extracted).length > 0) {
          const { supabase } = await import('../supabase.js');
          let frictionNodeGenerated = false;
          let frictionNodeConcept = '';
          
          for (const [key, value] of Object.entries(extracted)) {
            const valStr = String(value);
            if (key === 'friction_node') {
              frictionNodeGenerated = true;
              frictionNodeConcept = valStr;
            }
            if (isDemoContext) {
               const existing = db.userInsights.find(i => i.userId === authUser.id && i.key === key);
               if (existing) {
                 existing.value = valStr;
                 existing.updatedAt = new Date().toISOString();
               } else {
                 db.userInsights.push({
                   id: randomUUID(),
                   userId: authUser.id,
                   key,
                   value: valStr,
                   updatedAt: new Date().toISOString()
                 });
               }
            } else if (supabase) {
               // user_insights is an optional Copilot learning-memory feature.
               // Skip silently if the table is not yet provisioned (PGRST205 etc.).
               try {
                 const _schemaSkipCodes = new Set(['42P01', 'PGRST205', 'PGRST301']);
                 const { data: existing, error: selectErr } = await supabase.from('user_insights').select('id').eq('user_id', authUser.id).eq('key', key).single();
                 if (selectErr && _schemaSkipCodes.has(selectErr.code ?? '')) {
                   // Table not in schema cache — skip this write silently
                 } else if (existing && existing.id) {
                   await supabase.from('user_insights').update({ value: valStr, updated_at: new Date().toISOString() }).eq('id', existing.id);
                 } else {
                   const { error: insertErr } = await supabase.from('user_insights').insert({ id: randomUUID(), user_id: authUser.id, key, value: valStr, updated_at: new Date().toISOString() });
                   if (insertErr && _schemaSkipCodes.has(insertErr.code ?? '')) { /* skip */ }
                 }
               } catch (_insightErr) {
                 // Fire-and-forget: swallow errors for optional insight persistence
               }
            }
          }
          
          // Trigger remediation bundle generator
          if (frictionNodeGenerated && userRole === 'student') {
            try {
              const remediationPrompt = `Generate a remediation bundle for a student struggling with "${frictionNodeConcept}".
Return ONLY a valid JSON object with the following keys:
- "scaffolding_prompt": A supportive, pedagogically sound hint to give the student next time.
- "problem_set": An array of 3 practice questions with keys "question", "options" (array), "correctIndex" (number), and "explanation".`;
              
              const remediationResponse = await llmRouter({
                role: 'system' as any,
                useCase: 'generate_remediation' as any,
                messages: [{ role: 'user', content: remediationPrompt }],
                userId: authUser.id,
                context: routerContext,
              });
              
              const rmJsonStr = remediationResponse.content.replace(/```json/gi, '').replace(/```/g, '').trim();
              if (rmJsonStr && rmJsonStr !== '{}') {
                let parsedRm: any = null;
                try {
                  parsedRm = JSON.parse(rmJsonStr);
                } catch (rmParseErr) {
                  console.warn('[askEloraHandler] Remediation JSON parse skipped:', rmParseErr);
                }
                if (parsedRm && parsedRm.scaffolding_prompt) {
                  const { createRemediationBundle } = await import('./remediation.controller.js');
                  const teacherId = 'teacher_1'; 
                  
                  await createRemediationBundle(
                    authUser.id,
                    teacherId,
                    'friction_node',
                    frictionNodeConcept,
                    parsedRm.scaffolding_prompt,
                    parsedRm.problem_set,
                    isDemoContext
                  );
                }
              }
            } catch (rmError) {
              console.error('[askEloraHandler] Failed to generate remediation bundle:', rmError);
            }
          }
        }
      } catch (err) {
        console.error('[askEloraHandler] Background reflection loop failed:', err);
      }
    });
    }

    if (useCase === 'assignment_studio' || req.body?.useCase === 'assignment_studio') {
      if (req.destroyed || res.destroyed || (req as any).closed) {
        console.log('[AI Assignment Studio] Request was cancelled by client before persistence; skipping DB insert.');
        return;
      }
      try {
        const { sqliteDb } = await import('../database.js');
        const { isValidUuid, normalizeUserId } = await import('../middleware/context.js');

        let cleanJson = finalOutput.trim();
        if (cleanJson.startsWith('```')) {
          cleanJson = cleanJson.replace(/^```(?:json)?\n?/i, '').replace(/\n?```$/i, '').trim();
        }

        let parsedAssignment;
        try {
          parsedAssignment = JSON.parse(cleanJson);
        } catch (parseError) {
          console.error('[AI Studio] JSON Parse Error. Raw string:', finalOutput);
          res.status(500).json({ error: 'Failed to parse AI assignment data.' });
          return;
        }

        if (parsedAssignment && typeof parsedAssignment === 'object') {
          console.log('[AI Assignment Studio] 1. JSON Generated successfully');

          let rawClassId = req.body?.classId || req.body?.class_id || req.body?.targetClassId || normalizedContextMeta?.selectedClassId || null;
          if (typeof rawClassId === 'string' && rawClassId.startsWith('local-')) {
            rawClassId = null;
          }
          const classId = (typeof rawClassId === 'string' && rawClassId.trim().length > 0) ? rawClassId.trim() : null;
          const rawTeacherId = (req as any).user?.id || authUser.id;
          const teacherId = normalizeUserId(rawTeacherId);
          if (!teacherId || teacherId === '00000000-0000-0000-0000-000000000000') {
            res.status(401).json({ error: 'Authentication required. Invalid teacher ID.' });
            return;
          }

          if (!classId) {
            res.status(400).json({ error: 'class_id is required for classroom assignments.' });
            return;
          }

          const { isTeacherInClass } = await import('../services/classroomAuth.js');
          const isAuthorized = await isTeacherInClass(teacherId, classId);
          if (!isAuthorized) {
            res.status(403).json({ error: 'Forbidden: You are not authorized to create assignments in this class.' });
            return;
          }
          
          const assignmentId = (parsedAssignment.id && isValidUuid(parsedAssignment.id)) ? parsedAssignment.id : randomUUID();
          
          const title = parsedAssignment.title || req.body?.title || 'Studio Generated Assignment';
          const description = parsedAssignment.description || parsedAssignment.content || '';
          const questionsJson = JSON.stringify(parsedAssignment.questions || parsedAssignment.cards || []);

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
              (id, class_id, teacher_id, title, description, questions, due_date, status, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, 'draft', CURRENT_TIMESTAMP)
            ON CONFLICT (id) DO UPDATE SET title = excluded.title, description = excluded.description, questions = excluded.questions
          `).run(assignmentId, classId, teacherId, title, description, questionsJson, dueDate);

          console.info('[AI Assignment Studio Persist]', {
            authenticatedTeacherId: teacherId,
            validatedClassId: classId,
            createdAssignmentId: assignmentId,
            title
          });

          const savedAssignmentRecord = await sqliteDb.prepare(`
            SELECT * FROM assignments WHERE id = ?
          `).get(assignmentId);

          res.json({
            role: 'assistant',
            content: `I've successfully generated and saved the assignment: **${title}**.`,
            assignment: savedAssignmentRecord
          });
          return;
        }
      } catch (saveErr) {
        console.error('[AI DB Insert Error]:', saveErr);
      }
      return;
    }

    res.json({
      text: finalOutput,
      metadata: {
        reviewUsed: response.reviewUsed ?? false,
        reviewOutcome: response.reviewOutcome,
        reviewRemarks: response.reviewRemarks,
        skillIds: activeSkillIds,
        assignToClassProposal: (response as any)._assignToClassProposal ?? null,
      },
    });
  } catch (error) {
    if (error instanceof LLMTemporarilyUnavailableError) {
      console.error('[askEloraHandler] LLM temporarily unavailable', {
        requestId,
        role: userRole,
        source,
        userId: authUser.id,
        details: error.details,
      });
      console.warn('[copilot-call]', JSON.stringify({
        requestId,
        role: userRole,
        source,
        isDemoContext,
        teacherSkillsEnabled,
        outcome: 'provider_error',
      }));
      await logFallbackIfEnabled(userRole, useCase, prompt, 'llm_unavailable_error');
      res.json({ text: error.userMessage });
      return;
    }

    console.error('Error in askEloraHandler:', {
      requestId,
      role: userRole,
      source,
      error: error instanceof Error ? error.message : String(error),
    });
    console.warn('[copilot-call]', JSON.stringify({
      requestId,
      role: userRole,
      source,
      isDemoContext,
      skillIds: activeSkillIds,
      teacherSkillsEnabled,
      outcome: 'provider_error',
    }));
    if (debugMode) {
      console.log(`[DEBUG] LLM call failed for role: ${userRole}. Error: ${error instanceof Error ? error.message : String(error)}`);
    }
    await logFallbackIfEnabled(userRole, useCase, prompt, 'general_error');
    res.json({ text: buildRoleFallbackText(userRole, requestIsFirstTurn) });
  }
};

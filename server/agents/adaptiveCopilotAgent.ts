import { callModel } from '../llm/eloraLlmClient.js';
import { loadSkillContent } from '../lib/skills.js';
import { getActiveSkillsForContext } from '../../src/lib/llm/skills.js';

// ── Shared types ──────────────────────────────────────────────────────────────

export type WizardStep = 'BASICS' | 'OBJECTIVES' | 'TASKS' | 'MISSION' | 'REVIEW';

export type WizardActionType =
  | 'objectives'
  | 'tasks'
  | 'support_variant'
  | 'challenge_variant'
  | 'mission'
  | 'review';

export interface WizardCopilotClassContext {
  id?: string;
  name?: string;
  gradeLevel?: string;
  subject?: string;
  size?: number;
  masteryTrends?: string[];
}

export interface WizardCopilotAssignmentContext {
  title?: string;
  description?: string;
  durationMinutes?: number;
  dueDate?: string;
  missionType?: string;
}

export interface WizardCopilotObjective {
  id?: string;
  text: string;
  bloomLevel?: string;
}

export interface WizardCopilotTask {
  id?: string;
  title: string;
  type?: string;
  estimatedMinutes?: number;
  description?: string;
}

export interface WizardCopilotMissionContext {
  missionType?: string;
  difficulty?: string;
  storyHook?: string;
  reward?: { xp?: number; badge?: string; label?: string };
}

export interface WizardCopilotInput {
  wizardStep: WizardStep;
  actionType: WizardActionType;
  class?: WizardCopilotClassContext;
  assignment?: WizardCopilotAssignmentContext;
  objectives?: WizardCopilotObjective[];
  tasks?: WizardCopilotTask[];
  mission?: WizardCopilotMissionContext;
  history?: string[];
  historyPreferences?: { prefersShortTasks: boolean; prefersSupport: boolean };
  retrievedDocs?: string[];
}

// ── Output types ──────────────────────────────────────────────────────────────

export interface AdaptiveCopilotObjectiveSuggestion {
  text: string;
}

export interface AdaptiveCopilotTaskSuggestion {
  title: string;
  type: 'warmup' | 'main' | 'reflection';
  estimatedMinutes?: number;
  instructions: string;
}

export interface AdaptiveCopilotMissionSuggestion {
  missionType: string;
  difficulty: string;
  storyHook: string;
  reward: { xp: number; badge: string; label: string };
  rationale: string;
}

export interface AdaptiveCopilotReviewNote {
  theme: 'Clarity' | 'Time' | 'Differentiation' | 'Alignment' | 'Other';
  feedback: string;
  suggestedTasks?: AdaptiveCopilotTaskSuggestion[];
}

export interface AdaptiveCopilotOutput {
  step: WizardStep;
  actionType: WizardActionType;
  needsClarification: boolean;
  clarifyingQuestion: string | null;
  suggestions: {
    objectives: AdaptiveCopilotObjectiveSuggestion[];
    tasks: AdaptiveCopilotTaskSuggestion[];
    mission: AdaptiveCopilotMissionSuggestion | null;
    reviewNotes: AdaptiveCopilotReviewNote[];
  };
  metadata: {
    adapted: boolean;
    adaptationReason: string | null;
    confidence: 'high' | 'medium' | 'low';
    clarificationOptions?: string[] | null;
    adaptationNotes?: string[];
  };
}

// ── Skill loader ──────────────────────────────────────────────────────────────

const getSkillIdForAction = (actionType: WizardActionType): string => {
  switch (actionType) {
    case 'objectives': return 'elora-teacher-objectives-refiner';
    case 'tasks':
    case 'support_variant':
    case 'challenge_variant': return 'elora-teacher-tasks-time-aware';
    case 'mission': return 'elora-teacher-mission-grounded';
    case 'review': return 'elora-teacher-review-coach';
    default: return 'elora-teacher-adaptive-copilot';
  }
};

const loadAdaptiveSkill = (actionType: WizardActionType): string => {
  const skills = getActiveSkillsForContext('teacher', 'teacher_wizard_copilot');
  const skillId = getSkillIdForAction(actionType);
  const skill = skills.find((s) => s.id === skillId) || skills.find((s) => s.id === 'elora-teacher-adaptive-copilot');
  if (!skill) return '';
  return loadSkillContent(skill) ?? '';
};

// ── Prompt builders ───────────────────────────────────────────────────────────

export const buildSystemPrompt = (skillContent: string): string => {
  const parts: string[] = [
    'You are Elora Copilot embedded inside the Elora Assignment & Mission Wizard.',
    'Your task is to generate step-aware, context-grounded, copy-ready suggestions for teachers.',
    'You MUST return a single valid JSON object matching the exact schema defined in your skill instructions.',
    'Do NOT wrap the JSON in markdown code fences. Return raw JSON only.',
    'Do NOT invent student names, scores, or curriculum codes unless they are provided in the context.',
    '',
  ];

  if (skillContent.length > 0) {
    parts.push('--- SKILL INSTRUCTIONS ---');
    parts.push(skillContent);
  }

  return parts.join('\n');
};

export const buildUserPrompt = (input: WizardCopilotInput): string => {
  const lines: string[] = [];

  lines.push(`Wizard Step: ${input.wizardStep}`);
  lines.push(`Action requested: ${input.actionType}`);
  lines.push('');

  // Class context
  if (input.class) {
    const c = input.class;
    lines.push('## Class Context');
    if (c.name) lines.push(`- Class name: ${c.name}`);
    if (c.gradeLevel) lines.push(`- Grade level: ${c.gradeLevel}`);
    if (c.subject) lines.push(`- Subject: ${c.subject}`);
    if (typeof c.size === 'number') lines.push(`- Students: ${c.size}`);
    if (c.masteryTrends && c.masteryTrends.length > 0) {
      lines.push(`- Weak topics from mastery data: ${c.masteryTrends.join(', ')}`);
    }
    lines.push('');
  }

  // Assignment context
  if (input.assignment) {
    const a = input.assignment;
    lines.push('## Assignment Context');
    if (a.title) lines.push(`- Title: ${a.title}`);
    if (a.description) lines.push(`- Description: ${a.description.slice(0, 200)}`);
    if (a.durationMinutes) lines.push(`- Duration: ${a.durationMinutes} minutes`);
    if (a.missionType) lines.push(`- Mission type: ${a.missionType}`);
    if (a.dueDate) lines.push(`- Due date: ${a.dueDate}`);
    lines.push('');
  }

  // Existing objectives (for tasks/mission/review steps)
  if (input.objectives && input.objectives.length > 0) {
    lines.push('## Existing Objectives');
    input.objectives.forEach((o, i) => {
      lines.push(`${i + 1}. ${o.text}${o.bloomLevel ? ` [${o.bloomLevel}]` : ''}`);
    });
    lines.push('');
  }

  // Existing tasks (for mission/review steps)
  if (input.tasks && input.tasks.length > 0) {
    lines.push('## Existing Tasks');
    input.tasks.forEach((t, i) => {
      const mins = t.estimatedMinutes ? ` (${t.estimatedMinutes} min)` : '';
      lines.push(`${i + 1}. [${t.type ?? 'task'}] ${t.title}${mins}`);
      if (t.description) lines.push(`   ${t.description.slice(0, 120)}`);
    });
    lines.push('');
  }

  // Current mission state (for mission/review steps)
  if (input.mission) {
    const m = input.mission;
    lines.push('## Current Mission Configuration');
    if (m.missionType) lines.push(`- Type: ${m.missionType}`);
    if (m.difficulty) lines.push(`- Difficulty: ${m.difficulty}`);
    if (m.storyHook) lines.push(`- Story hook: ${m.storyHook}`);
    lines.push('');
  }

  // History / adaptation signal
  if (input.history && input.history.length > 0) {
    lines.push('## Teacher Preference History');
    lines.push('(Use this to adapt your output style and format.)');
    input.history.slice(-6).forEach((h) => lines.push(`- ${h}`));
    lines.push('');
  }

  // Retrieved docs / RAG context
  if (input.retrievedDocs && input.retrievedDocs.length > 0) {
    lines.push('## Retrieved Curriculum Context');
    lines.push('You MUST ground your response in the following context. If the context is irrelevant, safely ignore it without hallucinating.');
    input.retrievedDocs.slice(0, 3).forEach((d, i) => {
      lines.push(`<source id="curriculum_doc_${i}">\n${d.slice(0, 500)}\n</source>`);
    });
    lines.push('');
  }

  // History Preferences
  if (input.historyPreferences) {
    if (input.historyPreferences.prefersShortTasks || input.historyPreferences.prefersSupport) {
      lines.push('## Implicit Preferences (Session History)');
      if (input.historyPreferences.prefersShortTasks) {
        lines.push('- Teacher prefers shorter/quicker tasks. Default to shorter duration options or splitting complex tasks.');
      }
      if (input.historyPreferences.prefersSupport) {
        lines.push('- Teacher prefers having explicit support variants or accessible entry points. Default to providing more scaffolding.');
      }
      lines.push('**Note:** If you apply these preferences, mention it explicitly in `adaptationNotes`.');
      lines.push('');
    }
  }

  lines.push('---');
  lines.push('CRITICAL: For `adaptationNotes`, you MUST act as a specific, actionable Quality Coach. DO NOT use generic phrases like "context was limited". Instead, provide concrete tips like: "Try adding what students will produce (e.g., a short summary or diagram)." or "I shortened the task sequence to fit 20 minutes."');
  
  if (input.actionType === 'tasks' || input.actionType === 'support_variant' || input.actionType === 'challenge_variant') {
    lines.push('If the provided topic is missing/extremely short, OR if the time (durationMinutes) is missing, do NOT generate suggestions.');
    lines.push('Instead, return `needsClarification: true`, a polite `clarifyingQuestion` (e.g., asking for time or focus), and `clarificationOptions` (e.g., ["15 minutes", "30 minutes", "45 minutes"] or ["Reading focus", "Practice problems"]).');
    lines.push('If the initial tasks are too vague (e.g., "Read Chapter 5"), STILL generate full, improved scaffolded task suggestions. Provide specific instructions and outputs. Use `adaptationNotes` to surface coaching tips on how to improve task clarity.');
  } else {
    lines.push('If the provided topic is missing or extremely short (e.g., less than 3 characters), do NOT generate suggestions. Instead, return `needsClarification: true`, a polite `clarifyingQuestion` asking for more detail, and `clarificationOptions` (e.g. 3 concrete topic examples like "Mitosis basics", "Cell membranes").');
  }
  lines.push(`Otherwise, generate the "${input.actionType}" suggestions.`);
  lines.push('Return JSON only.');

  return lines.join('\n');
};

// ── Response parser ───────────────────────────────────────────────────────────

export const FALLBACK_OUTPUT = (input: WizardCopilotInput): AdaptiveCopilotOutput => ({
  step: input.wizardStep,
  actionType: input.actionType,
  needsClarification: true,
  clarifyingQuestion:
    'Could you tell me more about the topic or class so I can generate better suggestions?',
  suggestions: { objectives: [], tasks: [], mission: null, reviewNotes: [] },
  metadata: { adapted: false, adaptationReason: null, confidence: 'low', adaptationNotes: [] },
});

const sanitizeTask = (t: unknown): AdaptiveCopilotTaskSuggestion | null => {
  if (typeof t !== 'object' || t === null) return null;
  const obj = t as Record<string, unknown>;
  if (typeof obj.title !== 'string' || !obj.title.trim()) return null;
  const type = ['warmup', 'main', 'reflection'].includes(String(obj.type))
    ? (obj.type as 'warmup' | 'main' | 'reflection')
    : 'main';
  return {
    title: String(obj.title).trim().slice(0, 80),
    type,
    estimatedMinutes:
      typeof obj.estimatedMinutes === 'number' ? Math.round(obj.estimatedMinutes) :
      typeof obj.minutes === 'number' ? Math.round(obj.minutes as number) : undefined,
    instructions:
      typeof obj.instructions === 'string'
        ? obj.instructions.trim().slice(0, 400)
        : '',
  };
};

const parseMission = (m: unknown): AdaptiveCopilotMissionSuggestion | null => {
  if (typeof m !== 'object' || m === null) return null;
  const obj = m as Record<string, unknown>;
  const reward = typeof obj.reward === 'object' && obj.reward !== null
    ? obj.reward as Record<string, unknown>
    : {};
  return {
    missionType: typeof obj.missionType === 'string' ? obj.missionType : 'quest',
    difficulty: typeof obj.difficulty === 'string' ? obj.difficulty : 'challenge',
    storyHook: typeof obj.storyHook === 'string' ? obj.storyHook.slice(0, 400) : '',
    reward: {
      xp: typeof reward.xp === 'number' ? reward.xp : 100,
      badge: typeof reward.badge === 'string' ? reward.badge : '⭐',
      label: typeof reward.label === 'string' ? reward.label.slice(0, 40) : 'Achievement',
    },
    rationale: typeof obj.rationale === 'string' ? obj.rationale.slice(0, 200) : '',
  };
};

export const parseResponse = (raw: string, input: WizardCopilotInput): AdaptiveCopilotOutput => {
  // Strip markdown fences if present
  const stripped = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(stripped);
    if (typeof parsed !== 'object' || parsed === null) throw new Error('Root is not an object');
  } catch (err) {
    // Try to extract JSON object from the string
    const match = stripped.match(/\{[\s\S]*\}/);
    if (!match) throw new Error('Failed to find JSON block in output: ' + stripped);
    try {
      parsed = JSON.parse(match[0]);
    } catch (innerErr) {
      throw new Error('Failed to parse extracted JSON block: ' + innerErr);
    }
  }

  const rawSuggestions = (parsed.suggestions as Record<string, unknown>) ?? {};

  // Objectives
  const objectives: AdaptiveCopilotObjectiveSuggestion[] = Array.isArray(rawSuggestions.objectives)
    ? rawSuggestions.objectives
        .filter((o): o is Record<string, unknown> => typeof o === 'object' && o !== null)
        .map((o) => ({ text: String(o.text ?? '').trim() }))
        .filter((o) => o.text.length > 0)
        .slice(0, 5)
    : [];

  // Tasks
  const tasks: AdaptiveCopilotTaskSuggestion[] = Array.isArray(rawSuggestions.tasks)
    ? rawSuggestions.tasks
        .map(sanitizeTask)
        .filter((t): t is AdaptiveCopilotTaskSuggestion => t !== null)
        .slice(0, 6)
    : [];

  // Mission
  const mission = parseMission(rawSuggestions.mission ?? null);

  // Review notes
  const reviewNotes: AdaptiveCopilotReviewNote[] = Array.isArray(rawSuggestions.reviewNotes)
    ? rawSuggestions.reviewNotes
        .filter((n): n is Record<string, unknown> => typeof n === 'object' && n !== null)
        .map((n) => {
          const themeStr = String(n.theme ?? 'Other');
          const theme = ['Clarity', 'Time', 'Differentiation', 'Alignment'].includes(themeStr) ? themeStr as any : 'Other';
          const feedback = String(n.feedback ?? '').trim();
          const suggestedTasks = Array.isArray(n.suggestedTasks)
            ? n.suggestedTasks.map(sanitizeTask).filter((t): t is AdaptiveCopilotTaskSuggestion => t !== null)
            : undefined;
          return { theme, feedback, suggestedTasks };
        })
        .filter((n) => n.feedback.length > 0)
        .slice(0, 6)
    : [];

  const meta = (parsed.metadata as Record<string, unknown>) ?? {};
  const confidence = ['high', 'medium', 'low'].includes(String(meta.confidence))
    ? (meta.confidence as 'high' | 'medium' | 'low')
    : 'medium';

  const clarificationOptions = Array.isArray(parsed.clarificationOptions) 
    ? parsed.clarificationOptions.map(String) 
    : Array.isArray(meta.clarificationOptions) ? meta.clarificationOptions.map(String) : null;
  const adaptationNotes = Array.isArray(meta.adaptationNotes) ? meta.adaptationNotes.map(String) : [];

  return {
    step: input.wizardStep,
    actionType: input.actionType,
    needsClarification: Boolean(parsed.needsClarification),
    clarifyingQuestion:
      typeof parsed.clarifyingQuestion === 'string' && parsed.clarifyingQuestion.trim()
        ? parsed.clarifyingQuestion.trim()
        : null,
    suggestions: { objectives, tasks, mission, reviewNotes },
    metadata: {
      adapted: Boolean(meta.adapted),
      adaptationReason:
        typeof meta.adaptationReason === 'string' ? meta.adaptationReason.trim() || null : null,
      confidence,
      clarificationOptions,
      adaptationNotes,
    },
  };
};

// ── Main entry ────────────────────────────────────────────────────────────────

export async function generateAdaptiveCopilotSuggestion(
  input: WizardCopilotInput,
): Promise<AdaptiveCopilotOutput> {
  const skillContent = loadAdaptiveSkill(input.actionType);
  const systemPrompt = buildSystemPrompt(skillContent);
  const userPrompt = buildUserPrompt(input);

  let attempt = 0;
  const maxAttempts = 3;
  let lastError = '';

  while (attempt < maxAttempts) {
    attempt++;
    try {
      const messages = [
        { role: 'system' as const, content: systemPrompt },
        { role: 'user' as const, content: userPrompt }
      ];

      if (attempt > 1) {
        messages.push({
          role: 'user' as const,
          content: `Your previous response failed to parse as valid JSON. Ensure you return ONLY valid JSON matching the schema. Error details: ${lastError}`,
        });
      }

      const rawContent = await callModel({
        agentName: 'wizard-copilot',
        messages,
        temperature: attempt === 1 ? 0.35 : 0.1, // Lower temperature on retries for stricter formatting
        maxTokens: 1400,
        complexity: 'reasoning',
        retries: 1,
      });

      // Verifier step: parseResponse will strictly check the schema and throw if invalid
      return parseResponse(rawContent, input);

    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      console.warn(`[adaptiveCopilotAgent] Verifier failed on attempt ${attempt}:`, lastError);
      
      if (attempt === maxAttempts) {
        console.error('[adaptiveCopilotAgent] All execution attempts failed', {
          wizardStep: input.wizardStep,
          actionType: input.actionType,
          lastError,
        });
        return FALLBACK_OUTPUT(input);
      }
    }
  }

  return FALLBACK_OUTPUT(input);
}

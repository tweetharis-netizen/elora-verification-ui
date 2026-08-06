import { getAuthHeaders } from './dataService.js';

// ── Types mirrored from the server agent ─────────────────────────────────────
// (kept here to avoid cross-boundary imports between client and server)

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

export interface WizardCopilotRequest {
  wizardStep: WizardStep;
  actionType: WizardActionType;
  class?: WizardCopilotClassContext;
  assignment?: WizardCopilotAssignmentContext;
  objectives?: WizardCopilotObjective[];
  tasks?: WizardCopilotTask[];
  mission?: WizardCopilotMissionContext;
  history?: string[];
  retrievedDocs?: string[];
}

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

export interface AdaptiveCopilotResponse {
  step: WizardStep;
  actionType: WizardActionType;
  needsClarification: boolean;
  clarifyingQuestion: string | null;
  suggestions: {
    objectives: AdaptiveCopilotObjectiveSuggestion[];
    tasks: AdaptiveCopilotTaskSuggestion[];
    mission: AdaptiveCopilotMissionSuggestion | null;
    reviewNotes: string[];
  };
  metadata: {
    adapted: boolean;
    adaptationReason: string | null;
    confidence: 'high' | 'medium' | 'low';
    clarificationOptions?: string[] | null;
    adaptationNotes?: string[];
  };
}

// ── API call ──────────────────────────────────────────────────────────────────

// Relative path works on every domain: Vite proxy handles local dev,
// production frontend and backend share the same origin.
const API_BASE = '/api';

/**
 * Calls the adaptive wizard copilot endpoint.
 * Falls back gracefully if the server returns an error or the flag is disabled.
 */
export const callWizardCopilot = async (
  payload: WizardCopilotRequest,
): Promise<AdaptiveCopilotResponse> => {
  const response = await fetch(`${API_BASE}/elora/wizard-copilot`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(
      `Wizard copilot request failed (${response.status}): ${text.slice(0, 200)}`,
    );
  }

  return response.json() as Promise<AdaptiveCopilotResponse>;
};

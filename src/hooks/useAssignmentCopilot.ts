import { useState } from 'react';
import { callWizardCopilot } from '../services/wizardCopilotService';
import type { WizardActionType as CopilotActionType } from '../services/wizardCopilotService';
import { useWizardHistory } from './useWizardHistory';
import type { WizardDiscardReason } from './useWizardHistory';
import { shouldGateCopilotAccess, useAuthGate } from './useAuthGate';
import { useAuth } from '../auth/AuthContext';
import { useDemoMode } from './useDemoMode';

import {
  type AssignmentBasicsState,
  type AssignmentObjective,
  type AssignmentTask,
  type AssignmentTaskType,
  type MissionType,
  type DifficultyTier,
  type MissionReward
} from '../components/assignments/assignmentWizardTypes';

const generateClientId = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
};

export interface UseAssignmentCopilotProps {
  basics: AssignmentBasicsState;
  title: string;
  selectedClassName?: string;
  missionType?: MissionType;
  difficulty?: DifficultyTier;
  reward?: MissionReward;
  objectives: AssignmentObjective[];
  tasks: AssignmentTask[];
  onSetObjectives: (objs: AssignmentObjective[]) => void;
  onSetTasks: (tasks: AssignmentTask[]) => void;
  onSetMission: (data: { missionType?: MissionType; difficulty?: DifficultyTier; reward?: MissionReward }) => void;
  onClarify?: (answer: string) => void;
}

export function useAssignmentCopilot({
  basics,
  title,
  selectedClassName,
  missionType,
  difficulty,
  objectives,
  tasks,
  onSetObjectives,
  onSetTasks,
  onSetMission,
  onClarify,
}: UseAssignmentCopilotProps) {
  const { currentUser, isGuest, isVerified } = useAuth();
  const isDemo = useDemoMode();
  const { openGate } = useAuthGate();
  
  const [suggesting, setSuggesting] = useState(false);
  const [copilotRationale, setCopilotRationale] = useState<string | null>(null);
  const [pendingSuggestion, setPendingSuggestion] = useState<{ type: string; data: any; notes?: string[] } | null>(null);
  const [discardReason, setDiscardReason] = useState<WizardDiscardReason | null>(null);
  const [clarificationQuestion, setClarificationQuestion] = useState<string | null>(null);
  const [clarificationOptions, setClarificationOptions] = useState<string[] | null>(null);
  const [clarificationActionType, setClarificationActionType] = useState<string | null>(null);
  const { recordAccept, recordDiscard, recordClarification, getHistorySummary } = useWizardHistory();

  const ACTION_MAP: Record<string, { actionType: CopilotActionType; wizardStep: 'OBJECTIVES' | 'TASKS' | 'MISSION' | 'REVIEW' }> = {
    format:       { actionType: 'objectives',        wizardStep: 'OBJECTIVES' },
    content:      { actionType: 'tasks',             wizardStep: 'TASKS' },
    support:      { actionType: 'support_variant',   wizardStep: 'TASKS' },
    challenge:    { actionType: 'challenge_variant', wizardStep: 'TASKS' },
    gamification: { actionType: 'mission',           wizardStep: 'MISSION' },
    review:       { actionType: 'review',            wizardStep: 'REVIEW' },
  };

  const handleCopilotAction = async (actionType: string) => {
    if (!basics.classId || !basics.topic) return;

    const isGatedUser = shouldGateCopilotAccess({ isVerified, isGuest });
    const isDemoTeacher = isDemo && currentUser?.role === 'teacher';
    
    if (isDemoTeacher || isGatedUser) {
      openGate('use AI suggestions');
      return;
    }

    setSuggesting(true);
    setCopilotRationale(null);
    setPendingSuggestion(null);
    setDiscardReason(null);
    setClarificationQuestion(null);
    setClarificationOptions(null);
    setClarificationActionType(null);

    const mapping = ACTION_MAP[actionType];
    if (!mapping) {
      setSuggesting(false);
      return;
    }

    try {
      const response = await callWizardCopilot({
        wizardStep: mapping.wizardStep,
        actionType: mapping.actionType,
        class: {
          id: basics.classId,
          name: selectedClassName,
          gradeLevel: basics.level || undefined,
          subject: basics.subject || undefined,
        },
        assignment: {
          title: title || undefined,
          description: basics.sourceMaterial || undefined,
          durationMinutes: basics.estimatedDuration ?? undefined,
          dueDate: basics.dueDate || undefined,
          missionType: missionType,
        },
        objectives: objectives.map(o => ({ id: o.id, text: o.text })),
        tasks: tasks.map(t => ({
          id: t.id,
          title: t.title,
          type: t.type?.toLowerCase(),
          estimatedMinutes: t.estimatedMinutes,
          description: t.description,
        })),
        mission: missionType ? {
          missionType,
          difficulty,
        } : undefined,
        history: getHistorySummary(),
      });

      if (response.needsClarification && response.clarifyingQuestion) {
        setClarificationQuestion(response.clarifyingQuestion);
        setClarificationOptions(response.metadata.clarificationOptions || null);
        setClarificationActionType(actionType);
        setSuggesting(false);
        return;
      }

      if (actionType === 'format' && response.suggestions.objectives.length > 0) {
        const newObjs = response.suggestions.objectives.map((o, i) => ({
          id: generateClientId(),
          text: o.text,
          order: i,
          source: 'ai_suggested' as const,
        }));
        setPendingSuggestion({ type: 'format', data: newObjs, notes: response.metadata.adaptationNotes });
        const adapted = response.metadata.adapted ? ` (Adapted: ${response.metadata.adaptationReason})` : '';
        setCopilotRationale(`I've drafted ${newObjs.length} aligned learning objectives for your topic and class level.${adapted}`);

      } else if (actionType === 'content' && response.suggestions.tasks.length > 0) {
        const newTasks = response.suggestions.tasks.map((t, i) => ({
          id: generateClientId(),
          title: t.title,
          description: t.instructions,
          objectiveIds: objectives.length > 0 ? [objectives[i % objectives.length]?.id].filter(Boolean) : [],
          order: i,
          source: 'ai_suggested' as const,
          type: (t.type === 'reflection' ? 'Reflection' : 'Practice') as AssignmentTaskType,
          estimatedMinutes: t.estimatedMinutes,
        }));
        setPendingSuggestion({ type: 'content', data: newTasks, notes: response.metadata.adaptationNotes });
        setCopilotRationale(`I've outlined ${newTasks.length} scaffolded tasks mapped to your learning objectives.`);

      } else if ((actionType === 'support' || actionType === 'challenge') && response.suggestions.tasks.length > 0) {
        const variantTasks = response.suggestions.tasks.map((t, i) => ({
          id: generateClientId(),
          title: t.title,
          description: t.instructions,
          objectiveIds: objectives.length > 0 ? [objectives[0]?.id].filter(Boolean) : [],
          order: tasks.length + i,
          source: 'ai_suggested' as const,
          type: 'Practice' as AssignmentTaskType,
          estimatedMinutes: t.estimatedMinutes,
        }));
        setPendingSuggestion({ type: 'content_append', data: variantTasks, notes: response.metadata.adaptationNotes });
        setCopilotRationale(`I've generated a ${actionType === 'support' ? 'support' : 'challenge'} variant for your tasks.`);

      } else if (actionType === 'gamification' && response.suggestions.mission) {
        const m = response.suggestions.mission;
        const missionData = {
          missionType: m.missionType,
          difficulty: m.difficulty,
          reward: { label: m.reward.label, xp: m.reward.xp, badge: m.reward.badge },
          storyHook: m.storyHook,
        };
        setPendingSuggestion({ type: 'gamification', data: missionData, notes: response.metadata.adaptationNotes });
        const rationale = m.rationale || `I recommend a '${m.missionType}' mission at '${m.difficulty}' difficulty.`;
        setCopilotRationale(rationale);

      } else if (actionType === 'review' && response.suggestions.reviewNotes.length > 0) {
        setPendingSuggestion({ type: 'review', data: response.suggestions.reviewNotes, notes: response.metadata.adaptationNotes });
        setCopilotRationale(`I've analysed the assignment and have ${response.suggestions.reviewNotes.length} quality notes.`);

      } else {
        setCopilotRationale("To get better task ideas, please choose at least a class, a topic, and a rough time (e.g., 20 or 40 minutes).");
      }
    } catch (err) {
      console.error('[UnifiedAssignmentWizard] Copilot action failed', err);
      setCopilotRationale('Sorry, I ran into an issue generating suggestions. Please try again.');
    } finally {
      setSuggesting(false);
    }
  };

  const applyPendingSuggestion = (mode: 'insert' | 'replace') => {
    if (!pendingSuggestion) return;

    const typeToAction: Record<string, CopilotActionType> = {
      format: 'objectives',
      content: 'tasks',
      content_append: 'support_variant',
      gamification: 'mission',
      review: 'review',
    };
    const historyAction = typeToAction[pendingSuggestion.type] ?? 'objectives';
    const historyStep = pendingSuggestion.type === 'format' ? 'OBJECTIVES'
      : pendingSuggestion.type.startsWith('content') ? 'TASKS'
      : pendingSuggestion.type === 'gamification' ? 'MISSION' : 'REVIEW';
    
    if (pendingSuggestion.type === 'format') {
       if (mode === 'replace') onSetObjectives(pendingSuggestion.data);
       else onSetObjectives([...objectives, ...pendingSuggestion.data]);
    } else if (pendingSuggestion.type === 'content') {
       if (mode === 'replace') onSetTasks(pendingSuggestion.data);
       else onSetTasks([...tasks, ...pendingSuggestion.data]);
    } else if (pendingSuggestion.type === 'content_append') {
       onSetTasks([...tasks, ...pendingSuggestion.data]);
    } else if (pendingSuggestion.type === 'gamification') {
       onSetMission({
         difficulty: pendingSuggestion.data.difficulty,
         missionType: pendingSuggestion.data.missionType,
         reward: pendingSuggestion.data.reward
       });
    }
    
    recordAccept(historyStep, historyAction);
    setPendingSuggestion(null);
    setDiscardReason(null);
  };

  const applyReviewTaskFix = (suggestedTasks: any[], mode: 'insert' | 'replace') => {
    if (mode === 'replace') {
      onSetTasks(suggestedTasks);
    } else {
      onSetTasks([...tasks, ...suggestedTasks]);
    }
    recordAccept('REVIEW', 'review');
    // We intentionally do NOT clear the pendingSuggestion (the Review Notes)
    // because the teacher might want to apply fixes from other bullets too!
  };

  const handleDiscardSuggestion = (reason?: WizardDiscardReason) => {
    if (!pendingSuggestion) return;
    if (reason) {
      const typeToAction: Record<string, CopilotActionType> = {
        format: 'objectives',
        content: 'tasks',
        content_append: 'support_variant',
        gamification: 'mission',
        review: 'review',
      };
      const historyAction = typeToAction[pendingSuggestion.type] ?? 'objectives';
      const historyStep = pendingSuggestion.type === 'format' ? 'OBJECTIVES'
        : pendingSuggestion.type.startsWith('content') ? 'TASKS'
        : pendingSuggestion.type === 'gamification' ? 'MISSION' : 'REVIEW';
      recordDiscard(historyStep, historyAction, reason);
      setPendingSuggestion(null);
      setDiscardReason(null);
    } else {
      setDiscardReason('other');
    }
  };

  const submitClarification = (answer: string) => {
    if (!clarificationActionType) return;
    
    onClarify?.(answer);
    
    const mapping = ACTION_MAP[clarificationActionType];
    if (mapping) {
      recordClarification(mapping.wizardStep, mapping.actionType, answer);
    }
    
    const actionToRun = clarificationActionType;
    setClarificationQuestion(null);
    setClarificationOptions(null);
    setClarificationActionType(null);
    
    // Allow state updates to propagate
    setTimeout(() => {
      handleCopilotAction(actionToRun);
    }, 100);
  };

  return {
    suggesting,
    copilotRationale,
    pendingSuggestion,
    discardReason,
    clarificationQuestion,
    clarificationOptions,
    clarificationActionType,
    handleCopilotAction,
    applyPendingSuggestion,
    applyReviewTaskFix,
    handleDiscardSuggestion,
    submitClarification,
    setCopilotRationale,
    setPendingSuggestion,
    clearClarification: () => {
      setClarificationQuestion(null);
      setClarificationOptions(null);
      setClarificationActionType(null);
    }
  };
}

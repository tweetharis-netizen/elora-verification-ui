import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Sparkles, Zap, Target, ChevronRight, ChevronLeft, BookOpen,
  Star, CheckCircle2, RefreshCw, ArrowLeft, Plus, X, Loader2, ListChecks, Shield, Sword, Trophy
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import MissionTypeCard from '../missions/MissionTypeCard';
import DifficultySelector from '../missions/DifficultySelector';
import RewardConfigurator from '../missions/RewardConfigurator';
import { ClassSelector } from '../classroom/ClassSelector';
import {
  type MissionType, type DifficultyTier, type MissionReward,
  MISSION_TYPE_META, DIFFICULTY_META,
  type AssignmentBasicsState, type AssignmentClassOption, type AssignmentWizardStep,
  type AssignmentObjective, type AssignmentTask, type AssignmentAttachment, type AssignmentTaskType
} from './assignmentWizardTypes';
import { getMyClasses, suggestAssignmentObjectives, suggestAssignmentTasks, createTeacherAssignment, uploadAssignmentAttachment } from '../../services/dataService';
import type { TeacherClass, CreateTeacherAssignmentPayload } from '../../services/dataService';
import { useWizardHistory } from '../../hooks/useWizardHistory';
import { useAuth } from '../../auth/AuthContext';
import { useDemoMode } from '../../hooks/useDemoMode';
import { useAuthGate } from '../../hooks/useAuthGate';
import { useAssignmentCopilot } from '../../hooks/useAssignmentCopilot';
import WizardContextStep from './wizard/steps/WizardContextStep';
import WizardFormatStep from './wizard/steps/WizardFormatStep';
import WizardContentStep from './wizard/steps/WizardContentStep';
import WizardGamificationStep from './wizard/steps/WizardGamificationStep';
import WizardReviewStep from './wizard/steps/WizardReviewStep';
import CopilotSidebar from './wizard/CopilotSidebar';
import { useToast } from '../ui/Toast';

type UnifiedWizardStep = 'context' | 'format' | 'content' | 'gamification' | 'review';

const STEP_LABELS_STANDARD: UnifiedWizardStep[] = ['context', 'format', 'content', 'review'];
const STEP_LABELS_MISSION: UnifiedWizardStep[] = ['context', 'format', 'content', 'gamification', 'review'];

const STEP_TITLES: Record<UnifiedWizardStep, string> = {
  context: 'Context & Basics',
  format: 'Format & Objectives',
  content: 'Tasks & Content',
  gamification: 'Gamification',
  review: 'Review & Publish',
};

interface UnifiedWizardProps {
  classes: AssignmentClassOption[];
  isLoadingClasses?: boolean;
  onCancel: () => void;
  onComplete?: () => void;
}

const generateClientId = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
};

export default function UnifiedAssignmentWizard({ classes, isLoadingClasses, onCancel, onComplete }: UnifiedWizardProps) {
  const navigate = useNavigate();
  const { currentUser, isGuest, isVerified } = useAuth();
  const isDemo = useDemoMode();
  const { openGate } = useAuthGate();
  const [step, setStep] = useState<UnifiedWizardStep>('context');
  const [isMissionFormat, setIsMissionFormat] = useState(false);
  
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Scroll to top of content when step changes
  useEffect(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [step]);
  
  const currentStepLabels = isMissionFormat ? STEP_LABELS_MISSION : STEP_LABELS_STANDARD;

  const [basics, setBasics] = useState<AssignmentBasicsState>({
    classId: null,
    subject: '',
    level: '',
    topic: '',
    dueDate: (() => {
      const d = new Date();
      d.setDate(d.getDate() + 7);
      return d.toISOString().split('T')[0];
    })(),
    estimatedDuration: null,
    sourceMaterial: '',
  });

  const [title, setTitle] = useState('');
  const [missionType, setMissionType] = useState<MissionType | undefined>('quest');
  const [difficulty, setDifficulty] = useState<DifficultyTier | undefined>('challenge');
  const [reward, setReward] = useState<MissionReward | undefined>({ xp: 100, badge: '🏆', label: 'Mission Complete' });
  
  const [objectives, setObjectives] = useState<AssignmentObjective[]>([]);
  const [tasks, setTasks] = useState<AssignmentTask[]>([]);
  const [attachments, setAttachments] = useState<AssignmentAttachment[]>([]);

  // Errors State
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [saving, setSaving] = useState(false);
  const { showToast } = useToast();

  const { getHistorySummary } = useWizardHistory();
  
  const selectedClass = (classes || []).find(c => c.id === basics.classId);

  const copilot = useAssignmentCopilot({
    basics,
    title,
    selectedClassName: selectedClass?.name,
    missionType,
    difficulty,
    objectives,
    tasks,
    onSetObjectives: setObjectives,
    onSetTasks: setTasks,
    onSetMission: ({ difficulty, missionType, reward }) => {
      if (difficulty) setDifficulty(difficulty);
      if (missionType) setMissionType(missionType);
      if (reward) setReward(reward);
    },
    onClarify: (answer) => {
      const match = answer.match(/^(\d+)\s*min/i);
      if (match) {
        setBasics(prev => ({ ...prev, estimatedDuration: Number(match[1]) }));
      } else if (!isNaN(Number(answer)) && Number(answer) > 0) {
        setBasics(prev => ({ ...prev, estimatedDuration: Number(answer) }));
      } else {
        setBasics(prev => ({ ...prev, topic: prev.topic.length < 3 ? answer : `${prev.topic} (${answer})` }));
      }
    }
  });

  // Helper to infer class level
  const inferClassLevel = (classOption: AssignmentClassOption | null) => {
    if (!classOption) return '';
    if (classOption.level?.trim()) return classOption.level.trim();
    return classOption.name.match(/(Sec\s*\d+|Grade\s*\d+|Year\s*\d+)/i)?.[0] ?? '';
  };

  // Auto-select class on mount
  useEffect(() => {
    if (classes && classes.length > 0 && !basics.classId) {
      const params = new URLSearchParams(window.location.search);
      const queryClassId = params.get('classId') || params.get('classroomId');
      if (queryClassId && classes.some(c => c.id === queryClassId)) {
        setBasics(prev => ({ ...prev, classId: queryClassId }));
      } else {
        setBasics(prev => ({ ...prev, classId: classes[0].id }));
      }
    }
  }, [classes, basics.classId]);

  useEffect(() => {
    if (basics.classId) {
      const cls = (classes || []).find(c => c.id === basics.classId);
      if (cls) {
        setBasics(prev => ({ ...prev, subject: cls.subject || '', level: inferClassLevel(cls) }));
      }
    }
  }, [basics.classId, classes]);

  const validateStep = (currentStep: UnifiedWizardStep): boolean => {
    const newErrors: Record<string, string> = {};

    if (currentStep === 'context') {
      if (!basics.classId) {
        newErrors.classId = 'Please select a class.';
      }
      if (!basics.topic || !basics.topic.trim()) {
        newErrors.topic = 'Please enter a topic or unit.';
      }
      if (!basics.dueDate) {
        newErrors.dueDate = 'Please select a due date.';
      }
    } else if (currentStep === 'format') {

      if (objectives.length === 0) {
        newErrors.objectives = 'Please add at least one learning objective.';
      } else {
        const emptyObjs = objectives.some(obj => !obj.text || !obj.text.trim());
        if (emptyObjs) {
          newErrors.objectives = 'Please ensure all learning objectives have text.';
        }
      }
    } else if (currentStep === 'content') {
      if (tasks.length === 0) {
        newErrors.tasks = 'Please add at least one task.';
      } else {
        tasks.forEach((task, index) => {
          if (!task.title || !task.title.trim()) {
            newErrors[`task_${index}_title`] = 'Please enter a task title.';
          }
          if (!task.description || !task.description.trim()) {
            newErrors[`task_${index}_description`] = 'Please enter task instructions.';
          }
        });
      }
    } else if (currentStep === 'gamification') {
      if (isMissionFormat) {
        if (!missionType) {
          newErrors.missionType = 'Please select a mission type.';
        }
        if (!difficulty) {
          newErrors.difficulty = 'Please select a difficulty tier.';
        }
        if (!reward || !reward.label || !reward.label.trim()) {
          newErrors.rewardLabel = 'Please enter a reward label.';
        }
        if (!reward || reward.xp === undefined || reward.xp === null) {
          newErrors.rewardXp = 'Please enter XP reward.';
        }
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleContinue = () => {
    if (validateStep(step)) {
      goNext();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleContinue();
    }
  };

  const goBack = () => {
    const idx = currentStepLabels.indexOf(step);
    if (idx > 0) setStep(currentStepLabels[idx - 1]);
    else onCancel();
  };

  const goNext = () => {
    const idx = currentStepLabels.indexOf(step);
    if (idx < currentStepLabels.length - 1) setStep(currentStepLabels[idx + 1]);
  };




  const handleSave = async (publish: boolean) => {
    if (!basics.classId) return;
    setSaving(true);
    try {
      const payload: CreateTeacherAssignmentPayload & { questions?: unknown; class_id?: string } = {
        classId: basics.classId,
        class_id: basics.classId,
        title: title || `${basics.topic} ${isMissionFormat ? 'Mission' : 'Assignment'}`,
        dueDate: basics.dueDate,
        subject: basics.subject,
        level: basics.level,
        description: isMissionFormat && missionType
          ? `${MISSION_TYPE_META[missionType].icon} ${MISSION_TYPE_META[missionType].label} · ${basics.topic}`
          : basics.topic,
        publish,
        status: publish ? 'published' : 'draft',
        sourceMaterial: basics.sourceMaterial || undefined,
        objectives: objectives.map((o, i) => ({ id: o.id, text: o.text, order: i })),
        tasks: tasks.map((t, i) => ({ id: t.id, title: t.title, description: t.description, type: t.type, estimatedMinutes: t.estimatedMinutes, order: i })),
        taskObjectives: tasks.flatMap(t => t.objectiveIds.map(oid => ({ taskId: t.id, objectiveId: oid }))),
        questions: tasks,
      };

      if (isMissionFormat) {
        payload.missionType = missionType;
        payload.difficulty = difficulty;
        payload.reward = reward;
        payload.estimatedDurationMinutes = difficulty && DIFFICULTY_META[difficulty] ? DIFFICULTY_META[difficulty].suggestedMinutes : (difficulty ? 30 : undefined);
      }

      console.log("🚨 REAL FRONTEND SENDING:", payload);
      const created = await createTeacherAssignment(payload);
      
      if (attachments.length > 0 && created?.id) {
         for (const att of attachments) {
             if (att.localFileRef) {
                 await uploadAssignmentAttachment(created.id, att.id, att.localFileRef).catch((err) => {
                   console.error('Attachment upload failed:', err);
                 });
             }
         }
      }

      onComplete?.();
    } catch (err) {
      console.error('Save failed:', err);
      showToast('Failed to save assignment. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const renderProgressBar = () => {
    const idx = currentStepLabels.indexOf(step);
    return (
      <div className="mb-6 flex items-center gap-3">
        {currentStepLabels.map((s, i) => (
          <div key={s} className="flex-1">
            <div
              className={`h-1.5 rounded-full transition-all duration-300 ${
                i <= idx 
                  ? 'bg-teal-500' 
                  : 'bg-slate-200 dark:bg-white/10'
              }`}
            />
          </div>
        ))}
        <span className="shrink-0 text-xs font-medium text-slate-500">
          {idx + 1}/{currentStepLabels.length}
        </span>
      </div>
    );
  };

  return (
    <div className="min-h-full flex flex-col bg-slate-50 dark:bg-slate-950">
      {/* Header */}
      <div className="shrink-0 z-30 border-b border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900">
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-6 py-4">
          <button
            onClick={goBack}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-800 text-slate-600 dark:text-white/80 shadow-sm hover:border-slate-300 dark:hover:border-white/20 hover:text-slate-900 dark:hover:text-white transition-all"
          >
            <ArrowLeft size={16} />
          </button>
          <div className="flex-1 min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Assignment Creator</p>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white truncate">{STEP_TITLES[step]}</h1>
          </div>
        </div>
      </div>

      <div className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 flex gap-6 lg:gap-8">
          {/* Left: Progress Sidebar */}
          <div className="hidden lg:flex flex-col w-48 xl:w-56 shrink-0 pb-6 space-y-6 sticky top-6 self-start">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-widest text-slate-400 mb-3">Progress</h3>
                <div className="space-y-3">
                  {currentStepLabels.map((s, i) => {
                    const idx = currentStepLabels.indexOf(step);
                    const isPast = i < idx;
                    const isCurrent = i === idx;
                    const colorClasses = isCurrent ? 'border-teal-600 bg-teal-600 text-white shadow-sm' : isPast ? 'border-teal-200 bg-teal-50 text-teal-700' : 'border-slate-200 bg-white text-slate-400';
                    return (
                      <div key={s} className={`flex items-center gap-3 ${isPast || isCurrent ? 'text-slate-700 dark:text-slate-200' : 'text-slate-400'}`}>
                        <div className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 text-[10px] font-bold transition-colors ${colorClasses}`}>
                          {isPast ? <CheckCircle2 size={12} strokeWidth={2.5} /> : (i + 1)}
                        </div>
                        <span className={`text-sm ${isCurrent ? 'font-bold text-slate-900 dark:text-white' : 'font-medium'}`}>{STEP_TITLES[s]}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
              
              {(basics.classId || basics.topic) && (
                <div className="pt-6 border-t border-slate-200 dark:border-white/10">
                  <h3 className="text-xs font-bold uppercase tracking-widest text-slate-400 mb-3">Context</h3>
                  {selectedClass && (
                    <div className="mb-2">
                      <p className="text-xs text-slate-500 dark:text-slate-400">Class</p>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">{selectedClass.name}</p>
                    </div>
                  )}
                  {basics.topic && (
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Topic</p>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">{basics.topic}</p>
                    </div>
                  )}
                </div>
              )}
          </div>

          {/* Center: Steps */}
          <div className="flex-1 flex flex-col min-w-0 bg-transparent relative">
            <div ref={scrollContainerRef} className="flex-1 pr-2 pb-8">
            <div className="lg:hidden mb-8">
              {renderProgressBar()}
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={step}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.15, ease: 'easeOut' }}
              >
                {step === 'context' && (
                  <WizardContextStep
                    classes={classes}
                    isLoadingClasses={isLoadingClasses}
                    basics={basics}
                    setBasics={setBasics}
                    errors={errors}
                    setErrors={setErrors}
                    handleKeyDown={handleKeyDown}
                  />
                )}

                {step === 'format' && (
                  <WizardFormatStep
                    isMissionFormat={isMissionFormat}
                    setIsMissionFormat={setIsMissionFormat}
                    objectives={objectives}
                    setObjectives={setObjectives}
                    errors={errors}
                    setErrors={setErrors}
                  />
                )}

                {step === 'content' && (
                  <WizardContentStep
                    tasks={tasks}
                    setTasks={setTasks}
                    errors={errors}
                    setErrors={setErrors}
                  />
                )}

                {step === 'gamification' && isMissionFormat && (
                  <WizardGamificationStep
                    missionType={missionType}
                    setMissionType={setMissionType}
                    difficulty={difficulty}
                    setDifficulty={setDifficulty}
                    reward={reward}
                    setReward={setReward}
                    errors={errors}
                    setErrors={setErrors}
                  />
                )}

                {step === 'review' && (
                  <WizardReviewStep
                    isMissionFormat={isMissionFormat}
                    basics={basics}
                    selectedClassName={selectedClass?.name}
                    title={title}
                    missionType={missionType}
                    difficulty={difficulty}
                    reward={reward}
                    tasks={tasks}
                    reviewNotes={copilot.pendingSuggestion?.type === 'review' ? copilot.pendingSuggestion.data : undefined}
                    applyReviewTaskFix={copilot.applyReviewTaskFix}
                  />
                )}
              </motion.div>
            </AnimatePresence>
            </div>

            {/* Footer Area */}
            {step !== 'review' ? (
              <div className="relative z-10 shrink-0 mt-4 flex justify-end px-4 sm:px-8">
                <button
                  type="button"
                  onClick={handleContinue}
                  disabled={isLoadingClasses}
                  className="w-full sm:w-auto flex items-center justify-center gap-2 rounded-xl px-6 py-3 sm:py-2.5 text-sm font-bold text-white shadow-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed bg-teal-600 hover:bg-teal-700"
                >
                  Continue <ChevronRight size={16} />
                </button>
              </div>
            ) : (
              <div className="relative z-10 shrink-0 mt-4 flex items-center justify-end px-4 sm:px-8">
                <div className="flex gap-4">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSave(false)}
                    className="px-6 py-2.5 rounded-xl border-2 border-slate-200 dark:border-white/10 bg-white/80 dark:bg-slate-800/50 backdrop-blur-sm text-sm font-bold text-slate-600 dark:text-white/80 shadow-sm hover:border-slate-300 dark:hover:border-white/20 hover:bg-slate-50 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Save Draft
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSave(true)}
                    className="relative group overflow-hidden flex items-center gap-2 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 px-8 py-2.5 text-sm font-bold text-white shadow-md shadow-teal-500/25 hover:shadow-lg hover:shadow-teal-500/40 hover:-translate-y-0.5 transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none disabled:shadow-none"
                  >
                    <div className="absolute inset-0 bg-white/20 translate-y-[-100%] group-hover:translate-y-[100%] transition-transform duration-500 ease-in-out" />
                    <span className="relative z-10">{saving ? 'Publishing...' : 'Publish Assignment'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Right: Copilot */}
          <div className="hidden lg:flex flex-col w-[320px] xl:w-[400px] shrink-0 sticky top-6 self-start max-h-[calc(100vh-120px)] overflow-hidden">
            <CopilotSidebar
              step={step}
              basics={basics}

              classes={classes}
              selectedClass={selectedClass}
              tasks={tasks}
              suggesting={copilot.suggesting}
              copilotRationale={copilot.clarificationQuestion ? null : copilot.copilotRationale}
              pendingSuggestion={copilot.pendingSuggestion}
              discardReason={copilot.discardReason}
              
              clarificationQuestion={copilot.clarificationQuestion}
              clarificationOptions={copilot.clarificationOptions}

              handleCopilotAction={copilot.handleCopilotAction}
              applyPendingSuggestion={copilot.applyPendingSuggestion}
              handleDiscardSuggestion={copilot.handleDiscardSuggestion}
              submitClarification={copilot.submitClarification}
              setCopilotRationale={copilot.setCopilotRationale}
              setPendingSuggestion={copilot.setPendingSuggestion}
              clearClarification={copilot.clearClarification}
            />
          </div>
        </div>
      </div>
  );
}

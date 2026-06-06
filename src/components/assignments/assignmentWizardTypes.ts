export type AssignmentWizardStep = 1 | 2 | 3 | 4;

export type BloomLevel = 'Remember' | 'Understand' | 'Apply' | 'Analyze' | 'Evaluate' | 'Create';
export type AssignmentTaskType = 'Practice' | 'Discussion' | 'Project' | 'Quiz' | 'Reflection' | 'Other';

// ── Mission Builder extensions ──────────────────────────────────────────────
export type MissionType = 'quest' | 'puzzle' | 'story' | 'practice_run' | 'reflection';
export type DifficultyTier = 'warm_up' | 'challenge' | 'boss';

export interface MissionReward {
  xp: number;       // e.g. 100
  badge?: string;   // emoji e.g. "🏆"
  label: string;    // e.g. "Algebra Explorer"
}

export const MISSION_TYPE_META: Record<MissionType, { label: string; icon: string; description: string; color: string; bgColor: string }> = {
  quest:        { label: 'Quest',        icon: '⚔️',  description: 'A multi-part journey through a topic — best for rich exploration.',    color: '#D97706', bgColor: '#FEF3C7' },
  puzzle:       { label: 'Puzzle',       icon: '🧩',  description: 'A focused problem-solving mission — best for applying single skills.',  color: '#7C3AED', bgColor: '#EDE9FE' },
  story:        { label: 'Story',        icon: '📖',  description: 'Context-rich narrative task — best for language, humanities, and art.',  color: '#DB2777', bgColor: '#FCE7F3' },
  practice_run: { label: 'Practice Run', icon: '🎯',  description: 'Rapid-fire practice — best for drills, recall, and fluency.',           color: '#0D9488', bgColor: '#CCFBF1' },
  reflection:   { label: 'Reflection',   icon: '💬',  description: 'Structured thinking activity — best for metacognition and portfolios.', color: '#475569', bgColor: '#F1F5F9' },
};

export const DIFFICULTY_META: Record<DifficultyTier, { label: string; stars: number; description: string; suggestedMinutes: number }> = {
  warm_up:   { label: 'Warm-up',   stars: 1, description: 'Accessible for all students; great for introducing or reviewing.',        suggestedMinutes: 15 },
  challenge: { label: 'Challenge', stars: 2, description: 'Tests understanding; suitable for most of your class.',                   suggestedMinutes: 30 },
  boss:      { label: 'Boss',      stars: 3, description: 'Extension level; reserved for students who have mastered the basics.',   suggestedMinutes: 45 },
};


export interface AssignmentBasicsState {
  classId: string | null;
  subject: string;
  level: string;
  topic: string;
  dueDate: string;
  estimatedDuration: number | null;
  sourceMaterial: string;
  // ── Optional mission builder fields ────────────────────────────────────────
  missionType?: MissionType;
  standardIds?: string[];
  difficulty?: DifficultyTier;
  reward?: MissionReward;
}

export interface AssignmentClassOption {
  id: string;
  name: string;
  subject?: string;
  level?: string;
  studentsCount?: number;
}

export interface AssignmentObjective {
  id: string;
  text: string;
  bloomLevel?: BloomLevel;
  category?: string;
  order: number;
  source: 'manual' | 'ai_suggested';
}

export interface AssignmentTask {
  id: string;
  title: string;
  description: string;
  objectiveIds: string[];
  estimatedMinutes?: number;
  type?: AssignmentTaskType;
  order: number;
  source: 'manual' | 'ai_suggested';
}

export interface AssignmentAttachment {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  lastModified: number;
  localFileRef?: File;
}

export interface AssignmentWizardState {
  basics: AssignmentBasicsState;
  objectives: AssignmentObjective[];
  tasks: AssignmentTask[];
  attachments: AssignmentAttachment[];
}

export interface AssignmentWizardReport {
  basics: {
    hasClass: boolean;
    hasSubject: boolean;
    hasLevel: boolean;
    hasDueDate: boolean;
    hasTopic: boolean;
  };
  objectives: {
    count: number;
    validCount: number;
    hasBloomLevels: boolean;
    hasCategories: boolean;
  };
  tasks: {
    count: number;
    validCount: number;
    averageEstimatedMinutes: number | null;
    objectivesCoverage: {
      covered: number;
      total: number;
    };
  };
  attachments: {
    count: number;
    files: Array<{
      filename: string;
      mimeType: string;
      sizeBytes: number;
    }>;
  };
  potentialGaps: string[];
  overallPersonalizationScore: number;
}

export interface BasicsErrors {
  topic?: string;
  dueDate?: string;
  classId?: string;
}

export interface ObjectiveFieldError {
  text?: string;
}

export interface TaskFieldError {
  title?: string;
  description?: string;
  objectiveIds?: string;
}

export interface ValidationResult {
  isValid: boolean;
  stepErrors: {
    basics?: string;
    objectives?: string;
    tasks?: string;
  };
  fieldErrors: {
    basics: BasicsErrors;
    objectives: Record<string, ObjectiveFieldError>;
    tasks: Record<string, TaskFieldError>;
  };
  firstInvalidStep?: AssignmentWizardStep;
  firstInvalidObjectiveId?: string;
  firstInvalidTaskId?: string;
}

export const BLOOM_LEVEL_OPTIONS: BloomLevel[] = [
  'Remember',
  'Understand',
  'Apply',
  'Analyze',
  'Evaluate',
  'Create',
];

export const TASK_TYPE_OPTIONS: AssignmentTaskType[] = [
  'Practice',
  'Discussion',
  'Project',
  'Quiz',
  'Reflection',
  'Other',
];

export const isTeacherSkillsEnabled = (): boolean => {
  return process.env.ENABLE_TEACHER_SKILLS === 'true';
};

export const isStudentSkillsEnabled = (): boolean => {
  return process.env.ENABLE_STUDENT_SKILLS === 'true';
};

export const isParentSkillsEnabled = (): boolean => {
  return process.env.ENABLE_PARENT_SKILLS === 'true';
};

export const isEmotionalHintsEnabled = (): boolean => {
  return process.env.ENABLE_EMOTIONAL_HINTS === 'true';
};

export const isWebResearchEnabled = (): boolean => {
  return process.env.ENABLE_WEB_RESEARCH === 'true';
};

export const isMissionBuilderEnabled = (): boolean => {
  return process.env.ENABLE_MISSION_BUILDER === 'true';
};

// Defaults to true — adaptive copilot is active in dev unless explicitly disabled.
export const isAdaptiveCopilotEnabled = (): boolean => {
  const flag = process.env.ENABLE_ADAPTIVE_COPILOT;
  return flag === undefined || flag === 'true';
};
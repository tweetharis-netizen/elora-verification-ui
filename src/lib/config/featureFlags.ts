const getEnvVar = (key: string): string | undefined => {
  // @ts-ignore
  if (typeof import.meta !== 'undefined' && import.meta.env) {
    // @ts-ignore
    return import.meta.env[key];
  }
  if (typeof process !== 'undefined' && process.env) {
    return process.env[key];
  }
  return undefined;
};

export const isTeacherSkillsEnabled = (): boolean => {
  return getEnvVar('VITE_ENABLE_TEACHER_SKILLS') === 'true';
};

export const isStudentSkillsEnabled = (): boolean => {
  return getEnvVar('VITE_ENABLE_STUDENT_SKILLS') === 'true';
};

export const isParentSkillsEnabled = (): boolean => {
  return getEnvVar('VITE_ENABLE_PARENT_SKILLS') === 'true';
};

export const isEmotionalHintsEnabled = (): boolean => {
  return getEnvVar('VITE_ENABLE_EMOTIONAL_HINTS') === 'true';
};

export const isWebResearchEnabled = (): boolean => {
  return getEnvVar('VITE_ENABLE_WEB_RESEARCH') === 'true';
};

export const isMissionBuilderEnabled = (): boolean => {
  return getEnvVar('VITE_FEATURE_MISSION_BUILDER') === 'true' || getEnvVar('VITE_ENABLE_MISSION_BUILDER') === 'true';
};
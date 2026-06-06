export const isTeacherSkillsEnabled = (): boolean => {
  return import.meta.env.VITE_ENABLE_TEACHER_SKILLS === 'true';
};

export const isStudentSkillsEnabled = (): boolean => {
  return import.meta.env.VITE_ENABLE_STUDENT_SKILLS === 'true';
};

export const isParentSkillsEnabled = (): boolean => {
  return import.meta.env.VITE_ENABLE_PARENT_SKILLS === 'true';
};

export const isEmotionalHintsEnabled = (): boolean => {
  return import.meta.env.VITE_ENABLE_EMOTIONAL_HINTS === 'true';
};

export const isWebResearchEnabled = (): boolean => {
  return import.meta.env.VITE_ENABLE_WEB_RESEARCH === 'true';
};

export const isMissionBuilderEnabled = (): boolean => {
  return import.meta.env.VITE_FEATURE_MISSION_BUILDER === 'true' || import.meta.env.VITE_ENABLE_MISSION_BUILDER === 'true';
};
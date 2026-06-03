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
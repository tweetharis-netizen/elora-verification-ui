import type { EloraSkillConfig, EloraSkillRegistry, UserRole } from './types.js';

export const ELORA_SKILL_REGISTRY: EloraSkillRegistry = [
  {
    id: 'elora-teacher-pedagogy',
    roles: ['teacher'],
    useCases: ['teacher_chat', 'teacher_planning', 'teacher_unit_planner', 'teacher_data_triage', 'grading_feedback', 'content_generation'],
    path: 'skills/elora/teacher-pedagogy.SKILL.md',
  },
  {
    id: 'elora-teacher-assignment-planner',
    roles: ['teacher'],
    useCases: ['teacher_planning', 'teacher_chat'],
    path: 'skills/elora/teacher-assignment-planner.SKILL.md',
  },
  {
    id: 'elora-teacher-differentiation',
    roles: ['teacher'],
    useCases: ['teacher_planning', 'teacher_chat'],
    path: 'skills/elora/teacher-differentiation.SKILL.md',
  },
  {
    id: 'elora-teacher-mission-builder',
    roles: ['teacher'],
    useCases: ['teacher_planning', 'teacher_chat'],
    path: 'skills/elora/teacher-mission-builder.SKILL.md',
  },
  {
    id: 'elora-student-socratic-tutor',
    roles: ['student'],
    useCases: ['student_chat', 'student_study_help', 'student_study_mode'],
    path: 'skills/elora/student-socratic-tutor.SKILL.md',
  },
  {
    id: 'elora-parent-plain-language',
    roles: ['parent'],
    useCases: ['parent_chat', 'parent_support_mode'],
    path: 'skills/elora/parent-plain-language.SKILL.md',
  },
  {
    id: 'elora-teacher-adaptive-copilot',
    roles: ['teacher'],
    useCases: ['teacher_wizard_copilot', 'teacher_planning', 'teacher_chat'],
    path: 'skills/elora/teacher-adaptive-copilot.SKILL.md',
  },
  {
    id: 'elora-teacher-objectives-refiner',
    roles: ['teacher'],
    useCases: ['teacher_wizard_copilot'],
    path: 'skills/elora/teacher-objectives-refiner.SKILL.md',
  },
  {
    id: 'elora-teacher-tasks-time-aware',
    roles: ['teacher'],
    useCases: ['teacher_wizard_copilot'],
    path: 'skills/elora/teacher-tasks-time-aware.SKILL.md',
  },
  {
    id: 'elora-teacher-mission-grounded',
    roles: ['teacher'],
    useCases: ['teacher_wizard_copilot'],
    path: 'skills/elora/teacher-mission-grounded.SKILL.md',
  },
  {
    id: 'elora-teacher-review-coach',
    roles: ['teacher'],
    useCases: ['teacher_wizard_copilot'],
    path: 'skills/elora/teacher-review-coach.SKILL.md',
  },
];

export const getActiveSkillsForContext = (role: UserRole, useCase: string): EloraSkillConfig[] => {
  return ELORA_SKILL_REGISTRY.filter((skill) => skill.roles.includes(role) && skill.useCases.includes(useCase));
};
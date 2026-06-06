import { readFileSync } from 'fs';
import { resolve } from 'path';
import type { EloraSkillConfig, EloraSkillId } from '../../src/lib/llm/types.js';
import { getActiveSkillsForContext } from '../../src/lib/llm/skills.js';
import { isTeacherSkillsEnabled, isStudentSkillsEnabled, isParentSkillsEnabled } from '../config/featureFlags.js';

export const loadSkillContent = (skill: EloraSkillConfig): string | null => {
  try {
    const absolutePath = resolve(process.cwd(), skill.path);
    const content = readFileSync(absolutePath, 'utf8').trim();
    return content.length > 0 ? content : null;
  } catch {
    return null;
  }
};

// ── Teacher ──────────────────────────────────────────────────────────────────

export const buildTeacherPedagogySkillSection = (role: 'teacher' | 'student' | 'parent', useCase: string): string | null => {
  if (!isTeacherSkillsEnabled() || role !== 'teacher') {
    return null;
  }

  if (useCase !== 'teacher_chat' && useCase !== 'teacher_planning') {
    return null;
  }

  const activeSkills = getActiveSkillsForContext(role, useCase);
  if (activeSkills.length === 0) return null;

  const sections: string[] = [];
  for (const skill of activeSkills) {
    const skillContent = loadSkillContent(skill);
    if (skillContent) {
      sections.push('---');
      if (skill.id === 'elora-teacher-pedagogy') {
        sections.push('Elora Teacher Pedagogy Skill:');
      } else {
        sections.push(`Elora Teacher Skill: ${skill.id}`);
      }
      sections.push(skillContent);
    }
  }

  return sections.length > 0 ? sections.join('\n') : null;
};

// ── Student ──────────────────────────────────────────────────────────────────

export const buildStudentSocraticSkillSection = (role: 'teacher' | 'student' | 'parent', useCase: string): string | null => {
  if (!isStudentSkillsEnabled() || role !== 'student' || useCase !== 'student_chat') {
    return null;
  }

  const activeSkills = getActiveSkillsForContext(role, useCase);
  const skill = activeSkills.find((s) => s.id === 'elora-student-socratic-tutor');
  if (!skill) return null;

  const skillContent = loadSkillContent(skill);
  if (!skillContent) return null;

  return ['---', 'Elora Student Socratic Tutor Skill:', skillContent].join('\n');
};

// ── Parent ───────────────────────────────────────────────────────────────────

export const buildParentPlainLanguageSkillSection = (role: 'teacher' | 'student' | 'parent', useCase: string): string | null => {
  if (!isParentSkillsEnabled() || role !== 'parent' || useCase !== 'parent_chat') {
    return null;
  }

  const activeSkills = getActiveSkillsForContext(role, useCase);
  const skill = activeSkills.find((s) => s.id === 'elora-parent-plain-language');
  if (!skill) return null;

  const skillContent = loadSkillContent(skill);
  if (!skillContent) return null;

  return ['---', 'Elora Parent Plain Language Skill:', skillContent].join('\n');
};

// ── Shared helpers ────────────────────────────────────────────────────────────

export const getTeacherSkillIdsForContext = (role: 'teacher' | 'student' | 'parent', useCase: string): EloraSkillId[] => {
  if (!isTeacherSkillsEnabled()) {
    return [];
  }

  return getActiveSkillsForContext(role, useCase).map((skill) => skill.id);
};
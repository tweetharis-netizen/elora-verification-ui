import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSystemPrompt } from './prompt.js';
import { getActiveSkillsForContext } from './skills.js';

// ── Helpers ───────────────────────────────────────────────────────────────────

const withEnv = <T>(overrides: Record<string, string | undefined>, fn: () => T): T => {
  const saved: Record<string, string | undefined> = {};
  for (const key of Object.keys(overrides)) {
    saved[key] = process.env[key];
    if (overrides[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = overrides[key];
    }
  }
  try {
    return fn();
  } finally {
    for (const key of Object.keys(saved)) {
      if (saved[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = saved[key];
      }
    }
  }
};

const buildTeacherPrompt = (teacherSkillsEnabled: boolean) =>
  withEnv({ ENABLE_TEACHER_SKILLS: teacherSkillsEnabled ? 'true' : 'false' }, () =>
    buildSystemPrompt({ role: 'teacher', useCase: 'teacher_chat', context: { selectedClassName: 'Year 8 Maths' } })
  );

const buildStudentPrompt = (studentSkillsEnabled: boolean) =>
  withEnv({ ENABLE_STUDENT_SKILLS: studentSkillsEnabled ? 'true' : 'false' }, () =>
    buildSystemPrompt({ role: 'student', useCase: 'student_chat', context: { selectedSubject: 'Maths' } })
  );

const buildParentPrompt = (parentSkillsEnabled: boolean) =>
  withEnv({ ENABLE_PARENT_SKILLS: parentSkillsEnabled ? 'true' : 'false' }, () =>
    buildSystemPrompt({ role: 'parent', useCase: 'parent_chat', context: {} })
  );

// ── Registry ──────────────────────────────────────────────────────────────────

test('registry resolves the expected phase-1 skills', () => {
  const teacherSkills = getActiveSkillsForContext('teacher', 'teacher_chat');
  const studentSkills = getActiveSkillsForContext('student', 'student_study_help');
  const parentSkills = getActiveSkillsForContext('parent', 'parent_chat');

  assert.deepEqual(teacherSkills.map((skill) => skill.id), [
    'elora-teacher-pedagogy',
    'elora-teacher-assignment-planner',
    'elora-teacher-differentiation',
    'elora-teacher-mission-builder',
    'elora-teacher-adaptive-copilot',
  ]);

  const planningSkills = getActiveSkillsForContext('teacher', 'teacher_planning');
  assert.ok(planningSkills.some(s => s.id === 'elora-teacher-assignment-planner'));
  assert.ok(planningSkills.some(s => s.id === 'elora-teacher-differentiation'));
  assert.ok(planningSkills.some(s => s.id === 'elora-teacher-mission-builder'));
  assert.ok(planningSkills.some(s => s.id === 'elora-teacher-adaptive-copilot'));

  assert.deepEqual(studentSkills.map((skill) => skill.id), ['elora-student-socratic-tutor']);
  assert.deepEqual(parentSkills.map((skill) => skill.id), ['elora-parent-plain-language']);
});

// ── Adaptive Copilot Skill Registry ──────────────────────────────────────────

test('adaptive copilot skill is registered for teacher_wizard_copilot use-case', () => {
  const skills = getActiveSkillsForContext('teacher', 'teacher_wizard_copilot');
  assert.ok(skills.some(s => s.id === 'elora-teacher-adaptive-copilot'),
    'teacher_wizard_copilot should include elora-teacher-adaptive-copilot');
  assert.ok(skills.some(s => s.id === 'elora-teacher-objectives-refiner'));
  assert.ok(skills.some(s => s.id === 'elora-teacher-tasks-time-aware'));
  assert.ok(skills.some(s => s.id === 'elora-teacher-mission-grounded'));
  assert.ok(skills.some(s => s.id === 'elora-teacher-review-coach'));
});

test('adaptive copilot skill is registered for teacher_planning use-case', () => {
  const skills = getActiveSkillsForContext('teacher', 'teacher_planning');
  assert.ok(skills.some(s => s.id === 'elora-teacher-adaptive-copilot'),
    'teacher_planning should include elora-teacher-adaptive-copilot');
});

test('adaptive copilot skill is registered for teacher_chat use-case', () => {
  const skills = getActiveSkillsForContext('teacher', 'teacher_chat');
  assert.ok(skills.some(s => s.id === 'elora-teacher-adaptive-copilot'),
    'teacher_chat should include elora-teacher-adaptive-copilot');
});

test('adaptive copilot skill is NOT present for student roles', () => {
  const skills = getActiveSkillsForContext('student', 'student_chat');
  assert.ok(!skills.some(s => s.id === 'elora-teacher-adaptive-copilot'),
    'student_chat should NOT include elora-teacher-adaptive-copilot');
});

test('adaptive copilot skill is NOT present for parent roles', () => {
  const skills = getActiveSkillsForContext('parent', 'parent_chat');
  assert.ok(!skills.some(s => s.id === 'elora-teacher-adaptive-copilot'),
    'parent_chat should NOT include elora-teacher-adaptive-copilot');
});

test('adaptive copilot skill is NOT present for student_study_mode use-case', () => {
  const skills = getActiveSkillsForContext('teacher', 'student_study_mode' as any);
  // teacher doesn't map to student_study_mode — registry should return teacher skills that match
  const studentStudy = getActiveSkillsForContext('student', 'student_study_mode');
  assert.ok(!studentStudy.some(s => s.id === 'elora-teacher-adaptive-copilot'),
    'student_study_mode should NOT include elora-teacher-adaptive-copilot');
});

test('teacher registry still resolves pedagogy skill id for teacher_chat', () => {
  const teacherSkills = getActiveSkillsForContext('teacher', 'teacher_chat');
  assert.ok(teacherSkills.some((skill) => skill.id === 'elora-teacher-pedagogy'));
});

test('student registry resolves socratic tutor skill id for student_chat', () => {
  const studentSkills = getActiveSkillsForContext('student', 'student_chat');
  assert.ok(studentSkills.some((skill) => skill.id === 'elora-student-socratic-tutor'));
});

test('parent registry resolves plain-language skill id for parent_chat', () => {
  const parentSkills = getActiveSkillsForContext('parent', 'parent_chat');
  assert.ok(parentSkills.some((skill) => skill.id === 'elora-parent-plain-language'));
});

// ── Teacher ───────────────────────────────────────────────────────────────────

test('teacher prompt stays unchanged when the flag is off', () => {
  const offPrompt = buildTeacherPrompt(false);
  assert.ok(!offPrompt.includes('Elora Teacher Pedagogy Skill:'));
  assert.ok(!offPrompt.includes('Teacher-facing playbook'));
});

test('teacher prompt appends pedagogy skill only when the flag is on', () => {
  const offPrompt = buildTeacherPrompt(false);
  const onPrompt = buildTeacherPrompt(true);

  assert.notEqual(onPrompt, offPrompt);
  assert.ok(onPrompt.includes('Elora Teacher Pedagogy Skill:'));
  assert.ok(onPrompt.includes('Teacher-facing playbook that deepens'));
});

test('teacher skill does not bleed into student or parent prompts', () => {
  const studentPrompt = withEnv({ ENABLE_TEACHER_SKILLS: 'true' }, () =>
    buildSystemPrompt({ role: 'student', useCase: 'student_chat', context: {} })
  );
  const parentPrompt = withEnv({ ENABLE_TEACHER_SKILLS: 'true' }, () =>
    buildSystemPrompt({ role: 'parent', useCase: 'parent_chat', context: {} })
  );

  assert.ok(!studentPrompt.includes('Elora Teacher Pedagogy Skill:'));
  assert.ok(!parentPrompt.includes('Elora Teacher Pedagogy Skill:'));
});

// ── Student ───────────────────────────────────────────────────────────────────

test('student prompt stays unchanged when the flag is off', () => {
  const offPrompt = buildStudentPrompt(false);
  assert.ok(!offPrompt.includes('Elora Student Socratic Tutor Skill:'));
  assert.ok(!offPrompt.includes('Student-facing tutoring playbook'));
});

test('student prompt appends socratic tutor skill only when the flag is on', () => {
  const offPrompt = buildStudentPrompt(false);
  const onPrompt = buildStudentPrompt(true);

  assert.notEqual(onPrompt, offPrompt);
  assert.ok(onPrompt.includes('Elora Student Socratic Tutor Skill:'));
  assert.ok(onPrompt.includes('Student-facing playbook that deepens'));
});

test('student skill does not bleed into teacher or parent prompts', () => {
  const teacherPrompt = withEnv({ ENABLE_STUDENT_SKILLS: 'true' }, () =>
    buildSystemPrompt({ role: 'teacher', useCase: 'teacher_chat', context: {} })
  );
  const parentPrompt = withEnv({ ENABLE_STUDENT_SKILLS: 'true' }, () =>
    buildSystemPrompt({ role: 'parent', useCase: 'parent_chat', context: {} })
  );

  assert.ok(!teacherPrompt.includes('Elora Student Socratic Tutor Skill:'));
  assert.ok(!parentPrompt.includes('Elora Student Socratic Tutor Skill:'));
});

test('student skill is only injected for student_chat, not other student useCases', () => {
  const studyHelpPrompt = withEnv({ ENABLE_STUDENT_SKILLS: 'true' }, () =>
    buildSystemPrompt({ role: 'student', useCase: 'student_study_help', context: {} })
  );
  // The builder guards useCase === 'student_chat', so study_help should not receive the SKILL section
  assert.ok(!studyHelpPrompt.includes('Elora Student Socratic Tutor Skill:'));
});

// ── Parent ────────────────────────────────────────────────────────────────────

test('parent prompt stays unchanged when the flag is off', () => {
  const offPrompt = buildParentPrompt(false);
  assert.ok(!offPrompt.includes('Elora Parent Plain Language Skill:'));
  assert.ok(!offPrompt.includes('Parent-facing playbook'));
});

test('parent prompt appends plain-language skill only when the flag is on', () => {
  const offPrompt = buildParentPrompt(false);
  const onPrompt = buildParentPrompt(true);

  assert.notEqual(onPrompt, offPrompt);
  assert.ok(onPrompt.includes('Elora Parent Plain Language Skill:'));
  assert.ok(onPrompt.includes('Parent-facing playbook'));
});

test('parent skill does not bleed into teacher or student prompts', () => {
  const teacherPrompt = withEnv({ ENABLE_PARENT_SKILLS: 'true' }, () =>
    buildSystemPrompt({ role: 'teacher', useCase: 'teacher_chat', context: {} })
  );
  const studentPrompt = withEnv({ ENABLE_PARENT_SKILLS: 'true' }, () =>
    buildSystemPrompt({ role: 'student', useCase: 'student_chat', context: {} })
  );

  assert.ok(!teacherPrompt.includes('Elora Parent Plain Language Skill:'));
  assert.ok(!studentPrompt.includes('Elora Parent Plain Language Skill:'));
});

// ── Context Meta (Conversational Layer) ───────────────────────────────────────

test('prompt includes displayName and recentTopic when provided in contextMeta', () => {
  const prompt = buildSystemPrompt({
    role: 'teacher',
    useCase: 'teacher_chat',
    context: {
      contextMeta: {
        displayName: 'Mr. Feeny',
        recentTopic: 'History of Rome',
      },
    },
  });

  assert.ok(prompt.includes("User's display name: Mr. Feeny. Use this naturally in greetings when appropriate."));
  assert.ok(prompt.includes('Recent topic: History of Rome.'));
});

test('prompt omits displayName and recentTopic when not provided in contextMeta', () => {
  const prompt = buildSystemPrompt({
    role: 'student',
    useCase: 'student_chat',
    context: {
      contextMeta: {
        isDemo: true,
      },
    },
  });

  assert.ok(!prompt.includes("User's display name:"));
  assert.ok(!prompt.includes('Recent topic:'));
});

// ── Style and Emotional Rules ───────────────────────────────────────────────

test('prompt includes global formatting and emoji rules', () => {
  const prompt = buildSystemPrompt({
    role: 'teacher',
    useCase: 'teacher_chat',
    context: {},
  });

  assert.ok(prompt.includes('Strictly avoid stray Markdown'));
  assert.ok(prompt.includes('Use emojis sparingly to support tone'));
  assert.ok(prompt.includes('Self-check & Refinement:'));
});

test('prompt includes OUT_OF_SCOPE safe fallback rule', () => {
  const prompt = buildSystemPrompt({
    role: 'student',
    useCase: 'student_chat',
    context: {},
  });

  assert.ok(prompt.includes('If truly out of scope (e.g., purely personal, non-learning, medical)'));
});

test('teacher prompt includes Coping & Support Patterns and Out-of-scope sections', () => {
  const prompt = withEnv({ ENABLE_TEACHER_SKILLS: 'true' }, () =>
    buildSystemPrompt({ role: 'teacher', useCase: 'teacher_chat', context: {} })
  );

  assert.ok(prompt.includes('Coping & Support Patterns'));
  assert.ok(prompt.includes('Out-of-scope questions'));
});

test('student prompt includes Coping & Support Patterns and Out-of-scope sections', () => {
  const prompt = withEnv({ ENABLE_STUDENT_SKILLS: 'true' }, () =>
    buildSystemPrompt({ role: 'student', useCase: 'student_chat', context: {} })
  );

  assert.ok(prompt.includes('Coping & Support Patterns'));
  assert.ok(prompt.includes('Out-of-scope questions'));
});

test('parent prompt includes Coping & Support Patterns and Out-of-scope sections', () => {
  const prompt = withEnv({ ENABLE_PARENT_SKILLS: 'true' }, () =>
    buildSystemPrompt({ role: 'parent', useCase: 'parent_chat', context: {} })
  );

  assert.ok(prompt.includes('Coping & Support Patterns'));
  assert.ok(prompt.includes('Out-of-scope questions'));
});

// ── Web Research ──────────────────────────────────────────────────────────────

test('prompt includes web research instructions when ENABLE_WEB_RESEARCH and shouldUseWebSearch are true', () => {
  const prompt = buildSystemPrompt({
    role: 'teacher',
    useCase: 'teacher_chat',
    context: { shouldUseWebSearch: true, ENABLE_WEB_RESEARCH: true },
  });

  assert.match(prompt, /Web-search eligibility hint:/);
  assert.match(prompt, /<call_web_search>/);
});

test('prompt does not include web research instructions when ENABLE_WEB_RESEARCH is false', () => {
  const prompt = buildSystemPrompt({
    role: 'teacher',
    useCase: 'teacher_chat',
    context: { shouldUseWebSearch: true, ENABLE_WEB_RESEARCH: false },
  });

  assert.doesNotMatch(prompt, /<call_web_search>/);
});
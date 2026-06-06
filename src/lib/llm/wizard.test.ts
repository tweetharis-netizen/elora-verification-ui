import assert from 'node:assert/strict';
import test from 'node:test';
import { buildUserPrompt as buildObjectivePrompt } from '../../../server/agents/assignmentObjectiveAgent.js';
import { buildUserPrompt as buildTaskPrompt } from '../../../server/agents/assignmentTaskPlanAgent.js';

// Standalone implementation of the wizard validation rules to verify their correctness
interface BasicsState {
  classId: string | null;
  dueDate: string;
  topic: string;
}

interface ObjectiveItem {
  text: string;
}

interface TaskItem {
  title: string;
  description: string;
}

const validateStepLogic = (
  step: 'context' | 'format' | 'content' | 'gamification',
  basics: BasicsState,
  isMissionFormat: boolean,
  missionType: string | undefined,
  objectives: ObjectiveItem[],
  tasks: TaskItem[],
  difficulty: string | undefined,
  reward: { label?: string; xp?: number } | undefined
) => {
  const errors: Record<string, string> = {};

  if (step === 'context') {
    if (!basics.classId) {
      errors.classId = 'Please select a class.';
    }
    if (!basics.topic || !basics.topic.trim()) {
      errors.topic = 'Please enter a topic or unit.';
    }
    if (!basics.dueDate) {
      errors.dueDate = 'Please select a due date.';
    }
  } else if (step === 'format') {
    if (isMissionFormat && !missionType) {
      errors.missionType = 'Please select a mission type.';
    }
    if (objectives.length === 0) {
      errors.objectives = 'Please add at least one learning objective.';
    } else {
      const emptyObjs = objectives.some(obj => !obj.text || !obj.text.trim());
      if (emptyObjs) {
        errors.objectives = 'Please ensure all learning objectives have text.';
      }
    }
  } else if (step === 'content') {
    if (tasks.length === 0) {
      errors.tasks = 'Please add at least one task.';
    } else {
      tasks.forEach((task, index) => {
        if (!task.title || !task.title.trim()) {
          errors[`task_${index}_title`] = 'Please enter a task title.';
        }
        if (!task.description || !task.description.trim()) {
          errors[`task_${index}_description`] = 'Please enter task instructions.';
        }
      });
    }
  } else if (step === 'gamification') {
    if (isMissionFormat) {
      if (!difficulty) {
        errors.difficulty = 'Please select a difficulty tier.';
      }
      if (!reward || !reward.label || !reward.label.trim()) {
        errors.rewardLabel = 'Please enter a reward label.';
      }
      if (!reward || reward.xp === undefined || reward.xp === null) {
        errors.rewardXp = 'Please enter XP reward.';
      }
    }
  }

  return errors;
};

test('objective agent prompt builder - without class context', () => {
  const prompt = buildObjectivePrompt({
    topic: 'Photosynthesis',
    subject: 'Science',
    level: 'Grade 5',
  });
  assert.ok(prompt.includes('Topic / unit: Photosynthesis'));
  assert.ok(prompt.includes('Subject: Science'));
  assert.ok(prompt.includes('Level / grade: Grade 5'));
  assert.ok(prompt.includes('Tailor the learning objectives for your class.'));
  assert.ok(!prompt.includes('Classroom:'));
});

test('objective agent prompt builder - with class context', () => {
  const prompt = buildObjectivePrompt({
    topic: 'Photosynthesis',
    subject: 'Science',
    level: 'Grade 5',
    className: '5A Biology',
    studentCount: 28,
  });
  assert.ok(prompt.includes('Topic / unit: Photosynthesis'));
  assert.ok(prompt.includes('Classroom: 5A Biology (28 students)'));
  assert.ok(prompt.includes('Tailor the learning objectives for the class "5A Biology".'));
});

test('task plan agent prompt builder - without class context', () => {
  const prompt = buildTaskPrompt({
    topic: 'Linear Equations',
    subject: 'Math',
    level: 'Grade 8',
    objectives: ['Solve simple equations'],
  });
  assert.ok(prompt.includes('Topic / unit: Linear Equations'));
  assert.ok(prompt.includes('Tailor the tasks and instructions for your class.'));
  assert.ok(!prompt.includes('Classroom:'));
});

test('task plan agent prompt builder - with class context', () => {
  const prompt = buildTaskPrompt({
    topic: 'Linear Equations',
    subject: 'Math',
    level: 'Grade 8',
    objectives: ['Solve simple equations'],
    className: '8B Algebra',
    studentCount: 32,
  });
  assert.ok(prompt.includes('Topic / unit: Linear Equations'));
  assert.ok(prompt.includes('Classroom: 8B Algebra (32 students)'));
  assert.ok(prompt.includes('Tailor the tasks and instructions for the class "8B Algebra".'));
});

test('validation logic - context step', () => {
  const emptyErrors = validateStepLogic(
    'context',
    { classId: null, dueDate: '', topic: '' },
    false,
    undefined,
    [],
    [],
    undefined,
    undefined
  );
  assert.equal(emptyErrors.classId, 'Please select a class.');
  assert.equal(emptyErrors.topic, 'Please enter a topic or unit.');
  assert.equal(emptyErrors.dueDate, 'Please select a due date.');

  const validErrors = validateStepLogic(
    'context',
    { classId: 'class_1', dueDate: '2026-06-12', topic: 'Ecology' },
    false,
    undefined,
    [],
    [],
    undefined,
    undefined
  );
  assert.deepEqual(validErrors, {});
});

test('validation logic - format step (standard vs mission)', () => {
  // Standard format without objectives
  const standardEmpty = validateStepLogic(
    'format',
    { classId: '1', dueDate: '2026-06-12', topic: 'Ecology' },
    false,
    undefined,
    [],
    [],
    undefined,
    undefined
  );
  assert.equal(standardEmpty.objectives, 'Please add at least one learning objective.');

  // Mission format without type
  const missionEmptyType = validateStepLogic(
    'format',
    { classId: '1', dueDate: '2026-06-12', topic: 'Ecology' },
    true,
    undefined,
    [{ text: 'Learn about ecosystems' }],
    [],
    undefined,
    undefined
  );
  assert.equal(missionEmptyType.missionType, 'Please select a mission type.');
  assert.equal(missionEmptyType.objectives, undefined);
});

test('validation logic - content step', () => {
  const emptyTasks = validateStepLogic(
    'content',
    { classId: '1', dueDate: '2026-06-12', topic: 'Ecology' },
    false,
    undefined,
    [],
    [],
    undefined,
    undefined
  );
  assert.equal(emptyTasks.tasks, 'Please add at least one task.');

  const invalidTasks = validateStepLogic(
    'content',
    { classId: '1', dueDate: '2026-06-12', topic: 'Ecology' },
    false,
    undefined,
    [],
    [{ title: '', description: 'Do some reading.' }],
    undefined,
    undefined
  );
  assert.equal(invalidTasks['task_0_title'], 'Please enter a task title.');
});

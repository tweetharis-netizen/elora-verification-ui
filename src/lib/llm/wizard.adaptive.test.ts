import assert from 'node:assert/strict';
import test from 'node:test';
import { buildUserPrompt, parseResponse, FALLBACK_OUTPUT, type WizardCopilotInput } from '../../../server/agents/adaptiveCopilotAgent.js';
// Removed hook import to avoid loading it before mocking
// Remove top level react import

test('buildUserPrompt with full context', () => {
  const input: WizardCopilotInput = {
    wizardStep: 'TASKS',
    actionType: 'tasks',
    class: { name: 'Year 9 Biology', size: 30, masteryTrends: ['Cell structure'] },
    assignment: { title: 'Cell Anatomy', durationMinutes: 45 },
    objectives: [{ text: 'Identify organelles' }],
    history: ['Discarded tasks (too long)'],
  };
  const prompt = buildUserPrompt(input);
  
  assert.ok(prompt.includes('Wizard Step: TASKS'));
  assert.ok(prompt.includes('Action requested: tasks'));
  assert.ok(prompt.includes('Year 9 Biology'));
  assert.ok(prompt.includes('Cell structure'));
  assert.ok(prompt.includes('Cell Anatomy'));
  assert.ok(prompt.includes('45 minutes'));
  assert.ok(prompt.includes('Identify organelles'));
  assert.ok(prompt.includes('Discarded tasks (too long)'));
});

test('buildUserPrompt with missing context (graceful handling)', () => {
  const input: WizardCopilotInput = {
    wizardStep: 'OBJECTIVES',
    actionType: 'objectives',
  };
  const prompt = buildUserPrompt(input);
  
  assert.ok(prompt.includes('Wizard Step: OBJECTIVES'));
  assert.ok(prompt.includes('Action requested: objectives'));
  assert.ok(!prompt.includes('Class Context'));
  assert.ok(!prompt.includes('Assignment Context'));
  assert.ok(prompt.includes('If the provided topic is missing or extremely short'));
});

test('parseResponse with clarification options and notes', () => {
  const input: WizardCopilotInput = { wizardStep: 'OBJECTIVES', actionType: 'objectives' };
  const rawJSON = JSON.stringify({
    needsClarification: true,
    clarifyingQuestion: "What topic?",
    metadata: {
      clarificationOptions: ["Algebra", "Geometry"],
      adaptationNotes: ["These are drafts"]
    }
  });

  const parsed = parseResponse(rawJSON, input);
  
  assert.equal(parsed.needsClarification, true);
  assert.equal(parsed.clarifyingQuestion, "What topic?");
  assert.deepEqual(parsed.metadata.clarificationOptions, ["Algebra", "Geometry"]);
  assert.deepEqual(parsed.metadata.adaptationNotes, ["These are drafts"]);
});

test('parseResponse with valid JSON', () => {
  const input: WizardCopilotInput = { wizardStep: 'OBJECTIVES', actionType: 'objectives' };
  const rawJSON = JSON.stringify({
    step: 'OBJECTIVES',
    actionType: 'objectives',
    needsClarification: false,
    suggestions: {
      objectives: [{ text: 'First objective' }]
    },
    metadata: { adapted: true, confidence: 'high' }
  });

  const parsed = parseResponse(rawJSON, input);
  
  assert.equal(parsed.needsClarification, false);
  assert.equal(parsed.suggestions.objectives.length, 1);
  assert.equal(parsed.suggestions.objectives[0].text, 'First objective');
  assert.equal(parsed.metadata.adapted, true);
  assert.equal(parsed.metadata.confidence, 'high');
});

test('parseResponse strips markdown fences', () => {
  const input: WizardCopilotInput = { wizardStep: 'OBJECTIVES', actionType: 'objectives' };
  const rawJSON = `\`\`\`json\n{"needsClarification":false,"suggestions":{"objectives":[{"text":"Test"}]}}\n\`\`\``;

  const parsed = parseResponse(rawJSON, input);
  
  assert.equal(parsed.needsClarification, false);
  assert.equal(parsed.suggestions.objectives[0].text, 'Test');
});

test('parseResponse with malformed JSON triggers fallback', () => {
  const input: WizardCopilotInput = { wizardStep: 'OBJECTIVES', actionType: 'objectives' };
  const rawJSON = `Not a json at all`;

  const parsed = parseResponse(rawJSON, input);
  
  assert.equal(parsed.needsClarification, true);
  assert.equal(parsed.metadata.confidence, 'low');
  assert.equal(parsed.suggestions.objectives.length, 0);
});

test('buildUserPrompt with tasks and missing time (should ask for clarification)', () => {
  const input: WizardCopilotInput = {
    wizardStep: 'TASKS',
    actionType: 'tasks',
  };
  const prompt = buildUserPrompt(input);
  
  assert.ok(prompt.includes('Wizard Step: TASKS'));
  assert.ok(prompt.includes('If the provided topic is missing/extremely short, OR if the time (durationMinutes) is missing, do NOT generate suggestions.'));
});

test('parseResponse with tasks scenario and clarification options', () => {
  const input: WizardCopilotInput = { wizardStep: 'TASKS', actionType: 'tasks' };
  const rawJSON = JSON.stringify({
    needsClarification: true,
    clarifyingQuestion: "How much time?",
    metadata: {
      clarificationOptions: ["15 minutes", "30 minutes"],
    }
  });

  const parsed = parseResponse(rawJSON, input);
  
  assert.equal(parsed.needsClarification, true);
  assert.equal(parsed.clarifyingQuestion, "How much time?");
  assert.deepEqual(parsed.metadata.clarificationOptions, ["15 minutes", "30 minutes"]);
});

test('parseResponse with full tasks suggestions', () => {
  const input: WizardCopilotInput = { wizardStep: 'TASKS', actionType: 'tasks' };
  const rawJSON = JSON.stringify({
    needsClarification: false,
    suggestions: {
      tasks: [{ title: 'Task 1', type: 'warmup', instructions: 'Do this' }]
    },
    metadata: {
      adapted: true,
      adaptationNotes: ["Added a warmup task"]
    }
  });

  const parsed = parseResponse(rawJSON, input);
  
  assert.equal(parsed.needsClarification, false);
  assert.equal(parsed.suggestions.tasks.length, 1);
  assert.equal(parsed.suggestions.tasks[0].title, 'Task 1');
  assert.deepEqual(parsed.metadata.adaptationNotes, ["Added a warmup task"]);
});

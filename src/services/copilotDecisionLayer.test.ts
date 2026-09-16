import assert from 'node:assert/strict';
import test, { describe, it } from 'node:test';
import { evaluateCopilotDecision } from './copilotDecisionLayer.js';
import { resolveCopilotContext } from './copilotContextBroker.js';
import { createInitialConversationMemory, updateMemoryOnGoalChange } from './copilotConversationMemory.js';
import type { AskEloraOptions } from './askElora.js';

describe('Copilot Decision Layer', () => {
  const mockEnglishClass = { id: 'c1', name: 'Sec 1 English', subject: 'English' };

  it('Requirement A: Goal persistence', () => {
    // User starts with "fix question 4"
    let memory = createInitialConversationMemory();
    const options: Partial<AskEloraOptions> = { role: 'teacher' };
    const context1 = resolveCopilotContext('fix question 4', options, []);
    
    let decision = evaluateCopilotDecision('fix question 4', context1, memory, options);
    assert.equal(decision.activeEntityId, 'question 4');
    assert.equal(decision.goal, 'work on question');
    
    // Simulate updating memory
    memory = updateMemoryOnGoalChange(memory, decision.goal, decision.activeEntityId);
    
    // follow-up refers to wording
    const context2 = resolveCopilotContext('make the wording clearer', options, []);
    decision = evaluateCopilotDecision('make the wording clearer', context2, memory, options);
    
    // Copilot remains scoped to question 4
    assert.equal(decision.activeEntityId, 'question 4');
    assert.equal(decision.goal, 'work on question');
    assert.equal(decision.nextAction, 'rewrite question 4');
    
    // Explicit switch to question 7 changes scope
    const context3 = resolveCopilotContext('actually let\'s work on question 7', options, []);
    decision = evaluateCopilotDecision('actually let\'s work on question 7', context3, memory, options);
    
    assert.equal(decision.activeEntityId, 'question 7');
    assert.equal(decision.goal, 'work on question');
  });

  it('Requirement B: Evidence honesty', () => {
    const memory = createInitialConversationMemory();
    
    // No learner history
    const options1: Partial<AskEloraOptions> = { role: 'teacher' };
    const context1 = resolveCopilotContext('who is struggling', options1, []);
    const decision1 = evaluateCopilotDecision('who is struggling', context1, memory, options1);
    assert.equal(decision1.evidenceLevel, 'unknown');
    
    // Teacher with classes
    const context2 = resolveCopilotContext('who is struggling', options1, [mockEnglishClass]);
    // The ContextBroker will try to resolve the current class, assuming it does:
    const context2Resolved = {
      ...context2,
      resolved: { ...context2.resolved, activeClasses: [mockEnglishClass] }
    };
    const decision2 = evaluateCopilotDecision('who is struggling', context2Resolved, memory, options1);
    assert.equal(decision2.evidenceLevel, 'known');
  });

  it('Requirement C: Clarification precision', () => {
    const memory = createInitialConversationMemory();
    const options: Partial<AskEloraOptions> = { role: 'teacher', contextMeta: {} };
    
    // Missing critical class/context
    const context = resolveCopilotContext('What should I teach next?', options, [mockEnglishClass, { id: 'c2', name: 'Math' }]);
    assert.equal(context.state, 'CLARIFICATION_REQUIRED');
    
    const decision = evaluateCopilotDecision('What should I teach next?', context, memory, options);
    // Exactly one focused clarification
    assert.ok(decision.clarificationNeeded);
    assert.ok(decision.clarificationNeeded.includes('Which class'));
  });

  it('Requirement D: Next action precision', () => {
    const memory = createInitialConversationMemory();
    const options: Partial<AskEloraOptions> = { role: 'teacher' };
    
    // Actionable assignment issue
    const context = resolveCopilotContext('Question 4 is ambiguous', options, []);
    const decision = evaluateCopilotDecision('Question 4 is ambiguous', context, memory, options);
    
    // One relevant next action
    assert.equal(decision.nextAction, 'rewrite question 4');
    
    // No invented action when nothing actionable exists
    const decision2 = evaluateCopilotDecision('I love teaching', context, memory, options);
    assert.equal(decision2.nextAction, null);
  });

  it('Requirement F: Simple Q&A', () => {
    const memory = createInitialConversationMemory();
    const options: Partial<AskEloraOptions> = { role: 'teacher', contextMeta: {} };
    
    // Ordinary general question that normally triggers clarification due to no class
    const context = resolveCopilotContext('What is photosynthesis?', options, [mockEnglishClass, { id: 'c2', name: 'Math' }]);
    
    // Decision layer overrides clarification for simple questions
    const decision = evaluateCopilotDecision('What is photosynthesis?', context, memory, options);
    
    assert.equal(decision.clarificationNeeded, null);
  });
});

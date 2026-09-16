import assert from 'node:assert/strict';
import test, { describe, it } from 'node:test';
import { resolveCopilotContext, applyRecommendationGuard } from '../../services/copilotContextBroker.js';
import type { AskEloraOptions } from '../../services/askElora.js';

describe('Copilot Context Broker & Guards', () => {
  const mockEnglishClass = { id: 'c1', name: 'Sec 1 English', subject: 'English' };
  const mockMathClass = { id: 'c2', name: 'Sec 2 Math', subject: 'Math' };

  it('Scenario 1: Teacher in Sec 1 English -> Scoped to English', () => {
    const options: Partial<AskEloraOptions> = {
      message: 'What should I give them next?',
      role: 'teacher',
      contextMeta: { selectedClassId: 'c1' },
    };
    
    const result = resolveCopilotContext('What should I give them next?', options, [mockEnglishClass, mockMathClass]);
    assert.equal(result.state, 'READY');
    assert.equal(result.resolved.activeClasses.length, 1);
    assert.equal(result.resolved.activeClasses[0].name, 'Sec 1 English');
    assert.equal(result.resolved.subject, 'English');
    assert.equal(result.resolved.crossClassIntent, false);
  });

  it('Scenario 2: Switch to Sec 2 Math -> Math context wins, English does not leak', () => {
    const options: Partial<AskEloraOptions> = {
      message: 'What should I give them next?',
      role: 'teacher',
      contextMeta: { selectedClassId: 'c2' },
    };
    
    const result = resolveCopilotContext('What should I give them next?', options, [mockEnglishClass, mockMathClass]);
    assert.equal(result.state, 'READY');
    assert.equal(result.resolved.activeClasses.length, 1);
    assert.equal(result.resolved.activeClasses[0].name, 'Sec 2 Math');
    assert.equal(result.resolved.subject, 'Math');
  });

  it('Scenario 3: No active class -> Single concise clarification requesting class', () => {
    const options: Partial<AskEloraOptions> = {
      message: 'What should I teach next?',
      role: 'teacher',
      contextMeta: {},
      currentView: { pathname: '/dashboard', activeClassId: null, role: 'teacher' }
    };
    
    const result = resolveCopilotContext('What should I teach next?', options, [mockEnglishClass, mockMathClass]);
    assert.equal(result.state, 'CLARIFICATION_REQUIRED');
    assert.ok(result.clarificationPrompt?.includes('Which class are you planning for?'));
  });

  it('Scenario 4: Student with learner evidence -> Ready with evidence', () => {
    const options: Partial<AskEloraOptions> = {
      message: 'What should I practice?',
      role: 'student',
      contextMeta: {
        studentAssignments: [
          { id: 'a1', title: 'Algebra Practice', score: 60, status: 'completed' }
        ]
      }
    };
    
    const result = resolveCopilotContext('What should I practice?', options, [mockEnglishClass, mockMathClass]);
    assert.equal(result.state, 'READY');
  });

  it('Scenario 5: Student without meaningful learner evidence -> Clarification on subject/skill without inventing', () => {
    const options: Partial<AskEloraOptions> = {
      message: 'What should I practice?',
      role: 'student',
      contextMeta: { studentAssignments: [] }
    };
    
    const result = resolveCopilotContext('What should I practice?', options, []);
    assert.equal(result.state, 'CLARIFICATION_REQUIRED');
    assert.ok(result.clarificationPrompt?.includes('What subject or skill would you like to improve?'));
  });

  it('Scenario 6: Explicit cross-class intent -> Both classes retrieved and flagged', () => {
    const options: Partial<AskEloraOptions> = {
      message: 'Compare my Sec 1 English and Sec 2 Math classes.',
      role: 'teacher',
    };
    
    const result = resolveCopilotContext('Compare my Sec 1 English and Sec 2 Math classes.', options, [mockEnglishClass, mockMathClass]);
    assert.equal(result.state, 'READY');
    assert.equal(result.resolved.activeClasses.length, 2);
    assert.equal(result.resolved.crossClassIntent, true);
  });

  it('Scenario 7: Multi-turn context switch -> Active Math class wins over stale conversation', () => {
    const options: Partial<AskEloraOptions> = {
      message: 'Create practice for them.',
      role: 'teacher',
      history: [
        { role: 'user', content: 'How is my English class doing?' },
        { role: 'assistant', content: 'Your Sec 1 English class is doing well on grammar.' }
      ],
      contextMeta: { selectedClassId: 'c2' }
    };
    
    const result = resolveCopilotContext('Create practice for them.', options, [mockEnglishClass, mockMathClass]);
    assert.equal(result.state, 'READY');
    assert.equal(result.resolved.activeClasses[0].name, 'Sec 2 Math');
    assert.equal(result.resolved.subject, 'Math');
  });

  it('Scenario 8: Single class fallback when teacher has only one class', () => {
    const options: Partial<AskEloraOptions> = {
      message: 'What should I teach next?',
      role: 'teacher',
      contextMeta: {},
    };
    
    const result = resolveCopilotContext('What should I teach next?', options, [mockEnglishClass]);
    assert.equal(result.state, 'READY');
    assert.equal(result.resolved.activeClasses[0].name, 'Sec 1 English');
    assert.equal(result.resolved.subject, 'English');
  });

  it('Scenario 9: Recommendation guard -> Does not allow out-of-context subjects', () => {
    const englishContext = {
      state: 'READY' as const,
      contextSources: ['current_class'],
      resolved: {
        userId: 't1',
        role: 'teacher' as const,
        activeClasses: [mockEnglishClass],
        activeAssignmentId: null,
        activeLearnerId: null,
        crossClassIntent: false,
        subject: 'English'
      }
    };
    
    const safeOutput = applyRecommendationGuard('Here are English poetry exercises.', englishContext);
    assert.equal(safeOutput, 'Here are English poetry exercises.');
  });

  it('Scenario 10: Evidence guard -> Class known with no subject requires subject clarification', () => {
    const classWithoutSubject = { id: 'c3', name: 'General Homeroom' };
    const options: Partial<AskEloraOptions> = {
      message: 'Create practice',
      role: 'teacher',
      contextMeta: { selectedClassId: 'c3' },
    };
    
    const result = resolveCopilotContext('Create practice', options, [classWithoutSubject]);
    assert.equal(result.state, 'CLARIFICATION_REQUIRED');
    assert.ok(result.clarificationPrompt?.includes('What subject or skill should we focus on for General Homeroom?'));
  });
});

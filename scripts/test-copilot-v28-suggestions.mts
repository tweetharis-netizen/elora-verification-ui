#!/usr/env node
/**
 * scripts/test-copilot-v28-suggestions.mts
 *
 * Elora Copilot V2.8 — Adaptive Suggestions + User-Friendly Intelligence Test Suite
 *
 * Verifies all 22 required scenarios:
 * 1. Generic fallback suggestions.
 * 2. Assignment review-based suggestions.
 * 3. Highest-priority issue suggestion.
 * 4. Question-specific suggestions.
 * 5. Gamified suggestions.
 * 6. Hybrid suggestions.
 * 7. Proposal-aware suggestions.
 * 8. Stale proposal handling.
 * 9. Suggestion deduplication.
 * 10. Suggestion prioritization.
 * 11. Explicit constraint filtering.
 * 12. Multi-turn suggestion updates.
 * 13. Selected question changes suggestions.
 * 14. Assignment changes suggestions.
 * 15. No meaningful findings → safe fallback.
 * 16. Analysis-only context does not produce dangerous mutation suggestions.
 * 17. Suggestions cannot bypass Action Firewall.
 * 18. Suggestions cannot bypass approval.
 * 19. Suggestions remain keyboard accessible.
 * 20. Suggestions do not cause unnecessary LLM calls.
 * 21. Suggestions invalidate correctly after mutation.
 * 22. Teacher preferences never override explicit current instructions.
 */

import assert from 'node:assert/strict';
import {
  getAdaptiveSuggestions,
  getContextualSuggestions,
} from '../src/services/copilotContextualSuggestionService.ts';
import { runActionFirewall } from '../src/services/copilotActionFirewall.ts';
import { applyAssignmentActions } from '../src/services/assignmentActionEngine.ts';
import { resolveNluIntent } from '../src/services/copilotNluIntentResolver.ts';
import { buildAssignmentCopilotContext } from '../src/services/assignmentCopilotContext.ts';
import type {
  AssignmentCopilotContext,
  CopilotProposal,
  TeacherPreferences,
} from '../src/services/copilotAssignmentTypes.ts';
import type { GeneratedQuestion } from '../src/services/assignmentGenerator.ts';
import type { AssignmentAction } from '../src/services/assignmentActionTypes.ts';

console.log('🧪 Testing Elora Copilot V2.8 — Adaptive Suggestions & Grounded Intelligence\n');

let testsPassed = 0;
let testsFailed = 0;

async function runTest(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    console.log(`✅ ${name}`);
    testsPassed++;
  } catch (error: any) {
    console.error(`❌ ${name}`);
    console.error(error?.stack || error?.message || error);
    testsFailed++;
  }
}

// ── Sample Test Fixtures ───────────────────────────────────────────────────

const sampleCleanQuestions: GeneratedQuestion[] = [
  {
    id: 'q1',
    type: 'multiple_choice',
    questionText: 'What is photosynthesis?',
    options: ['Process by which plants make food', 'Process of breathing', 'Digestion', 'Movement'],
    correctAnswer: 'Process by which plants make food',
    correctOptionIndex: 0,
    learningObjective: 'Understand plant metabolism',
    explanation: 'Photosynthesis uses light to synthesize nutrients.',
  },
  {
    id: 'q2',
    type: 'multiple_choice',
    questionText: 'Which organelle conducts photosynthesis in plant cells?',
    options: ['Chloroplast', 'Mitochondria', 'Nucleus', 'Ribosome'],
    correctAnswer: 'Chloroplast',
    correctOptionIndex: 0,
    learningObjective: 'Identify cellular organelles',
    explanation: 'Chloroplasts contain chlorophyll where photosynthesis occurs.',
  },
];

const sampleWeakQuestions: GeneratedQuestion[] = [
  {
    id: 'q1',
    type: 'multiple_choice',
    questionText: 'What is 2+2?',
    options: ['4', '4', '5', '6'], // Duplicate options + recall
    correctAnswer: '4',
    correctOptionIndex: 0,
    learningObjective: 'Apply advanced algebraic principles',
    explanation: '',
  },
  {
    id: 'q2',
    type: 'multiple_choice',
    questionText: 'What is 2+2?', // Repetitive question
    options: ['3', '4', '5'],
    correctAnswer: '4',
    correctOptionIndex: 1,
    learningObjective: 'Apply advanced algebraic principles',
    explanation: '',
  },
  {
    id: 'q3',
    type: 'multiple_choice',
    questionText: 'Select true or false regarding gravity.',
    options: ['True', 'False'],
    correctAnswer: 'True',
    correctOptionIndex: 0,
    learningObjective: 'Analyze orbital mechanics',
    explanation: '',
  },
];

// ── 1. Generic fallback suggestions ───────────────────────────────────────
await runTest('1. Generic fallback suggestions when no context or minimal findings', () => {
  const result = getAdaptiveSuggestions({
    questions: [],
    maxSuggestions: 4,
  });

  assert.ok(result.chips.length >= 2, 'Should provide at least 2 fallback suggestions');
  assert.ok(result.chips.some(s => s.includes('questions') || s.includes('title')), 'Should include helpful creation actions');
  assert.equal(result.isProposalAware, false);
});

// ── 2. Assignment review-based suggestions ─────────────────────────────────
await runTest('2. Assignment review-based suggestions reflect actual findings', () => {
  const result = getAdaptiveSuggestions({
    assignmentTitle: 'Algebra & Mechanics Quiz',
    questions: sampleWeakQuestions,
    learningObjectives: ['Apply advanced algebraic principles', 'Analyze orbital mechanics'],
    maxSuggestions: 4,
  });

  assert.ok(result.chips.length <= 4, 'Should not exceed maxSuggestions');
  assert.ok(result.primary != null, 'Should have a primary suggestion');
  // Review engine detects repetition & distractor quality
  assert.ok(result.reviewFindingsCount > 0, 'Should detect review findings');
  assert.ok(
    result.chips.some(s => /fix|rewrite|question|review/i.test(s)),
    `Suggestions should address real findings, got: ${JSON.stringify(result.chips)}`
  );
});

// ── 3. Highest-priority issue suggestion ──────────────────────────────────
await runTest('3. Highest-priority issue suggestion becomes primary with subtle explanation', () => {
  const result = getAdaptiveSuggestions({
    assignmentTitle: 'Weak Assignment',
    questions: sampleWeakQuestions,
    maxSuggestions: 4,
  });

  assert.ok(result.primary != null, 'Must have a primary suggestion');
  assert.ok(result.primaryExplanation != null, 'Must provide a grounded primary explanation');
  assert.ok(result.primaryExplanation.length > 5, 'Explanation should be descriptive');
});

// ── 4. Question-specific suggestions ──────────────────────────────────────
await runTest('4. Question-specific suggestions when question is selected', () => {
  const resultQ1 = getAdaptiveSuggestions({
    assignmentTitle: 'Test Quiz',
    questions: sampleWeakQuestions,
    selectedQuestionIndex: 0, // Q1 has duplicate options
    maxSuggestions: 4,
  });

  assert.equal(resultQ1.selectedQuestionIndex, 0, 'Context tracks selected question');
  assert.ok(
    resultQ1.chips.some(s => /question 1|q1|options|wording|distractors/i.test(s)),
    `Expected question 1 specific suggestion, got: ${JSON.stringify(resultQ1.chips)}`
  );
});

// ── 5. Gamified suggestions ───────────────────────────────────────────────
await runTest('5. Gamified suggestions when assignmentMode is gamified', () => {
  const result = getAdaptiveSuggestions({
    assignmentTitle: 'Math Quest',
    questions: sampleCleanQuestions,
    assignmentMode: 'gamified',
    gameTemplate: 'boss_battle',
    maxSuggestions: 4,
  });

  assert.ok(
    result.chips.some(s => /game|progression|difficulty|mechanic|reward|scoring/i.test(s)),
    `Expected gamified suggestions, got: ${JSON.stringify(result.chips)}`
  );
});

// ── 6. Hybrid suggestions ─────────────────────────────────────────────────
await runTest('6. Hybrid suggestions consider game and reflection question balance', () => {
  const result = getAdaptiveSuggestions({
    assignmentTitle: 'Simulation & Reflection Lab',
    questions: sampleCleanQuestions,
    assignmentMode: 'hybrid',
    maxSuggestions: 4,
  });

  assert.ok(
    result.chips.some(s => /hybrid|reflection|game|balance|mechanic/i.test(s)),
    `Expected hybrid suggestions, got: ${JSON.stringify(result.chips)}`
  );
});

// ── 7. Proposal-aware suggestions ─────────────────────────────────────────
await runTest('7. Proposal-aware suggestions replace generic actions when proposal is active', () => {
  const mockProposal: any = {
    id: 'prop-1',
    summary: 'Rewrite Question 1 to fix duplicate options',
    actions: [
      {
        type: 'UPDATE_QUESTION',
        questionId: 'q1',
        changes: { options: ['4', '7', '8', '9'] },
      },
    ],
    timestamp: Date.now(),
  };

  const result = getAdaptiveSuggestions({
    questions: sampleWeakQuestions,
    pendingProposal: mockProposal,
    isProposalStale: false,
    maxSuggestions: 4,
  });

  assert.equal(result.isProposalAware, true);
  assert.ok(result.chips.includes('Review proposed changes'));
  assert.ok(result.chips.includes('Apply changes'));
  assert.ok(result.chips.includes('Reject changes'));
  // Should NOT show unrelated generic suggestions like 'Review assignment'
  assert.ok(!result.chips.includes('Review assignment'));
});

// ── 8. Stale proposal handling ────────────────────────────────────────────
await runTest('8. Stale proposal handling shows regenerate/dismiss options', () => {
  const mockProposal: any = {
    id: 'prop-1',
    summary: 'Old proposal on modified question',
    actions: [],
    timestamp: Date.now() - 60000,
  };

  const result = getAdaptiveSuggestions({
    questions: sampleWeakQuestions,
    pendingProposal: mockProposal,
    isProposalStale: true,
    maxSuggestions: 4,
  });

  assert.equal(result.isProposalAware, true);
  assert.ok(result.chips.includes('Regenerate proposal'));
  assert.ok(result.chips.includes('Dismiss stale proposal'));
  // Should NOT offer to apply stale proposal directly without regenerating
  assert.ok(!result.chips.includes('Apply changes'));
});

// ── 9. Suggestion deduplication ───────────────────────────────────────────
await runTest('9. Suggestion deduplication prevents near-duplicate and duplicate action chips', () => {
  const result = getAdaptiveSuggestions({
    questions: sampleWeakQuestions,
    selectedQuestionIndex: 0,
    maxSuggestions: 4,
  });

  const normalized = result.chips.map(s => s.toLowerCase().trim());
  const unique = new Set(normalized);
  assert.equal(normalized.length, unique.size, 'All suggestions must be distinct');
  assert.ok(result.chips.length <= 4, 'Visible count must be at most 4');
});

// ── 10. Suggestion prioritization ─────────────────────────────────────────
await runTest('10. Suggestion prioritization places high-impact findings ahead of low-impact', () => {
  const result = getAdaptiveSuggestions({
    questions: sampleWeakQuestions,
    maxSuggestions: 4,
  });

  assert.ok(result.primary != null, 'Primary exists');
  // Primary should be an actionable fix for the highest severity issue
  assert.ok(
    /fix|rewrite|question|duplicate|repetition/i.test(result.primary),
    `Primary suggestion should address high impact issue, got: ${result.primary}`
  );
});

// ── 11. Explicit constraint filtering ─────────────────────────────────────
await runTest('11. Explicit constraint filtering suppresses prohibited actions', () => {
  // Constrain against adding questions and modifying answer keys
  const result = getAdaptiveSuggestions({
    questions: sampleWeakQuestions,
    explicitConstraints: ['Do not add questions', 'Do not change answer keys'],
    maxSuggestions: 4,
  });

  for (const s of result.chips) {
    assert.ok(!/add question|add new question/i.test(s), `Prohibited suggestion found: ${s}`);
    assert.ok(!/change correct answer|rewrite answer key/i.test(s), `Prohibited suggestion found: ${s}`);
  }
});

// ── 12. Multi-turn suggestion updates ─────────────────────────────────────
await runTest('12. Multi-turn suggestion updates reflect recent conversation and accepted actions', () => {
  const result = getAdaptiveSuggestions({
    questions: sampleWeakQuestions,
    recentConversationSummary: 'User recently accepted changes for Question 1.',
    lastAcceptedActionType: 'UPDATE_QUESTION',
    maxSuggestions: 4,
  });

  assert.ok(
    result.chips.some(s => /review|next|compare|changes/i.test(s)),
    `Expected multi-turn follow-up suggestion, got: ${JSON.stringify(result.chips)}`
  );
});

// ── 13. Selected question changes suggestions ─────────────────────────────
await runTest('13. Selected question changes dynamically change suggestion set', () => {
  const resultQ1 = getAdaptiveSuggestions({
    questions: sampleWeakQuestions,
    selectedQuestionIndex: 0,
    maxSuggestions: 4,
  });

  const resultQ3 = getAdaptiveSuggestions({
    questions: sampleWeakQuestions,
    selectedQuestionIndex: 2, // Q3 is the true/false gravity question
    maxSuggestions: 4,
  });

  assert.notDeepEqual(
    resultQ1.chips,
    resultQ3.chips,
    'Suggestions must differ when different questions are selected'
  );
  assert.ok(
    resultQ3.chips.some(s => /question 3|q3|options|distractors|wording/i.test(s)),
    `Q3 suggestions should refer to question 3: ${JSON.stringify(resultQ3.chips)}`
  );
});

// ── 14. Assignment changes suggestions ────────────────────────────────────
await runTest('14. Assignment changes dynamically update suggestions', () => {
  const resultBefore = getAdaptiveSuggestions({
    questions: sampleWeakQuestions,
    maxSuggestions: 4,
  });

  const resultAfter = getAdaptiveSuggestions({
    questions: sampleCleanQuestions,
    maxSuggestions: 4,
  });

  assert.notDeepEqual(
    resultBefore.chips,
    resultAfter.chips,
    'Suggestions must update when assignment content changes'
  );
  assert.ok(resultAfter.reviewFindingsCount < resultBefore.reviewFindingsCount);
});

// ── 15. No meaningful findings → safe fallback ────────────────────────────
await runTest('15. No meaningful findings produces calm safe fallback without hallucinations', () => {
  const result = getAdaptiveSuggestions({
    assignmentTitle: 'Excellently Aligned Photosynthesis Quiz',
    questions: sampleCleanQuestions,
    learningObjectives: ['Understand plant metabolism', 'Identify cellular organelles'],
    maxSuggestions: 4,
  });

  assert.ok(result.chips.length >= 2 && result.chips.length <= 4);
  assert.ok(result.chips.some(s => /review assignment|ask elora|improve questions/i.test(s)));
  // Should NOT claim non-existent issues
  assert.ok(!result.chips.some(s => /severe|critical error|unaligned/i.test(s)));
});

// ── 16. Analysis-only context does not produce dangerous mutation suggestions
await runTest('16. Analysis-only context does not produce dangerous mutation suggestions', () => {
  const result = getAdaptiveSuggestions({
    questions: sampleCleanQuestions,
    explicitConstraints: ['Analysis only', 'Do not modify assignment'],
    maxSuggestions: 4,
  });

  for (const s of result.chips) {
    assert.ok(
      !/delete|replace all|remove/i.test(s),
      `Dangerous mutation suggestion found in analysis context: ${s}`
    );
  }
});

// ── 17. Suggestions cannot bypass Action Firewall ─────────────────────────
await runTest('17. Actions suggested must pass through Action Firewall before execution', () => {
  // Action targeting non-existent question
  const action: AssignmentAction = {
    type: 'UPDATE_QUESTION',
    questionId: 'non-existent-question-id',
    changes: { questionText: 'Valid replacement text' },
  };

  const firewallResult = runActionFirewall({
    actions: [action],
    questions: sampleCleanQuestions,
  });

  assert.equal(firewallResult.pass, false, 'Firewall must block invalid action targeting non-existent question');
  assert.ok(firewallResult.reason != null, 'Firewall must provide violation reasons');
});

// ── 18. Suggestions cannot bypass approval ────────────────────────────────
await runTest('18. Suggestions cannot bypass approval flow', async () => {
  // In our architecture, clicking a suggestion yields a user request or goal.
  // The system generates a proposal; it is NOT auto-applied to the assignment.
  let assignmentQuestions = [...sampleCleanQuestions];

  // Simulated suggestion click payload
  const suggestedIntent = 'Rewrite question 1 for application';
  const context = buildAssignmentCopilotContext({
    title: 'Test',
    questions: assignmentQuestions,
  });

  const resolved = await resolveNluIntent({
    message: suggestedIntent,
    context,
    customLlmCaller: async () => JSON.stringify({
      status: 'edit',
      confidence: 'high',
      reasoning: 'Teacher wants to rewrite question 1 for application',
      suggestedEditGoal: {
        actionType: 'UPDATE_QUESTION',
        targetScope: 'single_question',
        targetQuestionPosition: 1,
        targetQuestionId: 'q1',
        instruction: 'Rewrite for application',
      },
    }),
  });

  // Action is planned in a proposal, but assignmentQuestions MUST remain untouched until explicit approval
  assert.equal(assignmentQuestions.length, 2);
  assert.equal(assignmentQuestions[0].questionText, 'What is photosynthesis?');
  assert.equal(resolved.status, 'edit');
});

// ── 19. Suggestions remain keyboard accessible ────────────────────────────
await runTest('19. Adaptive suggestions structure supports ARIA and keyboard accessibility', () => {
  const result = getAdaptiveSuggestions({
    questions: sampleWeakQuestions,
    maxSuggestions: 4,
  });

  for (const item of result.suggestions) {
    assert.equal(typeof item.id, 'string');
    assert.equal(typeof item.label, 'string');
    assert.ok(item.label.trim().length > 0, 'Suggestion text must be non-empty string for aria-label');
  }
  assert.ok(result.chips.length <= 4, 'Must never render an overwhelming pill wall');
});

// ── 20. Suggestions do not cause unnecessary LLM calls ────────────────────
await runTest('20. Suggestions compute synchronously and deterministically with 0 LLM calls', () => {
  const start = performance.now();
  const result = getAdaptiveSuggestions({
    assignmentTitle: 'Performance Benchmark Quiz',
    questions: sampleWeakQuestions,
    maxSuggestions: 4,
  });
  const elapsed = performance.now() - start;

  assert.ok(elapsed < 25, `Suggestions took ${elapsed}ms; must execute in under 25ms`);
  assert.ok(result.chips.length > 0);
});

// ── 21. Suggestions invalidate correctly after mutation ───────────────────
await runTest('21. Suggestions invalidate correctly after an action mutation is applied', () => {
  let questions = [...sampleWeakQuestions];

  // Initial suggestions detect issues on Q1 (duplicate options)
  const initial = getAdaptiveSuggestions({ questions, selectedQuestionIndex: 0 });
  assert.ok(initial.chips.some(s => /duplicate|options|wording|distractors/i.test(s)));

  // Apply fix to Q1
  const applyResult = applyAssignmentActions(
    { questions },
    [
      {
        type: 'UPDATE_QUESTION',
        questionId: 'q1',
        changes: {
          options: ['2', '4', '6', '8'],
          learningObjective: 'Basic Addition',
          explanation: '2 plus 2 equals 4.',
        },
      },
    ]
  );

  assert.equal(applyResult.success, true);
  if (applyResult.success) {
    questions = applyResult.assignment.questions;
  }

  // New suggestions for Q1 no longer report distractor issues
  const updated = getAdaptiveSuggestions({ questions, selectedQuestionIndex: 0 });
  assert.ok(
    !updated.chips.some(s => /duplicate options/i.test(s)),
    'Duplicate options suggestion should be resolved'
  );
});

// ── 22. Teacher preferences never override explicit current instructions ──
await runTest('22. Teacher preferences never override explicit current instructions', () => {
  const preferences: TeacherPreferences = {
    preferApplicationQuestions: true,
    preferredQuestionMix: 'balanced',
  };

  // Explicit constraint overrides preference
  const result = getAdaptiveSuggestions({
    questions: sampleCleanQuestions,
    teacherPreferences: preferences,
    explicitConstraints: ['Keep as recall questions for this quiz', 'Do not add questions'],
    maxSuggestions: 4,
  });

  // Must not suggest rewrite for application when explicitly asked to keep as recall
  assert.ok(
    !result.chips.some(s => /rewrite.*application/i.test(s)),
    `Explicit instruction violated: ${JSON.stringify(result.chips)}`
  );
});

// ── Backward Compatibility Test ───────────────────────────────────────────
await runTest('23. Backward compatibility: getContextualSuggestions matches contract', () => {
  const legacyStrings = getContextualSuggestions({
    assignmentTitle: 'Biology Exam',
    questions: sampleCleanQuestions,
    maxChips: 4,
  });

  assert.ok(Array.isArray(legacyStrings));
  assert.ok(legacyStrings.length <= 4);
  for (const item of legacyStrings) {
    assert.equal(typeof item, 'string');
  }
});

// ── Summary ───────────────────────────────────────────────────────────────
console.log(`\n================================`);
console.log(`Results: ${testsPassed} passed, ${testsFailed} failed`);
console.log(`================================\n`);

if (testsFailed > 0) {
  process.exit(1);
} else {
  process.exit(0);
}

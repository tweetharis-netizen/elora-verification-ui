/**
 * scripts/test-studio-copilot-intent.mts
 *
 * Deterministic Test Suite for Assignment Studio Copilot Intent Engine.
 *
 * Validates:
 * 1. Conversation intent detection and artifact gate suppression.
 * 2. False-positive prevention for informational inquiries vs action verbs.
 * 3. Content editing detection for questions and instructions.
 * 4. Gameplay tuning detection with archetype preservation.
 * 5. Explicit mechanic change detection with archetype replacement.
 * 6. 100-iteration determinism guarantee.
 * 7. Structured current game context summary generation.
 * 8. Tailored prompt generation for each intent mode.
 */

import {
  classifyStudioCopilotIntent,
  summarizeCurrentGameContext,
  buildStudioCopilotSystemPrompt,
  type StudioCopilotIntentDecision,
} from '../src/lib/llm/studioCopilotIntent';

import {
  selectGameArchetype,
  getGameArchetypeDefinition,
} from '../src/lib/llm/gamifiedGameArchetypes';

let passed = 0;
let failed = 0;

function testAssert(condition: boolean, message: string, details?: string) {
  if (condition) {
    console.log(`  ✓ ${message}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    if (details) console.error(`    ${details}`);
    failed++;
  }
}

console.log('\n🧠 =======================================================');
console.log('   STUDIO COPILOT INTENT ENGINE DETERMINISTIC SUITE');
console.log('=======================================================\n');

// ── 1. CONVERSATION INTENT TESTS ─────────────────────────────────────────────
console.log('📋 Test 1: Conversation Intent Detection (requiresArtifactUpdate = false)');
{
  const conversationQueries = [
    'Why is this useful for students?',
    'Explain how the scoring works.',
    'What learning objective does this cover?',
    'Why is this good for learning?',
    'What age group is this suitable for?',
    'Explain the learning objective.',
  ];

  for (const query of conversationQueries) {
    const decision = classifyStudioCopilotIntent(query, { assignmentMode: 'gamified' });
    testAssert(
      decision.intent === 'conversation',
      `"${query}" classified as conversation`,
      `Got: ${decision.intent}`
    );
    testAssert(
      decision.requiresArtifactUpdate === false,
      `"${query}" strictly requiresArtifactUpdate = false`
    );
  }
}

// ── 2. FALSE POSITIVE PREVENTION TESTS ───────────────────────────────────────
console.log('\n📋 Test 2: False Positive Prevention (Inquiry vs Action)');
{
  const inquiryQueries = [
    'Explain how scoring works',
    'Why does the game get harder?',
    'What happens if I lose points?',
    'Is the timer useful for learning?',
    'Why does the game use scoring?',
    'Can you explain how the scoring works?',
  ];

  for (const query of inquiryQueries) {
    const decision = classifyStudioCopilotIntent(query, { assignmentMode: 'gamified' });
    testAssert(
      decision.intent === 'conversation',
      `"${query}" remains conversation (no false tuning trigger)`,
      `Got: ${decision.intent}`
    );
    testAssert(
      decision.requiresArtifactUpdate === false,
      `"${query}" does NOT trigger artifact update`
    );
  }
}

// ── 3. CONTENT EDIT DETECTION TESTS ──────────────────────────────────────────
console.log('\n📋 Test 3: Content Edit Detection');
{
  const contentEditQueries = [
    'Make question 3 easier',
    'Rewrite the instructions',
    'Add another question',
    'Make question 4 easier',
    'Change the instructions to be clearer',
    'Simplify the explanation for question 2',
  ];

  for (const query of contentEditQueries) {
    const decision = classifyStudioCopilotIntent(query, { assignmentMode: 'gamified' });
    testAssert(
      decision.intent === 'content_edit',
      `"${query}" classified as content_edit`,
      `Got: ${decision.intent}`
    );
    testAssert(
      decision.preserveArchetype === true,
      `"${query}" preserves game archetype`
    );
  }
}

// ── 4. GAMEPLAY TUNING DETECTION TESTS ───────────────────────────────────────
console.log('\n📋 Test 4: Gameplay Tuning Detection');
{
  const tuningQueries = [
    'Make the game harder',
    'Give students 3 lives',
    'Make wrong answers lose 5 points',
    'Add a combo system',
    'Make the timer shorter',
    'Add progressive difficulty',
    'Change scoring',
    'Add lives',
    'Make wrong answers less punishing',
    'Change how the scoring works',
  ];

  for (const query of tuningQueries) {
    const decision = classifyStudioCopilotIntent(query, { assignmentMode: 'gamified' });
    testAssert(
      decision.intent === 'gameplay_tuning',
      `"${query}" classified as gameplay_tuning`,
      `Got: ${decision.intent}`
    );
    testAssert(
      decision.preserveArchetype === true,
      `"${query}" preserves archetype`
    );
    testAssert(
      decision.requiresArtifactUpdate === true,
      `"${query}" requires artifact update`
    );
  }
}

// ── 5. MECHANIC CHANGE DETECTION TESTS ───────────────────────────────────────
console.log('\n📋 Test 5: Mechanic Change Detection');
{
  const mechanicQueries = [
    'Turn this into a matching game',
    'Change this into drag and drop',
    'Use a sorting mechanic instead',
    'Instead of clicking, make students drag the answers',
    'Make it a timeline',
    'Make it a simulation',
    'Replace the game with a quiz',
  ];

  for (const query of mechanicQueries) {
    const decision = classifyStudioCopilotIntent(query, { assignmentMode: 'gamified' });
    testAssert(
      decision.intent === 'mechanic_change',
      `"${query}" classified as mechanic_change`,
      `Got: ${decision.intent}`
    );
    testAssert(
      decision.preserveArchetype === false,
      `"${query}" allows changing archetype (preserveArchetype = false)`
    );
    testAssert(
      decision.requiresArtifactUpdate === true,
      `"${query}" requires artifact update`
    );
  }
}

// ── 6. DETERMINISM VERIFICATION (100 ITERATIONS) ─────────────────────────────
console.log('\n📋 Test 6: Determinism & Purity (100 Iterations)');
{
  const testInputs = [
    'Why is this good for learning?',
    'Make the game harder',
    'Turn this into a matching game',
    'Make question 4 easier',
    'Explain how the scoring works',
    'Give students 3 lives and make each level harder',
  ];

  let allDeterministic = true;
  for (const input of testInputs) {
    const baseline = JSON.stringify(classifyStudioCopilotIntent(input, { assignmentMode: 'gamified' }));
    for (let i = 0; i < 100; i++) {
      const iteration = JSON.stringify(classifyStudioCopilotIntent(input, { assignmentMode: 'gamified' }));
      if (baseline !== iteration) {
        allDeterministic = false;
        break;
      }
    }
  }

  testAssert(allDeterministic, '100 iterations of identical inputs produce 100% identical outputs');
}

// ── 7. STRUCTURED CURRENT GAME CONTEXT SUMMARY ───────────────────────────────
console.log('\n📋 Test 7: Structured Current Game Context Summary');
{
  const mockCode = `
    let score = 0;
    let lives = 3;
    let timer = 30;
    let round = 1;
    function updateScore(pts) { score += pts; }
  `;
  const archetypeDecision = selectGameArchetype({
    learningObjective: 'Sort living and nonliving things',
  });

  const summary = summarizeCurrentGameContext({
    artifactHtml: mockCode,
    archetypeDecision,
    learningObjective: 'Sort living and nonliving things',
    assignmentMode: 'gamified',
  });

  testAssert(summary.includes('Archetype: Sort & Classify'), 'Summary contains correct archetype name');
  testAssert(summary.includes('Primary Player Action: Sort'), 'Summary contains correct primary action verb');
  testAssert(summary.includes('Score'), 'Summary detects Score system from code');
  testAssert(summary.includes('Lives system'), 'Summary detects Lives system from code');
  testAssert(summary.includes('Timer / Time pressure'), 'Summary detects Timer system from code');
  testAssert(summary.includes('Progressive rounds'), 'Summary detects Progressive rounds from code');
  testAssert(summary.includes('Current Failure Logic:'), 'Summary defines recoverable failure logic');
}

// ── 8. SYSTEM PROMPT BUILDER VERIFICATION ─────────────────────────────────────
console.log('\n📋 Test 8: Tailored System Prompt Generation');
{
  // 8.1 Gameplay Tuning Prompt
  const tuningDecision: StudioCopilotIntentDecision = {
    intent: 'gameplay_tuning',
    confidence: 0.9,
    matchedSignals: ['increase difficulty'],
    preserveArchetype: true,
    requiresArtifactUpdate: true,
  };
  const tuningPrompt = buildStudioCopilotSystemPrompt({
    intentDecision: tuningDecision,
    assignmentMode: 'gamified',
    learningObjective: 'Add single digit numbers',
    userMessage: 'Make the game harder and add combo scoring',
    activeArtifact: '<html><body><canvas id="game"></canvas></body></html>',
  });

  testAssert(tuningPrompt.includes('GAMEPLAY MODIFICATION MODE'), 'Tuning prompt includes GAMEPLAY MODIFICATION MODE header');
  testAssert(tuningPrompt.includes('Preserve the current learning objective: "Add single digit numbers"'), 'Tuning prompt mandates preserving learning objective');
  testAssert(tuningPrompt.includes('RESPONSE STYLE:'), 'Tuning prompt includes concise RESPONSE STYLE guidelines');

  // 8.2 Mechanic Change Prompt
  const mechanicDecision: StudioCopilotIntentDecision = {
    intent: 'mechanic_change',
    confidence: 0.95,
    matchedSignals: ['make it a matching game'],
    preserveArchetype: false,
    requiresArtifactUpdate: true,
    requestedArchetype: 'match_connect',
  };
  const mechanicPrompt = buildStudioCopilotSystemPrompt({
    intentDecision: mechanicDecision,
    assignmentMode: 'gamified',
    learningObjective: 'Match words to definitions',
    userMessage: 'Turn this into a matching game',
  });

  testAssert(mechanicPrompt.includes('GAME MECHANIC CHANGE MODE'), 'Mechanic change prompt includes GAME MECHANIC CHANGE MODE header');
  testAssert(mechanicPrompt.includes('Dominant interaction verb (now: Match)'), 'Mechanic change prompt updates target verb to Match');

  // 8.3 Conversation Prompt
  const convDecision: StudioCopilotIntentDecision = {
    intent: 'conversation',
    confidence: 0.95,
    matchedSignals: ['inquiry_question'],
    preserveArchetype: true,
    requiresArtifactUpdate: false,
  };
  const convPrompt = buildStudioCopilotSystemPrompt({
    intentDecision: convDecision,
    assignmentMode: 'gamified',
    learningObjective: 'Fractions',
    userMessage: 'Why is this good for learning?',
  });

  testAssert(convPrompt.includes('CONVERSATION & ADVISORY MODE'), 'Conversation prompt includes CONVERSATION & ADVISORY MODE header');
  testAssert(convPrompt.includes('Do NOT generate or return an ```artifact code block'), 'Conversation prompt strictly forbids artifact generation');
}

// ── SUMMARY ───────────────────────────────────────────────────────────────────
console.log(`\n${'─'.repeat(55)}`);
console.log(`Studio Copilot Intent test suite: ${passed} passed, ${failed} failed`);
console.log(`${'─'.repeat(55)}\n`);

if (failed > 0) {
  process.exit(1);
}

/**
 * scripts/test-gamified-game-archetypes.mts
 *
 * DETERMINISTIC TEST SUITE FOR GAME ARCHETYPE SELECTION LAYER
 *
 * Verifies:
 * 1. Explicit Action Mapping: Objective verbs correctly map to targeted archetypes
 * 2. Fallback Behavior: Empty or unclassified objectives resolve safely to quick_select
 * 3. Priority Rules: Explicit actions override weak subject hints
 * 4. Simulation Guards: Only genuine variable/experiment phrases trigger simulation
 * 5. Comparison Rule: "Compare" selects Quick Select, never simulation
 * 6. Determinism & Consistency: Same inputs produce identical results with stable confidence
 * 7. Prompt Blueprint Formatting: Produces compact, well-formed directives
 *
 * Run:
 *   npx tsx scripts/test-gamified-game-archetypes.mts
 */

import assert from 'node:assert/strict';
import {
  selectGameArchetype,
  getGameArchetypeDefinition,
  formatArchetypePromptSection,
  GAME_ARCHETYPES,
  type GameArchetypeId,
  type GameArchetypeDecision,
} from '../src/lib/llm/gamifiedGameArchetypes.js';

const PASS = '\x1b[32m✓\x1b[0m';
const FAIL = '\x1b[31m✗\x1b[0m';

let passed = 0;
let failed = 0;

function testAssert(condition: boolean, description: string, detail?: string) {
  if (condition) {
    console.log(`  ${PASS} ${description}`);
    passed++;
  } else {
    console.error(`  ${FAIL} ${description}${detail ? `\n      → ${detail}` : ''}`);
    failed++;
  }
}

console.log('\n🎮 =======================================================');
console.log('   GAME ARCHETYPE SELECTION DETERMINISTIC TEST SUITE');
console.log('=======================================================\n');

// ── 1. ARCHETYPE DEFINITION REGISTRY INTEGRITY ─────────────────────────────────
console.log('📋 Test 1: Archetype Registry Completeness');

const expectedArchetypes: GameArchetypeId[] = [
  'quick_select',
  'sort_classify',
  'match_connect',
  'sequence_builder',
  'timeline_order',
  'target_challenge',
  'construct_complete',
  'interactive_simulation',
];

testAssert(
  Object.keys(GAME_ARCHETYPES).length === 8,
  `Registry defines exactly 8 core archetypes (got ${Object.keys(GAME_ARCHETYPES).length})`
);

for (const id of expectedArchetypes) {
  const def = getGameArchetypeDefinition(id);
  testAssert(
    def.id === id &&
      typeof def.name === 'string' &&
      typeof def.primaryPlayerVerb === 'string' &&
      typeof def.cognitiveAction === 'string' &&
      typeof def.coreLoop === 'string' &&
      typeof def.promptGuidance === 'string',
    `Archetype "${id}": Definition is complete and valid`
  );
}

// ── 2. EXPLICIT ACTION TESTS ──────────────────────────────────────────────────
console.log('\n📋 Test 2: Explicit Action Verb Mappings');

const explicitActionCases = [
  {
    objective: 'Identify the correct planet in the solar system',
    expectedArchetype: 'quick_select',
    expectedVerb: 'Choose',
    minConfidence: 0.85,
  },
  {
    objective: 'Compare fractions with different denominators',
    expectedArchetype: 'quick_select',
    expectedVerb: 'Choose',
    minConfidence: 0.85,
  },
  {
    objective: 'Classify animals as vertebrates or invertebrates',
    expectedArchetype: 'sort_classify',
    expectedVerb: 'Sort',
    minConfidence: 0.85,
  },
  {
    objective: 'Sort words into nouns and verbs',
    expectedArchetype: 'sort_classify',
    expectedVerb: 'Sort',
    minConfidence: 0.85,
  },
  {
    objective: 'Match vocabulary words to definitions',
    expectedArchetype: 'match_connect',
    expectedVerb: 'Match',
    minConfidence: 0.85,
  },
  {
    objective: 'Arrange the stages of the water cycle',
    expectedArchetype: 'sequence_builder',
    expectedVerb: 'Order',
    minConfidence: 0.85,
  },
  {
    objective: 'Put historical events in chronological order',
    expectedArchetype: 'timeline_order',
    expectedVerb: 'Place',
    minConfidence: 0.85,
  },
  {
    objective: 'Calculate the area of triangles',
    expectedArchetype: 'target_challenge',
    expectedVerb: 'Solve',
    minConfidence: 0.85,
  },
  {
    objective: 'Solve linear equations with one variable',
    expectedArchetype: 'target_challenge',
    expectedVerb: 'Solve',
    minConfidence: 0.85,
  },
  {
    objective: 'Build a complete sentence with subject and predicate',
    expectedArchetype: 'construct_complete',
    expectedVerb: 'Build',
    minConfidence: 0.85,
  },
  {
    objective: 'Complete the molecular structure of water and methane',
    expectedArchetype: 'construct_complete',
    expectedVerb: 'Build',
    minConfidence: 0.85,
  },
  {
    objective: 'Explore how changing force affects acceleration',
    expectedArchetype: 'interactive_simulation',
    expectedVerb: 'Adjust',
    minConfidence: 0.85,
  },
  {
    objective: 'Predict how temperature affects pressure in a closed container',
    expectedArchetype: 'interactive_simulation',
    expectedVerb: 'Adjust',
    minConfidence: 0.85,
  },
];

for (const tc of explicitActionCases) {
  const result = selectGameArchetype({ learningObjective: tc.objective });
  testAssert(
    result.archetype === tc.expectedArchetype,
    `"${tc.objective}" → Archetype: ${result.archetype} (expected: ${tc.expectedArchetype})`
  );
  testAssert(
    result.primaryPlayerVerb.toLowerCase() === tc.expectedVerb.toLowerCase(),
    `"${tc.objective}" → Verb: ${result.primaryPlayerVerb} (expected: ${tc.expectedVerb})`
  );
  testAssert(
    result.confidence >= tc.minConfidence,
    `"${tc.objective}" → Confidence: ${result.confidence} >= ${tc.minConfidence}`
  );
}

// ── 3. PRIORITY & OVERRIDE TESTS ──────────────────────────────────────────────
console.log('\n📋 Test 3: Priority & Subject Override Rules');

// A. Action overrides weak subject hint
// E.g., Math subject + "classify numbers" must select sort_classify, NOT target_challenge
const mathClassification = selectGameArchetype({
  subject: 'Mathematics',
  learningObjective: 'Classify numbers into prime and composite numbers',
});
testAssert(
  mathClassification.archetype === 'sort_classify',
  'Priority: Math subject + "classify numbers" selects sort_classify (action overrides subject)'
);

// B. Science subject + "calculate speed" must select target_challenge, NOT quick_select
const scienceCalculation = selectGameArchetype({
  subject: 'Physics',
  learningObjective: 'Calculate speed given distance and time',
});
testAssert(
  scienceCalculation.archetype === 'target_challenge',
  'Priority: Science subject + "calculate speed" selects target_challenge'
);

// C. History subject + "match terms" must select match_connect, NOT timeline_order
const historyMatching = selectGameArchetype({
  subject: 'History',
  learningObjective: 'Match historical leaders to their countries',
});
testAssert(
  historyMatching.archetype === 'match_connect',
  'Priority: History subject + "match historical leaders" selects match_connect'
);

// D. Chronology keywords explicitly select timeline_order over generic sequence
const historyTimeline = selectGameArchetype({
  learningObjective: 'Order the events of the American Revolution on a timeline',
});
testAssert(
  historyTimeline.archetype === 'timeline_order',
  'Priority: "on a timeline" selects timeline_order'
);

// E. "Compare" does NOT trigger simulation (it is recognition/selection)
const compareObjective = selectGameArchetype({
  learningObjective: 'Compare plant and animal cells',
});
testAssert(
  compareObjective.archetype === 'quick_select' || compareObjective.archetype === 'sort_classify',
  `Priority: "Compare plant and animal cells" selects ${compareObjective.archetype} (NOT simulation)`
);
testAssert(
  compareObjective.archetype !== 'interactive_simulation',
  'Guard: "Compare" never erroneously triggers interactive_simulation'
);

// F. Simulation requires genuine cause/effect / variable language
const passiveScience = selectGameArchetype({
  learningObjective: 'Identify the three states of matter',
  subject: 'Chemistry',
});
testAssert(
  passiveScience.archetype === 'quick_select',
  'Guard: Passive science identification selects quick_select, NOT simulation'
);

// ── 4. FALLBACK & EDGE CASE TESTS ─────────────────────────────────────────────
console.log('\n📋 Test 4: Fallback & Edge Cases');

// A. Empty string objective
const emptyResult = selectGameArchetype({ learningObjective: '' });
testAssert(
  emptyResult.archetype === 'quick_select',
  'Fallback: Empty objective string produces quick_select'
);
testAssert(emptyResult.confidence === 0.5, 'Fallback: Empty objective has 0.5 confidence');

// B. Undefined objective
const undefinedResult = selectGameArchetype({});
testAssert(
  undefinedResult.archetype === 'quick_select',
  'Fallback: Empty context object produces quick_select'
);

// C. Whitespace-only objective
const whitespaceResult = selectGameArchetype({ learningObjective: '   \n\t  ' });
testAssert(
  whitespaceResult.archetype === 'quick_select',
  'Fallback: Whitespace-only objective produces quick_select'
);

// D. Vague objective with no keywords
const vagueResult = selectGameArchetype({
  learningObjective: 'Fun educational activities for high school students',
});
testAssert(
  vagueResult.archetype === 'quick_select',
  'Fallback: Vague objective produces quick_select'
);

// E. Subject-only inference (when objective is vague or empty)
const mathSubjectOnly = selectGameArchetype({
  subject: 'Mathematics',
  learningObjective: 'Practice session',
});
testAssert(
  mathSubjectOnly.archetype === 'target_challenge',
  'Subject Inference: Math subject with generic objective infers target_challenge'
);
testAssert(
  mathSubjectOnly.confidence === 0.65,
  'Subject Inference: Subject-only inference has 0.65 confidence'
);

const vocabSubjectOnly = selectGameArchetype({
  subject: 'Vocabulary',
  learningObjective: 'Unit 3 review',
});
testAssert(
  vocabSubjectOnly.archetype === 'match_connect',
  'Subject Inference: Vocabulary subject with generic objective infers match_connect'
);

// ── 5. DETERMINISM & STABILITY TESTS ──────────────────────────────────────────
console.log('\n📋 Test 5: Determinism & Stability');

const testInput = {
  learningObjective: 'Classify vertebrates and invertebrates',
  subject: 'Biology',
  targetClass: 'Primary 5',
};

const firstRun = selectGameArchetype(testInput);
let allIdentical = true;

for (let i = 0; i < 50; i++) {
  const subsequentRun = selectGameArchetype(testInput);
  if (
    subsequentRun.archetype !== firstRun.archetype ||
    subsequentRun.confidence !== firstRun.confidence ||
    subsequentRun.primaryPlayerVerb !== firstRun.primaryPlayerVerb ||
    subsequentRun.cognitiveAction !== firstRun.cognitiveAction
  ) {
    allIdentical = false;
    break;
  }
}

testAssert(allIdentical, 'Determinism: 50 consecutive runs produce strictly identical output');

// ── 6. PROMPT BLUEPRINT FORMATTING TESTS ──────────────────────────────────────
console.log('\n📋 Test 6: Prompt Blueprint Formatting');

const sortDecision: GameArchetypeDecision = {
  archetype: 'sort_classify',
  archetypeDefinition: getGameArchetypeDefinition('sort_classify'),
  confidence: 0.9,
  cognitiveAction: 'Classify',
  primaryPlayerVerb: 'Sort',
  reasoning: 'Explicit classification phrase',
};

const blueprint = formatArchetypePromptSection(sortDecision, false);
testAssert(
  blueprint.includes('GAME DESIGN BLUEPRINT (RECOMMENDED ARCHETYPE)'),
  'Prompt Blueprint: Contains blueprint header'
);
testAssert(
  blueprint.includes('Selected Archetype: Sort & Classify'),
  'Prompt Blueprint: Contains archetype name'
);
testAssert(
  blueprint.includes('Primary Player Verb: Sort'),
  'Prompt Blueprint: Contains primary player verb'
);
testAssert(
  blueprint.includes('Recommended Game Loop:'),
  'Prompt Blueprint: Contains recommended game loop'
);
testAssert(
  blueprint.includes('DESIGN DIRECTIVE:'),
  'Prompt Blueprint: Contains design directive'
);
testAssert(
  !blueprint.includes('REFINEMENT NOTE:'),
  'Prompt Blueprint: Does not include refinement note when isModification is false'
);

const modificationBlueprint = formatArchetypePromptSection(sortDecision, true);
testAssert(
  modificationBlueprint.includes('REFINEMENT NOTE:'),
  'Prompt Blueprint: Includes refinement note when isModification is true'
);
testAssert(
  modificationBlueprint.includes('Preserve the primary mechanic ("Sort")'),
  'Prompt Blueprint: Refinement note instructs preserving primary verb'
);

// ── SUMMARY ───────────────────────────────────────────────────────────────────
console.log(`\n${'─'.repeat(55)}`);
console.log(`Game Archetype deterministic test suite: ${passed} passed, ${failed} failed`);
console.log(`${'─'.repeat(55)}\n`);

if (failed > 0) {
  process.exit(1);
}

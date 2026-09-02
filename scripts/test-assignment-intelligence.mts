/**
 * scripts/test-assignment-intelligence.mts
 *
 * Phase D: Assignment Intelligence Engine — Comprehensive Regression Test Suite
 *
 * Tests:
 *  1.  Empty assignment
 *  2.  Single valid question
 *  3.  Balanced assignment (multiple types, good structure)
 *  4.  Assignment dominated by one question type
 *  5.  Mixed question variety
 *  6.  Missing question text
 *  7.  Duplicate options
 *  8.  Missing answer information
 *  9.  Difficulty progression (assignment-level)
 * 10.  Abrupt difficulty — not applicable (no per-question difficulty); graceful handling
 * 11.  Missing difficulty metadata
 * 12.  Balanced difficulty distribution (canonical tier)
 * 13.  Duration significantly too short
 * 14.  Duration significantly too long
 * 15.  Missing estimated duration
 * 16.  Scores always stay between 0 and 100
 * 17.  Overall score deterministic (same input → same output)
 * 18.  Stable finding ordering
 * 19.  Assignment immutability (deep)
 * 20.  Question immutability (deep)
 * 21.  Options immutability (deep)
 * 22.  Existing question IDs preserved in reports
 * 23.  Malformed input does not crash
 * 24.  Repeated analysis with fixed clock produces equivalent results
 * 25.  SCORE_WEIGHTS sum to 1.0
 * 26.  All dimension scores clamped within [0, 100]
 * 27.  FindingId format is stable
 * 28.  Report version field is present
 * 29.  Report assignmentId field matches input
 * 30.  MCQ with no options: structural warning
 */

import {
  analyzeAssignment,
  ENGINE_VERSION,
  SCORE_WEIGHTS,
} from '../src/services/assignmentIntelligenceService.js';
import type { AssignmentIntelligenceReport } from '../src/services/assignmentIntelligenceTypes.js';

// ── Test Harness ──────────────────────────────────────────────────────────────

let passed = 0;
let failed = 0;

function assert(condition: boolean, msg: string): void {
  if (!condition) {
    console.error(`  ❌ FAILED: ${msg}`);
    failed++;
  } else {
    console.log(`  ✓ ${msg}`);
    passed++;
  }
}

function assertRange(value: number, min: number, max: number, label: string): void {
  assert(
    Number.isFinite(value) && value >= min && value <= max,
    `${label} is within [${min}, ${max}] (got ${value})`
  );
}

/** Fixed clock for deterministic testing */
const FIXED_CLOCK = () => '2024-01-15T10:00:00.000Z';

console.log('🧪 ============================================================');
console.log('   ASSIGNMENT INTELLIGENCE ENGINE — REGRESSION & AUDIT SUITE');
console.log('============================================================\n');

// ── Fixtures ──────────────────────────────────────────────────────────────────

function makeQuestion(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: `q-${Math.random().toString(36).slice(2, 9)}`,
    type: 'multiple_choice',
    questionText: 'What is the capital of France?',
    question: 'What is the capital of France?',
    options: ['London', 'Paris', 'Berlin', 'Madrid'],
    correctOptionIndex: 1,
    correctAnswer: 'Paris',
    rubricCriteria: 'Student correctly identifies Paris.',
    ...overrides,
  };
}

function makeAssignment(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'asg-test-001',
    title: 'Test Assignment',
    description: 'A test assignment for the intelligence engine.',
    difficulty: 'challenge',
    estimatedDurationMinutes: 20,
    assignmentMode: 'standard',
    ...overrides,
  };
}

// ── Test 1: Empty Assignment ──────────────────────────────────────────────────
console.log('📋 Test 1: Empty Assignment');
{
  const assignment = makeAssignment({ questions: [] });
  const report = analyzeAssignment(assignment, { clock: FIXED_CLOCK });

  assert(typeof report === 'object' && report !== null, 'Returns a report object');
  assertRange(report.overallScore, 0, 100, 'Overall score');
  assert(
    report.dimensions.structuralQuality.score < 30,
    `Empty assignment structural score is low (got ${report.dimensions.structuralQuality.score})`
  );
  assert(
    report.findings.some(f => f.id === 'STRUCTURAL:EMPTY_ASSIGNMENT'),
    'EMPTY_ASSIGNMENT finding present'
  );
  assert(report.findings.some(f => f.severity === 'warning'), 'Has at least one warning finding');
}

// ── Test 2: Single Valid Question ─────────────────────────────────────────────
console.log('\n📋 Test 2: Single Valid Question');
{
  const assignment = makeAssignment({
    questions: [
      makeQuestion({ id: 'q-single-1' }),
    ],
    estimatedDurationMinutes: 2,
  });
  const report = analyzeAssignment(assignment, { clock: FIXED_CLOCK });

  assertRange(report.overallScore, 50, 100, 'Overall score');
  assertRange(report.dimensions.structuralQuality.score, 80, 100, 'Structural score');
  assert(
    report.dimensions.variety.score >= 85,
    `Single question variety score should be high (got ${report.dimensions.variety.score})`
  );
  assert(
    !report.findings.some(f => f.id === 'STRUCTURAL:EMPTY_ASSIGNMENT'),
    'No EMPTY_ASSIGNMENT finding'
  );
}

// ── Test 3: Balanced Assignment ───────────────────────────────────────────────
console.log('\n📋 Test 3: Balanced Assignment (Good Variety, Good Structure)');
{
  const assignment = makeAssignment({
    questions: [
      makeQuestion({ id: 'q-b1', type: 'multiple_choice' }),
      makeQuestion({ id: 'q-b2', type: 'multiple_choice' }),
      makeQuestion({ id: 'q-b3', type: 'multiple_choice' }),
      makeQuestion({ id: 'q-b4', type: 'short_answer', questionText: 'Describe the water cycle.', options: [], correctOptionIndex: undefined, correctAnswer: 'Water evaporates...', rubricCriteria: 'Mentions evaporation, condensation, precipitation.' }),
      makeQuestion({ id: 'q-b5', type: 'open_ended', questionText: 'Explain climate change.', options: [], correctOptionIndex: undefined, correctAnswer: '', rubricCriteria: 'Demonstrates understanding of greenhouse gases.' }),
    ],
    estimatedDurationMinutes: 10,
    difficulty: 'challenge',
  });
  const report = analyzeAssignment(assignment, { clock: FIXED_CLOCK });

  assertRange(report.overallScore, 60, 100, 'Balanced assignment overall score');
  assertRange(report.dimensions.structuralQuality.score, 70, 100, 'Structural score');
  assert(report.version === ENGINE_VERSION, 'Report version matches engine version');
  assert(report.assignmentId === 'asg-test-001', 'Assignment ID is preserved');
}

// ── Test 4: Dominated by One Question Type ────────────────────────────────────
console.log('\n📋 Test 4: Assignment Dominated by One Question Type');
{
  const manyMCQ = Array.from({ length: 12 }, (_, i) =>
    makeQuestion({ id: `q-mcq-${i}`, type: 'multiple_choice' })
  );
  const assignment = makeAssignment({
    questions: manyMCQ,
    estimatedDurationMinutes: 12,
  });
  const report = analyzeAssignment(assignment, { clock: FIXED_CLOCK });

  assert(
    report.dimensions.variety.score < 70,
    `Low variety score expected for 12/12 MCQ (got ${report.dimensions.variety.score})`
  );
  assert(
    report.findings.some(f => f.id === 'VARIETY:LOW_VARIETY'),
    'LOW_VARIETY finding present'
  );
  assert(
    report.findings.some(f => f.id === 'VARIETY:LOW_VARIETY' && (f.severity === 'warning' || f.severity === 'suggestion')),
    'LOW_VARIETY finding is warning or suggestion'
  );
}

// ── Test 5: Good Question Variety ─────────────────────────────────────────────
console.log('\n📋 Test 5: Good Question Variety (Multiple Types)');
{
  const assignment = makeAssignment({
    questions: [
      makeQuestion({ id: 'q-v1', type: 'multiple_choice' }),
      makeQuestion({ id: 'q-v2', type: 'multiple_choice' }),
      makeQuestion({ id: 'q-v3', type: 'short_answer', questionText: 'Short answer question.', options: [], correctAnswer: 'answer' }),
      makeQuestion({ id: 'q-v4', type: 'open_ended', questionText: 'Open ended question.', options: [], correctAnswer: '' }),
    ],
    estimatedDurationMinutes: 9,
  });
  const report = analyzeAssignment(assignment, { clock: FIXED_CLOCK });

  assert(
    report.dimensions.variety.score >= 70,
    `Good variety score expected (got ${report.dimensions.variety.score})`
  );
  assert(
    report.findings.some(f => f.id === 'VARIETY:TYPE_DISTRIBUTION'),
    'TYPE_DISTRIBUTION finding emitted'
  );
}

// ── Test 6: Missing Question Text ─────────────────────────────────────────────
console.log('\n📋 Test 6: Missing Question Text');
{
  const assignment = makeAssignment({
    questions: [
      makeQuestion({ id: 'q-mt1', questionText: '', question: '' }),
      makeQuestion({ id: 'q-mt2', questionText: '   ', question: '   ' }),
      makeQuestion({ id: 'q-mt3' }), // valid
    ],
  });
  const report = analyzeAssignment(assignment, { clock: FIXED_CLOCK });

  assert(
    report.findings.some(f => f.id === 'STRUCTURAL:MISSING_QUESTION_TEXT'),
    'MISSING_QUESTION_TEXT finding present'
  );
  const finding = report.findings.find(f => f.id === 'STRUCTURAL:MISSING_QUESTION_TEXT');
  assert(
    finding?.affectedQuestionIds?.includes('q-mt1') ?? false,
    'q-mt1 in affected question IDs'
  );
  assert(
    finding?.affectedQuestionIds?.includes('q-mt2') ?? false,
    'q-mt2 in affected question IDs'
  );
  assert(
    !(finding?.affectedQuestionIds?.includes('q-mt3') ?? false),
    'q-mt3 NOT in affected question IDs (it has valid text)'
  );
  assert(
    report.dimensions.structuralQuality.score < 100,
    'Structural score reduced by missing text'
  );
}

// ── Test 7: Duplicate Options ─────────────────────────────────────────────────
console.log('\n📋 Test 7: Duplicate Options');
{
  const assignment = makeAssignment({
    questions: [
      makeQuestion({
        id: 'q-dup1',
        options: ['Paris', 'Paris', 'Berlin', 'Madrid'], // duplicate!
        correctAnswer: 'Paris',
        correctOptionIndex: 0,
      }),
      makeQuestion({ id: 'q-dup2' }), // valid
    ],
  });
  const report = analyzeAssignment(assignment, { clock: FIXED_CLOCK });

  assert(
    report.findings.some(f => f.id === 'STRUCTURAL:DUPLICATE_OPTIONS'),
    'DUPLICATE_OPTIONS finding present'
  );
  const finding = report.findings.find(f => f.id === 'STRUCTURAL:DUPLICATE_OPTIONS');
  assert(
    finding?.affectedQuestionIds?.includes('q-dup1') ?? false,
    'q-dup1 in affected IDs for duplicate options'
  );
  assert(
    !(finding?.affectedQuestionIds?.includes('q-dup2') ?? false),
    'q-dup2 NOT in affected IDs (has no duplicates)'
  );
}

// ── Test 8: Missing Answer Information ───────────────────────────────────────
console.log('\n📋 Test 8: Missing Answer Information (MCQ with no correct answer)');
{
  const assignment = makeAssignment({
    questions: [
      makeQuestion({
        id: 'q-na1',
        type: 'multiple_choice',
        options: ['A', 'B', 'C', 'D'],
        correctAnswer: '',       // no correct answer
        correctOptionIndex: undefined,
      }),
      makeQuestion({ id: 'q-na2' }), // valid
    ],
  });
  const report = analyzeAssignment(assignment, { clock: FIXED_CLOCK });

  assert(
    report.findings.some(f => f.id === 'STRUCTURAL:MCQ_NO_CORRECT_ANSWER'),
    'MCQ_NO_CORRECT_ANSWER finding present'
  );
  const finding = report.findings.find(f => f.id === 'STRUCTURAL:MCQ_NO_CORRECT_ANSWER');
  assert(
    finding?.affectedQuestionIds?.includes('q-na1') ?? false,
    'q-na1 in affected IDs'
  );
}

// ── Test 9: Difficulty Progression (assignment level) ─────────────────────────
console.log('\n📋 Test 9: Difficulty Progression — Canonical Tier');
{
  const assignment = makeAssignment({
    questions: [makeQuestion({ id: 'q-d1' }), makeQuestion({ id: 'q-d2' })],
    difficulty: 'warm_up',
    estimatedDurationMinutes: 15,
  });
  const report = analyzeAssignment(assignment, { clock: FIXED_CLOCK });

  assert(
    report.dimensions.difficultyBalance.score >= 90,
    `warm_up canonical difficulty gives high score (got ${report.dimensions.difficultyBalance.score})`
  );
  assert(
    report.findings.some(f => f.id === 'DIFFICULTY:CANONICAL_DIFFICULTY_SET'),
    'CANONICAL_DIFFICULTY_SET finding present'
  );
}

// ── Test 10: Per-question difficulty jumps not available ──────────────────────
console.log('\n📋 Test 10: Per-question Difficulty Jumps — Graceful Handling');
{
  // GeneratedQuestion has no per-question difficulty field.
  // This test verifies graceful, honest handling.
  const assignment = makeAssignment({
    questions: [
      makeQuestion({ id: 'q-pq1' }),
      makeQuestion({ id: 'q-pq2' }),
      makeQuestion({ id: 'q-pq3' }),
    ],
    difficulty: 'boss',
  });
  const report = analyzeAssignment(assignment, { clock: FIXED_CLOCK });

  // Engine should produce an informational finding (not crash, not hallucinate)
  assert(
    report.findings.some(f => f.id === 'DIFFICULTY:PER_QUESTION_NOT_AVAILABLE'),
    'PER_QUESTION_NOT_AVAILABLE informational finding always emitted'
  );
  assert(
    report.findings.find(f => f.id === 'DIFFICULTY:PER_QUESTION_NOT_AVAILABLE')?.severity === 'info',
    'PER_QUESTION_NOT_AVAILABLE is info severity (not warning)'
  );
}

// ── Test 11: Missing Difficulty Metadata ──────────────────────────────────────
console.log('\n📋 Test 11: Missing Difficulty Metadata');
{
  const assignment = makeAssignment({
    questions: [makeQuestion({ id: 'q-nd1' })],
    difficulty: undefined,
    estimatedDurationMinutes: 10,
  });
  const report = analyzeAssignment(assignment, { clock: FIXED_CLOCK });

  assert(
    report.findings.some(f => f.id === 'DIFFICULTY:NO_DIFFICULTY_METADATA'),
    'NO_DIFFICULTY_METADATA finding present'
  );
  assert(
    report.dimensions.difficultyBalance.score === 50,
    `Score is 50 when no difficulty metadata (got ${report.dimensions.difficultyBalance.score})`
  );
}

// ── Test 12: Balanced Difficulty — Non-Canonical But Valid ────────────────────
console.log('\n📋 Test 12: Non-Canonical But Valid Difficulty String');
{
  const assignment = makeAssignment({
    questions: [makeQuestion({ id: 'q-nc1' })],
    difficulty: 'Advanced', // non-canonical but recognizable
  });
  const report = analyzeAssignment(assignment, { clock: FIXED_CLOCK });

  assert(
    report.dimensions.difficultyBalance.score >= 90,
    `"Advanced" maps to "hard" canonical tier, score >= 90 (got ${report.dimensions.difficultyBalance.score})`
  );
  assert(
    report.findings.some(f => f.id === 'DIFFICULTY:CANONICAL_DIFFICULTY_SET'),
    'CANONICAL_DIFFICULTY_SET finding for recognized "Advanced"'
  );
}

// ── Test 13: Duration Significantly Too Short ─────────────────────────────────
console.log('\n📋 Test 13: Duration Significantly Too Short (many questions, tiny target)');
{
  // 10 MCQ + 5 open-ended = 10 + 20 = 30 min estimated; target = 5 min (6× off)
  const questions = [
    ...Array.from({ length: 10 }, (_, i) => makeQuestion({ id: `q-ts-mcq${i}` })),
    ...Array.from({ length: 5 }, (_, i) =>
      makeQuestion({ id: `q-ts-oe${i}`, type: 'open_ended', questionText: 'Open question', options: [], correctAnswer: '' })
    ),
  ];
  const assignment = makeAssignment({
    questions,
    estimatedDurationMinutes: 5, // way too low
  });
  const report = analyzeAssignment(assignment, { clock: FIXED_CLOCK });

  assert(
    report.dimensions.timeFit.score < 60,
    `Very short target gives low time fit score (got ${report.dimensions.timeFit.score})`
  );
  assert(
    report.findings.some(f => f.id === 'TIME:SIGNIFICANT_MISMATCH'),
    'SIGNIFICANT_MISMATCH finding present for extreme underestimation'
  );
}

// ── Test 14: Duration Significantly Too Long ──────────────────────────────────
console.log('\n📋 Test 14: Duration Significantly Too Long (few questions, huge target)');
{
  const assignment = makeAssignment({
    questions: [makeQuestion({ id: 'q-tl1' })], // 1 MCQ = 1 min
    estimatedDurationMinutes: 60, // way too high
  });
  const report = analyzeAssignment(assignment, { clock: FIXED_CLOCK });

  assert(
    report.dimensions.timeFit.score < 60,
    `Very long target gives low time fit score (got ${report.dimensions.timeFit.score})`
  );
  assert(
    report.findings.some(f => f.severity === 'warning' || f.severity === 'suggestion'),
    'At least one warning/suggestion for extreme overestimation'
  );
}

// ── Test 15: Missing Estimated Duration ───────────────────────────────────────
console.log('\n📋 Test 15: Missing Estimated Duration');
{
  const assignment = makeAssignment({
    questions: [makeQuestion({ id: 'q-nd1' }), makeQuestion({ id: 'q-nd2' })],
    estimatedDurationMinutes: undefined,
  });
  const report = analyzeAssignment(assignment, { clock: FIXED_CLOCK });

  assert(
    report.dimensions.timeFit.score === 70,
    `No target duration → score of 70 (got ${report.dimensions.timeFit.score})`
  );
  assert(
    report.findings.some(f => f.id === 'TIME:NO_TARGET_DURATION'),
    'NO_TARGET_DURATION finding present'
  );
  assert(
    report.findings.find(f => f.id === 'TIME:NO_TARGET_DURATION')?.severity === 'info',
    'NO_TARGET_DURATION is info (not a penalty)'
  );
}

// ── Test 16: Scores Always Between 0 and 100 ─────────────────────────────────
console.log('\n📋 Test 16: All Scores Bounded [0, 100]');
{
  const scenarios: unknown[] = [
    null,
    undefined,
    {},
    { questions: [] },
    { questions: null },
    { id: 'asg-x', questions: [makeQuestion()] },
    makeAssignment({ questions: [] }),
    makeAssignment({ questions: Array.from({ length: 30 }, (_, i) => makeQuestion({ id: `q-s${i}` })) }),
  ];

  for (const scenario of scenarios) {
    const report = analyzeAssignment(scenario, { clock: FIXED_CLOCK });
    assertRange(report.overallScore, 0, 100, `overallScore for scenario`);
    assertRange(report.dimensions.structuralQuality.score, 0, 100, `structural score`);
    assertRange(report.dimensions.variety.score, 0, 100, `variety score`);
    assertRange(report.dimensions.difficultyBalance.score, 0, 100, `difficulty score`);
    assertRange(report.dimensions.timeFit.score, 0, 100, `timeFit score`);
  }
}

// ── Test 17: Overall Score Deterministic ──────────────────────────────────────
console.log('\n📋 Test 17: Overall Score Deterministic (same input → same score)');
{
  const assignment = makeAssignment({
    id: 'asg-det-1',
    questions: [
      makeQuestion({ id: 'q-det1', type: 'multiple_choice' }),
      makeQuestion({ id: 'q-det2', type: 'short_answer', questionText: 'Q2', options: [], correctAnswer: 'ans' }),
    ],
    difficulty: 'challenge',
    estimatedDurationMinutes: 20,
  });

  const report1 = analyzeAssignment(assignment, { clock: FIXED_CLOCK });
  const report2 = analyzeAssignment(assignment, { clock: FIXED_CLOCK });

  assert(report1.overallScore === report2.overallScore, 'Overall score is identical on repeated calls');
  assert(report1.dimensions.structuralQuality.score === report2.dimensions.structuralQuality.score, 'Structural score deterministic');
  assert(report1.dimensions.variety.score === report2.dimensions.variety.score, 'Variety score deterministic');
  assert(report1.dimensions.difficultyBalance.score === report2.dimensions.difficultyBalance.score, 'Difficulty score deterministic');
  assert(report1.dimensions.timeFit.score === report2.dimensions.timeFit.score, 'Time score deterministic');
  assert(report1.generatedAt === report2.generatedAt, 'generatedAt deterministic with fixed clock');
}

// ── Test 18: Stable Finding Ordering ─────────────────────────────────────────
console.log('\n📋 Test 18: Stable Finding Ordering');
{
  const assignment = makeAssignment({
    questions: [
      makeQuestion({ id: 'q-fo1', questionText: '' }),    // triggers STRUCTURAL warning
      makeQuestion({ id: 'q-fo2' }),
      makeQuestion({ id: 'q-fo3' }),
      makeQuestion({ id: 'q-fo4' }),
      makeQuestion({ id: 'q-fo5' }),
      makeQuestion({ id: 'q-fo6' }),
    ],
    difficulty: undefined,
    estimatedDurationMinutes: undefined,
  });

  const report1 = analyzeAssignment(assignment, { clock: FIXED_CLOCK });
  const report2 = analyzeAssignment(assignment, { clock: FIXED_CLOCK });

  const ids1 = report1.findings.map(f => f.id).join(',');
  const ids2 = report2.findings.map(f => f.id).join(',');

  assert(ids1 === ids2, 'Finding order is identical on repeated calls');

  // Verify findings are sorted: warnings before suggestions before info
  const severities = report1.findings.map(f => f.severity);
  let validOrder = true;
  const severityRank: Record<string, number> = { warning: 0, suggestion: 1, info: 2 };
  for (let i = 1; i < severities.length; i++) {
    if (severityRank[severities[i]] < severityRank[severities[i - 1]]) {
      validOrder = false;
      break;
    }
  }
  assert(validOrder, 'Findings are ordered: warning → suggestion → info');
}

// ── Test 19: Assignment Immutability ─────────────────────────────────────────
console.log('\n📋 Test 19: Assignment Object Immutability');
{
  const assignment = makeAssignment({
    id: 'asg-immutable-1',
    title: 'Original Title',
    questions: [
      makeQuestion({ id: 'q-im1' }),
      makeQuestion({ id: 'q-im2' }),
    ],
    difficulty: 'challenge',
    estimatedDurationMinutes: 10,
  });

  const snapshotBefore = JSON.stringify(assignment);
  analyzeAssignment(assignment, { clock: FIXED_CLOCK });
  analyzeAssignment(assignment, { clock: FIXED_CLOCK });
  const snapshotAfter = JSON.stringify(assignment);

  assert(snapshotBefore === snapshotAfter, 'Assignment object is NOT mutated by analyzeAssignment');
}

// ── Test 20: Question Immutability ───────────────────────────────────────────
console.log('\n📋 Test 20: Question Objects Immutability');
{
  const q1 = makeQuestion({ id: 'q-qim1' });
  const q2 = makeQuestion({ id: 'q-qim2' });
  const questions = [q1, q2];

  const assignment = makeAssignment({ questions });

  const q1Before = JSON.stringify(q1);
  const q2Before = JSON.stringify(q2);

  analyzeAssignment(assignment, { clock: FIXED_CLOCK });

  assert(JSON.stringify(q1) === q1Before, 'Question q1 is NOT mutated');
  assert(JSON.stringify(q2) === q2Before, 'Question q2 is NOT mutated');
}

// ── Test 21: Options Array Immutability ──────────────────────────────────────
console.log('\n📋 Test 21: Options Arrays Immutability');
{
  const originalOptions = ['Option A', 'Option B', 'Option C', 'Option D'];
  const question = makeQuestion({ id: 'q-opt-imm', options: originalOptions });
  const assignment = makeAssignment({ questions: [question] });

  const optionsBefore = [...originalOptions];
  analyzeAssignment(assignment, { clock: FIXED_CLOCK });

  assert(
    originalOptions.length === optionsBefore.length &&
    originalOptions.every((o, i) => o === optionsBefore[i]),
    'Options array is NOT mutated by analyzeAssignment'
  );
}

// ── Test 22: Existing Question IDs Preserved ──────────────────────────────────
console.log('\n📋 Test 22: Existing Question IDs Preserved in Report');
{
  const stableId1 = 'stable-id-alpha-001';
  const stableId2 = 'stable-id-beta-002';
  const assignment = makeAssignment({
    questions: [
      makeQuestion({ id: stableId1, questionText: '' }),  // triggers affected IDs
      makeQuestion({ id: stableId2 }),
    ],
  });
  const report = analyzeAssignment(assignment, { clock: FIXED_CLOCK });

  // The missing text finding should reference the exact original ID
  const missingTextFinding = report.findings.find(f => f.id === 'STRUCTURAL:MISSING_QUESTION_TEXT');
  assert(
    missingTextFinding?.affectedQuestionIds?.includes(stableId1) ?? false,
    `Original ID "${stableId1}" preserved in affectedQuestionIds`
  );
  assert(
    !(missingTextFinding?.affectedQuestionIds?.includes(stableId2) ?? false),
    `"${stableId2}" correctly NOT in missing text finding`
  );
}

// ── Test 23: Malformed Input Does Not Crash ───────────────────────────────────
console.log('\n📋 Test 23: Malformed Input Does Not Crash');
{
  const malformedInputs: unknown[] = [
    null,
    undefined,
    0,
    false,
    'string input',
    [],
    { questions: 'not an array' },
    { questions: [null, undefined, 42, 'string', { /* no id */ type: 'multiple_choice' }] },
    { id: null, questions: [{ id: '', questionText: null }] },
    { questions: [{ id: 'q1', type: null, options: null, correctOptionIndex: 'bad' }] },
    { questions: [{ id: 'q2', questionText: {}, options: {} }] },
    Symbol('bad'),
    () => {},
  ];

  let allSafe = true;
  for (const input of malformedInputs) {
    try {
      const report = analyzeAssignment(input as unknown, { clock: FIXED_CLOCK });
      assertRange(report.overallScore, 0, 100, `Malformed input score`);
    } catch (e) {
      console.error(`  ❌ CRASHED on input: ${String(input)}: ${e}`);
      failed++;
      allSafe = false;
    }
  }
  if (allSafe) {
    console.log('  ✓ All malformed inputs handled without crash');
    passed++;
  }
}

// ── Test 24: Repeated Analysis Produces Equivalent Results ────────────────────
console.log('\n📋 Test 24: Repeated Analysis Produces Equivalent Results (fixed clock)');
{
  const assignment = makeAssignment({
    id: 'asg-repeat-1',
    questions: [
      makeQuestion({ id: 'q-r1', type: 'multiple_choice' }),
      makeQuestion({ id: 'q-r2', type: 'open_ended', questionText: 'Essay question.', options: [], correctAnswer: '' }),
    ],
    difficulty: 'boss',
    estimatedDurationMinutes: 25,
  });

  const reports: AssignmentIntelligenceReport[] = [];
  for (let i = 0; i < 5; i++) {
    reports.push(analyzeAssignment(assignment, { clock: FIXED_CLOCK }));
  }

  const baseJson = JSON.stringify({ ...reports[0], generatedAt: 'FIXED' });
  let allEquivalent = true;
  for (let i = 1; i < reports.length; i++) {
    const compJson = JSON.stringify({ ...reports[i], generatedAt: 'FIXED' });
    if (baseJson !== compJson) {
      allEquivalent = false;
      break;
    }
  }
  assert(allEquivalent, 'All 5 repeated analyses are equivalent (fixed clock)');
  assert(
    reports.every(r => r.generatedAt === FIXED_CLOCK()),
    'generatedAt is deterministic with fixed clock'
  );
}

// ── Test 25: SCORE_WEIGHTS Sum to 1.0 ────────────────────────────────────────
console.log('\n📋 Test 25: SCORE_WEIGHTS Sum to 1.0');
{
  const sum = Object.values(SCORE_WEIGHTS).reduce((a, b) => a + b, 0);
  // Use approximate comparison due to floating-point arithmetic
  assert(
    Math.abs(sum - 1.0) < 0.0001,
    `SCORE_WEIGHTS sum to 1.0 (got ${sum})`
  );

  // Verify all individual weights
  assert(SCORE_WEIGHTS.structuralQuality === 0.35, 'structuralQuality weight = 0.35');
  assert(SCORE_WEIGHTS.variety === 0.20, 'variety weight = 0.20');
  assert(SCORE_WEIGHTS.difficultyBalance === 0.20, 'difficultyBalance weight = 0.20');
  assert(SCORE_WEIGHTS.timeFit === 0.25, 'timeFit weight = 0.25');
}

// ── Test 26: All Dimension Scores Are Clamped ─────────────────────────────────
console.log('\n📋 Test 26: All Dimension Scores Clamped Within [0, 100]');
{
  // Worst-case: everything wrong
  const assignment = makeAssignment({
    questions: Array.from({ length: 20 }, (_, i) => ({
      id: `q-worst-${i}`,
      questionText: '',          // missing text
      type: 'multiple_choice',
      options: ['A', 'A', 'A'],  // all duplicates + single unique
      correctAnswer: '',          // no answer
      correctOptionIndex: undefined,
      rubricCriteria: '',         // no rubric
    })),
    difficulty: undefined,
    estimatedDurationMinutes: 1, // too short for 20 questions
  });

  const report = analyzeAssignment(assignment, { clock: FIXED_CLOCK });

  assertRange(report.overallScore, 0, 100, 'Overall score (worst case)');
  assertRange(report.dimensions.structuralQuality.score, 0, 100, 'Structural score (worst case)');
  assertRange(report.dimensions.variety.score, 0, 100, 'Variety score (worst case)');
  assertRange(report.dimensions.difficultyBalance.score, 0, 100, 'Difficulty score (worst case)');
  assertRange(report.dimensions.timeFit.score, 0, 100, 'Time score (worst case)');
}

// ── Test 27: Finding ID Format Is Stable ─────────────────────────────────────
console.log('\n📋 Test 27: Finding ID Format Is Stable');
{
  const assignment = makeAssignment({
    questions: [makeQuestion({ id: 'q-fid1', questionText: '' })],
    difficulty: undefined,
    estimatedDurationMinutes: undefined,
  });
  const report = analyzeAssignment(assignment, { clock: FIXED_CLOCK });

  for (const finding of report.findings) {
    const parts = finding.id.split(':');
    assert(
      parts.length === 2 && parts[0].length > 0 && parts[1].length > 0,
      `Finding ID "${finding.id}" has format "ANALYZER:KEY"`
    );
    assert(
      ['STRUCTURAL', 'VARIETY', 'DIFFICULTY', 'TIME'].includes(parts[0]),
      `Finding ID "${finding.id}" has valid analyzer prefix`
    );
  }
}

// ── Test 28: Report Version Field Present ─────────────────────────────────────
console.log('\n📋 Test 28: Report Version Field Present');
{
  const report = analyzeAssignment(makeAssignment({ questions: [makeQuestion({ id: 'q-ver1' })] }), { clock: FIXED_CLOCK });
  assert(typeof report.version === 'string' && report.version.length > 0, 'version field is present and non-empty');
  assert(report.version === ENGINE_VERSION, 'version matches ENGINE_VERSION export');
}

// ── Test 29: Report assignmentId Matches Input ────────────────────────────────
console.log('\n📋 Test 29: Report assignmentId Matches Input ID');
{
  const assignment = makeAssignment({ id: 'custom-asg-id-xyz', questions: [] });
  const report = analyzeAssignment(assignment, { clock: FIXED_CLOCK });
  assert(report.assignmentId === 'custom-asg-id-xyz', 'assignmentId in report matches input id');

  // Test with no id
  const noIdAssignment = makeAssignment({ questions: [] });
  delete (noIdAssignment as Record<string, unknown>)['id'];
  const noIdReport = analyzeAssignment(noIdAssignment, { clock: FIXED_CLOCK });
  assert(noIdReport.assignmentId === undefined, 'assignmentId is undefined when input has no id');
}

// ── Test 30: MCQ with No Options ──────────────────────────────────────────────
console.log('\n📋 Test 30: MCQ with No Options — Structural Warning');
{
  const assignment = makeAssignment({
    questions: [
      makeQuestion({ id: 'q-nopt1', type: 'multiple_choice', options: [], correctAnswer: '' }),
      makeQuestion({ id: 'q-nopt2' }), // valid
    ],
    estimatedDurationMinutes: 5,
  });
  const report = analyzeAssignment(assignment, { clock: FIXED_CLOCK });

  assert(
    report.findings.some(f => f.id === 'STRUCTURAL:MCQ_NO_OPTIONS'),
    'MCQ_NO_OPTIONS finding present'
  );
  assert(
    report.findings.find(f => f.id === 'STRUCTURAL:MCQ_NO_OPTIONS')?.severity === 'warning',
    'MCQ_NO_OPTIONS is a warning severity'
  );
  assert(
    report.dimensions.structuralQuality.score < 100,
    'Structural score reduced by MCQ with no options'
  );
}

// ── Test: Short Answer time estimation ───────────────────────────────────────
console.log('\n📋 Bonus Test: Short Answer Questions Use 2-Minute Heuristic');
{
  // 5 short_answer = 10 min estimated; target = 10 min = exact fit
  const questions = Array.from({ length: 5 }, (_, i) =>
    makeQuestion({ id: `q-sa-${i}`, type: 'short_answer', questionText: `SA question ${i}`, options: [], correctAnswer: 'ans' })
  );
  const assignment = makeAssignment({ questions, estimatedDurationMinutes: 10 });
  const report = analyzeAssignment(assignment, { clock: FIXED_CLOCK });

  assert(
    report.dimensions.timeFit.score >= 90,
    `Exact fit (10 min estimated vs 10 min target) gives high score (got ${report.dimensions.timeFit.score})`
  );
}

// ── Test: Open-Ended time estimation ─────────────────────────────────────────
console.log('\n📋 Bonus Test: Open-Ended Questions Use 4-Minute Heuristic');
{
  // 3 open_ended = 12 min estimated; target = 12 min = exact fit
  const questions = Array.from({ length: 3 }, (_, i) =>
    makeQuestion({ id: `q-oe-${i}`, type: 'open_ended', questionText: `Essay ${i}`, options: [], correctAnswer: '' })
  );
  const assignment = makeAssignment({ questions, estimatedDurationMinutes: 12 });
  const report = analyzeAssignment(assignment, { clock: FIXED_CLOCK });

  assert(
    report.dimensions.timeFit.score >= 90,
    `Exact fit (12 min) gives high time score (got ${report.dimensions.timeFit.score})`
  );
}

// ── Test: Non-canonical difficulty string ─────────────────────────────────────
console.log('\n📋 Bonus Test: Non-Canonical Difficulty String');
{
  const assignment = makeAssignment({
    questions: [makeQuestion({ id: 'q-ncd1' })],
    difficulty: 'bespoke_custom_level', // not in any mapping
  });
  const report = analyzeAssignment(assignment, { clock: FIXED_CLOCK });

  assert(
    report.dimensions.difficultyBalance.score === 75,
    `Non-canonical difficulty gives score of 75 (got ${report.dimensions.difficultyBalance.score})`
  );
  assert(
    report.findings.some(f => f.id === 'DIFFICULTY:NON_CANONICAL_DIFFICULTY'),
    'NON_CANONICAL_DIFFICULTY finding present'
  );
}

// ── Summary ───────────────────────────────────────────────────────────────────
console.log('\n═══════════════════════════════════════════════════════════');
console.log('📊 INTELLIGENCE ENGINE TEST SUMMARY');
console.log('═══════════════════════════════════════════════════════════');
console.log(`  ✅ Passed : ${passed}`);
console.log(`  ❌ Failed : ${failed}`);
console.log(`  📋 Total  : ${passed + failed}`);
console.log('═══════════════════════════════════════════════════════════\n');

if (failed > 0) {
  process.exit(1);
} else {
  console.log('🎉 All intelligence engine tests passed!\n');
}

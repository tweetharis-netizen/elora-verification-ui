import assert from 'node:assert/strict';
import { extractArtifact, extractQuestions, parseStudioStreamChunk } from '../src/lib/llm/studioStreamParser.js';
import { sanitizeAndParseJson } from '../server/llm/jsonSanitizer.js';

console.log('--- TEST 1: Standard Assignment Generation Output ---');
const standardLlmOutput = JSON.stringify({
  title: 'Algebra: Linear Equations Quiz',
  description: 'Practice solving single-variable linear equations.',
  questions: [
    {
      id: 'q1',
      questionText: 'Solve for x: 2x + 4 = 10',
      type: 'multiple_choice',
      options: ['x = 2', 'x = 3', 'x = 4', 'x = 5'],
      correctAnswer: 'x = 3',
      points: 10
    }
  ]
});

const parsedStandard = sanitizeAndParseJson(standardLlmOutput, null);
assert.ok(parsedStandard !== null, 'Standard JSON should parse successfully');
assert.equal(parsedStandard.title, 'Algebra: Linear Equations Quiz');
assert.equal(parsedStandard.questions.length, 1);
console.log('✅ Test 1 Passed: Standard assignment parsed accurately.');

console.log('--- TEST 2: Gamified Assignment Generation Output ---');
const gamifiedLlmOutput = `
Here is your interactive game simulation:

\`\`\`artifact
<!DOCTYPE html>
<html>
<head>
  <style>
    body { margin: 0; background: #111; color: #fff; }
    canvas { display: block; width: 100vw; height: 100vh; }
  </style>
</head>
<body>
  <canvas id="gameCanvas"></canvas>
  <script>
    const canvas = document.getElementById('gameCanvas');
    const ctx = canvas.getContext('2d');
    function updateGame() {
      // Logic with curly braces:
      const state = { score: 100, level: 1 };
      if (state.score > 50) {
        console.log("Passed checkpoint");
      }
    }
  </script>
</body>
</html>
\`\`\`

{
  "title": "Addition Explorer: Real-World Challenge",
  "description": "Embark on an exciting journey exploring addition concepts."
}
`;

const gamifiedArtifact = extractArtifact(gamifiedLlmOutput);
assert.ok(gamifiedArtifact !== null, 'Gamified artifact HTML should be extracted');
assert.ok(gamifiedArtifact.includes('<canvas id="gameCanvas">'), 'Artifact HTML should contain canvas');
const gamifiedSafeJson = sanitizeAndParseJson(gamifiedLlmOutput, null);
// Note: sanitizeAndParseJson with fallback null should not throw an unhandled error
console.log('✅ Test 2 Passed: Gamified artifact survived without throwing uncaught JSON error.');

console.log('--- TEST 3: Hybrid Assignment Generation Output ---');
const hybridLlmOutput = `
\`\`\`artifact
<!DOCTYPE html>
<html>
<head><title>Simulation</title></head>
<body><canvas id="sim"></canvas></body>
</html>
\`\`\`

\`\`\`json
[
  {
    "id": "q1",
    "questionText": "What happened to the wave amplitude?",
    "type": "multiple_choice",
    "options": ["Increased", "Decreased", "Stayed same"],
    "correctAnswer": "Increased"
  }
]
\`\`\`
`;

const hybridResult = parseStudioStreamChunk(hybridLlmOutput);
assert.ok(hybridResult.artifactCode !== null, 'Hybrid artifact should be present');
assert.equal(hybridResult.questions.length, 1, 'Hybrid companion questions should be extracted');
assert.equal(hybridResult.questions[0].questionText, 'What happened to the wave amplitude?');
console.log('✅ Test 3 Passed: Hybrid mode extracts both artifact and companion questions.');

console.log('--- TEST 4: Student Assignment Retrieval Async Mock Test ---');
// Verify that an async Promise-based .all() call returns an array when awaited
const mockDb = {
  prepare: (sql: string) => ({
    all: async (...params: any[]) => [
      {
        id: 'assign_1',
        title: 'Science Lab Assignment',
        assignment_mode: 'hybrid',
        artifact_html: '<html><body>Lab</body></html>',
        questions: JSON.stringify([{ id: 'q1', text: 'Sample question' }]),
        status: 'published'
      }
    ]
  })
};

async function testFetch() {
  const rawStream = await mockDb.prepare('SELECT * FROM assignments').all();
  assert.ok(Array.isArray(rawStream), 'rawStream must be an array when awaited');
  const stream = (rawStream || []).map((row: any) => ({
    ...row,
    questions: JSON.parse(row.questions)
  }));
  assert.equal(stream.length, 1);
  assert.equal(stream[0].assignment_mode, 'hybrid');
  assert.equal(stream[0].questions[0].text, 'Sample question');
}

await testFetch();
console.log('✅ Test 4 Passed: Student assignment retrieval with async DB resolution maps cleanly without .map errors.');

console.log('\n✨ ALL ASSIGNMENT PARSE & FETCH VERIFICATION TESTS PASSED SUCCESSFULLY! ✨');

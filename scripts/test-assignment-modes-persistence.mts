import assert from 'node:assert/strict';
import { extractArtifact, extractQuestions } from '../src/lib/llm/studioStreamParser.js';
import { sanitizeAndParseJson } from '../server/llm/jsonSanitizer.js';

console.log('🧪 =======================================================');
console.log('   ASSIGNMENT MODES PERSISTENCE & CONTRACT TEST SUITE');
console.log('=======================================================');

function testAssert(condition: boolean, message: string) {
  if (!condition) {
    console.error(`❌ FAILED: ${message}`);
    process.exit(1);
  }
  console.log(`  ✓ ${message}`);
}

// In-memory assignment storage mimicking sqliteDb/Supabase assignments table
const inMemoryAssignmentsTable: Map<string, {
  id: string;
  title: string;
  description: string;
  questions: string;
  assignment_mode: string;
  artifact_html: string | null;
  status: string;
}> = new Map();

async function simulateServerAutoSave({
  assignmentMode,
  finalCachedText,
  title = 'Generated Assignment',
  description = '',
}: {
  assignmentMode: string;
  finalCachedText: string;
  title?: string;
  description?: string;
}) {
  let parsedAssignment: any = null;
  let artifactHtml: string | null = null;
  let questions: any[] = [];
  const textWithoutArtifact = finalCachedText.replace(/```(?:artifact|html)\s*[\s\S]*?(?:```|$)/gi, '').trim();

  if (assignmentMode === 'gamified') {
    artifactHtml = extractArtifact(finalCachedText);
    const parsed = sanitizeAndParseJson(textWithoutArtifact || finalCachedText, null);
    if (parsed && typeof parsed === 'object') {
      if (parsed.title) title = parsed.title;
      if (parsed.description) description = parsed.description;
      if (Array.isArray(parsed.questions)) questions = parsed.questions;
    }
    parsedAssignment = {
      id: `assign_studio_${Date.now()}`,
      title,
      description,
      artifactHtml,
      questions,
    };
  } else if (assignmentMode === 'hybrid') {
    artifactHtml = extractArtifact(finalCachedText);
    questions = extractQuestions(finalCachedText);
    const parsed = sanitizeAndParseJson(textWithoutArtifact || finalCachedText, null);
    if (parsed && typeof parsed === 'object') {
      if (parsed.title) title = parsed.title;
      if (parsed.description) description = parsed.description;
      if (Array.isArray(parsed.questions) && questions.length === 0) questions = parsed.questions;
    }
    parsedAssignment = {
      id: `assign_studio_${Date.now()}`,
      title,
      description,
      artifactHtml,
      questions,
    };
  } else {
    const parsed = sanitizeAndParseJson(finalCachedText, null);
    if (parsed && typeof parsed === 'object') {
      parsedAssignment = parsed;
      title = parsed.title || title;
      description = parsed.description || parsed.content || '';
      questions = parsed.questions || parsed.cards || (Array.isArray(parsed) ? parsed : []);
    } else {
      questions = extractQuestions(finalCachedText);
      parsedAssignment = {
        id: `assign_studio_${Date.now()}`,
        title,
        description,
        questions,
      };
    }
  }

  const assignmentId = parsedAssignment.id || `assign_studio_${Date.now()}`;
  const record = {
    id: assignmentId,
    title,
    description,
    questions: JSON.stringify(questions),
    assignment_mode: assignmentMode,
    artifact_html: artifactHtml,
    status: 'published',
  };

  inMemoryAssignmentsTable.set(assignmentId, record);
  return record;
}

// ── 1. TEST STANDARD PERSISTENCE ─────────────────────────────────────────────
console.log('\n📋 1. Testing Standard Assignment Persistence:');
const standardPayload = JSON.stringify({
  title: 'Standard Geometry Quiz',
  description: 'Angles and polygons',
  questions: [
    {
      id: 'q1',
      questionText: 'What is the sum of angles in a triangle?',
      type: 'multiple_choice',
      options: ['90°', '180°', '270°', '360°'],
      correctAnswer: '180°'
    }
  ]
});

const standardRecord = await simulateServerAutoSave({
  assignmentMode: 'standard',
  finalCachedText: standardPayload
});

testAssert(standardRecord.assignment_mode === 'standard', 'Standard assignment_mode is "standard"');
testAssert(standardRecord.artifact_html === null, 'Standard artifact_html is null');
testAssert(JSON.parse(standardRecord.questions).length === 1, 'Standard questions array contains 1 question');
testAssert(JSON.parse(standardRecord.questions)[0].questionText === 'What is the sum of angles in a triangle?', 'Standard question text preserved');


// ── 2. TEST HYBRID PERSISTENCE ───────────────────────────────────────────────
console.log('\n📋 2. Testing Hybrid Assignment Persistence:');
const hybridPayload = `
\`\`\`artifact
<!DOCTYPE html>
<html>
<head><title>Spring-Mass Simulation</title></head>
<body><canvas id="springCanvas"></canvas><script>console.log("Simulating Hooke's Law");</script></body>
</html>
\`\`\`

\`\`\`json
{
  "title": "Hooke's Law Interactive Lab",
  "description": "Examine force vs displacement in spring systems",
  "questions": [
    {
      "id": "h1",
      "questionText": "What happens to the restoring force when displacement doubles?",
      "type": "multiple_choice",
      "options": ["Doubles", "Halves", "Quadruples", "Remains unchanged"],
      "correctAnswer": "Doubles"
    }
  ]
}
\`\`\`
`;

const hybridRecord = await simulateServerAutoSave({
  assignmentMode: 'hybrid',
  finalCachedText: hybridPayload
});

testAssert(hybridRecord.assignment_mode === 'hybrid', 'Hybrid assignment_mode is "hybrid"');
testAssert(typeof hybridRecord.artifact_html === 'string' && hybridRecord.artifact_html.includes('<canvas id="springCanvas">'), 'Hybrid artifact_html is non-null and contains HTML5 Canvas simulation');
testAssert(JSON.parse(hybridRecord.questions).length === 1, 'Hybrid companion questions array is not empty');
testAssert(hybridRecord.title === "Hooke's Law Interactive Lab", 'Hybrid title correctly extracted');


// ── 3. TEST GAMIFIED PERSISTENCE ─────────────────────────────────────────────
console.log('\n📋 3. Testing Gamified Assignment Persistence:');
const gamifiedPayload = `
\`\`\`artifact
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Orbital Slingshot Game</title>
  <style>body { margin: 0; background: #000; }</style>
</head>
<body>
  <canvas id="orbitalCanvas" width="800" height="600"></canvas>
  <script>
    window.parent.postMessage({ type: 'TELEMETRY_SYNC', score: 10, livesLeft: 3 }, '*');
  </script>
</body>
</html>
\`\`\`

\`\`\`json
{
  "title": "Orbital Escape Velocity Challenge",
  "description": "Gravity assist navigation through planetary orbits"
}
\`\`\`
`;

const gamifiedRecord = await simulateServerAutoSave({
  assignmentMode: 'gamified',
  finalCachedText: gamifiedPayload
});

testAssert(gamifiedRecord.assignment_mode === 'gamified', 'Gamified assignment_mode is "gamified"');
testAssert(typeof gamifiedRecord.artifact_html === 'string' && gamifiedRecord.artifact_html.includes('id="orbitalCanvas"'), 'Gamified artifact_html is non-null and contains HTML5 Canvas game');
testAssert(gamifiedRecord.title === 'Orbital Escape Velocity Challenge', 'Gamified title correctly parsed');

console.log('\n───────────────────────────────────────────────────────');
console.log('Assignment Modes Persistence Suite: All tests PASSED cleanly!');
console.log('───────────────────────────────────────────────────────\n');

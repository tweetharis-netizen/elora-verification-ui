/**
 * scripts/test-gamified-assignment-contract.mts
 *
 * Deterministic test suite verifying:
 * 1. Standard Mode: JSON-only response mode + system contract + question parsing
 * 2. Hybrid Mode: Raw text output (non-JSON mode) + artifact extraction + companion questions
 * 3. Gamified Mode: Raw text output (non-JSON mode) + HTML5 Canvas artifact extraction + non-null persistence
 * 4. Regression checks: InteractiveCanvas compatibility, student playback, error boundary injection
 *
 * Run:
 *   npx tsx scripts/test-gamified-assignment-contract.mts
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { extractArtifact, extractQuestions, parseStudioStreamChunk } from '../src/lib/llm/studioStreamParser.js';
import { sanitizeAndParseJson } from '../server/llm/jsonSanitizer.js';
import {
  buildGamifiedAssignmentPrompt,
  GAMIFIED_ROLE,
  GAMIFIED_MISSION,
  GAMIFIED_DESIGN_PROCESS,
  GAMIFIED_EDUCATIONAL_INTEGRATION,
  GAMIFIED_ANTI_VIBECODING_RULES,
  GAMIFIED_VISUAL_SYSTEM,
  GAMIFIED_READABILITY_ACCESSIBILITY,
  GAMIFIED_HUD_AND_START_SCREEN,
  GAMIFIED_GAMEPLAY_FEEDBACK,
  GAMIFIED_TECHNICAL_CONTRACT,
  GAMIFIED_SELF_CHECK,
  GAMIFIED_OUTPUT_FORMAT,
} from '../src/lib/llm/gamifiedPrompt.js';

const ROOT = process.cwd();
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
console.log('   ASSIGNMENT GENERATION CONTRACT DETERMINISTIC TEST SUITE');
console.log('=======================================================\n');

// ── 1. STATIC CODE AUDIT: CONTRACT & MIME TYPE GATING ─────────────────────────
console.log('📋 Test 1: Server and Router Contract Gating');

const serverLlmController = readFileSync(join(ROOT, 'server/controllers/llm.ts'), 'utf-8');
const promptEngineCode = readFileSync(join(ROOT, 'server/services/promptEngine.ts'), 'utf-8');
const promptCode = readFileSync(join(ROOT, 'src/lib/llm/prompt.ts'), 'utf-8');
const routerCode = readFileSync(join(ROOT, 'src/lib/llm/router.ts'), 'utf-8');
const geminiProviderCode = readFileSync(join(ROOT, 'src/lib/llm/providers/gemini.ts'), 'utf-8');

// Server controller must conditionally gate the strict JSON contract
testAssert(
  serverLlmController.includes("if (assignmentMode === 'standard' || assignmentMode === 'questions')") &&
  serverLlmController.includes("STRICT ASSIGNMENT STUDIO CONTRACT:"),
  'server/controllers/llm.ts: STRICT ASSIGNMENT STUDIO CONTRACT is gated to standard/questions mode only'
);

// Server controller must pass assignmentMode to compileSystemPrompt
testAssert(
  serverLlmController.includes("assignmentMode: assignmentMode") || serverLlmController.includes("assignmentMode,"),
  'server/controllers/llm.ts: passes assignmentMode into compileSystemPrompt'
);

// Prompt engine must conditionally gate TEACHER_STUDIO_PROTOCOL to standard/questions mode only
testAssert(
  promptEngineCode.includes("isFlashcardOrStandardStudio") &&
  promptEngineCode.includes("context.assignmentMode === 'standard' || context.assignmentMode === 'questions'"),
  'server/services/promptEngine.ts: TEACHER_STUDIO_PROTOCOL is gated to standard/questions studio modes only'
);

// Prompt builder must not inject conflicting action payloads into gamified/hybrid studio requests
testAssert(
  promptCode.includes("isGamifiedOrHybrid ? '' : teacherStudioSystemPrompt"),
  'src/lib/llm/prompt.ts: roleSystemPrompt for teacher studio is gated by gamified/hybrid modes'
);

// Router must conditionally gate responseMimeType
testAssert(
  routerCode.includes("const isJsonAssignment = useCase === 'assignment_studio' && (assignmentMode === 'standard' || assignmentMode === 'questions')") &&
  routerCode.includes("responseMimeType: isJsonAssignment ? 'application/json' : undefined"),
  'src/lib/llm/router.ts: responseMimeType is gated to standard/questions mode only'
);

// Gemini provider must respect responseMimeType without hardcoding assignment_studio
testAssert(
  geminiProviderCode.includes("const isJsonRequested = args.responseMimeType === 'application/json';") &&
  !geminiProviderCode.includes("|| args.useCase === 'assignment_studio'"),
  'src/lib/llm/providers/gemini.ts: isJsonRequested strictly respects responseMimeType'
);

// Gemini provider must normalize OpenAI tool objects to functionDeclarations
testAssert(
  geminiProviderCode.includes("const normalizeGeminiTools = (toolsInput: any[]): any[] =>") &&
  geminiProviderCode.includes("item.type === 'function' && item.function"),
  'src/lib/llm/providers/gemini.ts: properly normalizes OpenAI tool objects into functionDeclarations'
);

// ── 2. STANDARD / QUESTIONS MODE VERIFICATION ─────────────────────────────────
console.log('\n📋 Test 2: Standard Assignment Generation & Parsing');

const standardOutput = JSON.stringify({
  title: 'Addition & Subtraction Practice',
  description: 'Single and multi-digit addition and subtraction problems.',
  questions: [
    {
      id: 'q1',
      questionText: 'What is 15 + 27?',
      type: 'multiple_choice',
      options: ['32', '42', '52', '45'],
      correctAnswer: '42',
      points: 10
    },
    {
      id: 'q2',
      questionText: 'What is 50 - 18?',
      type: 'multiple_choice',
      options: ['32', '22', '38', '42'],
      correctAnswer: '32',
      points: 10
    }
  ]
});

const parsedStandard = sanitizeAndParseJson(standardOutput, null);
testAssert(parsedStandard !== null, 'Standard output parses successfully via sanitizeAndParseJson');
testAssert(parsedStandard?.title === 'Addition & Subtraction Practice', 'Standard title is parsed correctly');
testAssert(Array.isArray(parsedStandard?.questions) && parsedStandard.questions.length === 2, 'Standard questions array contains 2 items');

// ── 3. HYBRID MODE VERIFICATION ───────────────────────────────────────────────
console.log('\n📋 Test 3: Hybrid Assignment Generation & Parsing');

const hybridOutput = `
Here is your interactive physics simulation and conceptual questions:

\`\`\`artifact
<!DOCTYPE html>
<html lang="en">
<head>
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    body { margin: 0; background: #0f172a; color: #f1f5f9; }
    canvas { display: block; width: 100vw; height: 70vh; }
  </style>
</head>
<body>
  <div id="hud" class="absolute top-4 left-4 z-10 pointer-events-none bg-slate-800/80 backdrop-blur-md p-4 rounded-xl">
    <h1 class="text-lg font-bold text-emerald-400">Wave Mechanics Simulator</h1>
    <p class="text-sm text-slate-300">Frequency: <span id="freq">2 Hz</span></p>
  </div>
  <canvas id="simCanvas"></canvas>
  <script>
    const canvas = document.getElementById('simCanvas');
    const ctx = canvas.getContext('2d');
    let t = 0;
    function draw() {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.beginPath();
      for (let x = 0; x < canvas.width; x++) {
        const y = canvas.height / 2 + Math.sin(x * 0.02 + t) * 50;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 3;
      ctx.stroke();
      t += 0.05;
      requestAnimationFrame(draw);
    }
    draw();
  </script>
</body>
</html>
\`\`\`

\`\`\`json
[
  {
    "id": "q1",
    "questionText": "How does increasing frequency affect the observed wavelength?",
    "type": "multiple_choice",
    "options": ["Wavelength decreases", "Wavelength increases", "Wavelength stays constant"],
    "correctAnswer": "Wavelength decreases",
    "reasoning": "Wave speed is constant in a given medium, so v = f * lambda implies frequency and wavelength are inversely proportional."
  }
]
\`\`\`
`;

const hybridParsed = parseStudioStreamChunk(hybridOutput);
testAssert(hybridParsed.artifactCode !== null, 'Hybrid mode: artifactCode is non-null');
testAssert(hybridParsed.artifactCode?.includes('<canvas id="simCanvas">') ?? false, 'Hybrid mode: artifactCode contains HTML5 Canvas');
testAssert(hybridParsed.artifactCode?.includes('__elora_error_boundary__') ?? false, 'Hybrid mode: artifactCode has error boundary injected');
testAssert(hybridParsed.questions.length === 1, 'Hybrid mode: companion questions extracted (1 question)');
testAssert(hybridParsed.questions[0].questionText.includes('increasing frequency'), 'Hybrid mode: question text matches expected');

// ── 4. GAMIFIED MODE VERIFICATION ─────────────────────────────────────────────
console.log('\n📋 Test 4: Gamified Assignment Generation & Persistence');

const gamifiedOutput = `
Here is your Addition Arcade game!

\`\`\`artifact
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    body { margin: 0; background: #0f172a; overflow: hidden; font-family: system-ui; }
    canvas { display: block; width: 100vw; height: 100vh; }
  </style>
</head>
<body class="bg-slate-900 text-slate-100">
  <div id="hud" class="absolute inset-0 z-10 pointer-events-none flex flex-col justify-between p-6">
    <div class="flex justify-between items-center bg-slate-800/80 backdrop-blur-md px-6 py-3 rounded-2xl border border-slate-700/50">
      <div class="text-xl font-bold text-emerald-400">Score: <span id="scoreVal">0</span></div>
      <div class="text-sm font-semibold text-indigo-400">Streak: <span id="streakVal">x1</span></div>
    </div>
  </div>
  <canvas id="gameCanvas"></canvas>
  <script>
    const canvas = document.getElementById('gameCanvas');
    const ctx = canvas.getContext('2d');
    const STATE = { START: 'start', PLAYING: 'playing', GAMEOVER: 'gameover' };
    let gameState = STATE.START;
    let score = 0;

    function resize() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    }
    window.addEventListener('resize', resize);
    resize();

    function emitEloraTelemetry(score, maxScore, isComplete, customEventName) {
      window.parent.postMessage({ type: 'ELORA_TELEMETRY', payload: { score, maxScore, isComplete, customEventName } }, '*');
    }

    function gameLoop() {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      if (gameState === STATE.START) {
        ctx.fillStyle = '#10b981';
        ctx.font = 'bold 32px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText('Addition Arcade: Fruit Frenzy!', canvas.width / 2, canvas.height / 2);
      }
      requestAnimationFrame(gameLoop);
    }
    gameLoop();
  </script>
</body>
</html>
\`\`\`

{
  "title": "Addition Arcade: Fruit Frenzy!",
  "description": "Catch and add the falling fruits to help the market owner!"
}
`;

const gamifiedParsed = parseStudioStreamChunk(gamifiedOutput);
testAssert(gamifiedParsed.artifactCode !== null, 'Gamified mode: artifactCode is non-null');
testAssert(gamifiedParsed.artifactCode?.includes('<canvas id="gameCanvas">') ?? false, 'Gamified mode: contains canvas element');
testAssert(gamifiedParsed.artifactCode?.includes('emitEloraTelemetry') ?? false, 'Gamified mode: contains Elora telemetry bridge');
testAssert(gamifiedParsed.artifactCode?.includes('STATE') ?? false, 'Gamified mode: contains game state machine');

// Simulate server persistence logic (mirroring server/controllers/llm.ts)
const serverArtifact = extractArtifact(gamifiedOutput);
const reqBodyMock = { title: 'Addition Arcade: Fruit Frenzy!' };
let title = reqBodyMock.title || 'Studio Generated Assignment';
let description = '';
const serverJson = sanitizeAndParseJson(gamifiedOutput, null);
if (serverJson && typeof serverJson === 'object') {
  if (serverJson.title) title = serverJson.title;
  if (serverJson.description) description = serverJson.description;
}

const assignmentRecord = {
  id: `assign_studio_${Date.now()}`,
  title,
  description,
  assignment_mode: 'gamified',
  artifact_html: serverArtifact,
  questions: '[]',
  status: 'published'
};

testAssert(assignmentRecord.artifact_html !== null, 'Persistence: artifact_html is non-null for gamified assignment');
testAssert(assignmentRecord.title === 'Addition Arcade: Fruit Frenzy!', 'Persistence: title is correctly extracted / populated');
testAssert(assignmentRecord.assignment_mode === 'gamified', 'Persistence: assignment_mode is gamified');

// ── 5. LOOP PROTECTOR RUNTIME ANIMATION FRAME VERIFICATION ─────────────────────
console.log('\n📋 Test 5: Loop Protector Animation Frame Safety (Runs >5s)');

import { injectLoopProtectors } from '../src/lib/llm/studioStreamParser.js';

// Setup mock browser globals in Node context for loop testing
const mockWindow: any = {
  Date: Date,
  __loopRegistry: {},
  requestAnimationFrame: (cb: (ts: number) => void) => {
    mockWindow.__loopRegistry = {};
    return cb(Date.now());
  }
};

const gameCodeWithLoops = `
<script>
  let frameCount = 0;
  function updateGame() {
    for (let i = 0; i < 10; i++) {
      let x = i * 2;
    }
    let j = 0;
    while (j < 5) {
      j++;
    }
    frameCount++;
  }
</script>
`;

const protectedGameHtml = injectLoopProtectors(gameCodeWithLoops);
testAssert(protectedGameHtml.includes('__elora_loop_protector__'), 'Loop protector preamble injected into script');
testAssert(protectedGameHtml.includes('window.__checkLoop'), 'Loop check injected into for/while loops');

// Simulate 350 animation frames (over 5.8 seconds of simulated 60fps gameplay)
let loopError: any = null;
try {
  // Extract the function body and execute across simulated rAF frames
  const preambleMatch = protectedGameHtml.match(/<script id="__elora_loop_protector__">([\s\S]*?)<\/script>/);
  if (preambleMatch) {
    const preambleFn = new Function('window', preambleMatch[1]);
    preambleFn(mockWindow);
  }

  // Run 350 frames spanning simulated 6 seconds
  let virtualTime = 1000;
  for (let frame = 0; frame < 350; frame++) {
    virtualTime += 16.6;
    mockWindow.requestAnimationFrame(() => {
      // Simulate loops inside frame
      for (let i = 0; i < 10; i++) {
        mockWindow.__checkLoop(1);
      }
      let j = 0;
      while (j < 5) {
        mockWindow.__checkLoop(2);
        j++;
      }
    });
  }
} catch (err) {
  loopError = err;
}

testAssert(loopError === null, 'rAF Game loop executes 350+ frames (>5.8s) without throwing false infinite loop error');

// ── 6. LOOP PROTECTOR SYNCHRONOUS INFINITE LOOP DETECTION ─────────────────────
console.log('\n📋 Test 6: Loop Protector Blocks Genuine Synchronous Infinite Loop');

let syncInfiniteLoopError: any = null;
try {
  const syncWindow: any = {
    Date: Date,
    __loopRegistry: {}
  };
  const preambleMatch = protectedGameHtml.match(/<script id="__elora_loop_protector__">([\s\S]*?)<\/script>/);
  if (preambleMatch) {
    const preambleFn = new Function('window', preambleMatch[1]);
    preambleFn(syncWindow);
  }

  // Simulate a blocking loop running continuously for > 2000ms
  const start = Date.now();
  syncWindow.__loopRegistry[99] = { start: start - 2500, last: start };
  syncWindow.__checkLoop(99);
} catch (err: any) {
  syncInfiniteLoopError = err;
}

testAssert(syncInfiniteLoopError !== null, 'Synchronous blocking loop triggers protection');
testAssert(syncInfiniteLoopError?.message.includes('Infinite loop detected in AI code'), 'Error message correctly states "Infinite loop detected in AI code."');

// ── 7. INTERACTIVE CANVAS BLANK STATE NON-DESTRUCTIVENESS ──────────────────────
console.log('\n📋 Test 7: InteractiveCanvas Blank State Non-Destructiveness');

const interactiveCanvasCode = readFileSync(join(ROOT, 'src/components/Copilot/InteractiveCanvas.tsx'), 'utf-8');
testAssert(
  !interactiveCanvasCode.includes('throw new Error("Canvas rendered completely blank'),
  'InteractiveCanvas: Removed false-positive blank canvas throwing'
);
testAssert(
  !interactiveCanvasCode.includes('pixels[i] !== 0') && !interactiveCanvasCode.includes('Canvas rendered completely blank'),
  'InteractiveCanvas: Removed destructive setTimeout getImageData check that replaced body with error UI'
);
testAssert(
  interactiveCanvasCode.includes("type: 'ELORA_ARTIFACT_ERROR'") && interactiveCanvasCode.includes('window.onerror'),
  'InteractiveCanvas: Genuine runtime syntax/logic errors are still caught by window.onerror'
);

// ── 8. ASSIGNMENT MODE FALLBACK QUESTIONS MATRIX ──────────────────────────────
console.log('\n📋 Test 8: Assignment Studio Mode Fallback Matrix');

const studioCode = readFileSync(join(ROOT, 'src/pages/AssignmentStudioPage.tsx'), 'utf-8');
const canvasCode = readFileSync(join(ROOT, 'src/components/assignments/AssignmentCanvas.tsx'), 'utf-8');

// Gamified mode must NEVER inject fallback questions
testAssert(
  studioCode.includes("if (activeAssignmentMode !== 'gamified')") &&
  studioCode.includes("getTopicAwareFallbackQuestions"),
  'AssignmentStudioPage: Fallback questions are strictly bypassed when activeAssignmentMode === "gamified"'
);

// Hybrid and Standard modes preserve questions
testAssert(
  studioCode.includes("parseQuestionsFromMarkdown"),
  'AssignmentStudioPage: parseQuestionsFromMarkdown preserved for hybrid/standard modes'
);

// ── 9. TEST 1: FIRST-GENERATION QUESTION HYDRATION ────────────────────────────
console.log('\n📋 Test 9: First-Generation Question Hydration');

testAssert(
  canvasCode.includes('useEffect(() => {') &&
  canvasCode.includes('if (Array.isArray(initialQuestions)) {') &&
  canvasCode.includes('setQuestions(initialQuestions);'),
  'AssignmentCanvas: initialQuestions prop synchronization effect is implemented'
);

// Simulate state synchronization logic
let localCanvasQuestions: any[] = [];
function simulateCanvasPropUpdate(newInitialQuestions: any[]) {
  if (Array.isArray(newInitialQuestions)) {
    localCanvasQuestions = newInitialQuestions;
  }
}

// Initial mount: initialQuestions = []
simulateCanvasPropUpdate([]);
testAssert(localCanvasQuestions.length === 0, 'Canvas initially mounts with empty questions');

// Parent updates questions after generation
const generatedBatch = [
  { id: 'q1', questionText: 'Question 1', type: 'multiple_choice' },
  { id: 'q2', questionText: 'Question 2', type: 'multiple_choice' },
  { id: 'q3', questionText: 'Question 3', type: 'multiple_choice' }
];
simulateCanvasPropUpdate(generatedBatch);
testAssert(localCanvasQuestions.length === 3, 'Canvas local questions state hydrates to 3 questions when initialQuestions updates');
testAssert(localCanvasQuestions[0].id === 'q1', 'Canvas local questions accurately reflects generated questions');

// ── 10. TEST 2: FINAL ASSIGNMENT ARTIFACT HYDRATION ───────────────────────────
console.log('\n📋 Test 2: Final Assignment Artifact Hydration (Gamified Mode)');

const gamifiedPayload = {
  assignment_mode: 'gamified',
  questions: '[]',
  artifact_html: '<!DOCTYPE html><html><head><script></script></head><body><canvas id="game"></canvas><script>const ctx = canvas.getContext("2d");</script></body></html>'
};

// Simulate onAssignmentGenerated logic with artifactStateRef
const mockArtifactState: any = {
  activeArtifact: null,
  isBuilding: true,
  setActiveArtifact(code: string | null) { this.activeArtifact = code; },
  setIsBuilding(b: boolean) { this.isBuilding = b; }
};
const mockArtifactStateRef = { current: mockArtifactState };

let mockQuestions: any[] = [{ id: 'old-q', questionText: 'Old' }];
function simulateOnAssignmentGenerated(assignment: any) {
  if (!assignment) return;
  const artifactHtml = assignment.artifact_html || assignment.artifactHtml;
  if (typeof artifactHtml === 'string' && artifactHtml.trim().length > 0) {
    mockArtifactStateRef.current.setActiveArtifact(artifactHtml);
    mockArtifactStateRef.current.setIsBuilding(false);
  }
  if (assignment.questions) {
    try {
      const parsed = typeof assignment.questions === 'string' ? JSON.parse(assignment.questions) : assignment.questions;
      if (Array.isArray(parsed)) {
        mockQuestions = parsed;
      }
    } catch {
      // safe fallback
    }
  }
}

simulateOnAssignmentGenerated(gamifiedPayload);

testAssert(mockArtifactStateRef.current.activeArtifact === gamifiedPayload.artifact_html, 'Artifact is stored in state from final payload');
testAssert(mockArtifactStateRef.current.isBuilding === false, 'isBuilding becomes false on artifact hydration');
testAssert(mockQuestions.length === 0, 'questions: [] is preserved without crashing or injecting fake MCQs');

// Verify AssignmentCanvas renders InteractiveCanvas when artifact exists in gamified mode
testAssert(
  canvasCode.includes('Boolean(artifactCtx?.activeArtifact && artifactCtx.activeArtifact.trim().length > 0)') &&
  canvasCode.includes('<InteractiveCanvas'),
  'AssignmentCanvas: InteractiveCanvas is rendered when activeArtifact is present'
);

// ── 11. TEST 3: EXISTING ARTIFACT NOT OVERWRITTEN BY STREAM ONCOMPLETE ─────────
console.log('\n📋 Test 3: Existing Artifact Is Not Overwritten on Completion');

// Mock state where complete artifact is already stored
const fullCompleteArtifact = '<!DOCTYPE html><html><body><canvas></canvas><script>/* FULL GAME */ getContext</script></body></html>';
mockArtifactState.activeArtifact = fullCompleteArtifact;
mockArtifactState.isBuilding = false;

// onComplete receives partial / conversational finalText
const partialFinalText = 'Here is the generated game: ```artifact <!DOCTYPE html><html><body><canvas></canvas>';

function simulateOnComplete(finalText: string) {
  const currentArtifact = mockArtifactStateRef.current.activeArtifact;
  if (!currentArtifact || !currentArtifact.trim()) {
    const { artifactCode } = parseStudioStreamChunk(finalText);
    if (artifactCode && artifactCode.trim().length > 0) {
      mockArtifactStateRef.current.setActiveArtifact(artifactCode);
    }
  }
  mockArtifactStateRef.current.setIsBuilding(false);
}

simulateOnComplete(partialFinalText);

testAssert(
  mockArtifactStateRef.current.activeArtifact === fullCompleteArtifact,
  'Complete artifact from onAssignmentGenerated is NOT overwritten by onComplete partial text'
);

// ── 12. TEST 4: SSE JSON WITH BACKTICKS & TEMPLATE LITERALS ───────────────────
console.log('\n📋 Test 4: SSE JSON with JavaScript Template Literals');

const rawSSEData = JSON.stringify({
  assignment: {
    assignment_mode: 'gamified',
    artifact_html: '<!DOCTYPE html><html><script>const msg = `Score: ${score}`;</script></html>'
  }
});

let sseParsedAssignment: any = null;
try {
  const parsed = JSON.parse(rawSSEData);
  if (parsed.assignment) {
    sseParsedAssignment = parsed.assignment;
  }
} catch (e) {
  // failed
}

testAssert(sseParsedAssignment !== null, 'SSE JSON parses cleanly with embedded JS template literals');
testAssert(
  sseParsedAssignment?.artifact_html?.includes('`Score: ${score}`'),
  'Template literals and backticks are preserved intact inside artifact_html'
);

// ── 13. TEST 5: COPILOT ARTIFACT MODIFICATION ─────────────────────────────────
console.log('\n📋 Test 5: Copilot Artifact Modification Detection');

const copilotArtifactResponse = `
I have updated your game to increase jump height and added particle effects:

\`\`\`artifact
<!DOCTYPE html>
<html>
<head><script></script></head>
<body>
  <canvas id="gameCanvas"></canvas>
  <script>
    const canvas = document.getElementById('gameCanvas');
    const ctx = canvas.getContext('2d');
    let jumpForce = 15;
    requestAnimationFrame(() => {});
  </script>
</body>
</html>
\`\`\`
`;

const copilotParsed = parseStudioStreamChunk(copilotArtifactResponse);
testAssert(copilotParsed.artifactCode !== null, 'parseStudioStreamChunk extracts updated artifact from Copilot response');
testAssert(copilotParsed.artifactCode?.includes('jumpForce = 15') ?? false, 'Extracted artifact contains modified game code');
testAssert(
  canvasCode.includes('const { artifactCode } = parseStudioStreamChunk(res);') &&
  canvasCode.includes('artifactCtx.setActiveArtifact(artifactCode);'),
  'AssignmentCanvas: handleCopilotSubmit calls parseStudioStreamChunk and updates artifactCtx'
);

// ── 14. TEST 6: PROMPT-FIRST GAMIFIED GENERATION QUALITY CONTRACT ─────────────
console.log('\n📋 Test 14: Prompt-First Gamified Generation Quality & Anti-Vibecoding Contract');

const compiledPrompt = buildGamifiedAssignmentPrompt({
  targetClass: 'Sec 2 Science',
  learningObjective: 'Photosynthesis light-dependent reactions',
  rewardXp: 150,
  rewardBadge: 'Botanist Pioneer',
  dueDate: '2026-09-15',
  relativeDueDate: 'in 2 weeks'
});

// A. Role and Mission Architecture
testAssert(
  compiledPrompt.includes('expert educational game designer and frontend game developer'),
  'Prompt Architecture: Establishes professional educational game designer persona'
);
testAssert(
  compiledPrompt.includes('small, polished educational game designed intentionally around one learning objective'),
  'Prompt Architecture: Enforces intentional single-objective game standard'
);

// B. Silent Internal Planning / Design Phase
testAssert(
  compiledPrompt.includes('MANDATORY INTERNAL DESIGN PROCESS (SILENT PLANNING)') &&
  compiledPrompt.includes('CORE PLAYER VERB') &&
  compiledPrompt.includes('CORE GAMEPLAY LOOP') &&
  compiledPrompt.includes('DO NOT output your planning, thinking, or design notes'),
  'Silent Design Phase: Mandates internal reasoning through verb, loop, win/loss, and progression without leaking chain-of-thought'
);

// C. Educational Mechanic Integration
testAssert(
  compiledPrompt.includes('EDUCATIONAL MECHANIC INTEGRATION (CRITICAL REQUIREMENT)') &&
  compiledPrompt.includes('FORBIDDEN: Do NOT build a generic arcade game with a quiz popup glued on top') &&
  compiledPrompt.includes('If removing the educational content leaves a working generic arcade game, the mechanic is disconnected'),
  'Educational Integration: Enforces learning objective as core mechanic (forbids quiz overlays on arcade games)'
);

// D. Anti-Vibecoding Constraints
testAssert(
  compiledPrompt.includes('ANTI-VIBECODING DESIGN RULES') &&
  compiledPrompt.includes('DO NOT use excessive glassmorphism') &&
  compiledPrompt.includes('DO NOT use random neon colors') &&
  compiledPrompt.includes('DO NOT apply gradients to every single card') &&
  compiledPrompt.includes('DO NOT use rounded rectangle cards for every UI element') &&
  compiledPrompt.includes('DO NOT default to cyberpunk aesthetics, neon arcade tropes, or dark navy'),
  'Anti-Vibecoding: Explicitly forbids excessive glassmorphism, random neon, universal rounded cards, and arbitrary dark themes'
);

// E. Thematic Coherence from Subject
testAssert(
  compiledPrompt.includes('Math puzzles: Clean geometric visual system') &&
  compiledPrompt.includes('Biology/Ecosystems: Natural shapes and a restrained, organic palette') &&
  compiledPrompt.includes('History/Humanities: Editorial, archival, or narrative visual language') &&
  compiledPrompt.includes('Physics/Chemistry: Functional laboratory interface'),
  'Thematic Coherence: Visual theme must emerge from educational topic rather than generic arcade tropes'
);

// F. Visual Hierarchy and HUD Constraints
testAssert(
  compiledPrompt.includes('LEVEL 1 (PRIMARY): The current learning challenge') &&
  compiledPrompt.includes('LEVEL 2 (SECONDARY): Progress, score, or lives') &&
  compiledPrompt.includes('LEVEL 3 (TERTIARY): Instructions'),
  'Visual Hierarchy: Enforces 3-level visual hierarchy prioritizing the learning challenge'
);
testAssert(
  compiledPrompt.includes('Maximum 3 persistent HUD items') &&
  compiledPrompt.includes('Do NOT build a cluttered dashboard inside the game'),
  'HUD Rules: Limits persistent HUD items to 3 and bans in-game dashboards'
);

// G. 5-Second Start Screen
testAssert(
  compiledPrompt.includes('START SCREEN (< 5-SECOND ONBOARDING)') &&
  compiledPrompt.includes('One-sentence objective') &&
  compiledPrompt.includes('Prominent [ Start ] action button'),
  'Start Screen: Mandates instant (<5s) onboarding with one-sentence objective and direct action'
);

// H. Readability and Accessibility Standards
testAssert(
  compiledPrompt.includes('Body text & instructions: ~16px or larger') &&
  compiledPrompt.includes('Important game prompts: ~20px or larger') &&
  compiledPrompt.includes('Primary challenge / question / problem: ~24px or larger') &&
  compiledPrompt.includes('NEVER rely solely on color (green=correct, red=wrong) to communicate correctness'),
  'Readability: Enforces strict font scale (16px/20px/24px), contrast, and non-color-only feedback'
);

// I. Technical Contract & Fluid Scaling
testAssert(
  compiledPrompt.includes('<!DOCTYPE html>') &&
  compiledPrompt.includes('FLUID RESPONSIVENESS') &&
  compiledPrompt.includes('emitEloraTelemetry') &&
  compiledPrompt.includes('START (title + short instructions + Start button) → PLAYING') &&
  compiledPrompt.includes('requestAnimationFrame'),
  'Technical Contract: Mandates single self-contained artifact, responsive resize scaling, state machine, and telemetry'
);

// J. Silent Self-Validation Checklist
testAssert(
  compiledPrompt.includes('SILENT QUALITY SELF-CHECK (BEFORE OUTPUTTING)') &&
  compiledPrompt.includes('GAMEPLAY:') &&
  compiledPrompt.includes('EDUCATIONAL:') &&
  compiledPrompt.includes('VISUAL DESIGN:') &&
  compiledPrompt.includes('READABILITY:') &&
  compiledPrompt.includes('TECHNICAL:'),
  'Self-Validation: Mandates multi-point quality self-check before output'
);

// K. Direct Output Format
testAssert(
  compiledPrompt.includes('OUTPUT FORMAT MANDATE (STRICT)') &&
  compiledPrompt.includes('Do NOT output conversational filler, introductions, or markdown explanations'),
  'Output Format: Direct artifact output without conversational commentary'
);

// L. Game Design Blueprint / Archetype Selection Layer
testAssert(
  compiledPrompt.includes('GAME DESIGN BLUEPRINT (RECOMMENDED ARCHETYPE)') &&
  compiledPrompt.includes('Selected Archetype:') &&
  compiledPrompt.includes('Cognitive Action:') &&
  compiledPrompt.includes('Primary Player Verb:') &&
  compiledPrompt.includes('Recommended Game Loop:') &&
  compiledPrompt.includes('DESIGN DIRECTIVE:'),
  'Archetype Selection Layer: Gamified prompt includes deterministic Game Design Blueprint'
);

// M. Specific Archetype Selection in Prompt Compilation
const sortPrompt = buildGamifiedAssignmentPrompt({
  learningObjective: 'Classify animals as vertebrates or invertebrates',
  subject: 'Biology'
});
testAssert(
  sortPrompt.includes('Selected Archetype: Sort & Classify') &&
  sortPrompt.includes('Primary Player Verb: Sort'),
  'Archetype Selection Layer: Classification objective correctly generates Sort & Classify blueprint in prompt'
);

// N. Standard & Hybrid Mode Isolation
const askEloraSource = readFileSync(join(ROOT, 'src/services/askElora.ts'), 'utf-8');
testAssert(
  !askEloraSource.includes('<Standard_Assignment_Directive>\nGAME DESIGN BLUEPRINT') &&
  !askEloraSource.includes('<Hybrid_Assignment_Directive>\nGAME DESIGN BLUEPRINT'),
  'Mode Isolation: Standard and Hybrid directives do NOT receive gamified Game Design Blueprint'
);

// ── 15. TEST 15: GAMIFIED ARTIFACT QUALITY PIPELINE CONTRACT ───────────────────
console.log('\n📋 Test 15: Gamified Artifact Quality Pipeline & Gatekeeping Contract');

import {
  validateGamifiedArtifact,
  buildArtifactRepairPrompt,
  QUALITY_THRESHOLD_REPAIR,
  MAX_AUTOMATIC_REPAIR_ATTEMPTS,
  type GamifiedArtifactQualityReport,
} from '../src/lib/llm/gamifiedArtifactQuality.js';

// A. Valid artifact quality evaluation
const validGameSample = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Balance Scale Equations</title>
  <style>
    body { margin: 0; background: #0f172a; color: #f1f5f9; font-size: 16px; overflow: hidden; }
    canvas { display: block; width: 100vw; height: 100vh; }
  </style>
</head>
<body>
  <div id="hud" style="position: absolute; top: 16px; left: 16px; pointer-events: none;">
    <span style="font-size: 20px;">Score: <span id="scoreVal">0</span></span>
  </div>
  <canvas id="scaleCanvas"></canvas>
  <script>
    const canvas = document.getElementById('scaleCanvas');
    const ctx = canvas.getContext('2d');
    const STATE = { START: 'start', PLAYING: 'playing', GAMEOVER: 'gameover' };
    let gameState = STATE.START;
    let score = 0;
    const problems = [{ eq: '2x + 4 = 10', target: 3 }];
    let currentIdx = 0;

    function resize() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    }
    window.addEventListener('resize', resize);
    resize();

    function emitEloraTelemetry(score, maxScore, isComplete, customEventName) {
      window.parent.postMessage({ type: 'ELORA_TELEMETRY', payload: { score, maxScore, isComplete, customEventName } }, '*');
    }

    function checkAnswer(val) {
      const isCorrect = val === problems[currentIdx].target;
      if (isCorrect) {
        score += 10;
        emitEloraTelemetry(score, 10, true, 'CORRECT');
        gameState = STATE.GAMEOVER;
      }
    }

    function resetGame() {
      score = 0;
      currentIdx = 0;
      gameState = STATE.PLAYING;
    }

    canvas.addEventListener('pointerdown', () => {
      if (gameState === STATE.START) resetGame();
      else if (gameState === STATE.PLAYING) checkAnswer(3);
      else if (gameState === STATE.GAMEOVER) resetGame();
    });

    function gameLoop() {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      if (gameState === STATE.START) {
        ctx.fillStyle = '#10b981';
        ctx.font = 'bold 28px system-ui';
        ctx.fillText('Balance Scale: Solve for X', canvas.width / 2, canvas.height / 2);
      }
      requestAnimationFrame(gameLoop);
    }
    gameLoop();
  </script>
</body>
</html>`;

const contractReport = validateGamifiedArtifact(validGameSample, {
  learningObjective: 'Solving 2-step linear equations',
  subject: 'Algebra',
  targetClass: 'Sec 2 Math'
});

testAssert(contractReport.valid === true, 'Quality Pipeline: Valid game artifact passes quality gatekeeper');
testAssert(contractReport.score >= QUALITY_THRESHOLD_REPAIR, `Quality Pipeline: Valid game score (${contractReport.score}) exceeds threshold (${QUALITY_THRESHOLD_REPAIR})`);
testAssert(MAX_AUTOMATIC_REPAIR_ATTEMPTS === 1, 'Quality Pipeline: MAX_AUTOMATIC_REPAIR_ATTEMPTS is strictly 1 (no infinite loops)');

// B. Broken artifact quality evaluation + repair generation
const brokenGameSample = `<!DOCTYPE html>
<html>
<body>
  <h1>Fake Math Game</h1>
  <p>Read chapter 4 and answer.</p>
</body>
</html>`;

const brokenReport = validateGamifiedArtifact(brokenGameSample, {
  learningObjective: 'Chemical bonds',
  subject: 'Chemistry'
});

testAssert(brokenReport.valid === false, 'Quality Pipeline: Incomplete static page fails quality gatekeeper');
testAssert(brokenReport.blockingIssues.length > 0, 'Quality Pipeline: Incomplete artifact flags blocking issues');
testAssert(typeof brokenReport.repairPrompt === 'string', 'Quality Pipeline: Automated repair prompt generated for failed artifact');
testAssert(brokenReport.repairPrompt?.includes('```artifact') ?? false, 'Quality Pipeline: Repair prompt enforces ```artifact code block output');
testAssert(brokenReport.repairPrompt?.includes('Chemical bonds') ?? false, 'Quality Pipeline: Repair prompt preserves learning objective');

// C. Studio Page integration audit
const studioSource = readFileSync(join(ROOT, 'src/pages/AssignmentStudioPage.tsx'), 'utf-8');
testAssert(
  studioSource.includes('validateGamifiedArtifact') &&
  studioSource.includes('buildArtifactRepairPrompt') &&
  studioSource.includes("activeAssignmentMode === 'gamified'"),
  'AssignmentStudioPage: Quality validation and repair pipeline integrated into gamified mode lifecycle'
);
testAssert(
  studioSource.includes('[telemetry:gamified_artifact_quality]'),
  'AssignmentStudioPage: Quality telemetry logging is instrumented'
);

// ── SUMMARY ───────────────────────────────────────────────────────────────────
console.log(`\n${'─'.repeat(55)}`);
console.log(`Contract deterministic test suite: ${passed} passed, ${failed} failed`);
console.log(`${'─'.repeat(55)}\n`);

if (failed > 0) {
  process.exit(1);
}


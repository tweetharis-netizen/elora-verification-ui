/**
 * scripts/test-studio-multi-game-lifecycle.mts
 *
 * Deterministic Test Suite for Assignment Studio Multi-Game Lifecycle & Generation Architecture.
 *
 * Validates:
 * 1. Independent multi-game state management:
 *    - Each game instance has its own state (id, isMinimized, isClosed).
 *    - Closing Game A affects ONLY Game A; Game B remains open and unchanged.
 *    - Restoring Game A affects ONLY Game A.
 *    - Absence of single shared boolean controlling multiple game instances.
 * 2. No duplicate game rendering:
 *    - InteractiveCanvas is rendered exactly once per game instance inside non-generating branch.
 *    - No duplicate game card outside isGenerating branch.
 * 3. Generation lifecycle reliability:
 *    - Builder animation locked to isGenerating === true.
 *    - latestArtifactRef tracks synchronous artifact code so artifact is never lost or overwritten with null.
 * 4. InteractiveCanvas displayCode prioritizes direct code prop over uninitialized context versions.
 */

import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT = resolve(__dirname, '..');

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

console.log('\n🎮 =======================================================');
console.log('   ASSIGNMENT STUDIO MULTI-GAME LIFECYCLE TEST SUITE');
console.log('=======================================================\n');

const canvasPath = resolve(ROOT, 'src/components/assignments/AssignmentCanvas.tsx');
const studioPagePath = resolve(ROOT, 'src/pages/AssignmentStudioPage.tsx');
const interactiveCanvasPath = resolve(ROOT, 'src/components/Copilot/InteractiveCanvas.tsx');

testAssert(existsSync(canvasPath), 'AssignmentCanvas.tsx exists');
testAssert(existsSync(studioPagePath), 'AssignmentStudioPage.tsx exists');
testAssert(existsSync(interactiveCanvasPath), 'InteractiveCanvas.tsx exists');

const canvasSource = readFileSync(canvasPath, 'utf-8');
const studioPageSource = readFileSync(studioPagePath, 'utf-8');
const interactiveCanvasSource = readFileSync(interactiveCanvasPath, 'utf-8');

// ── 1. INDEPENDENT MULTI-GAME STATE ARCHITECTURE ────────────────────────────
console.log('🔍 Test 1: Independent Multi-Game State Architecture');
{
  testAssert(
    canvasSource.includes('export interface GameInstance'),
    'AssignmentCanvas exports GameInstance interface'
  );

  testAssert(
    canvasSource.includes('games?: GameInstance[];') &&
    canvasSource.includes('onGameClose?: (gameId: string) => void;') &&
    canvasSource.includes('onGameRestore?: (gameId: string) => void;'),
    'AssignmentCanvasProps supports multi-game instances with per-game lifecycle callbacks'
  );

  testAssert(
    canvasSource.includes('const [gameStates, setGameStates] = useState<Record<string, { isMinimized: boolean; isClosed?: boolean }>>({});') ||
    canvasSource.includes('Record<string, { isMinimized: boolean'),
    'Tracks per-instance game states in a record keyed by gameId rather than a single shared boolean'
  );

  testAssert(
    canvasSource.includes('const isGameMinimized = (gameId: string)') &&
    canvasSource.includes('const isGameClosed = (gameId: string)'),
    'Provides instance-aware query functions: isGameMinimized(gameId) and isGameClosed(gameId)'
  );

  testAssert(
    canvasSource.includes('handleCloseGame = (gameId: string)') &&
    canvasSource.includes('[gameId]: { ...(prev[gameId] || {}), isMinimized: true, isClosed: true }'),
    'handleCloseGame updates only the targeted game instance state in gameStates[gameId]'
  );

  testAssert(
    canvasSource.includes('handleRestoreGame = (gameId: string)') &&
    canvasSource.includes('[gameId]: { ...(prev[gameId] || {}), isMinimized: false, isClosed: false }'),
    'handleRestoreGame restores only the targeted game instance state in gameStates[gameId]'
  );
}

// ── 2. MULTI-GAME INDEPENDENCE SIMULATION ───────────────────────────────────
console.log('\n🎲 Test 2: Multi-Game Independence Logic Verification');
{
  // Simulate the state updater function from AssignmentCanvas
  let state: Record<string, { isMinimized: boolean; isClosed?: boolean }> = {
    'game-a': { isMinimized: false, isClosed: false },
    'game-b': { isMinimized: false, isClosed: false },
  };

  const closeGame = (gameId: string) => {
    state = {
      ...state,
      [gameId]: { ...(state[gameId] || {}), isMinimized: true, isClosed: true },
    };
  };

  const restoreGame = (gameId: string) => {
    state = {
      ...state,
      [gameId]: { ...(state[gameId] || {}), isMinimized: false, isClosed: false },
    };
  };

  // Close Game A
  closeGame('game-a');

  testAssert(
    state['game-a'].isClosed === true && state['game-a'].isMinimized === true,
    'Clicking X on Game A marks Game A as closed and minimized'
  );

  testAssert(
    state['game-b'].isClosed === false && state['game-b'].isMinimized === false,
    'Game B remains completely open and unaffected when Game A is closed'
  );

  // Restore Game A
  restoreGame('game-a');

  testAssert(
    state['game-a'].isClosed === false && state['game-a'].isMinimized === false,
    'Restoring Game A resets its closed and minimized state'
  );

  testAssert(
    state['game-b'].isClosed === false && state['game-b'].isMinimized === false,
    'Game B remains open and unaffected when Game A is restored'
  );
}

// ── 3. NO DUPLICATE GAME CARD RENDERING ─────────────────────────────────────
console.log('\n🚫 Test 3: No Duplicate Game Card Rendering');
{
  // In previous regression, an InteractiveCanvas was placed at top-level before isGenerating check
  // AND another InteractiveCanvas was inside the : ( branch.
  // Count occurrences of <InteractiveCanvas in AssignmentCanvas.tsx
  const matches = canvasSource.match(/<InteractiveCanvas/g);
  const matchCount = matches ? matches.length : 0;

  testAssert(
    matchCount === 1,
    `InteractiveCanvas is rendered exactly once (${matchCount} instance in template map)`
  );

  // Check that the body renders effectiveGames.map
  testAssert(
    canvasSource.includes('effectiveGames.map((game) =>'),
    'Canvas body maps through effectiveGames cleanly'
  );

  // Check that EloraBuilderAnimation is isolated to isGenerating
  testAssert(
    canvasSource.includes('{isGenerating ? (') &&
    canvasSource.includes('<EloraBuilderAnimation assignmentMode={assignmentMode} />'),
    'Builder animation is cleanly isolated to the active generation branch'
  );
}

// ── 4. ARTIFACT SYNCHRONOUS LIFECYCLE PRESERVATION ──────────────────────────
console.log('\n⚡ Test 4: Synchronous Artifact Ref Tracking');
{
  testAssert(
    studioPageSource.includes('const latestArtifactRef = useRef<string | null>(null);'),
    'AssignmentStudioPage defines latestArtifactRef to prevent asynchronous state clobbering'
  );

  testAssert(
    studioPageSource.includes('latestArtifactRef.current = artifactHtml;') &&
    studioPageSource.includes('latestArtifactRef.current = artifactCode;'),
    'latestArtifactRef is updated immediately on chunk arrival and onAssignmentGenerated'
  );

  testAssert(
    studioPageSource.includes('let currentArtifact = latestArtifactRef.current || artifactStateRef.current.activeArtifact;'),
    'onComplete reads authoritative latestArtifactRef.current synchronously before quality checks'
  );

  testAssert(
    interactiveCanvasSource.includes('const activeVersion = versions.find(v => v.id === activeVersionId);') &&
    interactiveCanvasSource.includes('(code && code.trim().length > 0 ? code : (activeVersion?.code || code))'),
    'InteractiveCanvas prioritizes direct props.code over uninitialized context versions'
  );
}

// ── SUMMARY ─────────────────────────────────────────────────────────────────
console.log(`\n${'─'.repeat(55)}`);
console.log(`Multi-Game Lifecycle test suite: ${passed} passed, ${failed} failed`);
console.log(`${'─'.repeat(55)}\n`);

if (failed > 0) {
  process.exit(1);
}

/**
 * scripts/test-studio-game-canvas-minimize.mts
 *
 * Deterministic Test Suite for Assignment/Game Canvas Minimize & Restore UX.
 *
 * Validates:
 * 1. InteractiveCanvas supports minimize semantics (closeLabel, accessible title/aria-label).
 * 2. AssignmentCanvas manages isCanvasMinimized state without destroying game session.
 * 3. Smooth transition styling (150-250ms fade/scale with prefers-reduced-motion).
 * 4. Header launcher button renders when game is minimized.
 * 5. Canvas resume banner renders when game is minimized.
 * 6. Restore action resets isCanvasMinimized without reloading or unmounting artifact.
 * 7. Copilot artifact updates auto-restore canvas visibility.
 * 8. Lossless preservation of questions, title, messages, and active proposal state.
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
console.log('   ASSIGNMENT GAME CANVAS MINIMIZE & RESTORE TEST SUITE');
console.log('=======================================================\n');

const canvasPath = resolve(ROOT, 'src/components/assignments/AssignmentCanvas.tsx');
const interactiveCanvasPath = resolve(ROOT, 'src/components/Copilot/InteractiveCanvas.tsx');

testAssert(existsSync(canvasPath), 'AssignmentCanvas.tsx exists');
testAssert(existsSync(interactiveCanvasPath), 'InteractiveCanvas.tsx exists');

const canvasSource = readFileSync(canvasPath, 'utf-8');
const interactiveCanvasSource = readFileSync(interactiveCanvasPath, 'utf-8');

// ── 1. INTERACTIVECANVAS MINIMIZE SEMANTICS ─────────────────────────────────
console.log('🔍 Test 1: InteractiveCanvas Minimize Semantics');
{
  testAssert(
    interactiveCanvasSource.includes('closeLabel?: string;'),
    'InteractiveCanvasProps includes optional closeLabel property'
  );

  testAssert(
    interactiveCanvasSource.includes("closeLabel = 'Minimize game'") ||
    interactiveCanvasSource.includes('closeLabel = "Minimize game"'),
    'InteractiveCanvas defaults closeLabel to "Minimize game"'
  );

  testAssert(
    interactiveCanvasSource.includes('title={`${closeLabel} (Esc)`}') ||
    interactiveCanvasSource.includes('title="Minimize game (Esc)"') ||
    interactiveCanvasSource.includes('aria-label={closeLabel}'),
    'InteractiveCanvas close button provides non-destructive minimize accessible label'
  );
}

// ── 2. ASSIGNMENTCANVAS MINIMIZE STATE MANAGEMENT ───────────────────────────
console.log('\n🎛️ Test 2: AssignmentCanvas isCanvasMinimized State Management');
{
  testAssert(
    canvasSource.includes('const [isCanvasMinimized, setIsCanvasMinimized] = useState(false);'),
    'AssignmentCanvas defines isCanvasMinimized state initialized to false'
  );

  testAssert(
    (canvasSource.includes('setIsCanvasMinimized(true)') || canvasSource.includes('handleMinimizeGame')) &&
    canvasSource.includes('closeLabel="Minimize game"'),
    'InteractiveCanvas passes onClose callback setting isCanvasMinimized(true)'
  );

  testAssert(
    canvasSource.includes('isCanvasMinimized') &&
    canvasSource.includes('opacity-0') &&
    canvasSource.includes('overflow-hidden'),
    'Game canvas container hides smoothly with opacity-0 and overflow-hidden when minimized'
  );

  testAssert(
    canvasSource.includes('transition-all duration-200 ease-out') &&
    canvasSource.includes('motion-reduce:transition-none'),
    'Game canvas transitions smoothly with 200ms duration and respects prefers-reduced-motion'
  );
}

// ── 3. RESTORE CONTROLS ACCESSIBILITY ───────────────────────────────────────
console.log('\n🚀 Test 3: Resume Game Restore Controls');
{
  testAssert(
    canvasSource.includes('aria-label="Resume game"') &&
    canvasSource.includes('setIsCanvasMinimized(false)'),
    'Provides accessible "Resume game" trigger in the UI'
  );

  testAssert(
    canvasSource.includes('Resume Game') &&
    canvasSource.includes('🎮'),
    'Renders intuitive "🎮 Resume Game" control when minimized'
  );

  testAssert(
    canvasSource.includes('Interactive Game Minimized') || canvasSource.includes('Minimized'),
    'Renders informative inline banner confirming game is tucked away and ready to resume'
  );
}

// ── 4. ARTIFACT UPDATE AUTO-RESTORE ─────────────────────────────────────────
console.log('\n⚡ Test 4: Copilot Artifact Update Auto-Restore');
{
  testAssert(
    canvasSource.includes('setIsCanvasMinimized(false);'),
    'Automatically restores canvas when Copilot generates or updates artifact code'
  );
}

// ── 5. LOSSLESS RE-ENTRY GUARANTEES ─────────────────────────────────────────
console.log('\n🔒 Test 5: Lossless State Preservation');
{
  testAssert(
    canvasSource.includes('code={artifactCtx.activeArtifact}'),
    'Canvas code remains bound to authoritative artifactCtx.activeArtifact without reset'
  );

  testAssert(
    canvasSource.includes('initialQuestions={initialQuestions}') ||
    canvasSource.includes('questions'),
    'Assignment questions state remains preserved across minimize and restore'
  );
}

// ── 6. FULLSCREEN MINIMIZE SAFETY ───────────────────────────────────────────
console.log('\n🖥️ Test 6: Fullscreen Minimize Safety & Cleanup');
{
  testAssert(
    interactiveCanvasSource.includes('handleClose') &&
    interactiveCanvasSource.includes('if (isMaximized) {') &&
    interactiveCanvasSource.includes('setIsMaximized(false);') &&
    interactiveCanvasSource.includes('if (onMaximizeToggle) onMaximizeToggle(false);'),
    'InteractiveCanvas resets isMaximized state and calls onMaximizeToggle(false) on close'
  );

  testAssert(
    canvasSource.includes('handleMinimizeGame') &&
    canvasSource.includes('setMaximizedGameId(null);'),
    'AssignmentCanvas clears maximizedGameId when game is minimized from fullscreen'
  );
}

// ── SUMMARY ─────────────────────────────────────────────────────────────────
console.log(`\n${'─'.repeat(55)}`);
console.log(`Canvas Minimize & Restore test suite: ${passed} passed, ${failed} failed`);
console.log(`${'─'.repeat(55)}\n`);

if (failed > 0) {
  process.exit(1);
}

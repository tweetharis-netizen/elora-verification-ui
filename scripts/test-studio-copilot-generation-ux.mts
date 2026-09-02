/**
 * scripts/test-studio-copilot-generation-ux.mts
 *
 * Verification Suite for Assignment Studio Copilot & Generation UX Polish.
 *
 * Validates:
 * 1. EloraBuilderAnimation component existence, line-art SVG structure, and stage copy.
 * 2. Reduced motion compliance (prefers-reduced-motion media query).
 * 3. AssignmentCanvas integration with EloraBuilderAnimation on generation.
 * 4. Copilot collapsed vs open header toggle and state persistence.
 * 5. Contextual question mode with high-relevance question action chips.
 * 6. Proposal review presentation (diff metrics, approval flow, undo stack).
 * 7. Calm error handling and recovery state.
 * 8. Responsive drawer structure with backdrop overlay for smaller viewports.
 * 9. Preservation of existing core services (action engine, proposal service, preview service, history).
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

console.log('\n✨ =======================================================');
console.log('   ASSIGNMENT STUDIO COPILOT & GENERATION UX TEST SUITE');
console.log('=======================================================\n');

// ── 1. ELORA BUILDER ANIMATION COMPONENT ────────────────────────────────────
console.log('🎨 Test 1: EloraBuilderAnimation Line-Art Component');
{
  const builderAnimPath = resolve(ROOT, 'src/components/assignments/EloraBuilderAnimation.tsx');
  testAssert(existsSync(builderAnimPath), 'EloraBuilderAnimation.tsx component file exists');

  const builderSource = readFileSync(builderAnimPath, 'utf-8');

  testAssert(
    builderSource.includes('Elora is building your assignment...'),
    'Includes honest initial stage copy: "Elora is building your assignment..."'
  );

  testAssert(
    builderSource.includes('Creating your questions...') ||
    builderSource.includes('Designing educational gameplay mechanics...'),
    'Includes progressive question stage copy'
  );

  testAssert(
    builderSource.includes('Putting everything together...'),
    'Includes progressive assembly stage copy: "Putting everything together..."'
  );

  testAssert(
    builderSource.includes('Your assignment is ready ✨'),
    'Includes completion copy: "Your assignment is ready ✨"'
  );

  testAssert(
    builderSource.includes('@media (prefers-reduced-motion: reduce)'),
    'Includes explicit prefers-reduced-motion media query styles'
  );

  testAssert(
    builderSource.includes('animation: none !important;') &&
    builderSource.includes('transform: none !important;'),
    'Disables all SVG looping animations when reduced motion is preferred'
  );
}

// ── 2. CANVAS GENERATION INTEGRATION ────────────────────────────────────────
console.log('\n🖼️ Test 2: AssignmentCanvas Generation & Builder Integration');
{
  const canvasSource = readFileSync(
    resolve(ROOT, 'src/components/assignments/AssignmentCanvas.tsx'),
    'utf-8'
  );

  testAssert(
    canvasSource.includes('import { EloraBuilderAnimation } from \'./EloraBuilderAnimation\';') ||
    canvasSource.includes('import { EloraBuilderAnimation } from "./EloraBuilderAnimation";'),
    'AssignmentCanvas imports EloraBuilderAnimation'
  );

  testAssert(
    canvasSource.includes('<EloraBuilderAnimation assignmentMode={assignmentMode} />'),
    'AssignmentCanvas renders EloraBuilderAnimation during assignment generation'
  );
}

// ── 3. COPILOT COLLAPSED & OPEN HEADER CONTROLS ─────────────────────────────
console.log('\n🎛️ Test 3: Header Collapsed & Open Controls');
{
  const canvasSource = readFileSync(
    resolve(ROOT, 'src/components/assignments/AssignmentCanvas.tsx'),
    'utf-8'
  );

  testAssert(
    canvasSource.includes('aria-label="Open Copilot"') &&
    canvasSource.includes('Ask Elora'),
    'Canvas top header provides "Ask Elora" control when collapsed'
  );

  testAssert(
    canvasSource.includes('aria-label="Close Copilot"') &&
    canvasSource.includes('onClick={() => setIsCopilotOpen(false)}'),
    'Copilot panel provides accessible close control'
  );

  testAssert(
    canvasSource.includes('fixed inset-y-0 right-0 z-40') &&
    canvasSource.includes('lg:relative'),
    'Copilot panel supports responsive drawer layout on mobile and relative side panel on desktop'
  );

  testAssert(
    canvasSource.includes('bg-slate-900/30 backdrop-blur-xs z-30 lg:hidden'),
    'Includes backdrop overlay for small-screen drawer dismissal'
  );
}

// ── 4. CONTEXTUAL QUESTION WORKFLOW ─────────────────────────────────────────
console.log('\n🎯 Test 4: Contextual Question Workflow');
{
  const canvasSource = readFileSync(
    resolve(ROOT, 'src/components/assignments/AssignmentCanvas.tsx'),
    'utf-8'
  );

  testAssert(
    canvasSource.includes('Working with Question'),
    'Visually communicates active question context ("Working with Question X")'
  );

  testAssert(
    canvasSource.includes('Make Q') &&
    canvasSource.includes('easier') &&
    canvasSource.includes('harder'),
    'Provides question-specific action chips when question is focused'
  );

  testAssert(
    canvasSource.includes('Improve wording on Q') &&
    canvasSource.includes('Improve distractors on Q'),
    'Provides wording and distractor refinement chips for active question'
  );

  testAssert(
    canvasSource.includes('Clear Context'),
    'Allows teacher to clear active question context'
  );
}

// ── 5. PROPOSAL REVIEW & UNDO INTEGRATION ───────────────────────────────────
console.log('\n📋 Test 5: Proposal Review & Lossless Undo');
{
  const canvasSource = readFileSync(
    resolve(ROOT, 'src/components/assignments/AssignmentCanvas.tsx'),
    'utf-8'
  );

  testAssert(
    canvasSource.includes('Elora suggested') &&
    canvasSource.includes('change'),
    'Proposal banner announces concise summary of proposed changes'
  );

  testAssert(
    canvasSource.includes('describeAssignmentActions'),
    'Uses describeAssignmentActions to detail action items'
  );

  testAssert(
    canvasSource.includes('computeActionPreviewMetrics') ||
    canvasSource.includes('getActionPreviewTags'),
    'Derives preview tags via copilotActionPreviewService'
  );

  testAssert(
    canvasSource.includes('handleApplyProposal') &&
    canvasSource.includes('handleRejectProposal'),
    'Provides explicit Apply and Reject proposal controls'
  );

  testAssert(
    canvasSource.includes('canUndo(undoHistory)') &&
    canvasSource.includes('handleUndoCopilotAction'),
    'Preserves instant local undo stack via copilotHistoryService'
  );
}

// ── 6. CALM PROCESSING & ERROR STATES ───────────────────────────────────────
console.log('\n🧘 Test 6: Calm Processing & Error States');
{
  const canvasSource = readFileSync(
    resolve(ROOT, 'src/components/assignments/AssignmentCanvas.tsx'),
    'utf-8'
  );

  testAssert(
    canvasSource.includes('Thinking about your assignment'),
    'Processing state displays honest "Thinking about your assignment"'
  );

  testAssert(
    canvasSource.includes("Couldn't complete that change. Your assignment hasn't been modified."),
    'Error state provides calm, non-destructive message reassuring assignment safety'
  );

  testAssert(
    canvasSource.includes('Try Again') || canvasSource.includes('try again'),
    'Error state provides accessible retry capability'
  );
}

// ── 7. ARCHITECTURAL IMMUTABILITY PRESERVATION ──────────────────────────────
console.log('\n🔒 Test 7: Core Architecture Preservation');
{
  testAssert(
    existsSync(resolve(ROOT, 'src/services/assignmentActionEngine.ts')),
    'assignmentActionEngine.ts preserved'
  );
  testAssert(
    existsSync(resolve(ROOT, 'src/services/copilotAssignmentProposalService.ts')),
    'copilotAssignmentProposalService.ts preserved'
  );
  testAssert(
    existsSync(resolve(ROOT, 'src/services/copilotActionPreviewService.ts')),
    'copilotActionPreviewService.ts preserved'
  );
  testAssert(
    existsSync(resolve(ROOT, 'src/services/copilotHistoryService.ts')),
    'copilotHistoryService.ts preserved'
  );
  testAssert(
    existsSync(resolve(ROOT, 'src/utils/questionNormalizer.ts')),
    'questionNormalizer.ts preserved'
  );
  testAssert(
    existsSync(resolve(ROOT, 'src/services/assignmentDraftService.ts')),
    'assignmentDraftService.ts preserved'
  );
}

// ── SUMMARY ─────────────────────────────────────────────────────────────────
console.log(`\n${'─'.repeat(55)}`);
console.log(`Assignment Studio UX Polish test suite: ${passed} passed, ${failed} failed`);
console.log(`${'─'.repeat(55)}\n`);

if (failed > 0) {
  process.exit(1);
}

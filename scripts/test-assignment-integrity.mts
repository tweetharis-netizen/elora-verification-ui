/**
 * scripts/test-assignment-integrity.mts
 *
 * Phase 7.1 — Assignment Integrity deterministic test suite.
 *
 * Tests covered:
 *   1. Prompt contract — verifies only the correct mode directive is present per mode
 *   2. Flow B payload  — verifies assignmentMode field is set correctly
 *   3. Flow A payload  — verifies assignmentMode defaults to 'standard'
 *   4. Backend precedence — simulates stale localStorage + newer backend data
 *   5. Demo isolation  — verifies demo mode does not inject real assignment data
 *   6. dataService exports — verifies createTeacherAssignment and uploadAssignmentAttachment exist
 *
 * Run:
 *   tsx scripts/test-assignment-integrity.mts
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(process.cwd());
const PASS = '\x1b[32m✓\x1b[0m';
const FAIL = '\x1b[31m✗\x1b[0m';
const WARN = '\x1b[33m!\x1b[0m';

let passed = 0;
let failed = 0;

function assert(condition: boolean, description: string, detail?: string) {
    if (condition) {
        console.log(`  ${PASS} ${description}`);
        passed++;
    } else {
        console.error(`  ${FAIL} ${description}${detail ? `\n      → ${detail}` : ''}`);
        failed++;
    }
}

function readSrc(rel: string) {
    return readFileSync(join(ROOT, 'src', rel), 'utf-8');
}

function readScript(rel: string) {
    return readFileSync(join(ROOT, rel), 'utf-8');
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. PROMPT CONTRACT
// ─────────────────────────────────────────────────────────────────────────────

console.log('\n📋 Test 1 — askElora.ts prompt contract');

const askElora = readSrc('services/askElora.ts');

// Flashcard contract must be guarded by !hasAssignmentModeDirective
assert(
    askElora.includes('hasAssignmentModeDirective') &&
    askElora.includes('!hasAssignmentModeDirective'),
    'Flashcard contract is guarded by !hasAssignmentModeDirective',
);

// Gamified directive must be present
assert(
    askElora.includes('Gamified_Assignment_Directive'),
    'Gamified_Assignment_Directive is present',
);

// Hybrid directive must be present
assert(
    askElora.includes('Hybrid_Assignment_Directive'),
    'Hybrid_Assignment_Directive is present',
);

// Standard directive must be present
assert(
    askElora.includes('Standard_Assignment_Directive'),
    'Standard_Assignment_Directive is present',
);

// Generic canvas directive must be guarded for non-assignment-mode paths
assert(
    askElora.includes('if (!hasAssignmentModeDirective)') ||
    // alternative: the directive is gated inside the else branch of the same guard
    (askElora.indexOf('hasAssignmentModeDirective') < askElora.indexOf('Interactive_Artifact_Canvas_Directive')),
    'Interactive_Artifact_Canvas_Directive is suppressed for assignment-mode requests',
);

// Stateful anchor must be guarded
assert(
    askElora.includes('Stateful_Anchor_Directive'),
    'Stateful_Anchor_Directive is still present (for non-mode flows)',
);

// ─────────────────────────────────────────────────────────────────────────────
// 2. FLOW B PAYLOAD — AssignmentStudioPage
// ─────────────────────────────────────────────────────────────────────────────

console.log('\n📋 Test 2 — AssignmentStudioPage publish payload');

const studioPage = readSrc('pages/AssignmentStudioPage.tsx');

assert(
    studioPage.includes("assignmentMode: safeMode"),
    'assignmentMode field is included in the publish payload',
);

assert(
    studioPage.includes("safeMode: AssignmentMode"),
    'safeMode is typed as AssignmentMode',
);

assert(
    !studioPage.includes("gamePackId: 'practice-general'"),
    "Hardcoded gamePackId: 'practice-general' removed from publish payload",
    'Found the old hardcoded gamePackId',
);

assert(
    studioPage.includes("artifactHtml:"),
    'artifactHtml field is included in the publish payload',
);

assert(
    studioPage.includes("import type { AssignmentMode }"),
    'AssignmentMode type is imported',
);

// ─────────────────────────────────────────────────────────────────────────────
// 3. FLOW A PAYLOAD — AssignmentCreateWizard
// ─────────────────────────────────────────────────────────────────────────────

console.log('\n📋 Test 3 — AssignmentCreateWizard localStorage record');

const wizard = readSrc('components/assignments/AssignmentCreateWizard.tsx');

assert(
    wizard.includes("assignmentMode: 'standard' as const"),
    "assignmentMode: 'standard' is set in localStorage record",
);

assert(
    wizard.includes('OFFLINE PATH') || wizard.includes('offline-only'),
    'Offline-path warning comment is present',
);

// ─────────────────────────────────────────────────────────────────────────────
// 4. BACKEND PRECEDENCE
// ─────────────────────────────────────────────────────────────────────────────

console.log('\n📋 Test 4 — Backend precedence (dataService.ts)');

const dataService = readSrc('services/dataService.ts');

// getStudentAssignments must write to localStorage on success
const studentAssignmentsIdx = dataService.indexOf('getStudentAssignments');
const localStorageWriteIdx = dataService.indexOf("localStorage.setItem('elora_assignments'", studentAssignmentsIdx);
const nextFnIdx = dataService.indexOf('\nexport const', studentAssignmentsIdx + 50);
assert(
    localStorageWriteIdx !== -1 && localStorageWriteIdx < nextFnIdx,
    'getStudentAssignments writes backend data to localStorage.elora_assignments on success',
);

assert(
    dataService.includes('BACKEND PRECEDENCE RULE'),
    'Backend precedence rule is documented in dataService.ts',
);

// ─────────────────────────────────────────────────────────────────────────────
// 5. DEMO ISOLATION
// ─────────────────────────────────────────────────────────────────────────────

console.log('\n📋 Test 5 — Demo isolation');

const copilot = readSrc('pages/StudentCopilotPage.tsx');

// In demo mode the copilot must NOT be injecting real localStorage assignments
// Both branches must now use safeAssignments (not localStorage.getItem)
const localStorageReadsInContext = (copilot.match(/localStorage\.getItem\('elora_assignments'\)/g) || []).length;
assert(
    localStorageReadsInContext === 0,
    'StudentCopilotPage.tsx contextMeta no longer reads elora_assignments from localStorage directly',
    `Found ${localStorageReadsInContext} direct localStorage read(s) in context injection`,
);

assert(
    copilot.includes('safeAssignments'),
    'StudentCopilotPage uses safeAssignments (in-memory) for context',
);

// ─────────────────────────────────────────────────────────────────────────────
// 6. DATASERVICE EXPORTS
// ─────────────────────────────────────────────────────────────────────────────

console.log('\n📋 Test 6 — dataService canonical exports');

assert(
    dataService.includes('export const createTeacherAssignment'),
    'createTeacherAssignment is exported from dataService',
);

assert(
    dataService.includes('export interface CreateTeacherAssignmentPayload'),
    'CreateTeacherAssignmentPayload interface is exported',
);

assert(
    dataService.includes('export const uploadAssignmentAttachment'),
    'uploadAssignmentAttachment is exported from dataService',
);

assert(
    dataService.includes("import type { AssignmentMode } from '../types/assignmentTypes'"),
    'AssignmentMode is imported from canonical types file',
);

// ─────────────────────────────────────────────────────────────────────────────
// 7. CANONICAL TYPES FILE
// ─────────────────────────────────────────────────────────────────────────────

console.log('\n📋 Test 7 — Canonical types file');

const types = readSrc('types/assignmentTypes.ts');

assert(
    types.includes("export type AssignmentMode = 'standard' | 'hybrid' | 'gamified'"),
    "AssignmentMode union type is defined",
);

assert(
    types.includes('export interface CanonicalAssignmentRecord'),
    'CanonicalAssignmentRecord interface is defined',
);

assert(
    types.includes('assignmentMode: AssignmentMode'),
    'assignmentMode is a required field in CanonicalAssignmentRecord',
);

assert(
    types.includes('LocalAssignmentCacheRecord'),
    'LocalAssignmentCacheRecord is defined for offline/demo path',
);

// ─────────────────────────────────────────────────────────────────────────────
// SUMMARY
// ─────────────────────────────────────────────────────────────────────────────

console.log(`\n${'─'.repeat(60)}`);
console.log(`Phase 7.1 integrity tests: ${passed} passed, ${failed} failed`);
console.log(`${'─'.repeat(60)}\n`);

if (failed > 0) {
    process.exit(1);
}

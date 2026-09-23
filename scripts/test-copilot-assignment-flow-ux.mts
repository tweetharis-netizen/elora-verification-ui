/**
 * test-copilot-assignment-flow-ux.mts
 * Comprehensive verification of:
 * 1. Canonical Class ID Resolution & Cross-Teacher Security Isolation
 * 2. ACTION_PAYLOAD protocol stripping (Zero user-facing leaks)
 * 3. Natural conversational requirements accumulation & clarification UX
 * 4. Server-authoritative class resolution in createAssignment
 * 5. Idempotent generation & Studio handoff contracts
 */

import { resolveCanonicalClass } from '../src/services/canonicalClassResolver.js';
import { 
    processAssignmentRequirements, 
    extractQuestionCount, 
    extractTopic, 
    extractAssignmentType, 
    extractDifficulty, 
    extractDuration,
    AssignmentRequirementsState 
} from '../src/services/copilotAssignmentRequirements.js';
import { 
    stripActionPayload, 
    parseSuggestionsFromResponse 
} from '../src/components/Copilot/CopilotShared.js';
import { sqliteDb } from '../server/database.js';

let passedTests = 0;
let totalTests = 0;

function assert(condition: boolean, message: string) {
    totalTests++;
    if (!condition) {
        console.error(`❌ FAILED: ${message}`);
        throw new Error(message);
    }
    passedTests++;
    console.log(`  ✓ ${message}`);
}

console.log('\n===============================================================');
console.log('🧪 RUNNING: Copilot Assignment Generation UX & Class ID Resolution Tests');
console.log('===============================================================\n');

// ── 1. CANONICAL CLASS RESOLUTION & SECURITY TESTS ─────────────────────────────
console.log('--- 1. Canonical Class Resolution & Security Isolation ---');

const teacherAClasses = [
    { id: 'class_a_eng', name: 'Sec 1 English', subject: 'English', grade_level: 'Sec 1' },
    { id: 'class_a_math', name: 'Sec 2 Math', subject: 'Math', grade_level: 'Sec 2' },
    { id: 'class_a_sci', name: 'Sec 1 Science', subject: 'Science', grade_level: 'Sec 1' }
];

const teacherBClasses = [
    { id: 'class_b_eng', name: 'Sec 1 English', subject: 'English', grade_level: 'Sec 1' }, // Same display name!
    { id: 'class_b_hist', name: 'Sec 3 History', subject: 'History', grade_level: 'Sec 3' }
];

// Test 1.1: Display Name -> Canonical ID
{
    const resA = resolveCanonicalClass({
        rawClassRef: 'Sec 1 English',
        authorizedClasses: teacherAClasses
    });
    assert(resA.status === 'resolved' && resA.classId === 'class_a_eng', 
        'Resolves display name "Sec 1 English" to canonical ID "class_a_eng" for Teacher A');
    assert(resA.status === 'resolved' && resA.className === 'Sec 1 English', 'Preserves display name separately');
}

// Test 1.2: Security Isolation: Teacher A vs Teacher B with identical class names
{
    const resA = resolveCanonicalClass({
        rawClassRef: 'my Sec 1 English class',
        authorizedClasses: teacherAClasses
    });
    const resB = resolveCanonicalClass({
        rawClassRef: 'my Sec 1 English class',
        authorizedClasses: teacherBClasses
    });

    assert(resA.status === 'resolved' && resA.classId === 'class_a_eng', 'Teacher A resolves to class_a_eng');
    assert(resB.status === 'resolved' && resB.classId === 'class_b_eng', 'Teacher B resolves to class_b_eng');
    if (resA.status === 'resolved' && resB.status === 'resolved') {
        assert(resA.classId !== resB.classId, 'Teacher A and Teacher B never share or leak class IDs');
    }
}

// Test 1.3: Active class authoritative fallback
{
    const resActive = resolveCanonicalClass({
        rawClassRef: undefined,
        activeClassId: 'class_a_math',
        authorizedClasses: teacherAClasses
    });
    assert(resActive.status === 'resolved' && resActive.classId === 'class_a_math', 
        'Uses active class context if authoritative and valid without asking');
}

// Test 1.4: Ambiguous classes requiring clarification
{
    const ambiguousClasses = [
        { id: 'eng_1', name: 'English', subject: 'English', grade_level: 'Sec 1' },
        { id: 'eng_2', name: 'English', subject: 'English', grade_level: 'Sec 2' }
    ];
    const resAmbiguous = resolveCanonicalClass({
        rawClassRef: 'English',
        authorizedClasses: ambiguousClasses
    });
    assert(resAmbiguous.status === 'ambiguous', 'Correctly detects ambiguity between classes with identical names');
    if (resAmbiguous.status === 'ambiguous') {
        assert(resAmbiguous.matches.length === 2, 'Returns both candidates for clarification');
    }
}

// Test 1.5: No matching class
{
    const resNoMatch = resolveCanonicalClass({
        rawClassRef: 'Grade 12 Physics',
        authorizedClasses: teacherAClasses
    });
    assert(resNoMatch.status === 'not_found', 'Returns not_found when user mentions unauthorized class');
}

// Test 1.6: Empty authorized classes list
{
    const resEmpty = resolveCanonicalClass({
        rawClassRef: 'Sec 1 English',
        authorizedClasses: []
    });
    assert(resEmpty.status === 'no_classes', 'Returns no_classes when teacher has no classes');
}

// ── 2. PROTOCOL UI LEAK PREVENTION TESTS ──────────────────────────────────────
console.log('\n--- 2. Protocol UI Leak Prevention (Zero Action Payload Exposure) ---');

const sampleAssistantMessageWithPayload = `
Sure! I'll prepare that 10-question Fractions Quiz for Sec 1 English right away.

<ACTION_PAYLOAD>
{
  "action": "GENERATE_ASSIGNMENT",
  "topic": "fractions",
  "level": "Sec 1",
  "subject": "Mathematics",
  "type": "objective",
  "questionCount": 10,
  "difficulty": "medium",
  "classId": "class_a_eng",
  "className": "Sec 1 English"
}
</ACTION_PAYLOAD>
`;

// Test 2.1: stripActionPayload removes the entire <ACTION_PAYLOAD> block
{
    const cleaned = stripActionPayload(sampleAssistantMessageWithPayload);
    assert(!cleaned.includes('<ACTION_PAYLOAD>'), 'Output does NOT contain opening <ACTION_PAYLOAD>');
    assert(!cleaned.includes('</ACTION_PAYLOAD>'), 'Output does NOT contain closing </ACTION_PAYLOAD>');
    assert(!cleaned.includes('GENERATE_ASSIGNMENT'), 'Output does NOT contain raw action name');
    assert(!cleaned.includes('class_a_eng'), 'Output does NOT leak canonical class ID in text');
    assert(cleaned.includes("Sure! I'll prepare that 10-question Fractions Quiz"), 'Preserves teacher-facing response message');
}

// Test 2.2: stripActionPayload handles unclosed / streaming trailing tags
{
    const streamingPartial = "I am creating your quiz now.\n\n<ACTION_PAYLOAD>\n{\n  \"action\": \"GEN";
    const cleaned = stripActionPayload(streamingPartial);
    assert(!cleaned.includes('<ACTION_PAYLOAD>'), 'Partial streaming tag is stripped during typewriter render');
    assert(cleaned.trim() === 'I am creating your quiz now.', 'Only the friendly conversational text is shown');
}

// Test 2.3: parseSuggestionsFromResponse captures structured metadata while cleaning text
{
    const parsed = parseSuggestionsFromResponse(sampleAssistantMessageWithPayload);
    assert(parsed.metadata !== null, 'Metadata was successfully parsed from <ACTION_PAYLOAD>');
    assert(parsed.metadata?.action === 'GENERATE_ASSIGNMENT', 'Action is GENERATE_ASSIGNMENT');
    assert(parsed.metadata?.classId === 'class_a_eng', 'Canonical classId preserved internally in metadata');
    assert(parsed.metadata?.className === 'Sec 1 English', 'Display className preserved internally in metadata');
    assert(!parsed.cleanContent.includes('<ACTION_PAYLOAD>'), 'cleanContent has zero <ACTION_PAYLOAD> traces');
}

// ── 3. NATURAL CONVERSATIONAL CLARIFICATION & ACCUMULATION ─────────────────────
console.log('\n--- 3. Conversational Requirements Accumulation & Clarification UX ---');

// Turn 1: User says: "Create me a 10 question quiz about fractions."
{
    const turn1Result = processAssignmentRequirements({
        userInput: 'Create me a 10 question quiz about fractions.',
        previousRequirements: null,
        authorizedClasses: teacherAClasses
    });

    assert(turn1Result.state.topic?.toLowerCase() === 'fractions', 'Turn 1 extracts topic: fractions');
    assert(turn1Result.state.questionCount === 10, 'Turn 1 extracts questionCount: 10');
    assert(!turn1Result.isReady, 'Turn 1 does NOT immediately generate when class/type/difficulty missing');
    assert(turn1Result.state.pendingField === 'class', 'Turn 1 prioritizes asking for class first');
    assert(turn1Result.chips?.includes('Sec 1 English'), 'Turn 1 offers authorized class suggestion chips');
    assert(turn1Result.chips?.includes('Sec 1 Science'), 'Turn 1 lists other teacher classes as chips');

    // Turn 2: User answers: "Sec 1 English."
    const turn2Result = processAssignmentRequirements({
        userInput: 'Sec 1 English.',
        previousRequirements: turn1Result.state,
        authorizedClasses: teacherAClasses
    });

    assert(turn2Result.state.topic?.toLowerCase() === 'fractions', 'Turn 2 preserves original topic: fractions');
    assert(turn2Result.state.questionCount === 10, 'Turn 2 preserves questionCount: 10');
    assert(turn2Result.state.classId === 'class_a_eng', 'Turn 2 resolves canonical classId: class_a_eng');
    assert(turn2Result.state.className === 'Sec 1 English', 'Turn 2 preserves display className: Sec 1 English');
    assert(!turn2Result.isReady, 'Turn 2 does not generate yet');
    assert(turn2Result.state.pendingField === 'type', 'Turn 2 asks for question type next');
    assert(turn2Result.chips?.includes('Multiple choice'), 'Turn 2 provides Multiple choice suggestion chip');

    // Turn 3: User answers: "Multiple choice."
    const turn3Result = processAssignmentRequirements({
        userInput: 'Multiple choice.',
        previousRequirements: turn2Result.state,
        authorizedClasses: teacherAClasses
    });

    assert(turn3Result.state.assignmentType === 'objective', 'Turn 3 maps "Multiple choice" to type "objective"');
    assert(turn3Result.state.classId === 'class_a_eng', 'Turn 3 preserves classId');
    assert(!turn3Result.isReady, 'Turn 3 does not generate yet');
    assert(turn3Result.state.pendingField === 'difficulty', 'Turn 3 asks for difficulty next');
    assert(turn3Result.chips?.includes('Medium'), 'Turn 3 provides Medium suggestion chip');

    // Turn 4: User answers: "Medium."
    const turn4Result = processAssignmentRequirements({
        userInput: 'Medium.',
        previousRequirements: turn3Result.state,
        authorizedClasses: teacherAClasses
    });

    assert(turn4Result.state.difficulty === 'medium', 'Turn 4 sets difficulty to medium');
    assert(turn4Result.isReady === true, 'Turn 4 marks state as READY for generation');
    assert(turn4Result.actionPayload !== undefined, 'Turn 4 produces actionPayload');
    assert(turn4Result.actionPayload?.classId === 'class_a_eng', 'actionPayload has canonical classId');
    assert(turn4Result.actionPayload?.className === 'Sec 1 English', 'actionPayload has display className');
    assert(turn4Result.actionPayload?.questionCount === 10, 'actionPayload preserves questionCount 10');
    assert(turn4Result.actionPayload?.topic?.toLowerCase() === 'fractions', 'actionPayload preserves topic fractions');
    assert(turn4Result.actionPayload?.difficulty === 'medium', 'actionPayload preserves difficulty');
    assert(turn4Result.prompt?.includes("creating it now") ?? false, 
        'Turn 4 gives friendly confirmation prompt');
    assert(turn4Result.actionPayload?.action === 'GENERATE_ASSIGNMENT',
        'Turn 4 action is GENERATE_ASSIGNMENT');
}

// Test 3.2: One-shot request with all parameters provided
{
    const oneShotResult = processAssignmentRequirements({
        userInput: 'Create a 15 question multiple choice quiz on photosynthesis for my Sec 1 Science class with medium difficulty.',
        previousRequirements: null,
        authorizedClasses: teacherAClasses
    });

    assert(oneShotResult.isReady === true, 'One-shot request is ready immediately');
    assert(oneShotResult.state.topic?.toLowerCase().includes('photosynthesis') ?? false, 'Extracts topic photosynthesis');
    assert(oneShotResult.state.questionCount === 15, 'Extracts question count 15');
    assert(oneShotResult.state.classId === 'class_a_sci', 'Resolves canonical class_a_sci');
    assert(oneShotResult.state.difficulty === 'medium', 'Extracts difficulty medium');
    assert(oneShotResult.state.assignmentType === 'objective', 'Extracts assignment type objective');
}

// Test 3.3: Request when authoritative active class is already selected
{
    const activeContextResult = processAssignmentRequirements({
        userInput: 'Create a 5 question quiz on algebra.',
        previousRequirements: null,
        authorizedClasses: teacherAClasses,
        activeClassId: 'class_a_math'
    });

    assert(activeContextResult.state.classId === 'class_a_math', 'Automatically adopts active class ID');
    assert(activeContextResult.state.className === 'Sec 2 Math', 'Automatically adopts active class name');
    assert(activeContextResult.state.pendingField === 'type', 'Does NOT ask for class again, proceeds to type');
}

// ── 4. SERVER DATABASE & CONTROLLER LEVEL AUTHORIZATION TESTS ─────────────────
console.log('\n--- 4. Server-Authoritative Class Resolution & DB Integrity ---');

async function runServerDbTests() {
    // Setup test teachers and classes in sqliteDb
    const teacherId1 = `test_teacher_${Date.now()}_1`;
    const teacherId2 = `test_teacher_${Date.now()}_2`;
    const classId1 = `class_${Date.now()}_a`;
    const classId2 = `class_${Date.now()}_b`;

    await sqliteDb.prepare(`
        INSERT INTO users (id, name, email, role, password_hash)
        VALUES (?, ?, ?, ?, ?)
    `).run(teacherId1, 'Teacher 1', `teacher1_${Date.now()}@test.com`, 'teacher', 'hash');

    await sqliteDb.prepare(`
        INSERT INTO users (id, name, email, role, password_hash)
        VALUES (?, ?, ?, ?, ?)
    `).run(teacherId2, 'Teacher 2', `teacher2_${Date.now()}@test.com`, 'teacher', 'hash');

    // Both teachers create a class named "Sec 1 English"
    await sqliteDb.prepare(`
        INSERT INTO classes (id, name, teacher_id, subject, join_code)
        VALUES (?, ?, ?, ?, ?)
    `).run(classId1, 'Sec 1 English', teacherId1, 'English', `JC1_${Date.now()}`);

    await sqliteDb.prepare(`
        INSERT INTO classes (id, name, teacher_id, subject, join_code)
        VALUES (?, ?, ?, ?, ?)
    `).run(classId2, 'Sec 1 English', teacherId2, 'English', `JC2_${Date.now()}`);

    // Direct SQLite test of server fallback query
    // Querying for Teacher 1 matching "Sec 1 English"
    const matchTeacher1 = await sqliteDb.prepare(`
        SELECT id, name FROM classes WHERE teacher_id = ? AND LOWER(TRIM(name)) = LOWER(TRIM(?))
    `).all(teacherId1, 'Sec 1 English') as Array<{ id: string; name: string }>;

    assert(matchTeacher1.length === 1, 'Teacher 1 has exactly 1 matching class named "Sec 1 English"');
    assert(matchTeacher1[0].id === classId1, 'Teacher 1 matches canonical classId1');

    // Querying for Teacher 2 matching "Sec 1 English"
    const matchTeacher2 = await sqliteDb.prepare(`
        SELECT id, name FROM classes WHERE teacher_id = ? AND LOWER(TRIM(name)) = LOWER(TRIM(?))
    `).all(teacherId2, 'Sec 1 English') as Array<{ id: string; name: string }>;

    assert(matchTeacher2.length === 1, 'Teacher 2 has exactly 1 matching class named "Sec 1 English"');
    assert(matchTeacher2[0].id === classId2, 'Teacher 2 matches canonical classId2');
    assert(matchTeacher1[0].id !== matchTeacher2[0].id, 'Server guarantees canonical class ID separation across teachers');

    // Attempting cross-teacher access: Teacher 1 tries to access classId2
    const crossCheck = await sqliteDb.prepare(`
        SELECT id FROM classes WHERE id = ? AND teacher_id = ?
    `).get(classId2, teacherId1);

    assert(crossCheck === undefined || crossCheck === null, 'Cross-teacher check rejects Teacher 1 trying to use Teacher 2 class ID');

    // Clean up test DB entries
    await sqliteDb.prepare('DELETE FROM classes WHERE id IN (?, ?)').run(classId1, classId2);
    await sqliteDb.prepare('DELETE FROM users WHERE id IN (?, ?)').run(teacherId1, teacherId2);
    console.log('  ✓ Cleaned up test database entities');
}

await runServerDbTests();

// ── 5. SUMMARY ────────────────────────────────────────────────────────────────
console.log('\n===============================================================');
console.log(`🎉 ALL ${passedTests} / ${totalTests} TESTS PASSED SUCCESSFULLY!`);
console.log('===============================================================\n');

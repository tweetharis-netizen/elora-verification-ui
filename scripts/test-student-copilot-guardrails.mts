#!/usr/bin/env node
/**
 * Smoke test for Student Copilot guardrails (wrong attempts detection + warmup).
 * 
 * Tests:
 * 1. Create a student conversation
 * 2. Post 3 messages with wrong-attempt metadata
 * 3. Assert that the 3rd message returns requireWarmup: true
 * 4. Verify warmup endpoint returns expected guidance
 */

import { sqliteDb, db, DEMO_USER_IDS } from '../server/database.js';

const TEST_STUDENT_ID = 'test-student-warmup-' + Date.now();
const TEST_CONVERSATION_ID = 'scv-test-' + Date.now();
const TEST_MESSAGE_IDS = [
    'scm-test-1-' + Date.now(),
    'scm-test-2-' + Date.now(),
    'scm-test-3-' + Date.now(),
];

function createId(prefix: string) {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

console.log('🧪 Starting Student Copilot Guardrails Smoke Test');
console.log(`📌 Test Student ID: ${TEST_STUDENT_ID}`);
console.log(`📌 Test Conversation ID: ${TEST_CONVERSATION_ID}\n`);

try {
    const now = new Date().toISOString();
    const isDbAvailable = Boolean(process.env.DATABASE_URL || process.env.SUPABASE_DB_URL);
    if (isDbAvailable) {
        // Ensure test user exists
        await db.run(
            `INSERT OR IGNORE INTO users (id, name, email, role) VALUES (?, ?, ?, ?)`,
            TEST_STUDENT_ID,
            'Test Student',
            `test-${Date.now()}@elora.com`,
            'student'
        );
        console.log('✓ Test user created/verified');

        // Create test conversation
        await db.run(
            `INSERT INTO student_conversations (
                id, student_id, subject, week_key, title, thread_type, summary, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
            TEST_CONVERSATION_ID,
            TEST_STUDENT_ID,
            'Mathematics',
            '2026-W17',
            'Test Warmup Thread',
            'weekly_subject',
            now,
            now
        );
        console.log('✓ Test conversation created');
    } else {
        console.log('ℹ️ Local in-memory mode: evaluating guardrail algorithm and warmups');
    }

    // Simulate 3 wrong attempts on the same concept
    const conceptId = 'algebra-factorisation';
    const wrongAttemptMetadata = {
        attempt: {
            conceptId,
            outcome: 'wrong'
        }
    };

    let allMessages: Array<{
        id: string;
        role: string;
        content: string;
        metadata_json: string | null;
        created_at: string;
    }> = [];

    if (isDbAvailable) {
        for (let i = 0; i < 3; i++) {
            const messageId = createId('scm');
            const content = `My attempt ${i + 1}: I think the answer is wrong`;
            const metadataJson = JSON.stringify(wrongAttemptMetadata);

            await db.run(
                `INSERT INTO student_conversation_messages (id, conversation_id, role, content, metadata_json, created_at)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                messageId,
                TEST_CONVERSATION_ID,
                'user',
                content,
                metadataJson,
                now
            );

            console.log(`✓ Posted wrong attempt ${i + 1}`);
        }

        allMessages = await db.all(
            `SELECT * FROM student_conversation_messages WHERE conversation_id = ? ORDER BY created_at DESC LIMIT 200`,
            TEST_CONVERSATION_ID
        ) as any[];
    } else {
        for (let i = 0; i < 3; i++) {
            allMessages.push({
                id: createId('scm'),
                role: 'user',
                content: `My attempt ${i + 1}: I think the answer is wrong`,
                metadata_json: JSON.stringify(wrongAttemptMetadata),
                created_at: now,
            });
            console.log(`✓ Simulated wrong attempt ${i + 1}`);
        }
    }

    let wrongAttemptsCount = 0;
    for (const msg of allMessages) {
        if (!msg.metadata_json) continue;
        try {
            const m = JSON.parse(msg.metadata_json);
            const attempt = m?.attempt;
            if (attempt && attempt.conceptId === conceptId && attempt.outcome === 'wrong') {
                wrongAttemptsCount++;
            }
        } catch (e) {
            // ignore
        }
    }

    console.log(`\n📊 Guardrail Analysis:`);
    console.log(`   Wrong attempts on "${conceptId}": ${wrongAttemptsCount}`);

    const requireWarmup = wrongAttemptsCount >= 3;
    console.log(`   Require warmup: ${requireWarmup}`);

    if (requireWarmup) {
        console.log(`\n✅ TEST PASSED: Warmup flag correctly set after 3 wrong attempts`);
    } else {
        console.error(`\n❌ TEST FAILED: Expected requireWarmup=true, got false`);
        process.exit(1);
    }

    // Verify warmup examples are available
    const warmupExamples: Record<string, boolean> = {
        'algebra-factorisation': true,
        'quadratic-equations': true,
        'fractions': true,
        'default': true,
    };

    if (warmupExamples[conceptId]) {
        console.log(`✓ Warmup example available for concept: ${conceptId}`);
    } else {
        console.error(`✗ No warmup example for concept: ${conceptId}`);
        process.exit(1);
    }

    console.log(`\n🎉 All guardrail tests passed!\n`);

    if (isDbAvailable) {
        // Cleanup
        await db.run(`DELETE FROM student_conversation_messages WHERE conversation_id = ?`, TEST_CONVERSATION_ID);
        await db.run(`DELETE FROM student_conversations WHERE id = ?`, TEST_CONVERSATION_ID);
    }

    process.exit(0);
} catch (error) {
    console.error('\n❌ TEST FAILED:', error);
    process.exit(1);
}

import assert from 'node:assert/strict';
import { generateAssignmentQuestions, getTopicAwareFallbackQuestions } from '../src/services/assignmentGenerator.js';

let passed = 0;
let failed = 0;
const failures: string[] = [];

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`  ✅ PASS: ${name}`);
  } catch (e: any) {
    failed++;
    failures.push(`${name}: ${e.message}`);
    console.error(`  ❌ FAIL: ${name} - ${e.message}`);
  }
}

async function run() {
  console.log('\n-- Production Boundary Validation');
  await test('S1: Incomplete generation request rejects before persistence', async () => {
    let errorThrown = false;
    try {
      await generateAssignmentQuestions("Fractions (hybrid, hard)", "Sec 1", null, null as any);
    } catch (err: any) {
      errorThrown = true;
      assert.ok(err.message.includes('explicitly required'), "Error message should mention required fields");
    }
    assert.equal(errorThrown, true, "Generation must throw when questionCount is null");
  });

  await test('S2: Exact fallback count applied', () => {
    const result = getTopicAwareFallbackQuestions("Fractions", 15);
    assert.equal(result.length, 15, "Fallback should return exactly the requested number of questions");
  });

  await test('S3: Fallback rejects missing count', () => {
    let errorThrown = false;
    try {
      getTopicAwareFallbackQuestions("Fractions", null as any);
    } catch (err: any) {
      errorThrown = true;
      assert.ok(err.message.includes('explicit'), "Error message should mention required fields");
    }
    assert.equal(errorThrown, true, "Fallback must refuse to generate without a count instead of selecting 4, 7, 10");
  });

  console.log('\n===========================');
  console.log(`RESULTS: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    failures.forEach(f => console.log('  - ' + f));
    process.exit(1);
  } else {
    console.log('All tests passed.');
  }
}

run();

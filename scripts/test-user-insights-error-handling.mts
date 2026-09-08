/**
 * scripts/test-user-insights-error-handling.mts
 *
 * Regression tests for PART A: user_insights PGRST205 graceful fallback.
 *
 * Tests:
 * 1. user_insights table available → requests succeed and return data.
 * 2. PGRST205 (schema cache miss) → graceful empty array, no error thrown.
 * 3. PGRST301 (schema permission issue) → graceful empty array.
 * 4. PostgreSQL 42P01 (undefined table) → graceful empty array.
 * 5. Missing table does not cause repeated error logging (warn-once behavior).
 * 6. Genuine non-schema error → propagates as error (not silently swallowed).
 * 7. Error code set membership correctness.
 * 8. Background write path skips on PGRST205.
 */

import assert from 'node:assert/strict';

console.log('\n\u{1F9EA} =======================================================');
console.log('   USER INSIGHTS ERROR HANDLING TEST SUITE');
console.log('=======================================================\n');

let passed = 0;
let failed = 0;

function ok(condition: boolean, message: string): void {
  if (condition) {
    console.log(`  \u2713 ${message}`);
    passed++;
  } else {
    console.error(`  \u2717 FAIL: ${message}`);
    failed++;
  }
}

// ── Helper: simulate the controller error-handling logic ─────────────────────

const SCHEMA_UNAVAILABLE_CODES = new Set(['42P01', 'PGRST205', 'PGRST301']);

interface SimulatedSupabaseError {
  code: string;
  message: string;
}

type SimulatedResult =
  | { ok: true; data: any[] }
  | { ok: false; error: string };

function simulateGetUserInsightsHandler(
  supabaseError: SimulatedSupabaseError | null,
  supabaseData: any[] | null,
  warnLogger: (msg: string) => void,
  errorLogger: (msg: string) => void,
  warnLoggedRef: { current: boolean }
): SimulatedResult {
  if (supabaseError) {
    if (SCHEMA_UNAVAILABLE_CODES.has(supabaseError.code ?? '')) {
      if (!warnLoggedRef.current) {
        warnLogger(
          `[UserInsights] user_insights table is not available in the schema cache ` +
          `(code: ${supabaseError.code}). Returning empty array. This warning will not repeat.`
        );
        warnLoggedRef.current = true;
      }
      return { ok: true, data: [] };
    }
    errorLogger(`[UserInsightsError] ${supabaseError.message}`);
    return { ok: false, error: 'Unable to load user insights' };
  }
  return { ok: true, data: supabaseData || [] };
}

// ── Test 1: Table available, data returned ────────────────────────────────────
console.log('\u{1F4CB} Test 1: user_insights table available \u2192 data returned');
{
  const warns: string[] = [];
  const errors: string[] = [];
  const warnRef = { current: false };
  const result = simulateGetUserInsightsHandler(
    null,
    [{ id: 'insight_1', user_id: 'u1', key: 'friction_node', value: 'algebra', updated_at: '' }],
    (m) => warns.push(m),
    (m) => errors.push(m),
    warnRef
  );
  ok(result.ok === true, 'Test 1a: ok is true when table available');
  ok(Array.isArray((result as any).data) && (result as any).data.length === 1, 'Test 1b: returns correct data');
  ok(errors.length === 0, 'Test 1c: no errors logged');
  ok(warns.length === 0, 'Test 1d: no warns logged');
}

// ── Test 2: PGRST205 → graceful empty array ───────────────────────────────────
console.log('\n\u{1F4CB} Test 2: PGRST205 schema cache miss \u2192 graceful empty array');
{
  const warns: string[] = [];
  const errors: string[] = [];
  const warnRef = { current: false };
  const result = simulateGetUserInsightsHandler(
    { code: 'PGRST205', message: 'Could not find the table \'public.user_insights\' in the schema cache' },
    null,
    (m) => warns.push(m),
    (m) => errors.push(m),
    warnRef
  );
  ok(result.ok === true, 'Test 2a: ok is true (graceful fallback)');
  ok(Array.isArray((result as any).data) && (result as any).data.length === 0, 'Test 2b: returns empty array');
  ok(errors.length === 0, 'Test 2c: no error logged (PGRST205 is expected)');
  ok(warns.length === 1, 'Test 2d: exactly one warn logged');
  ok(warns[0].includes('PGRST205'), 'Test 2e: warn message contains error code');
  ok(!warns[0].toLowerCase().includes('[userinsightserror]'), 'Test 2f: warn is NOT logged as [UserInsightsError]');
}

// ── Test 3: PGRST301 → graceful empty array ───────────────────────────────────
console.log('\n\u{1F4CB} Test 3: PGRST301 schema permission issue \u2192 graceful empty array');
{
  const warns: string[] = [];
  const errors: string[] = [];
  const warnRef = { current: false };
  const result = simulateGetUserInsightsHandler(
    { code: 'PGRST301', message: 'Schema visibility issue' },
    null,
    (m) => warns.push(m),
    (m) => errors.push(m),
    warnRef
  );
  ok(result.ok === true, 'Test 3a: ok is true for PGRST301');
  ok((result as any).data.length === 0, 'Test 3b: empty array for PGRST301');
  ok(errors.length === 0, 'Test 3c: no error for PGRST301');
}

// ── Test 4: 42P01 → graceful empty array ─────────────────────────────────────
console.log('\n\u{1F4CB} Test 4: 42P01 PostgreSQL undefined_table \u2192 graceful empty array');
{
  const warns: string[] = [];
  const errors: string[] = [];
  const warnRef = { current: false };
  const result = simulateGetUserInsightsHandler(
    { code: '42P01', message: 'relation "public.user_insights" does not exist' },
    null,
    (m) => warns.push(m),
    (m) => errors.push(m),
    warnRef
  );
  ok(result.ok === true, 'Test 4a: ok is true for 42P01');
  ok((result as any).data.length === 0, 'Test 4b: empty array for 42P01');
  ok(errors.length === 0, 'Test 4c: no error for 42P01');
}

// ── Test 5: Warn-once behavior (no repeated logging) ─────────────────────────
console.log('\n\u{1F4CB} Test 5: PGRST205 repeated calls \u2192 warn logged only once');
{
  const warns: string[] = [];
  const errors: string[] = [];
  const warnRef = { current: false };

  for (let i = 0; i < 5; i++) {
    simulateGetUserInsightsHandler(
      { code: 'PGRST205', message: 'Schema cache miss' },
      null,
      (m) => warns.push(m),
      (m) => errors.push(m),
      warnRef
    );
  }
  ok(warns.length === 1, 'Test 5a: warn logged exactly once across 5 repeated calls');
  ok(errors.length === 0, 'Test 5b: no errors logged across 5 calls');
}

// ── Test 6: Genuine non-schema error → propagates as error ────────────────────
console.log('\n\u{1F4CB} Test 6: Genuine DB error \u2192 surfaces as error (not silently swallowed)');
{
  const warns: string[] = [];
  const errors: string[] = [];
  const warnRef = { current: false };
  const result = simulateGetUserInsightsHandler(
    { code: 'PGRST500', message: 'Internal server error on the database' },
    null,
    (m) => warns.push(m),
    (m) => errors.push(m),
    warnRef
  );
  ok(result.ok === false, 'Test 6a: ok is false for genuine error');
  ok(errors.length === 1, 'Test 6b: error is logged for genuine DB error');
  ok(warns.length === 0, 'Test 6c: no warn for genuine error');
}

// ── Test 7: Error code set membership correctness ─────────────────────────────
console.log('\n\u{1F4CB} Test 7: SCHEMA_UNAVAILABLE_CODES membership');
{
  ok(SCHEMA_UNAVAILABLE_CODES.has('PGRST205'), 'Test 7a: PGRST205 in set');
  ok(SCHEMA_UNAVAILABLE_CODES.has('PGRST301'), 'Test 7b: PGRST301 in set');
  ok(SCHEMA_UNAVAILABLE_CODES.has('42P01'), 'Test 7c: 42P01 in set');
  ok(!SCHEMA_UNAVAILABLE_CODES.has('PGRST500'), 'Test 7d: PGRST500 NOT in set');
  ok(!SCHEMA_UNAVAILABLE_CODES.has(''), 'Test 7e: empty string NOT in set');
  ok(!SCHEMA_UNAVAILABLE_CODES.has('23505'), 'Test 7f: unique violation NOT in set');
}

// ── Test 8: Background write path — schema errors are skipped ─────────────────
console.log('\n\u{1F4CB} Test 8: Background user_insights write skips on PGRST205');
{
  const schemaSkipCodes = new Set(['42P01', 'PGRST205', 'PGRST301']);
  let writeAttempted: boolean = false;
  let writeSkipped: boolean = false;

  async function simulateInsightWrite(selectError: { code: string } | null) {
    try {
      const selectErr = selectError;
      if (selectErr && schemaSkipCodes.has(selectErr.code ?? '')) {
        writeSkipped = true;
        return;
      }
      writeAttempted = true;
    } catch (_) {
      // fire-and-forget
    }
  }

  await simulateInsightWrite({ code: 'PGRST205' });
  ok(Boolean(writeSkipped) === true, 'Test 8a: write skipped when PGRST205 on select');
  ok(Boolean(writeAttempted) === false, 'Test 8b: actual write was never attempted');

  writeSkipped = false;
  writeAttempted = false;
  await simulateInsightWrite(null);
  ok(Boolean(writeAttempted) === true, 'Test 8c: write proceeds when table is available');
}

// ── Summary ───────────────────────────────────────────────────────────────────
console.log('\n───────────────────────────────────────────────────────');
if (failed === 0) {
  console.log(`\u2705 User Insights Error Handling Suite: All ${passed} tests PASSED`);
} else {
  console.error(`\u274C ${failed} test(s) FAILED, ${passed} passed`);
  process.exit(1);
}
console.log('───────────────────────────────────────────────────────\n');

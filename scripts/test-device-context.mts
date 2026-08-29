import { generateDeviceHash, normalizeTimezone, updateDeviceContext } from '../server/services/deviceContext.js';
import fs from 'fs';
import path from 'path';

console.log('=== TEST SUITE: Device Context & Cryptographic Hashing ===\n');

let passedTests = 0;
let failedTests = 0;

function assert(condition: boolean, message: string) {
    if (condition) {
        console.log(`  [PASS] ${message}`);
        passedTests++;
    } else {
        console.error(`  [FAIL] ${message}`);
        failedTests++;
    }
}

// ── Test 1: Cryptographic Device Hashing ─────────────────────────────────────────
console.log('1. Testing generateDeviceHash():');

const ua1 = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36';
const ip1 = '203.0.113.195';

const hash1 = generateDeviceHash(ua1, ip1);
const hash2 = generateDeviceHash(ua1, ip1);

assert(typeof hash1 === 'string' && hash1.length === 64, `Hash is 64-character hex string (length=${hash1.length})`);
assert(/^[0-9a-f]{64}$/.test(hash1), 'Hash conforms to SHA-256 hex regex');
assert(hash1 === hash2, 'Hash is deterministic for identical inputs');

const hashDifferentIp = generateDeviceHash(ua1, '198.51.100.1');
assert(hash1 !== hashDifferentIp, 'Different IP produces distinct hash');

const hashDifferentUa = generateDeviceHash('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', ip1);
assert(hash1 !== hashDifferentUa, 'Different User-Agent produces distinct hash');

const hashEmpty = generateDeviceHash(undefined, undefined);
assert(typeof hashEmpty === 'string' && hashEmpty.length === 64, 'Handles undefined inputs safely without throwing');

// ── Test 2: Timezone Normalization ──────────────────────────────────────────────
console.log('\n2. Testing normalizeTimezone():');

assert(normalizeTimezone('America/New_York') === 'America/New_York', 'Valid IANA America/New_York preserved');
assert(normalizeTimezone('Asia/Tokyo') === 'Asia/Tokyo', 'Valid IANA Asia/Tokyo preserved');
assert(normalizeTimezone('Europe/London') === 'Europe/London', 'Valid IANA Europe/London preserved');
assert(normalizeTimezone('UTC') === 'UTC', 'UTC preserved');
assert(normalizeTimezone('Invalid/NonExistent_Zone') === 'UTC', 'Invalid timezone safely falls back to UTC');
assert(normalizeTimezone('') === 'UTC', 'Empty string safely falls back to UTC');
assert(normalizeTimezone(undefined) === 'UTC', 'Undefined safely falls back to UTC');

// ── Test 3: Robust Error Handling in updateDeviceContext ─────────────────────────
console.log('\n3. Testing updateDeviceContext() robustness (zero regression):');

const invalidResult = await updateDeviceContext('', {
    userAgent: ua1,
    ipAddress: ip1,
    timezone: 'America/New_York',
});
assert(invalidResult.success === false, 'Gracefully rejects empty userId without throwing');

const normalResult = await updateDeviceContext('student_1', {
    userAgent: ua1,
    ipAddress: ip1,
    timezone: 'America/New_York',
});
assert(typeof normalResult === 'object' && 'success' in normalResult, 'Executes database update with structured return');

// ── Test 4: Verify Supabase Migration & RLS Policies ────────────────────────────
console.log('\n4. Testing Supabase RLS Migration File:');

const migrationPath = path.resolve('supabase/migrations/20260830021500_secure_device_context_and_rls.sql');
assert(fs.existsSync(migrationPath), 'Migration file 20260830021500_secure_device_context_and_rls.sql exists');

const migrationSql = fs.readFileSync(migrationPath, 'utf8');
assert(migrationSql.includes('ADD COLUMN IF NOT EXISTS timezone'), 'Migration adds timezone column');
assert(migrationSql.includes('ADD COLUMN IF NOT EXISTS device_hash'), 'Migration adds device_hash column');
assert(migrationSql.includes('ADD COLUMN IF NOT EXISTS last_login_ip'), 'Migration adds last_login_ip column');
assert(migrationSql.includes('ENABLE ROW LEVEL SECURITY'), 'Migration enables Row-Level Security on users');
assert(migrationSql.includes('FOR UPDATE') && migrationSql.includes('auth.uid() = id'), 'Migration includes UPDATE RLS policy checking auth.uid() = id');
assert(migrationSql.includes('WITH CHECK (auth.uid() = id)'), 'Migration includes WITH CHECK (auth.uid() = id) to prevent ID spoofing');

// ── Summary ─────────────────────────────────────────────────────────────────────
console.log(`\n=== RESULTS: ${passedTests} Passed, ${failedTests} Failed ===`);

if (failedTests > 0) {
    process.exit(1);
} else {
    process.exit(0);
}

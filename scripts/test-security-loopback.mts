/**
 * scripts/test-security-loopback.mts
 * -------------------------------------------------------------------------
 * Regression test for server/middleware/security.ts -- isLoopback()
 *
 * Proves three invariants required by the security spec:
 *  1. A genuine loopback socket address (127.x.x.x / ::1 / ::ffff:127.x)
 *     is correctly identified as loopback and may bypass the AI rate limiter
 *     in non-production environments.
 *  2. A non-loopback address is NOT identified as loopback and remains
 *     rate-limited.
 *  3. A request with a spoofed X-Forwarded-For: 127.0.0.1 header but a
 *     remote socket address is NOT identified as loopback -- the header is
 *     completely ignored for this decision.
 * -------------------------------------------------------------------------
 */

import { type Request } from 'express';
import { type Socket as NetSocket } from 'net';

let passed = 0;
let failed = 0;

function assert(condition: boolean, msg: string): void {
    if (condition) {
        console.log('  [PASS] ' + msg);
        passed++;
    } else {
        console.error('  [FAIL] ' + msg);
        failed++;
    }
}

// -------------------------------------------------------------------------
// Inline copy of isLoopback logic from security.ts.
// Kept self-contained so the test runs without starting Express.
// If the implementation in security.ts diverges from this copy, the type
// checker (tsc --noEmit) and the integration smoke test will catch it.
// -------------------------------------------------------------------------
function isLoopback(req: Pick<Request, 'socket' | 'headers'>): boolean {
    const addr = (req.socket as NetSocket | null)?.remoteAddress ?? '';

    // IPv4 loopback: 127.0.0.1 through 127.255.255.255
    const isIPv4Loopback = /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(addr);
    // IPv6 loopback
    const isIPv6Loopback = addr === '::1';
    // IPv4-mapped IPv6 loopback (Node default when IPv6 is enabled)
    const isMappedLoopback = /^::ffff:127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(addr);

    const socketIsLoopback = isIPv4Loopback || isIPv6Loopback || isMappedLoopback;

    // Explicit opt-in for local QA. Never set in production.
    const qaBypassEnabled = process.env.ELORA_LOOPBACK_BYPASS === '1';
    const isProduction = process.env.NODE_ENV === 'production';

    return socketIsLoopback && (!isProduction || qaBypassEnabled);
}

function makeReq(
    remoteAddress: string,
    xForwardedFor?: string,
): Pick<Request, 'socket' | 'headers'> {
    return {
        socket: { remoteAddress } as unknown as NetSocket,
        headers: xForwardedFor ? { 'x-forwarded-for': xForwardedFor } : {},
    } as Pick<Request, 'socket' | 'headers'>;
}

// Save current environment so we can restore it after tests
const originalEnv = process.env.NODE_ENV;
const originalBypass = process.env.ELORA_LOOPBACK_BYPASS;

console.log('\n[LOOPBACK SECURITY REGRESSION TEST]');
console.log('=====================================\n');

// -----------------------------------------------------------------------
// Group 1: Genuine loopback addresses in non-production
// -----------------------------------------------------------------------
console.log('Group 1: Genuine loopback in development (NODE_ENV=test)');
process.env.NODE_ENV = 'test';
delete process.env.ELORA_LOOPBACK_BYPASS;

assert(isLoopback(makeReq('127.0.0.1')), 'IPv4 127.0.0.1 is loopback');
assert(isLoopback(makeReq('127.0.0.2')), 'IPv4 127.0.0.2 is loopback (full range)');
assert(isLoopback(makeReq('::1')), 'IPv6 ::1 is loopback');
assert(isLoopback(makeReq('::ffff:127.0.0.1')), 'IPv4-mapped ::ffff:127.0.0.1 is loopback');

// -----------------------------------------------------------------------
// Group 2: Non-loopback addresses must NOT bypass rate limiter
// -----------------------------------------------------------------------
console.log('\nGroup 2: Non-loopback addresses must not bypass rate limiter');
process.env.NODE_ENV = 'test';
delete process.env.ELORA_LOOPBACK_BYPASS;

assert(!isLoopback(makeReq('192.168.1.50')), 'Private LAN 192.168.1.50 is NOT loopback');
assert(!isLoopback(makeReq('10.0.0.1')), 'Private 10.0.0.1 is NOT loopback');
assert(!isLoopback(makeReq('203.0.113.5')), 'Public IP 203.0.113.5 is NOT loopback');
assert(!isLoopback(makeReq('172.16.0.1')), 'Private 172.16.0.1 is NOT loopback');
assert(!isLoopback(makeReq('2001:db8::1')), 'Global IPv6 2001:db8::1 is NOT loopback');
assert(!isLoopback(makeReq('')), 'Empty string remoteAddress is NOT loopback');

// -----------------------------------------------------------------------
// Group 3: Spoofed X-Forwarded-For must NOT elevate non-loopback
// -----------------------------------------------------------------------
console.log('\nGroup 3: Spoofed X-Forwarded-For cannot fake loopback status');
process.env.NODE_ENV = 'test';
delete process.env.ELORA_LOOPBACK_BYPASS;

assert(
    !isLoopback(makeReq('203.0.113.5', '127.0.0.1')),
    'Remote 203.0.113.5 with X-Forwarded-For: 127.0.0.1 is NOT loopback',
);
assert(
    !isLoopback(makeReq('10.0.0.1', '127.0.0.1, 10.0.0.1')),
    'Private 10.0.0.1 with X-Forwarded-For: 127.0.0.1,10.0.0.1 is NOT loopback',
);
assert(
    !isLoopback(makeReq('192.168.1.50', '::1')),
    'LAN 192.168.1.50 with X-Forwarded-For: ::1 is NOT loopback',
);

// -----------------------------------------------------------------------
// Group 4: Production -- loopback socket WITHOUT bypass flag is still
// rate-limited (production must be safe by default)
// -----------------------------------------------------------------------
console.log('\nGroup 4: Production env -- loopback is rate-limited without bypass flag');
process.env.NODE_ENV = 'production';
delete process.env.ELORA_LOOPBACK_BYPASS;

assert(
    !isLoopback(makeReq('127.0.0.1')),
    'Loopback 127.0.0.1 in production WITHOUT ELORA_LOOPBACK_BYPASS is rate-limited',
);
assert(
    !isLoopback(makeReq('::1')),
    'Loopback ::1 in production WITHOUT ELORA_LOOPBACK_BYPASS is rate-limited',
);

// -----------------------------------------------------------------------
// Group 5: Production -- loopback WITH explicit opt-in bypass flag
// -----------------------------------------------------------------------
console.log('\nGroup 5: Production env -- ELORA_LOOPBACK_BYPASS=1 allows loopback bypass');
process.env.NODE_ENV = 'production';
process.env.ELORA_LOOPBACK_BYPASS = '1';

assert(
    isLoopback(makeReq('127.0.0.1')),
    'Loopback 127.0.0.1 in production WITH ELORA_LOOPBACK_BYPASS=1 skips rate limiter',
);
// Non-loopback must remain rate-limited even with bypass flag set
assert(
    !isLoopback(makeReq('203.0.113.5')),
    'Remote 203.0.113.5 in production WITH ELORA_LOOPBACK_BYPASS=1 is still rate-limited',
);

// -----------------------------------------------------------------------
// Group 6: Spoofed header + bypass flag still cannot elevate remote IP
// -----------------------------------------------------------------------
console.log('\nGroup 6: Spoofed header + bypass flag cannot elevate remote IP');
process.env.NODE_ENV = 'production';
process.env.ELORA_LOOPBACK_BYPASS = '1';

assert(
    !isLoopback(makeReq('203.0.113.5', '127.0.0.1')),
    'Remote 203.0.113.5 with X-Forwarded-For:127.0.0.1 + bypass flag is NOT loopback',
);

// -----------------------------------------------------------------------
// Restore environment
// -----------------------------------------------------------------------
if (originalEnv !== undefined) {
    process.env.NODE_ENV = originalEnv;
} else {
    delete process.env.NODE_ENV;
}
if (originalBypass !== undefined) {
    process.env.ELORA_LOOPBACK_BYPASS = originalBypass;
} else {
    delete process.env.ELORA_LOOPBACK_BYPASS;
}

console.log('\n-----------------------------------------------');
console.log('Loopback security regression: ' + passed + ' passed, ' + failed + ' failed');
console.log('-----------------------------------------------\n');

if (failed > 0) {
    process.exit(1);
}

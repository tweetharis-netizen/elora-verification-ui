import assert from 'node:assert/strict';

const originalNodeEnv = process.env.NODE_ENV;
const originalSecret = process.env.TURNSTILE_SECRET_KEY;
const originalFetch = globalThis.fetch;
let fetchCalled = false;

process.env.NODE_ENV = 'production';
delete process.env.TURNSTILE_SECRET_KEY;
globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error('fetch must not be called when production CAPTCHA configuration is missing');
}) as typeof fetch;

try {
    const { verifyTurnstileToken } = await import('../server/middleware/security.js');

    assert.equal(await verifyTurnstileToken('arbitrary-token'), false, 'Missing production secret must fail closed');
    assert.equal(fetchCalled, false, 'Missing production secret must not call the verifier');

    process.env.TURNSTILE_SECRET_KEY = '1x0000000000000000000000000000000AA';
    assert.equal(await verifyTurnstileToken('XXXX.DUMMY.TOKEN.XXXX'), false, 'Production must reject the known test secret');
    assert.equal(fetchCalled, false, 'Production must not call the verifier with the known test secret');

    process.env.NODE_ENV = 'test';
    delete process.env.TURNSTILE_SECRET_KEY;
    assert.equal(await verifyTurnstileToken('local-test-token'), true, 'Non-production may use the documented test secret');
    console.log('Turnstile production configuration tests passed.');
} finally {
    globalThis.fetch = originalFetch;
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    if (originalSecret === undefined) delete process.env.TURNSTILE_SECRET_KEY;
    else process.env.TURNSTILE_SECRET_KEY = originalSecret;
}

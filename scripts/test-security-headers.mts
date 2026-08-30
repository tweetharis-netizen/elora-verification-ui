/**
 * scripts/test-security-headers.mts
 * ─────────────────────────────────────────────────────────────────────────────
 * Deterministic Test Suite for Security Headers & Server Hardening
 *
 * Verifies:
 * 1. vercel.json contains complete, valid security headers (Permissions-Policy,
 *    HSTS, X-Content-Type-Options, X-Frame-Options, Referrer-Policy, and CSP).
 * 2. Permissions-Policy restricts sensitive APIs (camera, microphone, geolocation,
 *    interest-cohort, display-capture, etc.).
 * 3. Server technology disclosure headers (Server, X-Powered-By, X-Render-Origin-Server)
 *    are stripped via middleware & writeHead interceptors.
 * 4. Third-party integrations (PostHog, Cloudflare Turnstile, YouTube, Supabase,
 *    Google Fonts, Unsplash) remain explicitly allowed in CSP.
 * 5. server/index.ts and api/index.ts configurations are synchronized.
 * 6. Cloudflare Transform Rules and Edge Worker configs exist and are valid.
 * 7. public/_headers is defined for edge static deployments.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import fs from 'fs';
import path from 'path';

let passed = 0;
let failed = 0;

function assert(condition: boolean, msg: string) {
    if (condition) {
        console.log(`  ✓ ${msg}`);
        passed++;
    } else {
        console.error(`  ✗ FAIL: ${msg}`);
        failed++;
    }
}

console.log('\n🔒 =======================================================');
console.log('   SECURITY HEADERS & SERVER HARDENING TEST SUITE');
console.log('=======================================================\n');

// ── Test 1: vercel.json Security Headers ─────────────────────────────────────
console.log('📋 Test 1: vercel.json Configuration');
const vercelPath = path.resolve('vercel.json');
assert(fs.existsSync(vercelPath), 'vercel.json exists');

const vercelContent = fs.readFileSync(vercelPath, 'utf8');
let vercelJson: any = {};
try {
    vercelJson = JSON.parse(vercelContent);
    assert(true, 'vercel.json parses cleanly as valid JSON');
} catch (e: any) {
    assert(false, `vercel.json parse error: ${e.message}`);
}

assert(Array.isArray(vercelJson.headers), 'vercel.json defines headers array');
const globalHeaderRule = vercelJson.headers?.find((h: any) => h.source === '/(.*)');
assert(Boolean(globalHeaderRule), 'Global headers rule for "/(.*)" is defined');

const headerMap = new Map<string, string>();
if (globalHeaderRule?.headers) {
    for (const h of globalHeaderRule.headers) {
        headerMap.set(h.key.toLowerCase(), h.value);
    }
}

assert(headerMap.has('strict-transport-security'), 'HSTS header is present');
assert(headerMap.get('strict-transport-security')?.includes('max-age=31536000') === true, 'HSTS max-age is at least 1 year (31536000)');
assert(headerMap.get('strict-transport-security')?.includes('includeSubDomains') === true, 'HSTS includes subdomains');

assert(headerMap.has('x-content-type-options'), 'X-Content-Type-Options header is present');
assert(headerMap.get('x-content-type-options') === 'nosniff', 'X-Content-Type-Options is nosniff');

assert(headerMap.has('x-frame-options'), 'X-Frame-Options header is present');
assert(headerMap.get('x-frame-options') === 'SAMEORIGIN', 'X-Frame-Options is SAMEORIGIN');

assert(headerMap.has('referrer-policy'), 'Referrer-Policy header is present');
assert(headerMap.get('referrer-policy') === 'strict-origin-when-cross-origin', 'Referrer-Policy is strict-origin-when-cross-origin');

assert(headerMap.has('permissions-policy'), 'Permissions-Policy header is present');
const permPolicy = headerMap.get('permissions-policy') || '';
assert(permPolicy.includes('camera=()'), 'Permissions-Policy restricts camera');
assert(permPolicy.includes('microphone=()'), 'Permissions-Policy restricts microphone');
assert(permPolicy.includes('geolocation=()'), 'Permissions-Policy restricts geolocation');
assert(permPolicy.includes('interest-cohort=()'), 'Permissions-Policy restricts interest-cohort');
assert(permPolicy.includes('display-capture=()'), 'Permissions-Policy restricts display-capture');
assert(permPolicy.includes('payment=()'), 'Permissions-Policy restricts payment');
assert(permPolicy.includes('usb=()'), 'Permissions-Policy restricts usb');

assert(headerMap.has('content-security-policy'), 'Content-Security-Policy header is present');
const csp = headerMap.get('content-security-policy') || '';
assert(csp.includes('challenges.cloudflare.com'), 'CSP permits Cloudflare Turnstile challenges');
assert(csp.includes('posthog.com'), 'CSP permits PostHog analytics');
assert(csp.includes('youtube.com') || csp.includes('youtube-nocookie.com'), 'CSP permits YouTube embeds');
assert(csp.includes('supabase.co'), 'CSP permits Supabase endpoints');
assert(csp.includes('fonts.googleapis.com'), 'CSP permits Google Fonts styles');
assert(csp.includes('fonts.gstatic.com'), 'CSP permits Google Fonts assets');

// ── Test 2: Express Server Hardening (server/index.ts) ───────────────────────
console.log('\n📋 Test 2: Express Server Hardening (server/index.ts)');
const serverIndexPath = path.resolve('server/index.ts');
assert(fs.existsSync(serverIndexPath), 'server/index.ts exists');
const serverContent = fs.readFileSync(serverIndexPath, 'utf8');

assert(serverContent.includes("app.disable('x-powered-by')"), 'server/index.ts disables X-Powered-By');
assert(serverContent.includes("res.removeHeader('Server')"), 'server/index.ts strips Server response header');
assert(serverContent.includes("res.removeHeader('X-Powered-By')"), 'server/index.ts strips X-Powered-By header');
assert(serverContent.includes("res.removeHeader('X-Render-Origin-Server')"), 'server/index.ts strips X-Render-Origin-Server header');
assert(serverContent.includes('res.writeHead = function'), 'server/index.ts intercepts res.writeHead');
assert(serverContent.includes("'Permissions-Policy'"), 'server/index.ts sets Permissions-Policy header');
assert(serverContent.includes('strict-origin-when-cross-origin'), 'server/index.ts sets Referrer-Policy');
assert(serverContent.includes('hidePoweredBy: true'), 'server/index.ts enables Helmet hidePoweredBy');
assert(serverContent.includes('noSniff: true'), 'server/index.ts enables Helmet noSniff');
assert(serverContent.includes('maxAge: 31536000'), 'server/index.ts enables Helmet HSTS');

// ── Test 3: Vercel Serverless Function Hardening (api/index.ts) ──────────────
console.log('\n📋 Test 3: Vercel Function Hardening (api/index.ts)');
const apiIndexPath = path.resolve('api/index.ts');
assert(fs.existsSync(apiIndexPath), 'api/index.ts exists');
const apiContent = fs.readFileSync(apiIndexPath, 'utf8');

assert(apiContent.includes("app.disable('x-powered-by')"), 'api/index.ts disables X-Powered-By');
assert(apiContent.includes("res.removeHeader('Server')"), 'api/index.ts strips Server response header');
assert(apiContent.includes("res.removeHeader('X-Powered-By')"), 'api/index.ts strips X-Powered-By header');
assert(apiContent.includes("res.removeHeader('X-Render-Origin-Server')"), 'api/index.ts strips X-Render-Origin-Server header');
assert(apiContent.includes('res.writeHead = function'), 'api/index.ts intercepts res.writeHead');
assert(apiContent.includes("'Permissions-Policy'"), 'api/index.ts sets Permissions-Policy header');
assert(apiContent.includes('hidePoweredBy: true'), 'api/index.ts enables Helmet hidePoweredBy');

// ── Test 4: Cloudflare Edge Artifacts & Static Headers ───────────────────────
console.log('\n📋 Test 4: Cloudflare Edge Artifacts & Static Headers');
const publicHeadersPath = path.resolve('public/_headers');
assert(fs.existsSync(publicHeadersPath), 'public/_headers exists');
const publicHeadersContent = fs.readFileSync(publicHeadersPath, 'utf8');
assert(publicHeadersContent.includes('Strict-Transport-Security:'), 'public/_headers sets HSTS');
assert(publicHeadersContent.includes('Permissions-Policy:'), 'public/_headers sets Permissions-Policy');
assert(publicHeadersContent.includes('X-Content-Type-Options: nosniff'), 'public/_headers sets X-Content-Type-Options');

const cfRulesPath = path.resolve('cloudflare/transform-rules.json');
assert(fs.existsSync(cfRulesPath), 'cloudflare/transform-rules.json exists');
const cfRulesContent = fs.readFileSync(cfRulesPath, 'utf8');
const cfRulesJson = JSON.parse(cfRulesContent);
assert(Array.isArray(cfRulesJson.rules), 'cloudflare/transform-rules.json defines rules array');
assert(cfRulesJson.rules.some((r: any) => r.name.toLowerCase() === 'server' && r.action === 'remove'), 'Cloudflare transform rule removes Server header');

const cfWorkerPath = path.resolve('cloudflare/edge-worker.js');
assert(fs.existsSync(cfWorkerPath), 'cloudflare/edge-worker.js exists');
const cfWorkerContent = fs.readFileSync(cfWorkerPath, 'utf8');
assert(cfWorkerContent.includes("newHeaders.delete('server')"), 'Cloudflare worker deletes server header');
assert(cfWorkerContent.includes("newHeaders.delete('Server')"), 'Cloudflare worker deletes Server header');

const cfGuidePath = path.resolve('cloudflare/CLOUDFLARE_SECURITY_GUIDE.md');
assert(fs.existsSync(cfGuidePath), 'cloudflare/CLOUDFLARE_SECURITY_GUIDE.md exists');

// ── Test 5: Regression Invariants & Rewrites ─────────────────────────────────
console.log('\n📋 Test 5: Regression Invariants & Rewrites');
assert(Array.isArray(vercelJson.rewrites), 'vercel.json maintains SPA and API rewrites');
const apiRewrite = vercelJson.rewrites?.find((r: any) => r.source === '/api/(.*)');
assert(Boolean(apiRewrite), 'API rewrite /api/(.*) -> /api/index is preserved');
const spaRewrite = vercelJson.rewrites?.find((r: any) => r.source === '/(.*)');
assert(Boolean(spaRewrite), 'SPA rewrite /(.*) -> /index.html is preserved');

console.log('\n───────────────────────────────────────────────────────');
console.log(`Security headers test suite: ${passed} passed, ${failed} failed`);
console.log('───────────────────────────────────────────────────────\n');

if (failed > 0) {
    process.exit(1);
}

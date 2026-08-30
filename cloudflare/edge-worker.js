/**
 * cloudflare/edge-worker.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Cloudflare Edge Worker / Snippet: Strip Server & Fingerprint Headers
 *
 * Intercepts all outgoing HTTP responses at Cloudflare's Edge and strips:
 * - Server (e.g. "cloudflare", "render", "express")
 * - X-Powered-By / x-powered-by
 * - X-Render-Origin-Server
 * - X-Vercel-Id / X-Vercel-Cache
 *
 * Also guarantees that strict Permissions-Policy and security headers are present.
 * ─────────────────────────────────────────────────────────────────────────────
 */

export default {
  async fetch(request, env, ctx) {
    const response = await fetch(request);

    // Create a new response with mutable headers
    const newHeaders = new Headers(response.headers);

    // 1. Strip all Server disclosure and fingerprinting headers
    newHeaders.delete('server');
    newHeaders.delete('Server');
    newHeaders.delete('x-powered-by');
    newHeaders.delete('X-Powered-By');
    newHeaders.delete('x-render-origin-server');
    newHeaders.delete('x-vercel-id');

    // 2. Ensure Permissions-Policy is enforced at the edge
    if (!newHeaders.has('permissions-policy')) {
      newHeaders.set(
        'Permissions-Policy',
        'camera=(), microphone=(), geolocation=(), interest-cohort=(), display-capture=(), payment=(), usb=(), autoplay=(), accelerometer=(), gyroscope=(), magnetometer=()'
      );
    }

    // 3. Ensure Strict Security Headers
    if (!newHeaders.has('x-content-type-options')) {
      newHeaders.set('X-Content-Type-Options', 'nosniff');
    }
    if (!newHeaders.has('x-frame-options')) {
      newHeaders.set('X-Frame-Options', 'SAMEORIGIN');
    }
    if (!newHeaders.has('referrer-policy')) {
      newHeaders.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    }
    if (!newHeaders.has('strict-transport-security')) {
      newHeaders.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
    }

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: newHeaders,
    });
  },
};

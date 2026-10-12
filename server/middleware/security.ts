/**
 * server/middleware/security.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Centralised security middleware for the Elora platform.
 *
 * Provides:
 *  - Rate-limiter factories (auth, AI, waitlist, global)
 *  - Input sanitisation helper
 *  - Turnstile CAPTCHA server-side verifier
 *  - Security event logger
 * ─────────────────────────────────────────────────────────────────────────────
 */

import rateLimit from 'express-rate-limit';
import { Request, Response, NextFunction } from 'express';
import { randomUUID } from 'crypto';

// ── Rate Limiter Definitions ──────────────────────────────────────────────────

/**
 * Returns true ONLY when the TCP connection genuinely originates from the
 * loopback interface (127.x.x.x / ::1 / ::ffff:127.x.x.x).
 *
 * We intentionally read `req.socket.remoteAddress` — the actual IP assigned
 * by the OS for this TCP connection — instead of any header.  Headers such as
 * X-Forwarded-For, X-Real-IP, CF-Connecting-IP etc. are trivially spoofable
 * by any remote client and MUST NOT be trusted for security decisions.
 *
 * An optional ELORA_LOOPBACK_BYPASS=1 env-var allows local QA automation
 * (e.g. Playwright running against http://localhost) to opt-in explicitly.
 * That env-var is never set in production; the check is therefore safe.
 */
const isLoopback = (req: Request): boolean => {
    const addr = req.socket?.remoteAddress ?? '';

    // IPv4 loopback: 127.0.0.1 … 127.255.255.255
    const isIPv4Loopback = /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(addr);
    // IPv6 loopback
    const isIPv6Loopback = addr === '::1';
    // IPv4-mapped IPv6 loopback (Node default when IPv6 is enabled)
    const isMappedLoopback = /^::ffff:127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(addr);

    const socketIsLoopback = isIPv4Loopback || isIPv6Loopback || isMappedLoopback;

    // Explicit opt-in for local QA environments.  Never set in production.
    const qaBypassEnabled = process.env.ELORA_LOOPBACK_BYPASS === '1';

    return socketIsLoopback && (process.env.NODE_ENV !== 'production' || qaBypassEnabled);
};

/**
 * Strict limiter for authentication endpoints.
 * 10 attempts per IP per 15 minutes prevents brute-force credential stuffing.
 */
export const authRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    skip: isLoopback,
    message: { error: 'Too many authentication attempts. Please try again in 15 minutes.' },
    skipSuccessfulRequests: false,
});

/**
 * AI / LLM endpoints are expensive (API key cost, latency).
 * 30 requests per 10 minutes per IP is generous for real users but kills scrapers.
 */
export const aiRateLimiter = rateLimit({
    windowMs: 10 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    skip: isLoopback,
    message: { error: 'Too many AI requests. Please slow down and try again shortly.' },
});

/**
 * Waitlist / public lead-gen endpoint.
 * 3 submissions per IP per hour stops spam bots from flooding the inbox.
 */
export const waitlistRateLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 3,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many waitlist submissions from this address. Please try later.' },
});

/**
 * General API limiter applied to all routes as a safety net.
 * 500 requests per 15 minutes per IP.
 */
export const globalRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 500,
    standardHeaders: true,
    legacyHeaders: false,
    skip: isLoopback,
    message: { error: 'Too many requests. Please slow down.' },
});

// ── Input Sanitisation ────────────────────────────────────────────────────────

/**
 * Strips characters that could be used for XSS injection from a string.
 * All user-supplied strings that end up in HTML or DB should pass through this.
 */
export function sanitizeString(input: unknown): string {
    if (typeof input !== 'string') return '';
    return input
        .trim()
        .replace(/[<>]/g, '') // strip angle brackets (basic XSS shield)
        .slice(0, 512);       // hard cap to prevent oversized payloads
}

/**
 * Express middleware that sanitises common body fields on every request.
 * Works as an early-pass cleaner before route handlers receive the data.
 */
export function sanitizeInputs(req: Request, _res: Response, next: NextFunction): void {
    if (req.body && typeof req.body === 'object') {
        const sanitisable = ['name', 'email', 'role', 'id', 'fullName'];
        for (const key of sanitisable) {
            if (key in req.body) {
                (req.body as Record<string, unknown>)[key] = sanitizeString((req.body as Record<string, unknown>)[key]);
            }
        }
    }
    next();
}

/**
 * Assigns a unique request ID to req.requestId.
 */
export function generateRequestId(req: Request, _res: Response, next: NextFunction): void {
    (req as any).requestId = (req.headers['x-request-id'] as string) || randomUUID();
    next();
}

// ── Turnstile CAPTCHA Verifier ────────────────────────────────────────────────

const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/** 
 * Test secret: always succeeds in dev. Replace with real key from Cloudflare dashboard.
 * https://developers.cloudflare.com/turnstile/get-started/
 */
const TURNSTILE_TEST_SECRET = '1x0000000000000000000000000000000AA';

/**
 * Verifies a Turnstile token against Cloudflare's API.
 * Returns true if valid, false otherwise.
 */
export async function verifyTurnstileToken(token: string, remoteip?: string): Promise<boolean> {
    if (!token) return false;

    const configuredSecret = process.env.TURNSTILE_SECRET_KEY;
    const isProduction = process.env.NODE_ENV === 'production';

    // Test credentials must never silently become the production verifier.
    if (isProduction && (!configuredSecret || configuredSecret.startsWith('1x000') || configuredSecret.startsWith('YOUR_'))) {
        securityLog('CAPTCHA_CONFIG_ERROR', remoteip, { reason: 'missing_or_test_secret' });
        return false;
    }

    const secret = configuredSecret || TURNSTILE_TEST_SECRET;
    if (!isProduction && secret.startsWith('1x000')) {
        return true;
    }

    try {
        const params = new URLSearchParams({ secret, response: token });
        // remoteip is optional in Turnstile Siteverify; do not disclose full IPs to Cloudflare.

        const res = await fetch(TURNSTILE_VERIFY_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: params,
        });

        const data = (await res.json()) as { success: boolean; 'error-codes'?: string[] };

        if (!data.success) {
            securityLog('CAPTCHA_FAIL', remoteip, { codes: data['error-codes'] });
        }

        return data.success === true;
    } catch (err) {
        console.error('[security] Turnstile verification error:', err);
        return false;
    }
}

/**
 * Express middleware that enforces Turnstile verification on a route.
 * Expects `captchaToken` in `req.body`.
 * In development without a real key, the check is bypassed automatically.
 */
export async function requireCaptcha(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { captchaToken } = req.body ?? {};

    // Always enforce in production
    if (process.env.NODE_ENV === 'production' && !captchaToken) {
        res.status(400).json({ error: 'CAPTCHA is required.' });
        return;
    }

    if (captchaToken) {
        const clientIp = req.ip || req.socket.remoteAddress;
        const valid = await verifyTurnstileToken(captchaToken, clientIp);
        if (!valid) {
            securityLog('CAPTCHA_REJECTED', clientIp);
            res.status(400).json({ error: 'CAPTCHA verification failed. Please refresh and try again.' });
            return;
        }
    }

    next();
}

// ── Security Event Logger ─────────────────────────────────────────────────────

type SecurityEvent =
    | 'CAPTCHA_FAIL'
    | 'CAPTCHA_REJECTED'
    | 'CAPTCHA_CONFIG_ERROR'
    | 'RATE_LIMITED'
    | 'AUTH_SUCCESS'
    | 'AUTH_FAIL'
    | 'INVALID_INPUT';

/**
 * Lightweight security event logger.
 * In production, pipe this to a SIEM or logging service (e.g. Datadog, Logtail).
 */
export function anonymizeIpForLogging(ip?: string): string | undefined {
    if (!ip || typeof ip !== 'string') return undefined;
    const value = ip.trim();

    const mappedV4 = value.match(/^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3})\.\d{1,3}$/i);
    if (mappedV4) return `${mappedV4[1]}.0`;

    const ipv4 = value.match(/^(\d{1,3}\.\d{1,3}\.\d{1,3})\.\d{1,3}$/);
    if (ipv4) return `${ipv4[1]}.0`;

    if (value.includes(':')) {
        const groups = value.split(':').filter(Boolean);
        return groups.length > 0 ? `${groups.slice(0, 2).join(':')}::` : '::';
    }

    return 'redacted';
}

export function securityLog(event: SecurityEvent, ip?: string, meta?: Record<string, unknown>): void {
    const timestamp = new Date().toISOString();
    const entry = { timestamp, event, ip: anonymizeIpForLogging(ip) ?? 'unknown', ...meta };
    // Use stderr so security events are always visible regardless of log level.
    // IPs are truncated before writing to logs to match the platform's privacy promise.
    console.error(`[SECURITY] ${JSON.stringify(entry)}`);
}

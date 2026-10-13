import crypto from 'crypto';
import { supabase } from '../supabase.js';
import { anonymizeIpForLogging } from '../middleware/security.js';

export interface DeviceContextPayload {
    userAgent?: string;
    ipAddress?: string;
    timezone?: string;
}

/**
 * Creates a keyed HMAC-SHA-256 fingerprint from the user-agent and a coarse IP prefix.
 * Raw IPs are never stored. If a production secret is absent, a random ID is used
 * instead of a stable fingerprint so the app does not silently use a public salt.
 *
 * @param userAgent Raw User-Agent string from request headers
 * @param ip Client IP address
 * @returns A 64-character keyed fingerprint, or a random UUID when production hashing is not configured
 */
export function generateDeviceHash(userAgent?: string, ip?: string): string {
    const rawUa = (userAgent || '').trim();
    const coarseIp = anonymizeIpForLogging(ip) || '';
    const configuredSalt = process.env.DEVICE_HASH_SALT;
    const salt = configuredSalt || (process.env.NODE_ENV === 'production' ? '' : 'elora_dev_only_device_hash_salt');

    // Without a configured production secret, disable cross-session fingerprinting
    // rather than relying on a public, hard-coded salt.
    if (!salt) return crypto.randomUUID();

    return crypto
        .createHmac('sha256', salt)
        .update(`${rawUa}:${coarseIp}`)
        .digest('hex');
}

/**
 * Safely validates and standardizes a timezone string against IANA standards.
 * Falls back to 'UTC' if invalid or missing.
 */
export function normalizeTimezone(timezone?: string): string {
    if (!timezone || typeof timezone !== 'string') {
        return 'UTC';
    }

    const candidate = timezone.trim();
    if (!candidate) return 'UTC';

    try {
        // Validate against standard Intl API
        Intl.DateTimeFormat(undefined, { timeZone: candidate });
        return candidate;
    } catch {
        console.warn(`[DeviceContext] Invalid timezone "${candidate}", defaulting to UTC.`);
        return 'UTC';
    }
}

/**
 * Refactored, secure device context updater.
 * 
 * Guarantees:
 * 1. Keyed Device Fingerprinting: HMAC-SHA-256 uses a secret and coarse IP prefix; production has no stable fallback if the secret is missing.
 * 2. Strictly Parameterized Queries: Utilizes native Supabase client `.update()` avoiding SQL injection risks.
 * 3. Regression-Free Error Handling: Safe Try/Catch wraps execution, logging non-fatal warnings without crashing login or auth threads.
 *
 * @param userId Target user ID
 * @param context Device context metadata containing userAgent, ipAddress, and timezone
 */
export async function updateDeviceContext(
    userId: string,
    context: DeviceContextPayload
): Promise<{ success: boolean; error?: string }> {
    try {
        if (!userId || typeof userId !== 'string') {
            console.warn('[DeviceContext] Skipped device context update: missing or invalid userId');
            return { success: false, error: 'Invalid userId' };
        }

        const validTimezone = normalizeTimezone(context.timezone);
        const deviceHash = generateDeviceHash(context.userAgent, context.ipAddress);
        const ipAddress = anonymizeIpForLogging(context.ipAddress) || 'unknown';

        const updateData: {
            timezone: string;
            device_hash: string;
            last_login_ip: string;
        } = {
            timezone: validTimezone,
            device_hash: deviceHash,
            last_login_ip: ipAddress,
        };

        // Strictly parameterized update via native Supabase SDK
        const { error } = await supabase
            .from('users')
            .update(updateData)
            .eq('id', userId);

        if (error) {
            // Log as safe warning; do not throw or crash caller
            console.warn(`[DeviceContext] Database update notice for user ${userId}:`, error.message);
            return { success: false, error: error.message };
        }

        if (process.env.DEBUG_DEVICE_CONTEXT === 'true') {
            console.log(`[DeviceContext] Successfully updated context for user ${userId}`);
        }

        return { success: true };
    } catch (err: any) {
        // Defensive top-level catch: guarantees zero regressions in caller flow
        console.warn(`[DeviceContext] Safe error during device context update for user ${userId}:`, err?.message || err);
        return { success: false, error: err?.message || 'Unknown error' };
    }
}

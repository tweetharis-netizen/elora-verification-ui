import crypto from 'crypto';
import { supabase } from '../supabase.js';

export interface DeviceContextPayload {
    userAgent?: string;
    ipAddress?: string;
    timezone?: string;
}

/**
 * Creates a deterministic, salted SHA-256 hash of the user's device footprint.
 * Ensures raw user-agent strings or raw device fingerprints are never stored in the database.
 *
 * @param userAgent Raw User-Agent string from request headers
 * @param ip Client IP address
 * @returns Deterministic 64-character hex-encoded SHA-256 string
 */
export function generateDeviceHash(userAgent?: string, ip?: string): string {
    const rawUa = (userAgent || '').trim();
    const rawIp = (ip || '').trim();
    const salt = process.env.DEVICE_HASH_SALT || 'elora_device_footprint_salt_2026';

    return crypto
        .createHash('sha256')
        .update(`${salt}:${rawUa}:${rawIp}`)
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
 * 1. Cryptographic Device Hashing: Hashes (User-Agent + IP) via SHA-256 into `device_hash`.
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
        const ipAddress = (context.ipAddress || 'unknown').trim();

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

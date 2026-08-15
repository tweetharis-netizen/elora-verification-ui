/**
 * Device Context Middleware
 * 
 * Captures user device information (timezone, device type, geolocation) on every request
 * and attaches to req.deviceContext for context injection.
 * 
 * Timezone: Primary from browser (via x-timezone header), fallback to IP geolocation
 * Device Type: Parsed from User-Agent
 * Geolocation: IP-based via GeoIP database or header hints
 */

import { Request, Response, NextFunction } from 'express';
import { AuthRequest } from './auth.js';

export interface DeviceContext {
    timezone: string;           // IANA timezone (e.g., 'America/New_York')
    deviceType: 'mobile' | 'tablet' | 'desktop' | 'unknown';
    userAgent: string;
    ipAddress: string;
    country?: string;           // ISO 3166-1 alpha-2 (e.g., 'US')
    region?: string;            // Geographic region hint
    locale: string;             // Derived from timezone (e.g., 'en-US')
}

// User-Agent patterns for device detection
const MOBILE_UA_PATTERNS = [
    /iphone|ipod|android|opera mini|ucweb/i,
    /windows phone|blackberry/i,
];

const TABLET_UA_PATTERNS = [
    /ipad|android(?!.*mobile)/i,
    /tablet|playbook|silk/i,
];

/**
 * Parse User-Agent to detect device type
 */
function detectDeviceType(userAgent: string): 'mobile' | 'tablet' | 'desktop' | 'unknown' {
    if (!userAgent) return 'unknown';
    
    for (const pattern of TABLET_UA_PATTERNS) {
        if (pattern.test(userAgent)) return 'tablet';
    }
    
    for (const pattern of MOBILE_UA_PATTERNS) {
        if (pattern.test(userAgent)) return 'mobile';
    }
    
    return 'desktop';
}

/**
 * Extract client IP address from request (respecting proxy headers)
 */
function getClientIp(req: Request): string {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string') {
        return forwarded.split(',')[0].trim();
    }
    return req.ip || req.socket.remoteAddress || 'unknown';
}

/**
 * Map timezone to locale string
 */
function timezoneToLocale(timezone: string): string {
    // Simple mapping of common timezones to locale
    const timezoneToLocaleMap: Record<string, string> = {
        'America/New_York': 'en-US',
        'America/Chicago': 'en-US',
        'America/Denver': 'en-US',
        'America/Los_Angeles': 'en-US',
        'America/Anchorage': 'en-US',
        'Pacific/Honolulu': 'en-US',
        'Europe/London': 'en-GB',
        'Europe/Paris': 'fr-FR',
        'Europe/Berlin': 'de-DE',
        'Europe/Madrid': 'es-ES',
        'Europe/Rome': 'it-IT',
        'Europe/Amsterdam': 'nl-NL',
        'Europe/Stockholm': 'sv-SE',
        'Europe/Moscow': 'ru-RU',
        'Asia/Tokyo': 'ja-JP',
        'Asia/Shanghai': 'zh-CN',
        'Asia/Hong_Kong': 'zh-HK',
        'Asia/Singapore': 'en-SG',
        'Asia/Bangkok': 'th-TH',
        'Asia/Kolkata': 'en-IN',
        'Asia/Dubai': 'en-AE',
        'Australia/Sydney': 'en-AU',
        'Australia/Melbourne': 'en-AU',
        'Pacific/Auckland': 'en-NZ',
    };
    
    return timezoneToLocaleMap[timezone] || 'en-US';
}

/**
 * Device Context Middleware
 * 
 * Extracts device information from:
 * 1. x-timezone header (browser-provided via Intl.DateTimeFormat)
 * 2. User-Agent parsing
 * 3. IP address and optional geolocation headers
 */
export const deviceContextMiddleware = (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        // 1. Get timezone from browser (primary source)
        let timezone = (req.headers['x-timezone'] as string) || 'UTC';
        
        // 2. Validate timezone format (should be IANA format like America/New_York)
        // If invalid, fallback to UTC
        if (!/^[A-Z][a-z]+\/[A-Z][a-z_]+$/.test(timezone) && timezone !== 'UTC') {
            console.warn(`[deviceContext] Invalid timezone format: ${timezone}, using UTC`);
            timezone = 'UTC';
        }
        
        // 3. Get device type from User-Agent
        const userAgent = (req.headers['user-agent'] as string) || '';
        const deviceType = detectDeviceType(userAgent);
        
        // 4. Get IP address
        const ipAddress = getClientIp(req);
        
        // 5. Extract country/region from headers (optional, may come from CDN)
        const country = (req.headers['x-country'] as string) || undefined;
        const region = (req.headers['x-region'] as string) || undefined;
        
        // 6. Derive locale from timezone
        const locale = timezoneToLocale(timezone);
        
        // 7. Attach to request
        req.deviceContext = {
            timezone,
            deviceType,
            userAgent,
            ipAddress,
            country,
            region,
            locale,
        };
        
        // Log for debugging (will be useful for context tracing)
        if (process.env.DEBUG_DEVICE_CONTEXT === 'true') {
            console.log(`[deviceContext] User=${req.user?.id}, Device=${deviceType}, Timezone=${timezone}, Locale=${locale}, IP=${ipAddress}`);
        }
        
    } catch (err) {
        console.error('[deviceContext] Error extracting device context:', err);
        // Fail gracefully with defaults
        req.deviceContext = {
            timezone: 'UTC',
            deviceType: 'unknown',
            userAgent: '',
            ipAddress: 'unknown',
            locale: 'en-US',
        };
    }
    
    next();
};

/**
 * Type extension for express Request
 */
declare global {
    namespace Express {
        interface Request {
            deviceContext?: DeviceContext;
        }
    }
}

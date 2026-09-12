/**
 * Device Context Client Utility
 * 
 * Runs in the browser to capture device context (timezone, device type, locale)
 * and injects it into all requests to the backend via custom headers.
 * 
 * This ensures the server always has up-to-date device information for
 * timezone-aware responses and device-optimized formatting.
 */

export interface DeviceContextHeaders {
  'x-timezone': string;
  'x-device-type'?: string;
  'x-country'?: string;
  'x-region'?: string;
}

/**
 * Get user's timezone from browser
 * Uses Intl API which is widely supported (99%+ browsers)
 */
export function getTimezone(): string {
  try {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return timezone || 'UTC';
  } catch (error) {
    console.warn('[DeviceContext] Failed to detect timezone, falling back to UTC:', error);
    return 'UTC';
  }
}

/**
 * Detect device type from User-Agent (browser-side detection)
 * This is informational; the authoritative detection happens server-side
 */
export function detectDeviceType(): 'mobile' | 'tablet' | 'desktop' | 'unknown' {
  if (typeof navigator === 'undefined') return 'unknown';
  
  const ua = navigator.userAgent.toLowerCase();
  
  // Tablet detection (checks for iPad, Android tablets, etc.)
  if (/ipad|android(?!.*mobile)|tablet|playbook|silk/.test(ua)) {
    return 'tablet';
  }
  
  // Mobile detection
  if (/iphone|ipod|android|opera mini|windows phone|blackberry/.test(ua)) {
    return 'mobile';
  }
  
  return 'desktop';
}

/**
 * Get locale from browser
 */
export function getLocale(): string {
  try {
    // Try to get from navigator.language (most reliable)
    if (navigator.language) {
      return navigator.language;
    }
    
    // Fallback to Intl API
    return Intl.DateTimeFormat().resolvedOptions().locale || 'en-US';
  } catch (error) {
    return 'en-US';
  }
}

/**
 * Build device context headers for API requests
 */
export function buildDeviceContextHeaders(): DeviceContextHeaders {
  const headers: DeviceContextHeaders = {
    'x-timezone': getTimezone(),
  };
  
  // Optional: Add device type (informational)
  try {
    const deviceType = detectDeviceType();
    if (deviceType !== 'unknown') {
      headers['x-device-type'] = deviceType;
    }
  } catch (error) {
    // Ignore errors in device detection
  }
  
  return headers;
}

/**
 * Initialize device context injection
 * 
 * This sets up interceptors to automatically add device context headers
 * to all outgoing API requests. Call this once on app initialization.
 */
export function initializeDeviceContext(): void {
  if (typeof window === 'undefined') return; // Not in browser
  
  // Store device context globally for easy access
  const deviceContext = {
    timezone: getTimezone(),
    locale: getLocale(),
    deviceType: detectDeviceType(),
  };
  
  (window as any).__ELORA_DEVICE_CONTEXT__ = deviceContext;
  
  if (typeof process !== 'undefined' && process.env?.DEBUG_DEVICE_CONTEXT === 'true') {
    console.log('[DeviceContext] Initialized:', deviceContext);
  }
}

/**
 * Interceptor function for fetch API
 * Use this to automatically add device context headers to fetch requests
 */
export function withDeviceContext(
  input: RequestInfo | URL,
  init?: RequestInit
): [RequestInfo | URL, RequestInit] {
  const headers = {
    ...buildDeviceContextHeaders(),
    ...(init?.headers || {}),
  };
  
  return [input, { ...init, headers }];
}

/**
 * Helper for axios or similar HTTP clients
 * Returns an axios request interceptor function
 */
export function createFetchInterceptor() {
  return {
    request: (config: any) => {
      const headers = buildDeviceContextHeaders();
      Object.assign(config.headers, headers);
      return config;
    },
  };
}

/**
 * Get stored device context (populated by initializeDeviceContext)
 */
export function getStoredDeviceContext(): any {
  if (typeof window === 'undefined') return null;
  return (window as any).__ELORA_DEVICE_CONTEXT__ || null;
}

/**
 * Update device context (e.g., after timezone change)
 */
export function updateDeviceContext(): void {
  initializeDeviceContext();
  
  if (typeof process !== 'undefined' && process.env?.DEBUG_DEVICE_CONTEXT === 'true') {
    const ctx = getStoredDeviceContext();
    console.log('[DeviceContext] Updated:', ctx);
  }
}

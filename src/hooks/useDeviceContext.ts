/**
 * useDeviceContext Hook
 * 
 * Provides access to device context and automatic header injection
 * for API calls in React components.
 */

import { useEffect, useState } from 'react';
import { getStoredDeviceContext, updateDeviceContext } from '../lib/deviceContext';

export interface DeviceContext {
  timezone: string;
  locale: string;
  deviceType: 'mobile' | 'tablet' | 'desktop' | 'unknown';
}

/**
 * Hook to access device context in React components
 * 
 * Returns the device context object or null if not initialized
 */
export function useDeviceContext(): DeviceContext | null {
  const [context, setContext] = useState<DeviceContext | null>(() => {
    // Initialize from window on first render
    return getStoredDeviceContext();
  });

  useEffect(() => {
    // Ensure device context is initialized
    const ctx = getStoredDeviceContext();
    if (ctx) {
      setContext(ctx);
    }
  }, []);

  return context;
}

/**
 * Hook to trigger device context update (e.g., after timezone change)
 */
export function useUpdateDeviceContext() {
  return () => {
    updateDeviceContext();
    const updated = getStoredDeviceContext();
    return updated;
  };
}

/**
 * Hook to access specific device context values
 */
export function useTimezone(): string {
  const context = useDeviceContext();
  return context?.timezone || 'UTC';
}

export function useDeviceType(): DeviceContext['deviceType'] {
  const context = useDeviceContext();
  return context?.deviceType || 'unknown';
}

export function useLocale(): string {
  const context = useDeviceContext();
  return context?.locale || 'en-US';
}

/**
 * Hook to check if user is on mobile
 */
export function useIsMobile(): boolean {
  const deviceType = useDeviceType();
  return deviceType === 'mobile';
}

/**
 * Hook to check if user is on tablet
 */
export function useIsTablet(): boolean {
  const deviceType = useDeviceType();
  return deviceType === 'tablet';
}

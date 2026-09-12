/**
 * src/utils/userGreeting.ts
 *
 * Centralized display name & greeting resolver for Elora.
 * Strictly respects the display name lifecycle priority:
 * 1. Current persisted profile display name (from settingsService)
 * 2. Current preferred name (e.g. currentUser.preferredName established during onboarding)
 * 3. Valid current auth metadata / full name (currentUser.name)
 * 4. Safe fallback (e.g. "there", or role-appropriate default)
 *
 * Requirements:
 * - Trims whitespace.
 * - Discards empty or whitespace-only strings.
 * - Reactive across profile settings updates without requiring login/logout.
 */

import { CurrentUser, UserRole } from '../auth/AuthContext';
import { loadSettings } from '../services/settingsService';

/** Cleans a name string, returning null if empty or whitespace */
export function cleanName(name?: unknown): string | null {
  if (typeof name !== 'string') return null;
  const trimmed = name.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Resolves the single authoritative display name for a given user and role.
 * Works universally across Teacher, Student, and Parent.
 * Returns null if no valid authoritative display name exists.
 */
export function resolveDisplayName(
  currentUser?: (CurrentUser & { displayName?: string }) | null,
  role?: UserRole | null
): string | null {
  if (!currentUser) return null;

  const effectiveRole = role || currentUser?.role || 'teacher';

  // 1. Check user-isolated settings store (authoritative display name updated in settings)
  if (currentUser?.id) {
    try {
      const settings = loadSettings(effectiveRole, currentUser.id);
      const settingsName = cleanName(settings?.displayName);
      if (settingsName && !isPlaceholderName(settingsName)) {
        return settingsName;
      }
    } catch {
      // Gracefully handle server-side / test environments without localStorage
    }
  }

  // 2. Check user's explicit displayName property
  const explicitDisplayName = cleanName((currentUser as any)?.displayName);
  if (explicitDisplayName && !isPlaceholderName(explicitDisplayName)) {
    return explicitDisplayName;
  }

  // 3. Check user's preferredName (from onboarding or auth profile update)
  const preferredName = cleanName(currentUser?.preferredName);
  if (preferredName && !isPlaceholderName(preferredName)) {
    return preferredName;
  }

  // 4. Check auth metadata / full name
  const authName = cleanName(currentUser?.name);
  if (authName && !isPlaceholderName(authName)) {
    return authName;
  }

  return null;
}

function isPlaceholderName(name: string): boolean {
  const lower = name.toLowerCase();
  return (
    lower === 'authenticated user' ||
    lower === 'demo user' ||
    lower === 'user' ||
    lower === 'null' ||
    lower === 'undefined'
  );
}

/**
 * Resolves the display name for a given user, falling back to a safe role title or fallback string.
 */
export function getUserGreetingName(
  currentUser?: CurrentUser | null,
  role?: UserRole | null,
  fallback?: string
): string {
  const authoritative = resolveDisplayName(currentUser, role);
  if (authoritative) {
    return authoritative;
  }

  // Check custom fallback
  const cleanFallback = cleanName(fallback);
  if (cleanFallback) {
    return cleanFallback;
  }

  const effectiveRole = role || currentUser?.role;
  if (effectiveRole && ROLE_DEFAULT_FALLBACKS[effectiveRole]) {
    return ROLE_DEFAULT_FALLBACKS[effectiveRole];
  }
  return 'there';
}

export const ROLE_DEFAULT_FALLBACKS: Record<UserRole, string> = {
  teacher: 'Teacher',
  student: 'Student',
  parent: 'Parent',
};

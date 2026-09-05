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
 * Resolves the authoritative display name for a given user and role.
 */
export function getUserGreetingName(
  currentUser?: CurrentUser | null,
  role?: UserRole | null,
  fallback?: string
): string {
  const effectiveRole = role || currentUser?.role || 'teacher';

  // 1. Check current persisted profile display name (from settings, user-isolated)
  try {
    const settings = loadSettings(effectiveRole, currentUser?.id);
    const settingsName = cleanName(settings?.displayName);
    if (settingsName) {
      return settingsName;
    }
  } catch {
    // Gracefully handle server-side / test environments without storage
  }

  // 2. Check user's preferredName (from onboarding or auth profile update)
  const preferredName = cleanName(currentUser?.preferredName);
  if (preferredName) {
    return preferredName;
  }

  // 3. Check auth metadata / full name
  const authName = cleanName(currentUser?.name);
  if (authName) {
    return authName;
  }

  // 4. Check fallback or safe default
  const cleanFallback = cleanName(fallback);
  if (cleanFallback) {
    return cleanFallback;
  }

  return ROLE_DEFAULT_FALLBACKS[effectiveRole] || 'there';
}

export const ROLE_DEFAULT_FALLBACKS: Record<UserRole, string> = {
  teacher: 'Teacher',
  student: 'Student',
  parent: 'Parent',
};

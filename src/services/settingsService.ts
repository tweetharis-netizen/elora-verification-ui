import { UserSettings, UserRole } from '../lib/llm/types';
import { safeStorage } from '../utils/safeStorage';

const SETTINGS_KEY_PREFIX = 'elora_settings_';

const DEFAULT_SETTINGS = (role: UserRole): UserSettings => ({
  role,
  preferredTheme: 'light',
  copilotPreferences: {
    explanationLength: 'normal',
    tone: 'encouraging',
    showStepLabels: true,
  },
});

function mergeSettings(role: UserRole, stored?: Partial<UserSettings>): UserSettings {
  const defaults = DEFAULT_SETTINGS(role);
  return {
    ...defaults,
    ...(stored ?? {}),
    role,
    copilotPreferences: {
      ...defaults.copilotPreferences,
      ...(stored?.copilotPreferences ?? {}),
    },
  };
}

export const settingsService = {
  getSettings(role: UserRole, userId?: string): UserSettings {
    const safeUserId = (typeof userId === 'string' && userId.trim().length > 0) ? userId.trim() : null;

    // 1. If userId is provided, look up strictly in user-scoped storage
    if (safeUserId) {
      const userKey = `${SETTINGS_KEY_PREFIX}${safeUserId}_${role}`;
      const userStored = safeStorage.getItem(userKey);

      if (userStored) {
        try {
          return mergeSettings(role, JSON.parse(userStored));
        } catch (e) {
          console.warn('[settingsService] Failed to parse user settings:', e);
        }
      }

      // 2. One-time safe migration from legacy unscoped settings
      // Check if migration has already been executed for this user
      const migrationFlagKey = `elora_settings_migrated_${safeUserId}_${role}`;
      const alreadyMigrated = safeStorage.getItem(migrationFlagKey) === 'true';

      if (!alreadyMigrated) {
        const legacyKey = `${SETTINGS_KEY_PREFIX}${role}`;
        const legacyStored = safeStorage.getItem(legacyKey);

        if (legacyStored) {
          try {
            const parsedLegacy = JSON.parse(legacyStored);
            const migrated = mergeSettings(role, parsedLegacy);
            // Save to user-scoped key
            safeStorage.setJson(userKey, migrated);
            // Mark migration complete for this user
            safeStorage.setItem(migrationFlagKey, 'true');
            // Remove legacy unscoped key so it never leaks to other users on this device
            safeStorage.removeItem(legacyKey);
            return migrated;
          } catch (e) {
            console.warn('[settingsService] Failed to migrate legacy settings:', e);
          }
        }
        // Record that we checked legacy key so we don't repeat migration check
        safeStorage.setItem(migrationFlagKey, 'true');
      }

      return DEFAULT_SETTINGS(role);
    }

    // 3. Fall back for unauthenticated/guest session (isolated guest key)
    const guestKey = `elora_settings_guest_${role}`;
    const stored = safeStorage.getItem(guestKey) || safeStorage.getItem(`${SETTINGS_KEY_PREFIX}${role}`);
    if (!stored) return DEFAULT_SETTINGS(role);

    try {
      return mergeSettings(role, JSON.parse(stored));
    } catch (e) {
      console.warn('[settingsService] Failed to parse guest settings:', e);
      return DEFAULT_SETTINGS(role);
    }
  },

  saveSettings(settings: UserSettings, userId?: string): void {
    const normalized = mergeSettings(settings.role, settings);
    const safeUserId = (typeof userId === 'string' && userId.trim().length > 0) ? userId.trim() : null;

    if (safeUserId) {
      // Save strictly to user-scoped key (NEVER to shared unscoped key)
      const userKey = `${SETTINGS_KEY_PREFIX}${safeUserId}_${settings.role}`;
      safeStorage.setJson(userKey, normalized);
    } else {
      // Unauthenticated / guest session
      const guestKey = `elora_settings_guest_${settings.role}`;
      safeStorage.setJson(guestKey, normalized);
    }

    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent('elora-settings-updated', { detail: { ...normalized, userId: safeUserId } }));
      } catch (e) {
        console.warn('[settingsService] Failed to dispatch settings event:', e);
      }
    }
  },

  updateSettings(role: UserRole, updates: Partial<UserSettings>, userId?: string): UserSettings {
    const current = this.getSettings(role, userId);
    const updated: UserSettings = {
      ...current,
      ...updates,
      copilotPreferences: updates.copilotPreferences
        ? { ...current.copilotPreferences, ...updates.copilotPreferences }
        : current.copilotPreferences
    };
    this.saveSettings(updated, userId);
    return updated;
  }
};

export const loadSettings = (role: UserRole, userId?: string): UserSettings => settingsService.getSettings(role, userId);

export const saveSettings = (settings: UserSettings, userId?: string): void => {
  settingsService.saveSettings(settings, userId);
};


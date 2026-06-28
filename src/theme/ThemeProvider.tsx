import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { UserRole } from '../lib/llm/types';
import { loadSettings } from '../services/settingsService';
import { darkTheme, lightTheme, ThemeName, ThemeTokens } from './colors';

type ThemePreference = 'system' | 'light' | 'dark';

interface ThemeContextValue {
  themeName: ThemeName;
  theme: ThemeTokens;
  preferredTheme: ThemePreference;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function resolveTheme(preference: ThemePreference): ThemeName {
  if (preference === 'dark') return 'dark';
  if (preference === 'light') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyThemeToDocument(themeName: ThemeName, theme: ThemeTokens, role?: UserRole | null) {
  const root = document.documentElement;
  root.setAttribute('data-theme', themeName);
  root.style.setProperty('--elora-bg', theme.appBg);
  root.style.setProperty('--elora-surface-main', theme.cardBg);
  root.style.setProperty('--elora-surface-alt', theme.cardBgMuted);
  root.style.setProperty('--elora-border-subtle', theme.cardBorder);
  root.style.setProperty('--elora-text-strong', theme.textPrimary);
  root.style.setProperty('--elora-text-muted', theme.textSecondary);

  // Set role theme class globally
  root.classList.remove('theme-teacher', 'theme-student', 'theme-parent');
  if (role) {
    root.classList.add(`theme-${role}`);
  }
}

export function ThemeProvider({ role, children }: { role?: UserRole | null; children: React.ReactNode }) {
  const location = useLocation();
  const isPublicRoute = ['/', '/login', '/signup', '/forgot-password', '/our-story', '/verify'].includes(location.pathname) || location.pathname.startsWith('/auth');

  const activeRole = role;

  const [preferredTheme, setPreferredTheme] = useState<ThemePreference>(() => {
    if (!activeRole) return 'light';
    return loadSettings(activeRole).preferredTheme ?? 'light';
  });
  const [themeName, setThemeName] = useState<ThemeName>(() => {
    if (!activeRole) return 'light';
    return resolveTheme(loadSettings(activeRole).preferredTheme ?? 'light');
  });

  useEffect(() => {
    if (!activeRole) {
      setPreferredTheme('light');
      setThemeName('light');
      return;
    }

    const settings = loadSettings(activeRole);
    const preference = settings.preferredTheme ?? 'light';
    setPreferredTheme(preference);
    setThemeName(resolveTheme(preference));
  }, [activeRole]);

  useEffect(() => {
    const onSettingsUpdated = (event: Event) => {
      const detail = (event as CustomEvent).detail as { role?: UserRole; preferredTheme?: ThemePreference } | undefined;
      if (!activeRole || !detail || detail.role !== activeRole) return;
      const nextPreference = detail.preferredTheme ?? 'system';
      setPreferredTheme(nextPreference);
      setThemeName(resolveTheme(nextPreference));
    };

    window.addEventListener('elora-settings-updated', onSettingsUpdated as EventListener);
    return () => window.removeEventListener('elora-settings-updated', onSettingsUpdated as EventListener);
  }, [activeRole]);

  useEffect(() => {
    if (preferredTheme !== 'system') return;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const handleChange = (e: MediaQueryListEvent | MediaQueryList) => {
      setThemeName(e.matches ? 'dark' : 'light');
    };

    // Check current state first
    setThemeName(mediaQuery.matches ? 'dark' : 'light');

    // Use both addListener (legacy) and addEventListener (modern) for compatibility
    if (mediaQuery.addListener) {
      mediaQuery.addListener(handleChange);
    }
    mediaQuery.addEventListener('change', handleChange);

    return () => {
      if (mediaQuery.removeListener) {
        mediaQuery.removeListener(handleChange as any);
      }
      mediaQuery.removeEventListener('change', handleChange as any);
    };
  }, [preferredTheme]);

  const effectiveThemeName = isPublicRoute ? 'light' : themeName;
  const theme = effectiveThemeName === 'dark' ? darkTheme : lightTheme;

  useEffect(() => {
    applyThemeToDocument(effectiveThemeName, theme, activeRole);
  }, [effectiveThemeName, theme, activeRole]);

  const value = useMemo(
    () => ({
      themeName: effectiveThemeName,
      theme,
      preferredTheme,
    }),
    [effectiveThemeName, theme, preferredTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useEloraTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useEloraTheme must be used within ThemeProvider.');
  }
  return ctx;
}

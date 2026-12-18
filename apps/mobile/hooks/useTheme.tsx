import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type ThemeMode = 'light' | 'dark';

export interface ThemeColors {
  nsuNavy: string;
  nsuTeal: string;
  nsuTealLight: string;
  white: string;
  background: string;
  cardBackground: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  borderFocus: string;
  error: string;
  errorBg: string;
  success: string;
  successBg: string;
  warning: string;
  warningBg: string;
  info: string;
  infoBg: string;
  indigo: string;
  indigoBg: string;
}

export const LIGHT_COLORS: ThemeColors = {
  nsuNavy: '#0F2942',
  nsuTeal: '#009688',
  nsuTealLight: '#E0F2F1',
  white: '#FFFFFF',
  background: '#F8FAFC',
  cardBackground: '#FFFFFF',
  textPrimary: '#1E293B',
  textSecondary: '#64748B',
  textMuted: '#94A3B8',
  border: '#E2E8F0',
  borderFocus: '#009688',
  error: '#EF4444',
  errorBg: '#FEF2F2',
  success: '#10B981',
  successBg: '#ECFDF5',
  warning: '#F59E0B',
  warningBg: '#FFFBEB',
  info: '#3B82F6',
  infoBg: '#EFF6FF',
  indigo: '#4F46E5',
  indigoBg: '#EEF2FF',
};

export const DARK_COLORS: ThemeColors = {
  nsuNavy: '#0F2942',
  nsuTeal: '#14B8A6',
  nsuTealLight: '#134E4A',
  white: '#F8FAFC',
  background: '#020617',
  cardBackground: '#0F172A',
  textPrimary: '#F1F5F9',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',
  border: '#1E293B',
  borderFocus: '#14B8A6',
  error: '#F87171',
  errorBg: '#3F1D24',
  success: '#34D399',
  successBg: '#0F2E25',
  warning: '#FBBF24',
  warningBg: '#3A2A0A',
  info: '#60A5FA',
  infoBg: '#172554',
  indigo: '#A5B4FC',
  indigoBg: '#1E1B4B',
};

const THEME_STORAGE_KEY = 'smartadvisor_mobile_theme';

interface ThemeContextValue {
  theme: ThemeMode;
  isDark: boolean;
  colors: ThemeColors;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>('light');

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(THEME_STORAGE_KEY)
      .then((stored) => {
        if (mounted && (stored === 'light' || stored === 'dark')) {
          setThemeState(stored);
        }
      })
      .catch(() => {
        // Keep light theme if storage is unavailable.
      });
    return () => {
      mounted = false;
    };
  }, []);

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
    AsyncStorage.setItem(THEME_STORAGE_KEY, next).catch(() => {
      // Theme still applies for the current session.
    });
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((current) => {
      const next: ThemeMode = current === 'dark' ? 'light' : 'dark';
      AsyncStorage.setItem(THEME_STORAGE_KEY, next).catch(() => {
        // Theme still applies for the current session.
      });
      return next;
    });
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      isDark: theme === 'dark',
      colors: theme === 'dark' ? DARK_COLORS : LIGHT_COLORS,
      setTheme,
      toggleTheme,
    }),
    [theme, setTheme, toggleTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }
  return ctx;
}

'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';

export type Theme = 'light' | 'dark';

interface ToggleOrigin {
  x: number;
  y: number;
}

interface ThemeContextValue {
  theme: Theme;
  isDark: boolean;
  setTheme: (theme: Theme) => void;
  toggleTheme: (origin?: ToggleOrigin) => void;
}

const STORAGE_KEY = 'smartadvisor_theme';
const REVEAL_DURATION_MS = 520;

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readStoredTheme(): Theme {
  if (typeof window === 'undefined') return 'light';
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === 'dark' || stored === 'light') return stored;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function applyThemeToDocument(theme: Theme) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.add('crest-no-transitions');
  root.classList.toggle('dark', theme === 'dark');
  root.style.colorScheme = theme;
  if (typeof window !== 'undefined') {
    void window.getComputedStyle(root).opacity;
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        root.classList.remove('crest-no-transitions');
      });
    });
  } else {
    root.classList.remove('crest-no-transitions');
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>('light');
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const initial = readStoredTheme();
    setThemeState(initial);
    applyThemeToDocument(initial);
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY) return;
      if (event.newValue === 'dark' || event.newValue === 'light') {
        setThemeState(event.newValue);
        applyThemeToDocument(event.newValue);
      }
    };

    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: unknown; theme?: unknown } | null;
      if (
        data?.type === 'SMARTADVISOR_THEME_SYNC' &&
        (data.theme === 'dark' || data.theme === 'light')
      ) {
        setThemeState(data.theme);
        applyThemeToDocument(data.theme);
      }
    };

    window.addEventListener('storage', handleStorage);
    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('message', handleMessage);
    };
  }, []);

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
    applyThemeToDocument(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage can be unavailable in private browsing; theme still applies for the session.
    }
    if (typeof window !== 'undefined' && window.parent && window.parent !== window) {
      window.parent.postMessage(
        { type: 'SMARTADVISOR_THEME_SYNC', theme: next },
        window.location.origin
      );
    }
  }, []);

  const toggleTheme = useCallback(
    (origin?: ToggleOrigin) => {
      if (!hydrated) {
        const next: Theme = theme === 'dark' ? 'light' : 'dark';
        setTheme(next);
        return;
      }

      const next: Theme = theme === 'dark' ? 'light' : 'dark';
      const doc = document;
      const startViewTransition = (
        doc as Document & { startViewTransition?: Document['startViewTransition'] }
      ).startViewTransition?.bind(doc);
      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (typeof startViewTransition !== 'function' || prefersReducedMotion) {
        // Smooth CSS fallback: body colors transition via globals.css.
        setTheme(next);
        return;
      }

      const x = origin?.x ?? window.innerWidth - 28;
      const y = origin?.y ?? 28;
      const maxRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
      );

      const transition = startViewTransition(() => {
        flushSync(() => {
          setTheme(next);
        });
      });

      transition.ready
        .then(() => {
          document.documentElement.animate(
            {
              clipPath: [
                `circle(0px at ${x}px ${y}px)`,
                `circle(${maxRadius}px at ${x}px ${y}px)`,
              ],
            },
            {
              duration: REVEAL_DURATION_MS,
              easing: 'ease-in-out',
              fill: 'both',
              pseudoElement: '::view-transition-new(root)',
            }
          );
        })
        .catch(() => {
          // View transition aborted (e.g. rapid toggles) - theme is already applied.
        });
    },
    [hydrated, setTheme, theme]
  );

  const value = useMemo<ThemeContextValue>(
    () => ({ theme, isDark: theme === 'dark', setTheme, toggleTheme }),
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

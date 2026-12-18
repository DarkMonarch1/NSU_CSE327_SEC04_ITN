'use client';

import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from './ThemeProvider';

interface ThemeToggleProps {
  /** `dark` sits on navy headers; `light` sits on white/slate surfaces. */
  tone?: 'dark' | 'light';
  className?: string;
}

/**
 * Animated radial-spread Dark/Light toggle.
 * Shows a Moon in light mode (click to go dark) and a Sun in dark mode (click to go light).
 * The View Transitions API expands the new theme in a circle from the button coordinates.
 */
export function ThemeToggle({ tone = 'dark', className = '' }: ThemeToggleProps) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  const toneClasses =
    tone === 'dark'
      ? 'bg-white/10 border-white/20 text-white hover:bg-white/20'
      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-700';

  // Utility order in Tailwind puts `relative` after `fixed`, so avoid emitting
  // both when the caller positions the toggle explicitly (e.g. top-right login).
  const hasCustomPosition = /(?:^|\s)(?:fixed|absolute|sticky)(?:\s|$)/.test(className);

  return (
    <button
      type="button"
      onClick={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        toggleTheme({
          x: event.clientX || rect.left + rect.width / 2,
          y: event.clientY || rect.top + rect.height / 2,
        });
      }}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={`${hasCustomPosition ? '' : 'relative '}inline-flex items-center justify-center w-8 h-8 rounded-lg border transition-colors duration-300 cursor-pointer focus:outline-none focus:ring-2 focus:ring-nsu-teal ${toneClasses} ${className}`}
    >
      <span
        className={`absolute inset-0 flex items-center justify-center transition-all duration-500 ${
          isDark ? 'rotate-0 scale-100 opacity-100' : 'rotate-90 scale-0 opacity-0'
        }`}
      >
        <Sun className="w-4 h-4 text-amber-400" />
      </span>
      <span
        className={`absolute inset-0 flex items-center justify-center transition-all duration-500 ${
          isDark ? '-rotate-90 scale-0 opacity-0' : 'rotate-0 scale-100 opacity-100'
        }`}
      >
        <Moon className="w-4 h-4" />
      </span>
    </button>
  );
}

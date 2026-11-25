'use client';

import React from 'react';
import { useTheme } from './ThemeProvider';
import { Sun, Moon } from 'lucide-react';

interface ThemeToggleProps {
  className?: string;
}

export function ThemeToggle({ className = '' }: ThemeToggleProps) {
  const { theme, toggleTheme } = useTheme();

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={`Switch to ${theme === 'moonlight' ? 'Daylight (light)' : 'Moonlight (dark)'} theme`}
      className={`relative inline-flex items-center justify-center p-2 rounded-xl transition-all duration-200 border text-sm font-medium
        ${theme === 'moonlight'
          ? 'bg-moonlight-surface text-moonlight-muted hover:text-moonlight-text border-moonlight-border hover:bg-moonlight-surfaceMuted'
          : 'bg-daylight-surface text-daylight-muted hover:text-daylight-text border-daylight-border hover:bg-daylight-surfaceMuted'
        } ${className}`}
    >
      {theme === 'moonlight' ? (
        <Sun className="w-4 h-4 text-cadence-learning transition-transform duration-200 hover:rotate-45" aria-hidden="true" />
      ) : (
        <Moon className="w-4 h-4 text-cadence-admin transition-transform duration-200 hover:-rotate-12" aria-hidden="true" />
      )}
      <span className="sr-only">Toggle theme</span>
    </button>
  );
}


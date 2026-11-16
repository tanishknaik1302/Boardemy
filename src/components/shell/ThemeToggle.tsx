'use client';

import { useSyncExternalStore } from 'react';
import { applyThemeChoice, currentTheme, readThemeChoice, type ThemeChoice } from '@/lib/theme';
import { IconMoon, IconSun } from '../icons';
import { Segmented } from '../ui';

/**
 * One button that flips between light and dark. Which icon and label show is decided
 * by CSS from <html data-theme>, so the server render needs no theme and nothing flickers.
 */
export function ThemeToggle({ className }: { className?: string }) {
  return (
    <button type="button" className={className} title="Light or dark mode" onClick={() => applyThemeChoice(currentTheme() === 'light' ? 'dark' : 'light')}>
      <span className="when-dark" style={{ display: 'contents' }}>
        <IconSun size={16} />
        <span className="visually-hidden">Switch to light mode</span>
      </span>
      <span className="when-light" style={{ display: 'contents' }}>
        <IconMoon size={16} />
        <span className="visually-hidden">Switch to dark mode</span>
      </span>
    </button>
  );
}

function subscribe(onChange: () => void) {
  window.addEventListener('themechange', onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener('themechange', onChange);
    window.removeEventListener('storage', onChange);
  };
}

/** The full choice for Settings, including going back to the device setting. */
export function ThemeSetting() {
  const choice = useSyncExternalStore<ThemeChoice>(subscribe, readThemeChoice, () => 'system');
  return (
    <Segmented
      label="Appearance"
      value={choice}
      options={[
        { value: 'system', label: 'Match device' },
        { value: 'light', label: 'Light' },
        { value: 'dark', label: 'Dark' },
      ]}
      onChange={applyThemeChoice}
    />
  );
}

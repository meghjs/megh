import { signal } from '@angular/core';

// The Megh UI kit's theme toggle: System → Light → Dark, saved in
// localStorage. views/app.megh.html applies the saved one before first paint.
const KEY = 'megh-ui-future-theme';
const ORDER = ['system', 'light', 'dark'] as const;
export type Theme = (typeof ORDER)[number];
export const THEME_NAMES: Record<Theme, string> = { system: 'System', light: 'Light', dark: 'Dark' };

function saved(): Theme {
  const value = document.documentElement.getAttribute('data-theme');
  return value === 'light' || value === 'dark' ? value : 'system';
}

/** Module-level, so the choice survives page visits (each page has its own layout). */
export const theme = signal<Theme>(saved());

export function nextTheme() {
  const current = ORDER[(ORDER.indexOf(theme()) + 1) % ORDER.length];
  theme.set(current);
  const root = document.documentElement;
  if (current === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', current);
  try {
    if (current === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, current);
  } catch {}
}

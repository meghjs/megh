import { signal } from '@angular/core';

// The Megh UI kit's theme: System, Light or Dark, saved in localStorage.
// views/app.megh.html applies the saved one before first paint.
const KEY = 'megh-ui-future-theme';
const ORDER = ['system', 'light', 'dark'] as const;
export type Theme = (typeof ORDER)[number];
export const THEMES: { value: Theme; label: string; icon: string }[] = [
  { value: 'system', label: 'System', icon: 'i-monitor' },
  { value: 'light', label: 'Light', icon: 'i-sun' },
  { value: 'dark', label: 'Dark', icon: 'i-moon' },
];

function saved(): Theme {
  const value = document.documentElement.getAttribute('data-theme');
  return value === 'light' || value === 'dark' ? value : 'system';
}

/** Module-level, so the choice survives page visits (each page has its own layout). */
export const theme = signal<Theme>(saved());

export function setTheme(next: Theme) {
  theme.set(next);
  const root = document.documentElement;
  if (next === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', next);
  try {
    if (next === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, next);
  } catch {}
}

export function nextTheme() {
  setTheme(ORDER[(ORDER.indexOf(theme()) + 1) % ORDER.length]);
}

/** Whether the page shows dark right now (a System theme follows the OS). */
export function isDark() {
  const t = theme();
  return t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
}

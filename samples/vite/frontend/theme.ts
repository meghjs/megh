// Theme toggle from the Megh UI kit: System → Light → Dark, saved in
// localStorage. It runs from the module, since the CSP blocks inline scripts.
const KEY = 'megh-ui-future-theme';
const ORDER = ['system', 'light', 'dark'] as const;
const NAMES = { system: 'System', light: 'Light', dark: 'Dark' };
type Theme = (typeof ORDER)[number];

export function initTheme() {
  const root = document.documentElement;
  const label = document.getElementById('theme-label')!;
  let current: Theme = 'system';
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'light' || saved === 'dark') current = saved;
  } catch {}

  const apply = () => {
    if (current === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', current);
    label.textContent = NAMES[current];
  };
  apply();

  document.getElementById('theme-toggle')!.addEventListener('click', () => {
    current = ORDER[(ORDER.indexOf(current) + 1) % ORDER.length];
    apply();
    try {
      if (current === 'system') localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, current);
    } catch {}
  });
}

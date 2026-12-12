// Theme toggle: System → Light → Dark, saved in localStorage.
(() => {
  const root = document.documentElement;
  const label = document.getElementById('theme-label');
  const order = ['system', 'light', 'dark'];
  const names = { system: 'System', light: 'Light', dark: 'Dark' };
  let current = root.getAttribute('data-theme') || 'system';
  label.textContent = names[current];
  document.getElementById('theme-toggle').addEventListener('click', () => {
    current = order[(order.indexOf(current) + 1) % order.length];
    if (current === 'system') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', current);
    label.textContent = names[current];
    try {
      if (current === 'system') localStorage.removeItem('megh-ui-future-theme');
      else localStorage.setItem('megh-ui-future-theme', current);
    } catch {}
  });
})();

/**
 * The one HTML page, written without a view engine. It has no inline
 * <script>: the CSP allows scripts only from files, so everything the page
 * does lives in frontend/app.ts.
 */
export function renderPage(options: { title: string; viteTags: string; mode: string }): string {
  const { title, viteTags, mode } = options;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="light dark" />
    <title>${escapeHtml(title)}</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&family=Space+Grotesk:wght@400;500;600;700&display=swap" />
    ${viteTags}
  </head>
  <body>
    ${ICONS}
    <header class="app-header">
      <a href="/" class="header-box brand">
        <img data-logo alt="MeghJs" />
        <span class="brand-divider"></span>
        <span class="brand-name">Notes // Vite</span>
      </a>
      <div class="header-spacer"></div>
      <button class="header-box" id="theme-toggle" type="button">
        <svg class="icon"><use href="#i-moon"/></svg>
        <span><span class="line-1">Theme</span><span class="line-2" id="theme-label">System</span></span>
      </button>
    </header>

    <main class="page" data-mode="${escapeHtml(mode)}">
      <h1 class="page-title">Notes</h1>
      <p class="page-subtitle">Sent by a Megh controller. The browser code is built by Vite.</p>

      <div class="grid grid-3">
        <div class="card stat">
          <span class="stat-icon"><svg class="icon"><use href="#i-inbox"/></svg></span>
          <div><div class="stat-value" id="note-count">0</div><div class="stat-label">Notes</div></div>
        </div>
        <div class="card stat">
          <span class="stat-icon is-green"><svg class="icon"><use href="#i-activity"/></svg></span>
          <div><div class="stat-value mono">${escapeHtml(mode)}</div><div class="stat-label">Assets from</div></div>
        </div>
        <div class="card stat">
          <span class="stat-icon"><svg class="icon"><use href="#i-shield"/></svg></span>
          <div><div class="stat-value mono">CSP</div><div class="stat-label">No inline script</div></div>
        </div>
      </div>

      <div class="grid grid-2 notes-layout">
        <form class="card" id="note-form" novalidate>
          <div class="card-header"><h3>New note</h3></div>
          <div class="card-body stack">
            <div class="field">
              <label class="label" for="note-text">Text</label>
              <input class="input" id="note-text" name="text" placeholder="Something to remember" autocomplete="off" />
              <span class="help is-danger" id="note-error" hidden></span>
            </div>
          </div>
          <div class="card-footer">
            <span class="spacer"></span>
            <button class="btn btn-primary" type="submit"><svg class="icon"><use href="#i-plus"/></svg> Add note</button>
          </div>
        </form>

        <div class="card">
          <div class="card-header"><h3>All notes</h3></div>
          <ul class="list" id="note-list"></ul>
          <p class="card-body muted" id="note-empty" hidden>No notes yet.</p>
        </div>
      </div>
    </main>
  </body>
</html>`;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** The icons this page uses, from the Megh UI kit sprite. */
const ICONS = `<svg width="0" height="0" class="sprite" aria-hidden="true">
      <symbol id="i-plus" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></symbol>
      <symbol id="i-trash" viewBox="0 0 24 24"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></symbol>
      <symbol id="i-inbox" viewBox="0 0 24 24"><path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></symbol>
      <symbol id="i-activity" viewBox="0 0 24 24"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></symbol>
      <symbol id="i-shield" viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></symbol>
      <symbol id="i-moon" viewBox="0 0 24 24"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></symbol>
    </svg>`;

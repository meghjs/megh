/**
 * The `megh monit` dashboard: one self-contained page, no dependencies. It
 * reads `/api/snapshot`, `/api/stream` and `/api/traces[/:id]`, which the CLI
 * forwards to the app. Tabs: Overview, Traces, Routes and Logs, kept in the
 * URL hash (`#traces/<id>` opens one trace).
 */
import { MEGH_SHORT_LOGO } from "./monit-logo";

export const MONIT_PAGE = /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Megh monitor</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<style>
/* The Megh UI kit, futuristic edition (dark first): deep navy space with a
   faint grid, glass cards with a gradient hairline, neon edges in the logo's
   blues and red. Ported inline: this page is served as one string with a CSP
   that allows no outside styles or fonts, so the kit's fonts are used only
   if installed, with system fonts after them. */
:root {
  color-scheme: dark;
  --blue-700: #016ad3; --blue-500: #0183ef; --blue-300: #3ab3f4; --cyan: #5fd4ff; --red: #e40205; --red-glow: #ff2d4a;
  --gradient: linear-gradient(135deg, #016ad3 0%, #0183ef 45%, #3ab3f4 100%);
  --page: #040a13; --bg-grid: rgba(58, 179, 244, 0.06); --bg-glow-1: rgba(1, 131, 239, 0.22); --bg-glow-2: rgba(228, 2, 5, 0.10);
  --header: rgba(5, 12, 22, 0.72); --header-ink: #eaf6ff; --header-muted: #7f9bb5;
  --surface: rgba(14, 26, 42, 0.62); --surface-solid: #0c1726; --surface-2: rgba(58, 179, 244, 0.05);
  --border: rgba(58, 179, 244, 0.18); --border-strong: rgba(58, 179, 244, 0.32);
  --edge: linear-gradient(135deg, rgba(95, 212, 255, .55), rgba(1, 106, 211, .15) 40%, rgba(255, 255, 255, .04) 60%, rgba(58, 179, 244, .35));
  --shadow: 0 10px 30px -12px rgba(0, 0, 0, 0.7), inset 0 1px 0 rgba(255, 255, 255, 0.05);
  --ink: #f2f9ff; --text: #c6d6e6; --ink-2: #7f9bb5; --hover: rgba(58, 179, 244, 0.08);
  --input-bg: rgba(3, 9, 17, 0.7); --terminal: rgba(2, 6, 12, 0.85);
  --grid: rgba(58, 179, 244, 0.12); --axis: rgba(58, 179, 244, 0.35);
  --s1: #3ab3f4; --s2: #ff2d4a; --accent: #3ab3f4;
  --good: #19e3a6; --warning: #ffb547; --critical: #ff2d4a; --warn-ink: #ffb547;
  --focus-ring: 0 0 0 1px var(--blue-300), 0 0 0 4px rgba(58, 179, 244, .25), 0 0 20px rgba(58, 179, 244, .35);
  --blur: blur(14px) saturate(140%);
  --font: "Space Grotesk", "Segoe UI", system-ui, -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif;
  --mono: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font: 14px/1.5 var(--font);
}
/* Light: the kit's frosted version. Used when the OS is light and no theme
   was picked, or when the Theme button picks it. */
@media (prefers-color-scheme: light) {
  :root:where(:not([data-theme="dark"])) {
    color-scheme: light;
    --page: #eaf2fa; --bg-grid: rgba(1, 106, 211, 0.07); --bg-glow-1: rgba(58, 179, 244, 0.35); --bg-glow-2: rgba(228, 2, 5, 0.08);
    --header: rgba(6, 14, 26, 0.86);
    --surface: rgba(255, 255, 255, 0.66); --surface-solid: #ffffff; --surface-2: rgba(1, 106, 211, 0.05);
    --border: rgba(1, 106, 211, 0.16); --border-strong: rgba(1, 106, 211, 0.32);
    --edge: linear-gradient(135deg, rgba(58, 179, 244, .7), rgba(255, 255, 255, .6) 45%, rgba(1, 106, 211, .3));
    --shadow: 0 10px 30px -14px rgba(1, 63, 128, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.8);
    --ink: #06121f; --text: #20324a; --ink-2: #5a708a; --hover: rgba(1, 131, 239, 0.07);
    --input-bg: rgba(255, 255, 255, 0.85); --terminal: #f7fbff;
    --grid: rgba(1, 106, 211, 0.1); --axis: rgba(1, 106, 211, 0.3);
    --s1: #0183ef; --s2: #e40205; --accent: #016ad3;
    --good: #059b72; --warning: #c77700; --critical: #e40205; --warn-ink: #c77700;
  }
}
:root[data-theme="light"] {
  color-scheme: light;
  --page: #eaf2fa; --bg-grid: rgba(1, 106, 211, 0.07); --bg-glow-1: rgba(58, 179, 244, 0.35); --bg-glow-2: rgba(228, 2, 5, 0.08);
  --header: rgba(6, 14, 26, 0.86);
  --surface: rgba(255, 255, 255, 0.66); --surface-solid: #ffffff; --surface-2: rgba(1, 106, 211, 0.05);
  --border: rgba(1, 106, 211, 0.16); --border-strong: rgba(1, 106, 211, 0.32);
  --edge: linear-gradient(135deg, rgba(58, 179, 244, .7), rgba(255, 255, 255, .6) 45%, rgba(1, 106, 211, .3));
  --shadow: 0 10px 30px -14px rgba(1, 63, 128, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.8);
  --ink: #06121f; --text: #20324a; --ink-2: #5a708a; --hover: rgba(1, 131, 239, 0.07);
  --input-bg: rgba(255, 255, 255, 0.85); --terminal: #f7fbff;
  --grid: rgba(1, 106, 211, 0.1); --axis: rgba(1, 106, 211, 0.3);
  --s1: #0183ef; --s2: #e40205; --accent: #016ad3;
  --good: #059b72; --warning: #c77700; --critical: #e40205; --warn-ink: #c77700;
}

* { box-sizing: border-box; }
* { scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
html { background: var(--page); }
body {
  margin: 0; color: var(--text); min-height: 100vh;
  background:
    radial-gradient(900px 600px at 12% -10%, var(--bg-glow-1), transparent 60%),
    radial-gradient(700px 500px at 100% 110%, var(--bg-glow-2), transparent 60%),
    linear-gradient(var(--bg-grid) 1px, transparent 1px) 0 0 / 40px 40px,
    linear-gradient(90deg, var(--bg-grid) 1px, transparent 1px) 0 0 / 40px 40px,
    var(--page);
  background-attachment: fixed;
}
::selection { background: rgba(58, 179, 244, .35); }

/* Header: a glass bar with a light-beam bottom edge, navy in both themes. */
header {
  position: sticky; top: 0; z-index: 5; display: flex; flex-wrap: wrap; gap: 10px 18px; align-items: center;
  padding: 10px 24px; background: var(--header); color: var(--header-ink);
  backdrop-filter: var(--blur); -webkit-backdrop-filter: var(--blur);
}
header::after {
  content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 1px; opacity: .7;
  background: linear-gradient(90deg, transparent, var(--blue-300) 30%, var(--cyan) 50%, var(--blue-300) 70%, transparent);
  box-shadow: 0 0 12px var(--blue-300);
}
.brand { display: flex; align-items: center; gap: 12px; }
/* The short Megh logo. The header is navy in both themes, so the brand's
   dark-blue M is lightened and the red swoosh brightened to stay readable. */
.logo { display: grid; place-items: center; }
.logo svg { height: 40px; width: auto; display: block; filter: drop-shadow(0 0 10px rgba(58, 179, 244, .45)); }
.logo .mark-m { fill: #eaf6ff; }
.logo .mark-swoosh { fill: #ff2d4a; }
.brand-divider { width: 1px; align-self: stretch; background: linear-gradient(transparent, var(--blue-300), transparent); }
.brand h1 { font: 600 14px/1.2 var(--mono); letter-spacing: .08em; text-transform: uppercase; margin: 0;
  color: var(--cyan); text-shadow: 0 0 12px rgba(95, 212, 255, .6); }
.brand .target { font: 12px var(--mono); color: var(--header-muted); }
.pills { display: flex; gap: 6px; flex-wrap: wrap; }
.pill { font: 500 10.5px/1.4 var(--mono); text-transform: uppercase; letter-spacing: .06em; color: var(--header-muted);
  border: 1px solid rgba(95, 212, 255, .25); background: rgba(58, 179, 244, .06); border-radius: 4px; padding: 3px 8px; }
.spacer { flex: 1; }

/* Buttons and inputs: 6px corners, a glow on hover and focus. */
button, select, input { font: inherit; font-size: 13px; color: var(--ink); background: var(--input-bg);
  border: 1px solid var(--border-strong); border-radius: 6px; padding: 6px 12px;
  transition: border-color .15s, box-shadow .15s, background .15s; }
button { cursor: pointer; background: var(--surface-2); font-weight: 500; }
button:hover, select:hover, input:hover { border-color: var(--blue-300); box-shadow: 0 0 14px rgba(58, 179, 244, .25); }
button:focus-visible, select:focus-visible, input:focus-visible { outline: none; box-shadow: var(--focus-ring); }
button[aria-pressed="true"] { background: var(--gradient); color: #fff; border-color: rgba(95, 212, 255, .6);
  box-shadow: 0 0 14px rgba(58, 179, 244, .45); }
input::placeholder { color: var(--ink-2); opacity: .8; }
select option { background: var(--surface-solid); color: var(--ink); }
header button { color: var(--header-ink); background: rgba(58, 179, 244, .06); border-color: rgba(95, 212, 255, .3); }

.status { display: inline-flex; align-items: center; gap: 7px; font: 600 12px var(--mono); text-transform: uppercase; letter-spacing: .06em; }
.dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; flex: none; }
.status .dot, .svc .dot { box-shadow: 0 0 8px currentColor; }
.status.live .dot { animation: pulse 2s infinite; }
@keyframes pulse { 0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--good) 60%, transparent); } 70% { box-shadow: 0 0 0 8px transparent; } 100% { box-shadow: 0 0 0 0 transparent; } }
@media (prefers-reduced-motion: reduce) { .status.live .dot { animation: none; } }

main { padding: 24px 24px 56px; display: grid; gap: 18px; max-width: 1520px; margin: 0 auto; }
.section-title { font: 500 10.5px var(--mono); text-transform: uppercase; letter-spacing: .14em; color: var(--ink-2); margin: 10px 2px -6px; }
.section-title::before { content: "// "; color: var(--blue-300); }

/* Cards: glass with a gradient hairline edge. */
.card { position: relative; background: var(--surface); border-radius: 12px; box-shadow: var(--shadow); min-width: 0;
  backdrop-filter: var(--blur); -webkit-backdrop-filter: var(--blur); }
.card::before { content: ""; position: absolute; inset: 0; border-radius: inherit; padding: 1px; pointer-events: none;
  background: var(--edge);
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor;
  mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0); }
.card-head { display: flex; align-items: center; gap: 10px; padding: 14px 16px 12px 10px; }
.card-head .titles { flex: 1; min-width: 0; cursor: pointer; user-select: none; }
.card-head h2 { font-size: 15px; margin: 0; font-weight: 600; color: var(--ink); letter-spacing: -.01em; }
.card-head .sub { color: var(--ink-2); font-size: 12px; margin: 2px 0 0; }
.card-head .actions { display: flex; gap: 6px; align-items: center; }
.card-head .actions button { font-size: 12px; padding: 4px 10px; }
.toggle { border: 0; background: transparent; padding: 4px; border-radius: 6px; display: grid; place-items: center; color: var(--blue-300); box-shadow: none; }
.toggle:hover { background: var(--hover); box-shadow: none; }
.toggle svg { transition: transform 0.15s ease; filter: drop-shadow(0 0 4px rgba(58, 179, 244, .5)); }
.card.collapsed .toggle svg { transform: rotate(-90deg); }
.card.collapsed .card-body { display: none; }
.card.collapsed .card-head .actions .hide-collapsed { display: none; }
.card-body { padding: 0 18px 18px; }

/* Overview numbers: the kit's stat tiles, mono values with a soft glow. */
.kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; }
.kpi { position: relative; overflow: hidden; background: var(--surface-2); border: 1px solid var(--border); border-radius: 10px; padding: 14px 16px; }
.kpi::after { content: ""; position: absolute; right: -40px; top: -40px; width: 110px; height: 110px; border-radius: 999px;
  background: radial-gradient(circle, rgba(58, 179, 244, .22), transparent 70%); pointer-events: none; }
.kpi .label { font: 500 10.5px var(--mono); text-transform: uppercase; letter-spacing: .08em; color: var(--ink-2); }
.kpi .value { font: 500 26px/1.25 var(--mono); color: var(--ink); font-variant-numeric: tabular-nums; letter-spacing: -.02em;
  margin-top: 4px; text-shadow: 0 0 18px rgba(58, 179, 244, .35); }
.kpi .unit { font-size: 12px; color: var(--ink-2); font-weight: 500; margin-left: 4px; text-shadow: none; }

/* Charts */
.charts { display: grid; grid-template-columns: repeat(auto-fit, minmax(440px, 1fr)); gap: 18px; }
.chart { position: relative; }
.chart svg { display: block; width: 100%; height: 190px; overflow: visible; font-family: var(--mono); }
.chart svg .line { filter: drop-shadow(0 0 4px color-mix(in srgb, currentColor 60%, transparent)); }
.legend { display: flex; gap: 14px; font: 11px var(--mono); text-transform: uppercase; letter-spacing: .06em; color: var(--ink-2); margin-bottom: 8px; }
.legend span { display: inline-flex; align-items: center; gap: 6px; }
.legend i { width: 14px; height: 2px; border-radius: 1px; display: inline-block; box-shadow: 0 0 6px currentColor; }
.tip { position: absolute; pointer-events: none; background: var(--surface-solid); border: 1px solid var(--border-strong);
  border-radius: 8px; padding: 8px 11px; font: 12px var(--mono); box-shadow: 0 10px 28px -8px rgba(0, 0, 0, .5), 0 0 16px rgba(58, 179, 244, .2);
  white-space: nowrap; display: none; z-index: 2; color: var(--ink); }
.tip .t { color: var(--ink-2); margin-bottom: 4px; }
.tip .row { display: flex; gap: 14px; align-items: center; justify-content: space-between; }
.tip .row b { font-variant-numeric: tabular-nums; font-weight: 600; }
.tip i { width: 10px; height: 2px; display: inline-block; margin-right: 6px; vertical-align: middle; }

/* Tables: mono uppercase headings, a cyan marker on the hovered row. */
table { width: 100%; border-collapse: collapse; font-size: 13px; }
th { text-align: left; font: 500 10.5px var(--mono); text-transform: uppercase; letter-spacing: .1em; color: var(--ink-2);
  padding: 9px 10px; border-bottom: 1px solid var(--border); position: sticky; top: 0; background: var(--surface-solid); }
th.num, td.num { text-align: right; font-variant-numeric: tabular-nums; }
td.num { font-family: var(--mono); font-size: 12.5px; }
th[data-sort] { cursor: pointer; }
th[data-sort]:hover { color: var(--cyan); }
td { padding: 8px 10px; border-bottom: 1px solid var(--border); color: var(--text); }
tbody tr:last-child td { border-bottom: 0; }
tbody tr { transition: background .15s; }
tbody tr:hover { background: linear-gradient(90deg, rgba(58, 179, 244, .1), transparent 70%); box-shadow: inset 2px 0 0 var(--cyan); }

.cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(400px, 1fr)); gap: 18px; align-items: start; }
.services { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 10px; }
.svc { border: 1px solid var(--border); border-radius: 10px; padding: 10px 12px; background: var(--surface-2); transition: border-color .15s, box-shadow .15s; }
.svc:not(.off):hover { border-color: var(--border-strong); box-shadow: 0 0 14px rgba(58, 179, 244, .18); }
.svc .name { font-weight: 600; font-size: 13px; display: flex; gap: 8px; align-items: center; color: var(--ink); }
.svc .state { font: 10.5px var(--mono); text-transform: uppercase; letter-spacing: .06em; color: var(--ink-2); margin-top: 2px; }
.svc.off { opacity: 0.5; background: transparent; border-style: dashed; }
.svc .detail { font-size: 12px; color: var(--ink-2); overflow-wrap: anywhere; margin-top: 2px; }
.method { font: 600 10.5px var(--mono); letter-spacing: .04em; color: var(--accent); background: rgba(58, 179, 244, .1);
  border: 1px solid rgba(95, 212, 255, .35); border-radius: 4px; padding: 1px 6px; }
.mono { font-family: var(--mono); font-size: 12.5px; }
.scroll { max-height: 380px; overflow: auto; }

/* Logs: a terminal panel. */
.logbar { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; align-items: center; }
.logbar input[type="search"] { flex: 1; min-width: 180px; }
.logs { height: 440px; overflow: auto; font: 12.5px/1.6 var(--mono); border: 1px solid var(--border); border-radius: 10px;
  padding: 8px 0; background: var(--terminal); box-shadow: inset 0 0 24px rgba(0, 0, 0, .25); }
.log { display: grid; grid-template-columns: 76px 52px 1fr; gap: 10px; padding: 1px 14px; }
.log:hover { background: var(--hover); }
.log .time { color: var(--ink-2); }
.log .lvl { font-weight: 700; font-size: 11px; text-transform: uppercase; color: var(--blue-300); }
.log .msg { overflow-wrap: anywhere; white-space: pre-wrap; color: var(--text); }
.log .data { color: var(--ink-2); }
.log .lvl-trace, .log .lvl-debug { color: var(--ink-2); }
.log .lvl-warn { color: var(--warn-ink); } .log .lvl-error, .log .lvl-fatal { color: var(--critical); text-shadow: 0 0 8px color-mix(in srgb, var(--critical) 50%, transparent); }
.count { font: 500 10.5px/1.6 var(--mono); text-transform: uppercase; letter-spacing: .06em; color: var(--accent);
  background: rgba(58, 179, 244, .1); border: 1px solid rgba(95, 212, 255, .35); border-radius: 999px; padding: 1px 9px; font-variant-numeric: tabular-nums; }
.empty { color: var(--ink-2); font-size: 13px; padding: 12px 4px; }
.banner { position: relative; overflow: hidden; border-radius: 12px; padding: 12px 16px 12px 20px; display: none; color: var(--ink);
  background: linear-gradient(90deg, rgba(255, 45, 74, .14), var(--surface) 60%); border: 1px solid rgba(255, 45, 74, .4); }
.banner::before { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 3px; background: var(--critical); box-shadow: 0 0 12px var(--critical); }
.banner b { color: var(--critical); }

/* Tabs in the header: the kit's button group. */
.tabs { display: flex; gap: 3px; padding: 3px; border-radius: 9px; border: 1px solid rgba(95, 212, 255, .25); background: rgba(58, 179, 244, .05); }
header .tabs button { border: 1px solid transparent; background: transparent; color: var(--header-muted); padding: 5px 12px; font-weight: 500;
  box-shadow: none; display: inline-flex; gap: 6px; align-items: center; }
header .tabs button:hover { color: var(--header-ink); background: rgba(58, 179, 244, .1); border-color: transparent; box-shadow: none; }
header .tabs button[aria-selected="true"] { background: var(--gradient); color: #fff; border-color: rgba(95, 212, 255, .5);
  box-shadow: 0 0 14px rgba(58, 179, 244, .45); font-weight: 600; }
.tabs .n { font: 600 10px/1.6 var(--mono); padding: 0 6px; border-radius: 999px; background: var(--red); color: #fff; box-shadow: 0 0 8px rgba(255, 45, 74, .6); }
.tabs .n[hidden] { display: none; }
.view { display: grid; gap: 18px; min-width: 0; }
.view[hidden] { display: none; }
kbd { font: 10.5px var(--mono); border: 1px solid var(--border-strong); border-bottom-width: 2px; border-radius: 4px; padding: 0 5px; color: var(--ink-2); }

/* Traces */
.trace-layout { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); gap: 18px; align-items: start; }
@media (max-width: 1150px) { .trace-layout { grid-template-columns: minmax(0, 1fr); } }
.trace-detail-card { position: sticky; top: 76px; }
.trace-detail-card .card-body { max-height: calc(100vh - 160px); overflow: auto; }
@media (max-width: 1150px) { .trace-detail-card { position: static; } .trace-detail-card .card-body { max-height: none; } }
.toolbar { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-bottom: 12px; }
.toolbar input[type="search"] { flex: 1; min-width: 170px; }
.toolbar input[type="number"] { width: 104px; }
.chip { display: inline-flex; gap: 4px; align-items: center; font: 500 11px var(--mono); border: 1px solid rgba(95, 212, 255, .4);
  background: rgba(58, 179, 244, .1); color: var(--accent); border-radius: 999px; padding: 2px 3px 2px 10px; }
.chip button { padding: 0 6px; border: 0; background: transparent; box-shadow: none; color: inherit; font-size: 14px; line-height: 1.2; }
.scatter svg { display: block; width: 100%; height: 170px; font-family: var(--mono); overflow: visible; }
.scatter circle { cursor: pointer; }
.scatter-legend { display: flex; gap: 14px; font: 11px var(--mono); text-transform: uppercase; letter-spacing: .06em; color: var(--ink-2); margin-bottom: 8px; }
.scatter-legend i { width: 8px; height: 8px; border-radius: 50%; display: inline-block; margin-right: 6px; box-shadow: 0 0 6px currentColor; }
.trace-list { max-height: 640px; }
.trace-list td { padding: 7px 8px; vertical-align: middle; }
.trace-list th { padding: 9px 8px; }
.trace-list tbody tr { cursor: pointer; }
.trace-list tbody tr.selected { background: linear-gradient(90deg, rgba(58, 179, 244, .2), transparent 85%); box-shadow: inset 3px 0 0 var(--cyan); }
.trace-list .time { font: 12px var(--mono); color: var(--ink-2); white-space: nowrap; }
.path { font: 12.5px var(--mono); color: var(--ink); overflow-wrap: anywhere; }
.route-sub { font: 11px var(--mono); color: var(--ink-2); overflow-wrap: anywhere; }
.st { font: 600 11px var(--mono); padding: 1px 6px; border-radius: 4px; border: 1px solid; white-space: nowrap; }
.st-1, .st-2, .st-3 { color: var(--good); border-color: color-mix(in srgb, var(--good) 45%, transparent); background: color-mix(in srgb, var(--good) 10%, transparent); }
.st-4 { color: var(--warning); border-color: color-mix(in srgb, var(--warning) 45%, transparent); background: color-mix(in srgb, var(--warning) 10%, transparent); }
.st-5 { color: var(--critical); border-color: color-mix(in srgb, var(--critical) 50%, transparent); background: color-mix(in srgb, var(--critical) 12%, transparent);
  box-shadow: 0 0 10px color-mix(in srgb, var(--critical) 30%, transparent); }
.dur { display: flex; align-items: center; gap: 8px; justify-content: flex-end; font: 12px var(--mono); white-space: nowrap; color: var(--ink); }
.dur .bar { width: 56px; height: 4px; border-radius: 2px; background: var(--border); overflow: hidden; flex: none; }
.dur .bar i { display: block; height: 100%; background: var(--s1); box-shadow: 0 0 6px var(--s1); }
.dur.slow .bar i { background: var(--warning); box-shadow: 0 0 6px var(--warning); }
.dur.err .bar i { background: var(--critical); box-shadow: 0 0 6px var(--critical); }
.placeholder { display: grid; place-items: center; gap: 6px; min-height: 280px; color: var(--ink-2); text-align: center; padding: 20px; }
.placeholder b { color: var(--ink); font-weight: 600; }

.trace-title { display: flex; flex-wrap: wrap; gap: 8px 10px; align-items: center; }
.trace-title .path { font-size: 15px; font-weight: 600; }
.meta { display: flex; flex-wrap: wrap; gap: 6px 18px; font: 11.5px var(--mono); color: var(--ink-2); margin: 10px 0 14px; }
.meta b { color: var(--ink); font-weight: 500; }
.meta button { font-size: 10.5px; padding: 0 7px; margin-left: 6px; }
.facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(118px, 1fr)); gap: 10px; margin-bottom: 14px; }
.fact { border: 1px solid var(--border); border-radius: 8px; padding: 8px 10px; background: var(--surface-2); }
.fact .label { font: 500 10px var(--mono); text-transform: uppercase; letter-spacing: .08em; color: var(--ink-2); }
.fact .v { font: 500 17px/1.4 var(--mono); color: var(--ink); }
.err-box { position: relative; border: 1px solid rgba(255, 45, 74, .45); background: rgba(255, 45, 74, .08); border-radius: 8px;
  padding: 10px 12px 10px 16px; margin-bottom: 14px; color: var(--ink); overflow: hidden; }
.err-box::before { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 3px; background: var(--critical); box-shadow: 0 0 10px var(--critical); }
.err-box b { color: var(--critical); }
.err-box pre, .span-detail pre { margin: 8px 0 0; font: 11.5px/1.55 var(--mono); color: var(--ink-2); white-space: pre-wrap; overflow-wrap: anywhere; max-height: 200px; overflow: auto; }
.block-title { font: 500 10.5px var(--mono); text-transform: uppercase; letter-spacing: .12em; color: var(--ink-2); margin: 16px 0 8px; display: flex; gap: 14px; align-items: center; flex-wrap: wrap; }
.block-title::before { content: "// "; color: var(--blue-300); margin-right: -10px; }
.kinds { display: inline-flex; gap: 12px; text-transform: none; letter-spacing: 0; }
.kinds span { display: inline-flex; align-items: center; gap: 5px; }

/* Waterfall: one row per span, bars on a shared time axis. */
.wf { font: 12px var(--mono); border: 1px solid var(--border); border-radius: 10px; overflow: hidden; background: var(--surface-2); }
.wf-ruler, .wf-row { display: grid; grid-template-columns: minmax(140px, 36%) 1fr 76px; align-items: center; }
.wf-ruler { background: var(--surface-solid); border-bottom: 1px solid var(--border); color: var(--ink-2); font-size: 10.5px; height: 26px; }
.wf-ruler > span:first-child { padding-left: 10px; text-transform: uppercase; letter-spacing: .08em; }
.ticks { position: relative; height: 100%; }
.ticks span { position: absolute; top: 6px; transform: translateX(-50%); white-space: nowrap; }
.ticks span:first-child { transform: none; }
.ticks span:last-child { transform: translateX(-100%); }
.wf-row { min-height: 26px; cursor: pointer; border-bottom: 1px solid color-mix(in srgb, var(--border) 45%, transparent); }
.wf-row:last-child { border-bottom: 0; }
.wf-row:hover { background: var(--hover); }
.wf-row.sel { background: linear-gradient(90deg, rgba(58, 179, 244, .18), transparent); box-shadow: inset 3px 0 0 var(--cyan); }
.wf-name { display: flex; align-items: center; gap: 6px; padding: 3px 8px; min-width: 0; color: var(--ink); }
.wf-name .label { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.wf-name .caret { width: 14px; height: 14px; flex: none; display: grid; place-items: center; color: var(--ink-2); border: 0; background: none; padding: 0; box-shadow: none; font-size: 9px; }
.wf-name .caret:hover { color: var(--cyan); box-shadow: none; }
.wf-row.phase .wf-name { color: var(--ink-2); }
.wf-track { position: relative; height: 26px;
  background: linear-gradient(90deg, transparent calc(25% - .5px), var(--grid) calc(25% - .5px) calc(25% + .5px), transparent calc(25% + .5px) calc(50% - .5px), var(--grid) calc(50% - .5px) calc(50% + .5px), transparent calc(50% + .5px) calc(75% - .5px), var(--grid) calc(75% - .5px) calc(75% + .5px), transparent calc(75% + .5px)); }
.wf-bar { position: absolute; top: 7px; height: 12px; border-radius: 3px; min-width: 2px; background: var(--k); box-shadow: 0 0 8px color-mix(in srgb, var(--k) 55%, transparent); }
.wf-row.phase .wf-bar { top: 9px; height: 8px; opacity: .7; }
.wf-dur { text-align: right; padding-right: 10px; color: var(--ink-2); white-space: nowrap; }
.k-request { --k: var(--blue-500); }
.k-phase { --k: var(--s1); }
.k-span { --k: var(--cyan); }
.k-db { --k: var(--warning); }
.is-err { --k: var(--critical); }
.kind-dot { width: 8px; height: 8px; border-radius: 2px; background: var(--k); box-shadow: 0 0 6px color-mix(in srgb, var(--k) 60%, transparent); flex: none; }
.span-detail { margin-top: 14px; border: 1px solid var(--border-strong); border-radius: 10px; padding: 12px 14px; background: var(--surface-2); }
.span-detail h3 { margin: 0 0 4px; font-size: 14px; color: var(--ink); display: flex; gap: 8px; align-items: center; }
.span-detail .when { font: 11.5px var(--mono); color: var(--ink-2); margin-bottom: 8px; }
.attrs td { padding: 6px 8px; vertical-align: top; }
.attrs td:first-child { color: var(--ink-2); font-family: var(--mono); font-size: 12px; width: 38%; white-space: nowrap; }
.attrs td:last-child { font-family: var(--mono); font-size: 12px; overflow-wrap: anywhere; color: var(--ink); }
.trace-logs { max-height: 240px; overflow: auto; font: 12.5px/1.6 var(--mono); border: 1px solid var(--border); border-radius: 10px; padding: 6px 0; background: var(--terminal); }

/* Overview lists: recent errors, slowest requests. */
.items { display: grid; }
.item { display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto; gap: 10px; align-items: center; padding: 8px 8px;
  border-bottom: 1px solid var(--border); color: inherit; text-decoration: none; border-radius: 6px; transition: background .15s; }
.item:last-child { border-bottom: 0; }
.item:hover { background: linear-gradient(90deg, rgba(58, 179, 244, .1), transparent 80%); box-shadow: inset 2px 0 0 var(--cyan); }
.item .ago { font: 11px var(--mono); color: var(--ink-2); white-space: nowrap; }
a.go { font: 600 10.5px var(--mono); color: var(--accent); text-decoration: none; margin-left: 10px; white-space: nowrap; letter-spacing: .04em; }
a.go:hover { color: var(--cyan); text-shadow: 0 0 8px currentColor; }
#routes tr { cursor: pointer; }
.hint { font: 11px var(--mono); color: var(--ink-2); text-align: center; margin-top: 6px; }

/* Icon buttons and the log download menu. */
.icon-btn { display: inline-grid; place-items: center; width: 34px; height: 34px; padding: 0; }
.icon-btn svg { width: 17px; height: 17px; }
.card-head .actions .icon-btn { width: 30px; height: 30px; padding: 0; }
.card-head .actions .icon-btn svg { width: 15px; height: 15px; }
button svg { pointer-events: none; }
#theme svg { transition: transform .4s ease; }
#theme:hover svg { transform: rotate(-20deg); filter: drop-shadow(0 0 6px currentColor); }
.with-icon { display: inline-flex; align-items: center; gap: 7px; }
.with-icon svg { width: 15px; height: 15px; }
.menu { position: relative; }
.menu-list { position: absolute; right: 0; top: calc(100% + 6px); z-index: 10; width: 250px; display: grid; gap: 2px; padding: 6px;
  background: var(--surface-solid); border: 1px solid var(--border-strong); border-radius: 10px;
  box-shadow: 0 16px 40px -12px rgba(0, 0, 0, .6), 0 0 20px rgba(58, 179, 244, .18); }
.menu-list[hidden] { display: none; }
.menu-list .menu-note { font: 11px var(--mono); color: var(--ink-2); padding: 4px 8px 6px; }
.menu-list label { display: flex; gap: 8px; align-items: center; font-size: 12.5px; padding: 6px 8px; cursor: pointer; border-radius: 6px; }
.menu-list label:hover { background: var(--hover); }
.menu-list input[type="checkbox"] { accent-color: var(--blue-500); margin: 0; padding: 0; width: 15px; height: 15px; flex: none; box-shadow: none; }
.menu-list hr { border: 0; height: 1px; background: var(--border); margin: 4px 2px; }
.menu-list button[role="menuitem"] { display: flex; justify-content: space-between; align-items: center; gap: 12px; text-align: left;
  border: 0; background: transparent; box-shadow: none; padding: 7px 8px; }
.menu-list button[role="menuitem"]:hover, .menu-list button[role="menuitem"]:focus-visible { background: var(--hover); box-shadow: none; }
.menu-list button small { font: 11px var(--mono); color: var(--ink-2); }
</style>
</head>
<body>
<header>
  <div class="brand">
    <div class="logo">${MEGH_SHORT_LOGO}</div>
    <span class="brand-divider" aria-hidden="true"></span>
    <div><h1 id="app-name">Megh monitor</h1><div class="target" title="The app being watched">__MEGH_TARGET__</div></div>
  </div>
  <nav class="tabs" role="tablist" aria-label="Views">
    <button role="tab" data-view="overview" aria-selected="true" title="Overview (1)">Overview</button>
    <button role="tab" data-view="traces" aria-selected="false" title="Traces (2)">Traces<span class="n" id="tab-traces-n" hidden></span></button>
    <button role="tab" data-view="routes" aria-selected="false" title="Routes (3)">Routes</button>
    <button role="tab" data-view="logs" aria-selected="false" title="Logs (4)">Logs</button>
  </nav>
  <span class="spacer"></span>
  <span class="status" id="conn"><span class="dot" style="background:var(--warning);color:var(--warning)"></span><span>Connecting</span></span>
  <div class="pills"><span class="pill" id="m-env">–</span><span class="pill" id="m-pid">–</span><span class="pill" id="m-node">–</span><span class="pill" id="m-uptime">–</span></div>
  <button id="toggle-all" title="Collapse or expand every card on this tab">Collapse all</button>
  <button id="theme" class="icon-btn" title="Switch the theme" aria-label="Switch the theme"></button>
</header>

<main>
  <div class="banner" id="banner" role="alert"></div>

  <div class="view" data-view="overview">
  <section class="card" data-card="overview">
    <div class="card-head"><button class="toggle" aria-expanded="true" aria-label="Collapse"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      <div class="titles"><h2>Overview</h2><p class="sub">Current values, updated every second</p></div></div>
    <div class="card-body">
      <div class="kpis">
        <div class="kpi"><div class="label">Requests / s</div><div class="value" id="k-rps">–</div></div>
        <div class="kpi"><div class="label">p95 latency</div><div class="value"><span id="k-p95">–</span><span class="unit">ms</span></div></div>
        <div class="kpi"><div class="label">5xx rate, last minute</div><div class="value"><span id="k-err">–</span><span class="unit">%</span></div></div>
        <div class="kpi"><div class="label">Heap used</div><div class="value"><span id="k-heap">–</span><span class="unit">MB</span></div></div>
        <div class="kpi"><div class="label">CPU</div><div class="value"><span id="k-cpu">–</span><span class="unit">%</span></div></div>
        <div class="kpi"><div class="label">Event loop lag</div><div class="value"><span id="k-lag">–</span><span class="unit">ms</span></div></div>
      </div>
    </div>
  </section>

  <div class="section-title">Last 5 minutes</div>
  <section class="charts" id="charts" aria-label="Charts, last 5 minutes"></section>

  <div class="section-title">Requests to look at</div>
  <section class="cols">
    <div class="card" data-card="errors">
      <div class="card-head"><button class="toggle" aria-expanded="true" aria-label="Collapse"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        <div class="titles"><h2>Recent errors</h2><p class="sub">Requests that ended in a 5xx. Click one for its trace.</p></div>
        <div class="actions"><span class="count" id="o-err-count">–</span></div></div>
      <div class="card-body"><div class="items" id="o-errors"><div class="empty">Waiting for the app…</div></div></div>
    </div>
    <div class="card" data-card="slowest">
      <div class="card-head"><button class="toggle" aria-expanded="true" aria-label="Collapse"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        <div class="titles"><h2>Slowest requests</h2><p class="sub">Among the traces the app kept</p></div>
        <div class="actions"><a class="go" href="#traces">All traces →</a></div></div>
      <div class="card-body"><div class="items" id="o-slow"><div class="empty">Waiting for the app…</div></div></div>
    </div>
  </section>

  <div class="section-title">App</div>
  <section class="cols">
    <div class="card" data-card="services">
      <div class="card-head"><button class="toggle" aria-expanded="true" aria-label="Collapse"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        <div class="titles"><h2>Services</h2><p class="sub">What this app turned on with <span class="mono">app.use…()</span></p></div>
        <div class="actions"><span class="count" id="svc-count">–</span></div></div>
      <div class="card-body"><div class="services" id="services"><div class="empty">Waiting for the app…</div></div></div>
    </div>
    <div class="card" data-card="health">
      <div class="card-head"><button class="toggle" aria-expanded="true" aria-label="Collapse"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        <div class="titles"><h2>Health</h2><p class="sub">Readiness checks, refreshed every 5 seconds</p></div>
        <div class="actions"><span id="health-badge"></span></div></div>
      <div class="card-body"><div id="health"><div class="empty">Waiting for the app…</div></div></div>
    </div>
  </section>
  </div>

  <div class="view" data-view="traces" hidden>
  <section class="card" data-card="scatter">
    <div class="card-head"><button class="toggle" aria-expanded="true" aria-label="Collapse"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      <div class="titles"><h2>Requests over time</h2><p class="sub">Each dot is one request: higher is slower. Click a dot to open its trace.</p></div>
      <div class="actions"><span class="count" id="t-range">–</span></div></div>
    <div class="card-body">
      <div class="scatter-legend"><span><i style="background:var(--s1);color:var(--s1)"></i>2xx / 3xx</span><span><i style="background:var(--warning);color:var(--warning)"></i>4xx</span><span><i style="background:var(--critical);color:var(--critical)"></i>5xx</span></div>
      <div class="scatter"><svg id="t-scatter" role="img" aria-label="Request durations over time"></svg></div>
    </div>
  </section>
  <div class="trace-layout">
    <section class="card" data-card="traces">
      <div class="card-head"><button class="toggle" aria-expanded="true" aria-label="Collapse"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        <div class="titles"><h2>Traces</h2><p class="sub">Recent requests, newest first. <kbd>j</kbd> <kbd>k</kbd> to step through.</p></div>
        <div class="actions"><span class="count" id="t-count">–</span></div></div>
      <div class="card-body">
        <div class="toolbar">
          <input id="t-q" type="search" placeholder="Search path, route, trace or request id" aria-label="Search traces">
          <select id="t-status" aria-label="Status">
            <option value="all">All statuses</option><option value="2">2xx</option><option value="3">3xx</option><option value="4">4xx</option><option value="5">5xx</option>
          </select>
          <input id="t-min" type="number" min="0" step="1" placeholder="Min ms" aria-label="Slower than, in ms">
          <button id="t-pause" aria-pressed="false" title="Stop new requests from moving the list">Pause</button>
          <span id="t-route"></span>
        </div>
        <div class="trace-list scroll">
          <table>
            <thead><tr><th>Time</th><th>Request</th><th>Status</th><th class="num">Duration</th><th class="num" title="Spans in the trace">Spans</th><th class="num" title="ORM queries">DB</th></tr></thead>
            <tbody id="t-rows"><tr><td colspan="6" class="empty">Waiting for the app…</td></tr></tbody>
          </table>
        </div>
      </div>
    </section>
    <section class="card trace-detail-card" data-card="trace">
      <div class="card-head"><button class="toggle" aria-expanded="true" aria-label="Collapse"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        <div class="titles"><h2>Trace</h2><p class="sub" id="t-sub">Where the time of one request went</p></div>
        <div class="actions"><button id="t-close" class="hide-collapsed" hidden title="Close (Esc)">Close</button></div></div>
      <div class="card-body"><div id="t-detail"><div class="placeholder"><b>No request picked</b>Click a row or a dot to see its spans, queries and logs.</div></div></div>
    </section>
  </div>
  </div>

  <div class="view" data-view="routes" hidden>
  <section class="card" data-card="routes">
    <div class="card-head"><button class="toggle" aria-expanded="true" aria-label="Collapse"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      <div class="titles"><h2>Routes</h2><p class="sub">Requests since the app started. Click a column to sort, a row for its traces.</p></div>
      <div class="actions"><span class="count" id="route-count">–</span></div></div>
    <div class="card-body">
      <div class="scroll" style="max-height:none">
        <table>
          <thead><tr>
            <th data-sort="method">Method</th><th data-sort="url">Path</th>
            <th class="num" data-sort="count">Requests</th><th class="num" data-sort="errors">5xx</th>
            <th class="num" data-sort="avgMs">Avg ms</th><th class="num">Traces</th>
          </tr></thead>
          <tbody id="routes"><tr><td colspan="6" class="empty">Waiting for the app…</td></tr></tbody>
        </table>
      </div>
    </div>
  </section>
  </div>

  <div class="view" data-view="logs" hidden>
  <section class="card" data-card="logs">
    <div class="card-head"><button class="toggle" aria-expanded="true" aria-label="Collapse"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      <div class="titles"><h2>Logs</h2><p class="sub">Every line the Megh logger writes, plus one per request</p></div>
      <div class="actions"><span class="count" id="logcount">0 lines</span></div></div>
    <div class="card-body">
      <div class="logbar">
        <select id="lvl" aria-label="Lowest level shown">
          <option value="10">Trace +</option><option value="20">Debug +</option>
          <option value="30" selected>Info +</option><option value="40">Warn +</option><option value="50">Error +</option>
        </select>
        <input id="q" type="search" placeholder="Filter logs" aria-label="Filter logs">
        <button id="pause" aria-pressed="false">Pause</button>
        <button id="clear">Clear</button>
        <div class="menu">
          <button id="dl" class="with-icon" aria-haspopup="menu" aria-expanded="false" aria-controls="dl-menu" title="Download the logs"></button>
          <div class="menu-list" id="dl-menu" role="menu" hidden>
            <div class="menu-note" id="dl-note">–</div>
            <label><input type="checkbox" id="dl-filtered" checked> Only lines matching the filters</label>
            <hr>
            <button role="menuitem" data-fmt="log"><span>Text</span><small>.log</small></button>
            <button role="menuitem" data-fmt="json"><span>JSON</span><small>.json</small></button>
          </div>
        </div>
      </div>
      <div class="logs" id="logs" aria-live="off" style="height:calc(100vh - 260px);min-height:360px"></div>
    </div>
  </section>
  </div>
  <p class="hint">Keys: <kbd>1</kbd>–<kbd>4</kbd> switch tabs · <kbd>/</kbd> search · <kbd>Esc</kbd> close a trace</p>
</main>

<script>
(() => {
  const $ = (id) => document.getElementById(id);
  const WINDOW = 300; // seconds on the charts
  const LEVEL_NUM = { trace: 10, debug: 20, info: 30, warn: 40, error: 50, fatal: 60 };
  const MAX_LOGS = 2000;

  let samples = [];
  let logs = [];
  let paused = false;
  let routes = [];
  let sortKey = "count", sortDir = -1;
  let startedAt = 0;

  // ── Icons (stroke icons, drawn in the text colour) ──────
  const svgIcon = (body) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + "</svg>";
  const ICON = {
    sun: svgIcon('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>'),
    moon: svgIcon('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/>'),
    table: svgIcon('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 10v10"/>'),
    chart: svgIcon('<path d="M3 3v18h18"/><path d="m7 15 4-5 3 3 5-6"/>'),
    download: svgIcon('<path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 21h14"/>'),
  };

  // ── Theme ──────────────────────────────────────────────
  const savedTheme = localStorage.getItem("megh-monit-theme");
  if (savedTheme) document.documentElement.dataset.theme = savedTheme;
  const isDark = () => getComputedStyle(document.documentElement).colorScheme.includes("dark");
  // The button shows where a click takes you: a sun in dark mode, a moon in light.
  function syncThemeButton() {
    const dark = isDark();
    $("theme").innerHTML = dark ? ICON.sun : ICON.moon;
    const label = dark ? "Switch to the light theme" : "Switch to the dark theme";
    $("theme").title = label;
    $("theme").setAttribute("aria-label", label);
  }
  $("theme").onclick = () => {
    const next = isDark() ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("megh-monit-theme", next);
    syncThemeButton();
    drawAll();
    if (typeof drawScatter === "function" && view === "traces") drawScatter();
  };
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { syncThemeButton(); drawAll(); });
  syncThemeButton();

  // ── Formatting ─────────────────────────────────────────
  const fmt = (n, d = 1) => (n == null || isNaN(n) ? "–" : Number(n).toLocaleString(undefined, { maximumFractionDigits: d }));
  const clock = (t) => new Date(t).toLocaleTimeString(undefined, { hour12: false });
  const duration = (s) => {
    const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
    return d ? d + "d " + h + "h" : h ? h + "h " + m + "m" : m ? m + "m " + (s % 60) + "s" : s + "s";
  };
  const el = (tag, props = {}, ...children) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === "class") e.className = v; else if (k === "style") e.style.cssText = v; else e.setAttribute(k, v);
    }
    for (const c of children) e.append(c && c.nodeType ? c : document.createTextNode(c == null ? "" : String(c)));
    return e;
  };

  // ── Charts ─────────────────────────────────────────────
  const CHARTS = [
    { id: "rps", title: "Throughput", sub: "Requests per second", unit: "req/s",
      series: [{ key: "requests", name: "Requests", color: "--s1" }, { key: "errors", name: "5xx", color: "--s2" }] },
    { id: "lat", title: "Latency", sub: "Per second, in ms", unit: "ms",
      series: [{ key: "p50", name: "p50", color: "--s1" }, { key: "p95", name: "p95", color: "--s2" }] },
    { id: "mem", title: "Memory", sub: "In MB", unit: "MB",
      series: [{ key: "heapUsed", name: "Heap used", color: "--s1" }, { key: "rss", name: "RSS", color: "--s2" }] },
    { id: "cpu", title: "CPU", sub: "% of one core", unit: "%", series: [{ key: "cpu", name: "CPU", color: "--s1" }] },
    { id: "lag", title: "Event loop lag", sub: "Mean delay per second, in ms", unit: "ms", series: [{ key: "loopLag", name: "Lag", color: "--s1" }] },
  ];
  const SVGNS = "http://www.w3.org/2000/svg";
  const svgEl = (tag, attrs) => { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
  const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  const CHEVRON = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  for (const c of CHARTS) {
    const legend = c.series.length > 1
      ? el("div", { class: "legend" }, ...c.series.map((s) => el("span", {}, el("i", { style: "background:var(" + s.color + ");color:var(" + s.color + ")" }), s.name)))
      : "";
    const tableBtn = el("button", { "aria-pressed": "false", class: "hide-collapsed icon-btn", title: "Show the numbers as a table", "aria-label": "Show " + c.title + " as a table" });
    tableBtn.innerHTML = ICON.table;
    const toggle = el("button", { class: "toggle", "aria-expanded": "true", "aria-label": "Collapse " + c.title });
    toggle.innerHTML = CHEVRON;
    const head = el("div", { class: "card-head" }, toggle,
      el("div", { class: "titles" }, el("h2", {}, c.title), el("p", { class: "sub" }, c.sub)),
      el("div", { class: "actions" }, tableBtn));
    const box = el("div", { class: "chart" });
    const svg = svgEl("svg", { role: "img", "aria-label": c.title + " over the last 5 minutes" });
    const tip = el("div", { class: "tip" });
    const table = el("div", { class: "scroll", style: "display:none;max-height:190px" });
    box.append(svg, tip);
    const card = el("div", { class: "card", "data-card": "chart-" + c.id }, head, el("div", { class: "card-body" }, legend, box, table));
    card.redraw = () => { draw(c); drawTable(c); };
    $("charts").append(card);
    c.svg = svg; c.tip = tip; c.box = box; c.table = table; c.hover = null; c.card = card;
    tableBtn.onclick = () => {
      const on = tableBtn.getAttribute("aria-pressed") !== "true";
      tableBtn.setAttribute("aria-pressed", String(on));
      tableBtn.innerHTML = on ? ICON.chart : ICON.table;
      tableBtn.title = on ? "Show the chart" : "Show the numbers as a table";
      tableBtn.setAttribute("aria-label", (on ? "Show " + c.title + " as a chart" : "Show " + c.title + " as a table"));
      box.style.display = on ? "none" : "";
      table.style.display = on ? "" : "none";
      drawTable(c);
    };
    svg.addEventListener("mousemove", (e) => {
      const r = svg.getBoundingClientRect();
      c.hover = { x: e.clientX - r.left };
      draw(c);
    });
    svg.addEventListener("mouseleave", () => { c.hover = null; tip.style.display = "none"; draw(c); });
  }

  // ── Collapsible cards (all open on load) ───────────────
  function setOpen(card, open) {
    card.classList.toggle("collapsed", !open);
    const t = card.querySelector(".toggle");
    const title = card.querySelector("h2").textContent;
    t.setAttribute("aria-expanded", String(open));
    t.setAttribute("aria-label", (open ? "Collapse " : "Expand ") + title);
    if (open && card.redraw) card.redraw();
    syncToggleAll();
  }
  function syncToggleAll() {
    const cards = [...document.querySelectorAll(".view:not([hidden]) .card")];
    const anyOpen = cards.some((c) => !c.classList.contains("collapsed"));
    $("toggle-all").textContent = anyOpen ? "Collapse all" : "Expand all";
  }
  document.addEventListener("click", (e) => {
    const hit = e.target.closest(".card-head .toggle, .card-head .titles");
    if (!hit) return;
    const card = hit.closest(".card");
    setOpen(card, card.classList.contains("collapsed"));
  });
  $("toggle-all").onclick = () => {
    const open = $("toggle-all").textContent === "Expand all";
    document.querySelectorAll(".view:not([hidden]) .card").forEach((c) => setOpen(c, open));
  };

  function niceMax(v) {
    if (v <= 0) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    const n = v / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
  }

  function draw(c) {
    if (c.card && c.card.classList.contains("collapsed")) return;
    const svg = c.svg;
    const W = svg.clientWidth || 400, H = 190;
    const L = 44, R = 64, T = 8, B = 22;
    const pw = Math.max(10, W - L - R), ph = H - T - B;
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);
    svg.replaceChildren();
    const now = samples.length ? samples[samples.length - 1].t : Date.now();
    const t0 = now - WINDOW * 1000;
    const pts = samples.filter((s) => s.t >= t0);
    let max = 0;
    for (const s of pts) for (const se of c.series) max = Math.max(max, s[se.key] || 0);
    max = niceMax(max * 1.1);
    const x = (t) => L + ((t - t0) / (WINDOW * 1000)) * pw;
    const y = (v) => T + ph - (v / max) * ph;
    const grid = cssVar("--grid"), axis = cssVar("--axis"), ink2 = cssVar("--ink-2"), surface = cssVar("--surface-solid");

    for (let i = 0; i <= 3; i++) {
      const v = (max / 3) * i, yy = Math.round(y(v)) + 0.5;
      svg.append(svgEl("line", { x1: L, x2: L + pw, y1: yy, y2: yy, stroke: i === 0 ? axis : grid, "stroke-width": 1 }));
      const label = svgEl("text", { x: L - 8, y: yy + 4, "text-anchor": "end", fill: ink2, "font-size": 11 });
      label.textContent = fmt(v, max < 3 ? 2 : 1);
      svg.append(label);
    }
    for (const m of [5, 4, 3, 2, 1, 0]) {
      const xx = x(now - m * 60000);
      const label = svgEl("text", { x: xx, y: H - 4, "text-anchor": m === 0 ? "end" : "middle", fill: ink2, "font-size": 11 });
      label.textContent = m === 0 ? "now" : "-" + m + "m";
      svg.append(label);
    }

    const ends = [];
    for (const se of c.series) {
      const color = cssVar(se.color);
      if (!pts.length) continue;
      let d = "";
      pts.forEach((s, i) => { d += (i ? "L" : "M") + x(s.t).toFixed(1) + " " + y(s[se.key] || 0).toFixed(1); });
      // A faint area under the line, then the line with a soft glow (.line).
      const base = (T + ph).toFixed(1);
      const area = d + "L" + x(pts[pts.length - 1].t).toFixed(1) + " " + base + "L" + x(pts[0].t).toFixed(1) + " " + base + "Z";
      svg.append(svgEl("path", { d: area, fill: color, "fill-opacity": 0.08, stroke: "none" }));
      svg.append(svgEl("path", { d, fill: "none", stroke: color, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round", class: "line", style: "color:" + color }));
      const last = pts[pts.length - 1];
      ends.push({ se, color, yy: y(last[se.key] || 0), v: last[se.key] || 0 });
    }
    // Direct labels at the line ends, nudged apart so they don't collide.
    ends.sort((a, b) => a.yy - b.yy);
    for (let i = 1; i < ends.length; i++) if (ends[i].yy - ends[i - 1].yy < 13) ends[i].yy = ends[i - 1].yy + 13;
    for (const e of ends) {
      const lx = L + pw + 8;
      const t = svgEl("text", { x: lx, y: e.yy + 4, fill: cssVar("--ink"), "font-size": 11 });
      t.textContent = (c.series.length > 1 ? e.se.name + " " : "") + fmt(e.v);
      svg.append(t);
    }

    if (c.hover && pts.length) {
      const tAt = t0 + ((c.hover.x - L) / pw) * WINDOW * 1000;
      let best = pts[0];
      for (const s of pts) if (Math.abs(s.t - tAt) < Math.abs(best.t - tAt)) best = s;
      const xx = x(best.t);
      svg.append(svgEl("line", { x1: xx, x2: xx, y1: T, y2: T + ph, stroke: axis, "stroke-width": 1 }));
      for (const se of c.series) {
        svg.append(svgEl("circle", { cx: xx, cy: y(best[se.key] || 0), r: 4, fill: cssVar(se.color), stroke: surface, "stroke-width": 2 }));
      }
      c.tip.replaceChildren(
        el("div", { class: "t" }, clock(best.t)),
        ...c.series.map((se) => el("div", { class: "row" },
          el("span", {}, el("i", { style: "background:var(" + se.color + ");color:var(" + se.color + ")" }), se.name),
          el("b", {}, fmt(best[se.key]) + " " + c.unit))),
      );
      c.tip.style.display = "block";
      const tw = c.tip.offsetWidth;
      c.tip.style.left = (xx + 12 + tw > W ? xx - tw - 12 : xx + 12) + "px";
      c.tip.style.top = "8px";
    }
  }

  function drawTable(c) {
    if (c.table.style.display === "none") return;
    const rows = samples.slice(-30).reverse();
    c.table.replaceChildren(el("table", {},
      el("thead", {}, el("tr", {}, el("th", {}, "Time"), ...c.series.map((s) => el("th", { class: "num" }, s.name + " (" + c.unit + ")")))),
      el("tbody", {}, ...rows.map((r) => el("tr", {}, el("td", {}, clock(r.t)), ...c.series.map((s) => el("td", { class: "num" }, fmt(r[s.key]))))))));
  }

  function drawAll() { for (const c of CHARTS) { draw(c); drawTable(c); } }
  window.addEventListener("resize", drawAll);

  function updateKpis() {
    const last = samples[samples.length - 1];
    if (!last) return;
    const minute = samples.slice(-60);
    const req = minute.reduce((a, s) => a + s.requests, 0);
    const err = minute.reduce((a, s) => a + s.errors, 0);
    $("k-rps").textContent = fmt(last.requests, 0);
    $("k-p95").textContent = fmt(last.p95);
    $("k-err").textContent = req ? fmt((err / req) * 100) : "0";
    $("k-heap").textContent = fmt(last.heapUsed);
    $("k-cpu").textContent = fmt(last.cpu);
    $("k-lag").textContent = fmt(last.loopLag, 2);
  }

  // ── Services, health, routes ───────────────────────────
  function renderServices(list) {
    const on = list.filter((s) => s.enabled), off = list.filter((s) => !s.enabled);
    $("svc-count").textContent = on.length + " of " + list.length + " on";
    $("services").replaceChildren(...[...on, ...off].map((s) =>
      el("div", { class: "svc" + (s.enabled ? "" : " off") },
        el("div", { class: "name" }, el("span", { class: "dot", style: "background:" + (s.enabled ? "var(--good)" : "var(--axis)") + ";color:" + (s.enabled ? "var(--good)" : "var(--axis)") }), s.name),
        el("div", { class: "state" }, s.enabled ? "On" : "Off"),
        s.detail ? el("div", { class: "detail" }, s.detail) : "")));
  }

  function renderHealth(h) {
    if (!h || typeof h !== "object") { $("health").replaceChildren(el("div", { class: "empty" }, "No health data.")); return; }
    const ok = h.status === "ok";
    $("health-badge").replaceChildren(el("span", { class: "status" }, el("span", { class: "dot", style: "background:var(" + (ok ? "--good" : "--critical") + ");color:var(" + (ok ? "--good" : "--critical") + ")" }), ok ? "Ready" : "Not ready"));
    const checks = Object.entries(h.checks || {});
    $("health").replaceChildren(
      el("div", { class: "status", style: "margin-bottom:10px" },
        el("span", { class: "dot", style: "background:var(" + (ok ? "--good" : "--critical") + ");color:var(" + (ok ? "--good" : "--critical") + ")" }),
        ok ? "✓ Ready" : "✕ Not ready" + (h.message ? ": " + h.message : "")),
      checks.length
        ? el("table", {}, el("thead", {}, el("tr", {}, el("th", {}, "Check"), el("th", {}, "Status"), el("th", { class: "num" }, "ms"))),
            el("tbody", {}, ...checks.map(([name, c]) => el("tr", {},
              el("td", {}, name),
              el("td", {}, el("span", { class: "status" },
                el("span", { class: "dot", style: "background:var(" + (c.status === "up" ? "--good" : "--critical") + ");color:var(" + (c.status === "up" ? "--good" : "--critical") + ")" }),
                c.status === "up" ? "Up" : "Down" + (c.error ? ": " + c.error : ""))),
              el("td", { class: "num" }, fmt(c.durationMs, 0))))))
        : el("div", { class: "empty" }, "No checks registered. Add them with app.useHealth({ checks }).")
    );
  }

  function renderRoutes() {
    $("route-count").textContent = routes.length + " routes";
    const rows = [...routes].sort((a, b) => {
      const va = a[sortKey], vb = b[sortKey];
      return (typeof va === "string" ? va.localeCompare(vb) : va - vb) * sortDir;
    });
    const kept = new Map();
    for (const t of traces) kept.set(t.method + " " + t.route, (kept.get(t.method + " " + t.route) || 0) + 1);
    $("routes").replaceChildren(...(rows.length ? rows.map((r) => {
      const key = r.method + " " + r.url;
      const tr = el("tr", { title: "Show the traces of " + key },
        el("td", {}, el("span", { class: "method" }, r.method)),
        el("td", { class: "mono" }, r.url),
        el("td", { class: "num" }, fmt(r.count, 0)),
        el("td", { class: "num", style: r.errors ? "color:var(--critical)" : "" }, fmt(r.errors, 0)),
        el("td", { class: "num" }, r.count ? fmt(r.avgMs, 2) : "–"),
        el("td", { class: "num" }, kept.get(key) ? el("a", { class: "go", href: "#traces" }, kept.get(key) + " →") : "–"));
      tr.onclick = (e) => { e.preventDefault(); tf.route = key; location.hash = "#traces"; renderTraceViews(); };
      return tr;
    }) : [el("tr", {}, el("td", { colspan: 6, class: "empty" }, "No routes."))]));
  }
  document.querySelectorAll("th[data-sort]").forEach((th) => th.onclick = () => {
    const k = th.dataset.sort;
    sortDir = sortKey === k ? -sortDir : (k === "method" || k === "url" ? 1 : -1);
    sortKey = k;
    renderRoutes();
  });

  // ── Logs ───────────────────────────────────────────────
  const logBox = $("logs");
  const visible = (l) => LEVEL_NUM[l.level] >= Number($("lvl").value) &&
    (!$("q").value || (l.msg + " " + (l.data ? JSON.stringify(l.data) : "")).toLowerCase().includes($("q").value.toLowerCase()));
  const logRow = (l, link = true) => el("div", { class: "log" },
    el("span", { class: "time" }, clock(l.t)),
    el("span", { class: "lvl lvl-" + l.level }, l.level),
    el("span", { class: "msg" }, l.msg, l.data ? el("span", { class: "data" }, "  " + JSON.stringify(l.data)) : "",
      link && l.trace ? el("a", { class: "go", href: "#traces/" + encodeURIComponent(l.trace), title: "Open the trace of this request" }, "trace →") : ""));
  function renderLogs() {
    logBox.replaceChildren(...logs.filter(visible).slice(-500).map(logRow));
    logBox.scrollTop = logBox.scrollHeight;
    $("logcount").textContent = logs.length + " lines";
  }
  function addLog(l) {
    logs.push(l);
    if (logs.length > MAX_LOGS) logs.shift();
    if (paused || !visible(l)) { $("logcount").textContent = logs.length + " lines"; return; }
    const atBottom = logBox.scrollHeight - logBox.scrollTop - logBox.clientHeight < 30;
    logBox.append(logRow(l));
    while (logBox.childElementCount > 500) logBox.firstChild.remove();
    if (atBottom) logBox.scrollTop = logBox.scrollHeight;
    $("logcount").textContent = logs.length + " lines";
  }
  // Download: the lines kept here (up to MAX_LOGS), as text or JSON.
  $("dl").innerHTML = ICON.download + "<span>Download</span>";
  const LEVEL_NAME = { 10: "trace", 20: "debug", 30: "info", 40: "warn", 50: "error" };
  function logsToExport() { return $("dl-filtered").checked ? logs.filter(visible) : logs.slice(); }
  function syncDownloadNote() {
    const n = logsToExport().length;
    $("dl-note").textContent = n + " of " + logs.length + " lines" + ($("dl-filtered").checked ? " (" + LEVEL_NAME[$("lvl").value] + "+" + ($("q").value ? ', "' + $("q").value + '"' : "") + ")" : "");
  }
  function setMenu(open) {
    $("dl-menu").hidden = !open;
    $("dl").setAttribute("aria-expanded", String(open));
    if (open) { syncDownloadNote(); $("dl-menu").querySelector("[role=menuitem]").focus(); }
  }
  $("dl").onclick = (e) => { e.stopPropagation(); setMenu($("dl-menu").hidden); };
  $("dl-filtered").onchange = syncDownloadNote;
  document.addEventListener("click", (e) => { if (!$("dl-menu").hidden && !e.target.closest(".menu")) setMenu(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("dl-menu").hidden) { setMenu(false); $("dl").focus(); } });
  const NL = String.fromCharCode(10);
  function saveFile(name, type, text) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = el("a", { href: url, download: name, style: "display:none" });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  $("dl-menu").querySelectorAll("[data-fmt]").forEach((b) => b.onclick = () => {
    const lines = logsToExport();
    const app = ($("app-name").textContent || "megh").replace(/[^A-Za-z0-9_.-]+/g, "-");
    // Local time in the file name (the lines inside keep UTC ISO times).
    const d = new Date(), p2 = (n) => String(n).padStart(2, "0");
    const stamp = d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()) + "-" + p2(d.getHours()) + p2(d.getMinutes()) + p2(d.getSeconds());
    if (b.dataset.fmt === "json") {
      saveFile(app + "-logs-" + stamp + ".json", "application/json",
        JSON.stringify(lines.map((l) => ({ time: new Date(l.t).toISOString(), ...l })), null, 2));
    } else {
      saveFile(app + "-logs-" + stamp + ".log", "text/plain",
        lines.map((l) => new Date(l.t).toISOString() + " " + l.level.toUpperCase().padEnd(5) + " " + l.msg +
          (l.data ? "  " + JSON.stringify(l.data) : "") + (l.trace ? "  trace=" + l.trace : "")).join(NL) + NL);
    }
    setMenu(false);
  });

  $("lvl").onchange = renderLogs;
  $("q").oninput = renderLogs;
  $("clear").onclick = () => { logs = []; renderLogs(); };
  $("pause").onclick = () => {
    paused = !paused;
    $("pause").setAttribute("aria-pressed", String(paused));
    $("pause").textContent = paused ? "Resume" : "Pause";
    if (!paused) renderLogs();
  };

  // ── Traces ─────────────────────────────────────────────
  const MAX_TRACES = 1000;
  let traces = [];                    // summaries, newest first
  let tracing = "loading";            // loading | on | off | unsupported | error
  let tracesPaused = false, tracesDirty = false;
  let selectedId = null, selected = null, selectedSpan = null;
  const collapsedSpans = new Set();
  const tf = { q: "", status: "all", min: 0, route: "" };

  const ms = (v) => v == null || isNaN(v) ? "–"
    : v < 1 ? Math.round(v * 1000) + " µs"
    : v < 1000 ? fmt(v, v < 10 ? 2 : 1) + " ms"
    : fmt(v / 1000, 2) + " s";
  const ago = (t) => {
    const s = Math.max(0, Math.round((Date.now() - t) / 1000));
    return s < 60 ? s + "s ago" : s < 3600 ? Math.floor(s / 60) + "m ago" : Math.floor(s / 3600) + "h ago";
  };
  const statusBadge = (s) => el("span", { class: "st st-" + String(s)[0] }, s);
  const statusColor = (s) => s >= 500 ? "--critical" : s >= 400 ? "--warning" : "--s1";
  const traceHref = (id) => "#traces/" + encodeURIComponent(id);

  function filtered() {
    const q = tf.q.trim().toLowerCase();
    return traces.filter((t) =>
      (tf.status === "all" || String(t.status)[0] === tf.status) &&
      (!tf.min || t.durationMs >= tf.min) &&
      (!tf.route || t.method + " " + t.route === tf.route) &&
      (!q || (t.method + " " + t.path + " " + t.route + " " + t.traceId + " " + t.reqId + " " + t.status).toLowerCase().includes(q)));
  }

  async function loadTraces() {
    try {
      const res = await fetch("/api/traces", { cache: "no-store" });
      if (res.status === 404) { tracing = "unsupported"; traces = []; }
      else if (!res.ok) { tracing = "error"; }
      else {
        const body = await res.json();
        tracing = body.enabled ? "on" : "off";
        traces = body.traces || [];
      }
    } catch { tracing = "error"; }
    renderTraceViews();
  }

  function addTrace(t) {
    traces.unshift(t);
    if (traces.length > MAX_TRACES) traces.pop();
    tracesDirty = true;
  }

  function renderTraceViews() {
    tracesDirty = false;
    const errs = traces.filter((t) => t.status >= 500).length;
    $("tab-traces-n").hidden = !errs;
    $("tab-traces-n").textContent = errs > 99 ? "99+" : String(errs);
    if (view === "traces") { renderTraceList(); drawScatter(); }
    if (view === "overview") renderOverviewTraces();
    if (view === "routes") renderRoutes();
  }
  setInterval(() => { if (tracesDirty && !tracesPaused) renderTraceViews(); }, 400);

  function traceNotice() {
    if (tracing === "unsupported") return ["Tracing needs a newer @meghjs/core", "Update the app's @meghjs/core to record a trace for each request."];
    if (tracing === "off") return ["Tracing is off", "The app runs app.useMonitor({ traces: 0 }). Remove that option to keep recent traces."];
    if (tracing === "error") return ["Couldn't load traces", "Check that the app is running."];
    if (tracing === "loading") return ["Loading traces…", ""];
    return null;
  }

  function itemRow(t) {
    return el("a", { class: "item", href: traceHref(t.id), title: t.method + " " + t.path },
      el("span", { class: "method" }, t.method),
      el("div", {}, el("div", { class: "path" }, t.path), t.error ? el("div", { class: "route-sub", style: "color:var(--critical)" }, t.error) : ""),
      statusBadge(t.status),
      el("div", { style: "text-align:right" }, el("div", { class: "dur" }, ms(t.durationMs)), el("div", { class: "ago" }, ago(t.t))));
  }

  function renderOverviewTraces() {
    const notice = traceNotice();
    if (notice) {
      for (const id of ["o-errors", "o-slow"]) $(id).replaceChildren(el("div", { class: "empty" }, notice[0] + (notice[1] ? ". " + notice[1] : "")));
      $("o-err-count").textContent = "–";
      return;
    }
    const errs = traces.filter((t) => t.status >= 500);
    $("o-err-count").textContent = errs.length + " of " + traces.length;
    $("o-errors").replaceChildren(...(errs.length ? errs.slice(0, 6).map(itemRow) : [el("div", { class: "empty" }, "✓ No 5xx among the last " + traces.length + " requests.")]));
    const slow = [...traces].sort((a, b) => b.durationMs - a.durationMs).slice(0, 6);
    $("o-slow").replaceChildren(...(slow.length ? slow.map(itemRow) : [el("div", { class: "empty" }, "No requests yet. Send one to the app.")]));
  }

  function renderTraceList() {
    const list = filtered();
    $("t-count").textContent = list.length === traces.length ? traces.length + " traces" : list.length + " of " + traces.length;
    $("t-route").replaceChildren(tf.route ? el("span", { class: "chip" }, tf.route, (() => {
      const b = el("button", { "aria-label": "Clear the route filter", title: "Clear the route filter" }, "×");
      b.onclick = () => { tf.route = ""; renderTraceViews(); };
      return b;
    })()) : "");
    const notice = traceNotice();
    if (notice || !list.length) {
      const msg = notice ? notice[0] + (notice[1] ? ". " + notice[1] : "") : traces.length ? "No trace matches the filters." : "No requests yet. Send one to the app.";
      $("t-rows").replaceChildren(el("tr", {}, el("td", { colspan: 6, class: "empty" }, msg)));
      return;
    }
    const slowAt = Math.max(1, ...list.map((t) => t.durationMs));
    $("t-rows").replaceChildren(...list.slice(0, 300).map((t) => {
      const tr = el("tr", { class: t.id === selectedId ? "selected" : "", "data-id": t.id },
        el("td", { class: "time" }, clock(t.t)),
        el("td", {}, el("div", { class: "path" }, el("span", { class: "method", style: "margin-right:8px" }, t.method), t.path),
          t.route !== t.path ? el("div", { class: "route-sub" }, t.route) : ""),
        el("td", {}, statusBadge(t.status)),
        el("td", {}, el("div", { class: "dur" + (t.status >= 500 ? " err" : t.durationMs >= Math.max(200, slowAt * 0.6) ? " slow" : "") },
          el("span", { class: "bar" }, el("i", { style: "width:" + Math.max(3, (t.durationMs / slowAt) * 100).toFixed(1) + "%" })), ms(t.durationMs))),
        el("td", { class: "num" }, t.spanCount),
        el("td", { class: "num", title: t.queryCount ? ms(t.queryMs) + " in the database" : "" }, t.queryCount || "–"));
      tr.onclick = () => { location.hash = traceHref(t.id); };
      return tr;
    }));
  }

  function drawScatter() {
    const svg = $("t-scatter");
    const W = svg.clientWidth || 600, H = 170, L = 52, R = 12, T = 8, B = 22;
    const pw = Math.max(10, W - L - R), ph = H - T - B;
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);
    svg.replaceChildren();
    const list = filtered();
    const ink2 = cssVar("--ink-2"), grid = cssVar("--grid"), axis = cssVar("--axis");
    let t1 = list.length ? list[0].t : Date.now(), t0 = list.length ? list[list.length - 1].t : t1 - 60000;
    if (t1 - t0 < 10000) { t0 -= 5000; t1 += 5000; }
    $("t-range").textContent = list.length ? clock(t0) + " – " + clock(t1) : "–";
    const max = niceMax(Math.max(1, ...list.map((t) => t.durationMs)) * 1.1);
    const x = (t) => L + ((t - t0) / (t1 - t0)) * pw;
    const y = (v) => T + ph - (v / max) * ph;
    for (let i = 0; i <= 3; i++) {
      const v = (max / 3) * i, yy = Math.round(y(v)) + 0.5;
      svg.append(svgEl("line", { x1: L, x2: L + pw, y1: yy, y2: yy, stroke: i === 0 ? axis : grid, "stroke-width": 1 }));
      const label = svgEl("text", { x: L - 8, y: yy + 4, "text-anchor": "end", fill: ink2, "font-size": 11 });
      label.textContent = ms(v).replace(" ", "");
      svg.append(label);
    }
    for (const f of [0, 0.5, 1]) {
      const label = svgEl("text", { x: L + f * pw, y: H - 4, "text-anchor": f === 0 ? "start" : f === 1 ? "end" : "middle", fill: ink2, "font-size": 11 });
      label.textContent = clock(t0 + f * (t1 - t0));
      svg.append(label);
    }
    if (!list.length) {
      const msg = svgEl("text", { x: L + pw / 2, y: T + ph / 2, "text-anchor": "middle", fill: ink2, "font-size": 12 });
      msg.textContent = traceNotice()?.[0] ?? "No requests to show";
      svg.append(msg);
      return;
    }
    // Oldest first, so new and failed dots land on top.
    const dots = list.slice(0, 1000).reverse().sort((a, b) => (a.status >= 500) - (b.status >= 500));
    for (const t of dots) {
      const color = cssVar(statusColor(t.status)), sel = t.id === selectedId;
      const c = svgEl("circle", { cx: x(t.t).toFixed(1), cy: y(t.durationMs).toFixed(1), r: sel ? 6 : 3.5, fill: color,
        "fill-opacity": sel ? 1 : 0.75, stroke: sel ? cssVar("--ink") : "none", "stroke-width": 2 });
      const title = svgEl("title", {});
      title.textContent = t.method + " " + t.path + " · " + t.status + " · " + ms(t.durationMs) + " · " + clock(t.t);
      c.append(title);
      c.addEventListener("click", () => { location.hash = traceHref(t.id); });
      svg.append(c);
    }
  }

  async function openTrace(id) {
    if (selectedId === id && selected) return;
    selectedId = id; selected = null; selectedSpan = null; collapsedSpans.clear();
    $("t-close").hidden = false;
    $("t-sub").textContent = "Loading…";
    $("t-detail").replaceChildren(el("div", { class: "placeholder" }, "Loading the trace…"));
    renderTraceList(); drawScatter();
    let trace = null, gone = false;
    try {
      const res = await fetch("/api/traces/" + encodeURIComponent(id), { cache: "no-store" });
      if (res.ok) trace = await res.json(); else gone = res.status === 404;
    } catch {}
    if (selectedId !== id) return;
    if (!trace) {
      $("t-sub").textContent = "Not available";
      $("t-detail").replaceChildren(el("div", { class: "placeholder" },
        el("b", {}, gone ? "This trace is gone" : "Couldn't load this trace"),
        gone ? "The app keeps only its most recent traces (app.useMonitor({ traces }))." : "Check that the app is running."));
      return;
    }
    selected = trace;
    selectedSpan = trace.spans.find((s) => s.error && s.kind !== "request") || trace.spans.find((s) => s.kind === "request");
    renderDetail();
  }

  function closeTrace() {
    selectedId = null; selected = null; selectedSpan = null;
    $("t-close").hidden = true;
    $("t-sub").textContent = "Where the time of one request went";
    $("t-detail").replaceChildren(el("div", { class: "placeholder" }, el("b", {}, "No request picked"), "Click a row or a dot to see its spans, queries and logs."));
    renderTraceList(); drawScatter();
  }

  function copyBtn(text) {
    const b = el("button", { title: "Copy" }, "Copy");
    b.onclick = async () => {
      try { await navigator.clipboard.writeText(text); b.textContent = "Copied"; } catch { b.textContent = "Can't copy"; }
      setTimeout(() => { b.textContent = "Copy"; }, 1200);
    };
    return b;
  }

  function spanRows(trace) {
    const kids = new Map();
    for (const s of trace.spans) {
      if (!kids.has(s.parent)) kids.set(s.parent, []);
      kids.get(s.parent).push(s);
    }
    const out = [];
    const walk = (parent, depth) => {
      for (const s of (kids.get(parent) || []).sort((a, b) => a.start - b.start || a.id - b.id)) {
        out.push({ s, depth, hasKids: kids.has(s.id) });
        if (!collapsedSpans.has(s.id)) walk(s.id, depth + 1);
      }
    };
    walk(null, 0);
    return out;
  }

  function renderDetail() {
    const t = selected;
    if (!t) return;
    const root = t.spans.find((s) => s.kind === "request");
    const total = Math.max(0.001, root ? root.duration : t.durationMs);
    const handler = t.spans.find((s) => s.kind === "phase" && s.name === "Handler");
    $("t-sub").textContent = clock(t.t) + " · " + ago(t.t);

    const kinds = el("span", { class: "kinds" },
      ...[["k-phase", "Lifecycle"], ["k-span", "withSpan"], ["k-db", "Query"], ["is-err", "Failed"]].map(([k, label]) =>
        el("span", { class: k }, el("span", { class: "kind-dot" }), label)));

    const wf = el("div", { class: "wf", role: "tree", "aria-label": "Spans" },
      el("div", { class: "wf-ruler" }, el("span", {}, "Span"),
        el("div", { class: "ticks" }, ...[0, 0.25, 0.5, 0.75, 1].map((f) => el("span", { style: "left:" + f * 100 + "%" }, ms(total * f)))),
        el("span", { class: "wf-dur" }, "Took")));
    for (const { s, depth, hasKids } of spanRows(t)) {
      const caret = hasKids ? el("button", { class: "caret", "aria-label": collapsedSpans.has(s.id) ? "Expand" : "Collapse" }, collapsedSpans.has(s.id) ? "▶" : "▼") : el("span", { class: "caret" });
      if (hasKids) caret.onclick = (e) => {
        e.stopPropagation();
        collapsedSpans.has(s.id) ? collapsedSpans.delete(s.id) : collapsedSpans.add(s.id);
        renderDetail();
      };
      const k = s.error ? "is-err" : "k-" + s.kind;
      const left = (s.start / total) * 100, width = Math.max(0.25, (s.duration / total) * 100);
      const row = el("div", { class: "wf-row " + s.kind + (selectedSpan && selectedSpan.id === s.id ? " sel" : ""), role: "treeitem",
          title: s.kind === "db" && s.attrs ? String(s.attrs["db.statement"] || "") : s.name },
        el("div", { class: "wf-name", style: "padding-left:" + (8 + depth * 14) + "px" }, caret, el("span", { class: "kind-dot " + k }), el("span", { class: "label" }, s.name)),
        el("div", { class: "wf-track" }, el("div", { class: "wf-bar " + k, style: "left:" + Math.min(left, 99.75).toFixed(3) + "%;width:" + Math.min(width, 100 - Math.min(left, 99.75)).toFixed(3) + "%" })),
        el("div", { class: "wf-dur" }, ms(s.duration)));
      row.onclick = () => { selectedSpan = s; renderDetail(); };
      wf.append(row);
    }

    const parts = [
      el("div", { class: "trace-title" }, el("span", { class: "method" }, t.method), el("span", { class: "path" }, t.path), statusBadge(t.status)),
      el("div", { class: "meta" },
        el("span", {}, "route ", el("b", {}, t.route)),
        el("span", {}, "trace ", el("b", {}, t.traceId), copyBtn(t.traceId)),
        el("span", {}, "request ", el("b", {}, t.reqId), copyBtn(t.reqId))),
      el("div", { class: "facts" },
        ...[["Duration", ms(t.durationMs)], ["Handler", handler ? ms(handler.duration) : "–"], ["Queries · DB time", t.queryCount + (t.queryCount ? " · " + ms(t.queryMs) : "")],
          ["Spans", t.spanCount], ["Logs", t.logs.length]].map(([label, v]) => el("div", { class: "fact" }, el("div", { class: "label" }, label), el("div", { class: "v" }, v)))),
    ];
    if (t.error || t.errorStack) {
      parts.push(el("div", { class: "err-box" }, el("b", {}, "✕ " + (t.error || "Failed")), t.errorStack ? el("pre", {}, t.errorStack) : ""));
    }
    parts.push(el("div", { class: "block-title" }, "Waterfall", kinds), wf);

    if (selectedSpan) {
      const s = selectedSpan;
      const attrs = Object.entries(s.attrs || {}).filter(([key]) => key !== "db.statement");
      parts.push(el("div", { class: "span-detail" },
        el("h3", {}, el("span", { class: "kind-dot " + (s.error ? "is-err" : "k-" + s.kind) }), s.name),
        el("div", { class: "when" }, ({ request: "Request", phase: "Lifecycle step", span: "withSpan()", db: "ORM query" })[s.kind] + " · started at " + ms(s.start) + " · took " + ms(s.duration) +
          " · " + fmt((s.duration / total) * 100, 1) + "% of the request"),
        s.error ? el("div", { class: "err-box", style: "margin:8px 0" }, el("b", {}, "✕ " + s.error)) : "",
        s.attrs && s.attrs["db.statement"] ? el("pre", {}, s.attrs["db.statement"]) : "",
        attrs.length ? el("table", { class: "attrs", style: "margin-top:8px" }, el("tbody", {}, ...attrs.map(([key, v]) => el("tr", {}, el("td", {}, key), el("td", {}, String(v)))))) : ""));
    }

    parts.push(el("div", { class: "block-title" }, "Logs from this request · " + t.logs.length));
    parts.push(t.logs.length
      ? el("div", { class: "trace-logs" }, ...t.logs.map((l) => logRow(l, false)))
      : el("div", { class: "empty" }, "Nothing was logged while it ran."));
    $("t-detail").replaceChildren(...parts);
  }

  $("t-q").oninput = () => { tf.q = $("t-q").value; renderTraceViews(); };
  $("t-status").onchange = () => { tf.status = $("t-status").value; renderTraceViews(); };
  $("t-min").oninput = () => { tf.min = Number($("t-min").value) || 0; renderTraceViews(); };
  $("t-pause").onclick = () => {
    tracesPaused = !tracesPaused;
    $("t-pause").setAttribute("aria-pressed", String(tracesPaused));
    $("t-pause").textContent = tracesPaused ? "Resume" : "Pause";
    if (!tracesPaused) renderTraceViews();
  };
  $("t-close").onclick = () => { location.hash = "#traces"; };

  // ── Tabs (in the URL hash, so a trace link can be shared) ──
  const VIEWS = ["overview", "traces", "routes", "logs"];
  let view = "overview";
  function showView(v) {
    view = v;
    document.querySelectorAll(".view").forEach((s) => { s.hidden = s.dataset.view !== v; });
    document.querySelectorAll(".tabs [data-view]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.view === v)));
    if (v === "overview") { drawAll(); renderOverviewTraces(); }
    if (v === "traces") { renderTraceList(); drawScatter(); }
    if (v === "routes") renderRoutes();
    if (v === "logs") { logBox.scrollTop = logBox.scrollHeight; }
    syncToggleAll();
  }
  function onHash() {
    const [v, id] = location.hash.slice(1).split("/");
    showView(VIEWS.includes(v) ? v : "overview");
    if (v === "traces") id ? openTrace(decodeURIComponent(id)) : selectedId && closeTrace();
  }
  document.querySelectorAll(".tabs [data-view]").forEach((b) => b.onclick = () => { location.hash = "#" + b.dataset.view; });
  window.addEventListener("hashchange", onHash);

  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest("input, select, textarea")) return;
    const i = ["1", "2", "3", "4"].indexOf(e.key);
    if (i >= 0) { location.hash = "#" + VIEWS[i]; return; }
    if (e.key === "/") {
      const s = document.querySelector(".view:not([hidden]) input[type=search]");
      if (s) { e.preventDefault(); s.focus(); }
    }
    if (e.key === "Escape" && view === "traces" && selectedId) location.hash = "#traces";
    if ((e.key === "j" || e.key === "k") && view === "traces") {
      const list = filtered();
      if (!list.length) return;
      const at = list.findIndex((t) => t.id === selectedId);
      const next = at < 0 ? 0 : Math.max(0, Math.min(list.length - 1, at + (e.key === "j" ? 1 : -1)));
      location.hash = traceHref(list[next].id);
      requestAnimationFrame(() => document.querySelector('#t-rows tr[data-id="' + list[next].id + '"]')?.scrollIntoView({ block: "nearest" }));
    }
  });

  document.querySelector('[data-card="scatter"]').redraw = drawScatter;
  window.addEventListener("resize", () => { if (view === "traces") drawScatter(); });

  // ── Connection ─────────────────────────────────────────
  function setConn(state, text) {
    const color = { up: "--good", down: "--critical", wait: "--warning" }[state];
    const icon = { up: "●", down: "✕", wait: "…" }[state];
    $("conn").className = "status" + (state === "up" ? " live" : "");
    $("conn").replaceChildren(el("span", { class: "dot", style: "background:var(" + color + ");color:var(" + color + ")" }), el("span", {}, text + " " + (state === "wait" ? icon : "")));
  }
  function banner(msg) {
    $("banner").style.display = msg ? "block" : "none";
    if (msg) $("banner").replaceChildren(el("b", {}, "Can't reach the app. "), msg);
  }

  async function loadSnapshot(full) {
    try {
      const res = await fetch("/api/snapshot", { cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || "HTTP " + res.status);
      banner("");
      $("app-name").textContent = body.app.name;
      document.title = body.app.name + " · Megh monitor";
      $("m-env").textContent = body.app.env;
      $("m-pid").textContent = "pid " + body.app.pid;
      $("m-node").textContent = "Node " + body.app.node.replace(/^v/, "");
      startedAt = Date.now() - body.app.uptime * 1000;
      renderServices(body.services || []);
      renderHealth(body.health);
      routes = body.routes || [];
      renderRoutes();
      if (full) {
        samples = body.history || [];
        logs = body.logs || [];
        renderLogs();
        updateKpis();
        drawAll();
        loadTraces();
      }
      return true;
    } catch (err) {
      banner(String(err.message || err) + " Is the app running with app.useMonitor()?");
      setConn("down", "Disconnected");
      return false;
    }
  }

  function connect() {
    const es = new EventSource("/api/stream");
    es.addEventListener("open", () => { setConn("up", "Live"); loadSnapshot(true); });
    es.addEventListener("metrics", (e) => {
      samples.push(JSON.parse(e.data));
      if (samples.length > WINDOW + 5) samples.shift();
      updateKpis();
      drawAll();
    });
    es.addEventListener("log", (e) => addLog(JSON.parse(e.data)));
    es.addEventListener("trace", (e) => addTrace(JSON.parse(e.data)));
    es.addEventListener("error", () => {
      setConn("down", "Disconnected, retrying");
      if (es.readyState === EventSource.CLOSED) setTimeout(connect, 3000);
    });
  }

  setInterval(() => {
    if (startedAt) $("m-uptime").textContent = "up " + duration(Math.round((Date.now() - startedAt) / 1000));
  }, 1000);
  setInterval(() => loadSnapshot(false), 5000);

  onHash();
  setConn("wait", "Connecting");
  loadSnapshot(true).then(connect);
})();
</script>
</body>
</html>
`;

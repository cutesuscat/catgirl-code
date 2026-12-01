/** The pet window's page: markup and styles only. Its logic lives in the sandboxed cat-pet preload. */
export const CAT_PET_WINDOW_TITLE = "Catgirl Code Pet";

// Nothing is ever drawn over her sprite: the pill sits under her, and the task list and the
// pop-up go under the pill (or beside her at the bottom of the screen).
export function catPetPageHtml(): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<title>${CAT_PET_WINDOW_TITLE}</title><style>
:root { color-scheme: light dark;
  --pill: rgba(189, 184, 181, 0.94); --pill-shadow: 0 1px 3px rgba(30, 20, 15, 0.22);
  --glass: rgba(236, 233, 231, 0.9); --glass-line: rgba(255, 255, 255, 0.75);
  --glass-shadow: 0 4px 12px rgba(30, 20, 15, 0.2), 0 1px 3px rgba(30, 20, 15, 0.12);
  --ink: #2f2926; --muted: #7d7470; --sep: rgba(47, 41, 38, 0.16); --press: rgba(47, 41, 38, 0.08);
  --work: var(--pet-work, #2f6fe0); --ask: var(--pet-ask, #ec6a2c); --bad: #d9443a; --limit: #c98a1b;
  --ok: var(--pet-ok, #2e9b57); --on-dot: #ffffff;
  --muted-dot: rgba(47, 41, 38, 0.55); }
@media (prefers-color-scheme: dark) { :root {
  --pill: rgba(214, 209, 206, 0.92); --pill-shadow: 0 1px 3px rgba(0, 0, 0, 0.45);
  --glass: rgba(54, 50, 48, 0.9); --glass-line: rgba(255, 255, 255, 0.14);
  --glass-shadow: 0 4px 12px rgba(0, 0, 0, 0.42), 0 1px 3px rgba(0, 0, 0, 0.3);
  --ink: #f1ebe8; --muted: #b0a6a1; --sep: rgba(241, 235, 232, 0.16); --press: rgba(241, 235, 232, 0.1);
  --work: var(--pet-work-dark, #5f95ff); --ask: var(--pet-ask-dark, #ff8a4c); --bad: #ff6a5f;
  --limit: #e6ab3e; --ok: var(--pet-ok-dark, #45c072); } }
* { box-sizing: border-box; }
html, body { margin: 0; height: 100%; overflow: hidden; background: transparent; }
body { color: var(--ink); font: 12px/16px -apple-system, BlinkMacSystemFont, "Segoe UI", Ubuntu, sans-serif;
  user-select: none; -webkit-user-select: none; }
button { font: inherit; color: inherit; background: none; border: 0; padding: 0; margin: 0; cursor: pointer; }
svg { display: block; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round;
  stroke-linejoin: round; }
#fade { position: absolute; left: 0; top: 0; transition: opacity 180ms ease-out; }
#pet { position: absolute; cursor: pointer; touch-action: none; }
#pet.held { cursor: grabbing; }
#sprite { position: absolute; inset: 0; overflow: hidden; }
#sheet { position: absolute; left: 0; top: 0; max-width: none; pointer-events: none; will-change: transform; }
#sheet.pixelated { image-rendering: pixelated; }
#pet.dim #sheet { opacity: 0.8; }
#z { position: absolute; left: 62%; top: 0; font: 700 20px/1 ui-rounded, sans-serif; color: var(--muted);
  display: none; }
#pet.dim #z { display: block; }

/* The pill: a tiny bar under her that opens into icon buttons. */
#pill { position: absolute; transform: translateX(-50%); width: 44px; height: 8px; border-radius: 999px;
  background: var(--pill); box-shadow: var(--pill-shadow); border: 1px solid transparent; overflow: hidden;
  transition: width 190ms cubic-bezier(0.2, 0.8, 0.2, 1), height 190ms cubic-bezier(0.2, 0.8, 0.2, 1),
    background-color 190ms ease-out, box-shadow 190ms ease-out, border-color 190ms ease-out; }
#pill.status { height: 12px; }
#pill.open { height: 40px; background: var(--glass); border-color: var(--glass-line);
  box-shadow: var(--glass-shadow); }
#mini, #bar { position: absolute; left: 50%; top: 50%; display: flex; align-items: center;
  width: max-content; white-space: nowrap; }
#mini { gap: 3px; transform: translate(-50%, -50%); transition: opacity 110ms ease-out; }
#pill.open #mini { opacity: 0; }
#bar { padding: 0 3px; transform: translate(-50%, -50%) scale(0.55); opacity: 0; pointer-events: none;
  transition: opacity 150ms ease-out 30ms, transform 190ms cubic-bezier(0.2, 0.8, 0.2, 1); }
#pill.open #bar { opacity: 1; transform: translate(-50%, -50%); pointer-events: auto; }
#bar button { height: 32px; min-width: 38px; padding: 0 9px; border-radius: 16px; display: flex;
  align-items: center; justify-content: center; gap: 5px; }
#bar button:hover { background: var(--press); }
#bar button:focus-visible { outline: none; background: var(--press); }
#bar svg { width: 18px; height: 18px; }
#bar .sep { width: 1px; height: 18px; background: var(--sep); margin: 0 2px; }
#bar .chev svg { width: 14px; height: 14px; transition: transform 160ms ease-out; }
body.list #bar .chev svg { transform: rotate(180deg); }
#pill:not(.status) .tasks-part { display: none; }

/* Status dots: working breathes in her own colour (--pet-*, set from her pet.json), needs-you is
   one warm dot, an unseen finish is a green check. */
.dots { display: flex; align-items: center; gap: 3px; }
.dot { width: 6px; height: 6px; border-radius: 50%; flex: none; }
.dot.work { background: var(--work); animation: breathe 1.8s ease-in-out infinite; }
.dot.work:nth-child(2) { animation-delay: 0.3s; }
.dot.work:nth-child(3) { animation-delay: 0.6s; }
.dot.ask { background: var(--ask); }
.dot.ok { width: 8px; height: 8px; background: var(--ok); color: var(--on-dot); display: flex;
  align-items: center; justify-content: center; }
.dot.ok svg { width: 6px; height: 6px; stroke-width: 4.5; }
.num { font: 700 9px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", Ubuntu, sans-serif;
  color: var(--muted-dot); margin-left: -1px; }
#bar .dots { gap: 4px; }
#bar .dot { width: 7px; height: 7px; }
#bar .dot.ok { width: 10px; height: 10px; }
#bar .dot.ok svg { width: 7px; height: 7px; }
#bar .num { font-size: 10px; color: var(--muted); }
@keyframes breathe { 0%, 100% { opacity: 0.45; transform: scale(0.82); } 50% { opacity: 1; transform: none; } }

/* The task list and the pop-up share one slot under the pill. */
.card { position: absolute; display: none; border-radius: 14px; background: var(--glass);
  border: 1px solid var(--glass-line); box-shadow: var(--glass-shadow); }
body.list #list { display: block; }
#list { padding: 4px; }
/* The slot leaves room for the open pill's shadow; the list tucks up closer than that. */
#list[data-below] { margin-top: -10px; }
.row { display: flex; align-items: center; gap: 8px; height: 30px; padding: 0 8px; border-radius: 10px;
  cursor: pointer; }
.row:hover { background: var(--press); }
.row .title { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
  font-size: 12.5px; }
.row .title.word { color: var(--muted); }
.row .machine { flex: none; max-width: 72px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
  color: var(--muted); font-size: 11px; }
.badge { flex: none; width: 16px; height: 16px; border-radius: 50%; color: var(--on-dot); display: flex;
  align-items: center; justify-content: center; }
.badge svg { width: 10px; height: 10px; stroke-width: 2.6; }
.badge.needs-you { background: var(--ask); }
.badge.limited { background: var(--limit); }
.badge.failed { background: var(--bad); }
.badge.done { background: var(--ok); }
.badge.done svg { stroke-width: 3.2; }
.badge.working { border: 2px solid var(--work); border-top-color: transparent; width: 13px; height: 13px;
  margin: 1.5px; animation: spin 0.9s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
/* Under a closed pill the pop-up rides up close to it, and steps down when the pill opens. */
#toast { --lift: 0px; height: 34px; padding: 0 12px 0 9px; align-items: center; gap: 7px; cursor: pointer;
  border-radius: 17px; opacity: 0; transform: translateY(calc(var(--lift) - 4px));
  transition: opacity 180ms ease-out, transform 190ms cubic-bezier(0.2, 0.8, 0.2, 1); }
#toast[data-below] { --lift: -38px; }
body.pill-open #toast[data-below] { --lift: -10px; }
body.toast #toast { display: flex; }
body.toast.toast-in #toast { opacity: 1; transform: translateY(var(--lift)); }
body.toast.toast-in #toast.fading { opacity: 0; transition: opacity 280ms ease-in; }
#toast .title { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
  font-size: 12.5px; font-weight: 650; }

/* Reduced motion, a still pet or a paused window: nothing breathes, spins or slides. */
body.still .dot.work, body.still .badge.working { animation: none; }
body.still .badge.working { border-top-color: var(--work); opacity: 0.8; }
body.still #pill, body.still #bar, body.still #mini, body.still #toast, body.still #fade,
body.still #bar .chev svg { transition: none; }
</style></head><body aria-hidden="true">
<div id="fade">
<div id="pet"><div id="sprite"><img id="sheet" alt="" draggable="false"></div><span id="z">z</span></div>
<div id="pill"><div id="mini" class="dots"></div><div id="bar"><button id="new" tabindex="-1"></button>
<span class="sep tasks-part"></span><button id="tasks" class="tasks-part" tabindex="-1"><span class="dots"></span>
<span class="chev"></span></button></div></div>
</div>
<div id="list" class="card"></div>
<div id="toast" class="card"></div>
</body></html>`;
}

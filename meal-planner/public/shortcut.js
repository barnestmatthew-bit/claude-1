// The iPhone shortcut's one-tap setup sheet (both layouts). What the shortcut does: server/shortcut.js.
//
//   openShortcut({ api, toast })

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CSS = `
.sc-sheet { border: 0; padding: 0; border-radius: 28px; width: min(420px, calc(100vw - 24px)); max-height: calc(100dvh - 24px);
  background: var(--c-surface, #FBFAF7); color: var(--c-text, #1C1A17); box-shadow: 0 24px 60px rgba(0,0,0,.3); }
.sc-sheet::backdrop { background: rgba(0,0,0,.4); }
.sc-in { padding: 22px 22px 18px; display: grid; gap: 14px; font: 15px/1.45 var(--font-sans, -apple-system, system-ui, sans-serif); }
.sc-head { display: flex; align-items: start; gap: 12px; }
.sc-head div { flex: 1; } .sc-k { font: 600 11px/1 var(--font-mono, ui-monospace, monospace); letter-spacing: .12em; text-transform: uppercase; color: var(--c-muted, #655E55); }
.sc-head b { display: block; font-size: 20px; margin-top: 6px; }
.sc-x { border: 0; width: 34px; height: 34px; border-radius: 50%; background: var(--c-bg, #ECE7DF); color: inherit; font-size: 15px; cursor: pointer; }
.sc-btn { display: flex; align-items: center; justify-content: center; min-height: 50px; border-radius: 99px;
  background: var(--c-inverse, #1E1C1A); color: var(--c-on-inverse, #FBFAF7); font-weight: 600; font-size: 16px; text-decoration: none; }
.sc-use { margin: 0; padding: 14px 16px; border-radius: 18px; background: var(--c-bg, #ECE7DF); }
.sc-small { font-size: 13px; color: var(--c-muted, #655E55); margin: 0; } .sc-small a { color: inherit; }
`;

export async function openShortcut({ api, toast }) {
  let info;
  try { info = await api('/api/shortcut'); } catch (e) { toast(e.message); return; }
  if (!document.getElementById('sc-css')) document.head.insertAdjacentHTML('beforeend', `<style id="sc-css">${CSS}</style>`);
  document.querySelector('.sc-sheet')?.remove();
  const file = new URL(info.file, location.origin).href;
  // Shortcuts' own import link: adds the shortcut straight from our address, no Downloads folder.
  const add = `shortcuts://import-shortcut?url=${encodeURIComponent(file)}&name=${encodeURIComponent('Meal Planner')}`;
  const d = document.createElement('dialog');
  d.className = 'sc-sheet';
  d.setAttribute('aria-label', 'iPhone shortcut');
  d.innerHTML = `<div class="sc-in">
    <div class="sc-head"><div><span class="sc-k">iPhone · one-time</span><b>Send TikToks here in one tap</b></div><button class="sc-x" aria-label="Close">✕</button></div>
    <a class="sc-btn" href="${esc(add)}">Add the Meal Planner shortcut</a>
    <p class="sc-small">Then tap <b>Add Shortcut</b>. If nothing opens, <a href="${esc(file)}" download="Meal Planner.shortcut">get the file instead</a> and open it from Downloads.</p>
    <p class="sc-use"><b>Using it:</b> on any TikTok recipe tap <b>Share → More → Meal Planner</b>. The recipe opens here, credited to the creator.</p>
    <p class="sc-small">The first time, tap <b>Always Allow</b> when it asks to open your planner, and sign in if Safari asks.</p>
  </div>`;
  document.body.append(d);
  const close = () => { d.close(); d.remove(); };
  d.querySelector('.sc-x').onclick = close;
  d.addEventListener('click', (e) => { if (e.target === d) close(); });
  d.showModal();
}

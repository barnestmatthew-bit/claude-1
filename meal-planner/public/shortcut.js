// The iPhone shortcut's setup sheet (both layouts) and the notes it can open the planner with.
// How it works and why it never downloads from TikTok: server/shortcut.js.
//
//   openShortcut({ api, toast })      shortcutNote('nosave') → text or ''

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const NOTES = {
  nosave: 'The shortcut didn’t find a video saved in the last 15 minutes. In TikTok, tap Share → Save video first, then share it to Meal Planner again.',
  notiktok: 'Share a TikTok video to the shortcut (in TikTok: Share → Meal Planner).',
  limit: 'You’ve used today’s imports. Try again tomorrow.',
  off: 'The iPhone shortcut isn’t switched on for your account yet.',
};
export const shortcutNote = (why) => NOTES[why] || '';

const CSS = `
.sc-sheet { border: 0; padding: 0; border-radius: 28px; width: min(440px, calc(100vw - 24px)); max-height: calc(100dvh - 24px);
  background: var(--c-surface, #FBFAF7); color: var(--c-text, #1C1A17); box-shadow: 0 24px 60px rgba(0,0,0,.3); }
.sc-sheet::backdrop { background: rgba(0,0,0,.4); }
.sc-in { padding: 22px 22px 18px; display: grid; gap: 14px; font: 15px/1.45 var(--font-sans, -apple-system, system-ui, sans-serif); }
.sc-head { display: flex; align-items: start; gap: 12px; }
.sc-head div { flex: 1; } .sc-k { font: 600 11px/1 var(--font-mono, ui-monospace, monospace); letter-spacing: .12em; text-transform: uppercase; color: var(--c-muted, #655E55); }
.sc-head b { display: block; font-size: 20px; margin-top: 6px; }
.sc-x { border: 0; width: 34px; height: 34px; border-radius: 50%; background: var(--c-bg, #ECE7DF); color: inherit; font-size: 15px; cursor: pointer; }
.sc-steps { margin: 0; padding: 0; list-style: none; display: grid; gap: 12px; counter-reset: s; }
.sc-steps li { display: grid; grid-template-columns: 28px 1fr; gap: 10px; counter-increment: s; }
.sc-steps li::before { content: counter(s); width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center;
  background: var(--c-accent-soft, #F2672A1F); color: var(--c-accent, #F2672A); font: 700 13px/1 var(--font-mono, ui-monospace, monospace); }
.sc-steps p { margin: 0; } .sc-steps small { color: var(--c-muted, #655E55); display: block; margin-top: 4px; }
.sc-btn { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; padding: 0 18px; margin-top: 8px; border-radius: 99px; border: 0;
  background: var(--c-inverse, #1E1C1A); color: var(--c-on-inverse, #FBFAF7); font: 600 15px/1 inherit; text-decoration: none; cursor: pointer; }
.sc-btn.ghost { background: var(--c-bg, #ECE7DF); color: inherit; }
.sc-key { margin-top: 8px; font: 13px/1.3 var(--font-mono, ui-monospace, monospace); word-break: break-all; padding: 10px 12px; border-radius: 14px; background: var(--c-bg, #ECE7DF); }
.sc-foot { font-size: 13px; color: var(--c-muted, #655E55); margin: 0; }
`;

export async function openShortcut({ api, toast }) {
  let info;
  try { info = await api('/api/shortcut'); } catch (e) { toast(e.message); return; }
  if (!document.getElementById('sc-css')) document.head.insertAdjacentHTML('beforeend', `<style id="sc-css">${CSS}</style>`);
  document.querySelector('.sc-sheet')?.remove();
  const d = document.createElement('dialog');
  d.className = 'sc-sheet';
  d.setAttribute('aria-label', 'iPhone shortcut');
  d.innerHTML = `<div class="sc-in">
    <div class="sc-head"><div><span class="sc-k">One-time setup · iPhone</span><b>Share TikToks straight to your planner</b></div><button class="sc-x" aria-label="Close">✕</button></div>
    <ol class="sc-steps">
      <li><div><p><b>Copy your key.</b> It lets the shortcut add recipes to your account.</p>
        ${info.hasKey ? '<small>You made a key before. A new one stops the old one, so do this on each phone you add the shortcut to again.</small>' : ''}
        <button class="sc-btn" data-key>${info.hasKey ? 'Make a new key and copy it' : 'Copy my key'}</button><div class="sc-key" data-shown hidden></div></div></li>
      <li><div><p><b>Add the shortcut.</b> Tap below in Safari, then <b>Add Shortcut</b>. When it asks for your key, paste it.</p>
        <a class="sc-btn ghost" href="${esc(info.file)}" download="Meal Planner.shortcut">Add the shortcut</a></div></li>
      <li><div><p><b>Use it.</b> On a TikTok recipe: <b>Share → Save video</b>, then <b>Share → Meal Planner</b>.</p>
        <small>It only sends a video you saved in the last ${info.freshMinutes} minutes, never anything older. The first time, let it use Photos and reach your planner. You can delete the saved video afterwards.</small></div></li>
    </ol>
    <p class="sc-foot">Nothing is downloaded from TikTok: the video comes from TikTok’s own Save video button, and the recipe credits the creator’s link.</p>
  </div>`;
  document.body.append(d);
  const close = () => { d.close(); d.remove(); };
  d.querySelector('.sc-x').onclick = close;
  d.addEventListener('click', (e) => { if (e.target === d) close(); });
  d.querySelector('[data-key]').onclick = async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    try {
      const { key } = await api('/api/shortcut/key', { method: 'POST' });
      const shown = d.querySelector('[data-shown]');
      shown.textContent = key; shown.hidden = false; // shown once here; the server keeps only its hash
      try { await navigator.clipboard.writeText(key); toast('Key copied. Now add the shortcut and paste it.'); } catch { toast('Copy the key below, then add the shortcut.'); }
      b.textContent = 'Copied';
    } catch (err) { toast(err.message); b.disabled = false; }
  };
  d.showModal();
}

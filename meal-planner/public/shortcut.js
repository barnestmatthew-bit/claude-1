// The iPhone shortcut's one-button setup sheet (both layouts) and the notes the shortcut can open the planner with.
// What the shortcut does: server/shortcut.js.
//
//   openShortcut({ api, toast })      shortcutNote('notvideo') → text or ''

const NOTES = {
  notvideo: 'Meal Planner needs the video itself. In TikTok tap Share → Save video, then in the pop-up tap More → Meal Planner.',
  limit: 'You’ve used today’s imports. Try again tomorrow.',
  off: 'The iPhone shortcut isn’t switched on for your account.',
  oldkey: 'That shortcut is an old copy. Open Phone setup here and tap Add the Meal Planner shortcut again.',
};
export const shortcutNote = (why) => NOTES[why] || '';

const CSS = `
.sc-sheet { border: 0; padding: 0; border-radius: 28px; width: min(420px, calc(100vw - 24px)); max-height: calc(100dvh - 24px);
  background: var(--c-surface, #FBFAF7); color: var(--c-text, #1C1A17); box-shadow: 0 24px 60px rgba(0,0,0,.3); }
.sc-sheet::backdrop { background: rgba(0,0,0,.4); }
.sc-in { padding: 22px 22px 18px; display: grid; gap: 14px; font: 15px/1.45 var(--font-sans, -apple-system, system-ui, sans-serif); }
.sc-head { display: flex; align-items: start; gap: 12px; }
.sc-head div { flex: 1; } .sc-k { font: 600 11px/1 var(--font-mono, ui-monospace, monospace); letter-spacing: .12em; text-transform: uppercase; color: var(--c-muted, #655E55); }
.sc-head b { display: block; font-size: 20px; margin-top: 6px; }
.sc-x { border: 0; width: 34px; height: 34px; border-radius: 50%; background: var(--c-bg, #ECE7DF); color: inherit; font-size: 15px; cursor: pointer; }
.sc-btn { display: flex; width: 100%; align-items: center; justify-content: center; min-height: 50px; border: 0; border-radius: 99px; cursor: pointer;
  background: var(--c-inverse, #1E1C1A); color: var(--c-on-inverse, #FBFAF7); font: 600 16px/1 inherit; text-decoration: none; }
.sc-use { margin: 0; padding: 14px 16px; border-radius: 18px; background: var(--c-bg, #ECE7DF); }
.sc-small { font-size: 13px; color: var(--c-muted, #655E55); margin: 0; } .sc-small a { color: inherit; }
`;

export function openShortcut({ api, toast }) {
  if (!document.getElementById('sc-css')) document.head.insertAdjacentHTML('beforeend', `<style id="sc-css">${CSS}</style>`);
  document.querySelector('.sc-sheet')?.remove();
  const d = document.createElement('dialog');
  d.className = 'sc-sheet';
  d.setAttribute('aria-label', 'iPhone shortcut');
  d.innerHTML = `<div class="sc-in">
    <div class="sc-head"><div><span class="sc-k">iPhone · one-time</span><b>Send TikTok recipes here</b></div><button class="sc-x" aria-label="Close">✕</button></div>
    <button class="sc-btn" data-add>Add the Meal Planner shortcut</button>
    <p class="sc-small" data-after hidden>If Safari asks, tap <b>Download</b>, then open it (the ⬇ button in the address bar, or Files → Downloads) and tap <b>Add Shortcut</b>. <a data-file download="Meal Planner.shortcut">Download it again</a></p>
    <p class="sc-use"><b>Using it:</b> on a TikTok recipe tap <b>Share → Save video</b>. When TikTok pops up “Share to”, tap <b>More → Meal Planner</b>. The recipe opens here.</p>
    <p class="sc-small">It only ever gets the video you share to it. A saved video in Photos works too: Share → Meal Planner.</p>
  </div>`;
  document.body.append(d);
  const close = () => { d.close(); d.remove(); };
  d.querySelector('.sc-x').onclick = close;
  d.addEventListener('click', (e) => { if (e.target === d) close(); });
  d.querySelector('[data-add]').onclick = async (e) => {
    const b = e.currentTarget;
    b.disabled = true; b.textContent = 'Making your shortcut…';
    try {
      // Your own copy, with your key built in. The link works for 10 minutes.
      const { url } = await api('/api/shortcut/link', { method: 'POST' });
      d.querySelector('[data-file]').href = url;
      d.querySelector('[data-after]').hidden = false;
      b.textContent = 'Add the Meal Planner shortcut'; b.disabled = false;
      // A direct download: Safari hands a .shortcut file to the Shortcuts app. (Shortcuts' own import-by-link
      // only takes iCloud links now, so it fails for a file from this planner.)
      b.onclick = () => { location.href = url; };
      b.onclick();
    } catch (err) { toast(err.message); b.disabled = false; b.textContent = 'Add the Meal Planner shortcut'; }
  };
  d.showModal();
}

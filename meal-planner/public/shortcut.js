// The iPhone shortcut's setup sheet (both layouts) and the notes the shortcut can open the planner with.
// What the shortcut does: server/shortcut.js.
//
//   openShortcut({ api, toast })      shortcutNote('expired') → text or ''

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const NOTES = {
  notvideo: 'Meal Planner needs the video itself. In TikTok tap Share → Save video, then in the pop-up tap More → Meal Planner.',
  expired: 'That video waited too long and was deleted. Share it to Meal Planner again.',
  limit: 'You’ve used today’s imports. Try again tomorrow.',
  off: 'The iPhone shortcut isn’t switched on for your account.',
  noperm: 'Adding recipes isn’t turned on for you at this Table.',
  busy: 'Lots of videos at once. Wait a little, then share it again.',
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
.sc-steps { margin: 0; padding: 14px 16px 14px 34px; border-radius: 18px; background: var(--c-bg, #ECE7DF); display: grid; gap: 6px; }
.sc-small { font-size: 13px; color: var(--c-muted, #655E55); margin: 0; } .sc-small a { color: inherit; }
.sc-owner { display: grid; gap: 8px; padding: 14px 16px; border-radius: 18px; border: 1px dashed var(--c-faint, #9A9187); }
.sc-owner input { min-height: 44px; border-radius: 12px; border: 1px solid var(--c-faint, #9A9187); padding: 0 12px; font: inherit; background: var(--c-surface, #fff); color: inherit; }
`;

export async function openShortcut({ api, toast }) {
  let info;
  try { info = await api('/api/shortcut'); } catch (e) { toast(e.message); return; }
  if (!document.getElementById('sc-css')) document.head.insertAdjacentHTML('beforeend', `<style id="sc-css">${CSS}</style>`);
  document.querySelector('.sc-sheet')?.remove();
  const d = document.createElement('dialog');
  d.className = 'sc-sheet';
  d.setAttribute('aria-label', 'iPhone shortcut');
  const render = () => {
    d.innerHTML = `<div class="sc-in">
      <div class="sc-head"><div><span class="sc-k">iPhone · one-time</span><b>Send TikTok recipes here</b></div><button class="sc-x" aria-label="Close">✕</button></div>
      ${info.link
        ? `<a class="sc-btn" href="${esc(info.link)}">Add the Meal Planner shortcut</a>
           <p class="sc-small">Then tap <b>Add Shortcut</b>.</p>`
        : `<p class="sc-small">The shortcut isn’t ready to hand out yet.${info.owner ? '' : ' Ask the person who runs this planner.'}</p>`}
      <ol class="sc-steps">
        <li>On a TikTok recipe tap <b>Share → Save video</b>.</li>
        <li>In the pop-up, tap <b>More → Meal Planner</b>.</li>
        <li>The recipe opens here. The first time, tap <b>Allow</b>.</li>
      </ol>
      <p class="sc-small">It only gets the video you share to it, and the planner deletes it once the recipe is made.</p>
      ${info.owner ? `<div class="sc-owner">
        <b>${info.link ? 'Your shortcut link' : 'One-time step for you (the owner)'}</b>
        <span class="sc-small">On your Mac, open <a href="${esc(info.file)}" download="Meal Planner.shortcut">this file</a> and tap <b>Add Shortcut</b>. In Shortcuts, right-click Meal Planner → <b>Share → Copy iCloud Link</b>, and paste it here. Everyone then gets the one-tap button above.</span>
        <input data-link inputmode="url" placeholder="https://www.icloud.com/shortcuts/…" value="${esc(info.link || '')}">
        <button class="sc-btn" data-save>Save link</button>
      </div>` : ''}
    </div>`;
    d.querySelector('.sc-x').onclick = close;
    d.querySelector('[data-save]')?.addEventListener('click', async () => {
      try {
        info.link = (await api('/api/admin/shortcut-link', { method: 'PUT', body: JSON.stringify({ link: d.querySelector('[data-link]').value.trim() }) })).link;
        toast(info.link ? 'Saved. Everyone gets the one-tap button now.' : 'Link removed.');
        render();
      } catch (e) { toast(e.message); }
    });
  };
  const close = () => { d.close(); d.remove(); };
  d.addEventListener('click', (e) => { if (e.target === d) close(); });
  render();
  document.body.append(d);
  d.showModal();
}

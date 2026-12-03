// Recipe Ears settings and messages page (also the extension's options page).
const DEFAULT_PLANNER = 'https://meal-planner-mac.tail9a4bdd.ts.net:8443';
const $ = (s) => document.querySelector(s);

async function showNote() {
  const { note } = await chrome.storage.session.get('note');
  const box = $('#note');
  if (!note || Date.now() - note.at > 10 * 60000) { box.hidden = true; return; }
  box.hidden = false;
  box.className = 'card note' + (note.kind === 'error' ? ' error' : '');
  box.replaceChildren();
  const b = document.createElement('b'); b.textContent = note.kind === 'error' ? 'That didn’t work' : 'Sent';
  const p = document.createElement('div'); p.textContent = note.text;
  box.append(b, p);
}

(async () => {
  const { planner = DEFAULT_PLANNER, silent = true } = await chrome.storage.local.get(['planner', 'silent']);
  $('#planner').value = planner;
  $('#silent').checked = silent;
  showNote();
  chrome.storage.onChanged.addListener((_c, area) => { if (area === 'session') showNote(); });
})();

$('#save').addEventListener('click', async () => {
  let u;
  try { u = new URL($('#planner').value.trim()); if (!/^https?:$/.test(u.protocol)) throw 0; } catch { $('#saved').textContent = 'That isn’t a web address.'; return; }
  const planner = u.origin;
  // Chrome asks you once to let Recipe Ears reach this address (permission patterns ignore the port).
  const ok = await chrome.permissions.request({ origins: [`${u.protocol}//${u.hostname}/*`] }).catch(() => false);
  if (!ok) { $('#saved').textContent = 'Recipe Ears needs permission to reach that address.'; return; }
  await chrome.storage.local.set({ planner, silent: $('#silent').checked });
  $('#planner').value = planner;
  $('#saved').textContent = 'Saved.';
});

// Recipe Ears: click the icon on a playing TikTok to start listening, click again to stop. The sound goes to your
// Meal Planner, which reads the words with Whisper on the Mac and makes the recipe, credited to the TikTok.
const DEFAULT_PLANNER = 'https://meal-planner-mac.tail9a4bdd.ts.net:8443'; // staging; change it on the settings page
const MAX_MINUTES = 5;

async function settings() {
  const { planner = DEFAULT_PLANNER, silent = true } = await chrome.storage.local.get(['planner', 'silent']);
  return { planner: planner.replace(/\/+$/, ''), silent };
}
// Permission patterns ignore the port, so ask for the host.
function originPattern(u) { const x = new URL(u); return `${x.protocol}//${x.hostname}/*`; }
async function state() { return (await chrome.storage.session.get('rec')).rec || null; }
async function setState(rec) { await chrome.storage.session.set({ rec }); }
async function note(n) { await chrome.storage.session.set({ note: { ...n, at: Date.now() } }); }

async function ensureOffscreen() {
  if (await chrome.offscreen.hasDocument()) return;
  await chrome.offscreen.createDocument({ url: 'offscreen.html', reasons: ['USER_MEDIA'], justification: 'Hear the sound of the TikTok you clicked so Meal Planner can turn it into a recipe.' });
}

async function badge(text, color) {
  await chrome.action.setBadgeBackgroundColor({ color: color || '#B06B3B' });
  await chrome.action.setBadgeText({ text: text || '' });
  await chrome.action.setTitle({ title: text === 'REC' ? 'Recipe Ears: listening (click to stop and make the recipe)' : 'Recipe Ears: click to start listening to this TikTok' });
}

async function openPanel(n) {
  if (n) await note(n);
  await chrome.tabs.create({ url: chrome.runtime.getURL('panel.html') });
}

// Runs inside the TikTok tab: which video is playing, its caption and its creator. On a single video's page the
// address says it all; in the For You feed it's the video most in view.
function readTikTok() {
  const text = (el) => (el && el.innerText || '').trim();
  const here = location.href.match(/^https:\/\/(www\.)?tiktok\.com\/@[^/]+\/video\/\d+/);
  let url = here ? here[0] : '', box = document;
  if (!here) {
    const vids = [...document.querySelectorAll('video')];
    const best = vids.map((v) => { const r = v.getBoundingClientRect(); return { v, seen: Math.max(0, Math.min(innerHeight, r.bottom) - Math.max(0, r.top)) * (v.paused ? 0.5 : 1) }; })
      .sort((a, b) => b.seen - a.seen)[0];
    let el = best && best.v;
    while (el && el !== document.body && !el.querySelector('a[href*="/video/"]')) el = el.parentElement;
    if (el && el !== document.body) { box = el; const a = el.querySelector('a[href*="/video/"]'); url = a ? a.href.split('?')[0] : ''; }
  }
  const caption = text(box.querySelector('[data-e2e="browse-video-desc"], [data-e2e="video-desc"]'))
    || (here ? document.querySelector('meta[property="og:description"]')?.content || '' : '');
  const author = (url.match(/\/@([^/]+)\//) || [])[1]
    || text(box.querySelector('[data-e2e="browse-username"], [data-e2e="video-author-uniqueid"]'));
  return { url: url || location.href, caption: caption.slice(0, 3000), author };
}

async function start(tab) {
  if (!tab || !/^https:\/\/([a-z0-9-]+\.)*tiktok\.com\//i.test(tab.url || '')) {
    await openPanel({ kind: 'error', text: 'Open a TikTok video in this tab, let it play, then click Recipe Ears.' });
    return;
  }
  const { planner, silent } = await settings();
  if (!(await chrome.permissions.contains({ origins: [originPattern(planner)] }))) {
    await openPanel({ kind: 'error', text: `Recipe Ears doesn't have permission to reach ${planner} yet. Save the address on this page to allow it.` });
    return;
  }
  let credit = { url: tab.url, caption: '', author: '' };
  try { const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readTikTok }); if (r && r.result) credit = r.result; } catch {}
  const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
  const id = String(Date.now());
  await setState({ id, tabId: tab.id, silent, planner, credit });
  await ensureOffscreen();
  const r = await chrome.runtime.sendMessage({ target: 'offscreen', type: 'start', id, streamId, silent, planner, credit, maxMs: MAX_MINUTES * 60000 });
  if (!r || !r.ok) { await setState(null); await openPanel({ kind: 'error', text: (r && r.error) || "Couldn't start listening to that tab." }); return; }
  await badge('REC', '#d93025');
}

async function stop() {
  const rec = await state();
  if (!rec) return;
  if (rec.silent) await chrome.tabs.update(rec.tabId, { muted: true }).catch(() => {}); // keep the room quiet after
  await badge('…');
  chrome.runtime.sendMessage({ target: 'offscreen', type: 'stop' }).catch(() => {});
}

chrome.action.onClicked.addListener(async (tab) => {
  try {
    const rec = await state();
    if (rec && !rec.stopping) { await setState({ ...rec, stopping: true }); await stop(); }
    else if (!rec) await start(tab);
  } catch (e) {
    await setState(null); await badge('');
    await openPanel({ kind: 'error', text: "Couldn't listen to that tab: " + String((e && e.message) || e) });
  }
});

chrome.runtime.onMessage.addListener((msg) => {
  if (!msg || msg.target !== 'background') return;
  (async () => {
    const rec = await state();
    if (!rec || rec.id !== msg.id) return;
    if (msg.type === 'sending') { await badge('…'); return; }
    if (msg.type !== 'done') return;
    if (msg.auto && rec.silent) await chrome.tabs.update(rec.tabId, { muted: true }).catch(() => {});
    await setState(null);
    await badge('');
    if (msg.job) {
      await note({ kind: 'ok', text: `Sent ${msg.seconds} s of sound to Meal Planner.`, credit: rec.credit });
      await chrome.tabs.create({ url: `${rec.planner}/?job=${encodeURIComponent(msg.job)}` });
    } else if (msg.signIn) {
      await note({ kind: 'error', text: msg.error });
      await chrome.tabs.create({ url: `${rec.planner}/login` });
    } else {
      await openPanel({ kind: 'error', text: msg.error || 'Something went wrong.' });
    }
  })();
});

chrome.tabs.onRemoved.addListener(async (tabId) => { const rec = await state(); if (rec && rec.tabId === tabId && !rec.stopping) { await setState({ ...rec, stopping: true }); await stop(); } });

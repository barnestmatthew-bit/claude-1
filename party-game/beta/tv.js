// TV screen: the "console". Hosts the room, keeps the player list, and runs
// whichever game is picked. Games live in ./games/ and share this interface:
//   create(api) -> { meta, phase, matchWinner, addPlayer, removePlayer, setConnected,
//                    input, press, canStart, start, toLobby, update, draw, status }
// Optional: action(id, move) for games whose phones send their own moves (meta.cards:
// the card game shows each player's hand on their phone), and matchWinnerName.
import * as brawl from './games/brawl.js';
import * as race from './games/race.js';
import * as race3d from './games/race3d.js';
import * as fps from './games/fps.js';
import * as chroma from './games/chroma.js';
import * as gt from './games/gt.js';
import { COLORS } from './games/brawl-rules.js';
import { Sfx } from './sfx.js';
import { RoomManager } from './rooms.js';
import { openPeer, wrapConn, fastLane, config, PEER_PREFIX, sleep, relayHost, VERSION } from './net.js';
import { setupStick, setupDash, keepAwake } from './pad.js';
import { esc } from './fx.js';
import qrcode from './vendor/qrcode.mjs';
import { watchForUpdates, reloadFresh } from './updates.js';

const GAMES = [brawl, gt, race, race3d, fps, chroma];

// The work-in-progress copy labels itself, so nobody mixes it up with the live game.
if (location.pathname.includes('/beta/')) document.body.classList.add('is-beta');

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const ctx = canvas.getContext('2d');
const sfx = new Sfx();
let roomCode = '';
const leftAt = new Map(); // id -> time a player disconnected (lobby cleanup)

// ---------- players (shared by every game) ----------
const roster = new Map(); // id -> {id, name, color, connected}
const order = [];
const vipId = () => order.find((id) => roster.get(id)?.connected) ?? null;
// Phones that run the game without playing (joined as "host only").
const hosts = new Map(); // id -> {id, name, connected}
const hostId = () => [...hosts.values()].find((h) => h.connected)?.id ?? null;
// Who's in charge: a connected host if there is one, otherwise the VIP (first player).
const bossId = () => hostId() ?? vipId();

function addToRoster(id, name, connected) {
  let p = roster.get(id);
  const fresh = !p;
  if (!p) {
    const used = new Set([...roster.values()].map((q) => q.color));
    p = { id, name, color: COLORS.find((c) => !used.has(c)) || COLORS[roster.size % COLORS.length], connected };
    roster.set(id, p);
    order.push(id);
  }
  p.name = name;
  p.connected = connected;
  game.addPlayer(id, name, p.color);
  game.setConnected(id, connected);
  return fresh;
}
function removeFromRoster(id) {
  roster.delete(id);
  order.splice(order.indexOf(id), 1);
  game.removePlayer(id);
}

// Phones showing their own driver view: id -> {every (ms), last, names}.
const povWatch = new Map();
function streamPov(now) {
  if (!povWatch.size || !game.snapshot || game.phase === 'lobby') return;
  let plain = null, named = null;
  for (const [id, w] of povWatch) {
    if (now - w.last < w.every) continue;
    w.last = now;
    const withNames = now - w.names > 2000;
    if (withNames) w.names = now;
    const snap = withNames ? (named ||= game.snapshot(true)) : (plain ||= game.snapshot(false));
    toPhoneFast(id, game.snapshotFor ? game.snapshotFor(snap, id) : snap);
  }
}

// ---------- the current game ----------
const popups = [];
let shake = 0;
const api = {
  sfx,
  banner: (html, ms, cls) => banner(html, ms, cls),
  clearBanner: () => clearBanner(),
  popup: (text, color) => popups.push({ text, color, t: 2 }),
  shake: (v) => { shake = Math.max(shake, v); },
  toPhone: (id, msg) => (id === localId ? onLocal(msg) : toPhone(id, msg)),
  sync: () => syncPhones(),
  roomCode: () => roomCode,
  isLocal: (id) => id === localId, // the player holding this screen: their hand can't be private
  povIds: () => new Set(povWatch.keys()), // phones drawing their own view
};
let game = null;
function pickGame(id) {
  if (game && game.phase !== 'lobby') return;
  const mod = GAMES.find((m) => m.meta.id === id) || GAMES[0];
  if (game && game.meta.id === mod.meta.id) return;
  game?.dispose?.(); // e.g. the 3D view removes its canvas
  game = mod.create(api);
  for (const id2 of order) { const p = roster.get(id2); game.addPlayer(p.id, p.name, p.color); game.setConnected(p.id, p.connected); }
  try { sessionStorage.setItem('bb-game', mod.meta.id); } catch { /* ignore */ }
  renderLobby();
  syncPhones();
}

// ---------- networking ----------
// The room logic runs right here in the TV's browser. Phones connect to this
// page directly (WebRTC); `hostWs` is how the room talks back to the TV itself.
const rm = new RoomManager();
const hostWs = { readyState: 1, send: (s) => onMessage(JSON.parse(s)), close() {} };
const send = (m) => rm.handle(hostWs, m);
const toPhone = (id, msg) => send({ t: 'to', id, msg });
const toPhoneFast = (id, msg) => send({ t: 'to', id, msg, fast: true });
const inSeq = new Map(); // newest input number seen from each phone
let peer = null;
const links = new Set(); // open phone connections

function netStatus(text) {
  $('conn').textContent = text || '';
  $('conn').classList.toggle('hidden', !text);
}

const params = new URLSearchParams(location.search);
let relay = null;
let directUp = false;

// The room opens right away. Phones can then reach it two ways: directly
// (WebRTC, fastest) and through a public message relay (works on any network).
async function startHosting() {
  const saved = sessionStorage.getItem('bb-room');
  const code = saved || rm.newCode();
  rm.handle(hostWs, { t: 'host', code });
  if (!params.has('nodirect')) startDirect(code, !!saved);
  if (!params.has('norelay')) relay = relayHost(code, attach);
  const localName = sessionStorage.getItem('bb-local-name');
  if (localName) joinLocal(localName);
}

async function startDirect(code, reclaim) {
  let tries = reclaim ? 6 : 1; // after a refresh, wait for our old code to free up
  for (;;) {
    try { peer = await openPeer(PEER_PREFIX + code); break; }
    catch (e) {
      if (e.type === 'unavailable-id') {
        if (tries-- > 0) { await sleep(2500); continue; }
        return; // code taken on the direct network; the relay route still works
      }
      await sleep(5000);
    }
  }
  directUp = true;
  peer.on('connection', (c) => c.on('open', () => attach(c)));
  peer.on('disconnected', reconnectBroker);
  peer.on('open', () => { directUp = true; });
  peer.on('error', (e) => { if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) reconnectBroker(); });
}

// Lost touch with the broker: games in progress keep working, but new phones can't join directly until it's back.
let reconnecting = false;
async function reconnectBroker() {
  if (reconnecting || peer.destroyed) return;
  reconnecting = true;
  directUp = false;
  while (peer.disconnected && !peer.destroyed) {
    try { peer.reconnect(); } catch { /* retry */ }
    await sleep(3000);
  }
  reconnecting = false;
  if (!peer.disconnected) directUp = true;
}

// Shown on the lobby so problems are visible: which routes phones can use.
function updateNetLine() {
  const relays = relay ? relay.count() : 0;
  const el = $('net-line');
  if (!directUp && !relays) {
    el.textContent = '⚠ Connecting to the game network… check this device has internet';
    el.className = 'net-line bad';
  } else {
    el.textContent = `Connection: direct ${directUp ? '✓' : '✗'} · relay ${relays ? '✓' : '✗'} ${relays}/${relay.total()} · ${VERSION}`;
    el.className = 'net-line';
  }
}
setInterval(updateNetLine, 1000);

function attach(c) {
  const w = wrapConn(c);
  w.lastSeen = performance.now();
  w.conn = c;
  links.add(w);
  const onData = (d) => {
    w.lastSeen = performance.now();
    let m;
    try { m = JSON.parse(d); } catch { return; }
    rm.handle(w, m);
  };
  c.on('data', onData);
  // The fast lane: steering and snapshots skip the queue (see net.js).
  const fast = fastLane(c, onData);
  if (fast) w.sendFast = (s) => { if (!fast.send(s)) w.send(s); };
  const gone = () => { if (links.delete(w)) rm.disconnect(w); };
  c.on('close', gone);
  c.on('error', gone);
}

// Phones send input at least twice a second. If one goes quiet (screen locked,
// walked out of Wi-Fi), drop it; it rejoins its seat when it comes back.
setInterval(() => {
  const now = performance.now();
  for (const w of links) {
    if (now - w.lastSeen > 6000) { links.delete(w); rm.disconnect(w); w.conn.close(); }
  }
}, 1000);

async function showJoinInfo() {
  const cfg = await config();
  const base = cfg.joinBase || new URL('./', location.href).href;
  const full = `${base}?room=${roomCode}`;
  $('join-url').textContent = base.replace(/^https?:\/\//, '').replace(/\/$/, '');
  const qr = qrcode(0, 'M');
  qr.addData(full);
  qr.make();
  $('qr').innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}


async function onMessage(m) {
  switch (m.t) {
    case 'room':
      roomCode = m.code;
      sessionStorage.setItem('bb-room', roomCode);
      $('room-code').textContent = roomCode;
      showJoinInfo();
      break;
    case 'join': {
      if (m.hostOnly) {
        if (roster.has(m.id)) removeFromRoster(m.id); // switched from playing to hosting
        const fresh = !hosts.has(m.id);
        hosts.set(m.id, { id: m.id, name: m.name, connected: m.connected !== false });
        leftAt.delete(m.id);
        if (fresh && !m.rejoin) sfx.join();
        renderLobby(); syncPhones();
        break;
      }
      hosts.delete(m.id);
      const fresh = addToRoster(m.id, m.name, m.connected !== false);
      leftAt.delete(m.id);
      if (fresh && !m.rejoin) sfx.join();
      renderLobby(); syncPhones();
      break;
    }
    case 'leave': {
      povWatch.delete(m.id);
      inSeq.delete(m.id);
      if (hosts.has(m.id)) hosts.get(m.id).connected = false;
      const p = roster.get(m.id);
      if (p) { p.connected = false; game.setConnected(m.id, false); }
      leftAt.set(m.id, performance.now());
      renderLobby(); syncPhones();
      break;
    }
    case 'in': { // m may carry more (look, trigger, pedals)
      // Inputs can arrive out of order on the fast lane: keep only the newest.
      const last = inSeq.get(m.id) || 0;
      if (m.s && m.s < last && last - m.s < 1e6) break;
      if (m.s) inSeq.set(m.id, m.s);
      game.input(m.id, m.x, m.y, m);
      break;
    }
    case 'png': toPhoneFast(m.id, { t: 'png', c: m.c }); break; // a phone measuring its lag
    case 'dash': press(m.id); break; // the action button
    case 'card': game.action?.(m.id, m.a); break; // a card move from a phone (card games)
    case 'start': if (m.id === bossId()) tryStart(); break;
    case 'again': if (m.id === bossId() && game.phase === 'matchover') tryStart(); break;
    case 'lobby': if (m.id === bossId() && game.phase === 'matchover') toLobby(); break;
    case 'end': if (m.id === bossId() && game.phase !== 'lobby') toLobby(); break; // host ends a match early
    case 'pick': if (m.id === bossId()) pickGame(m.game); break;
    case 'pov': // a phone wants (or no longer wants) its own driver view
      if (m.on) povWatch.set(m.id, { every: 1000 / Math.min(20, Math.max(4, Number(m.rate) || 12)), last: 0, names: 0 });
      else povWatch.delete(m.id);
      break;
  }
}

function press(id) {
  const r = game.press(id);
  if (r && r.cooldown) api.toPhone(id, { t: 'cooldown', ms: r.cooldown });
}

function tryStart() {
  if (!game.canStart()) return;
  sfx.unlock();
  clearBanner(); // games may put up their own banner as they start
  game.start();
  renderLobby(); syncPhones();
}
function toLobby() {
  game.toLobby(); clearBanner(); renderLobby(); syncPhones();
}

// Tell every phone what it should show.
function syncPhones() {
  if (!game) return;
  const vip = bossId();
  const phase = game.phase;
  const meta = game.meta;
  const winner = game.matchWinner != null ? roster.get(game.matchWinner) : null;
  for (const p of roster.values()) {
    const st = phase === 'lobby' || phase === 'matchover' ? {} : game.status(p.id) || {};
    api.toPhone(p.id, {
      t: 'you', name: p.name, color: p.color, vip: p.id === vip, phase,
      id: p.id,
      game: { id: meta.id, name: meta.name, emoji: meta.emoji, stick: meta.stick, stickLabel: meta.stickLabel, stickHint: meta.stickHint, pov: meta.pov || false, povDefault: !!meta.povDefault, pedals: !!meta.pedals, brake: meta.stick === 'steer', cards: !!meta.cards },
      games: GAMES.map((m) => ({ id: m.meta.id, name: m.meta.name, emoji: m.meta.emoji })),
      button: st.button || meta.button, buttonOff: !!st.buttonOff,
      score: st.score || '', badge: st.badge || (phase === 'lobby' && p.id === vip ? 'VIP' : ''), badgeClass: st.badgeClass || '',
      overlay: st.overlay || null,
      canStart: game.canStart(), players: roster.size,
      matchWinner: winner ? winner.name : (game.matchWinnerName || null), youWon: winner === p,
    });
  }
  // Host-only phones get a control panel instead of controls.
  for (const h of hosts.values()) {
    api.toPhone(h.id, {
      t: 'you', role: 'host', name: h.name, color: '#ffd23f', vip: h.id === vip, phase, id: h.id,
      game: { id: meta.id, name: meta.name, emoji: meta.emoji, stick: meta.stick },
      games: GAMES.map((m) => ({ id: m.meta.id, name: m.meta.name, emoji: m.meta.emoji })),
      canStart: game.canStart(), players: roster.size,
      playerNames: order.map((id) => roster.get(id)).filter((p) => p.connected).map((p) => p.name),
      matchWinner: winner ? winner.name : null,
      badge: h.id === vip ? '🎛 HOST' : 'HOST (backup)', score: '', overlay: null,
    });
  }
}

// ---------- lobby UI ----------
function renderLobby() {
  if (!game) return;
  const inLobby = game.phase === 'lobby';
  $('lobby').classList.toggle('hidden', !inLobby);
  document.body.classList.toggle('in-lobby', inLobby);
  if (!inLobby) return;
  const vip = bossId();
  const picker = $('game-pick');
  picker.innerHTML = '';
  for (const m of GAMES) {
    const b = document.createElement('button');
    b.className = `game-card${m.meta.id === game.meta.id ? ' on' : ''}`;
    b.innerHTML = `<span class="g-emoji">${m.meta.emoji}</span><span><b>${esc(m.meta.name)}</b><small>${esc(m.meta.tagline)}</small></span>`;
    b.onclick = () => pickGame(m.meta.id);
    picker.appendChild(b);
  }
  $('howto').innerHTML = game.meta.howto;
  const list = $('player-list');
  list.innerHTML = '';
  for (const id of order) {
    const p = roster.get(id);
    const li = document.createElement('li');
    li.className = p.connected ? '' : 'away';
    li.innerHTML = `<span class="dot" style="background:${p.color}"></span><span class="pname"></span>${id === vip ? '<span class="vip">VIP</span>' : ''}${p.connected ? '' : '<span class="muted">reconnecting…</span>'}`;
    li.querySelector('.pname').textContent = p.name;
    list.appendChild(li);
  }
  const n = roster.size;
  $('count').textContent = n ? `${n}/8` : '';
  const host = hosts.get(hostId());
  $('host-line').textContent = host ? `🎛 Hosted by ${host.name} (not playing)` : '';
  $('local-leave').classList.toggle('hidden', localId === null);
  $('lobby-hint').innerHTML = host
    ? `<b>${esc(host.name)}</b> is hosting: they pick the game and press <b>START</b> on their phone`
    : !n
    ? 'Waiting for players to join…'
    : `<b>${esc(roster.get(vip)?.name || '')}</b>${vip === localId ? ' (VIP) taps <b>START</b> below' : ' (VIP) can pick the game and press <b>START</b> on their phone'}${n === 1 ? ' — or wait for friends!' : ''}`;
  $('start-btn').disabled = !game.canStart();
  // Card games keep each hand private on its own phone, so nobody plays on the shared screen.
  $('local-join').classList.toggle('hidden', localId !== null || !$('local-form').classList.contains('hidden') || !!game.meta.cards);
  $('local-pad').classList.toggle('hidden', localId === null || !!game.meta.cards);
  if (localId !== null) $('local-form').classList.add('hidden');
}

// ---------- banners ----------
let bannerUntil = 0;
function banner(html, ms = 1500, cls = '') {
  const b = $('banner');
  b.className = `banner ${cls}`;
  b.innerHTML = html;
  bannerUntil = ms ? performance.now() + ms : Infinity;
}
function clearBanner() { bannerUntil = 0; $('banner').classList.add('hidden'); }

// ---------- the player holding this screen (phone plugged into the TV) ----------
let localId = null;
const localWs = { readyState: 1, send: (s) => onLocal(JSON.parse(s)), close() { localId = null; $('local-pad').classList.add('hidden'); } };
const localStick = setupStick($('l-zone'), $('l-base'), $('l-knob'), { max: 50 });
const localCooldown = setupDash($('l-dash'), $('l-ring'), () => { if (localId !== null) press(localId); });

function joinLocal(name) {
  sessionStorage.setItem('bb-local-name', name);
  rm.handle(localWs, { t: 'join', code: roomCode, name, cid: 'this-screen' });
}
function onLocal(m) {
  if (m.t === 'joined') { localId = m.id; $('local-pad').classList.remove('hidden'); renderLobby(); }
  if (m.t === 'buzz') navigator.vibrate?.(m.ms);
  if (m.t === 'cooldown') localCooldown(m.ms);
  if (m.t === 'you') {
    $('local-pad').style.setProperty('--me', m.color);
    $('l-label').textContent = m.button;
    $('l-dash').classList.toggle('off', m.buttonOff);
  }
  if (m.t === 'kicked' || m.t === 'error') localWs.close();
}

$('local-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('local-name').value.trim();
  if (!name) return;
  bigScreen();
  joinLocal(name);
});
$('local-join').addEventListener('click', () => {
  $('local-join').classList.add('hidden');
  $('local-form').classList.remove('hidden');
  $('local-name').value = sessionStorage.getItem('bb-local-name') || '';
  $('local-name').focus();
});
$('start-btn').addEventListener('click', () => { bigScreen(); tryStart(); });
// The TV's own player stops playing: this screen goes back to just being the TV.
$('local-leave').addEventListener('click', () => {
  if (localId === null) return;
  sessionStorage.removeItem('bb-local-name');
  rm.rooms.get(roomCode)?.players.delete(localId);
  removeFromRoster(localId);
  localWs.close();
  renderLobby(); syncPhones();
});
$('again-btn').addEventListener('click', () => tryStart());
$('lobby-btn').addEventListener('click', () => toLobby());
$('fs-btn').addEventListener('click', () => bigScreen(true));
$('fs-corner').addEventListener('click', (e) => { e.stopPropagation(); bigScreen(true); });
$('fs-help-ok').addEventListener('click', () => $('fs-help').classList.add('hidden'));
const fsLabel = () => { $('fs-corner').textContent = document.fullscreenElement || document.webkitFullscreenElement ? '✕ Exit full screen' : '⛶ Full screen'; setTimeout(resize, 200); };
document.addEventListener('fullscreenchange', fsLabel);
document.addEventListener('webkitfullscreenchange', fsLabel);
// Lobby size: A- / A+, remembered on this screen.
let uiChosen = false;
try { uiChosen = localStorage.getItem('bb-ui') != null; } catch { /* private mode */ }
let uiScale = uiChosen ? Number(localStorage.getItem('bb-ui')) || 1 : 1;
const applyScale = (save = true) => {
  uiScale = Math.max(0.5, Math.min(1.6, Math.round(uiScale * 100) / 100));
  document.documentElement.style.setProperty('--ui', String(uiScale));
  if (save) { uiChosen = true; try { localStorage.setItem('bb-ui', String(uiScale)); } catch { /* private mode */ } }
};
$('zoom-in').addEventListener('click', (e) => { e.stopPropagation(); uiScale += 0.1; applyScale(); });
$('zoom-out').addEventListener('click', (e) => { e.stopPropagation(); uiScale -= 0.1; applyScale(); });
// Until someone picks a size, shrink the lobby to fit whatever screen this is.
function autoFit() {
  if (uiChosen) return;
  const o = $('lobby');
  uiScale = 1; applyScale(false);
  for (let i = 0; i < 10 && o.scrollHeight > o.clientHeight + 2 && uiScale > 0.55; i++) { uiScale -= 0.05; applyScale(false); }
}
applyScale(uiChosen);
addEventListener('resize', () => setTimeout(autoFit, 50));
setTimeout(autoFit, 300);
// The corner buttons fade away during a game and come back when you touch or move the mouse.
let toolsT = 0;
const showTools = () => { $('screen-tools').classList.remove('faded'); clearTimeout(toolsT); toolsT = setTimeout(() => { if (!document.body.classList.contains('in-lobby')) $('screen-tools').classList.add('faded'); }, 3500); };
for (const ev of ['pointerdown', 'pointermove', 'keydown']) addEventListener(ev, showTools, { passive: true });
showTools();

// Fullscreen + landscape + screen stays on: what you want on a phone plugged into a TV.
function bigScreen(toggle = false) {
  sfx.unlock();
  keepAwake();
  const el = document.documentElement;
  if (document.fullscreenElement || document.webkitFullscreenElement) {
    if (toggle) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    return;
  }
  const req = el.requestFullscreen || el.webkitRequestFullscreen;
  const standalone = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone;
  if (!req) { if (toggle && !standalone) $('fs-help').classList.remove('hidden'); return; } // iPhone: explain Add to Home Screen
  Promise.resolve(req.call(el))
    .then(() => screen.orientation?.lock?.('landscape'))
    .catch(() => {});
}

// ---------- drawing ----------
let W = 0, H = 0, dpr = 1;
function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  // The area you can actually see (phones: minus the browser's address bar).
  const vv = window.visualViewport;
  W = Math.round(vv ? vv.width : innerWidth); H = Math.round(vv ? vv.height : innerHeight);
  document.documentElement.style.setProperty('--vh', `${H / 100}px`);
  canvas.width = W * dpr; canvas.height = H * dpr;
  canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
}
addEventListener('resize', resize);
window.visualViewport?.addEventListener('resize', resize);
addEventListener('orientationchange', () => setTimeout(resize, 300));
resize();

// ---------- main loop ----------
let last = performance.now();
let lastSync = 0;
function frame(now) {
  // Real time since the last frame (capped, e.g. after the tab was hidden). Physics
  // runs in small steps, so the game keeps real speed even on a slow device.
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;
  if (localId !== null) game.input(localId, localStick.x, localStick.y);
  const steps = Math.max(1, Math.ceil(dt / 0.034));
  for (let i = 0; i < steps; i++) game.update(dt / steps);
  streamPov(now);

  for (const p of popups) p.t -= dt * 0.8;
  while (popups.length && popups[0].t <= 0) popups.shift();
  if (popups.length > 4) popups.shift();
  shake *= Math.exp(-dt * 12); if (shake < 0.3) shake = 0;
  if (now > bannerUntil) $('banner').classList.add('hidden');

  // Lobby: forget players who left more than 20s ago.
  if (game.phase === 'lobby') {
    for (const [id, at] of leftAt) {
      if (now - at > 20000) {
        if (hosts.has(id)) hosts.delete(id); else removeFromRoster(id);
        leftAt.delete(id); send({ t: 'kick', id }); renderLobby(); syncPhones();
      }
    }
  }
  if (now - lastSync > (game.meta.syncEvery || 3000)) { lastSync = now; syncPhones(); }
  $('match-actions').classList.toggle('hidden', game.phase !== 'matchover');

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (shake) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  game.draw(ctx, W, H, now / 1000);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  popups.forEach((p, i) => {
    ctx.globalAlpha = Math.min(1, p.t);
    ctx.font = `800 ${Math.round(H * 0.032)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 5; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.strokeText(p.text, W / 2, H - H * 0.09 - i * H * 0.045);
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, W / 2, H - H * 0.09 - i * H * 0.045);
  });
  ctx.globalAlpha = 1;
  requestAnimationFrame(frame);
}

// ---------- keyboard / mouse on the TV computer ----------
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  sfx.unlock();
  if (e.key === 'Enter') tryStart();
  if (e.key === 'Escape' && game.phase === 'matchover') toLobby();
  if (e.key === 'f' || e.key === 'F') document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
});
addEventListener('pointerdown', () => { sfx.unlock(); $('sound-hint').classList.add('hidden'); });

let savedGame = null;
try { savedGame = sessionStorage.getItem('bb-game'); } catch { /* ignore */ }
pickGame(savedGame || GAMES[0].meta.id);
if (new URLSearchParams(location.search).has('debug')) window.__console = { get game() { return game; }, roster, pickGame };
startHosting();
requestAnimationFrame(frame);

// A newer version went live: in the lobby, just reload (the room code is kept and
// phones reconnect); mid-game, offer a button instead of interrupting.
watchForUpdates((v) => {
  if (game.phase === 'lobby') { setTimeout(() => reloadFresh(v), 1500); return; }
  const b = $('update-btn');
  b.textContent = `⬆ New version (${v}) — tap to update`;
  b.onclick = () => reloadFresh(v);
  b.classList.remove('hidden');
});

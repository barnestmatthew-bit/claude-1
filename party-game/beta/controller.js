// Phone controller: joystick + dash button, plus lobby / status screens.
import { openPeer, PEER_PREFIX, sleep, relayJoin, VERSION } from './net.js';
import { setupStick, setupDash, keepAwake } from './pad.js';

const $ = (id) => document.getElementById(id);
if (location.pathname.includes('/beta/')) document.body.classList.add('is-beta');
const params = new URLSearchParams(location.search);

const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};
let cid = store.get('bb-cid');
if (!cid) { cid = Math.random().toString(36).slice(2) + Date.now().toString(36); store.set('bb-cid', cid); }

$('name').value = store.get('bb-name') || '';
$('code').value = (params.get('room') || store.get('bb-code') || '').toUpperCase();
if (params.get('room')) $('name').focus();

let peer = null;
let conn = null;
let joined = null;   // {name, code} once we've pressed JOIN
let seated = false;  // the TV accepted us at least once
let me = null;       // latest 'you' state from the TV
let hostHere = true;
let connecting = false;

// ---------- connection ----------
const send = (m) => conn && conn.open && conn.send(JSON.stringify(m));

// Route 1: a direct (WebRTC) connection to the TV. Resolves with an open connection.
async function tryDirect(code) {
  if (params.has('nodirect')) throw { type: 'disabled' };
  if (!peer || peer.destroyed || peer.disconnected) {
    peer?.destroy();
    peer = null;
    peer = await openPeer();
    peer.on('disconnected', () => { if (!peer.destroyed) peer.reconnect(); });
  }
  return new Promise((resolve, reject) => {
    const c = peer.connect(PEER_PREFIX + code, { serialization: 'raw', reliable: true });
    const onErr = (e) => { if (e.type === 'peer-unavailable') fail('no-host'); };
    const fail = (type) => { clearTimeout(timer); peer.off('error', onErr); c.close(); reject({ type }); };
    const timer = setTimeout(() => fail('timeout'), 8000);
    peer.on('error', onErr);
    c.on('open', () => { clearTimeout(timer); peer.off('error', onErr); c.route = 'direct'; resolve(c); });
  });
}

// Try both routes at once. Direct is faster, so it gets a short head start;
// the relay works on networks that block direct connections.
function bothRoutes(code) {
  const direct = tryDirect(code);
  const viaRelay = params.has('norelay') ? Promise.reject({ type: 'disabled' }) : relayJoin(code);
  return new Promise((resolve, reject) => {
    let chosen = null, directDone = false, failures = 0;
    const errs = [];
    const take = (l) => {
      if (chosen) { if (l !== chosen) l.close(); return; }
      chosen = l;
      resolve(l);
    };
    const failed = (route, e) => {
      errs.push({ route, type: e?.type || 'error', reached: e?.reached, total: e?.total });
      progress(route === 'direct' ? 'Direct route failed, waiting for relay…' : 'Relay failed, waiting for direct…');
      if (++failures === 2 && !chosen) reject(errs);
    };
    direct.then((l) => { directDone = true; take(l); }, (e) => { directDone = true; failed('direct', e); });
    viaRelay.then((l) => (directDone ? take(l) : setTimeout(() => take(l), 1500)), (e) => failed('relay', e));
  });
}

async function connect() {
  if (connecting || !joined) return;
  connecting = true;
  const want = joined;
  try {
    const link = await bothRoutes(want.code);
    if (joined !== want) { link.close(); return; }
    conn = link;
    $('route').textContent = link.route === 'relay' ? '📡 relay' : '⚡ direct';
    link.on('data', (d) => { try { onMessage(JSON.parse(d)); } catch { /* ignore */ } });
    link.on('close', () => { if (conn === link) retry(); });
    $('conn').classList.add('hidden');
    send({ t: 'join', code: want.code, name: want.name, cid });
  } catch (errs) {
    if (seated) { hostHere = false; render(); retry(); return; }
    const list = Array.isArray(errs) ? errs : [];
    const direct = list.find((e) => e.route === 'direct') || {};
    const relay = list.find((e) => e.route === 'relay') || {};
    // One automatic retry (slow networks often get through the second time),
    // unless both routes agree there's no such game.
    if (!want.retried && !(relay.type === 'no-host' && direct.type === 'no-host')) {
      want.retried = true;
      progress('Still trying…');
      setTimeout(() => { if (joined === want) connect(); }, 1000);
      return;
    }
    const detail = `Details (${VERSION}): direct: ${direct.type || '?'} · relay: ${relay.type || '?'}${relay.total ? ` (reached ${relay.reached || 0}/${relay.total} servers)` : ''}`;
    let reason;
    if (relay.type === 'no-host' && direct.type === 'no-host') reason = `No game with code ${want.code}. Check the code on the TV.`;
    else if (relay.type === 'relay-unreachable' && direct.type !== 'no-host' && direct.type !== 'timeout') reason = "Can't reach the game network. Check this phone's internet connection (try switching Wi-Fi ↔ mobile data).";
    else reason = `Couldn't reach the TV for game ${want.code}. Check the code, make sure the TV page is open, then try again.`;
    joinFailed(reason, detail);
  } finally {
    connecting = false;
  }
}

let retrying = false;
async function retry() {
  if (!joined || retrying) return;
  retrying = true;
  conn = null;
  if (seated) $('conn').classList.remove('hidden');
  await sleep(1500);
  retrying = false;
  connect();
}

function progress(text) { $('join-progress').textContent = text; }

function joinFailed(reason, detail = '') {
  progress('');
  $('join-detail').textContent = detail;
  joined = null;
  conn?.close(); conn = null;
  $('join-error').textContent = reason;
  $('join-btn').disabled = false;
  $('join-btn').textContent = 'JOIN';
  $('join').classList.remove('hidden');
  $('pad').classList.add('hidden');
  $('conn').classList.add('hidden');
}

function onMessage(m) {
  switch (m.t) {
    case 'joined':
      progress('');
      seated = true;
      hostHere = true;
      store.set('bb-code', m.code);
      $('join').classList.add('hidden');
      $('pad').classList.remove('hidden');
      $('me-name').textContent = joined.name;
      if (!me) showMsg('Joined!', 'Look at the TV…');
      else render();
      keepAwake();
      break;
    case 'error': joinFailed(m.reason); break;
    case 'kicked': seated = false; me = null; joinFailed(''); break;
    case 'you': me = m; hostHere = true; render(); break;
    case 'buzz': navigator.vibrate?.(m.ms); break;
    case 'cooldown': cooldown(m.ms); break;
    case 'hostgone': hostHere = false; render(); break;
    case 'hostback': hostHere = true; render(); break;
  }
}

$('join').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('name').value.trim();
  const code = $('code').value.trim().toUpperCase();
  if (!name || code.length !== 4) { $('join-error').textContent = 'Enter your name and the 4-letter code.'; return; }
  store.set('bb-name', name);
  $('join-error').textContent = '';
  $('join-detail').textContent = '';
  progress('Connecting to the TV…');
  $('join-btn').disabled = true;
  $('join-btn').textContent = 'Connecting…';
  seated = false;
  joined = { name, code };
  connect();
  setTimeout(() => { if (joined && !seated && !$('join-error').textContent) progress('Connecting… (slow network, hang on)'); }, 6000);
});
$('code').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, ''); });

// ---------- status screens ----------
function showMsg(title, sub = '', btn = null, btn2 = null) {
  $('msg').classList.remove('hidden');
  $('msg-title').textContent = title;
  $('msg-sub').textContent = sub;
  for (const [el, b] of [[$('msg-btn'), btn], [$('msg-btn2'), btn2]]) {
    el.classList.toggle('hidden', !b);
    if (b) { el.textContent = b.label; el.onclick = b.onClick; el.disabled = !!b.disabled; }
  }
}
const hideMsg = () => $('msg').classList.add('hidden');

function render() {
  if (!me) return;
  document.documentElement.style.setProperty('--me', me.color);
  $('me-dot').style.background = me.color;
  $('me-name').textContent = me.name;
  $('me-score').textContent = me.score || '';
  $('me-status').textContent = me.badge || '';
  $('me-status').className = `status ${me.badgeClass || ''}`;
  // The controls adapt to the game: stick label and what the button does.
  $('stick-label').textContent = me.game.stickLabel;
  $('stick-hint').textContent = me.game.stickHint;
  $('btn-label').textContent = me.button;
  $('dash').classList.toggle('off', !!me.buttonOff);
  $('msg-games').classList.add('hidden');

  if (!hostHere) return showMsg('TV disconnected', 'Waiting for the TV to come back…');

  if (me.phase === 'lobby') {
    if (!me.vip) return showMsg("You're in!", `Next up: ${me.game.emoji} ${me.game.name}. Waiting for the VIP to start…`);
    showMsg("You're the VIP!", me.players > 1 ? `${me.players} players in. Pick a game and start when everyone's here.` : 'Pick a game. Start now to practice, or wait for friends.',
      { label: 'START', onClick: () => send({ t: 'start' }), disabled: !me.canStart });
    const box = $('msg-games');
    box.innerHTML = '';
    for (const gm of me.games) {
      const b = document.createElement('button');
      b.className = gm.id === me.game.id ? 'on' : '';
      b.textContent = `${gm.emoji} ${gm.name}`;
      b.onclick = () => send({ t: 'pick', game: gm.id });
      box.appendChild(b);
    }
    box.classList.remove('hidden');
    return;
  }
  if (me.phase === 'matchover') {
    return showMsg(me.youWon ? '👑 YOU WIN!' : `${me.matchWinner || 'Nobody'} wins!`, me.vip ? '' : 'Waiting for the VIP…',
      me.vip ? { label: 'PLAY AGAIN', onClick: () => send({ t: 'again' }) } : null,
      me.vip ? { label: 'Back to lobby (switch game)', onClick: () => send({ t: 'lobby' }) } : null);
  }
  if (me.overlay) return showMsg(me.overlay.title, me.overlay.sub || '');
  hideMsg();
}

// ---------- controls ----------
const stick = setupStick($('stick-zone'), $('stick-base'), $('stick-knob'), { onRelease: () => pushInput(true) });
const cooldown = setupDash($('dash'), $('cool-ring'), () => { send({ t: 'dash' }); navigator.vibrate?.(15); });

// Keyboard (for testing on a computer): WASD/arrows + space.
const keys = new Set();
const kb = { x: 0, y: 0 };
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (e.code === 'Space') { if (!e.repeat) send({ t: 'dash' }); e.preventDefault(); return; }
  keys.add(e.code); keyStick();
});
addEventListener('keyup', (e) => { keys.delete(e.code); keyStick(); });
function keyStick() {
  const k = (...c) => c.some((x) => keys.has(x));
  kb.x = (k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0);
  kb.y = (k('KeyS', 'ArrowDown') ? 1 : 0) - (k('KeyW', 'ArrowUp') ? 1 : 0);
}

// Send the joystick ~30 times a second while it changes, plus a slow heartbeat.
let lastSent = '', lastAt = 0;
function pushInput(force = false) {
  const sx = stick.active ? stick.x : kb.x, sy = stick.active ? stick.y : kb.y;
  const x = Math.round(sx * 100) / 100, y = Math.round(sy * 100) / 100;
  const key = `${x},${y}`;
  const now = performance.now();
  if (force || key !== lastSent || now - lastAt > 500) {
    send({ t: 'in', x, y });
    lastSent = key; lastAt = now;
  }
}
// Over the relay route, send half as often to stay gentle on the public relay.
let tick = 0;
setInterval(() => { if (seated && (conn?.route !== 'relay' || ++tick % 2 === 0)) pushInput(); }, 33);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !joined) return;
  keepAwake();
  if (!conn || !conn.open) retry(); // phone was asleep: reconnect
});
document.addEventListener('contextmenu', (e) => e.preventDefault());

$('version').textContent = VERSION;

// Phone controller: joystick + dash button, plus lobby / status screens.
import { openPeer, PEER_PREFIX, sleep } from './net.js';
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

async function connect() {
  if (connecting || !joined) return;
  connecting = true;
  const want = joined;
  try {
    if (!peer || peer.destroyed || peer.disconnected) {
      peer?.destroy();
      peer = await openPeer();
      peer.on('error', (e) => { if (e.type === 'peer-unavailable') onUnavailable(); });
      peer.on('disconnected', () => { if (!peer.destroyed) peer.reconnect(); });
    }
    if (joined !== want) return;
    const c = peer.connect(PEER_PREFIX + want.code, { serialization: 'raw', reliable: true });
    conn = c;
    const timer = setTimeout(() => { if (!c.open) { c.close(); retry(); } }, 10000);
    c.on('open', () => {
      clearTimeout(timer);
      $('conn').classList.add('hidden');
      send({ t: 'join', code: want.code, name: want.name, cid });
    });
    c.on('data', (d) => { try { onMessage(JSON.parse(d)); } catch { /* ignore */ } });
    c.on('close', () => { clearTimeout(timer); if (conn === c) retry(); });
    c.on('error', () => { if (conn === c) retry(); });
  } catch (e) {
    if (!seated) joinFailed(e.type === 'timeout' || e.type === 'network' || e.type === 'server-error'
      ? "Can't reach the game network. Check your internet connection."
      : `Couldn't connect (${e.type || 'error'}). Try again.`);
    else retry();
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

function onUnavailable() {
  if (!seated) joinFailed('No game with that code. Check the TV.');
  else { hostHere = false; render(); retry(); }
}

function joinFailed(reason) {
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
  $('join-btn').disabled = true;
  $('join-btn').textContent = 'Connecting…';
  seated = false;
  joined = { name, code };
  connect();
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
setInterval(() => { if (seated) pushInput(); }, 33);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !joined) return;
  keepAwake();
  if (!conn || !conn.open) retry(); // phone was asleep: reconnect
});
document.addEventListener('contextmenu', (e) => e.preventDefault());

// Phone controller: joystick + dash button, plus lobby / status screens.
const $ = (id) => document.getElementById(id);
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

let ws = null;
let joined = null;   // {name, code} once we've pressed JOIN
let me = null;       // latest 'you' state from the TV
let hostHere = true;

// ---------- connection ----------
function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws.onopen = () => { $('conn').classList.add('hidden'); if (joined) sendJoin(); };
  ws.onclose = () => { if (joined) $('conn').classList.remove('hidden'); setTimeout(connect, 1000); };
  ws.onmessage = (e) => onMessage(JSON.parse(e.data));
}
const send = (m) => ws && ws.readyState === 1 && ws.send(JSON.stringify(m));
const sendJoin = () => send({ t: 'join', code: joined.code, name: joined.name, cid });

function onMessage(m) {
  switch (m.t) {
    case 'joined':
      store.set('bb-code', m.code);
      $('join').classList.add('hidden');
      $('pad').classList.remove('hidden');
      $('me-name').textContent = joined.name;
      if (!me) showMsg('Joined!', 'Look at the TV…');
      keepAwake();
      break;
    case 'error':
      $('join-error').textContent = m.reason;
      joined = null;
      $('join').classList.remove('hidden');
      $('pad').classList.add('hidden');
      break;
    case 'kicked':
      joined = null; me = null;
      $('join').classList.remove('hidden'); $('pad').classList.add('hidden');
      break;
    case 'you': me = m; render(); break;
    case 'buzz': navigator.vibrate?.(m.ms); break;
    case 'dashed': cooldown(1400); break;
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
  joined = { name, code };
  sendJoin();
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
  $('me-score').textContent = me.phase === 'lobby' ? '' : `${'●'.repeat(me.wins)}${'○'.repeat(Math.max(0, me.winsToWin - me.wins))}`;
  const statusText = { alive: 'IN', out: 'OUT', waiting: 'NEXT ROUND', lobby: me.vip ? 'VIP' : '' }[me.status] || '';
  $('me-status').textContent = statusText;
  $('me-status').className = `status ${me.status}`;

  if (!hostHere) return showMsg('TV disconnected', 'Waiting for the TV to come back…');

  switch (me.phase) {
    case 'lobby':
      if (me.vip) {
        showMsg("You're the VIP!", me.players > 1 ? `${me.players} players in. Start when everyone's here.` : 'Start now to practice, or wait for friends.',
          { label: 'START', onClick: () => send({ t: 'start' }), disabled: !me.canStart });
      } else {
        showMsg("You're in!", 'Waiting for the VIP to start the game…');
      }
      break;
    case 'countdown':
      if (me.status === 'waiting') return showMsg('Next round', "You'll jump in when this round ends.");
      hideMsg();
      break;
    case 'play':
      if (me.status === 'out') return showMsg('💥 You\'re out!', 'Watch the TV — next round soon.');
      if (me.status === 'waiting') return showMsg('Next round', "You'll jump in when this round ends.");
      hideMsg();
      break;
    case 'roundover':
      if (me.status === 'alive' && me.roundWinner === me.name) return showMsg('🏆 You won the round!', `${me.wins} of ${me.winsToWin}`);
      showMsg(me.roundWinner ? `${me.roundWinner} won the round` : 'Round over', 'Get ready…');
      break;
    case 'matchover':
      showMsg(me.youWon ? '👑 YOU WIN!' : `${me.matchWinner} wins!`, me.vip ? '' : 'Waiting for the VIP…',
        me.vip ? { label: 'PLAY AGAIN', onClick: () => send({ t: 'again' }) } : null,
        me.vip ? { label: 'Back to lobby', onClick: () => send({ t: 'lobby' }) } : null);
      break;
  }
}

// ---------- joystick ----------
const zone = $('stick-zone'), base = $('stick-base'), knob = $('stick-knob');
let stickId = null, cx = 0, cy = 0, sx = 0, sy = 0;
const MAX = 60;

zone.addEventListener('pointerdown', (e) => {
  if (stickId !== null) return;
  stickId = e.pointerId;
  zone.setPointerCapture(e.pointerId);
  const r = zone.getBoundingClientRect();
  cx = e.clientX; cy = e.clientY;
  base.style.left = `${cx - r.left}px`; base.style.top = `${cy - r.top}px`;
  base.classList.add('on');
  moveStick(e);
});
zone.addEventListener('pointermove', (e) => { if (e.pointerId === stickId) moveStick(e); });
const endStick = (e) => {
  if (e.pointerId !== stickId) return;
  stickId = null; sx = 0; sy = 0;
  base.classList.remove('on');
  knob.style.transform = 'translate(-50%, -50%)';
  pushInput(true);
};
zone.addEventListener('pointerup', endStick);
zone.addEventListener('pointercancel', endStick);

function moveStick(e) {
  let dx = e.clientX - cx, dy = e.clientY - cy;
  const d = Math.hypot(dx, dy);
  if (d > MAX) { dx = (dx / d) * MAX; dy = (dy / d) * MAX; }
  knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  const dead = 8;
  if (d < dead) { sx = 0; sy = 0; } else { sx = dx / MAX; sy = dy / MAX; }
}

// Send joystick ~30 times a second while it changes, plus a slow heartbeat.
let lastSent = '', lastAt = 0;
function pushInput(force = false) {
  const x = Math.round(sx * 100) / 100, y = Math.round(sy * 100) / 100;
  const key = `${x},${y}`;
  const now = performance.now();
  if (force || key !== lastSent || now - lastAt > 500) {
    send({ t: 'in', x, y });
    lastSent = key; lastAt = now;
  }
}
setInterval(() => { if (joined) pushInput(); }, 33);

// ---------- dash ----------
const dashBtn = $('dash');
dashBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  dashBtn.classList.add('pressed');
  send({ t: 'dash' });
  navigator.vibrate?.(15);
});
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) dashBtn.addEventListener(ev, () => dashBtn.classList.remove('pressed'));

const ring = $('cool-ring');
const CIRC = 2 * Math.PI * 46;
ring.style.strokeDasharray = CIRC;
ring.style.strokeDashoffset = 0;
let coolEnd = 0, coolLen = 1;
function cooldown(ms) { coolLen = ms; coolEnd = performance.now() + ms; dashBtn.classList.add('cooling'); requestAnimationFrame(coolTick); }
function coolTick() {
  const left = coolEnd - performance.now();
  if (left <= 0) { ring.style.strokeDashoffset = 0; dashBtn.classList.remove('cooling'); return; }
  ring.style.strokeDashoffset = CIRC * (left / coolLen);
  requestAnimationFrame(coolTick);
}

// Keyboard (for testing on a computer): WASD/arrows + space.
const keys = new Set();
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (e.code === 'Space') { if (!e.repeat) send({ t: 'dash' }); e.preventDefault(); return; }
  keys.add(e.code); keyStick();
});
addEventListener('keyup', (e) => { keys.delete(e.code); keyStick(); });
function keyStick() {
  if (stickId !== null) return;
  const k = (...c) => c.some((x) => keys.has(x));
  sx = (k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0);
  sy = (k('KeyS', 'ArrowDown') ? 1 : 0) - (k('KeyW', 'ArrowUp') ? 1 : 0);
}

// Keep the screen on while playing (where the browser allows it).
let lock = null;
async function keepAwake() {
  try { if ('wakeLock' in navigator && !lock) { lock = await navigator.wakeLock.request('screen'); lock.onrelease = () => { lock = null; }; } } catch { /* not allowed on http */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && joined) keepAwake(); });
document.addEventListener('contextmenu', (e) => e.preventDefault());

connect();

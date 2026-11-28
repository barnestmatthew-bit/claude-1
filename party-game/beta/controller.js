// Phone controller: joystick + dash button, plus lobby / status screens.
import { openPeer, PEER_PREFIX, sleep, relayJoin, fastLane, VERSION } from './net.js';
import { setupStick, setupDash, keepAwake } from './pad.js';
import { createDrivePad } from './drive-pad.js';
import { createGamepads } from './gamepad.js';
import { watchForUpdates, reloadFresh } from './updates.js';
import { cardHTML, CARD_CSS, HUES, HUE_NAMES } from './games/chroma-cards.js';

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
let myId = null;     // our player id in this room
let hostHere = true;
let connecting = false;

// ---------- connection ----------
const send = (m) => conn && conn.open && conn.send(JSON.stringify(m));
// Steering, pings: take the fast lane when there is one.
const sendFast = (m) => { if (!(conn && conn.fast && conn.fast.open && conn.fast.send(JSON.stringify(m)))) send(m); };
// Every input gets a rising number, so the TV can drop ones that arrive late
// (time-based, so it keeps rising across a reload).
let inputSeq = Date.now();
const nextSeq = () => (inputSeq = Math.max(inputSeq + 1, Date.now()));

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
    c.on('open', () => {
      clearTimeout(timer); peer.off('error', onErr); c.route = 'direct';
      // The fast lane for steering and race snapshots (see net.js).
      c.fast = fastLane(c, (d) => { if (conn === c) { try { onMessage(JSON.parse(d)); } catch { /* ignore */ } } });
      resolve(c);
    });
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
    send({ t: 'join', code: want.code, name: want.name, cid, hostOnly: !!want.hostOnly });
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
      myId = m.id;
      if (povOn) send({ t: 'pov', on: true, rate: povRate() });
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
    case 'snap': pov?.apply(m); break;
    case 'png': showLag(performance.now() - m.c); break;
    case 'cards': cardsMsg = m; renderCards(); break;
    case 'cardsErr': cardsFlash(m.error); break;
    case 'hostgone': hostHere = false; render(); break;
    case 'hostback': hostHere = true; render(); break;
  }
}

$('join').addEventListener('submit', (e) => { e.preventDefault(); startJoin(false); });
$('host-btn').addEventListener('click', () => startJoin(true));
function startJoin(hostOnly) {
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
  joined = { name, code, hostOnly };
  connect();
  setTimeout(() => { if (joined && !seated && !$('join-error').textContent) progress('Connecting… (slow network, hang on)'); }, 6000);
}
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
  $('pad').classList.toggle('hosting', me.role === 'host');
  if (me.role === 'host') return renderHost();
  document.documentElement.style.setProperty('--me', me.color);
  $('me-dot').style.background = me.color;
  $('me-name').textContent = me.name;
  $('me-score').textContent = me.score || '';
  $('me-status').textContent = me.badge || '';
  $('me-status').className = `status ${me.badgeClass || ''}`;
  // The controls adapt to the game: stick label and what the button does.
  const steer = me.game.stick === 'steer';
  const fps = me.game.stick === 'fps';
  $('pad').classList.toggle('steer', steer);
  $('pad').classList.toggle('fps', fps);
  $('look-zone').classList.toggle('hidden', !fps);
  $('aim-btn').classList.toggle('hidden', !fps || !tiltSupported);
  if (!fps && gyro.on) toggleGyro();
  if (!fps) fireHeld = false;
  $('wheel').classList.toggle('hidden', !steer);
  $('brake').classList.toggle('hidden', !me.game.brake);
  $('gas').classList.toggle('hidden', !me.game.pedals);
  // Driving games (Apex GT) use the full-screen driving pad; its settings live behind ⚙.
  const driving = !!me.game.pedals;
  $('pad').classList.toggle('driving', driving);
  drive.show(driving);
  $('set-btn').classList.toggle('hidden', !driving);
  $('aid-btn').classList.add('hidden');
  showAids();
  $('pad').classList.toggle('pedals', !!me.game.pedals);
  if (!me.game.pedals) gasHeld = false;
  $('tilt-btn').classList.toggle('hidden', !steer || !tiltSupported || !!me.game.pedals);
  $('pov-btn').classList.toggle('hidden', !me.game.pov || !!me.game.pedals);
  const cardsMode = !!me.game.cards;
  $('pad').classList.toggle('cards', cardsMode);
  $('cards').classList.toggle('hidden', !cardsMode);
  if (!cardsMode) $('cards-pick').classList.add('hidden');
  if (!me.game.pov && povOn) setPov(false);
  // Games drawn on the phone by default (Apex GT): switch My view on once.
  if (me.game.povDefault && !povOn && povAuto !== me.game.id && me.phase !== 'lobby' && !params.has('nopov')) { povAuto = me.game.id; setPov(true); }
  if (!steer && tilt.on) toggleTilt();
  $('stick-label').textContent = me.game.stickLabel;
  $('stick-hint').textContent = me.game.stickHint;
  $('btn-label').textContent = me.button;
  $('dash').classList.toggle('off', !!me.buttonOff);
  $('msg-games').classList.add('hidden');

  if (!hostHere) return showMsg('TV disconnected', 'Waiting for the TV to come back…');

  if (me.phase === 'lobby') {
    if (!me.vip) return showMsg("You're in!", `Next up: ${me.game.emoji} ${me.game.name}. Waiting for the game to start…`);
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

// A host-only phone: a control panel for the game, no controls.
function renderHost() {
  document.documentElement.style.setProperty('--me', '#ffd23f');
  $('me-dot').style.background = '#ffd23f';
  $('me-name').textContent = me.name;
  $('me-score').textContent = '';
  $('me-status').textContent = me.badge || '🎛 HOST';
  $('me-status').className = 'status good';
  for (const id of ['tilt-btn', 'pov-btn', 'aim-btn', 'cam-btn', 'aid-btn', 'gear-up', 'gear-dn', 'set-btn']) $(id).classList.add('hidden');
  $('pad').classList.remove('driving');
  drive.show(false);
  $('msg-games').classList.add('hidden');
  if (!hostHere) return showMsg('TV disconnected', 'Waiting for the TV to come back…');
  if (!me.vip) return showMsg('🎛 Backup host', 'Another host is running the game. You take over if they leave.');
  const who = me.playerNames?.length ? me.playerNames.join(', ') : 'nobody yet';
  if (me.phase === 'lobby') {
    showMsg("🎛 You're hosting", `${me.players} player${me.players === 1 ? '' : 's'}: ${who}. Pick a game and start.`,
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
    return showMsg(`🏆 ${me.matchWinner || 'Nobody'} wins!`, 'Run it back, or pick another game.',
      { label: 'PLAY AGAIN', onClick: () => send({ t: 'again' }) },
      { label: 'Back to lobby (switch game)', onClick: () => send({ t: 'lobby' }) });
  }
  showMsg(`${me.game.emoji} ${me.game.name}`, `In progress · ${who}`, null,
    { label: 'End match now', onClick: () => { if (confirm('End this match and go back to the lobby?')) send({ t: 'end' }); } });
}

// ---------- card games: your hand ----------
const cardStyle = document.createElement('style');
cardStyle.textContent = CARD_CSS;
document.head.appendChild(cardStyle);
let cardsMsg = null, wildCard = null, flashT = 0, lastHand = new Set();
const ORDER = { number: 0, block: 1, flip: 2, plus2: 3, prism: 4, prism4: 5 };
const HUE_ORDER = ['ember', 'tide', 'bloom', 'moss'];
const sortHand = (h) => [...h].sort((a, b) => (HUE_ORDER.indexOf(a.color) + 9) % 9 - (HUE_ORDER.indexOf(b.color) + 9) % 9 || ORDER[a.kind] - ORDER[b.kind] || (a.value ?? 0) - (b.value ?? 0));
const cardMove = (a) => { send({ t: 'card', a }); navigator.vibrate?.(10); };
const cardLegal = () => cardsMsg?.v?.legal || [];
const canCard = (type) => cardLegal().some((a) => a.type === type);

function cardsFlash(text) {
  $('cards-status').textContent = text;
  $('cards-status').classList.remove('mine');
  clearTimeout(flashT);
  flashT = setTimeout(renderCards, 1800);
}

function renderCards() {
  const m = cardsMsg, v = m?.v;
  if (!v) {
    $('cards-pile').innerHTML = '';
    $('cards-hand').innerHTML = '';
    $('cards-status').textContent = 'Waiting for the deal…';
    $('cards-log').innerHTML = '';
    for (const id of ['c-draw', 'c-pass', 'c-catch', 'c-clash']) $(id).disabled = true;
    return;
  }
  const nameOf = (k) => m.names?.[k] || '?';
  const mine = v.phase === 'playing' && v.turn === v.you;
  $('cards-pile').style.setProperty('--ring', HUES[v.currentColor] || '#fff');
  $('cards-pile').innerHTML = v.topCard ? cardHTML(v.topCard, { chosen: v.topCard.color ? null : v.currentColor }) : '';
  let status;
  if (v.phase !== 'playing') status = 'Round over';
  else if (mine && v.pendingDraw) status = `Stack a card, or take ${v.pendingDraw}`;
  else if (mine && v.hasDrawn) status = 'Play the card you drew, or pass';
  else if (mine) status = `Your turn · match ${HUE_NAMES[v.currentColor]}`;
  else status = `${nameOf(v.turn)}'s turn`;
  $('cards-status').textContent = status;
  $('cards-status').classList.toggle('mine', mine);
  $('cards-log').innerHTML = (m.log || []).slice(0, 2).map((l) => `<li></li>`).join('');
  [...$('cards-log').children].forEach((li, i) => { li.textContent = m.log[i]; });

  const playable = new Set(cardLegal().filter((a) => a.type === 'play').map((a) => a.cardId));
  const fresh = new Set();
  $('cards-hand').innerHTML = sortHand(v.hand).map((c) => {
    const cls = [];
    if (mine) cls.push(playable.has(c.id) ? 'playable' : 'dim');
    if (c.id === v.drawnCardId) cls.push('drawn');
    if (lastHand.size && !lastHand.has(c.id)) cls.push('deal');
    fresh.add(c.id);
    return cardHTML(c, { button: true, extra: cls.join(' ') });
  }).join('');
  lastHand = fresh;

  $('c-draw').disabled = !canCard('draw');
  $('c-draw').textContent = v.pendingDraw && mine ? `TAKE ${v.pendingDraw}` : 'DRAW';
  $('c-draw').classList.toggle('go', mine && !playable.size && canCard('draw'));
  $('c-pass').classList.toggle('hidden', !canCard('pass'));
  const clash = canCard('clash');
  $('c-clash').disabled = !clash;
  $('c-clash').classList.toggle('hot', clash);
  // Catch shows whenever someone is down to one card, so it never gives away who forgot.
  const someoneOnOne = v.players.some((p) => p.id !== v.you && p.cardCount === 1);
  $('c-catch').classList.toggle('hidden', !someoneOnOne || v.phase !== 'playing');
}

$('cards-hand').addEventListener('click', (e) => {
  const b = e.target.closest('[data-card]');
  if (!b || !cardsMsg?.v) return;
  const move = cardLegal().find((a) => a.type === 'play' && a.cardId === b.dataset.card);
  if (!move) { if (cardsMsg.v.turn === cardsMsg.v.you) cardsFlash(cardsMsg.v.hasDrawn ? 'Play the card you drew, or pass' : "That card doesn't match"); return; }
  if (move.needsColor) { wildCard = move.cardId; $('cards-pick').classList.remove('hidden'); return; }
  cardMove({ type: 'play', cardId: move.cardId });
});
$('cards-hues').innerHTML = HUE_ORDER.map((c) => `<button data-hue="${c}" style="background:${HUES[c]}">${HUE_NAMES[c]}</button>`).join('');
$('cards-hues').addEventListener('click', (e) => {
  const c = e.target.closest('[data-hue]')?.dataset.hue;
  if (!c || !wildCard) return;
  $('cards-pick').classList.add('hidden');
  cardMove({ type: 'play', cardId: wildCard, color: c });
  wildCard = null;
});
$('cards-cancel').addEventListener('click', () => { wildCard = null; $('cards-pick').classList.add('hidden'); });
$('c-draw').addEventListener('click', () => cardMove({ type: 'draw' }));
$('c-pass').addEventListener('click', () => cardMove({ type: 'pass' }));
$('c-clash').addEventListener('click', () => cardMove({ type: 'clash' }));
$('c-catch').addEventListener('click', () => cardMove({ type: 'catch' }));

// ---------- controls ----------
const stick = setupStick($('stick-zone'), $('stick-base'), $('stick-knob'), { max: 70, onRelease: () => pushInput(true) });
const cooldown = setupDash($('dash'), $('cool-ring'), () => { send({ t: 'dash' }); navigator.vibrate?.(15); });
const clamp1 = (v) => Math.max(-1, Math.min(1, v));

// BRAKE (racing): hold it down.
let brakeHeld = false;
const brakeBtn = $('brake');
brakeBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  try { brakeBtn.setPointerCapture(e.pointerId); } catch { /* not a real touch */ }
  brakeHeld = true;
  brakeBtn.classList.add('pressed');
  navigator.vibrate?.(10);
  pushInput(true);
});
for (const ev of ['pointerup', 'pointercancel']) brakeBtn.addEventListener(ev, () => { brakeHeld = false; brakeBtn.classList.remove('pressed'); pushInput(true); });

// GAS (Apex GT): hold it down. The pedal goes down over a moment, like a real one,
// so the car doesn't lurch.
let gasHeld = false, gasLevel = 0, gasAt = 0;
const gasBtn = $('gas');
gasBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  try { gasBtn.setPointerCapture(e.pointerId); } catch { /* not a real touch */ }
  gasHeld = true;
  gasBtn.classList.add('pressed');
  navigator.vibrate?.(8);
  pushInput(true);
});
for (const ev of ['pointerup', 'pointercancel']) gasBtn.addEventListener(ev, () => { gasHeld = false; gasBtn.classList.remove('pressed'); pushInput(true); });
function pedals() {
  const now = performance.now(), dt = Math.min(0.1, (now - gasAt) / 1000);
  gasAt = now;
  const want = gasHeld || kb.y < 0 || (stick.active && stick.y < -0.6) ? 1 : 0;
  gasLevel = want ? Math.min(1, gasLevel + dt * 6) : 0;
  const br = brakeHeld || kb.y > 0 || (stick.active && stick.y > 0.6) ? 1 : 0;
  return { th: Math.round(gasLevel * 100) / 100, br };
}

// Driving aids (Apex GT): 2 = all on (ABS, traction, stability, braking line),
// 1 = off, 0 = off with manual gears (the + / − paddles). Remembered on this phone.
let aids = Number(store.get('bb-aids') ?? 2);
if (![0, 1, 2].includes(aids)) aids = 2;
let gearUp = 0, gearDn = 0; // presses so far (the TV acts on new ones, so a lost message can't lose a shift)
const AID_LABEL = ['🛞 Aids off · manual', '🛞 Aids off', '🛟 Aids on'];
function showAids() {
  $('aid-btn').textContent = AID_LABEL[aids];
  $('aid-btn').classList.toggle('on', aids < 2);
  const manual = aids === 0 && !!me?.game?.pedals && me?.role !== 'host';
  $('gear-up').classList.toggle('hidden', !manual);
  $('gear-dn').classList.toggle('hidden', !manual);
}
$('aid-btn').addEventListener('click', () => { aids = (aids + 2) % 3; store.set('bb-aids', String(aids)); showAids(); pushInput(true); });
for (const [id, up] of [['gear-up', true], ['gear-dn', false]]) {
  $(id).addEventListener('pointerdown', (e) => { e.preventDefault(); if (up) gearUp++; else gearDn++; navigator.vibrate?.(12); pushInput(true); });
}

// The driving pad (Apex GT) and physical controllers.
const drive = createDrivePad($('pad'), {
  onChange: () => pushInput(true),
  onReset: () => send({ t: 'dash' }),
  onShift: (d) => { if (d > 0) gearUp++; else gearDn++; pushInput(true); },
  onCam: () => pov?.cycleCam?.(),
  onPov: () => setPov(!povOn),
  getAids: () => aids,
  setAids: (v) => { aids = v; store.set('bb-aids', String(aids)); showAids(); pushInput(true); },
  onMessage: (text) => drive.openSettings(text),
});
$('set-btn').addEventListener('click', () => drive.openSettings());
const pads = createGamepads();
let gp = null; // latest controller state

// Lag readout: how long a message takes to get to the TV and back.
let lagMs = null;
function showLag(ms) {
  lagMs = lagMs == null ? ms : lagMs * 0.7 + ms * 0.3;
  const route = conn?.route === 'relay' ? '📡' : '⚡';
  const el = $('route');
  el.textContent = `${route} ${Math.round(lagMs)} ms`;
  el.className = `route ${lagMs < 60 ? 'good' : lagMs < 150 ? 'ok' : 'bad'}`;
}
setInterval(() => { if (seated && me && me.role !== 'host') sendFast({ t: 'png', c: performance.now() }); }, 1000);

// Tilt steering: turn the phone like a steering wheel. Uses the direction of
// gravity across the screen, measured from how you held it when you switched
// tilt on (so it works the same on iPhone and Android, in any orientation).
const tilt = { on: false, x: 0, zero: null, angle: 0 };
// Motion sensors only work on secure (https) pages, e.g. the GitHub Pages site.
const tiltSupported = window.isSecureContext && typeof DeviceMotionEvent !== 'undefined';
function onMotion(e) {
  const a = e.accelerationIncludingGravity;
  if (!tilt.on || !a || a.x == null) return;
  const ang = Math.atan2(a.x, a.y);
  if (tilt.zero == null) tilt.zero = ang;
  const d = Math.atan2(Math.sin(ang - tilt.zero), Math.cos(ang - tilt.zero));
  const target = clamp1(-d / (32 * Math.PI / 180));
  tilt.x += (target - tilt.x) * 0.35; // smooth out jitter
}
async function toggleTilt() {
  if (tilt.on) {
    tilt.on = false;
    removeEventListener('devicemotion', onMotion);
    $('tilt-btn').classList.remove('on');
    pushInput(true);
    return;
  }
  try {
    if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
      if (await DeviceMotionEvent.requestPermission() !== 'granted') throw new Error('denied');
    }
  } catch {
    showMsg('Tilt not allowed', 'Allow motion access for this site to steer by tilting.', { label: 'OK', onClick: () => render() });
    return;
  }
  tilt.on = true; tilt.zero = null; tilt.x = 0;
  addEventListener('devicemotion', onMotion);
  $('tilt-btn').classList.add('on');
  navigator.vibrate?.(20);
}
$('tilt-btn').addEventListener('click', toggleTilt);

// "My view": your own 3D driver view, drawn on this phone behind the controls.
let pov = null, povOn = false, povAuto = null;
const povRate = () => (conn?.route === 'relay' ? 6 : 15);
async function setPov(on) {
  povOn = on;
  $('pov-btn').classList.toggle('on', on);
  $('cam-btn').classList.add('hidden'); // camera is in ⚙ (or Y on a controller)
  $('pad').classList.toggle('pov', on);
  $('pov2d').classList.toggle('hidden', !on);
  if (!on) { send({ t: 'pov', on: false }); pov?.stop(); return; }
  if (pov && pov.kind !== (me?.game?.pov === 'gt' ? 'gt' : 'race')) { pov.stop(); pov = null; } // a different game's view
  try {
    if (!pov) {
      const mod = await import(me?.game?.pov === 'gt' ? './gt-pov.js' : './pov.js');
      pov = mod.createPov($('pov2d'), { top: document.querySelector('.pad-top').offsetHeight, input: liveInput, lag: () => lagMs || 0, brakingLine: () => aids === 2 });
    }
  } catch {
    povOn = false;
    $('pov-btn').classList.remove('on'); $('pad').classList.remove('pov'); $('pov2d').classList.add('hidden');
    showMsg('My view unavailable', "This phone couldn't load the 3D view.", { label: 'OK', onClick: () => render() });
    return;
  }
  if (!povOn) return;
  pov.start(myId);
  send({ t: 'pov', on: true, rate: povRate() });
  requestAnimationFrame(povFrame);
}
function povFrame(now) {
  if (!povOn || !pov) return;
  pov.frame(now / 1000);
  requestAnimationFrame(povFrame);
}
$('pov-btn').addEventListener('click', () => setPov(!povOn));
// Camera (Apex GT): chase → bonnet → far chase.
$('cam-btn').addEventListener('click', () => { const m = pov?.cycleCam?.(); $('cam-btn').textContent = ['🎥 Chase', '🎥 Cockpit', '🎥 Bonnet', '🎥 Far'][m || 0]; });

// ---------- first-person games: look pad, triggers, gyro aim, volume key ----------
const LOOK_SENS = 0.006;        // radians per pixel dragged
const look = { dx: 0, dy: 0 };  // look change not yet sent
let fireHeld = false, lastFire = false, gpFire = false;
{
  const zone = $('look-zone');
  let id = null, lx = 0, ly = 0;
  zone.addEventListener('pointerdown', (e) => {
    if (e.target.classList.contains('trigger') || id !== null) return;
    id = e.pointerId; lx = e.clientX; ly = e.clientY;
    zone.setPointerCapture(e.pointerId);
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    look.dx += (e.clientX - lx) * LOOK_SENS;
    look.dy -= (e.clientY - ly) * LOOK_SENS; // drag up = look up
    lx = e.clientX; ly = e.clientY;
  });
  const end = (e) => { if (e.pointerId === id) id = null; };
  zone.addEventListener('pointerup', end);
  zone.addEventListener('pointercancel', end);
}
// Triggers: hold to keep firing.
for (const btn of [$('trigger'), $('trigger2')]) {
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    try { btn.setPointerCapture(e.pointerId); } catch { /* not a real touch */ }
    btn.classList.add('pressed');
    fireHeld = true;
    navigator.vibrate?.(8);
    pushInput(true);
  });
  for (const ev of ['pointerup', 'pointercancel']) btn.addEventListener(ev, () => {
    btn.classList.remove('pressed');
    fireHeld = $('trigger').classList.contains('pressed') || $('trigger2').classList.contains('pressed');
    pushInput(true);
  });
}
// The volume-up key as a trigger, on the few devices that let a web page see it
// (most phones keep the volume keys to themselves).
const isVolumeUp = (e) => e.key === 'AudioVolumeUp' || e.code === 'AudioVolumeUp' || e.keyCode === 175 || e.keyCode === 24;
addEventListener('keydown', (e) => { if (isVolumeUp(e) && me?.game?.stick === 'fps') { e.preventDefault(); fireHeld = true; pushInput(true); } }, true);
addEventListener('keyup', (e) => { if (isVolumeUp(e) && me?.game?.stick === 'fps') { e.preventDefault(); fireHeld = false; pushInput(true); } }, true);
// Gyro aim: turn and tilt the phone to look around.
const gyro = { on: false };
function onGyro(e) {
  const rr = e.rotationRate;
  if (!gyro.on || !rr || rr.alpha == null) return;
  const dt = Math.min(0.1, (e.interval || 16) > 1 ? (e.interval || 16) / 1000 : e.interval || 0.016);
  const rad = Math.PI / 180;
  const ang = screen.orientation?.angle ?? window.orientation ?? 0;
  let yaw, pitch; // rates: + = turn right, + = look up
  if (ang === 90) { yaw = -rr.beta; pitch = -rr.gamma; }
  else if (ang === 270 || ang === -90) { yaw = rr.beta; pitch = rr.gamma; }
  else { yaw = -rr.gamma; pitch = rr.beta; }
  look.dx += yaw * rad * dt;
  look.dy += pitch * rad * dt;
}
async function toggleGyro() {
  if (gyro.on) { gyro.on = false; removeEventListener('devicemotion', onGyro); $('aim-btn').classList.remove('on'); return; }
  try {
    if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
      if (await DeviceMotionEvent.requestPermission() !== 'granted') throw new Error('denied');
    }
  } catch {
    showMsg('Motion not allowed', 'Allow motion access for this site to aim by moving the phone.', { label: 'OK', onClick: () => render() });
    return;
  }
  gyro.on = true;
  addEventListener('devicemotion', onGyro);
  $('aim-btn').classList.add('on');
  navigator.vibrate?.(20);
}
$('aim-btn').addEventListener('click', toggleGyro);

// Keyboard (for testing on a computer): WASD/arrows + space, B to brake.
const keys = new Set();
const kb = { x: 0, y: 0, hb: false };
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (e.code === 'Space') {
    if (me?.game?.stick === 'fps') { fireHeld = true; } else if (me?.game?.pedals) { kb.hb = true; pushInput(true); } else if (!e.repeat) send({ t: 'dash' });
    e.preventDefault(); return;
  }
  if (e.code === 'KeyR' && me?.game?.pedals && !e.repeat) send({ t: 'dash' });
  keys.add(e.code); keyStick();
});
addEventListener('keyup', (e) => {
  if (e.code === 'Space' && me?.game?.stick === 'fps') fireHeld = false;
  if (e.code === 'Space') { kb.hb = false; pushInput(true); }
  keys.delete(e.code); keyStick();
});
function keyStick() {
  const k = (...c) => c.some((x) => keys.has(x));
  const fps = me?.game?.stick === 'fps';
  kb.x = (k('KeyD', ...(fps ? [] : ['ArrowRight'])) ? 1 : 0) - (k('KeyA', ...(fps ? [] : ['ArrowLeft'])) ? 1 : 0);
  kb.y = (k('KeyS', 'KeyB', ...(fps ? [] : ['ArrowDown'])) ? 1 : 0) - (k('KeyW', ...(fps ? [] : ['ArrowUp'])) ? 1 : 0);
  kb.lookX = fps ? (k('ArrowRight') ? 1 : 0) - (k('ArrowLeft') ? 1 : 0) : 0;
  kb.lookY = fps ? (k('ArrowUp') ? 1 : 0) - (k('ArrowDown') ? 1 : 0) : 0;
}

// What this phone's controls say right now (the 3D view predicts your car from it).
function liveInput() {
  const { x } = currentInput();
  const pd = me?.game?.pedals ? driveState() : { th: 0, br: 0, hb: false };
  return { steer: x, throttle: pd.th, brake: pd.br, hb: pd.hb, as: aids, gu: gearUp, gd: gearDn };
}

// Driving: touch pad, controller and keyboard combined (whichever is in use).
let driveCache = null, driveAt = 0;
function driveState() {
  const now = performance.now();
  if (driveCache && now - driveAt < 4) return driveCache; // once per frame is plenty
  const d = drive.read();
  const g = pads.active ? gp : null;
  let steer = d.steer;
  if (g && Math.abs(g.lx) > 0) steer = Math.sign(g.lx) * Math.abs(g.lx) ** 1.3;
  else if (kb.x) steer = kb.x;
  const br = Math.max(d.br, g ? g.lt : 0, kb.y > 0 ? 1 : 0, volKeys.down ? 1 : 0);
  let th = Math.max(d.th, g ? g.rt : 0, kb.y < 0 ? 1 : 0, volKeys.up ? 1 : 0);
  if (drive.autoGas && br > 0.1) th = 0;
  const hb = d.hb || !!(g && g.a) || kb.hb;
  driveCache = { steer: clamp1(steer), th: Math.round(th * 100) / 100, br: Math.round(br * 100) / 100, hb };
  driveAt = now;
  return driveCache;
}
// Volume buttons: some phone browsers pass them to the page (many don't, and
// some still change the volume too). Where they do: up = gas, down = brake.
const volKeys = { up: false, down: false };
const isVol = (e, dir) => e.key === `AudioVolume${dir}` || e.code === `AudioVolume${dir}` || e.keyCode === (dir === 'Up' ? 175 : 174) || e.keyCode === (dir === 'Up' ? 24 : 25);
for (const [ev, on] of [['keydown', true], ['keyup', false]]) {
  addEventListener(ev, (e) => {
    if (!me?.game?.pedals) return;
    if (isVol(e, 'Up')) { e.preventDefault(); volKeys.up = on; pushInput(true); }
    if (isVol(e, 'Down')) { e.preventDefault(); volKeys.down = on; pushInput(true); }
  }, true);
}

// Current steering/brake from whichever control is in use.
function currentInput() {
  if (me?.game?.pedals) { const d = driveState(); return { x: d.steer, y: d.br > 0.5 ? 1 : 0 }; }
  const steer = me?.game?.stick === 'steer';
  const g = pads.active ? gp : null;
  let x = stick.active ? stick.x : tilt.on ? tilt.x : g ? g.lx : kb.x;
  let y = stick.active ? stick.y : g ? g.ly : kb.y;
  if (steer) y = brakeHeld || (stick.active && stick.y > 0.6) || kb.y > 0 || (g && (g.lt > 0.3 || g.b)) ? 1 : 0;
  return { x: clamp1(x), y: clamp1(y) };
}

// Send input ~30 times a second while it changes, plus a slow heartbeat.
let lastSent = '', lastAt = 0;
function pushInput(force = false) {
  const { x: sx, y: sy } = currentInput();
  const x = Math.round(sx * 100) / 100, y = Math.round(sy * 100) / 100;
  const key = `${x},${y}`;
  const now = performance.now();
  if (me?.game?.stick === 'fps') {
    look.dx += (kb.lookX || 0) * 0.05; look.dy += (kb.lookY || 0) * 0.04;
    if (pads.active && gp) {
      look.dx += gp.rx * 0.055; look.dy += -gp.ry * 0.04;
      if (gp.rt > 0.5) { fireHeld = true; gpFire = true; } else if (gpFire) { fireHeld = false; gpFire = false; }
    }
    const moved = Math.abs(look.dx) > 1e-4 || Math.abs(look.dy) > 1e-4;
    if (force || moved || key !== lastSent || fireHeld !== lastFire || now - lastAt > 500) {
      send({ t: 'in', x, y, lx: Math.round(look.dx * 1000) / 1000, ly: Math.round(look.dy * 1000) / 1000, f: fireHeld });
      look.dx = 0; look.dy = 0;
      lastSent = key; lastAt = now; lastFire = fireHeld;
    }
  } else {
    const pd = me?.game?.pedals ? driveState() : null;
    const k2 = pd ? `${key},${pd.th},${pd.br},${pd.hb},${aids},${gearUp},${gearDn}` : key;
    // On the fast lane a lost message is just replaced, so repeat often; otherwise only on change.
    const every = conn?.fast?.open ? 100 : 500;
    if (force || k2 !== lastSent || now - lastAt > every) {
      const m = { t: 'in', x, y, s: nextSeq() };
      if (pd) { m.th = pd.th; m.br = pd.br; m.as = aids; m.gu = gearUp; m.gd = gearDn; if (pd.hb) m.hb = 1; }
      sendFast(m);
      pov?.sent?.(m);
      lastSent = k2; lastAt = now;
    }
  }
  $('wheel').style.transform = `rotate(${x * 110}deg)`;
}
// Over the relay route, send half as often to stay gentle on the public relay.
let tick = 0;
setInterval(() => {
  gp = pads.poll();
  if (gp && seated && me && me.role !== 'host') {
    const j = gp.just, driving = !!me.game?.pedals;
    if (j.y && povOn) { const m = pov?.cycleCam?.(); void m; }
    if (j.back && me.game?.pov) setPov(!povOn);
    if (driving) {
      if (j.start || j.b) send({ t: 'dash' });                 // reset
      if (j.rb) { gearUp++; pushInput(true); }
      if (j.lb) { gearDn++; pushInput(true); }
    } else if (me.game?.stick !== 'fps' && (j.a || j.b)) send({ t: 'dash' }); // item / dash
    if (me.phase === 'lobby' && me.vip && j.start) send({ t: 'start' });
    $('pad-ind').classList.toggle('hidden', !pads.active);
  }
  if (!seated) return;
  // A host phone sends no input, so it just says "still here" twice a second.
  if (me?.role === 'host') { if (++tick % 15 === 0) send({ t: 'ping' }); return; }
  if (conn?.route !== 'relay' || ++tick % 2 === 0) pushInput();
}, 33);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !joined) return;
  keepAwake();
  if (!conn || !conn.open) retry(); // phone was asleep: reconnect
});
document.addEventListener('contextmenu', (e) => e.preventDefault());

$('version').textContent = VERSION;

// A newer version went live: offer a one-tap reload (your name and room are remembered).
watchForUpdates((v) => {
  const b = $('update-btn');
  b.textContent = `⬆ Update to ${v}`;
  b.onclick = () => {
    // Come straight back into the same game after the reload.
    if (joined) { try { sessionStorage.setItem('bb-autojoin', joined.hostOnly ? 'host' : 'play'); } catch { /* ignore */ } }
    reloadFresh(v);
  };
  b.classList.remove('hidden');
});
{
  let auto = null;
  try { auto = sessionStorage.getItem('bb-autojoin'); sessionStorage.removeItem('bb-autojoin'); } catch { /* ignore */ }
  if (auto && $('name').value && $('code').value.length === 4) startJoin(auto === 'host');
}

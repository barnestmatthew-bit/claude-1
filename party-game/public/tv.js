// TV screen: runs the game, draws it, and keeps phones up to date.
import {
  createGame, addPlayer, removePlayer, setConnected, setInput, dash, step,
  startMatch, canStart, backToLobby, vipId, radiusOf, ARENA_START, WINS_TO_WIN,
} from './game.js';
import { Sfx } from './sfx.js';
import { RoomManager } from './rooms.js';
import { openPeer, wrapConn, config, PEER_PREFIX, sleep } from './net.js';
import { setupStick, setupDash, keepAwake } from './pad.js';
import qrcode from './vendor/qrcode.mjs';

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const ctx = canvas.getContext('2d');
const g = createGame();
const sfx = new Sfx();
let roomCode = '';
const leftAt = new Map(); // id -> time a player disconnected (lobby cleanup)

// ---------- networking ----------
// The room logic runs right here in the TV's browser. Phones connect to this
// page directly (WebRTC); `hostWs` is how the room talks back to the TV itself.
const rm = new RoomManager();
const hostWs = { readyState: 1, send: (s) => onMessage(JSON.parse(s)), close() {} };
const send = (m) => rm.handle(hostWs, m);
const toPhone = (id, msg) => send({ t: 'to', id, msg });
let peer = null;
const links = new Set(); // open phone connections

function netStatus(text) {
  $('conn').textContent = text || '';
  $('conn').classList.toggle('hidden', !text);
}

async function startHosting() {
  const saved = sessionStorage.getItem('bb-room');
  let code = saved || rm.newCode();
  let reclaimTries = saved ? 4 : 0; // after a refresh, wait for our old code to free up
  netStatus('Connecting…');
  for (;;) {
    try { peer = await openPeer(PEER_PREFIX + code); break; }
    catch (e) {
      if (e.type === 'unavailable-id') {
        if (reclaimTries-- > 0) await sleep(2500); else code = rm.newCode();
        continue;
      }
      netStatus("Can't reach the game network — check this device's internet. Retrying…");
      await sleep(3000);
    }
  }
  netStatus('');
  rm.handle(hostWs, { t: 'host', code });

  peer.on('connection', (c) => c.on('open', () => attach(c)));
  peer.on('disconnected', reconnectBroker);
  peer.on('open', () => netStatus(''));
  peer.on('error', (e) => { if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) reconnectBroker(); });

  const localName = sessionStorage.getItem('bb-local-name');
  if (localName) joinLocal(localName);
}

// Lost touch with the broker: games in progress keep working, but new phones can't join until it's back.
let reconnecting = false;
async function reconnectBroker() {
  if (reconnecting || peer.destroyed) return;
  reconnecting = true;
  netStatus('Reconnecting… (players already in can keep playing)');
  while (peer.disconnected && !peer.destroyed) {
    try { peer.reconnect(); } catch { /* retry */ }
    await sleep(3000);
  }
  reconnecting = false;
  if (!peer.disconnected) netStatus('');
}

function attach(c) {
  const w = wrapConn(c);
  w.lastSeen = performance.now();
  w.conn = c;
  links.add(w);
  c.on('data', (d) => {
    w.lastSeen = performance.now();
    let m;
    try { m = JSON.parse(d); } catch { return; }
    rm.handle(w, m);
  });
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

// ---------- the player holding this screen (phone plugged into the TV) ----------
let localId = null;
const localWs = { readyState: 1, send: (s) => onLocal(JSON.parse(s)), close() { localId = null; $('local-pad').classList.add('hidden'); } };
const localStick = setupStick($('l-zone'), $('l-base'), $('l-knob'), { max: 50 });
const localCooldown = setupDash($('l-dash'), $('l-ring'), () => rm.handle(localWs, { t: 'dash' }));

function joinLocal(name) {
  sessionStorage.setItem('bb-local-name', name);
  rm.handle(localWs, { t: 'join', code: roomCode, name, cid: 'this-screen' });
}
function onLocal(m) {
  if (m.t === 'joined') { localId = m.id; $('local-pad').classList.remove('hidden'); renderLobby(); }
  if (m.t === 'buzz') navigator.vibrate?.(m.ms);
  if (m.t === 'dashed') localCooldown(1400);
  if (m.t === 'you') $('local-pad').style.setProperty('--me', m.color);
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
$('again-btn').addEventListener('click', () => tryStart());
$('lobby-btn').addEventListener('click', () => toLobby());
$('fs-btn').addEventListener('click', () => bigScreen(true));

// Fullscreen + landscape + screen stays on: what you want on a phone plugged into a TV.
function bigScreen(toggle = false) {
  sfx.unlock();
  keepAwake();
  const el = document.documentElement;
  if (document.fullscreenElement) { if (toggle) document.exitFullscreen(); return; }
  const req = el.requestFullscreen || el.webkitRequestFullscreen;
  if (!req) return; // iPhone Safari: no fullscreen for pages (Add to Home Screen gets close)
  Promise.resolve(req.call(el))
    .then(() => screen.orientation?.lock?.('landscape'))
    .catch(() => {});
}

async function onMessage(m) {
  switch (m.t) {
    case 'room': {
      roomCode = m.code;
      sessionStorage.setItem('bb-room', roomCode);
      $('room-code').textContent = roomCode;
      showJoinInfo();
      break;
    }
    case 'join': {
      const fresh = !g.players.has(m.id);
      addPlayer(g, m.id, m.name);
      setConnected(g, m.id, m.connected !== false);
      leftAt.delete(m.id);
      if (fresh && !m.rejoin) sfx.join();
      renderLobby(); syncPhones();
      break;
    }
    case 'leave':
      setConnected(g, m.id, false);
      leftAt.set(m.id, performance.now());
      renderLobby(); syncPhones();
      break;
    case 'in': setInput(g, m.id, m.x, m.y); break;
    case 'dash':
      if (dash(g, m.id)) { sfx.dash(); toPhone(m.id, { t: 'dashed' }); }
      break;
    case 'start': if (m.id === vipId(g)) tryStart(); break;
    case 'again': if (m.id === vipId(g) && g.phase === 'matchover') tryStart(); break;
    case 'lobby': if (m.id === vipId(g) && g.phase === 'matchover') toLobby(); break;
  }
}

function tryStart() {
  if (startMatch(g)) { sfx.unlock(); clearBanner(); renderLobby(); syncPhones(); }
}
function toLobby() {
  backToLobby(g); clearBanner(); renderLobby(); syncPhones();
}

// Tell every phone what it should show.
function syncPhones() {
  const vip = vipId(g);
  for (const p of g.players.values()) {
    let status = 'lobby';
    if (g.phase !== 'lobby') status = !p.inRound ? 'waiting' : p.alive ? 'alive' : 'out';
    toPhone(p.id, {
      t: 'you', name: p.name, color: p.color, vip: p.id === vip,
      phase: g.phase, status, wins: p.wins, kos: p.kos, winsToWin: WINS_TO_WIN,
      canStart: canStart(g), players: g.players.size,
      roundWinner: g.roundWinner != null ? g.players.get(g.roundWinner)?.name : null,
      matchWinner: g.matchWinner != null ? g.players.get(g.matchWinner)?.name : null,
      youWon: g.matchWinner === p.id,
    });
  }
}

// ---------- lobby UI ----------
function renderLobby() {
  const inLobby = g.phase === 'lobby';
  $('lobby').classList.toggle('hidden', !inLobby);
  document.body.classList.toggle('in-lobby', inLobby);
  if (!inLobby) return;
  const vip = vipId(g);
  const list = $('player-list');
  list.innerHTML = '';
  for (const id of g.order) {
    const p = g.players.get(id);
    const li = document.createElement('li');
    li.className = p.connected ? '' : 'away';
    li.innerHTML = `<span class="dot" style="background:${p.color}"></span><span class="pname"></span>${id === vip ? '<span class="vip">VIP</span>' : ''}${p.connected ? '' : '<span class="muted">reconnecting…</span>'}`;
    li.querySelector('.pname').textContent = p.name;
    list.appendChild(li);
  }
  const n = g.players.size;
  $('count').textContent = n ? `${n}/8` : '';
  $('lobby-hint').innerHTML = !n
    ? 'Waiting for players to join…'
    : `<b>${escapeHtml(g.players.get(vip)?.name || '')}</b> ${vip === localId ? ' (VIP) taps <b>START</b> below' : ' (VIP) can press <b>START</b> on their phone'}${n === 1 ? ' — or wait for friends!' : ''}`;
  $('start-btn').disabled = !canStart(g);
  $('local-join').classList.toggle('hidden', localId !== null || !$('local-form').classList.contains('hidden'));
  if (localId !== null) $('local-form').classList.add('hidden');
}
const escapeHtml = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- banners ----------
let bannerUntil = 0;
function banner(html, ms = 1500, cls = '') {
  const b = $('banner');
  b.className = `banner ${cls}`;
  b.innerHTML = html;
  bannerUntil = ms ? performance.now() + ms : Infinity;
}
function clearBanner() { bannerUntil = 0; $('banner').classList.add('hidden'); }

// ---------- effects ----------
const particles = [];
const popups = [];
let shake = 0;
function burst(x, y, color, n, speed) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, s = speed * (0.3 + Math.random());
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.5 + Math.random() * 0.4, color });
  }
}

function handleEvents(events) {
  let sync = false;
  for (const e of events) {
    const P = (id) => g.players.get(id);
    switch (e.type) {
      case 'tick': sfx.tick(); banner(`<div class="count">${e.n}</div>`, 900); break;
      case 'go': sfx.go(); banner('<div class="count go">GO!</div>', 700); sync = true; break;
      case 'round': banner(`<div class="big">Round ${e.n}</div>`, 1000); sync = true; break;
      case 'hit': {
        const s = Math.min(1, e.strength / 18);
        if (s > 0.15) {
          sfx.hit(s);
          shake = Math.max(shake, s * 10);
          burst(e.x, e.y, '#fff', Math.round(6 + s * 14), 4 + s * 8);
          const ms = Math.round(20 + s * 80);
          toPhone(e.a, { t: 'buzz', ms }); toPhone(e.b, { t: 'buzz', ms });
        }
        break;
      }
      case 'out': {
        const p = P(e.id), by = e.by != null ? P(e.by) : null;
        sfx.fall();
        burst(p.x, p.y, p.color, 24, 6);
        popups.push({ text: by ? `${by.name} KO'd ${p.name}!` : `${p.name} fell off!`, t: 2, color: by ? by.color : p.color });
        toPhone(e.id, { t: 'buzz', ms: 400 });
        if (by) toPhone(by.id, { t: 'buzz', ms: [40, 60, 40] });
        sync = true;
        break;
      }
      case 'power': sfx.spawn(); break;
      case 'powerup': { const p = P(e.id); sfx.power(); burst(p.x, p.y, '#fff27a', 20, 7); toPhone(e.id, { t: 'buzz', ms: 120 }); break; }
      case 'roundover': {
        const w = e.id != null ? P(e.id) : null;
        if (w && g.matchWinner == null) { sfx.win(); banner(`<div class="big" style="color:${w.color}">${escapeHtml(w.name)} wins the round!</div>`, 3500); }
        else if (w) { sfx.fanfare(); banner(`<div class="big" style="color:${w.color}">${escapeHtml(w.name)} WINS!</div><div class="sub">Champion of the floor</div>`, 0, 'final'); }
        else banner(`<div class="big">${g.players.size === 1 ? 'Practice round — invite friends!' : 'Nobody survived!'}</div>`, 3500);
        sync = true;
        break;
      }
      case 'matchover': {
        const w = P(e.id);
        banner(`<div class="big" style="color:${w.color}">${escapeHtml(w.name)} WINS!</div>${scoreTable()}<div class="sub">VIP: tap PLAY AGAIN on your phone · new players can join now</div>`, 0, 'final');
        sync = true;
        break;
      }
    }
  }
  if (sync) syncPhones();
}

function scoreTable() {
  const rows = [...g.players.values()].sort((a, b) => b.wins - a.wins || b.kos - a.kos)
    .map((p) => `<tr><td><span class="dot" style="background:${p.color}"></span>${escapeHtml(p.name)}</td><td>${p.wins} wins</td><td>${p.kos} KOs</td></tr>`).join('');
  return `<table class="scores">${rows}</table>`;
}

// ---------- drawing ----------
let W = 0, H = 0, dpr = 1;
function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  W = innerWidth; H = innerHeight;
  canvas.width = W * dpr; canvas.height = H * dpr;
  canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
}
addEventListener('resize', resize);
resize();

const bgDots = Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), r: Math.random() * 1.6 + 0.3, p: Math.random() * 6 }));

function draw(now) {
  const t = now / 1000;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const bg = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.7);
  bg.addColorStop(0, '#1d1b3a'); bg.addColorStop(1, '#07060f');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  for (const d of bgDots) {
    ctx.globalAlpha = 0.25 + 0.25 * Math.sin(t + d.p);
    ctx.fillStyle = '#9ab';
    ctx.beginPath(); ctx.arc(d.x * W, d.y * H, d.r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;

  const S = (Math.min(W, H) * 0.44) / ARENA_START;
  const sx = shake ? (Math.random() - 0.5) * shake : 0, sy = shake ? (Math.random() - 0.5) * shake : 0;
  ctx.translate(W / 2 + sx, H / 2 + sy);

  // Platform.
  const R = g.arena * S;
  ctx.save();
  ctx.fillStyle = '#000'; ctx.globalAlpha = 0.45;
  ctx.beginPath(); ctx.ellipse(0, R * 0.08 + 18, R * 1.02, R * 1.02, 0, 0, 7); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#2a2550';
  ctx.beginPath(); ctx.arc(0, 14, R, 0, 7); ctx.fill(); // side of the platform
  const top = ctx.createRadialGradient(0, -R * 0.3, R * 0.1, 0, 0, R);
  top.addColorStop(0, '#6b62c9'); top.addColorStop(1, '#3d3585');
  ctx.fillStyle = top;
  ctx.beginPath(); ctx.arc(0, 0, R, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 2;
  for (let r = 2; r < g.arena; r += 2) { ctx.beginPath(); ctx.arc(0, 0, r * S, 0, 7); ctx.stroke(); }
  // Danger glow on the rim while shrinking.
  const shrinking = g.phase === 'play' && g.arena < ARENA_START - 0.01;
  ctx.strokeStyle = shrinking ? `rgba(255,80,110,${0.6 + 0.4 * Math.sin(t * 8)})` : 'rgba(170,160,255,0.7)';
  ctx.lineWidth = shrinking ? 6 : 4;
  ctx.beginPath(); ctx.arc(0, 0, R, 0, 7); ctx.stroke();

  // Power-up orb.
  if (g.power) {
    const px = g.power.x * S, py = g.power.y * S, pr = (0.45 + 0.07 * Math.sin(t * 6)) * S;
    const glow = ctx.createRadialGradient(px, py, 0, px, py, pr * 2.2);
    glow.addColorStop(0, 'rgba(255,240,120,0.9)'); glow.addColorStop(1, 'rgba(255,240,120,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(px, py, pr * 2.2, 0, 7); ctx.fill();
    star(px, py, pr, t * 2, '#fff27a');
  }

  // Blobs (falling ones first, so they're under the platform's edge visually).
  const leader = Math.max(0, ...[...g.players.values()].map((p) => p.wins));
  const blobs = [...g.players.values()].filter((p) => p.inRound).sort((a, b) => (a.alive - b.alive) || (a.y - b.y));
  for (const p of blobs) drawBlob(p, S, t, leader > 0 && p.wins === leader);

  // Particles.
  for (const q of particles) {
    ctx.globalAlpha = Math.max(0, q.life * 1.6);
    ctx.fillStyle = q.color;
    ctx.beginPath(); ctx.arc(q.x * S, q.y * S, 3.5, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // HUD.
  if (g.phase !== 'lobby') drawHud();
  popups.forEach((p, i) => {
    ctx.globalAlpha = Math.min(1, p.t);
    ctx.font = `800 ${Math.round(H * 0.032)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, W / 2, H - H * 0.09 - i * H * 0.045);
  });
  ctx.globalAlpha = 1;
}

function star(x, y, r, rot, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = rot + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath(); ctx.fill();
}

function drawBlob(p, S, t, crown) {
  const fall = p.alive ? 0 : p.fall;
  if (fall >= 1) return;
  const r = radiusOf(p) * S * (1 - fall * 0.8);
  const x = p.x * S, y = p.y * S + fall * fall * 60;
  ctx.save();
  ctx.globalAlpha = 1 - fall;
  // Dash trail.
  if (p.dashT > 0) {
    ctx.strokeStyle = p.color; ctx.globalAlpha = 0.35; ctx.lineWidth = r * 1.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - p.vx * S * 0.06, y - p.vy * S * 0.06); ctx.stroke();
    ctx.globalAlpha = 1 - fall;
  }
  if (p.bigT > 0) {
    ctx.strokeStyle = `rgba(255,242,122,${0.5 + 0.5 * Math.sin(t * 10)})`; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(x, y, r + 7, 0, 7); ctx.stroke();
  }
  // Shadow + body with a little squish in the direction of travel.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(x, y + r * 0.75, r * 0.9, r * 0.35, 0, 0, 7); ctx.fill();
  const speed = Math.hypot(p.vx, p.vy), ang = Math.atan2(p.vy, p.vx);
  const squish = Math.min(0.22, speed * 0.015);
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.scale(1 + squish, 1 - squish);
  ctx.rotate(-ang);
  const body = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
  body.addColorStop(0, '#fff'); body.addColorStop(0.18, p.color); body.addColorStop(1, shade(p.color, -0.35));
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
  ctx.strokeStyle = shade(p.color, -0.5); ctx.lineWidth = 3; ctx.stroke();
  // Eyes look where you're steering.
  const ex = p.fx * r * 0.28, ey = p.fy * r * 0.28;
  for (const side of [-1, 1]) {
    const ox = -p.fy * side * r * 0.3 + ex, oy = p.fx * side * r * 0.3 + ey - r * 0.1;
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ox, oy, r * 0.22, 0, 7); ctx.fill();
    ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(ox + p.fx * r * 0.08, oy + p.fy * r * 0.08, r * (p.alive ? 0.11 : 0.05), 0, 7); ctx.fill();
  }
  ctx.restore();
  // Name tag + crown.
  if (p.alive) {
    ctx.font = `700 ${Math.max(12, Math.round(r * 0.55))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.strokeText(p.name, x, y - r - 10);
    ctx.fillStyle = '#fff'; ctx.fillText(p.name, x, y - r - 10);
    if (crown) {
      ctx.font = `${Math.round(r * 0.8)}px serif`;
      ctx.fillText('👑', x, y - r - 10 - r * 0.6);
    }
  }
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c) => Math.round(Math.max(0, Math.min(255, c + c * amt)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

function drawHud() {
  const fs = Math.round(H * 0.028);
  ctx.font = `800 ${fs}px system-ui, sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText(`ROUND ${g.round}`, 24, 24 + fs);
  ctx.font = `600 ${Math.round(fs * 0.7)}px system-ui, sans-serif`;
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.fillText(`Room ${roomCode} · first to ${WINS_TO_WIN}`, 24, 30 + fs * 1.8);

  // Scoreboard.
  const list = [...g.players.values()];
  ctx.textAlign = 'right';
  list.forEach((p, i) => {
    const y = 24 + fs + i * fs * 1.5;
    ctx.globalAlpha = p.inRound && !p.alive ? 0.4 : p.connected ? 1 : 0.3;
    ctx.font = `700 ${fs}px system-ui, sans-serif`;
    ctx.fillStyle = p.color;
    ctx.fillText(p.name, W - 24 - WINS_TO_WIN * fs * 0.9 - 8, y);
    for (let k = 0; k < WINS_TO_WIN; k++) {
      ctx.beginPath();
      ctx.arc(W - 24 - fs * 0.35 - (WINS_TO_WIN - 1 - k) * fs * 0.9, y - fs * 0.35, fs * 0.32, 0, 7);
      if (k < p.wins) { ctx.fillStyle = p.color; ctx.fill(); } else { ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2; ctx.stroke(); }
    }
  });
  ctx.globalAlpha = 1;
}

// ---------- main loop ----------
let last = performance.now();
let lastSync = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  handleEvents(step(g, dt));

  for (const q of particles) { q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.92; q.vy *= 0.92; q.life -= dt; }
  for (let i = particles.length - 1; i >= 0; i--) if (particles[i].life <= 0) particles.splice(i, 1);
  for (const p of popups) p.t -= dt * 0.8;
  while (popups.length && popups[0].t <= 0) popups.shift();
  if (popups.length > 4) popups.shift();
  shake *= Math.exp(-dt * 12); if (shake < 0.3) shake = 0;
  if (now > bannerUntil) $('banner').classList.add('hidden');

  // Lobby: forget players who left more than 20s ago.
  if (g.phase === 'lobby') {
    for (const [id, at] of leftAt) {
      if (now - at > 20000) { removePlayer(g, id); leftAt.delete(id); send({ t: 'kick', id }); renderLobby(); syncPhones(); }
    }
  }
  if (now - lastSync > 3000) { lastSync = now; syncPhones(); } // keeps late/rejoining phones honest
  $('match-actions').classList.toggle('hidden', g.phase !== 'matchover');
  if (localId !== null) setInput(g, localId, localStick.x, localStick.y);

  draw(now);
  requestAnimationFrame(frame);
}

// ---------- keyboard / mouse on the TV computer ----------
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  sfx.unlock();
  if (e.key === 'Enter') tryStart();
  if (e.key === 'Escape' && g.phase === 'matchover') toLobby();
  if (e.key === 'f' || e.key === 'F') document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
});
addEventListener('pointerdown', () => { sfx.unlock(); $('sound-hint').classList.add('hidden'); });

startHosting();
renderLobby();
requestAnimationFrame(frame);

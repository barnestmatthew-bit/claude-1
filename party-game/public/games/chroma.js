// Chroma Clash on the TV: a color-matching card game. The TV shows the table; each phone
// shows its own hand (sent privately with api.toPhone) and sends back card plays.
// Rules live in chroma-rules.js (pure logic, unit tested); card art in chroma-cards.js.
import * as R from './chroma-rules.js?v=v11';
import { HUES, HUE_NAMES, cardName } from './chroma-cards.js?v=v11';
import { esc } from '../fx.js?v=v11';
import { COLORS as SEAT_COLORS } from './brawl-rules.js?v=v11';

export const meta = {
  id: 'chroma',
  name: 'Chroma Clash',
  emoji: '🃏',
  tagline: 'Match colors, empty your hand, shout Clash',
  howto: "Your cards are on your phone · Match the <b>color</b>, <b>number</b> or <b>symbol</b> · Tap <b>CLASH!</b> when you're down to one card, or someone can catch you · First to 200 points",
  button: 'CLASH!',
  stick: 'move',
  stickLabel: 'CARDS',
  stickHint: '',
  cards: true,      // phones show a hand of cards instead of the joystick
  syncEvery: 2000,
};

export const TARGET = 200;
const BOT_NAMES = ['Juno', 'Ravi', 'Tess'];
const AUTO_AFTER = 8; // seconds a dropped phone gets before its turns play themselves
const ACTIONS = new Set(['play', 'draw', 'pass', 'clash', 'catch']);

// ---------- drawing a card on the canvas ----------
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function hex(ctx, x, y, w, h) {
  ctx.beginPath();
  ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w, y + h / 4); ctx.lineTo(x + w, y + h * 3 / 4);
  ctx.lineTo(x + w / 2, y + h); ctx.lineTo(x, y + h * 3 / 4); ctx.lineTo(x, y + h / 4); ctx.closePath();
}
function gem(ctx, cx, cy, r) {
  const q = [['ember', [0, -1], [-0.82, 0]], ['tide', [0, -1], [0.82, 0]], ['moss', [0, 1], [0.82, 0]], ['bloom', [0, 1], [-0.82, 0]]];
  for (const [c, a, b] of q) {
    ctx.fillStyle = HUES[c];
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + a[0] * r, cy + a[1] * r); ctx.lineTo(cx + b[0] * r, cy + b[1] * r); ctx.closePath(); ctx.fill();
  }
  ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1.5, r * 0.08);
  ctx.beginPath(); ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r * 0.82, cy); ctx.lineTo(cx, cy + r); ctx.lineTo(cx - r * 0.82, cy); ctx.closePath(); ctx.stroke();
}
export function drawBack(ctx, x, y, w, h) {
  ctx.save();
  ctx.translate(x - w / 2, y - h / 2);
  rr(ctx, 0, 0, w, h, w * 0.13);
  ctx.fillStyle = '#2b2560'; ctx.fill();
  ctx.lineWidth = Math.max(1.5, w * 0.045); ctx.strokeStyle = '#8f86e6'; ctx.stroke();
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, HUES.ember); g.addColorStop(0.4, HUES.bloom); g.addColorStop(0.7, HUES.tide); g.addColorStop(1, HUES.moss);
  hex(ctx, w * 0.16, h * 0.26, w * 0.68, h * 0.48); ctx.fillStyle = g; ctx.fill();
  if (w > 30) {
    ctx.fillStyle = '#fff'; ctx.font = `900 ${Math.round(w * 0.24)}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('CC', w / 2, h / 2);
  }
  ctx.restore();
}
export function drawCard(ctx, card, x, y, w, h, chosen = null) {
  ctx.save();
  ctx.translate(x - w / 2, y - h / 2);
  ctx.shadowColor = 'rgba(0,0,0,0.4)'; ctx.shadowBlur = w * 0.15; ctx.shadowOffsetY = w * 0.05;
  rr(ctx, 0, 0, w, h, w * 0.13);
  if (card.color) {
    const g = ctx.createLinearGradient(0, 0, w * 0.6, h);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.08, HUES[card.color]); g.addColorStop(1, shadeHex(HUES[card.color], -0.35));
    ctx.fillStyle = g;
  } else ctx.fillStyle = chosen ? HUES[chosen] : '#2a2450';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = Math.max(2, w * 0.045); ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.stroke();
  // centre plate
  hex(ctx, w * 0.12, h * 0.18, w * 0.76, h * 0.64);
  ctx.fillStyle = card.color ? 'rgba(255,255,255,0.88)' : '#1a1530'; ctx.fill();
  const ink = card.color ? shadeHex(HUES[card.color], -0.55) : '#fff';
  const cx = w / 2, cy = h / 2;
  ctx.fillStyle = ink; ctx.strokeStyle = ink;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const big = (txt, k) => { ctx.font = `900 ${Math.round(w * k)}px system-ui, sans-serif`; ctx.fillText(txt, cx, cy + w * 0.02); };
  if (card.kind === 'number') big(String(card.value), 0.52);
  else if (card.kind === 'plus2') big('+2', 0.4);
  else if (card.kind === 'block') { // a little brick wall
    const u = w * 0.085, gap = u * 0.15;
    [[1.85, 1.85], [1, 1.85, 1], [1.85, 1.85]].forEach((row, r) => {
      const rowW = row.reduce((a, b) => a + b, 0) * u + gap * (row.length - 1);
      let px = cx - rowW / 2;
      for (const bw of row) { rr(ctx, px, cy + (r - 1) * u * 1.2 - u / 2, bw * u, u, u * 0.2); ctx.fill(); px += bw * u + gap; }
    });
  } else if (card.kind === 'flip') {
    const r = w * 0.2;
    ctx.lineWidth = w * 0.07; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI * 1.05, Math.PI * 1.85); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI * 0.05, Math.PI * 0.85); ctx.stroke();
    for (const s of [1, -1]) {
      const ax = cx + s * r * 0.95, ay = cy - s * r * 0.45;
      ctx.beginPath(); ctx.moveTo(ax + s * w * 0.06, ay - s * w * 0.02); ctx.lineTo(ax - s * w * 0.1, ay - s * w * 0.06); ctx.lineTo(ax - s * w * 0.02, ay + s * w * 0.1); ctx.closePath(); ctx.fill();
    }
  } else {
    gem(ctx, cx, cy, w * 0.27);
    if (card.kind === 'prism4') {
      ctx.fillStyle = '#fff'; ctx.font = `900 ${Math.round(w * 0.22)}px system-ui, sans-serif`;
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.strokeText('+4', cx, cy + h * 0.27); ctx.fillText('+4', cx, cy + h * 0.27);
    }
  }
  const mark = { number: String(card.value), block: 'B', flip: 'F', plus2: '+2', prism: '', prism4: '+4' }[card.kind];
  if (mark && w > 40) {
    ctx.fillStyle = '#fff'; ctx.font = `900 ${Math.round(w * 0.18)}px system-ui, sans-serif`; ctx.textAlign = 'left';
    ctx.fillText(mark, w * 0.1, h * 0.09);
  }
  ctx.restore();
}
function shadeHex(hexStr, amt) {
  const n = parseInt(hexStr.slice(1), 16);
  const f = (c) => Math.round(Math.max(0, Math.min(255, c + c * amt)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
const spin = (id) => { let h = 0; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) | 0; return ((h % 17) - 8) * 0.02; };

// ---------- the game ----------
export function create(api) {
  const roster = new Map(); // id -> { id, name, color, connected, goneFor }
  let phase = 'lobby';
  let s = null;            // the rules state while a match runs
  let seats = [];          // { key, id, name, color, bot } — key is the player's id inside the rules
  let matchWinner = null, matchWinnerName = null;
  let botWait = 0, catchAt = -1, catcher = null, rolledFor = -1, nextRoundIn = -1;
  const anims = [];        // cards flying across the table
  const ticker = [];       // recent things that happened, newest first

  const seatOf = (key) => seats.find((x) => x.key === key);
  const seatById = (id) => seats.find((x) => !x.bot && x.id === id);
  const nameOf = (key) => seatOf(key)?.name || '?';
  const colorOf = (key) => seatOf(key)?.color || '#fff';
  const isAuto = (seat) => {
    if (!seat || seat.bot || api.isLocal?.(seat.id)) return true;
    const p = roster.get(seat.id);
    return !p || (!p.connected && p.goneFor > AUTO_AFTER);
  };
  const note = (text, color = '#fff') => { ticker.unshift({ text, color }); ticker.length = Math.min(ticker.length, 3); };

  function sendHands() {
    if (!s) return;
    const names = Object.fromEntries(seats.map((x) => [x.key, x.name]));
    const colors = Object.fromEntries(seats.map((x) => [x.key, x.color]));
    const log = ticker.map((x) => x.text);
    for (const seat of seats) {
      if (seat.bot) continue;
      api.toPhone(seat.id, { t: 'cards', v: R.getPlayerView(s, seat.key), names, colors, log, bots: seats.filter((x) => x.bot).map((x) => x.key) });
    }
    for (const p of roster.values()) if (!seatById(p.id)) api.toPhone(p.id, { t: 'cards', v: null });
  }

  function act(key, action) {
    const r = R.applyAction(s, key, action);
    if (!r.ok) return r;
    s = r.state;
    handle(r.events);
    sendHands();
    api.sync();
    return r;
  }

  function handle(events) {
    for (const e of events) {
      const i = s.players.findIndex((p) => p.id === e.playerId);
      switch (e.type) {
        case 'played': {
          anims.push({ card: e.card, color: e.color, from: i, to: 'discard', t: 0, dur: 0.35 });
          api.sfx.throw();
          if (!e.card.color) { note(`${nameOf(e.playerId)} played ${cardName(e.card)}: ${HUE_NAMES[e.color]}!`, HUES[e.color]); api.popup(`${HUE_NAMES[e.color].toUpperCase()}!`, HUES[e.color]); }
          else if (e.card.kind !== 'number') note(`${nameOf(e.playerId)} played ${cardName(e.card)}`, HUES[e.card.color]);
          break;
        }
        case 'drew':
          for (let k = 0; k < Math.min(4, e.count); k++) anims.push({ back: true, from: 'deck', to: i, t: -k * 0.08, dur: 0.35 });
          if (e.reason === 'penalty') {
            note(`${nameOf(e.playerId)} draws ${e.count}`, colorOf(e.playerId));
            api.sfx.thud(Math.min(1, e.count / 4));
            if (!seatOf(e.playerId)?.bot) api.toPhone(seatOf(e.playerId).id, { t: 'buzz', ms: 150 + e.count * 40 });
          }
          break;
        case 'blocked': note(`${nameOf(e.playerId)} misses a turn`, colorOf(e.playerId)); break;
        case 'flipped': note('Direction flipped!'); api.sfx.boost(); break;
        case 'clash': api.popup(`${nameOf(e.playerId)}: CLASH!`, colorOf(e.playerId)); api.sfx.power(); break;
        case 'caught': {
          api.popup(`CAUGHT! ${nameOf(e.playerId)} draws ${e.penalty}`, '#ff4d6d');
          api.sfx.hit(1); api.shake(8);
          const victim = seatOf(e.playerId);
          if (victim && !victim.bot) api.toPhone(victim.id, { t: 'buzz', ms: [80, 60, 80] });
          break;
        }
        case 'reshuffled': note('Discards shuffled back into the pile'); break;
        case 'roundOver': {
          if (s.phase === 'gameOver') break;
          api.sfx.win();
          api.banner(`<div class="big" style="color:${colorOf(e.winnerId)}">${esc(nameOf(e.winnerId))} wins the round!</div><div class="sub">+${e.points} points · next round in a moment</div>${scoreTable()}`, 5500);
          nextRoundIn = 6;
          break;
        }
        case 'gameOver': {
          const w = seatOf(e.winnerId);
          phase = 'matchover';
          matchWinner = w && !w.bot ? w.id : null;
          matchWinnerName = w ? w.name : null;
          api.sfx.fanfare();
          api.banner(`<div class="big" style="color:${w ? w.color : '#fff'}">${esc(w ? w.name : 'Nobody')} WINS!</div>${scoreTable()}<div class="sub">Tap PLAY AGAIN · new players can join now</div>`, 0, 'final');
          break;
        }
        case 'roundStart': note(`Round ${s.round}: ${nameOf(s.players[s.turn].id)} goes first`); api.sfx.go(); break;
      }
    }
  }

  function scoreTable() {
    const rows = [...s.players].sort((a, b) => b.score - a.score)
      .map((p) => `<tr><td><span class="dot" style="background:${colorOf(p.id)}"></span>${esc(nameOf(p.id))}</td><td>${p.score} pts</td></tr>`).join('');
    return `<table class="scores">${rows}</table>`;
  }

  // ---------- layout (shared by draw and the flying cards) ----------
  function layout(W, H) {
    const ch = H * 0.24, cw = ch * (5 / 7.4);
    const cx = W / 2, cy = H * 0.46;
    const n = s ? s.players.length : 0;
    const rx = W * 0.39, ry = H * 0.36;
    const seatPos = Array.from({ length: n }, (_, i) => {
      const a = Math.PI / 2 + (i * 2 * Math.PI) / n;
      return { x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry + (Math.sin(a) > 0.5 ? -H * 0.02 : 0) };
    });
    return { ch, cw, cx, cy, deck: { x: cx - cw * 0.85, y: cy }, discard: { x: cx + cw * 0.85, y: cy }, seatPos };
  }
  const where = (L, p) => (p === 'deck' ? L.deck : p === 'discard' ? L.discard : L.seatPos[p] || L.deck);

  // ---------- console interface ----------
  return {
    meta,
    get debugState() { return s; },
    get phase() { return phase; },
    get matchWinner() { return matchWinner; },
    get matchWinnerName() { return matchWinnerName; },

    addPlayer(id, name, color) {
      const p = roster.get(id);
      if (p) Object.assign(p, { name, color }); else roster.set(id, { id, name, color, connected: true, goneFor: 0 });
      const seat = seatById(id);
      if (seat) Object.assign(seat, { name, color });
    },
    removePlayer(id) {
      roster.delete(id);
      const seat = seatById(id);
      if (!seat || !s) return;
      const r = R.removePlayer(s, seat.key);
      if (!r.ok) return;
      s = r.state;
      note(`${seat.name} left the game`);
      if (s.phase === 'gameOver' && phase === 'play') { phase = 'matchover'; const w = seatOf(s.winner); matchWinner = w && !w.bot ? w.id : null; matchWinnerName = w?.name || null; }
      seats = seats.filter((x) => x !== seat);
      sendHands();
    },
    setConnected(id, c) {
      const p = roster.get(id);
      if (!p) return;
      p.connected = c; p.goneFor = 0;
      if (c && s) sendHands();
    },
    input() { /* no joystick in a card game */ },
    press(id) { // the phone's big button and the space bar: CLASH!
      const seat = seatById(id);
      if (seat && s && phase === 'play') act(seat.key, { type: 'clash' });
      return null;
    },
    // A card move from a phone: {type:'play', cardId, color?} | draw | pass | clash | catch
    action(id, a) {
      const seat = seatById(id);
      if (!seat || !s || phase !== 'play' || !a || !ACTIONS.has(a.type)) return null;
      const clean = { type: a.type };
      if (a.type === 'play') { clean.cardId = String(a.cardId); if (a.color) clean.color = String(a.color); if (a.clash) clean.clash = true; }
      const r = act(seat.key, clean);
      if (!r.ok) api.toPhone(id, { t: 'cardsErr', error: r.error, code: r.code });
      return r;
    },
    canStart: () => [...roster.values()].some((p) => p.connected),
    start() {
      const people = [...roster.values()].filter((p) => p.connected).slice(0, R.MANIFEST.maxPlayers);
      seats = people.map((p) => ({ key: String(p.id), id: p.id, name: p.name, color: p.color, bot: false }));
      const used = new Set(seats.map((x) => x.color));
      for (let b = 0; seats.length < 3 && people.length < 2; b++) { // solo: two bots join you
        const color = SEAT_COLORS.find((c) => !used.has(c)) || '#ccc'; used.add(color);
        seats.push({ key: `bot${b + 1}`, id: null, name: BOT_NAMES[b], color, bot: true });
      }
      s = R.createGame(seats.map((x) => x.key), { targetScore: TARGET });
      phase = 'play';
      matchWinner = null; matchWinnerName = null;
      ticker.length = 0; anims.length = 0;
      botWait = 0; catchAt = -1; rolledFor = -1; nextRoundIn = -1;
      note(`${nameOf(s.players[s.turn].id)} goes first`);
      api.banner('<div class="big">Deal!</div><div class="sub">Check your phone for your cards</div>', 1600);
      sendHands();
    },
    toLobby() { phase = 'lobby'; s = null; seats = []; matchWinner = null; matchWinnerName = null; },

    update(dt) {
      for (const a of anims) a.t += dt / a.dur;
      while (anims.length && anims[0].t >= 1) anims.shift();
      for (const p of roster.values()) if (!p.connected) p.goneFor += dt;
      if (!s || phase !== 'play') return;
      if (s.phase === 'roundOver') {
        nextRoundIn -= dt;
        if (nextRoundIn <= 0) { nextRoundIn = -1; act(s.players[0].id, { type: 'nextRound' }); }
        return;
      }
      const cur = s.players[s.turn].id;
      if (isAuto(seatOf(cur))) {
        botWait += dt;
        if (botWait > (s.vulnerable ? 2.2 : 1.1)) {
          botWait = 0;
          const a = R.botAction(s, cur);
          if (a && a.clash && seatOf(cur).bot && Math.random() < 0.2) a.clash = false; // bots forget sometimes
          if (a) act(cur, a);
        }
      } else botWait = 0;
      // bots keep an eye out for anyone who forgot to call Clash
      if (s.vulnerable && rolledFor !== s.seq) {
        rolledFor = s.seq;
        const watchers = seats.filter((x) => x.bot && x.key !== s.vulnerable);
        if (watchers.length && Math.random() < 0.6) { catcher = watchers[Math.floor(Math.random() * watchers.length)].key; catchAt = 1.2 + Math.random() * 0.7; }
      }
      if (catchAt > 0) {
        catchAt -= dt;
        if (catchAt <= 0) { catchAt = -1; if (s.vulnerable && s.vulnerable !== catcher) act(catcher, { type: 'catch' }); }
      }
    },

    status(id) {
      const seat = seatById(id);
      if (!s || phase !== 'play') return {};
      if (!seat) return { badge: 'NEXT MATCH', overlay: { title: 'Next match', sub: "You'll be dealt in when this match ends. Watch the TV!" } };
      const me = s.players.find((p) => p.id === seat.key);
      const score = `${me.score} pts`;
      const mine = s.phase === 'playing' && s.players[s.turn].id === seat.key;
      const st = { score, badge: mine ? 'YOUR TURN' : `${me.hand.length} cards`, badgeClass: mine ? 'good' : '', buttonOff: !R.getLegalActions(s, seat.key).some((a) => a.type === 'clash') };
      if (s.phase === 'roundOver') {
        const w = s.roundWinner;
        st.overlay = w === seat.key ? { title: '🏆 You won the round!', sub: `+${s.roundPoints} points` } : { title: `${nameOf(w)} won the round`, sub: 'Next round in a moment…' };
      }
      return st;
    },

    draw(ctx, W, H, t) {
      // the table: indigo felt under a warm lamp
      const bg = ctx.createRadialGradient(W / 2, H * 0.45, 0, W / 2, H * 0.45, Math.max(W, H) * 0.7);
      bg.addColorStop(0, '#332c70'); bg.addColorStop(0.55, '#211c46'); bg.addColorStop(1, '#0d0b1e');
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
      if (!s) {
        const k = H * 0.2;
        [['ember', 7], ['tide', 'flip'], [null, 'prism']].forEach(([c, v], i) => {
          ctx.save(); ctx.translate(W / 2 + (i - 1) * k * 0.55, H * 0.5); ctx.rotate((i - 1) * 0.2);
          drawCard(ctx, { id: `l${i}`, color: c, kind: typeof v === 'number' ? 'number' : v, value: typeof v === 'number' ? v : null }, 0, 0, k * 0.68, k);
          ctx.restore();
        });
        return;
      }
      const L = layout(W, H);
      const { cw, ch, cx, cy } = L;
      const hue = HUES[s.currentColor] || '#fff';

      // felt oval
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath(); ctx.ellipse(cx, cy, W * 0.3, H * 0.24, 0, 0, 7); ctx.fill();
      // direction ring
      ctx.strokeStyle = hue; ctx.globalAlpha = 0.55; ctx.lineWidth = Math.max(3, H * 0.006);
      const rr2 = ch * 0.95, base = t * 0.6 * s.direction;
      for (let k = 0; k < 3; k++) {
        const a0 = base + (k * 2 * Math.PI) / 3, a1 = a0 + 1.4;
        ctx.beginPath(); ctx.ellipse(cx, cy, rr2 * 1.6, rr2, 0, a0, a1); ctx.stroke();
        const ax = cx + Math.cos(s.direction > 0 ? a1 : a0) * rr2 * 1.6, ay = cy + Math.sin(s.direction > 0 ? a1 : a0) * rr2;
        ctx.fillStyle = hue; ctx.beginPath(); ctx.arc(ax, ay, H * 0.009, 0, 7); ctx.fill();
      }
      ctx.restore();

      // draw pile
      const deckN = Math.min(4, Math.ceil(s.drawPile.length / 25));
      for (let k = deckN - 1; k >= 0; k--) drawBack(ctx, L.deck.x + k * 3, L.deck.y + k * 3, cw, ch);
      ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.font = `700 ${Math.round(H * 0.022)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ctx.fillText(`${s.drawPile.length} left`, L.deck.x, L.deck.y + ch * 0.58);

      // discard pile, glowing in the color to match
      ctx.save();
      ctx.shadowColor = hue; ctx.shadowBlur = H * 0.06;
      ctx.strokeStyle = hue; ctx.lineWidth = H * 0.008;
      rr(ctx, L.discard.x - cw * 0.62, L.discard.y - ch * 0.6, cw * 1.24, ch * 1.2, cw * 0.18); ctx.stroke();
      ctx.restore();
      const flying = new Set(anims.filter((a) => a.card).map((a) => a.card.id));
      const shown = s.discard.slice(-3).filter((c) => !flying.has(c.id));
      for (const c of shown) {
        ctx.save(); ctx.translate(L.discard.x, L.discard.y); ctx.rotate(spin(c.id));
        drawCard(ctx, c, 0, 0, cw, ch, c === s.discard[s.discard.length - 1] ? s.currentColor : null);
        ctx.restore();
      }
      if (s.pendingDraw) {
        ctx.fillStyle = '#ff4d6d'; rr(ctx, L.discard.x - cw * 0.35, L.discard.y - ch * 0.78, cw * 0.7, H * 0.05, H * 0.025); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.font = `900 ${Math.round(H * 0.035)}px system-ui, sans-serif`; ctx.textBaseline = 'middle';
        ctx.fillText(`+${s.pendingDraw}`, L.discard.x, L.discard.y - ch * 0.78 + H * 0.025);
      }

      // whose turn + latest happenings
      const cur = s.players[s.turn];
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      if (s.phase === 'playing') {
        ctx.font = `900 ${Math.round(H * 0.04)}px system-ui, sans-serif`;
        ctx.fillStyle = colorOf(cur.id);
        const tail = s.pendingDraw ? `: stack or take ${s.pendingDraw}` : `'s turn · match ${HUE_NAMES[s.currentColor]}`;
        ctx.fillText(`${nameOf(cur.id)}${tail}`, cx, cy + ch * 0.82);
      }
      ctx.font = `600 ${Math.round(H * 0.024)}px system-ui, sans-serif`;
      ticker.forEach((l, k) => { ctx.globalAlpha = 1 - k * 0.3; ctx.fillStyle = k ? 'rgba(255,255,255,0.8)' : l.color; ctx.fillText(l.text, cx, cy + ch * 0.82 + H * 0.045 * (k + 1)); });
      ctx.globalAlpha = 1;

      // seats around the table
      const pw = Math.min(W * 0.17, 260), ph = H * 0.095;
      s.players.forEach((p, i) => {
        const { x, y } = L.seatPos[i];
        const seat = seatOf(p.id);
        const turn = s.phase === 'playing' && i === s.turn;
        const away = seat && !seat.bot && !roster.get(seat.id)?.connected;
        ctx.save();
        ctx.globalAlpha = away ? 0.5 : 1;
        if (turn) { ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 18 + 10 * Math.sin(t * 5); }
        rr(ctx, x - pw / 2, y - ph / 2, pw, ph, ph * 0.3);
        ctx.fillStyle = turn ? 'rgba(60,50,20,0.92)' : 'rgba(13,11,30,0.85)'; ctx.fill();
        ctx.shadowBlur = 0;
        ctx.lineWidth = 3; ctx.strokeStyle = turn ? '#ffd23f' : seat?.color || '#666'; ctx.stroke();
        // name
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillStyle = seat?.color || '#fff';
        ctx.beginPath(); ctx.arc(x - pw / 2 + ph * 0.32, y - ph * 0.18, ph * 0.12, 0, 7); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.font = `800 ${Math.round(ph * 0.3)}px system-ui, sans-serif`;
        const label = `${nameOf(p.id)}${seat?.bot ? ' (bot)' : ''}`;
        ctx.fillText(label.length > 14 ? `${label.slice(0, 13)}…` : label, x - pw / 2 + ph * 0.52, y - ph * 0.18);
        ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.font = `600 ${Math.round(ph * 0.22)}px system-ui, sans-serif`;
        ctx.fillText(away ? 'reconnecting…' : `${p.score} pts`, x - pw / 2 + ph * 0.52, y + ph * 0.2);
        // card count with a little fan of backs
        const n = p.hand.length, bw = ph * 0.34, bh = bw * 1.48;
        const fanN = Math.min(n, 5);
        for (let k = 0; k < fanN; k++) drawBack(ctx, x + pw / 2 - ph * 1.15 + k * bw * 0.32, y, bw, bh);
        ctx.textAlign = 'right';
        ctx.fillStyle = n === 1 ? '#ff7a59' : '#fff'; ctx.font = `900 ${Math.round(ph * 0.4)}px system-ui, sans-serif`;
        ctx.fillText(String(n), x + pw / 2 - ph * 0.18, y);
        if (n === 1 && p.safe) {
          ctx.fillStyle = '#ffd23f'; rr(ctx, x - ph * 0.6, y - ph * 0.5 - ph * 0.34, ph * 1.2, ph * 0.32, ph * 0.16); ctx.fill();
          ctx.fillStyle = '#1b1535'; ctx.textAlign = 'center'; ctx.font = `900 ${Math.round(ph * 0.2)}px system-ui, sans-serif`;
          ctx.fillText('CLASH!', x, y - ph * 0.5 - ph * 0.18);
        }
        ctx.restore();
      });

      // flying cards
      for (const a of anims) {
        if (a.t < 0) continue;
        const e = 1 - (1 - a.t) ** 3;
        const A = where(L, a.from), B = where(L, a.to);
        const x = A.x + (B.x - A.x) * e, y = A.y + (B.y - A.y) * e - Math.sin(a.t * Math.PI) * H * 0.05;
        const k = a.back ? 0.5 + 0.5 * (1 - e) : 0.55 + 0.45 * e;
        if (a.back) drawBack(ctx, x, y, cw * k, ch * k);
        else { ctx.save(); ctx.translate(x, y); ctx.rotate((1 - e) * -0.6); drawCard(ctx, a.card, 0, 0, cw * k, ch * k, a.card.color ? null : a.color); ctx.restore(); }
      }

      // corner HUD
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      const fs = Math.round(H * 0.028);
      ctx.font = `800 ${fs}px system-ui, sans-serif`; ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillText(`ROUND ${s.round}`, 24, 24 + fs);
      ctx.font = `600 ${Math.round(fs * 0.7)}px system-ui, sans-serif`; ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.fillText(`Room ${api.roomCode()} · first to ${TARGET}`, 24, 30 + fs * 1.8);
    },
  };
}

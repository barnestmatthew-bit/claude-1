// One simulated physical board: pieces you drag around, the reed matrix that watches them,
// the 16 edge LEDs, the side tray, and (Iteration 2) the magnet gantry underneath.
import { BoardController } from '../core/controller.js';
import { parseFEN, START_FEN, makeMove, uciToMove, colorOf, typeOf, sqName } from '../core/chess.js';
import { SQ, BOARD, BASE, PARK_SLOTS, FRAME, DECK, LED_FILE_Y, LED_RANK_X, sqCenter, GANTRY_SPEED, MAGNET_TIME } from '../core/geometry.js';

const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
const glyph = (p) => GLYPH[typeOf(p)] + '\uFE0E';
const LED_COLOR = { lift: 'var(--c-accent)', place: 'var(--c-text)', remove: 'var(--c-danger)', fix: 'var(--c-warning)', ok: 'var(--c-success)' };
const VB = { x: FRAME.x0 - 6, y: -FRAME.y1 + BOARD - 6, w: FRAME.x1 - FRAME.x0 + 12, h: FRAME.y1 - FRAME.y0 + 12 };
let uid = 0;

export class BoardView {
  constructor(root, { name, onLog, speed = () => 4 }) {
    this.root = root;
    this.name = name;
    this.onLog = onLog;
    this.speed = speed;
    this.squares = new Array(64).fill(null);   // physical pieces { id, p }
    this.slots = new Array(16).fill(null);
    this.tray = [];
    this.flip = false;
    this.carriage = { x: 0, y: 0, up: false };
    this.robotQueue = null;
    this.dirty = true;
    this.controller = new BoardController({ iteration: 1 }, {
      send: (uci) => this.transport?.sendMove(uci),
      log: (msg) => onLog(name, msg),
      robot: (plan) => this.runRobot(plan),
      applied: (m, pos) => this.swapPromoted(m, pos),
    });
    this.build();
  }

  // ---------- wiring ----------

  attach(transport) {
    this.transport = transport;
    transport.onStart = ({ fen, moves, myColor }) => this.newGame(fen, moves, myColor);
    transport.onMove = (uci) => this.controller.opponentMove(uci, performance.now());
    transport.onEnd = (text) => this.controller.endGame(text, performance.now());
    transport.onInfo = (text) => this.onLog(this.name, text);
  }

  newGame(fen, moves, myColor) {
    let pos = parseFEN(fen === 'startpos' ? START_FEN : fen);
    for (const u of moves) pos = makeMove(pos, uciToMove(pos, u));
    this.flip = myColor === 'b';
    // The simulator sets the pieces out for you; on a real board you'd do it by hand and the LEDs check it.
    this.squares = pos.board.map((p) => (p ? { id: ++uid, p } : null));
    this.slots.fill(null);
    this.tray = [];
    this.robotQueue = null;
    this.carriage = { x: 0, y: 0, up: false };
    this.controller.carriage = { x: 0, y: 0 };
    this.controller.startGame({ fen, moves, myColor }, performance.now());
    this.pushOccupancy();
    this.els.side.textContent = myColor === 'w' ? 'White' : 'Black';
    this.dirty = true;
  }

  setIteration(n) {
    this.controller.setIteration(n);
    this.root.classList.toggle('is-gantry', n === 2);
    this.els.iter.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.it === n)));
    this.dirty = true;
  }

  occupancy() {
    let occ = 0n;
    this.squares.forEach((pc, sq) => { if (pc) occ |= 1n << BigInt(sq); });
    return occ;
  }

  pushOccupancy() {
    this.controller.setOccupancy(this.occupancy(), performance.now());
    this.dirty = true;
  }

  swapPromoted(m, pos) {
    if (!m.promo) return;
    const pc = this.squares[m.to];
    if (pc && typeOf(pc.p) === 'p') {
      pc.p = pos.board[m.to];
      this.onLog(this.name, `Swapped the pawn on ${sqName(m.to)} for a ${({ q: 'queen', r: 'rook', b: 'bishop', n: 'knight' })[typeOf(m.promo)]}.`);
      this.dirty = true;
    }
  }

  // ---------- coordinates ----------
  // World (mm, white's view: x toward h, y toward rank 8) → player's local view → SVG (y down).
  local(x, y) { return this.flip ? { x: BOARD - x, y: BOARD - y } : { x, y }; }
  svgPt(x, y) { const l = this.local(x, y); return { X: l.x, Y: BOARD - l.y }; }

  squareAt(clientX, clientY) {
    const pt = this.els.svg.createSVGPoint();
    pt.x = clientX; pt.y = clientY;
    const p = pt.matrixTransform(this.els.svg.getScreenCTM().inverse());
    const lx = p.x, ly = BOARD - p.y;
    if (lx < 0 || ly < 0 || lx >= BOARD || ly >= BOARD) return -1;
    let f = Math.floor(lx / SQ), r = Math.floor(ly / SQ);
    if (this.flip) { f = 7 - f; r = 7 - r; }
    return r * 8 + f;
  }

  // ---------- DOM ----------

  build() {
    this.root.innerHTML = `
      <div class="bv-head">
        <div>
          <div class="a-label">${this.name} · <span data-side>White</span></div>
          <div class="bv-status a-title3" data-title>No game</div>
          <div class="bv-detail a-muted" data-detail aria-live="polite">Start a game to begin.</div>
        </div>
        <div class="a-seg" data-iter role="group" aria-label="Iteration">
          <button data-it="1" aria-pressed="true">LEDs</button><button data-it="2" aria-pressed="false">Gantry</button>
        </div>
      </div>
      <svg class="bv-svg" viewBox="${VB.x} ${VB.y} ${VB.w} ${VB.h}" role="img" aria-label="${this.name}: drag pieces to move them"></svg>
      <div class="bv-under">
        <div>
          <div class="a-label">Beside the board</div>
          <div class="bv-tray" data-tray></div>
        </div>
        <div>
          <div class="a-label">Reed matrix</div>
          <div class="bv-dots" data-dots aria-hidden="true">${'<i></i>'.repeat(64)}</div>
        </div>
      </div>`;
    const q = (s) => this.root.querySelector(s);
    this.els = { svg: q('svg'), title: q('[data-title]'), detail: q('[data-detail]'), tray: q('[data-tray]'), dots: [...q('[data-dots]').children], iter: q('[data-iter]'), side: q('[data-side]') };
    this.els.iter.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) this.setIteration(+b.dataset.it); });
    this.els.svg.addEventListener('pointerdown', (e) => {
      const sq = this.squareAt(e.clientX, e.clientY);
      if (sq < 0 || !this.squares[sq] || this.robotQueue) return;
      e.preventDefault();
      const pc = this.squares[sq];
      this.squares[sq] = null;
      this.pushOccupancy();
      this.drag(pc, e, sq);
    });
    this.els.tray.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('[data-id]');
      if (!b || this.robotQueue) return;
      e.preventDefault();
      const i = this.tray.findIndex((pc) => pc.id === +b.dataset.id);
      const [pc] = this.tray.splice(i, 1);
      this.dirty = true;
      this.drag(pc, e, -1);
    });
  }

  drag(pc, e, fromSq) {
    const ghost = document.createElement('div');
    ghost.className = `bv-ghost ${colorOf(pc.p) === 'w' ? 'is-white' : 'is-black'}`;
    ghost.textContent = glyph(pc.p);
    const size = this.els.svg.getBoundingClientRect().width / VB.w * BASE[typeOf(pc.p)] * 1.5;
    ghost.style.fontSize = `${Math.max(28, size)}px`;
    document.body.appendChild(ghost);
    const move = (ev) => { ghost.style.left = `${ev.clientX}px`; ghost.style.top = `${ev.clientY}px`; };
    move(e);
    const up = (ev) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      ghost.remove();
      const sq = this.squareAt(ev.clientX, ev.clientY);
      if (sq < 0) { this.tray.push(pc); this.dirty = true; return; }
      const occupant = this.squares[sq];
      if (!occupant) { this.squares[sq] = pc; this.pushOccupancy(); return; }
      // Dropped on a piece: take that piece off first (like a real capture), then put this one down.
      this.squares[sq] = null;
      this.tray.push(occupant);
      this.pushOccupancy();
      setTimeout(() => {
        if (this.squares[sq]) { this.tray.push(pc); this.dirty = true; return; }
        this.squares[sq] = pc;
        this.pushOccupancy();
      }, 250);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  // ---------- Iteration 2 gantry animation ----------

  runRobot(plan) {
    // Turn the plan into timed segments: travel (magnet down), lift, carry, drop.
    const segs = [];
    let cur = { x: this.carriage.x, y: this.carriage.y };
    for (const op of plan.ops) {
      segs.push({ kind: 'travel', a: cur, b: { x: op.from.x, y: op.from.y } });
      segs.push({ kind: 'lift', op });
      for (let i = 1; i < op.path.length; i++) segs.push({ kind: 'carry', a: op.path[i - 1], b: op.path[i], op });
      segs.push({ kind: 'drop', op });
      cur = op.to;
    }
    this.robotQueue = { segs, i: 0, t0: performance.now(), plan };
    this.robotPath = plan.ops.map((op) => op.path);
  }

  stepRobot(now) {
    const q = this.robotQueue;
    if (!q) return;
    const k = this.speed();
    while (q.i < q.segs.length) {
      const s = q.segs[q.i];
      const dur = (s.kind === 'lift' || s.kind === 'drop' ? MAGNET_TIME : Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) / GANTRY_SPEED) * 1000 / k;
      const u = dur ? Math.min(1, (now - q.t0) / dur) : 1;
      if (s.kind === 'travel' || s.kind === 'carry') {
        this.carriage.x = s.a.x + (s.b.x - s.a.x) * u;
        this.carriage.y = s.a.y + (s.b.y - s.a.y) * u;
      }
      if (s.kind === 'lift' && !s.started) {
        s.started = true;
        const from = s.op.from;
        this.carried = from.sq != null ? this.squares[from.sq] : this.slots[from.slot];
        if (from.sq != null) this.squares[from.sq] = null; else this.slots[from.slot] = null;
        this.pushOccupancy();
      }
      this.carriage.up = s.kind === 'carry' || (s.kind === 'lift' && u > 0.5) || (s.kind === 'drop' && u < 0.5);
      this.dirty = true;
      if (u < 1) return;
      if (s.kind === 'drop') {
        const to = s.op.to;
        if (this.carried) { if (to.sq != null) this.squares[to.sq] = this.carried; else this.slots[to.slot] = this.carried; }
        this.carried = null;
        this.pushOccupancy();
      }
      q.i++;
      q.t0 += dur;
    }
    this.robotQueue = null;
    this.robotPath = null;
    this.controller.robotDone(now, { x: this.carriage.x, y: this.carriage.y });
  }

  // ---------- render ----------

  frame(now) {
    this.stepRobot(now);
    const before = JSON.stringify(this.controller.leds) + this.controller.statusLine.title + this.controller.statusLine.detail;
    this.controller.tick(now);
    const after = JSON.stringify(this.controller.leds) + this.controller.statusLine.title + this.controller.statusLine.detail;
    if (before !== after) this.dirty = true;
    if (this.dirty) { this.render(); this.dirty = false; }
  }

  render() {
    const c = this.controller;
    const o = [];
    const fr = { x: FRAME.x0, y: BOARD - FRAME.y1, w: FRAME.x1 - FRAME.x0, h: FRAME.y1 - FRAME.y0 };
    o.push(`<rect class="bv-frame" x="${fr.x}" y="${fr.y}" width="${fr.w}" height="${fr.h}" rx="${FRAME.radius}"/>`);
    // The square deck: parking bands left and right, capture trays front and back.
    o.push(`<rect class="bv-deck" x="${DECK.x0}" y="${BOARD - DECK.y1}" width="${DECK.x1 - DECK.x0}" height="${DECK.y1 - DECK.y0}"/>`);
    for (const y0 of [DECK.y0, BOARD]) {
      o.push(`<rect class="bv-trayzone" x="6" y="${BOARD - y0 - SQ + 6}" width="${BOARD - 12}" height="${SQ - 12}" rx="10"/>`);
    }
    // Parking pockets.
    for (const s of PARK_SLOTS) {
      const p = this.svgPt(s.x, s.y);
      o.push(`<rect class="bv-pocket" x="${p.X - 21}" y="${p.Y - 21}" width="42" height="42" rx="10"/>`);
    }
    // Squares.
    for (let sq = 0; sq < 64; sq++) {
      const cc = sqCenter(sq), p = this.svgPt(cc.x, cc.y);
      const dark = ((sq & 7) + (sq >> 3)) % 2 === 0;
      o.push(`<rect class="${dark ? 'bv-dark' : 'bv-light'}" x="${p.X - SQ / 2}" y="${p.Y - SQ / 2}" width="${SQ}" height="${SQ}"/>`);
    }
    // Coordinates.
    for (let i = 0; i < 8; i++) {
      const fp = this.svgPt(SQ / 2 + SQ * i, 0), rp = this.svgPt(0, SQ / 2 + SQ * i);
      o.push(`<text class="bv-coord" x="${fp.X}" y="${BOARD - LED_FILE_Y + 15}">${'abcdefgh'[i]}</text>`);
      o.push(`<text class="bv-coord" x="${LED_RANK_X - 13}" y="${rp.Y + 3.5}">${i + 1}</text>`);
    }
    // Edge LEDs: 8 under the files on the near edge, 8 beside the ranks on the left edge.
    for (let i = 0; i < 16; i++) {
      const role = c.leds[i];
      const p = i < 8 ? { X: this.svgPt(SQ / 2 + SQ * i, 0).X, Y: BOARD - LED_FILE_Y } : { X: LED_RANK_X, Y: this.svgPt(0, SQ / 2 + SQ * (i - 8)).Y };
      if (role) o.push(`<circle class="bv-glow" cx="${p.X}" cy="${p.Y}" r="16" fill="${LED_COLOR[role]}"/>`);
      o.push(`<circle class="bv-led" cx="${p.X}" cy="${p.Y}" r="5.5" ${role ? `fill="${LED_COLOR[role]}"` : ''}/>`);
    }
    // Gantry path and carriage (under the board, drawn see-through).
    if (this.root.classList.contains('is-gantry')) {
      if (this.robotPath) for (const path of this.robotPath) {
        o.push(`<polyline class="bv-path" points="${path.map((q) => { const p = this.svgPt(q.x, q.y); return `${p.X},${p.Y}`; }).join(' ')}"/>`);
      }
      const p = this.svgPt(this.carriage.x, this.carriage.y);
      o.push(`<circle class="bv-carriage ${this.carriage.up ? 'is-up' : ''}" cx="${p.X}" cy="${p.Y}" r="11"/>`);
    }
    // Pieces: base circles to scale with the glyph on top.
    const piece = (pc, x, y) => {
      const p = this.svgPt(x, y), t = typeOf(pc.p), w = colorOf(pc.p) === 'w';
      return `<g class="bv-piece ${w ? 'is-white' : 'is-black'}"><circle cx="${p.X}" cy="${p.Y}" r="${BASE[t] / 2}"/>` +
        `<text x="${p.X}" y="${p.Y + BASE[t] * 0.36}" font-size="${BASE[t] * 1.05}">${glyph(pc.p)}</text></g>`;
    };
    this.squares.forEach((pc, sq) => { if (pc) { const cc = sqCenter(sq); o.push(piece(pc, cc.x, cc.y)); } });
    this.slots.forEach((pc, s) => { if (pc) o.push(piece(pc, PARK_SLOTS[s].x, PARK_SLOTS[s].y)); });
    if (this.carried) o.push(piece(this.carried, this.carriage.x, this.carriage.y));
    this.els.svg.innerHTML = o.join('');

    this.els.title.textContent = c.statusLine.title;
    this.els.detail.textContent = c.statusLine.detail;
    this.els.tray.innerHTML = this.tray.map((pc) => `<button class="bv-tray-pc ${colorOf(pc.p) === 'w' ? 'is-white' : 'is-black'}" data-id="${pc.id}" aria-label="${pc.p}">${glyph(pc.p)}</button>`).join('') ||
      '<span class="a-muted bv-empty">Captured pieces go here</span>';
    const occ = this.occupancy();
    this.els.dots.forEach((d, i) => {
      // Row 0 of the grid is the far rank from the player.
      const r = 7 - Math.floor(i / 8), f = i % 8;
      const sq = this.flip ? (7 - r) * 8 + (7 - f) : r * 8 + f;
      d.classList.toggle('on', ((occ >> BigInt(sq)) & 1n) === 1n);
    });
  }
}

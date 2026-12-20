// The board's brain: the same state machine the ESP32 firmware will run.
// Inputs: occupancy from the reed matrix, moves from the transport (Lichess or another board), time.
// Outputs: the 16 edge LEDs, a status line, moves to send, and (Iteration 2) gantry plans.
import { parseFEN, START_FEN, makeMove, occupancyOf, uciToMove, moveToUci, status, sqName, typeOf, fileOf, rankOf } from './chess.js';
import { resolveMove, isCastlingRookPrefix, promptSteps, advanceSteps, wrongSquares } from './resolver.js';
import { planMove } from './planner.js';

export const SETTLE_MS = 300;          // occupancy must be still this long before a move counts
export const CASTLE_SETTLE_MS = 1200;  // longer if the rook moved first and castling is still possible
export const HINT_MS = 2000;           // after this long with no legal match, show which squares changed
const CYCLE_MS = 700;                  // how long each square shows when cycling through several

const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

export class BoardController {
  constructor({ iteration = 1, promoTo = 'q' } = {}, hooks = {}) {
    this.iteration = iteration;
    this.promoTo = promoTo;
    this.hooks = { send() {}, log() {}, robot() {}, applied() {}, ...hooks };
    this.state = 'idle';
    this.occ = 0n;
    this.leds = new Array(16).fill(null);
    this.statusLine = { title: 'No game', detail: 'Start a game to begin.' };
    this.slots = new Array(16).fill(null);   // what the gantry has parked (Iteration 2)
    this.carriage = { x: 0, y: 0 };
    this.queue = [];
    this.moves = [];
  }

  // --- inputs --------------------------------------------------------------------------------

  startGame({ fen = START_FEN, moves = [], myColor = 'w' }, t = 0) {
    let pos = parseFEN(fen === 'startpos' ? START_FEN : fen);
    for (const u of moves) pos = makeMove(pos, uciToMove(pos, u));
    this.pos = pos;
    this.moves = moves.slice();
    this.myColor = myColor;
    this.slots.fill(null);
    this.queue = [];
    this.state = 'setup';
    this.hooks.log(`Game started. You are ${myColor === 'w' ? 'white' : 'black'}.`);
    this.update(t);
  }

  setOccupancy(occ, t) {
    if (occ === this.occ) return;
    const prev = this.occ;
    this.occ = occ;
    if (this.state === 'myTurn') {
      for (let sq = 0; sq < 64; sq++) {
        const was = (this.turnStartOcc >> BigInt(sq)) & 1n, now = (occ >> BigInt(sq)) & 1n;
        if (was && !now) this.lifted.add(sq);
      }
      if (occ === this.turnStartOcc) this.lifted.clear();
      this.lastChange = t;
    }
    if (this.state !== 'robot') this.update(t, prev);
  }

  opponentMove(uci, t) {
    this.queue.push(uci);
    if (this.state === 'waiting') this.update(t);
  }

  robotDone(t, carriage) {
    if (this.state !== 'robot') return;
    if (carriage) this.carriage = carriage;
    for (const op of this.plan.ops) {
      if (op.from.slot != null) this.slots[op.from.slot] = null;
      if (op.to.slot != null) this.slots[op.to.slot] = op.p;
    }
    if (this.occ === this.target) {
      this.finishOpponentMove(t);
    } else {
      this.hooks.log('Gantry finished but the board does not match. Asking for a hand.');
      this.startPrompt(t);
    }
  }

  endGame(text, t = 0) {
    this.state = 'over';
    this.statusLine = { title: 'Game over', detail: text };
    this.hooks.log(`Game over: ${text}`);
    this.update(t);
  }

  setIteration(n) { this.iteration = n; }

  // --- state machine ---------------------------------------------------------------------------

  update(t) {
    const leds = new Array(16).fill(null);
    const show = (sq, role) => { leds[fileOf(sq)] = role; leds[8 + rankOf(sq)] = role; };
    const cycle = (squares, role) => { if (squares.length) show(squares[Math.floor(t / CYCLE_MS) % squares.length], role); };
    const names = (sqs) => sqs.slice(0, 4).map(sqName).join(', ') + (sqs.length > 4 ? '…' : '');

    switch (this.state) {
      case 'idle':
        break;

      case 'setup': {
        const wrong = wrongSquares(this.occ, occupancyOf(this.pos));
        if (!wrong.length) return this.enterTurn(t);
        cycle(wrong, 'fix');
        this.statusLine = { title: 'Set up the board', detail: `${wrong.length} square${wrong.length > 1 ? 's' : ''} wrong: ${names(wrong)}` };
        break;
      }

      case 'waiting': {
        if (this.queue.length) return this.handleOpponentMove(t);
        const wrong = wrongSquares(this.occ, occupancyOf(this.pos));
        if (wrong.length) {
          cycle(wrong, 'fix');
          this.statusLine = { title: 'Put it back', detail: `It's your opponent's turn. Fix ${names(wrong)}.` };
        } else {
          this.statusLine = { title: "Opponent's turn", detail: 'Waiting for their move…' };
        }
        break;
      }

      case 'myTurn': {
        if (this.flashUntil > t) show(this.flashSq, 'ok');
        if (this.occ === this.turnStartOcc) {
          this.statusLine = { title: 'Your move', detail: this.lastOpp ? `They played ${this.lastOpp}.` : 'Make your move on the board.' };
          break;
        }
        const still = t - this.lastChange;
        const m = resolveMove(this.pos, this.occ, this.lifted, this.promoTo);
        if (m) {
          const need = isCastlingRookPrefix(this.pos, m) ? CASTLE_SETTLE_MS : SETTLE_MS;
          if (still >= need) return this.commitMyMove(m, t);
          this.statusLine = { title: 'Your move', detail: 'Reading the board…' };
        } else if (still >= HINT_MS) {
          const changed = wrongSquares(this.occ, this.turnStartOcc);
          cycle(changed, 'fix');
          this.statusLine = { title: 'Not a legal move', detail: `Finish the move, or put back ${names(changed)}.` };
        } else {
          this.statusLine = { title: 'Your move', detail: 'Piece in hand…' };
        }
        break;
      }

      case 'prompt': {
        if (this.occ === this.target) return this.finishOpponentMove(t);
        this.stepIdx = advanceSteps(this.steps, this.stepIdx, this.occ);
        const involved = new Set(this.steps.map((s) => s.sq));
        const stray = wrongSquares(this.occ, this.startOcc, involved);
        if (stray.length) {
          cycle(stray, 'fix');
          this.statusLine = { title: 'Put it back', detail: `${names(stray)} changed by mistake.` };
        } else if (this.stepIdx < this.steps.length) {
          const s = this.steps[this.stepIdx];
          show(s.sq, s.kind);
          const text = {
            remove: `Take the piece on ${sqName(s.sq)} off the board`,
            lift: `Pick up the ${NAMES[typeOf(this.pos.board[s.sq])] || 'piece'} on ${sqName(s.sq)}`,
            place: s.promo ? `Put a ${NAMES[typeOf(s.promo)]} on ${sqName(s.sq)}` : `Put it down on ${sqName(s.sq)}`,
          }[s.kind];
          this.statusLine = { title: `They played ${this.oppSan}`, detail: `${text}.` };
        } else {
          const wrong = wrongSquares(this.occ, this.target);
          cycle(wrong, 'fix');
          this.statusLine = { title: 'Almost', detail: `Check ${names(wrong)}.` };
        }
        break;
      }

      case 'robot':
        this.statusLine = { title: `They played ${this.oppSan}`, detail: `Gantry moving · about ${Math.ceil(this.plan.seconds)} s` };
        break;

      case 'over':
        break;
    }
    this.leds = leds;
  }

  tick(t) { if (this.state !== 'robot') this.update(t); }

  enterTurn(t) {
    const st = status(this.pos);
    if (st.over) { this.endGame(`${st.result} by ${st.reason}`, t); return; }
    if (this.pos.turn === this.myColor) {
      this.state = 'myTurn';
      this.turnStartOcc = occupancyOf(this.pos);
      this.lifted = new Set();
      this.lastChange = t;
    } else {
      this.state = 'waiting';
    }
    this.update(t);
  }

  commitMyMove(m, t) {
    const uci = moveToUci(m);
    this.pos = makeMove(this.pos, m);
    this.moves.push(uci);
    this.hooks.log(`You played ${uci}`);
    this.hooks.send(uci, m);
    this.hooks.applied(m, this.pos);
    this.flashSq = m.to;
    this.flashUntil = t + 600;
    this.state = 'waiting';
    this.update(t);
  }

  handleOpponentMove(t) {
    const uci = this.queue.shift();
    const m = uciToMove(this.pos, uci);
    if (!m) { this.hooks.log(`Ignored an illegal move from the server: ${uci}`); return this.update(t); }
    this.oppMove = m;
    this.oppSan = uci;
    this.startOcc = occupancyOf(this.pos);
    this.nextPos = makeMove(this.pos, m);
    this.target = occupancyOf(this.nextPos);
    this.hooks.log(`Opponent played ${uci}`);
    if (this.iteration === 2) {
      const world = {
        board: this.pos.board.map((p, sq) => (p ? { id: 'b' + sq, p } : null)),
        slots: this.slots.map((p, s) => (p ? { id: 's' + s, p } : null)),
      };
      const plan = planMove(world, m, this.carriage);
      if (plan.ok) {
        this.plan = plan;
        this.state = 'robot';
        this.update(t);
        this.hooks.robot(plan);
        return;
      }
      this.hooks.log('No safe path for the gantry. Asking for a hand instead.');
    }
    this.startPrompt(t);
  }

  startPrompt(t) {
    this.steps = promptSteps(this.oppMove);
    this.stepIdx = 0;
    this.state = 'prompt';
    this.update(t);
  }

  finishOpponentMove(t) {
    this.pos = this.nextPos;
    this.moves.push(moveToUci(this.oppMove));
    this.lastOpp = this.oppSan;
    this.hooks.applied(this.oppMove, this.pos);
    this.enterTurn(t);
  }
}

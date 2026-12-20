// Game transports. Each one connects a board to an opponent and has the same small interface,
// so the board doesn't care who is on the other end:
//   t.onStart = ({ fen, moves, myColor }) => {}   a game begins (or is rejoined)
//   t.onMove  = (uci) => {}                       the opponent moved
//   t.onEnd   = (text) => {}                      the game ended
//   t.onInfo  = (text) => {}                      log line
//   t.sendMove(uci)                               send my move
import { parseFEN, START_FEN, legalMoves, makeMove, moveToUci, uciToMove, status } from '../core/chess.js';

class Transport {
  constructor() { this.onStart = this.onMove = this.onEnd = this.onInfo = () => {}; }
  sendMove() {}
  close() {}
}

// Two boards in the same page, as if they were in two houses.
export function localPair(latencyMs = 250) {
  const a = new Transport(), b = new Transport();
  a.sendMove = (u) => setTimeout(() => b.onMove(u), latencyMs);
  b.sendMove = (u) => setTimeout(() => a.onMove(u), latencyMs);
  const start = () => {
    a.onStart({ fen: START_FEN, moves: [], myColor: 'w' });
    b.onStart({ fen: START_FEN, moves: [], myColor: 'b' });
  };
  return { a, b, start };
}

// A very small opponent for testing alone: prefers captures, otherwise random.
export function botTransport(thinkMs = 900) {
  const t = new Transport();
  let pos;
  const reply = () => {
    if (status(pos).over) return;
    const moves = legalMoves(pos);
    const caps = moves.filter((m) => m.captured);
    const pool = caps.length && Math.random() < 0.7 ? caps : moves;
    const m = pool[Math.floor(Math.random() * pool.length)];
    pos = makeMove(pos, m);
    setTimeout(() => t.onMove(moveToUci(m)), thinkMs);
  };
  t.start = (myColor = 'w') => {
    pos = parseFEN(START_FEN);
    t.onStart({ fen: START_FEN, moves: [], myColor });
    if (myColor === 'b') reply();
  };
  t.sendMove = (uci) => {
    const m = uciToMove(pos, uci);
    if (!m) return t.onInfo(`Bot rejected ${uci}`);
    pos = makeMove(pos, m);
    reply();
  };
  return t;
}

// Lichess Board API. Needs a personal API token with the "board:play" scope
// (lichess.org/account/oauth/token/create). The token stays in this browser.
export function lichessTransport(token, { host = 'https://lichess.org' } = {}) {
  const t = new Transport();
  const auth = { Authorization: `Bearer ${token}` };
  let me, gameId, myColor, moveCount = 0, stopped = false;
  const controllers = [];

  async function stream(path, onLine) {
    const ctl = new AbortController();
    controllers.push(ctl);
    const res = await fetch(host + path, { headers: auth, signal: ctl.signal });
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done || stopped) break;
      buf += dec.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (line) onLine(JSON.parse(line));
      }
    }
  }

  function onGameState(state) {
    const moves = state.moves ? state.moves.split(' ') : [];
    // New moves since we last looked. Our own moves come back too; skip those.
    for (let i = moveCount; i < moves.length; i++) {
      const whiteMoved = i % 2 === 0;
      if ((whiteMoved ? 'w' : 'b') !== myColor) t.onMove(moves[i]);
    }
    moveCount = Math.max(moveCount, moves.length);
    if (state.status && !['created', 'started'].includes(state.status)) {
      t.onEnd(state.winner ? `${state.winner} wins (${state.status})` : state.status);
    }
  }

  async function joinGame(id) {
    if (gameId === id) return;
    gameId = id;
    t.onInfo(`Joining game ${id}…`);
    await stream(`/api/board/game/stream/${id}`, (ev) => {
      if (ev.type === 'gameFull') {
        myColor = ev.white?.id === me ? 'w' : 'b';
        const moves = ev.state.moves ? ev.state.moves.split(' ') : [];
        moveCount = moves.length;
        t.onStart({ fen: ev.initialFen === 'startpos' ? START_FEN : ev.initialFen, moves, myColor });
        if (ev.state.status !== 'started') onGameState(ev.state);
      } else if (ev.type === 'gameState') {
        onGameState(ev);
      } else if (ev.type === 'opponentGone' && ev.gone) {
        t.onInfo('Opponent left the game.');
      }
    });
  }

  t.connect = async () => {
    const acc = await fetch(`${host}/api/account`, { headers: auth });
    if (!acc.ok) throw new Error(`Token rejected (HTTP ${acc.status}). It needs the board:play scope.`);
    me = (await acc.json()).id;
    t.onInfo(`Signed in to Lichess as ${me}.`);
    const playing = await fetch(`${host}/api/account/playing`, { headers: auth }).then((r) => r.json());
    const game = playing.nowPlaying?.find((g) => g.speed !== 'ultraBullet');
    if (game) joinGame(game.gameId).catch((e) => t.onInfo(e.message));
    else t.onInfo('No game in progress. Challenge someone, or accept a challenge in the Lichess app.');
    // Event stream: tells us when a new game starts (challenge accepted, seek matched, …).
    stream('/api/stream/event', (ev) => {
      if (ev.type === 'gameStart') joinGame(ev.game.gameId || ev.game.id).catch((e) => t.onInfo(e.message));
      if (ev.type === 'challenge' && ev.challenge.challenger?.id !== me) t.onInfo(`Challenge from ${ev.challenge.challenger?.name}. Accept it in the Lichess app.`);
    }).catch((e) => t.onInfo(e.message));
  };

  t.challenge = async (username, minutes = 15, increment = 10) => {
    const body = new URLSearchParams({ rated: 'false', 'clock.limit': String(minutes * 60), 'clock.increment': String(increment) });
    const r = await fetch(`${host}/api/challenge/${encodeURIComponent(username)}`, { method: 'POST', headers: auth, body });
    t.onInfo(r.ok ? `Challenge sent to ${username}. The game starts when they accept.` : `Challenge failed (HTTP ${r.status}).`);
  };

  t.sendMove = async (uci) => {
    const r = await fetch(`${host}/api/board/game/${gameId}/move/${uci}`, { method: 'POST', headers: auth });
    if (!r.ok) t.onInfo(`Lichess refused ${uci}: ${(await r.text()).slice(0, 120)}`);
  };

  t.resign = () => fetch(`${host}/api/board/game/${gameId}/resign`, { method: 'POST', headers: auth });

  t.close = () => { stopped = true; controllers.forEach((c) => c.abort()); };
  return t;
}

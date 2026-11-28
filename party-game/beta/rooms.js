// Room bookkeeping: one TV (host) per room, up to MAX_PLAYERS phones.
// Runs inside the TV's browser. Each connection is wrapped to look like a
// WebSocket: {readyState, send(string), close()}.
//
// Protocol (JSON messages):
//   TV    -> server  {t:'host', code?}             create a room (or reclaim `code` after a refresh)
//   server-> TV      {t:'room', code}
//   phone -> server  {t:'join', code, name, cid}   cid = id the phone keeps, so it can rejoin
//   server-> phone   {t:'joined', id, code} | {t:'error', reason}
//   server-> TV      {t:'join', id, name, rejoin} | {t:'leave', id}
//   phone -> server  anything else                 forwarded to TV as {...msg, id}
//   TV    -> server  {t:'to', id, msg, fast?} | {t:'all', msg}   forwarded to phones
//   server-> phone   {t:'hostgone'} | {t:'hostback'}

export const MAX_PLAYERS = 8;
const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ'; // no vowels -> no accidental words
const ROOM_TTL_MS = 5 * 60 * 1000;       // keep a room this long after the TV disconnects

function send(ws, msg) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
}

export class RoomManager {
  constructor() {
    this.rooms = new Map(); // code -> room
  }

  newCode() {
    let code;
    do {
      code = Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
    } while (this.rooms.has(code));
    return code;
  }

  handle(ws, msg) {
    if (!msg || typeof msg.t !== 'string') return;
    if (msg.t === 'host') return this.host(ws, msg);
    if (msg.t === 'join') return this.join(ws, msg);

    if (ws.role === 'host') {
      const room = this.rooms.get(ws.code);
      if (!room) return;
      if (msg.t === 'to') {
        const p = room.players.get(msg.id);
        // fast: may take the unordered "fast lane" if this phone has one (snapshots, pings).
        if (p && msg.fast && p.ws && p.ws.sendFast && p.ws.readyState === 1) p.ws.sendFast(JSON.stringify(msg.msg));
        else if (p) send(p.ws, msg.msg);
      } else if (msg.t === 'all') {
        for (const p of room.players.values()) send(p.ws, msg.msg);
      } else if (msg.t === 'kick') {
        const p = room.players.get(msg.id);
        if (p) { send(p.ws, { t: 'kicked' }); room.players.delete(msg.id); p.ws && p.ws.close(); }
      }
      return;
    }

    if (ws.role === 'player') {
      const room = this.rooms.get(ws.code);
      if (room) send(room.host, { ...msg, id: ws.playerId });
    }
  }

  host(ws, msg) {
    const wanted = typeof msg.code === 'string' ? msg.code.toUpperCase() : '';
    let room = this.rooms.get(wanted);
    if (room && room.host && room.host.readyState === 1) room = null; // already has a live TV
    if (room) {
      clearTimeout(room.expire);
      room.host = ws;
      for (const p of room.players.values()) send(p.ws, { t: 'hostback' });
    } else {
      const code = /^[A-Z]{4}$/.test(wanted) && !this.rooms.has(wanted) ? wanted : this.newCode();
      room = { code, host: ws, players: new Map(), nextId: 1 };
      this.rooms.set(room.code, room);
    }
    ws.role = 'host';
    ws.code = room.code;
    send(ws, { t: 'room', code: room.code });
    // Tell a reclaiming TV who is still here.
    for (const p of room.players.values()) {
      send(ws, { t: 'join', id: p.id, name: p.name, rejoin: true, connected: !!p.ws, hostOnly: !!p.hostOnly });
    }
  }

  join(ws, msg) {
    const code = String(msg.code || '').toUpperCase().trim();
    const room = this.rooms.get(code);
    if (!room) return send(ws, { t: 'error', reason: 'No game with that code. Check the TV.' });

    const name = String(msg.name || '').replace(/\s+/g, ' ').trim().slice(0, 12) || 'Player';
    const cid = String(msg.cid || '').slice(0, 64);

    // Same phone coming back (refresh, screen lock): give it its old seat.
    let player = cid && [...room.players.values()].find((p) => p.cid === cid);
    const hostOnly = !!msg.hostOnly; // runs the game from this phone but doesn't play
    if (player) {
      if (player.ws && player.ws !== ws) { player.ws.role = null; player.ws.close(); }
      player.ws = ws;
      player.name = name;
      player.hostOnly = hostOnly;
    } else {
      const playing = [...room.players.values()].filter((p) => !p.hostOnly).length;
      if (!hostOnly && playing >= MAX_PLAYERS) return send(ws, { t: 'error', reason: 'This game is full (8 players).' });
      player = { id: room.nextId++, cid, name, ws, hostOnly };
      room.players.set(player.id, player);
    }
    ws.role = 'player';
    ws.code = code;
    ws.playerId = player.id;
    send(ws, { t: 'joined', id: player.id, code });
    send(room.host, { t: 'join', id: player.id, name: player.name, connected: true, hostOnly });
    if (!room.host || room.host.readyState !== 1) send(ws, { t: 'hostgone' });
  }

  disconnect(ws) {
    const room = this.rooms.get(ws.code);
    if (!room) return;
    if (ws.role === 'host' && room.host === ws) {
      room.host = null;
      for (const p of room.players.values()) send(p.ws, { t: 'hostgone' });
      room.expire = setTimeout(() => this.rooms.delete(room.code), ROOM_TTL_MS);
      room.expire.unref?.();
    } else if (ws.role === 'player') {
      const p = room.players.get(ws.playerId);
      if (p && p.ws === ws) {
        p.ws = null;
        send(room.host, { t: 'leave', id: p.id });
      }
    }
  }
}

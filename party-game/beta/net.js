import { Mqtt } from './mqtt.js';

// Peer-to-peer networking (WebRTC via PeerJS), so no game server is needed.
//
// The TV registers the ID `blobbrawl-v1-<ROOM CODE>` with a PeerJS broker,
// and phones connect straight to it. The broker is only used to set up the
// connection; game traffic goes directly between devices.
//
// Which broker: if the page is served by our own `npm start` server it
// provides /config.json pointing at its built-in broker (works without
// internet). Otherwise the free public PeerJS cloud broker is used.

export const PEER_PREFIX = 'blobbrawl-v1-';

// Shown on the TV and phones, so we can tell when a device has an old copy cached.
export const VERSION = 'v12.1';

let cfgPromise = null;
export function config() {
  cfgPromise ||= fetch('./config.json', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({}));
  return cfgPromise;
}

// Resolves with an open Peer, or rejects with the PeerJS error (e.type).
export async function openPeer(id) {
  const cfg = await config();
  return new Promise((resolve, reject) => {
    // eslint-disable-next-line no-undef
    const peer = new Peer(id, { debug: 1, ...(cfg.peer || {}) });
    let done = false;
    const timer = setTimeout(() => { if (!done) { done = true; peer.destroy(); reject({ type: 'timeout' }); } }, 12000);
    peer.on('open', () => { if (!done) { done = true; clearTimeout(timer); resolve(peer); } });
    peer.on('error', (e) => { if (!done) { done = true; clearTimeout(timer); peer.destroy(); reject(e); } });
  });
}

// Make a PeerJS DataConnection look like the WebSocket that rooms.js expects.
export function wrapConn(conn) {
  return {
    get readyState() { return conn.open ? 1 : 3; },
    send(s) { if (conn.open) conn.send(s); },
    close() { conn.close(); },
  };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A second "fast lane" channel alongside a direct connection: unordered and
// never resent, so a lost packet is simply replaced by the next one instead of
// holding up everything queued behind it. Carries steering input and race
// snapshots, which are sent many times a second anyway. Both ends open it with
// the same id (no extra handshake needed). Returns null if not possible.
export function fastLane(conn, onData) {
  const pc = conn && conn.peerConnection;
  if (!pc || typeof pc.createDataChannel !== 'function') return null;
  let ch;
  try { ch = pc.createDataChannel('fast', { negotiated: true, id: 20, ordered: false, maxRetransmits: 0 }); } catch { return null; }
  ch.onmessage = (e) => { if (typeof e.data === 'string') onData(e.data); };
  return {
    get open() { return ch.readyState === 'open'; },
    // false if it couldn't go this way (then use the normal channel)
    send(s) {
      if (ch.readyState !== 'open' || ch.bufferedAmount > 64000) return false;
      try { ch.send(s); return true; } catch { return false; }
    },
    close() { try { ch.close(); } catch { /* already closed */ } },
  };
}

// ---------- Backup route: a public MQTT message relay ----------
// Direct (WebRTC) connections can be blocked by some Wi-Fi setups or mobile
// networks. Every device can still reach a public message relay over normal
// HTTPS ports, so the TV also listens there and phones try both routes.

export const PUBLIC_RELAYS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
];
const topicBase = (code) => `couchclash/v1/${code}`;

async function relayUrls() {
  const cfg = await config();
  return cfg.relay || PUBLIC_RELAYS;
}

// A relay connection that looks like a PeerJS DataConnection: open, send, close, on('data'|'close').
class RelayLink {
  constructor(sendFn, onClose) {
    this.sendFn = sendFn;
    this.onCloseFn = onClose;
    this.open = true;
    this.handlers = { data: [], close: [], error: [] };
    this.route = 'relay';
  }
  on(ev, fn) { this.handlers[ev]?.push(fn); return this; }
  emit(ev, arg) { for (const fn of this.handlers[ev] || []) fn(arg); }
  send(s) { if (this.open) this.sendFn(s); }
  close() {
    if (!this.open) return;
    this.open = false;
    this.onCloseFn?.();
    this.emit('close');
  }
}

// TV side: listen on every relay we can reach. Calls onLink(link) for each phone.
// Returns {count()} = how many relays we're connected to.
export function relayHost(code, onLink) {
  const T = topicBase(code);
  const links = new Map(); // `${relayIndex}:${pid}` -> RelayLink
  const live = new Set();
  let total = 0;
  relayUrls().then((urls) => { total = urls.length; urls.forEach((url, i) => listen(url, i)); });

  async function listen(url, i) {
    for (;;) {
      const m = new Mqtt(url);
      try {
        await m.connect();
      } catch {
        await sleep(5000);
        continue;
      }
      live.add(i);
      m.subscribe(`${T}/up`, (payload) => {
        let msg;
        try { msg = JSON.parse(payload); } catch { return; }
        const pid = String(msg.f || '').slice(0, 40);
        if (!pid) return;
        const key = `${i}:${pid}`;
        const down = `${T}/dn/${pid}`;
        let link = links.get(key);
        if (msg.hello) {
          if (!link || !link.open) {
            link = new RelayLink((s) => m.publish(down, JSON.stringify({ d: s })), () => { links.delete(key); m.publish(down, JSON.stringify({ bye: 1 })); });
            links.set(key, link);
            onLink(link);
          }
          m.publish(down, JSON.stringify({ hi: 1 }));
        } else if (link && msg.d != null) link.emit('data', String(msg.d));
        else if (link && msg.bye) { link.open = false; links.delete(key); link.emit('close'); }
      });
      await new Promise((r) => { m.onclose = r; });
      live.delete(i);
      for (const [key, link] of links) if (key.startsWith(`${i}:`)) { link.open = false; links.delete(key); link.emit('close'); }
      await sleep(2000);
    }
  }
  return { count: () => live.size, total: () => total };
}

// Phone side: reach the TV through whichever relay answers first.
// Resolves with a RelayLink, or rejects with {type: 'relay-unreachable' | 'no-host', reached, total}.
export async function relayJoin(code, timeout = 15000) {
  const urls = await relayUrls();
  const T = topicBase(code);
  const pid = Math.random().toString(36).slice(2, 12);
  return new Promise((resolve, reject) => {
    let winner = null, reached = 0, failed = 0;
    const clients = [];
    const finish = (err) => {
      clearTimeout(timer);
      for (const c of clients) if (!winner || c !== winner.m) c.close();
      if (err) reject(err);
    };
    const timer = setTimeout(() => finish({ type: reached ? 'no-host' : 'relay-unreachable', reached, total: urls.length }), timeout);
    urls.forEach(async (url) => {
      const m = new Mqtt(url);
      clients.push(m);
      try { await m.connect(Math.min(10000, timeout - 1000)); } catch {
        if (++failed === urls.length) finish({ type: 'relay-unreachable', reached: 0, total: urls.length });
        return;
      }
      if (winner) { m.close(); return; }
      reached++;
      let link = null, lastHeard = Date.now(), watchdog = null;
      m.subscribe(`${T}/dn/${pid}`, (payload) => {
        let msg;
        try { msg = JSON.parse(payload); } catch { return; }
        lastHeard = Date.now();
        if (msg.hi && !winner) {
          winner = { m };
          link = new RelayLink((s) => m.publish(`${T}/up`, JSON.stringify({ f: pid, d: s })), () => { m.publish(`${T}/up`, JSON.stringify({ f: pid, bye: 1 })); clearInterval(watchdog); setTimeout(() => m.close(), 200); });
          // The TV sends updates every few seconds; long silence means it's gone.
          watchdog = setInterval(() => { if (Date.now() - lastHeard > 12000) link.close(); }, 2000);
          m.onclose = () => link.close();
          finish();
          resolve(link);
        } else if (link && msg.d != null) link.emit('data', String(msg.d));
        else if (link && msg.bye) link.close();
      });
      // Say hello until the TV answers.
      const hello = () => { if (!winner && m.open) { m.publish(`${T}/up`, JSON.stringify({ f: pid, hello: 1 })); setTimeout(hello, 800); } };
      hello();
    });
  });
}

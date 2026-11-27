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

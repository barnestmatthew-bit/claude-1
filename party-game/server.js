// Blob Brawl server.
//
// Serves the TV page and the phone controller page, and relays messages
// between them over WebSockets. The TV ("host") runs the game itself; the
// server only manages rooms and passes messages along.
//
//   npm start               -> http://<this-computer-ip>:3000
//   PORT=8080 npm start

import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';
import { RoomManager } from './rooms.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT) || 3000;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
};

function lanAddress() {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family === 'IPv4' && !a.internal) return a.address;
    }
  }
  return 'localhost';
}

// The address phones should open. PUBLIC_URL overrides it (e.g. when hosted online).
function baseUrl(req) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/$/, '');
  const host = req.headers.host || '';
  // If the TV page was opened on localhost, phones can't use that, so swap in the LAN IP.
  if (!host || /^(localhost|127\.|\[::1\])/.test(host)) return `http://${lanAddress()}:${PORT}`;
  const proto = req.headers['x-forwarded-proto'] || 'http';
  return `${proto}://${host}`;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');

  if (url.pathname === '/api/join-info') {
    const join = `${baseUrl(req)}/`;
    const code = (url.searchParams.get('code') || '').toUpperCase().replace(/[^A-Z]/g, '');
    const full = code ? `${join}?room=${code}` : join;
    const svg = await QRCode.toString(full, { type: 'svg', margin: 1, color: { dark: '#000', light: '#fff' } });
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ url: join, full, qr: svg }));
    return;
  }

  let file = url.pathname === '/' ? '/controller.html' : url.pathname === '/tv' ? '/tv.html' : url.pathname;
  file = path.normalize(path.join(PUBLIC, file));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403).end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
});

const rooms = new RoomManager();
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    rooms.handle(ws, msg);
  });
  ws.on('close', () => rooms.disconnect(ws));
});

// Drop dead connections (phones that went to sleep, etc.).
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 10000);

server.listen(PORT, () => {
  const ip = lanAddress();
  console.log('\n  Blob Brawl is running!\n');
  console.log(`  TV screen:   http://${ip}:${PORT}/tv   (open this on the TV, or cast it)`);
  console.log(`  Phones:      http://${ip}:${PORT}      (or scan the QR code on the TV)\n`);
  console.log('  Everyone must be on the same Wi-Fi as this computer.\n');
});

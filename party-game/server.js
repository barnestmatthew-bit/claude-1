// Optional local server for Couch Clash.
//
// You don't need this when playing from the hosted website (GitHub Pages).
// Run it to play from a computer on your Wi-Fi with no internet at all: it
// serves the game and runs its own PeerJS broker so devices can find each other.
//
//   npm start               -> http://<this-computer-ip>:3000
//   PORT=8080 npm start

import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { ExpressPeerServer } from 'peer';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(__dirname, 'public');
const BETA = path.join(__dirname, 'beta'); // work-in-progress copy, at /beta/
const PORT = Number(process.env.PORT) || 3000;

function lanAddress() {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) return a.address;
  }
  return 'localhost';
}

const app = express();
const server = http.createServer(app);

// Tells the pages to use this server's broker, and which address phones should open.
app.get(['/config.json', '/beta/config.json'], (req, res) => {
  const host = req.headers.host || '';
  const local = !host || /^(localhost|127\.|\[::1\])/.test(host);
  const sub = req.path.startsWith('/beta/') ? 'beta/' : '';
  const joinBase = (process.env.PUBLIC_URL
    ? process.env.PUBLIC_URL.replace(/\/?$/, '/')
    : local ? `http://${lanAddress()}:${PORT}/` : `${req.protocol}://${host}/`) + sub;
  res.set('Cache-Control', 'no-store').json({
    joinBase,
    peer: { host: req.hostname, port: PORT, path: '/peerjs', secure: req.protocol === 'https' },
  });
});
app.use('/peerjs', ExpressPeerServer(server, { path: '/' }));
app.get('/tv', (req, res) => res.redirect('/tv.html'));
const noCache = { etag: false, setHeaders: (res) => res.set('Cache-Control', 'no-store') };
app.use('/beta', express.static(BETA, noCache));
app.use(express.static(PUBLIC, noCache));

server.listen(PORT, () => {
  const ip = lanAddress();
  console.log('\n  Couch Clash is running!\n');
  console.log(`  TV screen:   http://${ip}:${PORT}/tv.html`);
  console.log(`  Phones:      http://${ip}:${PORT}   (or scan the QR code on the TV)\n`);
  console.log('  Everyone must be on the same Wi-Fi as this computer.\n');
});

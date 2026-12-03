// Meal planner server: serves the web app and a small JSON API.
//
//   npm start            → http://localhost:3000
//
// Settings come from environment variables or a .env file next to package.json
// (see .env.example).

import http from 'node:http';
import { readFile, writeFile, mkdir, mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir, networkInterfaces, hostname } from 'node:os';
import { existsSync, createReadStream } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as updates from './updates.js';

// The member's chosen layout and colours, kept on the account so a new device or sign-in keeps them.
const LOOK_LAYOUTS = ['tracker', 'signal', 'panel', 'poster', 'console', 'pass'];
const LOOK_COLORS = ['almanac', 'lichen', 'stroll', 'cinnabar'];
function readLook(raw) {
  try {
    const l = JSON.parse(raw || 'null');
    return l && LOOK_LAYOUTS.includes(l.layout) && LOOK_COLORS.includes(l.colors) ? { layout: l.layout, colors: l.colors } : null;
  } catch { return null; }
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (existsSync(path.join(ROOT, '.env'))) process.loadEnvFile(path.join(ROOT, '.env'));

const { RECIPES } = await import('../lib/recipes.js');
const { buildPlan, buildShoppingList, prepareRecipes } = await import('../lib/planner.js');
const stores = await import('./stores/index.js');
const pricebook = await import('./stores/pricebook.js');
const { parseReceipt } = await import('./stores/receipt.js');
const { parseSize } = await import('./stores/pricing.js');
const { INGREDIENTS } = await import('../lib/ingredients.js');
const { ocrAvailable, ocrImage } = await import('./recipe/ocr.js');
const tiktok = await import('./tiktok.js');
const shortcut = await import('./shortcut.js');
const QR = (await import('qrcode')).default;
const db = await import('./db.js');
const auth = await import('./auth.js');
const order = await import('./order.js');
const fill = await import('./fill.js');
const features = await import('./features.js');
const tables = await import('./tables.js');
const camera = await import('./camera.js');
const { normalisePerson } = await import('../lib/planner.js');
// The store chains behind the "More stores" switch (server/features.js).
const CHAIN_IDS = ['costco', 'harristeeter', 'aldi', 'foodlion'];
const { randomBytes } = await import('node:crypto');
const krogerStates = new Map(); // OAuth state -> { uid, at }, for connecting a member's Kroger account

const PORT = +process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0'; // all interfaces, so your phone can connect over Wi-Fi
const MAX_JSON = 2 * 1024 * 1024;
const MAX_VIDEO = 300 * 1024 * 1024;
const MAX_AUDIO = 40 * 1024 * 1024; // Recipe Ears: 5 minutes of 16 kHz mono WAV is under 10 MB

// ------------------------------------------------------------------ accounts bootstrap

// First start with accounts: the owner (admin) account is created and takes over the
// recipes and price book saved before accounts existed.
if (!db.users.admin()) {
  const owner = db.users.count() ? null : db.users.create({ name: process.env.OWNER_NAME || 'Me', email: process.env.OWNER_EMAIL || null, isAdmin: true });
  if (owner) {
    const moved = db.adoptLegacyFiles(owner.id);
    if (moved.length) console.log(`  Moved your saved ${moved.join(' and ')} into the owner account.`);
  }
}

// ------------------------------------------------------------------ recipes store

function allRecipes(userId) {
  // Built-ins plus this user's own. Fresh copies each time so computed fields never leak between requests.
  return prepareRecipes([...structuredClone(RECIPES), ...db.recipes.list(userId)]);
}

function validRecipe(r) {
  return r && typeof r.id === 'string' && typeof r.name === 'string' && Array.isArray(r.meals) &&
    Array.isArray(r.ingredients) && r.ingredients.every((i) => typeof i.g === 'number' && (i.id || i.name)) &&
    Array.isArray(r.steps);
}

// ------------------------------------------------------------------ http helpers

const TYPES = { '.mp4': 'video/mp4', '.jpg': 'image/jpeg', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}

/** MP4 / MOV files say "ftyp" at byte 4 (what TikTok's Save video and the Photos app share). */
const looksLikeVideo = (buf) => buf.toString('latin1', 4, 8) === 'ftyp';

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(Object.assign(new Error('Upload too large'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
async function readJson(req) {
  const buf = await readBody(req, MAX_JSON);
  try { return JSON.parse(buf.toString('utf8') || '{}'); } catch { throw Object.assign(new Error('Invalid JSON'), { status: 400 }); }
}

/** Big media (the tour video): streamed with Range support, which iPhones need to play video. */
async function serveMedia(req, res, urlPath) {
  const base = path.join(ROOT, 'public', 'media');
  const file = path.normalize(path.join(ROOT, 'public', urlPath));
  if (!file.startsWith(base + path.sep)) return send(res, 403, { error: 'Forbidden' });
  let size;
  try { size = (await stat(file)).size; } catch { return send(res, 404, { error: 'Not found' }); }
  const type = TYPES[path.extname(file)] || 'application/octet-stream';
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  const head = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=3600' };
  if (!m || (m[1] === '' && m[2] === '')) {
    res.writeHead(200, { ...head, 'Content-Length': size });
    if (req.method === 'HEAD') return res.end();
    return createReadStream(file).pipe(res);
  }
  let start = m[1] === '' ? size - +m[2] : +m[1];
  let end = m[1] === '' || m[2] === '' ? size - 1 : Math.min(+m[2], size - 1);
  if (start < 0) start = 0;
  if (start > end || start >= size) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
  res.writeHead(206, { ...head, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
  if (req.method === 'HEAD') return res.end();
  createReadStream(file, { start, end }).pipe(res);
}

async function serveStatic(res, urlPath) {
  const base = urlPath.startsWith('/lib/') ? ROOT : path.join(ROOT, 'public');
  const rel = urlPath === '/' ? '/index.html' : urlPath === '/pass' ? '/pass.html' : urlPath === '/dashboard' ? '/dashboard.html' : urlPath; // /pass: the Kitchen Pass redesign
  const file = path.normalize(path.join(base, rel));
  if (!file.startsWith(base + path.sep)) return send(res, 403, { error: 'Forbidden' });
  try {
    const data = await readFile(file);
    send(res, 200, data, TYPES[path.extname(file)] || 'application/octet-stream');
  } catch {
    send(res, 404, { error: 'Not found' });
  }
}

// ------------------------------------------------------------------ routes

// ------------------------------------------------------------------ phone access

/** Addresses your phone can use to reach this computer on the same Wi-Fi. */
function lanUrls() {
  const urls = [];
  for (const [name, addrs] of Object.entries(networkInterfaces())) {
    for (const a of addrs || []) {
      if (a.family !== 'IPv4' || a.internal) continue;
      if (/^(docker|br-|veth|utun|awdl|llw|bridge)/.test(name)) continue;
      urls.push(`http://${a.address}:${PORT}`);
    }
  }
  return urls;
}

function bonjourUrl() {
  const h = hostname().replace(/\.local$/, '');
  return process.platform === 'darwin' ? `http://${h}.local:${PORT}` : null;
}

async function handle(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const p = url.pathname;

  if (!auth.sameOrigin(req)) return send(res, 403, { error: 'Cross-site request blocked' });
  const publicFile = p === '/manifest.webmanifest' || p.startsWith('/icons/') || p.startsWith('/atlas/');
  if (publicFile) return serveStatic(res, p);
  // The tour video is public: iPhones load video through a separate media player that often doesn't send the
  // sign-in cookie (above all in the home-screen app), so a signed-in-only video never plays there.
  if (p.startsWith('/media/')) return serveMedia(req, res, p);
  if (await auth.handleAuth(req, res, url, { send, readBody })) return;

  // ---- iPhone shortcut (server/shortcut.js). The shortcut file itself (nothing private in it), for the iCloud link.
  if (p === '/shortcut/meal-planner.shortcut' && req.method === 'GET') {
    try {
      const file = await shortcut.signedShortcut(auth.publicOrigin(req));
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="Meal Planner.shortcut"', 'Cache-Control': 'no-store' });
      return res.end(file);
    } catch (e) {
      console.warn('[shortcut]', e.stderr || e.message);
      return send(res, 503, { error: 'Couldn’t build the shortcut on this server.' });
    }
  }
  // The shortcut drops the shared video here (it has no sign-in), and gets a one-time pickup page to open.
  if (p === '/api/shortcut/drop' && req.method === 'POST') {
    const home = auth.publicOrigin(req);
    if (auth.limited('drop:' + (req.socket.remoteAddress || ''), 30, 60 * 60e3)) return send(res, 200, { open: `${home}/?shortcut=busy#import` });
    const buf = await readBody(req, MAX_VIDEO);
    if (buf.length < 1000 || !looksLikeVideo(buf)) return send(res, 200, { open: `${home}/?shortcut=notvideo#import` });
    return send(res, 200, { open: `${home}/claim/${await shortcut.saveDrop(buf)}` });
  }

  const me = auth.currentUser(req, res);
  if (!me) {
    if (p.startsWith('/api/')) return send(res, 401, { error: 'Not signed in' });
    // A TikTok shared from the phone while this browser is signed out: keep it, and import it right after sign-in.
    // A TikTok link, or a video the iPhone shortcut dropped off, while this browser is signed out: pick it up after sign-in.
    if (p === '/share' || p.startsWith('/claim/')) auth.rememberReturn(req, res, p + url.search);
    res.writeHead(303, { Location: '/login' });
    return res.end();
  }
  const uid = me.id;
  // A shared Table: plan, recipes, prices and logs live under the head's id (tid); personal things stay under uid.
  const tb = tables.context(me);
  const tid = tb.tid;
  const may = (k) => tb.perms[k] === true;
  const noPerm = (what) => send(res, 403, { error: `${tb.headName} hasn't turned on ${what} for you at this Table.`, viewOnly: true });
  const chainsOn = features.on('chains', me);

  // Android share sheet / iPhone Shortcut: /share?url=… opens the app and imports it.
  // The iPhone shortcut's pickup page: the video it dropped off becomes this member's import.
  const claim = p.match(/^\/claim\/([\w-]{20,})$/);
  if (claim && req.method === 'GET') {
    const note = (why) => { res.writeHead(303, { Location: `/?shortcut=${why}#import` }); res.end(); };
    if (!features.on('shortcut', me)) return note('off');
    if (!may('recipes')) return note('noperm');
    if (tiktok.importsToday(uid) >= tiktok.IMPORTS_PER_DAY) return note('limit');
    const buf = await shortcut.takeDrop(claim[1]);
    if (!buf) return note('expired');
    const job = await tiktok.startImport({ userId: uid, videoBuffer: buf });
    db.activity.add(uid, 'tiktok_import');
    db.events.track(me, 'tiktok_import', { via: 'shortcut' });
    res.writeHead(303, { Location: `/?job=${job.id}` });
    return res.end();
  }

  if (p === '/share') {
    const shared = [url.searchParams.get('url'), url.searchParams.get('text'), url.searchParams.get('title')].filter(Boolean).join(' ');
    const link = shared.match(/https?:\/\/\S*tiktok\.com\S*/i)?.[0] || '';
    res.writeHead(303, { Location: '/?import=' + encodeURIComponent(link || shared) + '#import' });
    return res.end();
  }

  // Connect this member's own Kroger account so the list can go straight into their Kroger cart.
  if (p === '/auth/kroger' && req.method === 'GET') {
    if (!order.krogerOn()) return send(res, 503, { error: 'Kroger is not set up yet.' });
    const st = randomBytes(16).toString('base64url');
    krogerStates.set(st, { uid, at: Date.now() });
    for (const [k, v] of krogerStates) if (Date.now() - v.at > 10 * 60e3) krogerStates.delete(k);
    res.writeHead(303, { Location: order.krogerAuthUrl(`${auth.publicOrigin(req)}/auth/kroger/callback`, st) });
    return res.end();
  }
  if (p === '/auth/kroger/callback' && req.method === 'GET') {
    const saved = krogerStates.get(url.searchParams.get('state') || '');
    krogerStates.delete(url.searchParams.get('state') || '');
    let to = '/?kroger=failed#groceries';
    if (saved && saved.uid === uid && url.searchParams.get('code')) {
      try {
        db.storeLinks.set(uid, 'kroger', await order.krogerExchange(url.searchParams.get('code'), `${auth.publicOrigin(req)}/auth/kroger/callback`));
        db.activity.add(uid, 'kroger_linked');
        to = '/?kroger=linked#groceries';
      } catch (e) { console.warn('[kroger]', e.message); }
    }
    res.writeHead(303, { Location: to });
    return res.end();
  }

  if (!p.startsWith('/api/')) return serveStatic(res, p);

  if (p === '/api/phone' && req.method === 'GET') {
    const best = process.env.PUBLIC_URL || bonjourUrl() || lanUrls()[0] || `http://localhost:${PORT}`;
    return send(res, 200, { url: best, urls: [process.env.PUBLIC_URL, bonjourUrl(), ...lanUrls()].filter(Boolean), qr: await QR.toString(best, { type: 'svg', margin: 1 }), password: true });
  }


  // ---- account
  if (p === '/api/me' && req.method === 'GET') {
    if (!me.last_seen || Date.now() - me.last_seen > 10 * 60e3) db.users.update(uid, { last_seen: Date.now() });
    return send(res, 200, {
      id: me.id, name: me.name, email: me.email, isAdmin: !!me.is_admin, google: !!me.google_sub,
      importsLeft: Math.max(0, tiktok.IMPORTS_PER_DAY - tiktok.importsToday(uid)),
      signIn: { google: auth.googleOn(), email: auth.emailOn() },
      adsConsent: me.ads_consent === 1 ? true : me.ads_consent === 0 ? false : null,
      termsAccepted: me.terms_version === auth.TERMS_VERSION, termsVersion: auth.TERMS_VERSION,
      channel: process.env.CHANNEL || 'live',
      features: features.forUser(me),
      table: tables.describe(me, tb),
      look: readLook(me.look),
      updates: updates.pendingFor(me),
      intro: updates.introSrc(),
    });
  }
  // Terms of use (with the health disclaimer), accepted once per version. The offers switch (on by default) rides along.
  if (p === '/api/terms' && req.method === 'POST') {
    let { accept, ads } = await readJson(req);
    if (accept !== true) return send(res, 400, { error: 'Accept the Terms to continue.' });
    db.users.update(uid, { terms_version: auth.TERMS_VERSION, terms_at: Date.now() });
    // Offers default to on for new members (they can switch it off in the account menu);
    // with no choice sent, an earlier answer is kept, and Global Privacy Control (Sec-GPC: 1) starts it off.
    if (typeof ads !== 'boolean' && me.ads_consent == null) ads = req.headers['sec-gpc'] !== '1';
    if (typeof ads === 'boolean') {
      db.users.update(uid, { ads_consent: ads ? 1 : 0, ads_consent_at: Date.now() });
      if (!ads) db.events.clear(uid);
    }
    db.activity.add(uid, 'terms_accepted');
    return send(res, 200, { ok: true, adsConsent: db.users.get(uid).ads_consent === 1 });
  }
  // Add an email to this account (so it can sign in on other devices). Sends a link to prove the address.
  if (p === '/api/me/email' && req.method === 'POST') {
    if (!auth.emailOn()) return send(res, 503, { error: 'Email sign-in is not turned on yet. Ask the app owner.' });
    const email = String((await readJson(req)).email || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return send(res, 400, { error: 'Enter a valid email' });
    if (auth.limited('addemail:' + uid, 5, 60 * 60e3)) return send(res, 429, { error: 'Too many emails. Try again in an hour.' });
    const taken = db.users.byEmail(email);
    if (taken && taken.id !== uid) return send(res, 409, { error: 'That email is already used by another account.' });
    await auth.sendAddEmailLink(req, me, email);
    return send(res, 200, { ok: true, email });
  }
  // ---- privacy: consent, download, delete
  if (p === '/api/consent' && req.method === 'POST') {
    const { ads } = await readJson(req);
    db.users.update(uid, { ads_consent: ads ? 1 : 0, ads_consent_at: Date.now() });
    if (!ads) db.events.clear(uid); // saying no also erases anything recorded before
    return send(res, 200, { ok: true });
  }
  if (p === '/api/me/export' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Disposition': 'attachment; filename="my-meal-planner-data.json"', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify(db.exportUser(uid), null, 2));
  }
  if (p === '/api/me' && req.method === 'DELETE') {
    if (me.is_admin) return send(res, 400, { error: 'The owner account cannot delete itself.' });
    const { confirm } = await readJson(req);
    if (confirm !== 'DELETE') return send(res, 400, { error: 'Type DELETE to confirm.' });
    db.users.remove(uid); // cascades: sessions, plan, recipes, prices, imports, events
    return send(res, 200, { ok: true });
  }
  if (p === '/api/me' && req.method === 'PATCH') {
    const { name, look } = await readJson(req);
    if (typeof name === 'string' && name.trim()) db.users.update(uid, { name: name.trim().slice(0, 60) });
    if (look && typeof look === 'object') {
      const l = readLook(JSON.stringify(look));
      if (!l) return send(res, 400, { error: 'Unknown layout or colours' });
      db.users.update(uid, { look: JSON.stringify(l) });
    }
    return send(res, 200, { ok: true });
  }
  // Everything the browser keeps (targets, budget, plan, list…), so it follows you between devices.
  if (p === '/api/state' && req.method === 'GET') return send(res, 200, db.state.get(tid));
  if (p === '/api/state' && req.method === 'PUT') {
    if (!may('plan')) return noPerm('changing the week');
    const { state } = await readJson(req);
    if (!state || typeof state !== 'object') return send(res, 400, { error: 'state required' });
    return send(res, 200, { updatedAt: db.state.put(tid, state) });
  }

  // ---- shared Tables (server/tables.js)
  if (p === '/api/table' && req.method === 'GET') return send(res, 200, tables.describe(me, tb));
  if (p === '/api/table/invite' && req.method === 'POST') {
    if (!features.on('tables', me)) return send(res, 403, { error: 'Shared Tables are not turned on yet.' });
    if (!tb.isHead) return send(res, 403, { error: `Only ${tb.headName} can invite people to this Table.` });
    if (auth.limited('invite:' + uid, 20, 864e5)) return send(res, 429, { error: 'That is a lot of invites for one day. Try again tomorrow.' });
    const { role } = await readJson(req);
    if (!tables.isRole(role)) return send(res, 400, { error: 'Pick partner or view only.' });
    const code = db.invites.create({ createdBy: uid, note: `Table: ${tables.ROLES[role].label}`, maxUses: 1, days: 14, tableId: uid, tableRole: role });
    db.activity.add(uid, 'table_invite');
    return send(res, 200, { url: `${auth.publicOrigin(req)}/join/${code}`, days: 14, role });
  }
  const tm = p.match(/^\/api\/table\/members\/([\w-]{36})$/);
  if (tm && req.method === 'PATCH') {
    if (!tb.isHead) return send(res, 403, { error: 'Only the head of the Table can change this.' });
    const body = await readJson(req);
    const cur = db.tables.membership(tm[1]);
    if (!cur || cur.table_id !== uid) return send(res, 404, { error: 'Not at your Table' });
    const role = tables.isRole(body.role) ? body.role : cur.role;
    const perms = body.role && body.role !== cur.role && !body.perms ? tables.ROLES[role].perms : tables.cleanPerms({ ...cur.perms, ...(body.perms || {}) }, role);
    const person = body.person === undefined ? undefined : body.person ? String(body.person).slice(0, 60) : null;
    db.tables.update(tm[1], uid, { role, perms, person });
    return send(res, 200, tables.describe(me));
  }
  if (tm && req.method === 'DELETE') {
    // The head removes someone, or a member leaves.
    const cur = db.tables.membership(tm[1]);
    if (!cur || !(cur.table_id === uid || tm[1] === uid)) return send(res, 404, { error: 'Not at your Table' });
    db.tables.leave(tm[1]);
    db.activity.add(uid, tm[1] === uid ? 'table_left' : 'table_removed');
    return send(res, 200, { ok: true });
  }

  // ---- owner dashboard: Experimental (feature switches)
  if (p === '/api/admin/features' && req.method === 'GET') {
    if (!me.is_admin) return send(res, 403, { error: 'Owner only' });
    const origin = auth.publicOrigin(req);
    const channel = process.env.CHANNEL || 'live';
    const stagingUrl = process.env.STAGING_URL || (channel === 'staging' ? origin : origin.replace(/(:\d+)?$/, ':8443'));
    return send(res, 200, { features: features.list(), modes: features.MODES, channel, stagingUrl, liveUrl: process.env.LIVE_URL || origin.replace(/:\d+$/, '') });
  }
  if (p === '/api/admin/features' && req.method === 'PUT') {
    if (!me.is_admin) return send(res, 403, { error: 'Owner only' });
    const { id, mode } = await readJson(req);
    if (!features.set(id, mode)) return send(res, 400, { error: 'Unknown feature or setting' });
    db.activity.add(uid, 'feature_' + mode);
    return send(res, 200, { features: features.list() });
  }
  // ---- "What's new" videos (server/updates.js): the owner approves, earlier members see it once
  if (p === '/api/admin/updates' && req.method === 'GET') {
    if (!me.is_admin) return send(res, 403, { error: 'Owner only' });
    return send(res, 200, { updates: updates.list() });
  }
  if (p === '/api/admin/updates' && req.method === 'PUT') {
    if (!me.is_admin) return send(res, 403, { error: 'Owner only' });
    const { id, approved } = await readJson(req);
    if (!updates.approve(id, !!approved)) return send(res, 400, { error: 'Unknown video' });
    db.activity.add(uid, approved ? 'update_approved' : 'update_withdrawn');
    return send(res, 200, { updates: updates.list() });
  }
  if (p === '/api/updates/seen' && req.method === 'POST') {
    const { id } = await readJson(req);
    if (!updates.markSeen(me, id)) return send(res, 400, { error: 'Unknown video' });
    return send(res, 200, { ok: true });
  }
  // One-time link that signs this account in on another phone or computer.
  if (p === '/api/signin-link' && req.method === 'POST') {
    return send(res, 200, { url: `${auth.publicOrigin(req)}/auth/link?t=${db.loginTokens.forUser(uid, 30)}`, minutes: 30 });
  }
  // Invite links: any member can invite (INVITES=admin limits it to the owner).
  if (p === '/api/invites' && req.method === 'POST') {
    if (process.env.INVITES === 'admin' && !me.is_admin) return send(res, 403, { error: 'Only the owner can invite people.' });
    if (auth.limited('invite:' + uid, 20, 864e5)) return send(res, 429, { error: 'That is a lot of invites for one day. Try again tomorrow.' });
    const { note = '', maxUses = 1 } = await readJson(req);
    const code = db.invites.create({ createdBy: uid, note, maxUses, days: 14 });
    return send(res, 200, { url: `${auth.publicOrigin(req)}/join/${code}`, days: 14, maxUses });
  }
  if (p === '/api/invites' && req.method === 'GET') return send(res, 200, db.invites.list(uid));
  const inv = p.match(/^\/api\/invites\/([a-f0-9]{64})$/);
  if (inv && req.method === 'DELETE') { db.invites.revoke(inv[1], uid); return send(res, 200, { ok: true }); }
  if (p === '/api/users' && req.method === 'GET') {
    if (!me.is_admin) return send(res, 403, { error: 'Owner only' });
    return send(res, 200, db.users.list());
  }
  const usr = p.match(/^\/api\/users\/([\w-]{36})$/);
  if (usr && req.method === 'DELETE') {
    if (!me.is_admin || usr[1] === uid) return send(res, 403, { error: 'Not allowed' });
    db.users.remove(usr[1]);
    return send(res, 200, { ok: true });
  }

  if (p === '/api/config' && req.method === 'GET') {
    const engine = await tiktok.pickEngine();
    return send(res, 200, { engine: engine.label, engineName: engine.name, ocr: await ocrAvailable(), providers: stores.providerList().filter((x) => chainsOn || !CHAIN_IDS.includes(x.id)) });
  }

  if (p === '/api/recipes' && req.method === 'GET') return send(res, 200, allRecipes(tid));

  if (p === '/api/recipes' && req.method === 'POST') {
    if (!may('recipes')) return noPerm('adding recipes');
    const { recipe } = await readJson(req);
    if (!validRecipe(recipe)) return send(res, 400, { error: 'Invalid recipe' });
    delete recipe.nutrition;
    db.recipes.put(tid, recipe);
    db.activity.add(uid, 'recipe_saved');
    db.events.track(me, 'recipe_saved', { name: recipe.name, meals: recipe.meals, tags: recipe.tags, source: recipe.source?.url ? 'tiktok' : 'manual', creator: recipe.source?.author });
    return send(res, 200, { ok: true });
  }

  const del = p.match(/^\/api\/recipes\/([\w-]+)$/);
  if (del && req.method === 'DELETE') {
    if (!may('recipes')) return noPerm('changing recipes');
    db.recipes.remove(tid, del[1]);
    return send(res, 200, { ok: true });
  }

  if (p === '/api/plan' && req.method === 'POST') {
    const body = await readJson(req);
    if (!Array.isArray(body.people) || !body.people.length) return send(res, 400, { error: 'people required' });
    const plan = buildPlan({ ...body, recipes: allRecipes(tid) });
    plan.builtAt = Date.now();
    db.activity.add(uid, 'plan_built');
    const pr = body.prefs || {};
    db.events.track(me, 'plan_built', { budget: body.budget, days: body.days, meals: body.meals, vegetarian: !!pr.vegetarian, people: body.people.length,
      strict: !!pr.strict, variety: plan.options.variety, diet: plan.options.diet, include: pr.include?.length || 0, exclude: pr.exclude?.length || 0, picked: pr.recipes?.length || 0 });
    return send(res, 200, plan);
  }

  if (p === '/api/stores' && req.method === 'GET') {
    const provider = stores.PROVIDERS[url.searchParams.get('provider')];
    if (!provider) return send(res, 400, { error: 'Unknown store chain' });
    if (!provider.available()) return send(res, 503, { error: provider.unavailableReason || `${provider.label} is turned off.` });
    const zip = url.searchParams.get('zip');
    const lat = url.searchParams.get('lat');
    const lon = url.searchParams.get('lon');
    const needsPlace = provider.live ? provider.live() : true; // receipt-priced chains don't need a location
    if (!chainsOn && CHAIN_IDS.includes(provider.id)) return send(res, 404, { error: 'Unknown store' });
    if (needsPlace && !(zip && /^\d{5}$/.test(zip)) && !(lat && lon)) return send(res, 400, { error: 'Enter a 5-digit ZIP code' });
    try { return send(res, 200, await provider.findStores({ zip, lat, lon })); } catch (e) { return send(res, 502, { error: e.message }); }
  }

  if (p === '/api/shopping-list' && req.method === 'POST') {
    const { plan, store, mode } = await readJson(req);
    if (!plan?.days) return send(res, 400, { error: 'plan required' });
    const list = buildShoppingList(plan, allRecipes(tid), plan.people);
    db.activity.add(uid, store?.provider ? 'list_priced' : 'list_built');
    if (!store?.provider) return send(res, 200, { ...list, source: 'estimate' });
    db.events.track(me, 'store_used', { chain: store.provider, store: store.name, zip3: String(store.zip || '').slice(0, 3) || undefined });
    if (!chainsOn && CHAIN_IDS.includes(store.provider)) return send(res, 400, { error: 'Unknown store' });
    const priced = await stores.priceAtStore(list, store, mode, tid);
    // Remember store and your own prices over time, so price changes can be shown.
    const key = pricebook.storeKey(store.provider, store.id, store.name);
    for (const it of priced.items || []) if (it.priceSource !== 'estimate' && it.unitPrice > 0) db.priceHistory.record(tid, key, store.name, it.key, it.name, it.unitPrice, it.priceSource);
    return send(res, 200, priced);
  }

  if (p === '/api/compare' && req.method === 'POST') {
    const { plan, zip, lat, lon, mode } = await readJson(req);
    if (!plan?.days) return send(res, 400, { error: 'plan required' });
    const list = buildShoppingList(plan, allRecipes(tid), plan.people);
    db.activity.add(uid, 'stores_compared');
    return send(res, 200, { estimate: list.total, stores: await stores.compareStores(list, { zip, lat, lon, mode, skip: chainsOn ? [] : CHAIN_IDS }, tid) });
  }

  if (p === '/api/pricebook' && req.method === 'GET') return send(res, 200, await pricebook.load(tid));

  if (p === '/api/pricebook' && req.method === 'POST') {
    if (!may('plan')) return noPerm('changing prices');
    const { store, entries } = await readJson(req);
    if (!store || !Array.isArray(entries)) return send(res, 400, { error: 'store and entries required' });
    const key = pricebook.storeKey(store.provider, store.id, store.name);
    const withGrams = entries.map((e) => ({ ...e, grams: +e.grams > 0 ? +e.grams : parseSize(e.label, INGREDIENTS[e.key]?.each) }));
    for (const e of withGrams) db.priceHistory.record(tid, key, store.name, e.key, INGREDIENTS[e.key]?.name, e.price, e.source || 'manual');
    db.activity.add(uid, entries.some((e) => e.source === 'receipt') ? 'receipt_saved' : 'price_saved');
    return send(res, 200, { storeKey: key, store: await pricebook.setPrices(tid, key, store.name || 'My prices', withGrams) });
  }

  if (p === '/api/pricebook' && req.method === 'DELETE') {
    if (!may('plan')) return noPerm('changing prices');
    const key = url.searchParams.get('store');
    const item = url.searchParams.get('item');
    if (!key) return send(res, 400, { error: 'store required' });
    if (item) await pricebook.removePrice(tid, key, item); else await pricebook.removeStore(tid, key);
    return send(res, 200, { ok: true });
  }

  if (p === '/api/receipt' && req.method === 'POST') {
    if (!(await ocrAvailable())) return send(res, 503, { error: 'Receipt scanning needs Tesseract OCR installed (see README).' });
    if (auth.limited('receipt:' + uid, 30, 864e5)) return send(res, 429, { error: 'Receipt limit reached for today.' });
    const buf = await readBody(req, 25 * 1024 * 1024);
    const dir = await mkdtemp(path.join(tmpdir(), 'mealplan-rcpt-'));
    try {
      const file = path.join(dir, 'receipt.img');
      await writeFile(file, buf);
      const text = await ocrImage(file, 4);
      return send(res, 200, { lines: parseReceipt(text), rawText: text });
    } finally {
      rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  }

  if ((p === '/api/tiktok' || p === '/api/tiktok/upload' || p === '/api/tiktok/audio' || p === '/api/remix/create') && req.method === 'POST' && !may('recipes')) return noPerm('adding recipes');

  // ---- iPhone shortcut: setup info for the Phone sheet, and the pickup page the shortcut opens
  if (p === '/api/shortcut' && req.method === 'GET') {
    if (!features.on('shortcut', me)) return send(res, 403, { error: 'The iPhone shortcut is not switched on for you yet.' });
    return send(res, 200, { link: process.env.SHORTCUT_LINK || null, file: '/shortcut/meal-planner.shortcut', owner: !!me.is_admin });
  }
  // The owner saves the shortcut's iCloud link (made once in the Shortcuts app: Share → Copy iCloud Link).
  if (p === '/api/admin/shortcut-link' && req.method === 'PUT') {
    if (!me.is_admin) return send(res, 403, { error: 'Only the owner can do that.' });
    const { link = '' } = await readJson(req);
    if (link && !/^https:\/\/www\.icloud\.com\/shortcuts\/[0-9a-f]{32}\/?$/i.test(String(link).trim())) return send(res, 400, { error: 'That doesn’t look like an iCloud shortcut link (https://www.icloud.com/shortcuts/…).' });
    db.settings.set('SHORTCUT_LINK', String(link).trim());
    return send(res, 200, { link: process.env.SHORTCUT_LINK || null });
  }

  if (p === '/api/tiktok' && req.method === 'POST') {
    const { url: videoUrl, text } = await readJson(req);
    if (!videoUrl && !text) return send(res, 400, { error: 'Paste a TikTok link or the caption text' });
    if (videoUrl && !tiktok.isTikTokUrl(videoUrl)) return send(res, 400, { error: 'That does not look like a TikTok link.' });
    if (tiktok.importsToday(uid) >= tiktok.IMPORTS_PER_DAY) return send(res, 429, { error: `You've used today's ${tiktok.IMPORTS_PER_DAY} imports. Try again tomorrow.` });
    const job = await tiktok.startImport({ userId: uid, url: videoUrl || null, extraText: text || null });
    db.activity.add(uid, 'tiktok_import');
    db.events.track(me, 'tiktok_import', { via: videoUrl ? 'link' : 'text' });
    return send(res, 202, { id: job.id });
  }

  if (p === '/api/tiktok/upload' && req.method === 'POST') {
    if (tiktok.importsToday(uid) >= tiktok.IMPORTS_PER_DAY) return send(res, 429, { error: `You've used today's ${tiktok.IMPORTS_PER_DAY} imports. Try again tomorrow.` });
    const buf = await readBody(req, MAX_VIDEO);
    if (buf.length < 1000) return send(res, 400, { error: 'Empty upload' });
    const job = await tiktok.startImport({ userId: uid, videoBuffer: buf, extraText: url.searchParams.get('text') || null });
    db.activity.add(uid, 'tiktok_import');
    return send(res, 202, { id: job.id });
  }

  // Recipe Ears (Chrome extension, extension/): the sound of a TikTok tab it heard, as a 16 kHz WAV, plus the link
  // and caption from the page. Nothing is downloaded from TikTok; the link is only the recipe's credit.
  if (p === '/api/tiktok/audio' && req.method === 'POST') {
    if (!features.on('ears', me)) return send(res, 403, { error: 'Recipe Ears is not switched on for you yet.' });
    const credit = url.searchParams.get('url') || '';
    if (!tiktok.isTikTokUrl(credit)) return send(res, 400, { error: 'Recipe Ears only listens to TikTok videos.' });
    if (tiktok.importsToday(uid) >= tiktok.IMPORTS_PER_DAY) return send(res, 429, { error: `You've used today's ${tiktok.IMPORTS_PER_DAY} imports. Try again tomorrow.` });
    const buf = await readBody(req, MAX_AUDIO);
    if (buf.length < 1000 || buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WAVE') return send(res, 400, { error: 'That sound clip was empty or not a WAV file.' });
    const author = (url.searchParams.get('author') || '').replace(/^@/, '').slice(0, 60) || null;
    const job = await tiktok.startImport({ userId: uid, audioBuffer: buf, creditUrl: credit, creditAuthor: author, extraText: (url.searchParams.get('text') || '').slice(0, 3000) || null });
    db.activity.add(uid, 'tiktok_import');
    db.events.track(me, 'tiktok_import', { via: 'ears' });
    return send(res, 202, { id: job.id });
  }

  // Remix: invent a new recipe from what's in the kitchen. Polled like an import.
  if (p === '/api/remix/create' && req.method === 'POST') {
    if (tiktok.importsToday(uid) >= tiktok.IMPORTS_PER_DAY) return send(res, 429, { error: `You've used today's ${tiktok.IMPORTS_PER_DAY} imports and creations. Try again tomorrow.` });
    const { meal, items, pantry = [], people = 2, vegetarian = false, mealKcal = 0 } = await readJson(req);
    if (!['breakfast', 'lunch', 'dinner', 'snack'].includes(meal)) return send(res, 400, { error: 'Unknown meal' });
    const clean = (Array.isArray(items) ? items : []).slice(0, 40).map((i) => ({
      id: typeof i.id === 'string' && INGREDIENTS[i.id] ? i.id : null,
      name: String(i.name || '').slice(0, 60),
      grams: i.grams == null ? null : Math.max(0, Math.round(+i.grams || 0)),
    })).filter((i) => i.name);
    if (clean.length < 2) return send(res, 400, { error: "There isn't enough left in the kitchen to create something new." });
    const staples = (Array.isArray(pantry) ? pantry : []).slice(0, 20).map((n) => {
      const id = Object.keys(INGREDIENTS).find((k) => INGREDIENTS[k].name === n) || null;
      return { id, name: String(n).slice(0, 60) };
    });
    // Don't hand back the same book dish as the last couple of creations for this meal.
    const avoid = db.recipes.list(tid).filter((r) => r.source?.bookDish && r.meals?.includes(meal)).slice(-2).map((r) => r.source.bookDish);
    const job = tiktok.startInvent({ userId: uid, meal, items: clean, pantry: staples, people: Math.max(1, Math.min(8, +people || 2)), vegetarian: !!vegetarian, mealKcal: Math.max(0, Math.min(3000, +mealKcal || 0)), avoid });
    db.events.track(me, 'remix_create', { meal });
    db.activity.add(uid, 'remix_create');
    return send(res, 202, { id: job.id });
  }

  // ---- ordering: send the list to Instacart, a Walmart cart, or the member's Kroger cart
  if (p === '/api/order/options' && req.method === 'GET') {
    return send(res, 200, { instacart: order.instacartOn(), walmart: true, kroger: { configured: order.krogerOn(), linked: !!db.storeLinks.get(uid, 'kroger') },
      fill: chainsOn && features.on('fill', me) ? Object.keys(fill.FILL_SITES) : [], chains: chainsOn, canOrder: may('order'), orderTerms: { accepted: me.order_terms_version === auth.ORDER_TERMS_VERSION, version: auth.ORDER_TERMS_VERSION, html: me.order_terms_version === auth.ORDER_TERMS_VERSION ? null : auth.orderTermsBody() } });
  }
  // The ordering & cart filler terms: accepted once per version, before any ordering feature is used.
  if (p === '/api/terms/ordering' && req.method === 'POST') {
    if ((await readJson(req)).accept !== true) return send(res, 400, { error: 'Accept the ordering terms to continue.' });
    db.users.update(uid, { order_terms_version: auth.ORDER_TERMS_VERSION, order_terms_at: Date.now() });
    db.activity.add(uid, 'order_terms_accepted');
    return send(res, 200, { ok: true, version: auth.ORDER_TERMS_VERSION });
  }
  if ((p.startsWith('/api/order/') || p === '/api/fill') && req.method === 'POST' && !may('order')) return noPerm('ordering groceries');
  if ((p.startsWith('/api/order/') || p === '/api/fill') && req.method === 'POST' && me.order_terms_version !== auth.ORDER_TERMS_VERSION) {
    return send(res, 428, { error: 'Accept the ordering terms first.', orderTerms: true });
  }
  if (p.startsWith('/api/order/') && req.method === 'POST') {
    if (auth.limited('order:' + uid, 30, 60 * 60e3)) return send(res, 429, { error: 'Too many orders in an hour. Try again later.' });
    const body = await readJson(req);
    const items = order.toBuy(body.items, body.have);
    const service = p.slice('/api/order/'.length);
    db.activity.add(uid, 'order_' + service);
    db.events.track(me, 'order_sent', { service, items: items.length });
    if (service === 'instacart') {
      const url2 = await order.instacartLink(items, { title: String(body.title || 'This week\'s groceries'), linkback: auth.publicOrigin(req) + '/#groceries' });
      return send(res, 200, { url: url2, items: items.length });
    }
    if (service === 'walmart') {
      const r = order.walmartCartUrl(items);
      if (!r.url) return send(res, 400, { error: 'None of these items have Walmart product links yet. Price the list at Walmart first.' });
      return send(res, 200, r);
    }
    if (service === 'kroger') {
      if (!order.krogerOn()) return send(res, 503, { error: 'Kroger is not set up yet.' });
      let link = db.storeLinks.get(uid, 'kroger');
      if (!link) return send(res, 409, { error: 'Connect your Kroger account first.', connect: '/auth/kroger' });
      const { items: cart, skipped } = order.krogerCartItems(items, body.modality);
      if (!cart.length) return send(res, 400, { error: 'None of these items have Kroger products yet. Price the list at a Kroger-family store first.' });
      const fresh = async () => { const t = await order.krogerRefresh(link.refresh_token); db.storeLinks.set(uid, 'kroger', t); return t.access; };
      let token = link.expires_at > Date.now() + 60e3 ? link.access_token : null;
      try {
        if (!token) token = await fresh();
        try { await order.krogerAddToCart(token, cart); } catch (e) { if (!e.expired) throw e; await order.krogerAddToCart(await fresh(), cart); }
      } catch (e) {
        if (e.expired || /sign-in failed/.test(e.message)) { db.storeLinks.remove(uid, 'kroger'); return send(res, 409, { error: 'Your Kroger connection expired. Connect it again.', connect: '/auth/kroger' }); }
        throw e;
      }
      // Same Kroger account and cart, shown on the store's own site.
      const ht = body.banner === 'harristeeter';
      return send(res, 200, { added: cart.length, skipped, modality: cart[0].modality, store: ht ? 'Harris Teeter' : 'Kroger', url: ht ? 'https://www.harristeeter.com/cart' : 'https://www.kroger.com/cart' });
    }
    return send(res, 404, { error: 'Unknown store' });
  }
  if (p === '/api/fill' && req.method === 'POST') {
    if (auth.limited('fill:' + uid, 40, 60 * 60e3)) return send(res, 429, { error: 'Too many in an hour. Try again later.' });
    const { site, items } = await readJson(req);
    if (!fill.isFillSite(site) || !chainsOn || !features.on('fill', me)) return send(res, 400, { error: 'That store can’t be filled automatically yet.' });
    db.activity.add(uid, 'fill_' + site);
    db.events.track(me, 'order_sent', { service: 'fill-' + site, items: Math.max(0, Math.min(200, +items || 0)) });
    return send(res, 200, { ok: true });
  }
  if (p === '/api/order/kroger' && req.method === 'DELETE') { db.storeLinks.remove(uid, 'kroger'); return send(res, 200, { ok: true }); }

  // ---- camera: barcodes, meal photos, menus (server/camera.js), behind the "camera" switch
  if (p.startsWith('/api/camera/')) {
    if (!features.on('camera', me)) return send(res, 403, { error: 'The camera features are not turned on yet.' });
    const bc = p.match(/^\/api\/camera\/barcode\/(\d{8,14})$/);
    if (bc && req.method === 'GET') {
      if (auth.limited('barcode:' + uid, 120, 60 * 60e3)) return send(res, 429, { error: 'Lots of scans in an hour. Try again in a bit.' });
      db.activity.add(uid, 'barcode_scanned');
      return send(res, 200, await camera.lookupBarcode(bc[1]));
    }
    // Photos come as the raw image body; the browser shrinks them first. Never stored.
    if (p === '/api/camera/meal' && req.method === 'POST') {
      if (auth.limited('photo:' + uid, 40, 864e5)) return send(res, 429, { error: 'That is a lot of photos for one day. Try again tomorrow.' });
      const img = await readBody(req, 8 * 1024 * 1024);
      if (img.length < 2000) return send(res, 400, { error: 'That photo did not come through.' });
      const job = await camera.startMealPhoto(uid, img);
      db.activity.add(uid, 'meal_photo');
      return send(res, 202, { id: job.id });
    }
    if (p === '/api/camera/menu' && req.method === 'POST') {
      if (auth.limited('photo:' + uid, 40, 864e5)) return send(res, 429, { error: 'That is a lot of photos for one day. Try again tomorrow.' });
      const isImage = /^image\//.test(req.headers['content-type'] || '');
      const body = isImage ? null : await readJson(req);
      const image = isImage ? await readBody(req, 8 * 1024 * 1024) : null;
      // What's left of the day for this person: their target minus what's logged today.
      const q = isImage ? Object.fromEntries(url.searchParams) : body;
      const day = /^\d{4}-\d\d-\d\d$/.test(q.day || '') ? q.day : new Date().toISOString().slice(0, 10);
      const people = (db.state.get(tid).state?.people || []).map(normalisePerson);
      const who = people.find((x) => x.name === q.person) || people[0] || normalisePerson({});
      const eaten = db.foodLog.range(tid, day, day).filter((m) => m.person === who.name && m.status !== 'skipped').reduce((t, m) => ({ kcal: t.kcal + (m.kcal || 0), p: t.p + (m.p || 0) }), { kcal: 0, p: 0 });
      const left = Math.max(0, who.kcal - eaten.kcal);
      const target = Math.min(left || who.kcal * 0.35, who.kcal * 0.45); // one meal: what's left, at most a big dinner's share
      const job = await camera.startMenu(uid, { image, text: body?.text, target, protein: Math.max(0, who.p - eaten.p), vegetarian: q.vegetarian === true || q.vegetarian === '1' });
      db.activity.add(uid, 'menu_scanned');
      return send(res, 202, { id: job.id, person: who.name, kcalLeft: Math.round(left), target: Math.round(target) });
    }
    const cj = p.match(/^\/api\/camera\/job\/([\w-]{36})$/);
    if (cj && req.method === 'GET') { const j = camera.getJob(cj[1], uid); return j ? send(res, 200, j) : send(res, 404, { error: 'Unknown job' }); }
    if (p === '/api/camera/status' && req.method === 'GET') return send(res, 200, { vision: await camera.visionModel(), ocr: await ocrAvailable() });
    return send(res, 404, { error: 'Not found' });
  }

  // ---- progress tracking (your own data only)
  if (p === '/api/log' && req.method === 'GET') {
    const day = (d) => (/^\d{4}-\d\d-\d\d$/.test(d || '') ? d : null);
    const to = day(url.searchParams.get('to')) || new Date().toISOString().slice(0, 10);
    const from = day(url.searchParams.get('from')) || new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
    return send(res, 200, { meals: db.foodLog.range(tid, from, to), weights: db.weights.all(tid), spending: db.spending.all(tid), priceChanges: db.priceHistory.changes(tid) });
  }
  if (p === '/api/log/meal' && req.method === 'PUT') {
    const body = await readJson(req);
    const list = Array.isArray(body.entries) ? body.entries.slice(0, 40) : [body];
    // Without "log for everyone", a Table member logs only for the person they are in the plan.
    if (!may('logAll') && list.some((e) => !tb.person || e?.person !== tb.person)) return send(res, 403, { error: tb.person ? `You can log meals for ${tb.person} only.` : `Ask ${tb.headName} to pick who you are in the plan first.`, viewOnly: true });
    for (const e of list) db.foodLog.set(tid, e);
    db.activity.add(uid, 'meal_logged');
    return send(res, 200, { ok: true });
  }
  if (p === '/api/log/weight' && req.method === 'PUT') {
    const w = await readJson(req);
    if (!may('logAll') && (!tb.person || w?.person !== tb.person)) return send(res, 403, { error: tb.person ? `You can log weight for ${tb.person} only.` : `Ask ${tb.headName} to pick who you are in the plan first.`, viewOnly: true });
    db.weights.set(tid, w);
    db.activity.add(uid, 'weight_logged');
    return send(res, 200, { ok: true });
  }
  if (p === '/api/log/spend' && req.method === 'PUT') {
    if (!may('plan')) return noPerm('logging spending');
    db.spending.set(tid, await readJson(req));
    db.activity.add(uid, 'spend_logged');
    return send(res, 200, { ok: true });
  }
  if (p === '/api/admin/stats' && req.method === 'GET') {
    if (!me.is_admin) return send(res, 403, { error: 'Owner only' });
    return send(res, 200, db.adminStats({ weeks: Math.max(4, Math.min(52, +url.searchParams.get('weeks') || 12)) }));
  }

  const job = p.match(/^\/api\/tiktok\/([\w-]+)$/);
  if (job && req.method === 'GET') {
    const j = tiktok.getJob(job[1], uid);
    return j ? send(res, 200, j) : send(res, 404, { error: 'Unknown job' });
  }

  send(res, 404, { error: 'Not found' });
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((e) => {
    console.error(e);
    if (!res.headersSent) send(res, e.status || 500, { error: e.message });
  });
});

// Nightly-ish housekeeping: one database backup per day (kept 14 days), expired sessions removed.
function housekeeping() {
  try { db.backup(); db.sessions.prune(); } catch (e) { console.error('[backup]', e.message); }
}
housekeeping();
setInterval(housekeeping, 60 * 60 * 1000).unref();

server.listen(PORT, HOST, async () => {
  console.log(`\n  Meal planner running at http://localhost:${PORT}`);
  const urls = [bonjourUrl(), ...lanUrls()].filter(Boolean);
  if (HOST === '0.0.0.0' && urls.length) {
    console.log('\n  📱 On your phone (same Wi-Fi), open:');
    for (const u of urls) console.log(`     ${u}`);
    console.log('\n' + (await QR.toString(urls[0], { type: 'terminal', small: true })).replace(/^/gm, '     '));
  }
  const owner = db.users.admin();
  const origin = process.env.PUBLIC_URL || urls[0] || `http://localhost:${PORT}`;
  console.log(`\n  Accounts: ${db.users.count()} · sign-in: invite links${auth.googleOn() ? ', Google' : ''}${auth.emailOn() ? ', email' : ''}${auth.passwordOn() ? ', owner password' : ''} · set up email/Google at ${origin}/setup`);
  if (owner) console.log(`  Owner one-time sign-in link (30 min): ${origin}/auth/link?t=${db.loginTokens.forUser(owner.id, 30)}`);
  console.log(`  Recipe engine: ${(await tiktok.pickEngine()).label}`);
  console.log(`  On-screen text / receipts (OCR): ${(await ocrAvailable()) ? 'on' : 'off (install Tesseract)'}`);
  console.log(`  Stores: ${stores.providerList().map((x) => `${x.label}${x.available ? '' : ' (off)'}`).join(', ')} + your price book`);
});

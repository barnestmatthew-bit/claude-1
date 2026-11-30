// Meal planner server: serves the web app and a small JSON API.
//
//   npm start            → http://localhost:3000
//
// Settings come from environment variables or a .env file next to package.json
// (see .env.example).

import http from 'node:http';
import { readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir, networkInterfaces, hostname } from 'node:os';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
const QR = (await import('qrcode')).default;

const PORT = +process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0'; // all interfaces, so your phone can connect over Wi-Fi
const PASSWORD = process.env.APP_PASSWORD || '';
const USER_RECIPES = path.join(ROOT, 'data', 'user-recipes.json');
const MAX_JSON = 2 * 1024 * 1024;
const MAX_VIDEO = 300 * 1024 * 1024;

// ------------------------------------------------------------------ recipes store

async function loadUserRecipes() {
  try { return JSON.parse(await readFile(USER_RECIPES, 'utf8')); } catch { return []; }
}
async function saveUserRecipes(list) {
  await mkdir(path.dirname(USER_RECIPES), { recursive: true });
  await writeFile(USER_RECIPES, JSON.stringify(list, null, 2));
}
async function allRecipes() {
  // Fresh copies each time so computed fields never leak between requests.
  return prepareRecipes([...structuredClone(RECIPES), ...(await loadUserRecipes())]);
}

function validRecipe(r) {
  return r && typeof r.id === 'string' && typeof r.name === 'string' && Array.isArray(r.meals) &&
    Array.isArray(r.ingredients) && r.ingredients.every((i) => typeof i.g === 'number' && (i.id || i.name)) &&
    Array.isArray(r.steps);
}

// ------------------------------------------------------------------ http helpers

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}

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

async function serveStatic(res, urlPath) {
  const base = urlPath.startsWith('/lib/') ? ROOT : path.join(ROOT, 'public');
  const rel = urlPath === '/' ? '/index.html' : urlPath;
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

// Optional password (APP_PASSWORD) so others on your Wi-Fi can't use the app.
const authToken = () => createHmac('sha256', PASSWORD).update('meal-planner-auth-v1').digest('hex');

function isAuthed(req) {
  if (!PASSWORD) return true;
  const m = (req.headers.cookie || '').match(/(?:^|;\s*)mp_auth=([a-f0-9]{64})/);
  if (!m) return false;
  const a = Buffer.from(m[1]);
  const b = Buffer.from(authToken());
  return a.length === b.length && timingSafeEqual(a, b);
}

const LOGIN_PAGE = (error) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>Meal Planner</title>
<meta name="theme-color" content="#ebe3d3"><link rel="apple-touch-icon" href="/icons/apple-touch-icon.png"><link rel="manifest" href="/manifest.webmanifest">
<style>:root{color-scheme:light dark;--serif:"New York",ui-serif,"Iowan Old Style",Palatino,Georgia,serif}
body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#ebe3d3;color:#2e2820;-webkit-font-smoothing:antialiased;
background-image:radial-gradient(900px 500px at 10% -10%,rgba(168,119,47,.16),transparent 60%),radial-gradient(800px 500px at 110% 110%,rgba(86,101,63,.16),transparent 60%)}
form{background:#f6f0e4;border:1px solid #dbcfb8;border-radius:22px;padding:34px 30px 28px;width:min(360px,calc(100vw - 32px));display:grid;gap:14px;box-shadow:0 20px 50px -24px rgba(60,45,20,.35);text-align:center}
.mark{width:52px;height:52px;margin:0 auto 6px;border-radius:50%;display:grid;place-items:center;background:radial-gradient(circle at 35% 30%,#75835a,#56653f);box-shadow:0 0 0 3px #f6f0e4,0 0 0 5px #a8772f;color:#f5efe2;font:italic 600 26px var(--serif)}
h1{margin:0;font:600 26px/1.2 var(--serif);letter-spacing:-.01em}h1 em{font-weight:400;color:#7b6e5c}
p{margin:0 0 6px;color:#7b6e5c;font:italic 15px var(--serif)}
input,button{font:inherit;padding:13px 16px;border-radius:999px;border:1px solid #c6b596;background:#f6f0e4;color:inherit;text-align:center}
input:focus{outline:none;border-color:#56653f;box-shadow:0 0 0 3px #dfe2cb}
button{background:#56653f;color:#f5efe2;border:0;font-weight:600;cursor:pointer;box-shadow:0 8px 18px -8px rgba(86,101,63,.75)}
.err{color:#983a28;font-size:14px}
@media (prefers-color-scheme:dark){body{background:#1a1914;color:#ece3cf}form{background:#26241d;border-color:#37332a}input{background:#1a1914;border-color:#4b4538}
.mark,button{background:#a8b886;color:#1b2112}h1 em,p{color:#a99d87}}</style></head><body>
<form method="post" action="/login"><div class="mark">M</div><h1>Meal Planner <em>for Two</em></h1><p>Welcome back. What's cooking this week?</p>
<input type="password" name="password" placeholder="Password" autofocus autocomplete="current-password">
${error ? '<div class="err">Wrong password</div>' : ''}<button>Open</button></form></body></html>`;

async function handleLogin(req, res) {
  const body = new URLSearchParams((await readBody(req, 4096)).toString());
  const given = Buffer.from(body.get('password') || '');
  const want = Buffer.from(PASSWORD);
  if (given.length === want.length && timingSafeEqual(given, want)) {
    res.writeHead(303, { Location: '/', 'Set-Cookie': `mp_auth=${authToken()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000` });
    return res.end();
  }
  send(res, 401, LOGIN_PAGE(true), 'text/html; charset=utf-8');
}

async function handle(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const p = url.pathname;

  if (PASSWORD) {
    if (p === '/login' && req.method === 'POST') return handleLogin(req, res);
    const publicFile = p === '/manifest.webmanifest' || p.startsWith('/icons/');
    if (!publicFile && !isAuthed(req)) {
      return p.startsWith('/api/') ? send(res, 401, { error: 'Not signed in' }) : send(res, 200, LOGIN_PAGE(false), 'text/html; charset=utf-8');
    }
  }

  // Android share sheet / iPhone Shortcut: /share?url=… opens the app and imports it.
  if (p === '/share') {
    const shared = [url.searchParams.get('url'), url.searchParams.get('text'), url.searchParams.get('title')].filter(Boolean).join(' ');
    const link = shared.match(/https?:\/\/\S*tiktok\.com\S*/i)?.[0] || '';
    res.writeHead(303, { Location: '/?import=' + encodeURIComponent(link || shared) + '#import' });
    return res.end();
  }

  if (!p.startsWith('/api/')) return serveStatic(res, p);

  if (p === '/api/phone' && req.method === 'GET') {
    const best = bonjourUrl() || lanUrls()[0] || `http://localhost:${PORT}`;
    return send(res, 200, { url: best, urls: [bonjourUrl(), ...lanUrls()].filter(Boolean), qr: await QR.toString(best, { type: 'svg', margin: 1 }), password: !!PASSWORD });
  }


  if (p === '/api/config' && req.method === 'GET') {
    const engine = await tiktok.pickEngine();
    return send(res, 200, { engine: engine.label, engineName: engine.name, ocr: await ocrAvailable(), providers: stores.providerList() });
  }

  if (p === '/api/recipes' && req.method === 'GET') return send(res, 200, await allRecipes());

  if (p === '/api/recipes' && req.method === 'POST') {
    const { recipe } = await readJson(req);
    if (!validRecipe(recipe)) return send(res, 400, { error: 'Invalid recipe' });
    const list = (await loadUserRecipes()).filter((r) => r.id !== recipe.id);
    delete recipe.nutrition;
    list.push(recipe);
    await saveUserRecipes(list);
    return send(res, 200, { ok: true });
  }

  const del = p.match(/^\/api\/recipes\/([\w-]+)$/);
  if (del && req.method === 'DELETE') {
    const list = await loadUserRecipes();
    await saveUserRecipes(list.filter((r) => r.id !== del[1]));
    return send(res, 200, { ok: true });
  }

  if (p === '/api/plan' && req.method === 'POST') {
    const body = await readJson(req);
    if (!Array.isArray(body.people) || !body.people.length) return send(res, 400, { error: 'people required' });
    const plan = buildPlan({ ...body, recipes: await allRecipes() });
    return send(res, 200, plan);
  }

  if (p === '/api/stores' && req.method === 'GET') {
    const provider = stores.PROVIDERS[url.searchParams.get('provider')];
    if (!provider) return send(res, 400, { error: 'Unknown store chain' });
    if (!provider.available()) return send(res, 503, { error: provider.unavailableReason || `${provider.label} is turned off.` });
    const zip = url.searchParams.get('zip');
    const lat = url.searchParams.get('lat');
    const lon = url.searchParams.get('lon');
    if (!(zip && /^\d{5}$/.test(zip)) && !(lat && lon)) return send(res, 400, { error: 'Enter a 5-digit ZIP code' });
    return send(res, 200, await provider.findStores({ zip, lat, lon }));
  }

  if (p === '/api/shopping-list' && req.method === 'POST') {
    const { plan, store, mode } = await readJson(req);
    if (!plan?.days) return send(res, 400, { error: 'plan required' });
    const list = buildShoppingList(plan, await allRecipes(), plan.people);
    if (!store?.provider) return send(res, 200, { ...list, source: 'estimate' });
    return send(res, 200, await stores.priceAtStore(list, store, mode));
  }

  if (p === '/api/compare' && req.method === 'POST') {
    const { plan, zip, lat, lon, mode } = await readJson(req);
    if (!plan?.days) return send(res, 400, { error: 'plan required' });
    const list = buildShoppingList(plan, await allRecipes(), plan.people);
    return send(res, 200, { estimate: list.total, stores: await stores.compareStores(list, { zip, lat, lon, mode }) });
  }

  if (p === '/api/pricebook' && req.method === 'GET') return send(res, 200, await pricebook.load());

  if (p === '/api/pricebook' && req.method === 'POST') {
    const { store, entries } = await readJson(req);
    if (!store || !Array.isArray(entries)) return send(res, 400, { error: 'store and entries required' });
    const key = pricebook.storeKey(store.provider, store.id, store.name);
    const withGrams = entries.map((e) => ({ ...e, grams: +e.grams > 0 ? +e.grams : parseSize(e.label, INGREDIENTS[e.key]?.each) }));
    return send(res, 200, { storeKey: key, store: await pricebook.setPrices(key, store.name || 'My prices', withGrams) });
  }

  if (p === '/api/pricebook' && req.method === 'DELETE') {
    const key = url.searchParams.get('store');
    const item = url.searchParams.get('item');
    if (!key) return send(res, 400, { error: 'store required' });
    if (item) await pricebook.removePrice(key, item); else await pricebook.removeStore(key);
    return send(res, 200, { ok: true });
  }

  if (p === '/api/receipt' && req.method === 'POST') {
    if (!(await ocrAvailable())) return send(res, 503, { error: 'Receipt scanning needs Tesseract OCR installed (see README).' });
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

  if (p === '/api/tiktok' && req.method === 'POST') {
    const { url: videoUrl, text } = await readJson(req);
    if (!videoUrl && !text) return send(res, 400, { error: 'Paste a TikTok link or the caption text' });
    if (videoUrl && !tiktok.isTikTokUrl(videoUrl)) return send(res, 400, { error: 'That does not look like a TikTok link.' });
    const job = tiktok.startImport({ url: videoUrl || null, extraText: text || null });
    return send(res, 202, { id: job.id });
  }

  if (p === '/api/tiktok/upload' && req.method === 'POST') {
    const buf = await readBody(req, MAX_VIDEO);
    if (buf.length < 1000) return send(res, 400, { error: 'Empty upload' });
    const job = tiktok.startImport({ videoBuffer: buf, extraText: url.searchParams.get('text') || null });
    return send(res, 202, { id: job.id });
  }

  const job = p.match(/^\/api\/tiktok\/([\w-]+)$/);
  if (job && req.method === 'GET') {
    const j = tiktok.getJob(job[1]);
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

server.listen(PORT, HOST, async () => {
  console.log(`\n  Meal planner running at http://localhost:${PORT}`);
  const urls = [bonjourUrl(), ...lanUrls()].filter(Boolean);
  if (HOST === '0.0.0.0' && urls.length) {
    console.log('\n  📱 On your phone (same Wi-Fi), open:');
    for (const u of urls) console.log(`     ${u}`);
    console.log('\n' + (await QR.toString(urls[0], { type: 'terminal', small: true })).replace(/^/gm, '     '));
    if (!PASSWORD) console.log('  Tip: set APP_PASSWORD in .env so others on your Wi-Fi can\'t open it.\n');
  }
  console.log(`  Recipe engine: ${(await tiktok.pickEngine()).label}`);
  console.log(`  On-screen text / receipts (OCR): ${(await ocrAvailable()) ? 'on' : 'off (install Tesseract)'}`);
  console.log(`  Stores: ${stores.providerList().map((x) => `${x.label}${x.available ? '' : ' (off)'}`).join(', ')} + your price book`);
});

// Meal planner server: serves the web app and a small JSON API.
//
//   npm start            → http://localhost:3000
//
// Settings come from environment variables or a .env file next to package.json
// (see .env.example).

import http from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (existsSync(path.join(ROOT, '.env'))) process.loadEnvFile(path.join(ROOT, '.env'));

const { RECIPES } = await import('../lib/recipes.js');
const { buildPlan, buildShoppingList, prepareRecipes } = await import('../lib/planner.js');
const kroger = await import('./kroger.js');
const tiktok = await import('./tiktok.js');

const PORT = +process.env.PORT || 3000;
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

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };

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

async function handle(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const p = url.pathname;

  if (!p.startsWith('/api/')) return serveStatic(res, p);

  if (p === '/api/config' && req.method === 'GET') {
    return send(res, 200, {
      kroger: kroger.krogerConfigured(),
      claude: !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE),
    });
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
    if (!kroger.krogerConfigured()) return send(res, 503, { error: 'Live prices are off. Add KROGER_CLIENT_ID and KROGER_CLIENT_SECRET to .env (see README).' });
    const zip = url.searchParams.get('zip');
    const lat = url.searchParams.get('lat');
    const lon = url.searchParams.get('lon');
    if (!(zip && /^\d{5}$/.test(zip)) && !(lat && lon)) return send(res, 400, { error: 'Enter a 5-digit ZIP code' });
    return send(res, 200, await kroger.findStores({ zip, lat, lon }));
  }

  if (p === '/api/shopping-list' && req.method === 'POST') {
    const { plan, locationId, mode } = await readJson(req);
    if (!plan?.days) return send(res, 400, { error: 'plan required' });
    const list = buildShoppingList(plan, await allRecipes(), plan.people);
    if (locationId && kroger.krogerConfigured()) {
      return send(res, 200, { ...(await kroger.priceShoppingList(list, locationId, mode)), source: 'kroger' });
    }
    return send(res, 200, { ...list, source: 'estimate' });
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

server.listen(PORT, () => {
  console.log(`Meal planner running at http://localhost:${PORT}`);
  console.log(`  Live Kroger prices: ${kroger.krogerConfigured() ? 'on' : 'off (estimates only; see README)'}`);
  console.log(`  TikTok import (Claude): ${process.env.ANTHROPIC_API_KEY ? 'on' : 'needs ANTHROPIC_API_KEY'}`);
});

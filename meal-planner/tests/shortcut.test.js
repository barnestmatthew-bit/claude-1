// The iPhone shortcut: the file it's built from, its personal key, and the /api/shortcut/upload door.
// Checked against a real server on a throwaway database; no import job is ever run.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const DATA = mkdtempSync(path.join(tmpdir(), 'mealplan-shortcut-'));
process.env.DATA_DIR = DATA;
const db = await import('../server/db.js');
const { shortcutPlist, FRESH_MINUTES } = await import('../server/shortcut.js');
const PORT = 3800 + Math.floor(Math.random() * 90);
const TT = 'https://www.tiktok.com/@cook/video/7300000000000000000';
let server, member, owner;

test('the shortcut file: share-sheet shortcut that asks for the key and only takes a fresh video', () => {
  const x = shortcutPlist('https://planner.example');
  assert.match(x, /https:\/\/planner\.example\/api\/shortcut\/upload\?url=/);
  assert.match(x, /<string>ActionExtension<\/string>/);
  assert.match(x, /WFWorkflowImportQuestions/);
  assert.match(x, /is\.workflow\.actions\.filter\.photos/);
  assert.match(x, new RegExp(`<key>Number</key>\\s*<integer>${FRESH_MINUTES}</integer>`));
  assert.match(x, /Bearer /);
  assert.doesNotMatch(x, /mpk_/); // no key is ever built into the file
  if (process.platform === 'darwin') {
    const f = path.join(DATA, 'check.plist');
    writeFileSync(f, x);
    execFileSync('/usr/bin/plutil', ['-lint', f]);
  }
});

const upload = (key, q, body = Buffer.alloc(0)) => fetch(`http://127.0.0.1:${PORT}/api/shortcut/upload?${new URLSearchParams(q)}`, {
  method: 'POST', body, headers: { 'content-type': 'video/mp4', ...(key ? { authorization: `Bearer ${key}` } : {}) },
});
const asUser = (who, p, opts = {}) => fetch(`http://127.0.0.1:${PORT}${p}`, { ...opts, headers: { cookie: `mp_sess=${who.token}`, ...(opts.headers || {}) } });

before(async () => {
  const m = db.users.create({ name: 'Member' }), o = db.users.create({ name: 'Owner', isAdmin: true });
  member = { token: db.sessions.create(m.id).token, id: m.id };
  owner = { token: db.sessions.create(o.id).token, id: o.id };
  const env = { ...process.env, DATA_DIR: DATA, PORT: String(PORT), HOST: '127.0.0.1', COOKIE_NAME: 'mp_sess', NODE_TEST_CONTEXT: '', PUBLIC_URL: 'https://planner.example' };
  server = spawn(process.execPath, [path.join(ROOT, 'server/index.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((ok, bad) => {
    const t = setTimeout(() => bad(new Error('server did not start')), 15000);
    server.stdout.on('data', (d) => { if (/running at/.test(d)) { clearTimeout(t); ok(); } });
    server.on('exit', (c) => bad(new Error('server exited ' + c)));
  });
});
after(() => { server?.kill(); rmSync(DATA, { recursive: true, force: true }); });

test('no key or a wrong key: 401', async () => {
  assert.equal((await upload(null, { url: TT })).status, 401);
  assert.equal((await upload('mpk_' + 'x'.repeat(32), { url: TT })).status, 401);
});

test('switch is Just me by default: a member can’t make a key', async () => {
  assert.equal((await asUser(member, '/api/shortcut')).status, 403);
  assert.equal((await asUser(member, '/api/shortcut/key', { method: 'POST' })).status, 403);
});

test('a member whose key exists but whose switch is off is sent to a note, not an import', async () => {
  const key = db.users.newShortcutKey(member.id);
  const r = await upload(key, { url: TT }, Buffer.alloc(5000, 1));
  assert.equal(r.status, 200);
  assert.equal((await r.json()).open, 'https://planner.example/?shortcut=off#import');
});

test('owner: key is shown once, kept only as a hash, and a new one replaces the old', async () => {
  const info = await (await asUser(owner, '/api/shortcut')).json();
  assert.equal(info.hasKey, false);
  const k1 = (await (await asUser(owner, '/api/shortcut/key', { method: 'POST' })).json()).key;
  assert.match(k1, /^mpk_[\w-]{20,}$/);
  assert.notEqual(db.users.get(owner.id).shortcut_key, k1);
  const k2 = (await (await asUser(owner, '/api/shortcut/key', { method: 'POST' })).json()).key;
  assert.equal((await upload(k1, { url: TT })).status, 401);
  owner.key = k2;
});

test('owner: no fresh video, a link that isn’t TikTok, or no imports left each open the right note', async () => {
  const open = async (q, body) => (await (await upload(owner.key, q, body)).json()).open;
  assert.equal(await open({ url: TT }), 'https://planner.example/?shortcut=nosave#import');
  assert.equal(await open({ url: 'https://example.com/x' }, Buffer.alloc(5000, 1)), 'https://planner.example/?shortcut=notiktok#import');
  const ins = db.db.prepare("INSERT INTO jobs (id, user_id, status, input, created_at, updated_at) VALUES (?, ?, 'done', '{}', ?, ?)");
  for (let i = 0; i < 15; i++) ins.run(`limit-${i}`, owner.id, Date.now(), Date.now());
  assert.equal(await open({ url: `Look at this ${TT}` }, Buffer.alloc(5000, 1)), 'https://planner.example/?shortcut=limit#import');
});

test('the shortcut file is served signed, without signing in', { skip: process.platform !== 'darwin' }, async () => {
  const r = await fetch(`http://127.0.0.1:${PORT}/shortcut/meal-planner.shortcut`);
  assert.equal(r.status, 200);
  const b = Buffer.from(await r.arrayBuffer());
  assert.equal(b.toString('latin1', 0, 4), 'AEA1'); // Apple's signed archive
});

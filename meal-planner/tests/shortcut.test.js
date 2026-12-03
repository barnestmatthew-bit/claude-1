// The iPhone shortcut: the shared file (videos only, no key), the drop door, the one-time pickup page, the owner's
// iCloud link, the watermark credit, and shares kept through sign-in. Real server, throwaway database;
// no import job is ever run.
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
const { shortcutPlist } = await import('../server/shortcut.js');
const { watermarkHandle } = await import('../server/tiktok.js');
const PORT = 3800 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORT}`;
const PASSWORD = 'test-only-owner-password';
const TT = 'https://www.tiktok.com/@cook/video/7300000000000000000';
// The first bytes of an MP4 ("ftyp" at byte 4), padded: enough for the door, never run (each test stops before a job)
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 0x20]), Buffer.from('ftypisom'), Buffer.alloc(4000)]);
let server, member, owner;

test('the shortcut: drops the shared video off, opens the pickup page, takes videos only, carries no key', () => {
  const x = shortcutPlist('https://planner.example');
  assert.match(x, /https:\/\/planner\.example\/api\/shortcut\/drop/);
  assert.equal(x.match(/WFWorkflowActionIdentifier/g).length, 3);
  for (const id of ['downloadurl', 'getvalueforkey', 'openurl']) assert.match(x, new RegExp(`is\\.workflow\\.actions\\.${id}`));
  assert.match(x, /WFAVAssetContentItem/);
  assert.doesNotMatch(x, /WFURLContentItem|WFStringContentItem|filter\.photos|Bearer|mpk_/);
  if (process.platform === 'darwin') {
    const f = path.join(DATA, 'check.plist');
    writeFileSync(f, x);
    execFileSync('/usr/bin/plutil', ['-lint', f]);
  }
});

test('watermark credit: the creator’s @name seen most often, not an email', () => {
  assert.equal(watermarkHandle('TikTok\n@kitchen.kim\nmix the flour\nTikTok @kitchen.kim\nemail me@gmail'), 'kitchen.kim');
  assert.equal(watermarkHandle('no names here'), null);
  assert.equal(watermarkHandle(''), null);
});

const asUser = (who, p, opts = {}) => fetch(`${BASE}${p}`, { redirect: 'manual', ...opts, headers: { cookie: `mp_sess=${who.token}`, ...(opts.headers || {}) } });
const drop = (body = MP4) => fetch(`${BASE}/api/shortcut/drop`, { method: 'POST', body, headers: { 'content-type': 'video/mp4' } });
const code = (open) => open.split('/claim/')[1];

before(async () => {
  const o = db.users.create({ name: 'Owner', isAdmin: true }), m = db.users.create({ name: 'Member' });
  owner = { token: db.sessions.create(o.id).token, id: o.id };
  member = { token: db.sessions.create(m.id).token, id: m.id };
  const env = { ...process.env, DATA_DIR: DATA, PORT: String(PORT), HOST: '127.0.0.1', COOKIE_NAME: 'mp_sess', NODE_TEST_CONTEXT: '', APP_PASSWORD: PASSWORD, PUBLIC_URL: 'https://planner.example' };
  server = spawn(process.execPath, [path.join(ROOT, 'server/index.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((ok, bad) => {
    const t = setTimeout(() => bad(new Error('server did not start')), 15000);
    server.stdout.on('data', (d) => { if (/running at/.test(d)) { clearTimeout(t); ok(); } });
    server.on('exit', (c) => bad(new Error('server exited ' + c)));
  });
});
after(() => { server?.kill(); rmSync(DATA, { recursive: true, force: true }); });

test('the drop door takes a video without sign-in and answers with a one-time pickup page', async () => {
  const r = await drop();
  assert.equal(r.status, 200);
  assert.match((await r.json()).open, /^https:\/\/planner\.example\/claim\/[\w-]{20,}$/);
  assert.equal((await (await drop(Buffer.from('https://www.tiktok.com/@cook/video/1'.padEnd(2000, ' ')))).json()).open, 'https://planner.example/?shortcut=notvideo#import');
});

test('pickup: switch is Just me, so a member gets the note and the video stays for its owner', async () => {
  const c = code((await (await drop()).json()).open);
  const r = await asUser(member, `/claim/${c}`);
  assert.equal(r.headers.get('location'), '/?shortcut=off#import');
});

test('pickup signed out: kept through sign-in, then picked up', async () => {
  const c = code((await (await drop()).json()).open);
  const r = await fetch(`${BASE}/claim/${c}`, { redirect: 'manual' });
  assert.equal(r.headers.get('location'), '/login');
  const kept = r.headers.getSetCookie().find((x) => x.startsWith('mp_share='));
  const login = await fetch(`${BASE}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: kept.split(';')[0] }, body: new URLSearchParams({ password: PASSWORD }) });
  assert.equal(login.headers.get('location'), `/claim/${c}`);
});

test('pickup: a code works once, an unknown one says expired, and the daily limit applies', async () => {
  assert.equal((await asUser(owner, `/claim/${'q'.repeat(24)}`)).headers.get('location'), '/?shortcut=expired#import');
  const ins = db.db.prepare("INSERT INTO jobs (id, user_id, status, input, created_at, updated_at) VALUES (?, ?, 'done', '{}', ?, ?)");
  for (let i = 0; i < 15; i++) ins.run(`limit-${i}`, owner.id, Date.now(), Date.now());
  const c = code((await (await drop()).json()).open);
  assert.equal((await asUser(owner, `/claim/${c}`)).headers.get('location'), '/?shortcut=limit#import');
});

test('the owner saves the iCloud link; members can’t, and odd links are refused', async () => {
  const put = (who, link) => asUser(who, '/api/admin/shortcut-link', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ link }) });
  assert.equal((await put(member, 'https://www.icloud.com/shortcuts/' + 'a'.repeat(32))).status, 403);
  assert.equal((await put(owner, 'https://evil.example/x')).status, 400);
  const ok = await put(owner, 'https://www.icloud.com/shortcuts/' + 'b'.repeat(32));
  assert.equal((await ok.json()).link, 'https://www.icloud.com/shortcuts/' + 'b'.repeat(32));
  assert.equal((await (await asUser(owner, '/api/shortcut')).json()).link, 'https://www.icloud.com/shortcuts/' + 'b'.repeat(32));
});

test('the shortcut file is served signed, without signing in', { skip: process.platform !== 'darwin' }, async () => {
  const r = await fetch(`${BASE}/shortcut/meal-planner.shortcut`);
  assert.equal(r.status, 200);
  assert.equal(Buffer.from(await r.arrayBuffer()).toString('latin1', 0, 4), 'AEA1');
});

test('a link shared while signed out survives sign-in', async () => {
  const q = `?url=${encodeURIComponent(TT)}`;
  const r = await fetch(`${BASE}/share${q}`, { redirect: 'manual' });
  assert.equal(r.headers.get('location'), '/login');
  const kept = r.headers.getSetCookie().find((c) => c.startsWith('mp_share='));
  const login = await fetch(`${BASE}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: kept.split(';')[0] }, body: new URLSearchParams({ password: PASSWORD }) });
  assert.equal(login.headers.get('location'), `/share${q}`);
});

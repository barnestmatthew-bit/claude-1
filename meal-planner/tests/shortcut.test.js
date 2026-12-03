// The iPhone shortcut: the file it's built from, the signed file the planner serves, and the /share door it opens,
// including a share made while Safari is signed out (kept through sign-in). Real server, throwaway database.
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
const PORT = 3800 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORT}`;
const PASSWORD = 'test-only-owner-password';
const TT = 'https://www.tiktok.com/@cook/video/7300000000000000000';
let server, member;

test('the shortcut is three plain steps: encode what was shared, add it to /share, open it', () => {
  const x = shortcutPlist('https://planner.example');
  assert.match(x, /<string>ActionExtension<\/string>/);
  assert.match(x, /https:\/\/planner\.example\/share\?url=/);
  assert.equal(x.match(/WFWorkflowActionIdentifier/g).length, 3);
  for (const id of ['urlencode', 'gettext', 'openurl']) assert.match(x, new RegExp(`is\\.workflow\\.actions\\.${id}`));
  assert.doesNotMatch(x, /filter\.photos|downloadurl|Bearer|<key>Text<\/key>\s*<string>Paste/); // no Photos, no upload, no key
  if (process.platform === 'darwin') {
    const f = path.join(DATA, 'check.plist');
    writeFileSync(f, x);
    execFileSync('/usr/bin/plutil', ['-lint', f]);
  }
});

before(async () => {
  db.users.create({ name: 'Owner', isAdmin: true });
  const m = db.users.create({ name: 'Member' });
  member = { token: db.sessions.create(m.id).token };
  const env = { ...process.env, DATA_DIR: DATA, PORT: String(PORT), HOST: '127.0.0.1', COOKIE_NAME: 'mp_sess', NODE_TEST_CONTEXT: '', APP_PASSWORD: PASSWORD };
  server = spawn(process.execPath, [path.join(ROOT, 'server/index.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((ok, bad) => {
    const t = setTimeout(() => bad(new Error('server did not start')), 15000);
    server.stdout.on('data', (d) => { if (/running at/.test(d)) { clearTimeout(t); ok(); } });
    server.on('exit', (c) => bad(new Error('server exited ' + c)));
  });
});
after(() => { server?.kill(); rmSync(DATA, { recursive: true, force: true }); });

test('signed in: /share sends the TikTok link straight to the import', async () => {
  const r = await fetch(`${BASE}/share?url=${encodeURIComponent('Pasta night! ' + TT)}`, { redirect: 'manual', headers: { cookie: `mp_sess=${member.token}` } });
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), `/?import=${encodeURIComponent(TT)}#import`);
});

test('signed out: the share is kept through sign-in and imported right after', async () => {
  const q = `?url=${encodeURIComponent(TT)}`;
  const r = await fetch(`${BASE}/share${q}`, { redirect: 'manual' });
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), '/login');
  const kept = r.headers.getSetCookie().find((c) => c.startsWith('mp_share='));
  assert.ok(kept, 'the share is remembered');
  const login = await fetch(`${BASE}/login`, {
    method: 'POST', redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: kept.split(';')[0] },
    body: new URLSearchParams({ password: PASSWORD }),
  });
  assert.equal(login.status, 303);
  assert.equal(login.headers.get('location'), `/share${q}`);
  assert.ok(login.headers.getSetCookie().some((c) => /^mp_share=;/.test(c)), 'and then forgotten');
});

test('the setup info is behind the switch (Just me): members get 403', async () => {
  assert.equal((await fetch(`${BASE}/api/shortcut`, { headers: { cookie: `mp_sess=${member.token}` } })).status, 403);
});

test('the shortcut file is served signed, without signing in', { skip: process.platform !== 'darwin' }, async () => {
  const r = await fetch(`${BASE}/shortcut/meal-planner.shortcut`);
  assert.equal(r.status, 200);
  assert.equal(Buffer.from(await r.arrayBuffer()).toString('latin1', 0, 4), 'AEA1'); // Apple's signed archive
});

// Recipe Ears: the extension's sound helpers, and the planner's /api/tiktok/audio door (switch, link, file, limit).
// The route is checked against a real server on a throwaway database; no job is ever run.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import vm from 'node:vm';
import { tmpdir } from 'node:os';
import path from 'node:path';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
// audio.js is a plain browser script (the extension loads it with <script>), so run it the same way here.
const RE = vm.runInNewContext(readFileSync(path.join(ROOT, 'extension/audio.js'), 'utf8') + ';RE', { Float32Array, Uint8Array, ArrayBuffer, DataView, Math, String });

test('downsample averages 48 kHz to 16 kHz', () => {
  const x = new Float32Array(48000).map((_, i) => (i % 3) / 3);
  const y = RE.downsample(x, 48000);
  assert.equal(y.length, 16000);
  assert.ok(Math.abs(y[5] - 1 / 3) < 1e-6);
  assert.equal(RE.downsample(y, 16000), y);
});

test('wav writes a 16 kHz mono 16-bit header and clips loud samples', () => {
  const w = RE.wav(new Float32Array([0, 2, -2, 0.5]));
  const v = new DataView(w.buffer);
  assert.equal(String.fromCharCode(...w.slice(0, 4)), 'RIFF');
  assert.equal(String.fromCharCode(...w.slice(8, 12)), 'WAVE');
  assert.equal(v.getUint16(22, true), 1);
  assert.equal(v.getUint32(24, true), 16000);
  assert.equal(v.getUint32(40, true), 8);
  assert.equal(v.getInt16(46, true), 32767);
  assert.equal(v.getInt16(48, true), -32768);
});

test('join and rms', () => {
  const j = RE.join([new Float32Array([1, 1]), new Float32Array([-1])]);
  assert.deepEqual([...j], [1, 1, -1]);
  assert.equal(RE.rms(j), 1);
});

// ---- the route
const DATA = mkdtempSync(path.join(tmpdir(), 'mealplan-ears-'));
process.env.DATA_DIR = DATA;
const db = await import('../server/db.js');
const PORT = 3900 + Math.floor(Math.random() * 90);
let server, member, owner;
const wav = Buffer.from(RE.wav(new Float32Array(16000).fill(0.1)));
const TT = 'https://www.tiktok.com/@cook/video/7300000000000000000';

const post = (who, q, body = wav) => fetch(`http://127.0.0.1:${PORT}/api/tiktok/audio?${new URLSearchParams(q)}`, {
  method: 'POST', body, headers: { 'content-type': 'audio/wav', ...(who ? { cookie: `mp_sess=${who}` } : {}) },
});

before(async () => {
  const m = db.users.create({ name: 'Member' }), o = db.users.create({ name: 'Owner', isAdmin: true });
  member = db.sessions.create(m.id).token; owner = db.sessions.create(o.id).token;
  member = { token: member, id: m.id }; owner = { token: owner, id: o.id };
  const env = { ...process.env, DATA_DIR: DATA, PORT: String(PORT), HOST: '127.0.0.1', COOKIE_NAME: 'mp_sess', NODE_TEST_CONTEXT: '' };
  server = spawn(process.execPath, [path.join(ROOT, 'server/index.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((ok, bad) => {
    const t = setTimeout(() => bad(new Error('server did not start')), 15000);
    server.stdout.on('data', (d) => { if (/running at/.test(d)) { clearTimeout(t); ok(); } });
    server.on('exit', (c) => bad(new Error('server exited ' + c)));
  });
});
after(() => { server?.kill(); rmSync(DATA, { recursive: true, force: true }); });

test('signed out: 401', async () => {
  assert.equal((await post(null, { url: TT })).status, 401);
});

test('switch is Just me by default: a member gets 403', async () => {
  const r = await post(member.token, { url: TT });
  assert.equal(r.status, 403);
  assert.match((await r.json()).error, /Recipe Ears/);
});

test('owner: a link that is not TikTok, or a file that is not a WAV, is refused', async () => {
  assert.equal((await post(owner.token, { url: 'https://example.com/v/1' })).status, 400);
  assert.equal((await post(owner.token, { url: TT }, Buffer.alloc(5000, 1))).status, 400);
});

test('owner: the daily import limit applies', async () => {
  const ins = db.db.prepare("INSERT INTO jobs (id, user_id, status, input, created_at, updated_at) VALUES (?, ?, 'done', '{}', ?, ?)");
  for (let i = 0; i < 15; i++) ins.run(`limit-${i}`, owner.id, Date.now(), Date.now());
  const r = await post(owner.token, { url: TT, text: 'Pasta' });
  assert.equal(r.status, 429);
});

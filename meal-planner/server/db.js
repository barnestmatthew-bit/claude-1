// SQLite database (Node's built-in node:sqlite): accounts, sessions, invites, and each
// user's own data. One file, data/app.db, backed up nightly to data/backups/.

import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readdirSync, rmSync, existsSync, readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Tests (node --test) get a throwaway database so they never touch your real data.
export const DATA_DIR = process.env.DATA_DIR || (process.env.NODE_TEST_CONTEXT ? mkdtempSync(path.join(tmpdir(), 'mealplan-test-')) : path.join(ROOT, 'data'));
mkdirSync(DATA_DIR, { recursive: true });

export const db = new DatabaseSync(path.join(DATA_DIR, 'app.db'));
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE COLLATE NOCASE,
    google_sub TEXT UNIQUE,
    is_admin INTEGER NOT NULL DEFAULT 0,
    invited_by TEXT,
    created_at INTEGER NOT NULL,
    last_seen INTEGER
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    user_agent TEXT
  );
  CREATE TABLE IF NOT EXISTS login_tokens (       -- one-time email sign-in links
    token_hash TEXT PRIMARY KEY,
    email TEXT COLLATE NOCASE,                   -- email sign-in link
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,  -- or a direct sign-in link for one account
    invite_code_hash TEXT,
    expires_at INTEGER NOT NULL,
    used_at INTEGER
  );
  CREATE TABLE IF NOT EXISTS invites (
    code_hash TEXT PRIMARY KEY,
    code_hint TEXT NOT NULL,
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    note TEXT,
    max_uses INTEGER NOT NULL DEFAULT 1,
    uses INTEGER NOT NULL DEFAULT 0,
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    revoked INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS user_state (         -- targets, budget, plan, list: what the browser used to keep alone
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    json TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS recipes (            -- each user's own recipes (TikTok imports); built-ins live in lib/recipes.js
    id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, id)
  );
  CREATE TABLE IF NOT EXISTS pricebook (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    store_key TEXT NOT NULL,
    name TEXT NOT NULL,
    items TEXT NOT NULL,
    PRIMARY KEY (user_id, store_key)
  );
  CREATE TABLE IF NOT EXISTS jobs (               -- TikTok imports, run one or two at a time
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL,                         -- queued | running | done | error
    input TEXT NOT NULL,
    steps TEXT NOT NULL DEFAULT '[]',
    recipe TEXT,
    error TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS jobs_status ON jobs(status, created_at);
  CREATE TABLE IF NOT EXISTS events (             -- activity for ad personalization; ONLY written for users who opted in
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    props TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS events_user ON events(user_id, created_at);
  CREATE INDEX IF NOT EXISTS jobs_user ON jobs(user_id, created_at);
`);

// Columns added after the first version.
const userCols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
if (!userCols.includes('ads_consent')) db.exec('ALTER TABLE users ADD COLUMN ads_consent INTEGER');      // null = not asked, 1 = yes, 0 = no
if (!userCols.includes('ads_consent_at')) db.exec('ALTER TABLE users ADD COLUMN ads_consent_at INTEGER');

export const now = () => Date.now();
export const hash = (s) => createHash('sha256').update(String(s)).digest('hex');
export const token = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const newId = () => randomUUID();

// ------------------------------------------------------------------ users
export const users = {
  get: (id) => db.prepare('SELECT * FROM users WHERE id = ?').get(id),
  byEmail: (email) => db.prepare('SELECT * FROM users WHERE email = ?').get(String(email || '').trim()),
  byGoogle: (sub) => db.prepare('SELECT * FROM users WHERE google_sub = ?').get(sub),
  count: () => db.prepare('SELECT COUNT(*) AS n FROM users').get().n,
  admin: () => db.prepare('SELECT * FROM users WHERE is_admin = 1 ORDER BY created_at LIMIT 1').get(),
  list: () => db.prepare('SELECT id, name, email, is_admin, created_at, last_seen, google_sub IS NOT NULL AS google FROM users ORDER BY created_at').all(),
  create({ name, email = null, googleSub = null, isAdmin = false, invitedBy = null }) {
    const id = newId();
    db.prepare('INSERT INTO users (id, name, email, google_sub, is_admin, invited_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, String(name || 'Friend').slice(0, 60), email ? String(email).trim().toLowerCase() : null, googleSub, isAdmin ? 1 : 0, invitedBy, now());
    return users.get(id);
  },
  update(id, fields) {
    for (const [k, v] of Object.entries(fields)) {
      if (!['name', 'email', 'google_sub', 'last_seen', 'ads_consent', 'ads_consent_at'].includes(k)) continue;
      db.prepare(`UPDATE users SET ${k} = ? WHERE id = ?`).run(v, id);
    }
    return users.get(id);
  },
  remove: (id) => db.prepare('DELETE FROM users WHERE id = ?').run(id),
};

// ------------------------------------------------------------------ sessions
const SESSION_DAYS = 90;
export const sessions = {
  create(userId, userAgent = '') {
    const t = token();
    db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at, user_agent) VALUES (?, ?, ?, ?, ?)')
      .run(hash(t), userId, now(), now() + SESSION_DAYS * 864e5, String(userAgent).slice(0, 200));
    return { token: t, maxAge: SESSION_DAYS * 86400 };
  },
  user(t) {
    if (!t) return null;
    const row = db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?').get(hash(t), now());
    return row || null;
  },
  remove: (t) => db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hash(t)),
  removeForUser: (userId) => db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId),
  prune: () => db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now()),
};

// ------------------------------------------------------------------ invites
export const invites = {
  create({ createdBy, note = '', maxUses = 1, days = 14 }) {
    const code = token(12);
    db.prepare('INSERT INTO invites (code_hash, code_hint, created_by, note, max_uses, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(hash(code), code.slice(0, 4), createdBy, String(note).slice(0, 80), Math.max(1, Math.min(+maxUses || 1, 100)), now() + days * 864e5, now());
    return code;
  },
  /** The invite if it can still be used, else null. */
  valid(code) {
    if (!code) return null;
    const row = db.prepare('SELECT * FROM invites WHERE code_hash = ?').get(hash(code));
    return row && !row.revoked && row.uses < row.max_uses && row.expires_at > now() ? row : null;
  },
  validByHash(codeHash) {
    const row = db.prepare('SELECT * FROM invites WHERE code_hash = ?').get(codeHash);
    return row && !row.revoked && row.uses < row.max_uses && row.expires_at > now() ? row : null;
  },
  use(codeHash) { db.prepare('UPDATE invites SET uses = uses + 1 WHERE code_hash = ?').run(codeHash); },
  list: (createdBy) => db.prepare('SELECT code_hash AS id, code_hint, note, max_uses, uses, expires_at, created_at, revoked FROM invites WHERE created_by = ? ORDER BY created_at DESC LIMIT 50').all(createdBy),
  revoke: (id, createdBy) => db.prepare('UPDATE invites SET revoked = 1 WHERE code_hash = ? AND created_by = ?').run(id, createdBy),
};

// ------------------------------------------------------------------ email sign-in links
export const loginTokens = {
  create(email, inviteCodeHash = null) {
    const t = token();
    db.prepare('INSERT INTO login_tokens (token_hash, email, invite_code_hash, expires_at) VALUES (?, ?, ?, ?)')
      .run(hash(t), String(email).trim().toLowerCase(), inviteCodeHash, now() + 20 * 60e3);
    return t;
  },
  /** A one-time link that signs straight into this account (for the owner, or to move to a new phone). */
  forUser(userId, minutes = 30) {
    const t = token();
    db.prepare('INSERT INTO login_tokens (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(hash(t), userId, now() + minutes * 60e3);
    return t;
  },
  /** Marks the token used and returns its row, or null if unknown, expired or already used. */
  consume(t) {
    const row = db.prepare('SELECT * FROM login_tokens WHERE token_hash = ?').get(hash(t));
    if (!row || row.used_at || row.expires_at < now()) return null;
    db.prepare('UPDATE login_tokens SET used_at = ? WHERE token_hash = ?').run(now(), row.token_hash);
    return row;
  },
};

// ------------------------------------------------------------------ per-user data
export const state = {
  get(userId) {
    const row = db.prepare('SELECT json, updated_at FROM user_state WHERE user_id = ?').get(userId);
    return row ? { state: JSON.parse(row.json), updatedAt: row.updated_at } : { state: null, updatedAt: 0 };
  },
  put(userId, value) {
    const t = now();
    db.prepare('INSERT INTO user_state (user_id, json, updated_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at')
      .run(userId, JSON.stringify(value), t);
    return t;
  },
};

export const recipes = {
  list: (userId) => db.prepare('SELECT json FROM recipes WHERE user_id = ? ORDER BY created_at').all(userId).map((r) => JSON.parse(r.json)),
  put(userId, recipe) {
    db.prepare('INSERT INTO recipes (id, user_id, json, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, id) DO UPDATE SET json = excluded.json')
      .run(recipe.id, userId, JSON.stringify(recipe), now());
  },
  remove: (userId, id) => db.prepare('DELETE FROM recipes WHERE user_id = ? AND id = ?').run(userId, id),
};

export const prices = {
  load(userId) {
    const stores = {};
    for (const r of db.prepare('SELECT store_key, name, items FROM pricebook WHERE user_id = ?').all(userId)) stores[r.store_key] = { name: r.name, items: JSON.parse(r.items) };
    return { stores };
  },
  putStore(userId, key, store) {
    db.prepare('INSERT INTO pricebook (user_id, store_key, name, items) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, store_key) DO UPDATE SET name = excluded.name, items = excluded.items')
      .run(userId, key, store.name, JSON.stringify(store.items));
  },
  removeStore: (userId, key) => db.prepare('DELETE FROM pricebook WHERE user_id = ? AND store_key = ?').run(userId, key),
};

// ------------------------------------------------------------------ ad-personalization events
// Never stores calorie/macro targets, weights or other health details: those are
// consumer health data under several US state laws and need separate consent.
const HEALTH_KEYS = /kcal|calor|macro|protein|carb|fat|weight|bmi|health|diet/i;
export const events = {
  /** Records an event only if this user opted in to personalized ads. */
  track(user, type, props = {}) {
    if (!user || user.ads_consent !== 1) return;
    const clean = Object.fromEntries(Object.entries(props).filter(([k]) => !HEALTH_KEYS.test(k)));
    db.prepare('INSERT INTO events (user_id, type, props, created_at) VALUES (?, ?, ?, ?)').run(user.id, String(type).slice(0, 40), JSON.stringify(clean), now());
  },
  forUser: (userId) => db.prepare('SELECT type, props, created_at FROM events WHERE user_id = ? ORDER BY created_at').all(userId).map((e) => ({ ...e, props: JSON.parse(e.props) })),
  clear: (userId) => db.prepare('DELETE FROM events WHERE user_id = ?').run(userId),
};

/** Everything stored about one user, for "Download my data". */
export function exportUser(userId) {
  const u = users.get(userId);
  return {
    exportedAt: new Date().toISOString(),
    account: { name: u.name, email: u.email, signedUpWithGoogle: !!u.google_sub, createdAt: new Date(u.created_at).toISOString(), adsConsent: u.ads_consent === 1 ? 'yes' : u.ads_consent === 0 ? 'no' : 'not asked' },
    plan: state.get(userId).state,
    recipes: recipes.list(userId),
    priceBook: prices.load(userId),
    imports: db.prepare('SELECT status, input, created_at FROM jobs WHERE user_id = ?').all(userId).map((j) => ({ ...j, input: JSON.parse(j.input) })),
    adEvents: events.forUser(userId),
  };
}

// ------------------------------------------------------------------ one-time import of the single-user files
/** Moves data/user-recipes.json and data/pricebook.json (from before accounts) into the owner's account. */
export function adoptLegacyFiles(ownerId) {
  const moved = [];
  const rf = path.join(DATA_DIR, 'user-recipes.json');
  if (existsSync(rf)) {
    try { for (const r of JSON.parse(readFileSync(rf, 'utf8'))) recipes.put(ownerId, r); moved.push('recipes'); } catch { /* unreadable: leave it */ }
    rmSync(rf, { force: true });
  }
  const pf = path.join(DATA_DIR, 'pricebook.json');
  if (existsSync(pf)) {
    try { for (const [k, s] of Object.entries(JSON.parse(readFileSync(pf, 'utf8')).stores || {})) prices.putStore(ownerId, k, s); moved.push('price book'); } catch { /* leave it */ }
    rmSync(pf, { force: true });
  }
  return moved;
}

// ------------------------------------------------------------------ backups
/** Copies the database to data/backups/app-YYYY-MM-DD.db (once a day) and keeps the newest 14. */
export function backup() {
  const dir = path.join(DATA_DIR, 'backups');
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `app-${new Date().toISOString().slice(0, 10)}.db`);
  if (!existsSync(file)) db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  const old = readdirSync(dir).filter((f) => /^app-\d{4}-\d\d-\d\d\.db$/.test(f)).sort().slice(0, -14);
  for (const f of old) rmSync(path.join(dir, f), { force: true });
  return file;
}

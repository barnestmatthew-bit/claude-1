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

  CREATE TABLE IF NOT EXISTS activity (           -- first-party usage for the owner's dashboard: what was done, never health values
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS activity_time ON activity(created_at);
  CREATE TABLE IF NOT EXISTS food_log (           -- what a member actually ate. Health data: only for their own progress, never ads
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day TEXT NOT NULL,                            -- YYYY-MM-DD
    meal TEXT NOT NULL,
    person TEXT NOT NULL,                         -- the name in their plan (one account can plan for several people)
    status TEXT NOT NULL,                         -- ate | skipped | other
    recipe_id TEXT, name TEXT,
    kcal REAL, p REAL, c REAL, f REAL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, day, meal, person)
  );
  CREATE TABLE IF NOT EXISTS weights (            -- health data, same rules as food_log
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    person TEXT NOT NULL,
    day TEXT NOT NULL,
    value REAL NOT NULL,
    unit TEXT NOT NULL DEFAULT 'lb',
    PRIMARY KEY (user_id, person, day)
  );
  CREATE TABLE IF NOT EXISTS spending (           -- what each week's groceries really cost
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    week TEXT NOT NULL,                           -- the Monday, YYYY-MM-DD
    budget REAL, planned REAL, spent REAL,
    store TEXT, note TEXT,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, week)
  );
  CREATE TABLE IF NOT EXISTS price_history (      -- every time a price you see or save changes
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    store_key TEXT NOT NULL, store TEXT,
    item TEXT NOT NULL, name TEXT,
    price REAL NOT NULL, source TEXT,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS price_history_item ON price_history(user_id, store_key, item, created_at);
  CREATE TABLE IF NOT EXISTS store_links (       -- a member's own store account (Kroger cart), from OAuth. Never shown or exported
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider TEXT NOT NULL,
    access_token TEXT, refresh_token TEXT, expires_at INTEGER,
    linked_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, provider)
  );
  CREATE TABLE IF NOT EXISTS table_members (      -- shared "Tables": a member uses the head's plan, recipes and logs
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    table_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, -- the head's user id
    role TEXT NOT NULL,                          -- partner | kid
    perms TEXT NOT NULL,                         -- JSON: {plan, recipes, order, logAll}
    person TEXT,                                 -- which person in the plan they are
    joined_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS settings (           -- server settings saved from the owner's setup page (sign-in keys)
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );
`);

// Columns added after the first version.
const userCols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
if (!userCols.includes('ads_consent')) db.exec('ALTER TABLE users ADD COLUMN ads_consent INTEGER');      // null = not asked, 1 = yes, 0 = no
if (!userCols.includes('ads_consent_at')) db.exec('ALTER TABLE users ADD COLUMN ads_consent_at INTEGER');
if (!userCols.includes('terms_version')) db.exec('ALTER TABLE users ADD COLUMN terms_version TEXT');       // which Terms they accepted
if (!userCols.includes('terms_at')) db.exec('ALTER TABLE users ADD COLUMN terms_at INTEGER');
if (!userCols.includes('order_terms_version')) db.exec('ALTER TABLE users ADD COLUMN order_terms_version TEXT'); // the separate ordering & cart filler terms
const inviteCols = db.prepare('PRAGMA table_info(invites)').all().map((c) => c.name);
if (!inviteCols.includes('table_id')) db.exec('ALTER TABLE invites ADD COLUMN table_id TEXT');     // a Table invite: joins this head's Table
if (!inviteCols.includes('table_role')) db.exec('ALTER TABLE invites ADD COLUMN table_role TEXT');
if (!userCols.includes('seen_updates')) db.exec('ALTER TABLE users ADD COLUMN seen_updates TEXT'); // JSON list of "what's new" videos watched
if (!userCols.includes('look')) db.exec('ALTER TABLE users ADD COLUMN look TEXT'); // {layout, colors}: the member's look, on every device
if (!userCols.includes('order_terms_at')) db.exec('ALTER TABLE users ADD COLUMN order_terms_at INTEGER');
if (!userCols.includes('shortcut_key')) db.exec('ALTER TABLE users ADD COLUMN shortcut_key TEXT'); // hash of the key inside this member's iPhone shortcut
if (!userCols.includes('shortcut_key_at')) db.exec('ALTER TABLE users ADD COLUMN shortcut_key_at INTEGER');

export const now = () => Date.now();
export const hash = (s) => createHash('sha256').update(String(s)).digest('hex');
export const token = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const newId = () => randomUUID();

// ------------------------------------------------------------------ users
export const users = {
  get: (id) => db.prepare('SELECT * FROM users WHERE id = ?').get(id),
  byEmail: (email) => db.prepare('SELECT * FROM users WHERE email = ?').get(String(email || '').trim()),
  byGoogle: (sub) => db.prepare('SELECT * FROM users WHERE google_sub = ?').get(sub),
  byShortcutKey: (key) => (/^mpk_[\w-]{20,}$/.test(String(key || '')) ? db.prepare('SELECT * FROM users WHERE shortcut_key = ?').get(hash(key)) || null : null),
  /** A new key for this member's iPhone shortcut: only its hash is kept, and the old shortcut stops working. */
  newShortcutKey(id) { const key = 'mpk_' + token(24); db.prepare('UPDATE users SET shortcut_key = ?, shortcut_key_at = ? WHERE id = ?').run(hash(key), now(), id); return key; },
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
      if (!['name', 'email', 'google_sub', 'last_seen', 'ads_consent', 'ads_consent_at', 'terms_version', 'terms_at', 'order_terms_version', 'order_terms_at', 'look', 'seen_updates'].includes(k)) continue;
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
  create({ createdBy, note = '', maxUses = 1, days = 14, tableId = null, tableRole = null }) {
    const code = token(12);
    db.prepare('INSERT INTO invites (code_hash, code_hint, created_by, note, max_uses, expires_at, created_at, table_id, table_role) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(hash(code), code.slice(0, 4), createdBy, String(note).slice(0, 80), Math.max(1, Math.min(+maxUses || 1, 100)), now() + days * 864e5, now(), tableId, tableRole);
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
  list: (createdBy) => db.prepare('SELECT code_hash AS id, code_hint, note, max_uses, uses, expires_at, created_at, revoked, table_role FROM invites WHERE created_by = ? ORDER BY created_at DESC LIMIT 50').all(createdBy),
  revoke: (id, createdBy) => db.prepare('UPDATE invites SET revoked = 1 WHERE code_hash = ? AND created_by = ?').run(id, createdBy),
};

// ------------------------------------------------------------------ shared Tables
// A Table is a head account plus its members. Members read and write the head's plan, recipes, prices and logs
// (server/index.js swaps in the head's id), within the permissions the head gives them. Their own account data
// stays put, untouched, and comes back if they leave.
const memberRow = (r) => r && { ...r, perms: JSON.parse(r.perms || '{}') };
export const tables = {
  membership: (userId) => memberRow(db.prepare('SELECT * FROM table_members WHERE user_id = ?').get(userId)),
  members: (tableId) => db.prepare('SELECT m.*, u.name, u.last_seen FROM table_members m JOIN users u ON u.id = m.user_id WHERE m.table_id = ? ORDER BY m.joined_at').all(tableId).map(memberRow),
  join(userId, tableId, role, perms, person = null) {
    db.prepare('INSERT INTO table_members (user_id, table_id, role, perms, person, joined_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET table_id = excluded.table_id, role = excluded.role, perms = excluded.perms, person = excluded.person, joined_at = excluded.joined_at')
      .run(userId, tableId, role, JSON.stringify(perms), person, now());
  },
  update(userId, tableId, { role, perms, person }) {
    const m = tables.membership(userId);
    if (!m || m.table_id !== tableId) return null;
    db.prepare('UPDATE table_members SET role = ?, perms = ?, person = ? WHERE user_id = ?')
      .run(role ?? m.role, JSON.stringify(perms ?? m.perms), person === undefined ? m.person : person, userId);
    return tables.membership(userId);
  },
  leave: (userId) => db.prepare('DELETE FROM table_members WHERE user_id = ?').run(userId),
};

// ------------------------------------------------------------------ feature switches (owner dashboard, Experimental)
export const flags = {
  get: (name) => db.prepare('SELECT value FROM settings WHERE key = ?').get('flag:' + name)?.value ?? null,
  set: (name, value) => db.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at').run('flag:' + name, String(value), now()),
};

// ------------------------------------------------------------------ email sign-in links
export const loginTokens = {
  create(email, inviteCodeHash = null) {
    const t = token();
    db.prepare('INSERT INTO login_tokens (token_hash, email, invite_code_hash, expires_at) VALUES (?, ?, ?, ?)')
      .run(hash(t), String(email).trim().toLowerCase(), inviteCodeHash, now() + 20 * 60e3);
    return t;
  },
  /** A one-time link that adds (and so proves) an email address on an existing account, then signs in. */
  forUserEmail(userId, email, minutes = 60) {
    const t = token();
    db.prepare('INSERT INTO login_tokens (token_hash, email, user_id, expires_at) VALUES (?, ?, ?, ?)').run(hash(t), String(email).trim().toLowerCase(), userId, now() + minutes * 60e3);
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

// ------------------------------------------------------------------ tracking
const DAY = /^\d{4}-\d\d-\d\d$/;
const num = (v) => (v == null || v === '' || !Number.isFinite(+v) ? null : Math.round(+v * 10) / 10);
const cents = (v) => (v == null || v === '' || !Number.isFinite(+v) ? null : Math.round(+v * 100) / 100);

/** Usage for the owner's dashboard: which features get used, by whom, when. No health values or content. */
export const activity = {
  add(userId, kind) { db.prepare('INSERT INTO activity (user_id, kind, created_at) VALUES (?, ?, ?)').run(userId || null, String(kind).slice(0, 40), now()); },
  forUser: (userId) => db.prepare('SELECT kind, created_at FROM activity WHERE user_id = ? ORDER BY created_at').all(userId),
};

export const foodLog = {
  /** status null removes the entry. */
  set(userId, e) {
    if (!DAY.test(e.day) || !e.meal || !e.person) throw Object.assign(new Error('day, meal and person required'), { status: 400 });
    if (!e.status) return db.prepare('DELETE FROM food_log WHERE user_id = ? AND day = ? AND meal = ? AND person = ?').run(userId, e.day, e.meal, e.person);
    if (!['ate', 'skipped', 'other'].includes(e.status)) throw Object.assign(new Error('Unknown status'), { status: 400 });
    db.prepare(`INSERT INTO food_log (user_id, day, meal, person, status, recipe_id, name, kcal, p, c, f, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, day, meal, person) DO UPDATE SET status = excluded.status, recipe_id = excluded.recipe_id, name = excluded.name,
      kcal = excluded.kcal, p = excluded.p, c = excluded.c, f = excluded.f, updated_at = excluded.updated_at`)
      .run(userId, e.day, String(e.meal).slice(0, 20), String(e.person).slice(0, 60), e.status, e.recipeId || null, e.name ? String(e.name).slice(0, 120) : null,
        e.status === 'skipped' ? 0 : num(e.kcal), e.status === 'skipped' ? 0 : num(e.p), e.status === 'skipped' ? 0 : num(e.c), e.status === 'skipped' ? 0 : num(e.f), now());
  },
  range: (userId, from, to) => db.prepare('SELECT day, meal, person, status, recipe_id AS recipeId, name, kcal, p, c, f FROM food_log WHERE user_id = ? AND day BETWEEN ? AND ? ORDER BY day').all(userId, from, to),
  all: (userId) => db.prepare('SELECT day, meal, person, status, name, kcal, p, c, f FROM food_log WHERE user_id = ? ORDER BY day').all(userId),
};

export const weights = {
  set(userId, { person, day, value, unit = 'lb' }) {
    if (!DAY.test(day) || !person) throw Object.assign(new Error('day and person required'), { status: 400 });
    const v = num(value);
    if (v == null) return db.prepare('DELETE FROM weights WHERE user_id = ? AND person = ? AND day = ?').run(userId, person, day);
    if (v <= 0 || v > 1500) throw Object.assign(new Error('That weight looks off'), { status: 400 });
    db.prepare('INSERT INTO weights (user_id, person, day, value, unit) VALUES (?, ?, ?, ?, ?) ON CONFLICT(user_id, person, day) DO UPDATE SET value = excluded.value, unit = excluded.unit')
      .run(userId, String(person).slice(0, 60), day, v, unit === 'kg' ? 'kg' : 'lb');
  },
  all: (userId) => db.prepare('SELECT person, day, value, unit FROM weights WHERE user_id = ? ORDER BY day').all(userId),
};

export const spending = {
  set(userId, w) {
    if (!DAY.test(w.week)) throw Object.assign(new Error('week required'), { status: 400 });
    db.prepare(`INSERT INTO spending (user_id, week, budget, planned, spent, store, note, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, week) DO UPDATE SET budget = COALESCE(excluded.budget, budget), planned = COALESCE(excluded.planned, planned),
      spent = excluded.spent, store = COALESCE(excluded.store, store), note = excluded.note, updated_at = excluded.updated_at`)
      .run(userId, w.week, cents(w.budget), cents(w.planned), cents(w.spent), w.store ? String(w.store).slice(0, 80) : null, w.note ? String(w.note).slice(0, 200) : null, now());
  },
  all: (userId) => db.prepare('SELECT week, budget, planned, spent, store, note FROM spending WHERE user_id = ? ORDER BY week').all(userId),
};

export const priceHistory = {
  /** Records a price only when it differs from the last one seen for that item at that store. Returns true if recorded. */
  record(userId, storeKey, store, item, name, price, source) {
    const p = Math.round(+price * 100) / 100;
    if (!(p > 0) || !item || !storeKey) return false;
    const last = db.prepare('SELECT price FROM price_history WHERE user_id = ? AND store_key = ? AND item = ? ORDER BY created_at DESC, id DESC LIMIT 1').get(userId, storeKey, item);
    if (last && Math.abs(last.price - p) < 0.005) return false;
    db.prepare('INSERT INTO price_history (user_id, store_key, store, item, name, price, source, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(userId, storeKey, store || null, item, name || null, p, source || null, now());
    return true;
  },
  /** Items whose latest price differs from the one before it, biggest change first. */
  changes(userId, limit = 30) {
    const rows = db.prepare('SELECT store_key, store, item, name, price, created_at FROM price_history WHERE user_id = ? ORDER BY created_at DESC, id DESC').all(userId);
    const seen = new Map();
    for (const r of rows) {
      const k = r.store_key + '|' + r.item;
      const s = seen.get(k);
      if (!s) seen.set(k, { ...r, prev: null });
      else if (s.prev == null) s.prev = r.price;
    }
    return [...seen.values()].filter((r) => r.prev != null).map((r) => ({ store: r.store, item: r.item, name: r.name, price: r.price, prev: r.prev, change: (r.price - r.prev) / r.prev, at: r.created_at }))
      .sort((a, b) => Math.abs(b.change) - Math.abs(a.change)).slice(0, limit);
  },
  all: (userId) => db.prepare('SELECT store, item, name, price, source, created_at FROM price_history WHERE user_id = ? ORDER BY created_at').all(userId),
};

// ------------------------------------------------------------------ server settings (owner setup page)
export const SETTING_KEYS = ['GMAIL_USER', 'GMAIL_APP_PASSWORD', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET',
  'INSTACART_API_KEY', 'INSTACART_ENV', 'KROGER_CLIENT_ID', 'KROGER_CLIENT_SECRET'];

export const storeLinks = {
  get: (userId, provider) => db.prepare('SELECT * FROM store_links WHERE user_id = ? AND provider = ?').get(userId, provider) || null,
  set(userId, provider, { access, refresh, expiresAt }) {
    db.prepare(`INSERT INTO store_links (user_id, provider, access_token, refresh_token, expires_at, linked_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, provider) DO UPDATE SET access_token = excluded.access_token, refresh_token = COALESCE(excluded.refresh_token, refresh_token), expires_at = excluded.expires_at`)
      .run(userId, provider, access, refresh, expiresAt, now());
  },
  remove: (userId, provider) => db.prepare('DELETE FROM store_links WHERE user_id = ? AND provider = ?').run(userId, provider),
};
export const settings = {
  get: (key) => db.prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value ?? null,
  /** Saves a setting and applies it to this running server. An empty value removes it. */
  set(key, value) {
    if (!SETTING_KEYS.includes(key)) return;
    const v = String(value ?? '').trim();
    if (!v) { db.prepare('DELETE FROM settings WHERE key = ?').run(key); delete process.env[key]; return; }
    db.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at').run(key, v, now());
    process.env[key] = v;
  },
};
// Saved settings fill in anything .env leaves blank (a value in .env always wins).
for (const k of SETTING_KEYS) if (!process.env[k] && settings.get(k)) process.env[k] = settings.get(k);

/** The owner's dashboard. Aggregates only: no meal, weight or other health values per member. */
export function adminStats({ weeks = 12 } = {}) {
  const t = now();
  const since = t - weeks * 7 * 864e5;
  const weekOf = (ms) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
  const weekList = []; for (let i = weeks - 1; i >= 0; i--) weekList.push(weekOf(t - i * 7 * 864e5));
  const bucket = (rows, key = 'created_at') => { const m = Object.fromEntries(weekList.map((w) => [w, 0])); for (const r of rows) { const w = weekOf(r[key]); if (w in m) m[w]++; } return weekList.map((w) => ({ week: w, n: m[w] })); };

  const members = db.prepare('SELECT id, name, is_admin, created_at, last_seen, ads_consent, terms_version, email IS NOT NULL AS email, google_sub IS NOT NULL AS google FROM users ORDER BY created_at').all();
  const act = db.prepare('SELECT user_id, kind, created_at FROM activity WHERE created_at >= ?').all(since);
  const byKind = {};
  for (const a of act) byKind[a.kind] = (byKind[a.kind] || 0) + 1;
  const perUser = {};
  for (const a of act) (perUser[a.user_id] ||= { actions: 0, last: 0 }), perUser[a.user_id].actions++, perUser[a.user_id].last = Math.max(perUser[a.user_id].last, a.created_at);
  const activeWithin = (days) => members.filter((m) => Math.max(m.last_seen || 0, perUser[m.id]?.last || 0) > t - days * 864e5).length;
  const weeklyActive = weekList.map((w) => {
    const start = new Date(w).getTime(); const end = start + 7 * 864e5;
    return { week: w, n: new Set(act.filter((a) => a.created_at >= start && a.created_at < end).map((a) => a.user_id)).size };
  });

  const ev = db.prepare('SELECT type, props FROM events WHERE created_at >= ?').all(since).map((e) => ({ type: e.type, props: JSON.parse(e.props) }));
  const count = (arr) => Object.entries(arr.reduce((m, x) => (x == null ? m : ((m[x] = (m[x] || 0) + 1), m)), {})).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => ({ k, n }));
  const budgets = ev.filter((e) => e.type === 'plan_built' && e.props.budget).map((e) => e.props.budget / Math.max(1, e.props.people || 1));
  const band = (b) => (b < 45 ? 'Under $45' : b < 85 ? '$45–85' : b < 130 ? '$85–130' : '$130+');

  const spend = db.prepare('SELECT user_id, week, budget, planned, spent, store FROM spending WHERE week >= ?').all(weekList[0]);
  const spendWeeks = weekList.map((w) => {
    const rows = spend.filter((s) => s.week === w && s.spent != null);
    const sum = (k) => rows.reduce((s, r) => s + (r[k] || 0), 0);
    return { week: w, members: rows.length, spent: sum('spent'), budget: sum('budget'), planned: sum('planned') };
  });
  const loggers = db.prepare('SELECT COUNT(DISTINCT user_id) AS n FROM food_log WHERE day >= ?').get(weekList[0]).n;
  const mealsLogged = db.prepare('SELECT COUNT(*) AS n FROM food_log WHERE day >= ?').get(weekList[0]).n;
  const weighers = db.prepare('SELECT COUNT(DISTINCT user_id) AS n FROM weights WHERE day >= ?').get(weekList[0]).n;
  const priceChanges = db.prepare('SELECT COUNT(*) AS n FROM price_history WHERE created_at >= ?').get(since).n;

  return {
    generatedAt: t, weeks: weekList,
    usage: {
      members: members.length, active7: activeWithin(7), active30: activeWithin(30),
      signups: bucket(members), weeklyActive, byKind,
      people: members.map((m) => ({ name: m.name, owner: !!m.is_admin, joined: m.created_at, lastSeen: Math.max(m.last_seen || 0, perUser[m.id]?.last || 0) || null,
        actions: perUser[m.id]?.actions || 0, signIn: m.google ? 'Google' : m.email ? 'Email' : 'Name only', terms: !!m.terms_version })),
    },
    ads: {
      optedIn: members.filter((m) => m.ads_consent === 1).length, declined: members.filter((m) => m.ads_consent === 0).length, notAsked: members.filter((m) => m.ads_consent == null).length,
      events: ev.length, byType: count(ev.map((e) => e.type)),
      chains: count(ev.filter((e) => e.type === 'store_used').map((e) => e.props.chain)),
      budgets: count(budgets.map(band)).sort((x, y) => ['Under $45', '$45–85', '$85–130', '$130+'].indexOf(x.k) - ['Under $45', '$45–85', '$85–130', '$130+'].indexOf(y.k)),
      mealsSaved: count(ev.filter((e) => e.type === 'recipe_saved').flatMap((e) => e.props.meals || [])),
      tags: count(ev.filter((e) => e.type === 'recipe_saved').flatMap((e) => e.props.tags || [])),
      creators: count(ev.filter((e) => e.type === 'recipe_saved' && e.props.creator).map((e) => '@' + e.props.creator)),
    },
    groceries: {
      weeks: spendWeeks, membersTracking: new Set(spend.filter((s) => s.spent != null).map((s) => s.user_id)).size,
      stores: count(spend.map((s) => s.store)), priceChanges,
    },
    eating: { membersLogging: loggers, mealsLogged, membersWeighing: weighers }, // counts only
  };
}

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
    termsAccepted: u.terms_version ? { version: u.terms_version, at: new Date(u.terms_at).toISOString() } : null,
    orderTermsAccepted: u.order_terms_version ? { version: u.order_terms_version, at: new Date(u.order_terms_at).toISOString() } : null,
    foodLog: foodLog.all(userId),
    weights: weights.all(userId),
    spending: spending.all(userId),
    priceHistory: priceHistory.all(userId),
    activity: activity.forUser(userId),
    table: (() => { const m = tables.membership(userId); return m ? { headName: users.get(m.table_id)?.name, role: m.role, person: m.person, joinedAt: new Date(m.joined_at).toISOString() } : null; })(),
    storeAccounts: db.prepare('SELECT provider, linked_at FROM store_links WHERE user_id = ?').all(userId), // which stores are connected (never the tokens)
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

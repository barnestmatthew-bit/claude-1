// "What's new" videos: short clips shown once to members who joined before the owner approved them (newer members get
// the intro, which already covers it). Nothing shows until the owner approves it on the dashboard's Experimental tab.
// Files live in public/media/ (not in git), like the intro. Approval is saved in settings as `update:<id>`.
import fs from 'node:fs';
import path from 'node:path';
import { db, users } from './db.js';

const MEDIA = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public', 'media');
export const UPDATES = {
  homescreen: {
    title: 'Put Meals on your home screen',
    about: 'How to add the app to an iPhone home screen, so it opens like an app. 27 seconds.',
    src: '/media/update-homescreen.mp4', poster: '/media/update-homescreen-poster.jpg',
    device: 'ios', // only offered on iPhones and iPads that aren't already running it from the home screen
    intro: '/media/intro-v2.mp4', // the intro with this part added, used for new members once approved
  },
};

const fileThere = (src) => !!src && fs.existsSync(path.join(MEDIA, path.basename(src)));
const getSetting = (k) => db.prepare('SELECT value FROM settings WHERE key = ?').get(k)?.value ?? null;
const setSetting = (k, v) => db.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at').run(k, v, Date.now());

/** When the owner approved it (ms), or 0. */
export const approvedAt = (id) => +getSetting('update:' + id) || 0;

export function approve(id, on) {
  if (!Object.hasOwn(UPDATES, id)) return false;
  if (on && !fileThere(UPDATES[id].src)) throw Object.assign(new Error('The video file is not on this server yet.'), { status: 409 });
  setSetting('update:' + id, on ? String(Date.now()) : '0');
  return true;
}

const seenList = (user) => { try { return JSON.parse(user?.seen_updates || '[]'); } catch { return []; } };

/** Approved videos this member hasn't seen and joined before (the newer intro covers it for everyone after). */
export function pendingFor(user) {
  const seen = seenList(user);
  return Object.entries(UPDATES)
    .filter(([id, u]) => { const at = approvedAt(id); return at && user.created_at < at && !seen.includes(id) && fileThere(u.src); })
    .map(([id, u]) => ({ id, title: u.title, src: u.src, poster: fileThere(u.poster) ? u.poster : null, device: u.device }));
}

export function markSeen(user, id) {
  if (!Object.hasOwn(UPDATES, id)) return false;
  const seen = seenList(user);
  if (!seen.includes(id)) users.update(user.id, { seen_updates: JSON.stringify([...seen, id]) });
  return true;
}

/** The intro to show: the newest approved version that's on disk. */
export function introSrc() {
  const u = Object.entries(UPDATES).filter(([id, x]) => approvedAt(id) && fileThere(x.intro)).sort((a, b) => approvedAt(b[0]) - approvedAt(a[0]))[0];
  return u ? u[1].intro : '/media/intro.mp4';
}

/** For the owner's dashboard. */
export function list() {
  const all = db.prepare('SELECT id, created_at, seen_updates FROM users').all();
  return Object.entries(UPDATES).map(([id, u]) => {
    const at = approvedAt(id);
    const due = at ? all.filter((x) => x.created_at < at) : all;
    return { id, title: u.title, about: u.about, src: u.src, ready: fileThere(u.src), introReady: fileThere(u.intro), approvedAt: at || null,
      members: due.length, seen: due.filter((x) => seenList(x).includes(id)).length };
  });
}

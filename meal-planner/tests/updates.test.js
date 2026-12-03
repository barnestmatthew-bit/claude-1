// "What's new" videos: nothing shows until approved; then only to members who joined before, once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { users, db } from '../server/db.js';
import * as updates from '../server/updates.js';

const media = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public', 'media');
const file = path.join(media, 'update-homescreen.mp4');

test('update videos wait for approval, then show once to earlier members only', (t) => {
  const made = !fs.existsSync(file);
  if (made) { fs.mkdirSync(media, { recursive: true }); fs.writeFileSync(file, 'x'); }
  t.after(() => { if (made) fs.rmSync(file); db.prepare("DELETE FROM settings WHERE key = 'update:homescreen'").run(); });
  const now = Date.now();
  db.prepare('INSERT INTO users (id, name, created_at) VALUES (?, ?, ?)').run('old-member', 'Old', now - 1e6);
  const old = () => users.get('old-member');
  assert.deepEqual(updates.pendingFor(old()), []);
  assert.ok(updates.approve('homescreen', true));
  db.prepare('INSERT INTO users (id, name, created_at) VALUES (?, ?, ?)').run('new-member', 'New', Date.now() + 1000);
  assert.equal(updates.pendingFor(old())[0].id, 'homescreen');
  assert.deepEqual(updates.pendingFor(users.get('new-member')), []);
  updates.markSeen(old(), 'homescreen');
  assert.deepEqual(updates.pendingFor(old()), []);
  updates.approve('homescreen', false);
  assert.equal(updates.approvedAt('homescreen'), 0);
});

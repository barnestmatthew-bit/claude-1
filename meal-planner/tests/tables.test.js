// Shared Tables and feature switches: who works on whose data, and what each member may do.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const db = await import('../server/db.js'); // a throwaway database under tests
const tables = await import('../server/tables.js');
const features = await import('../server/features.js');

const head = db.users.create({ name: 'Matt Head', isAdmin: true });
const partner = db.users.create({ name: 'Jess' });
const kid = db.users.create({ name: 'Theo' });
db.state.put(head.id, { people: [{ name: 'Matt' }, { name: 'Jess' }, { name: 'Theo' }] });

test('on your own, you are the head of your own Table with every permission', () => {
  const c = tables.context(partner);
  assert.equal(c.tid, partner.id);
  assert.equal(c.isHead, true);
  assert.ok(Object.values(c.perms).every(Boolean));
});

test('a Table invite joins the head: partner edits, kid views, person matched by first name', () => {
  const pCode = db.invites.create({ createdBy: head.id, tableId: head.id, tableRole: 'partner' });
  const kCode = db.invites.create({ createdBy: head.id, tableId: head.id, tableRole: 'kid' });
  assert.equal(tables.joinFromInvite(partner, db.invites.valid(pCode)), null);
  assert.equal(tables.joinFromInvite(kid, db.invites.valid(kCode)), null);
  const p = tables.context(partner), k = tables.context(kid);
  assert.equal(p.tid, head.id);
  assert.equal(k.tid, head.id);
  assert.equal(p.person, 'Jess');
  assert.equal(k.person, 'Theo');
  assert.deepEqual(p.perms, { plan: true, recipes: true, order: true, logAll: true });
  assert.deepEqual(k.perms, { plan: false, recipes: false, order: false, logAll: false });
  assert.equal(tables.describe(head).members.length, 2);
});

test('the head can turn single permissions on for a member', () => {
  db.tables.update(kid.id, head.id, { perms: tables.cleanPerms({ ...tables.context(kid).perms, recipes: true }, 'kid') });
  assert.equal(tables.context(kid).perms.recipes, true);
  assert.equal(tables.context(kid).perms.plan, false);
  assert.equal(db.tables.update(kid.id, partner.id, { role: 'partner' }), null, 'only the head of that Table can change it');
});

test('someone heading a Table with members cannot join another; you cannot join your own', () => {
  const other = db.users.create({ name: 'Other' });
  const code = db.invites.create({ createdBy: other.id, tableId: other.id, tableRole: 'partner' });
  assert.match(tables.joinFromInvite(head, db.invites.valid(code)), /already have people/);
  const own = db.invites.create({ createdBy: head.id, tableId: head.id, tableRole: 'kid' });
  assert.match(tables.joinFromInvite(head, db.invites.valid(own)), /your own Table/);
});

test('leaving brings back your own data; deleting the head frees the members', () => {
  db.tables.leave(partner.id);
  assert.equal(tables.context(partner).tid, partner.id);
  const temp = db.users.create({ name: 'Temp head' });
  const code = db.invites.create({ createdBy: temp.id, tableId: temp.id, tableRole: 'partner' });
  tables.joinFromInvite(partner, db.invites.valid(code));
  assert.equal(tables.context(partner).tid, temp.id);
  db.users.remove(temp.id);
  assert.equal(tables.context(partner).tid, partner.id);
});

test('feature switches: new features are owner-only until set to Everyone', () => {
  assert.equal(features.mode('sphere'), 'owner');
  assert.equal(features.on('sphere', head), true);
  assert.equal(features.on('sphere', kid), false);
  assert.ok(features.set('sphere', 'all'));
  assert.equal(features.on('sphere', kid), true);
  assert.ok(features.set('sphere', 'off'));
  assert.equal(features.on('sphere', head), false);
  assert.equal(features.set('sphere', 'maybe'), false);
  assert.equal(features.set('nope', 'all'), false);
});

// Shared "Tables": a head account and the family or friends linked to it. Everyone at a Table uses the head's plan,
// recipe book, prices and food log; what each member may change is up to the head:
//   plan     edit the week, people, targets, budget and the grocery list
//   recipes  add, import, create and delete recipes
//   order    send the list to a store or fill a cart
//   logAll   log meals and weight for everyone (off: only for themselves)
// Members' own account data is left alone while they're at a Table and is back if they leave.
import { tables, users, state } from './db.js';

export const PERMS = ['plan', 'recipes', 'order', 'logAll'];
export const ROLES = {
  partner: { label: 'Partner', perms: { plan: true, recipes: true, order: true, logAll: true } },
  kid: { label: 'View only', perms: { plan: false, recipes: false, order: false, logAll: false } },
};
const ALL = Object.fromEntries(PERMS.map((k) => [k, true]));

export const isRole = (r) => Object.hasOwn(ROLES, r);
export function cleanPerms(perms, role) {
  const base = ROLES[role]?.perms || ROLES.kid.perms;
  return Object.fromEntries(PERMS.map((k) => [k, typeof perms?.[k] === 'boolean' ? perms[k] : base[k]]));
}

/** Whose data this account works on, and what it may do there. */
export function context(user) {
  const m = tables.membership(user.id);
  const head = m && users.get(m.table_id);
  if (!m || !head) return { tid: user.id, isHead: true, role: 'head', perms: ALL, person: null, headName: user.name };
  return { tid: head.id, isHead: false, role: m.role, perms: cleanPerms(m.perms, m.role), person: m.person, headName: head.name };
}

/** Which person in the head's plan this member is: a name match, else none (the head can pick later). */
export function matchPerson(tableId, name) {
  const people = state.get(tableId).state?.people || [];
  const first = (s) => String(s || '').trim().split(/\s+/)[0].toLowerCase();
  return people.find((p) => first(p.name) === first(name))?.name || null;
}

/** Joins the Table a Table invite points to. Returns an error message, or null when joined (or not a Table invite). */
export function joinFromInvite(user, inv) {
  if (!inv?.table_id) return null;
  if (inv.table_id === user.id) return 'That is your own Table.';
  if (!users.get(inv.table_id)) return 'That Table no longer exists.';
  if (tables.members(user.id).length) return 'You already have people at your own Table. Remove them first, then join.';
  const role = isRole(inv.table_role) ? inv.table_role : 'kid';
  tables.join(user.id, inv.table_id, role, ROLES[role].perms, matchPerson(inv.table_id, user.name));
  return null;
}

/** The Table as this account sees it (for /api/me and the Table panel). */
export function describe(user, ctx = context(user)) {
  const out = { id: ctx.tid, isHead: ctx.isHead, role: ctx.role, roleLabel: ROLES[ctx.role]?.label || 'Head', perms: ctx.perms, person: ctx.person, headName: ctx.headName };
  if (ctx.isHead) out.members = tables.members(user.id).map((m) => ({ id: m.user_id, name: m.name, role: m.role, perms: cleanPerms(m.perms, m.role), person: m.person, joinedAt: m.joined_at, lastSeen: m.last_seen }));
  return out;
}

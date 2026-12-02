// Tracking, terms, settings and email: storage rules and the privacy promises around them.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const db = await import('../server/db.js'); // a throwaway database under tests
const { buildMessage } = await import('../server/mail.js');

const owner = db.users.create({ name: 'Owner', isAdmin: true });
const ana = db.users.create({ name: 'Ana' });

test('food log: set, change, skip and remove an entry', () => {
  db.foodLog.set(ana.id, { day: '2026-12-01', meal: 'dinner', person: 'Ana', status: 'ate', recipeId: 'r1', name: 'Chili', kcal: 640.44, p: 41, c: 60, f: 20 });
  let rows = db.foodLog.range(ana.id, '2026-12-01', '2026-12-01');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kcal, 640.4);
  db.foodLog.set(ana.id, { day: '2026-12-01', meal: 'dinner', person: 'Ana', status: 'skipped', kcal: 640 });
  rows = db.foodLog.range(ana.id, '2026-12-01', '2026-12-01');
  assert.equal(rows[0].status, 'skipped');
  assert.equal(rows[0].kcal, 0, 'a skipped meal counts zero calories');
  db.foodLog.set(ana.id, { day: '2026-12-01', meal: 'dinner', person: 'Ana', status: null });
  assert.equal(db.foodLog.range(ana.id, '2026-12-01', '2026-12-01').length, 0);
  assert.throws(() => db.foodLog.set(ana.id, { day: 'yesterday', meal: 'dinner', person: 'Ana', status: 'ate' }));
  assert.throws(() => db.foodLog.set(ana.id, { day: '2026-12-01', meal: 'dinner', person: 'Ana', status: 'devoured' }));
});

test('weights: one per person per day, rejects nonsense, blank removes', () => {
  db.weights.set(ana.id, { person: 'Ana', day: '2026-12-01', value: 150.26, unit: 'lb' });
  db.weights.set(ana.id, { person: 'Ana', day: '2026-12-01', value: 149.8, unit: 'lb' });
  assert.deepEqual(db.weights.all(ana.id).map((w) => w.value), [149.8]);
  assert.throws(() => db.weights.set(ana.id, { person: 'Ana', day: '2026-12-02', value: -3 }));
  db.weights.set(ana.id, { person: 'Ana', day: '2026-12-01', value: '' });
  assert.equal(db.weights.all(ana.id).length, 0);
});

test('spending keeps budget and store when only the amount changes', () => {
  db.spending.set(ana.id, { week: '2026-11-30', budget: 75, planned: 68.2, spent: 71.5, store: 'Aldi' });
  db.spending.set(ana.id, { week: '2026-11-30', spent: 73.25 });
  const [w] = db.spending.all(ana.id);
  assert.equal(w.spent, 73.25, 'money keeps its cents');
  assert.equal(w.budget, 75);
  assert.equal(w.store, 'Aldi');
});

test('price history records only changes and reports the biggest moves', () => {
  assert.equal(db.priceHistory.record(ana.id, 'aldi:1', 'Aldi', 'eggs', 'Eggs', 3.49, 'live'), true);
  assert.equal(db.priceHistory.record(ana.id, 'aldi:1', 'Aldi', 'eggs', 'Eggs', 3.49, 'live'), false, 'same price is not a change');
  db.priceHistory.record(ana.id, 'aldi:1', 'Aldi', 'eggs', 'Eggs', 4.19, 'live');
  db.priceHistory.record(ana.id, 'aldi:1', 'Aldi', 'milk', 'Milk', 2.99, 'live');
  const ch = db.priceHistory.changes(ana.id);
  assert.equal(ch.length, 1, 'milk has only one price, so no change yet');
  assert.equal(ch[0].item, 'eggs');
  assert.equal(ch[0].prev, 3.49);
  assert.ok(Math.abs(ch[0].change - 0.2006) < 0.001);
});

test('terms acceptance is stored per user', () => {
  db.users.update(ana.id, { terms_version: '2026-12-01', terms_at: Date.now() });
  assert.equal(db.users.get(ana.id).terms_version, '2026-12-01');
});

test('owner dashboard shows counts but never anyone\'s meals, weights or spending on their own', () => {
  db.foodLog.set(ana.id, { day: new Date().toISOString().slice(0, 10), meal: 'lunch', person: 'Ana', status: 'ate', name: 'Secret salad', kcal: 512 });
  db.weights.set(ana.id, { person: 'Ana', day: new Date().toISOString().slice(0, 10), value: 151.3 });
  db.activity.add(ana.id, 'plan_built');
  db.activity.add(ana.id, 'meal_logged');
  const s = db.adminStats({ weeks: 4 });
  assert.equal(s.usage.members, 2);
  assert.equal(s.usage.byKind.plan_built, 1);
  assert.equal(s.eating.membersLogging, 1);
  assert.equal(s.eating.membersWeighing, 1);
  const text = JSON.stringify(s);
  for (const secret of ['Secret salad', '512', '151.3']) assert.ok(!text.includes(secret), `dashboard leaked ${secret}`);
});

test('ad events are only recorded for members who opted in', () => {
  db.events.track(db.users.get(ana.id), 'plan_built', { budget: 75 });
  assert.equal(db.events.forUser(ana.id).length, 0);
  db.users.update(ana.id, { ads_consent: 1 });
  db.events.track(db.users.get(ana.id), 'plan_built', { budget: 75, kcal: 2000 });
  const [e] = db.events.forUser(ana.id);
  assert.equal(e.props.budget, 75);
  assert.equal(e.props.kcal, undefined, 'health keys are stripped');
});

test('settings apply to the running server and can be removed', () => {
  delete process.env.GMAIL_USER;
  db.settings.set('GMAIL_USER', 'me@gmail.com');
  assert.equal(process.env.GMAIL_USER, 'me@gmail.com');
  db.settings.set('NOT_A_SETTING', 'x');
  assert.equal(db.settings.get('NOT_A_SETTING'), null, 'only known keys are stored');
  db.settings.set('GMAIL_USER', '');
  assert.equal(process.env.GMAIL_USER, undefined);
});

test('data export includes the tracking data', () => {
  const x = db.exportUser(ana.id);
  assert.ok(Array.isArray(x.foodLog) && x.foodLog.length);
  assert.ok(Array.isArray(x.weights) && x.weights.length);
  assert.ok(Array.isArray(x.spending) && x.spending.length);
  assert.ok(Array.isArray(x.priceHistory) && x.priceHistory.length);
  assert.ok(x.termsAccepted);
});

test('deleting a member deletes their tracking data too', () => {
  const bo = db.users.create({ name: 'Bo' });
  db.foodLog.set(bo.id, { day: '2026-12-01', meal: 'lunch', person: 'Bo', status: 'ate', kcal: 400 });
  db.weights.set(bo.id, { person: 'Bo', day: '2026-12-01', value: 170 });
  db.spending.set(bo.id, { week: '2026-11-30', spent: 50 });
  db.users.remove(bo.id);
  assert.equal(db.foodLog.all(bo.id).length, 0);
  assert.equal(db.weights.all(bo.id).length, 0);
  assert.equal(db.spending.all(bo.id).length, 0);
});

test('email messages cannot have headers injected and carry both text and HTML', () => {
  const m = buildMessage({ from: 'me@gmail.com', fromName: 'Meal\r\nBcc: x@evil.com', to: 'a@b.co\r\nBcc: y@evil.com', subject: 'Héllo\nBcc: z@evil.com', html: '<p>Hi <b>there</b></p>' });
  assert.ok(!/^Bcc:/mi.test(m), 'no injected Bcc header');
  assert.match(m, /^Subject: =\?UTF-8\?B\?/m, 'non-ASCII subject is encoded');
  assert.match(m, /Content-Type: text\/plain/);
  assert.match(m, /Content-Type: text\/html/);
  assert.ok(m.split('\r\n').every((l) => l.length <= 998), 'SMTP line length limit');
});

test('owner account is unaffected by member deletes', () => { assert.ok(db.users.get(owner.id)); });

test('One Tap shows only when Google is set up, and never auto-signs-in right after signing out', async () => {
  const { loginPage } = await import('../server/auth.js');
  delete process.env.GOOGLE_CLIENT_ID; delete process.env.GOOGLE_CLIENT_SECRET;
  assert.ok(!loginPage().includes('g_id_onload'), 'no One Tap without keys');
  process.env.GOOGLE_CLIENT_ID = 'test-client.apps.googleusercontent.com'; process.env.GOOGLE_CLIENT_SECRET = 'test-secret';
  const page = loginPage();
  assert.match(page, /data-client_id="test-client\.apps\.googleusercontent\.com"/);
  assert.match(page, /data-auto_select="true"/);
  assert.ok(!page.includes('test-secret'), 'the secret never reaches the page');
  const out = loginPage({ signedOut: true });
  assert.match(out, /data-auto_select="false"/);
  assert.match(out, /disableAutoSelect/);
  delete process.env.GOOGLE_CLIENT_ID; delete process.env.GOOGLE_CLIENT_SECRET;
});

test('the Terms screen starts personalized offers on for new members, and keeps an earlier no', async () => {
  const { termsHtml } = await import('../public/members.js');
  const on = (adsConsent) => /id="tm-ads" checked/.test(termsHtml({ adsConsent }));
  assert.equal(on(null), true, 'new member: on by default');
  assert.equal(on(true), true);
  assert.equal(on(false), false, 'someone who said no stays off');
  globalThis.navigator ??= {};
  const had = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: { globalPrivacyControl: true }, configurable: true });
  try { assert.equal(on(null), false, 'Global Privacy Control starts it off'); }
  finally { if (had) Object.defineProperty(globalThis, 'navigator', had); }
});

// Costco, Harris Teeter, Aldi and Food Lion: priced from your receipts (or Kroger's API for Harris Teeter),
// ordered through every pickup and delivery route they have (lib/shop-links.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHAINS, searchTerm, listText } from '../lib/shop-links.js';
import { PROVIDERS, providerList, priceAtStore, compareStores } from '../server/stores/index.js';
import { isHT } from '../server/stores/harristeeter.js';
import * as pricebook from '../server/stores/pricebook.js';
import * as db from '../server/db.js';

test('all four stores are price chains, and work without any keys', async () => {
  delete process.env.KROGER_CLIENT_ID;
  for (const id of ['costco', 'harristeeter', 'aldi', 'foodlion']) {
    const p = providerList().find((x) => x.id === id);
    assert.ok(p, id);
    assert.equal(p.available, true, id);
    assert.equal(p.live, false, `${id} has no live feed without keys`);
    const [store] = await PROVIDERS[id].findStores({});
    assert.equal(store.id, '');
    assert.equal(pricebook.storeKey(id, store.id, store.name), `${id}:area`);
  }
});

test('every store has pickup and delivery routes, each with a link that opens', () => {
  for (const [id, c] of Object.entries(CHAINS)) {
    const ways = new Set(c.services.flatMap((s) => s.ways));
    assert.ok(ways.has('delivery'), `${id} delivers`);
    if (id !== 'costco') assert.ok(ways.has('pickup'), `${id} has pickup`);
    for (const s of c.services) {
      assert.match(s.home, /^https:\/\//, `${id}/${s.id}`);
      if (s.find) assert.match(s.find('olive oil'), /^https:\/\/.*olive(%20|\+)oil/, `${id}/${s.id} search`);
    }
  }
  assert.ok(CHAINS.costco.services.length >= 5);
});

test('list items become clean search words and a pasteable list', () => {
  assert.equal(searchTerm({ name: 'Chicken breast, boneless skinless' }), 'chicken breast');
  assert.equal(searchTerm({ name: 'Rice (long grain)' }), 'rice');
  assert.equal(listText([{ name: 'Eggs, large', amount: '1 dozen' }, { name: 'Milk' }]), '• Eggs (1 dozen)\n• Milk');
});

test('Harris Teeter locations are picked out of the Kroger family', () => {
  assert.ok(isHT({ chain: 'HARRISTEETER', name: 'Harris Teeter - Cary' }));
  assert.ok(isHT({ chain: 'HT', name: 'Store 123' }));
  assert.ok(!isHT({ chain: 'KROGER', name: 'Kroger Marketplace' }));
});

test('a receipt-priced chain uses your price book, and joins the comparison only once you have prices there', async () => {
  const u = db.users.create({ name: 'Costco shopper' });
  const list = { total: 10, items: [{ key: 'eggs', name: 'Eggs', grams: 600, search: 'eggs', price: 4, pantry: false, packages: 1 }] };
  const before = await compareStores(list, { zip: '27601', mode: 'value' }, u.id);
  assert.ok(!before.some((r) => r.provider === 'costco'), 'no Costco row without Costco prices');
  await pricebook.setPrices(u.id, 'costco:area', 'Costco', [{ key: 'eggs', price: 2.5, grams: 600, label: 'Kirkland eggs 24 ct', source: 'receipt' }]);
  const priced = await priceAtStore(list, { provider: 'costco', id: '', name: 'Costco' }, 'value', u.id);
  assert.equal(priced.source, 'book');
  assert.equal(priced.items[0].priceSource !== 'estimate', true);
  const after = await compareStores(list, { zip: '27601', mode: 'value' }, u.id);
  const row = after.find((r) => r.provider === 'costco');
  assert.ok(row && !row.error && row.mine === 1);
});

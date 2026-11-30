import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.KROGER_CLIENT_ID = 'id';
process.env.KROGER_CLIENT_SECRET = 'secret';
const kroger = await import('../server/stores/kroger.js');
const { priceList } = await import('../server/stores/pricing.js');

const calls = [];
globalThis.fetch = async (url, init) => {
  const u = new URL(url);
  calls.push(u.pathname + u.search);
  const json = (o) => new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } });
  if (u.pathname.endsWith('/oauth2/token')) {
    assert.match(init.headers.Authorization, /^Basic /);
    return json({ access_token: 'tok', expires_in: 1800 });
  }
  if (u.pathname.endsWith('/locations')) {
    return json({ data: [{ locationId: '01400943', name: 'Kroger Vine St', chain: 'KROGER', address: { addressLine1: '1 Main', city: 'Cincinnati', state: 'OH', zipCode: '45202' } }] });
  }
  if (u.pathname.endsWith('/products')) {
    const term = u.searchParams.get('filter.term');
    if (term.includes('chicken')) return json({ data: [
      { productId: 'A', description: 'Name Brand Chicken Breast', brand: 'Tyson', productPageURI: '/p/a/A', items: [{ size: '2.5 lb', soldBy: 'UNIT', price: { regular: 12.99, promo: 0 } }] },
      { productId: 'B', description: 'Boneless Skinless Chicken Breast', brand: 'Kroger', productPageURI: '/p/b/B', items: [{ size: '3 lb', soldBy: 'UNIT', price: { regular: 9.99, promo: 8.49 } }] },
    ] });
    if (term.includes('banana')) return json({ data: [
      { productId: 'C', description: 'Bananas', brand: '', items: [{ size: '1 lb', soldBy: 'WEIGHT', price: { regular: 0.59 } }] },
    ] });
    return json({ data: [] });
  }
  return new Response('{}', { status: 404 });
};

const list = {
  items: [
    { key: 'chicken_breast', name: 'Chicken breast', grams: 2500, search: 'boneless skinless chicken breast', price: 17.98, pantry: false },
    { key: 'banana', name: 'Bananas', grams: 1000, search: 'banana', each: 118, price: 2.3, pantry: false },
    { key: 'pesto', name: 'Pesto', grams: 100, search: 'basil pesto', price: 3.99, pantry: false },
  ],
};
const store = { id: '01400943' };
const search = (term) => kroger.search(term, store);

test('finds stores near a ZIP', async () => {
  const stores = await kroger.findStores({ zip: '45202' });
  assert.equal(stores[0].id, '01400943');
  assert.ok(calls.some((c) => c.includes('filter.zipCode.near=45202')));
});

test('value mode picks the cheapest relevant product and buys enough', async () => {
  const out = await priceList(list, { search, mode: 'value' });
  const chicken = out.items[0];
  assert.equal(chicken.product.productId, 'B');   // 2 × 3 lb at $8.49 sale beats 3 × 2.5 lb at $12.99
  assert.equal(chicken.packages, 2);
  assert.equal(chicken.price, 16.98);
  assert.ok(chicken.product.onSale);
  const banana = out.items[1];                  // sold by weight: 1000 g ≈ 2.25 lb
  assert.equal(banana.packages, 2.25);
  assert.ok(Math.abs(banana.price - 0.59 * 2.25) < 1e-9);
  assert.equal(out.items[2].priceSource, 'estimate'); // not found → keeps the estimate
  assert.equal(out.liveCount, 2);
  assert.ok(calls.some((c) => c.includes('filter.locationId=01400943')));
});

test('match mode takes the top search result', async () => {
  const out = await priceList(list, { search, mode: 'match' });
  assert.equal(out.items[0].product.productId, 'A');
  assert.equal(out.items[0].packages, 3);
});

test('your price book beats live prices', async () => {
  const book = { chicken_breast: { price: 7.5, grams: 1361, label: '3 lb', date: new Date().toISOString(), source: 'receipt' } };
  const out = await priceList(list, { search, book, mode: 'value' });
  assert.equal(out.items[0].priceSource, 'mine');
  assert.equal(out.items[0].price, 15);
  assert.equal(out.mineCount, 1);
});

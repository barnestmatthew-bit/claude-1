// Ordering: building the Instacart list, the Walmart cart link and the Kroger cart items.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toBuy, measurement, instacartPayload, walmartItemId, walmartCartUrl, krogerCartItems } from '../server/order.js';

const apples = { key: 'apple', name: 'Apples', amount: '5.5 × apple', packages: 1, product: { url: 'https://www.walmart.com/ip/Fresh-Gala-Apples-3-lb-Bag/44390958', size: '3 lb bag', soldBy: 'UNIT' } };
const yogurt = { key: 'yogurt', name: 'Greek yogurt, nonfat plain', amount: '840 g', packages: 2, packageLabel: '32 oz', product: { productId: '0007047000310', size: '32 oz' } };
const garlic = { key: 'garlic', name: 'Garlic', amount: '3 cloves', packages: 1, packageLabel: '' };
const beef = { key: 'beef', name: 'Ground beef', packages: 3, product: { productId: '123456789', soldBy: 'WEIGHT', size: '1 lb' } };

test('only items not already in the kitchen are ordered', () => {
  assert.deepEqual(toBuy([apples, yogurt, garlic], { yogurt: true }).map((i) => i.key), ['apple', 'garlic']);
  assert.deepEqual(toBuy(null), []);
});

test('package sizes become Instacart measurements for the whole amount', () => {
  assert.deepEqual(measurement(apples), { quantity: 3, unit: 'lb' });
  assert.deepEqual(measurement(yogurt), { quantity: 64, unit: 'oz' });
  assert.deepEqual(measurement(garlic), { quantity: 1, unit: 'package' });
  assert.deepEqual(measurement({ packages: 2, packageLabel: '12 ct' }), { quantity: 24, unit: 'each' });
});

test('the Instacart list uses plain search names and shows the amount', () => {
  const p = instacartPayload([apples, yogurt], { title: 'This week', linkback: 'https://app.example/#groceries' });
  assert.equal(p.link_type, 'shopping_list');
  assert.equal(p.line_items[1].name, 'Greek yogurt', 'drops the ", nonfat plain" detail from the search term');
  assert.equal(p.line_items[0].display_text, 'Apples (5.5 × apple)');
  assert.equal(p.landing_page_configuration.partner_linkback_url, 'https://app.example/#groceries');
});

test('Walmart item ids come from the product id or its walmart.com/ip link', () => {
  assert.equal(walmartItemId(apples.product), '44390958');
  assert.equal(walmartItemId({ productId: '987654321' }), '987654321');
  assert.equal(walmartItemId({ url: 'https://www.walmart.com/search?q=garlic' }), null);
  assert.equal(walmartItemId(null), null);
});

test('the Walmart cart link carries ids and quantities, skipping items without a Walmart product', () => {
  const r = walmartCartUrl([apples, garlic, beef, { ...apples, packages: 2, product: { url: 'https://www.walmart.com/ip/x/111111' } }]);
  assert.equal(r.url, 'https://www.walmart.com/sc/cart/addToCart?items=44390958_1,123456789_1,111111_2');
  assert.equal(r.included, 3);
  assert.deepEqual(r.skipped, ['Garlic']);
  assert.equal(walmartCartUrl([garlic]).url, null);
});

test('Kroger cart items use UPCs and the chosen pickup or delivery', () => {
  const r = krogerCartItems([yogurt, apples], 'DELIVERY');
  assert.deepEqual(r.items, [{ upc: '0007047000310', quantity: 2, modality: 'DELIVERY' }]);
  assert.deepEqual(r.skipped, ['Apples']);
  assert.equal(krogerCartItems([yogurt], 'anything else').items[0].modality, 'PICKUP');
});

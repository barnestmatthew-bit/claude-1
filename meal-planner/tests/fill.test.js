// The Fill my cart hand-off: the list packed into the store's address, and the filler packed into a bookmark.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fillCode } from '../lib/shop-links.js';
import { isFillSite } from '../server/fill.js';

const unpack = (code) => JSON.parse(Buffer.from(code.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));

test('the list packs into a URL-safe code the filler can read', () => {
  const code = fillCode('foodlion', [{ name: 'Chicken breast, boneless', packages: 2.4 }, { name: 'Jalapeño' }, { name: '' }]);
  assert.match(code, /^[\w-]+$/);
  assert.deepEqual(unpack(code), { v: 1, s: 'foodlion', i: [['Chicken breast', 'chicken breast', 2], ['Jalapeño', 'jalapeño', 1]] });
});

test('a full week’s list stays a reasonable address length', () => {
  const items = Array.from({ length: 40 }, (_, k) => ({ name: `Ingredient number ${k}, chopped`, packages: 2 }));
  assert.ok(fillCode('aldi', items).length < 4000);
});

test('only the stores the filler knows', () => {
  assert.ok(isFillSite('aldi') && isFillSite('costco-sameday') && isFillSite('foodlion'));
  assert.ok(!isFillSite('kroger') && !isFillSite('toString'));
});

test('the bookmark version of the filler is still valid JavaScript', () => {
  // Same packing as public/order.js: drop comment lines and indentation, keep newlines.
  const src = readFileSync(new URL('../public/fill.js', import.meta.url), 'utf8');
  const packed = src.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('//')).join('\n');
  assert.doesNotThrow(() => new Function(packed));
  assert.ok(`javascript:${encodeURIComponent(packed)}`.length < 40000);
});

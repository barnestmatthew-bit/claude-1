// The store websites aren't reachable from CI, so these use recorded response shapes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSize, chooseProduct, priceList, StoreBlockedError } from '../server/stores/pricing.js';
import * as target from '../server/stores/target.js';
import * as walmart from '../server/stores/walmart.js';
import * as aldi from '../server/stores/aldi.js';
import { parseReceipt, expandLine } from '../server/stores/receipt.js';

test('parses package sizes from size fields and product titles', () => {
  assert.equal(Math.round(parseSize('16 oz')), 454);
  assert.equal(Math.round(parseSize('1/2 gal')), 1893);
  assert.equal(Math.round(parseSize('2 lb')), 907);
  assert.equal(parseSize('12 ct', 50), 600);
  assert.equal(Math.round(parseSize('32 fl oz')), 946);
  assert.equal(parseSize('each', 118), 118);
  assert.equal(parseSize('mystery'), null);
  assert.equal(Math.round(parseSize('Good & Gather 2% Reduced Fat Milk - 0.5gal')), 1893);
  assert.equal(Math.round(parseSize('93/7 Ground Turkey - 1lb')), 454);
  assert.equal(Math.round(parseSize('Great Value Large White Eggs, 12 Count', 50)), 600);
  assert.equal(Math.round(parseSize('Peanut Butter, 16 Ounce')), 454);
});

test('Target product search results normalise', () => {
  const p = target.toProduct({
    tcin: '13276134',
    item: { product_description: { title: 'Boneless &#38; Skinless Chicken Breasts - 2.5lbs - Good &#38; Gather&#8482;' }, primary_brand: { name: 'Good & Gather' }, enrichment: { buy_url: 'https://www.target.com/p/-/A-13276134' } },
    price: { current_retail: 9.49, reg_retail: 10.99, formatted_current_price: '$9.49' },
  });
  assert.equal(p.description, 'Boneless & Skinless Chicken Breasts');
  assert.equal(p.size, '2.5lbs');
  assert.equal(p.price, 9.49);
  assert.equal(p.regularPrice, 10.99);
  const pick = chooseProduct([p], { grams: 2000, search: 'chicken' }, 'value');
  assert.equal(pick.qty, 2);
});

test('Target produce sold per pound', () => {
  const p = target.toProduct({ tcin: '1', item: { product_description: { title: 'Bananas - each' } }, price: { current_retail: 0.25, formatted_current_price: '$0.25', formatted_current_price_type: 'each' } });
  assert.equal(p.soldBy, 'UNIT');
  assert.equal(chooseProduct([p], { grams: 600, each: 118 }, 'value').qty, 6);
});

test('Walmart search page JSON is read, and bot checks are detected', () => {
  const data = { props: { pageProps: { initialData: { searchResult: { itemStacks: [{ items: [
    { __typename: 'AdPlaceholder' },
    { __typename: 'Product', usItemId: '10450114', name: 'Great Value 2% Reduced Fat Milk, Half Gallon, 64 fl oz', brand: 'Great Value', canonicalUrl: '/ip/x/10450114?a=1', priceInfo: { currentPrice: { price: 2.68, priceString: '$2.68' } }, availabilityStatusV2: { value: 'IN_STOCK' } },
  ] }] } } } } };
  const html = `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script></html>`;
  const [p] = walmart.parseSearchPage(html);
  assert.equal(p.price, 2.68);
  assert.equal(p.url, 'https://www.walmart.com/ip/x/10450114');
  assert.equal(Math.round(parseSize(p.description)), 1892);
  assert.throws(() => walmart.parseSearchPage('<html>Robot or human? Activate and hold the button</html>'), StoreBlockedError);
});

test('Aldi product search results normalise', () => {
  const p = aldi.toProduct({ sku: '0000000000001', name: 'Greek Nonfat Plain Yogurt', brandName: 'Friendly Farms', sellingSize: '32 oz', urlSlugText: 'friendly-farms-greek-yogurt', price: { amount: 349, amountRelevantDisplay: '$3.49' } });
  assert.equal(p.price, 3.49);
  assert.equal(Math.round(parseSize(p.size)), 907);
});

test('a blocked store stops after the first failure and falls back to estimates', async () => {
  let n = 0;
  const search = async () => { n++; throw new StoreBlockedError('Walmart blocked the request'); };
  const list = { items: [1, 2, 3, 4, 5, 6].map((i) => ({ key: `k${i}`, name: `x${i}`, grams: 100, search: 'x', price: 1, pantry: false })) };
  const out = await priceList(list, { search, concurrency: 1 });
  assert.equal(n, 1);
  assert.ok(out.items.every((i) => i.priceSource === 'estimate'));
  assert.match(out.error, /blocked/);
});

test('receipt lines become prices with ingredient suggestions', () => {
  const lines = parseReceipt(`WALMART
GV 2% MLK 1/2GAL 007874235 2.68 F
CHKN BRST BNLS SKNLS 3LB 8.97 F
BANANAS
2.41 lb @ 0.58 /lb 1.40 N
GRK YOG NONFAT 320Z 5.24 F
GV LG EGGS 12CT 2.98 F
SUBTOTAL 21.27
TAX 1 0.00
TOTAL 21.27
VISA TEND 21.27`);
  const by = Object.fromEntries(lines.map((l) => [l.suggestion, l]));
  assert.deepEqual(Object.keys(by).sort(), ['banana', 'chicken_breast', 'eggs', 'greek_yogurt', 'milk']);
  assert.equal(by.milk.price, 2.68);
  assert.equal(Math.round(by.chicken_breast.grams), 1361);
  assert.equal(by.banana.price, 0.58);           // stored per pound
  assert.equal(Math.round(by.greek_yogurt.grams), 907); // "320Z" OCR error → 32 oz
  assert.equal(by.eggs.grams, 600);
  assert.equal(expandLine('GV PB CREAMY 16OZ'), 'peanut butter creamy 16oz');
});

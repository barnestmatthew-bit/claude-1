// The cart filler's matching (public/fill.js): plain staples, not lookalikes, and nothing rather than a wrong item.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../public/fill.js', import.meta.url), 'utf8');
const { pick, label } = new Function(`${src.slice(src.indexOf('  const words ='), src.indexOf('  async function pool'))}; return { pick, label };`)();
const c = (name, brand = '', extra = {}) => ({ name: label(brand, name), brand, ...extra });
const best = (term, cands) => pick(term, cands)?.name ?? null;

test('prefers the plain staple over a lookalike', () => {
  assert.equal(best('baby spinach', [c('Artichoke, Spinach & Cheese Stuffed Baby Bella Mushrooms', 'champs'), c('Baby Spinach', 'Little Salad Bar')]), 'Little Salad Bar Baby Spinach');
  assert.equal(best('greek yogurt', [c('Flip Low Fat Cookie Dough Greek Yogurt Cup', 'Chobani'), c('Nonfat Plain Greek Yogurt', 'Friendly Farms')]), 'Friendly Farms Nonfat Plain Greek Yogurt');
  assert.equal(best('peanut butter', [c('To Go Creamy Peanut Butter Portable Snack Cups - 8 ct', 'Jif'), c('Creamy Peanut Butter', 'Peanut Delight')]), 'Peanut Delight Creamy Peanut Butter');
  assert.equal(best('lemons', [c('100% Lemon Juice', "Nature's Nectar"), c('Lemons, 2 lb bag')]), 'Lemons, 2 lb bag');
});

test('leaves an item for you rather than adding the wrong thing', () => {
  assert.equal(best('lemons', [c('100% Lemon Juice', "Nature's Nectar")]), null);
  assert.equal(best('red curry paste', [c('Red Curry Rice Noodle Soup', 'Fusia Asian Inspirations')]), null);
  assert.equal(best('milk', [c('Whole Milk', 'Friendly Farms', { out: true })]), null);
});

test('labels don’t repeat the brand', () => {
  assert.equal(label("Nature's Promise", "Nature's Promise Organic Baby Spinach"), "Nature's Promise Organic Baby Spinach");
  assert.equal(label('Jif', 'Creamy Peanut Butter'), 'Jif Creamy Peanut Butter');
});

test('skips ready-made lookalikes of a staple', () => {
  assert.equal(best('white rice', [c('Cooked Sticky White Rice Bowls, Medium Grain, 7.4 oz, 12-Count', 'Bibigo'), c('Long Grain White Rice, 25 lbs', 'Kirkland Signature')]), 'Kirkland Signature Long Grain White Rice, 25 lbs');
});

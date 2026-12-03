// Camera features: matching products to ingredients, tidying photo guesses, ranking menu dishes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchIngredients, tidyPlate, rankDishes, validCode, plateLines, cookedPer100 } from '../server/camera.js';

test('a product name matches the right ingredient, and half a name does not', () => {
  assert.equal(matchIngredients('Great Value Large White Eggs 12 count')[0].key, 'eggs');
  assert.ok(!matchIngredients('Great Value Large White Eggs').some((m) => m.key === 'white_rice'));
  assert.equal(matchIngredients('Boneless Skinless Chicken Breast Value Pack')[0].key, 'chicken_breast');
  assert.deepEqual(matchIngredients('Nutella hazelnut spread'), []);
});

test('barcodes are 8 to 14 digits', () => {
  assert.ok(validCode('041303001868'));
  assert.ok(!validCode('12345'));
  assert.ok(!validCode('04130300186a'));
});

test('photo guesses: not food means nothing to log; calories follow the macros when they disagree', () => {
  assert.deepEqual(tidyPlate({ isFood: false, items: [{ name: 'rice', kcal: 200 }] }).items, []);
  const r = tidyPlate({ items: [{ name: 'house stew', grams: 150, kcal: 50, protein_g: 45, carbs_g: 0, fat_g: 5 }, { name: '', kcal: 100 }] });
  assert.equal(r.items.length, 1);
  assert.equal(r.items[0].kcal, 225);
  assert.equal(r.total.p, 45);
  assert.equal(r.isFood, true);
});

test('menu picks: the dish that fits what is left wins; vegetarian filters', () => {
  const dishes = [{ name: 'Double bacon burger', kcal: 1450, protein_g: 62 }, { name: 'Grilled salmon with rice', kcal: 720, protein_g: 45 }, { name: 'House salad', kcal: 320, protein_g: 8, vegetarian: true }];
  const r = rankDishes(dishes, { target: 700, protein: 60 });
  assert.equal(r[0].name, 'Grilled salmon with rice');
  assert.equal(r.at(-1).name, 'Double bacon burger');
  assert.match(r.at(-1).why, /over/);
  assert.deepEqual(rankDishes(dishes, { target: 700, vegetarian: true }).map((d) => d.name), ['House salad']);
});

test('restaurant floors keep a burger and fries from looking light', () => {
  const r = rankDishes([{ name: 'Double bacon cheeseburger with fries', kcal: 850, protein_g: 40, carbs_g: 60, fat_g: 35 }, { name: 'Grilled salmon, rice pilaf, steamed broccoli', kcal: 750, protein_g: 40, carbs_g: 60, fat_g: 20 }], { target: 900, protein: 60 });
  assert.equal(r[0].name, 'Grilled salmon, rice pilaf, steamed broccoli');
  assert.ok(r[1].kcal >= 1500);
});

test('tidyPlate drops meal-slot words read off a screen', () => {
  const r = tidyPlate({ isFood: true, items: ['Breakfast', 'Lunch', 'Dinner', 'Snack'].map((name) => ({ name, portion: '1', grams: 100, kcal: 45, protein_g: 0, carbs_g: 0, fat_g: 5 })) });
  assert.equal(r.isFood, false);
  assert.equal(r.items.length, 0);
  const z = tidyPlate({ isFood: true, items: [{ name: 'Mystery', kcal: 45, protein_g: 0, carbs_g: 0, fat_g: 5 }] });
  assert.equal(z.isFood, false);
});

test('plateLines reads the photo model list and its "no food" answer', () => {
  assert.deepEqual(plateLines('NONE'), []);
  assert.deepEqual(plateLines('There is no food in this image.'), []);
  assert.deepEqual(plateLines('- Rice: 1 cup\n- **Broccoli**: 1 cup\n2. Beef stew, 150 g\nDinner'), ['Rice: 1 cup', 'Broccoli: 1 cup', 'Beef stew, 150 g']);
});

test('tidyPlate uses cooked values for common foods', () => {
  assert.equal(cookedPer100('Sweet potatoes').kcal, 90);
  assert.equal(cookedPer100('Steamed white rice').kcal, 130);
  const r = tidyPlate({ items: [{ name: 'Rice', portion: '1 cup', grams: 160, kcal: 120, protein_g: 4, carbs_g: 24, fat_g: 1 },
    { name: 'Mystery sauce', portion: '2 tbsp', grams: 30, kcal: 60, protein_g: 0, carbs_g: 4, fat_g: 5 }] });
  assert.equal(r.items[0].kcal, 208);
  assert.equal(r.items[1].kcal, 60); // no match: the model's own numbers
});

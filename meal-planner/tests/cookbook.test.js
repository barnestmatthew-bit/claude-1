import { test } from 'node:test';
import assert from 'node:assert/strict';
import { INGREDIENTS } from '../lib/ingredients.js';
import { BOOK, NOT_VEGETARIAN, dishesFor, draftRecipe, fillDish, stockFrom, render } from '../server/recipe/cookbook.js';
import { applyChef, createMeal, strayFoods, amountsOff } from '../server/recipe/chef.js';

const ALL = Object.keys(INGREDIENTS);
const plenty = ALL.map((id) => ({ id, name: INGREDIENTS[id].name, grams: null }));
const SWEET = new Set(['banana', 'apple', 'berries', 'blueberries', 'granola', 'protein_powder', 'maple_syrup', 'dark_chocolate', 'honey']);

// A typical mid-week kitchen.
const kitchen = [
  ['chicken_thigh', 600], ['white_rice', 500], ['broccoli', 300], ['bell_pepper', 240], ['eggs', 400], ['onion', 900],
  ['berries', 300], ['greek_yogurt', 500], ['tortillas', 300], ['cheddar', 150], ['salsa', 300], ['spinach', 120], ['lime', 134],
].map(([id, grams]) => ({ id, name: INGREDIENTS[id].name, grams }));
const pantry = ['olive_oil', 'butter', 'honey', 'soy_sauce', 'taco_seasoning', 'garlic'].map((id) => ({ id }));
const fixed = () => 0.5;

test('every ingredient in the recipe book exists in the database', () => {
  for (const d of BOOK) for (const p of d.parts) for (const id of p.from) assert.ok(INGREDIENTS[id], `${d.id}: unknown ${id}`);
});

test('the book has well over 100 pages covering every meal', () => {
  assert.ok(BOOK.length >= 120, `${BOOK.length} pages`);
  for (const meal of ['breakfast', 'lunch', 'dinner', 'snack']) assert.ok(BOOK.filter((d) => d.meals.includes(meal)).length >= 15, meal);
  assert.ok(new Set(BOOK.map((d) => d.cuisine)).size >= 25);
});

test('book dishes have unique ids, names, steps and a tip', () => {
  assert.equal(new Set(BOOK.map((d) => d.id)).size, BOOK.length);
  for (const d of BOOK) {
    assert.ok(d.names.length && d.steps.length >= 2 && d.tip.length > 20, d.id);
    const roles = new Set(d.parts.map((p) => p.role));
    for (const s of [...d.steps, ...d.names]) {
      for (const [, key] of s.matchAll(/\{(\w+)\}/g)) {
        const base = key.replace(/_(t|n|pan|cook|oven_min|oven_done|prep)$/, '');
        assert.ok(roles.has(base), `${d.id}: {${key}} has no part "${base}"`);
      }
    }
  }
});

test('every dish can be cooked from a full kitchen, with clean steps', () => {
  for (const d of BOOK) {
    const f = fillDish(d, stockFrom(plenty), { people: 2 });
    assert.ok(f, `${d.id} cannot be filled`);
    for (const meal of d.meals) {
      const r = draftRecipe(f, { people: 2, meal });
      assert.ok(r.steps.length >= 2, `${d.id}: ${r.steps.length} steps`);
      for (const s of [r.name, ...r.steps]) assert.doesNotMatch(s, /[{}[\]]|\s[,.;]|undefined/, `${d.id}: "${s}"`);
      assert.ok(r.ingredients.every((i) => i.grams > 0));
    }
  }
});

test('every dish still reads cleanly with only its required parts', () => {
  for (const d of BOOK) {
    for (const pick of [0, -1]) { // first and last option of each required part
      const stock = new Map(d.parts.filter((p) => p.need).map((p) => [p.from.at(pick), Infinity]));
      const f = fillDish(d, stock, { people: 2 });
      assert.ok(f, `${d.id} cannot be made from its required parts`);
      const r = draftRecipe(f, { people: 2, meal: d.meals[0] });
      assert.ok(r.steps.length >= 2, `${d.id}: ${r.steps.length} steps`);
      for (const s of [r.name, ...r.steps]) assert.doesNotMatch(s, /[{}[\]]|\s[,.;]|,[.;]|\b(with|and|of|the)[.;]$|^[a-z]|-[a-z]+-/, `${d.id}: "${s}"`);
    }
  }
});

test('optional parts vanish from steps without breaking the sentence', () => {
  assert.equal(render('Serve with {salsa}[ and {cream}].', { salsa: 'salsa' }), 'Serve with salsa.');
  assert.equal(render('[Top with {cheese}.]', {}), null);
  assert.equal(render('Add the {veg}.', {}), null);
  assert.equal(render('cook {veg}[, then add {acid}].', { veg: 'kale', acid: 'lime' }), 'Cook kale, then add lime.');
  assert.equal(render('Pour into a bowl and top with[ {crunch}].', {}), 'Pour into a bowl.');
  assert.equal(render('Cook it. Serve with[ {salsa}].', {}), 'Cook it.');
});

test('the kitchen only offers dishes it can make, using only what it has', () => {
  const have = new Set([...kitchen.map((i) => i.id), ...pantry.map((p) => p.id)]);
  for (const meal of ['breakfast', 'lunch', 'dinner', 'snack']) {
    for (const f of dishesFor(kitchen, pantry, meal, { people: 2, random: fixed })) {
      const r = draftRecipe(f, { people: 2, meal });
      for (const i of r.ingredients) if (i.matchId !== 'none') assert.ok(have.has(i.matchId), `${f.dish.id} uses ${i.matchId}`);
    }
  }
  assert.ok(dishesFor(kitchen, pantry, 'dinner', { random: fixed }).length >= 3);
});

test('lunch and dinner are savoury; vegetarian dishes have no meat or fish', () => {
  for (const meal of ['lunch', 'dinner']) {
    for (const f of dishesFor(plenty, [], meal, { random: fixed })) {
      // A spoon of honey in a glaze is fine; fruit and sweets are not.
      for (const p of Object.values(f.chosen).flat()) assert.ok(!SWEET.has(p.id) || (['honey', 'maple_syrup'].includes(p.id) && p.g <= 12), `${f.dish.id} uses ${p.g} g ${p.id}`);
    }
    for (const f of dishesFor(plenty, [], meal, { vegetarian: true, random: fixed })) {
      for (const p of Object.values(f.chosen).flat()) assert.ok(!NOT_VEGETARIAN.has(p.id), `${f.dish.id} uses ${p.id}`);
    }
  }
});

test('a dish is skipped when there is not enough of the main ingredient', () => {
  const thin = kitchen.map((i) => (i.id === 'chicken_thigh' ? { ...i, grams: 30 } : i));
  for (const f of dishesFor(thin, pantry, 'dinner', { random: fixed })) assert.notEqual(f.chosen.protein?.[0]?.id, 'chicken_thigh');
});

// ---------------------------------------------------------------- the chef's checks

const pages = () => dishesFor(kitchen, pantry, 'dinner', { people: 2, random: fixed }).slice(0, 3);

test('a good AI answer is used', () => {
  const ps = pages();
  const book = draftRecipe(ps[0], { people: 2, meal: 'dinner' });
  const protein = ps[0].chosen.protein[0].id === 'chicken_thigh' ? 'chicken thighs' : 'chicken';
  const answer = {
    dish: 1, name: 'Weeknight Chicken Special', description: 'A quick, bright weeknight dinner everyone will finish.',
    steps: book.steps.map((s) => s.replace(/^Heat/, 'Warm')).concat(`Taste the ${protein} and adjust the salt.`), chefTip: 'Let the pan get properly hot before anything goes in so it sears.',
  };
  const out = applyChef(ps, answer, { people: 2, meal: 'dinner' });
  assert.deepEqual(out.rejected, []);
  assert.deepEqual(out.used, ['name', 'description', 'steps', 'tip']);
  assert.equal(out.recipe.name, 'Weeknight Chicken Special');
  assert.match(out.recipe.notes, /^Chef's tip: Let the pan/);
});

test('invented ingredients, changed amounts and bad picks fall back to the book', () => {
  const ps = pages();
  const book = draftRecipe(ps[0], { people: 2, meal: 'dinner' });
  const oil = book.ingredients.find((i) => i.matchId === 'olive_oil');
  const out = applyChef(ps, {
    dish: 7, name: 'Chicken & Blueberry Stir-Fry', description: 'With bacon.',
    steps: [`Heat ${oil.grams * 10} g olive oil in a pan.`, 'Add the chicken and cook 7 minutes at 500°F.', 'Serve.'], chefTip: 'Add bacon.',
  }, { people: 2, meal: 'dinner' });
  assert.equal(out.dish, ps[0].dish.id);
  assert.equal(out.recipe.name, book.name);
  assert.deepEqual(out.recipe.steps, book.steps);
  assert.deepEqual(out.used, []);
  assert.ok(out.rejected.some((r) => /isn't on the list/.test(r)));
  assert.ok(out.rejected.some((r) => /blueberr/.test(r)));
});

test('the checker spots stray foods and wrong amounts', () => {
  assert.deepEqual(strayFoods('Toss with bacon and blueberries, then wrap and toast', new Set(['chicken'])), ['bacon', 'blueberries']);
  const r = { ingredients: [{ name: 'olive oil', grams: 8 }, { name: 'chicken thighs', grams: 280 }], steps: ['Roast at 425°F.'] };
  assert.deepEqual(amountsOff('Heat 8 g olive oil, add 280g chicken thighs, roast at 425°F', r), []);
  assert.deepEqual(amountsOff('Heat 80 g olive oil and roast at 450°F', r), ['80 g olive oil', '450°F']);
});

test('a method that drops a main ingredient is rejected', () => {
  const ps = pages();
  const book = draftRecipe(ps[0], { people: 2, meal: 'dinner' });
  const main = ps[0].chosen.protein[0].id;
  const words = main === 'chicken_thigh' ? /chicken( thighs)?/gi : /\w+/g;
  const steps = book.steps.map((x) => x.replace(words, 'it'));
  const out = applyChef(ps, { dish: 1, name: 'Weeknight Special', description: '', steps, chefTip: '' }, { meal: 'dinner' });
  assert.ok(out.rejected.some((r) => /leave out|never mention/.test(r)), out.rejected.join('; '));
});

test('a name that promises a cooking method the dish does not use is rejected', () => {
  const snack = dishesFor(kitchen, pantry, 'snack', { random: fixed }).filter((f) => f.dish.id === 'snack-plate');
  assert.ok(snack.length);
  const out = applyChef(snack, { dish: 1, name: 'Roasted Pepper Snack Plate', description: '', steps: [], chefTip: '' }, { meal: 'snack' });
  assert.ok(out.rejected.some((r) => /roast/.test(r)));
});

test('createMeal works with no AI, with a failing AI, and avoids recent dishes', async () => {
  const plain = await createMeal({ meal: 'dinner', items: kitchen, pantry, people: 2 });
  assert.ok(plain.recipe.steps.length >= 2);
  const steps = [];
  const broken = await createMeal({ meal: 'dinner', items: kitchen, pantry, ask: async () => { throw new Error('offline'); }, onStep: (s) => steps.push(s) });
  assert.ok(broken.recipe.name);
  assert.ok(steps.some((s) => /offline/.test(s)));
  const all = dishesFor(kitchen, pantry, 'dinner').map((f) => f.dish.id);
  const avoided = await createMeal({ meal: 'dinner', items: kitchen, pantry, avoid: all.slice(0, -1) });
  assert.equal(avoided.dish, all.at(-1));
  // Avoiding everything still gives an answer rather than an error.
  assert.ok((await createMeal({ meal: 'dinner', items: kitchen, pantry, avoid: all })).recipe);
  await assert.rejects(createMeal({ meal: 'dinner', items: [kitchen[6]], pantry: [] }), /Nothing in the recipe book/);
});

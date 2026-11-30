import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RECIPES } from '../lib/recipes.js';
import { INGREDIENTS } from '../lib/ingredients.js';
import { buildPlan, buildShoppingList, kitchenStock, remixOptions, prepareRecipes, macrosFromSplit, PANTRY } from '../lib/planner.js';

const people = [{ name: 'A', ...macrosFromSplit(2400, 30, 40, 30) }, { name: 'B', ...macrosFromSplit(1800, 30, 40, 30) }];
const setup = () => {
  const lib = prepareRecipes(structuredClone(RECIPES));
  const plan = buildPlan({ people, recipes: lib, budget: 250, seed: 3 });
  return { plan, byId: new Map(lib.map((r) => [r.id, r])), people: plan.people };
};

test('kitchen stock never goes negative and pantry staples are unlimited', () => {
  const { plan, byId, people: ppl } = setup();
  const stock = kitchenStock(plan, byId, ppl, { skip: '3:dinner' });
  for (const e of stock.values()) assert.ok(e.grams >= 0, e.name);
  for (const k of PANTRY) assert.ok(stock.get(k)?.unlimited, k);
});

test('freeing a meal frees its ingredients', () => {
  const { plan, byId, people: ppl } = setup();
  const all = kitchenStock(plan, byId, ppl, {});
  const freed = kitchenStock(plan, byId, ppl, { skip: '3:dinner' });
  const r = byId.get(plan.days[3].meals.dinner.recipeId);
  const line = r.ingredients.find((l) => l.id && !PANTRY.has(l.id));
  assert.ok(freed.get(line.id).grams > all.get(line.id).grams, `${line.id} should be freed`);
});

test('"already have" ticks count as unlimited stock', () => {
  const { plan, byId, people: ppl } = setup();
  const stock = kitchenStock(plan, byId, ppl, { have: { feta: true } });
  assert.ok(stock.get('feta')?.unlimited);
});

test('swaps offer the same meal on other days, upcoming days first', () => {
  const { plan, byId, people: ppl } = setup();
  const day = 3;
  const { swaps } = remixOptions(plan, byId, ppl, { day, meal: 'dinner' });
  const current = plan.days[day].meals.dinner.recipeId;
  assert.ok(swaps.length > 0);
  assert.ok(swaps.every((s) => s.day !== day && s.recipeId !== current));
  const firstPast = swaps.findIndex((s) => s.day < day);
  if (firstPast > -1) assert.ok(swaps.slice(firstPast).every((s) => s.day < day), 'upcoming days come first');
  assert.equal(swaps[0].day, day + 1);
});

test('kitchen picks are ranked, skip the current meal and respect vegetarian', () => {
  const { plan, byId, people: ppl } = setup();
  const current = plan.days[2].meals.lunch.recipeId;
  const { fromKitchen } = remixOptions(plan, byId, ppl, { day: 2, meal: 'lunch', prefs: { vegetarian: true } });
  assert.ok(fromKitchen.length > 0 && fromKitchen.length <= 6);
  for (let i = 1; i < fromKitchen.length; i++) assert.ok(fromKitchen[i - 1].score <= fromKitchen[i].score);
  for (const f of fromKitchen) {
    assert.notEqual(f.recipeId, current);
    const r = byId.get(f.recipeId);
    assert.ok(r.meals.includes('lunch'));
    assert.ok(r.tags?.includes('vegetarian'), `${r.id} is not vegetarian`);
    assert.equal(f.extraCost === 0, f.missing.length === 0, `${r.id}: cost and missing list disagree`);
  }
});

test('leftovers are real ingredients with sensible amounts', () => {
  const { plan, byId, people: ppl } = setup();
  const { leftovers, pantry } = remixOptions(plan, byId, ppl, { day: 4, meal: 'dinner' });
  assert.ok(leftovers.length >= 2);
  for (const l of leftovers) {
    assert.ok(l.name);
    if (l.grams != null) assert.ok(l.grams >= 0);
    if (l.id) assert.ok(INGREDIENTS[l.id]);
  }
  assert.ok(pantry.includes(INGREDIENTS.olive_oil.name));
});

test('remix reads the bought list when there is one', () => {
  const { plan, byId, people: ppl } = setup();
  const list = buildShoppingList(plan, byId, ppl);
  const a = remixOptions(plan, byId, ppl, { day: 1, meal: 'dinner', list });
  const b = remixOptions(plan, byId, ppl, { day: 1, meal: 'dinner' });
  assert.deepEqual(a.leftovers, b.leftovers);
});

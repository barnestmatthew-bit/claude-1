import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RECIPES } from '../lib/recipes.js';
import { INGREDIENTS } from '../lib/ingredients.js';
import { buildPlan, buildShoppingList, dayTotals, prepareRecipes, macrosFromSplit } from '../lib/planner.js';

const people = [
  { name: 'Me', ...macrosFromSplit(2500, 30, 40, 30) },
  { name: 'Her', ...macrosFromSplit(1700, 30, 40, 30) },
];
const recipes = () => prepareRecipes(structuredClone(RECIPES));

test('every recipe ingredient exists in the database', () => {
  for (const r of RECIPES) for (const i of r.ingredients) assert.ok(INGREDIENTS[i.id], `${r.id}: unknown ingredient ${i.id}`);
});

test('recipe ids are unique', () => {
  assert.equal(new Set(RECIPES.map((r) => r.id)).size, RECIPES.length);
});

test('plan fills every slot and hits calorie targets within 10%', () => {
  const lib = recipes();
  const plan = buildPlan({ people, recipes: lib, budget: 250, seed: 1 });
  assert.equal(plan.days.length, 7);
  const byId = new Map(lib.map((r) => [r.id, r]));
  for (const day of plan.days) {
    for (const slot of Object.values(day.meals)) assert.ok(byId.has(slot.recipeId));
    dayTotals(day, byId, plan.people, plan.split).forEach((t, i) => {
      assert.ok(Math.abs(t.kcal - people[i].kcal) / people[i].kcal < 0.1, `${day.name} ${people[i].name}: ${t.kcal}`);
    });
  }
});

test('a higher budget never produces a more expensive-than-budget plan when a cheaper one fits', () => {
  const lib = recipes();
  let prev = 0;
  for (const budget of [160, 200, 260, 350]) {
    const plan = buildPlan({ people, recipes: lib, budget, seed: 3 });
    assert.ok(!plan.overBudget, `budget ${budget} → ${plan.estimatedCost}`);
    assert.ok(plan.estimatedCost <= budget);
    assert.ok(plan.estimatedCost >= prev - 25, 'cost should broadly rise with budget');
    prev = plan.estimatedCost;
  }
});

test('locked meals are kept', () => {
  const lib = recipes();
  const plan = buildPlan({ people, recipes: lib, budget: 200, seed: 5, locks: { '2:dinner': 'salmon-sweet-potato' } });
  assert.equal(plan.days[2].meals.dinner.recipeId, 'salmon-sweet-potato');
});

test('vegetarian preference only picks vegetarian recipes', () => {
  const lib = recipes();
  const plan = buildPlan({ people, recipes: lib, budget: 300, seed: 9, prefs: { vegetarian: true } });
  const byId = new Map(lib.map((r) => [r.id, r]));
  for (const d of plan.days) for (const s of Object.values(d.meals)) {
    if (s.recipeId) assert.ok(byId.get(s.recipeId).tags.includes('vegetarian'));
  }
});

test('shopping list buys whole packages covering what the week needs', () => {
  const lib = recipes();
  const plan = buildPlan({ people, recipes: lib, budget: 200, seed: 2 });
  const list = buildShoppingList(plan, lib);
  for (const it of list.items) {
    if (it.pkgGrams) assert.ok(it.packages * it.pkgGrams >= it.grams * 0.97, it.name);
  }
  assert.ok(list.total > 0);
});

test('imported (non-database) ingredients flow into nutrition and the list', () => {
  const lib = recipes();
  lib.push({
    id: 'tt-test', name: 'TikTok Test Bowl', meals: ['dinner'], tags: ['tiktok'], steps: ['x'],
    ingredients: [{ id: 'chicken_breast', g: 150 }, { name: 'gochujang', g: 20, kcal: 40, p: 1, c: 8, f: 0.5, estPrice: 0.6, aisle: 'International' }],
  });
  prepareRecipes(lib);
  const plan = buildPlan({ people, recipes: lib, budget: 400, seed: 4, locks: { '0:dinner': 'tt-test' } });
  const list = buildShoppingList(plan, lib);
  const g = list.items.find((i) => i.name === 'gochujang');
  assert.ok(g && g.grams > 20 && g.price > 0.6);
});

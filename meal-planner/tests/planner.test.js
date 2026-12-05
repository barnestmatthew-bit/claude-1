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

// ---- variety, strict macros, and foods for the week
const ids = (plan) => plan.days.flatMap((d) => Object.values(d.meals).map((s) => s.recipeId));

test('variety: a roomy budget repeats almost nothing and never serves a meal two days running', () => {
  const lib = recipes();
  for (const seed of [1, 2, 3]) {
    const plan = buildPlan({ people, recipes: lib, budget: 320, seed });
    assert.ok(new Set(ids(plan)).size >= 24, `seed ${seed}: ${new Set(ids(plan)).size} different of 28`);
    plan.days.forEach((d, i) => i && Object.entries(d.meals).forEach(([m, s]) => assert.notEqual(s.recipeId, plan.days[i - 1].meals[m].recipeId, `${d.name} ${m}`)));
    assert.equal(plan.fit.different, new Set(ids(plan)).size);
  }
});

test('variety: a tight budget may repeat, but still fits the budget', () => {
  const plan = buildPlan({ people, recipes: recipes(), budget: 160, seed: 4 });
  assert.ok(!plan.overBudget, String(plan.estimatedCost));
  assert.ok(new Set(ids(plan)).size >= 10);
});

test('strict macros: protein lands closer to target than the flexible plan', () => {
  let flex = 0, strict = 0;
  for (const seed of [1, 2, 3, 4]) {
    flex += buildPlan({ people, recipes: recipes(), budget: 300, seed }).fit.people[0].p;
    const s = buildPlan({ people, recipes: recipes(), budget: 300, seed, prefs: { strict: true } });
    assert.equal(s.options.strict, true);
    strict += s.fit.people[0].p;
  }
  assert.ok(strict < flex, `strict ${strict / 4}% vs flexible ${flex / 4}%`);
  assert.ok(strict / 4 < 6, `strict protein off by ${strict / 4}%`);
});

test('foods: skipped foods never appear, by id or by plain word', () => {
  const lib = recipes();
  const byId = new Map(lib.map((r) => [r.id, r]));
  const plan = buildPlan({ people, recipes: lib, budget: 300, seed: 6, prefs: { exclude: ['chicken', 'eggs'] } });
  for (const id of ids(plan)) for (const l of byId.get(id).ingredients) assert.ok(!/^chicken|^eggs$/.test(l.id), `${id} uses ${l.id}`);
});

test('foods: picked recipes are made, wanted foods are worked in', () => {
  const lib = recipes();
  const byId = new Map(lib.map((r) => [r.id, r]));
  const plan = buildPlan({ people, recipes: lib, budget: 300, seed: 7, prefs: { recipes: ['lentil-soup', 'salmon-sweet-potato'], include: ['shrimp'] } });
  assert.ok(ids(plan).includes('lentil-soup'));
  assert.ok(ids(plan).includes('salmon-sweet-potato'));
  assert.ok(ids(plan).some((id) => byId.get(id).ingredients.some((l) => l.id === 'shrimp')), 'shrimp worked in');
});

test('foods: last week’s meals are used less', () => {
  const lib = recipes();
  const last = buildPlan({ people, recipes: lib, budget: 300, seed: 8 });
  const next = buildPlan({ people, recipes: lib, budget: 300, seed: 9, prefs: { recent: ids(last) } });
  const again = ids(next).filter((id) => ids(last).includes(id)).length;
  const fresh = buildPlan({ people, recipes: lib, budget: 300, seed: 9 });
  assert.ok(again <= ids(fresh).filter((id) => ids(last).includes(id)).length, `again ${again}`);
});

test('foods: a picked recipe is made even when the budget is tight', () => {
  const plan = buildPlan({ people: [people[0]], recipes: recipes(), budget: 60, seed: 3, prefs: { recipes: ['lentil-soup', 'salmon-sweet-potato'], strict: true } });
  assert.ok(ids(plan).includes('lentil-soup'));
  assert.ok(ids(plan).includes('salmon-sweet-potato'));
});

// The chef and nutrition teams' modules: every file passes its checker, diets shape the plan, nutrition is diet-aware.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { RECIPES } from '../lib/recipes.js';
import { DIETS, DIET_LIST } from '../lib/diets/index.js';
import { CHEFS } from '../lib/chefs/index.js';
import { buildPlan, prepareRecipes, macrosFromSplit, dietAllows, dayNutrition, recipeSkill, cookingPenalty } from '../lib/planner.js';
import { proteinTopUps } from '../lib/protein.js';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const lib = () => prepareRecipes(structuredClone(RECIPES));
const people = [{ name: 'A', ...macrosFromSplit(2400, 30, 40, 30) }, { name: 'B', ...macrosFromSplit(1800, 30, 40, 30) }];

test('every chef, diet and nutrition file passes the team checker', () => {
  const files = [...readdirSync(path.join(ROOT, 'lib/chefs')).filter((f) => f !== 'index.js').map((f) => `lib/chefs/${f}`),
    ...readdirSync(path.join(ROOT, 'lib/diets')).filter((f) => f !== 'index.js').map((f) => `lib/diets/${f}`), 'lib/nutrition.js'];
  for (const f of files) execFileSync(process.execPath, [path.join(ROOT, 'scripts/team-check.mjs'), f], { cwd: ROOT, stdio: 'pipe' });
});

test('the library has about 100 recipes, every chef recipe has a chef and a tip', () => {
  assert.ok(RECIPES.length >= 100, String(RECIPES.length));
  for (const r of RECIPES.filter((x) => x.chef)) {
    assert.ok(CHEFS[r.chef], r.id);
    assert.ok(CHEFS[r.chef].tips[r.id], `${r.id}: no tip`);
  }
});

test('each diet: the week only uses recipes the diet allows, and fills every slot', () => {
  for (const D of DIET_LIST) {
    const ppl = people.map((p) => ({ ...p, ...macrosFromSplit(p.kcal, D.macros.default.p, D.macros.default.c, D.macros.default.f) }));
    const recipes = lib();
    const byId = new Map(recipes.map((r) => [r.id, r]));
    const plan = buildPlan({ people: ppl, recipes, budget: 260, seed: 2, prefs: { diet: D.id } });
    assert.equal(plan.options.diet, D.id);
    for (const d of plan.days) for (const s of Object.values(d.meals)) assert.ok(s.recipeId && dietAllows(D, byId.get(s.recipeId)), `${D.id}: ${s.recipeId}`);
  }
});

test('keto weeks stay near the daily net-carb cap; carnivore days get no fiber or fruit nagging', () => {
  const recipes = lib();
  const byId = new Map(recipes.map((r) => [r.id, r]));
  for (const id of ['keto', 'carnivore']) {
    const D = DIETS[id];
    const ppl = people.map((p) => ({ ...p, ...macrosFromSplit(p.kcal, D.macros.default.p, D.macros.default.c, D.macros.default.f) }));
    const plan = buildPlan({ people: ppl, recipes, budget: 300, seed: 5, prefs: { diet: id } });
    const days = plan.days.map((d) => dayNutrition(d, byId, plan.people, plan.split, id));
    const avg = days.reduce((s, d) => s + d[0].netCarbs, 0) / days.length;
    assert.ok(avg <= D.perDay.netCarbsMaxG * 1.2, `${id}: ${avg} g net carbs a day`);
    if (id === 'carnivore') for (const d of days) assert.ok(!d[0].notes.some((n) => /fiber|fruit|vegetables/i.test(n)), d[0].notes.join(' / '));
  }
});

test('every recipe is rated for skill and time', () => {
  for (const r of RECIPES) {
    assert.ok([1, 2, 3].includes(r.skill), `${r.id} skill`);
    assert.ok(r.activeMin > 0 && r.totalMin >= r.activeMin, `${r.id} times`);
  }
});

test('cooking difficulty: Easy weeks are simpler and quicker than Any, and still fill every slot', () => {
  const recipes = lib();
  const byId = new Map(recipes.map((r) => [r.id, r]));
  const week = (cooking) => buildPlan({ people, recipes, budget: 220, seed: 3, prefs: { cooking } });
  const stats = (plan) => {
    const rs = plan.days.flatMap((d) => Object.values(d.meals).map((s) => byId.get(s.recipeId)));
    assert.ok(rs.every(Boolean));
    return { skill: rs.reduce((s, r) => s + recipeSkill(r), 0) / rs.length, past: rs.filter((r) => cookingPenalty(r, 'easy') > 0).length };
  };
  const any = stats(week('any')), easy = stats(week('easy'));
  assert.ok(easy.skill <= any.skill && easy.skill < 1.1, `easy ${easy.skill} vs any ${any.skill}`);
  assert.ok(easy.past < any.past || easy.past <= 3, `${easy.past} past the Easy level`);
  assert.equal(week('easy').options.cooking, 'easy');
});

test('protein top-ups follow the diet', () => {
  const ids = (d) => proteinTopUps(30, d && DIETS[d]).map((t) => t.id);
  assert.ok(ids(null).length === 3);
  for (const id of ids('vegan')) assert.ok(!['greek_yogurt', 'cottage_cheese', 'tuna_can', 'eggs', 'canned_salmon', 'sardines_can'].includes(id), id);
  assert.deepEqual(proteinTopUps(2, null), []);
});

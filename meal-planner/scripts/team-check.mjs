#!/usr/bin/env node
// Checks a chef, diet or nutrition file written for docs/team/BRIEF.md.
//   node scripts/team-check.mjs lib/chefs/grill.js        recipes: macros per serving, cost, diet fit, problems
//   node scripts/team-check.mjs lib/diets/keto.js         diet: shape, and which recipes (built-in + every chef file so far) it allows
//   node scripts/team-check.mjs lib/nutrition.js          nutrition: shape, fiber coverage
// Exit code 1 if anything must be fixed.
import { readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const { INGREDIENTS, FOOD_GROUPS, AISLE_ORDER } = await import(pathToFileURL(path.join(ROOT, 'lib/ingredients.js')));
const { RECIPES } = await import(pathToFileURL(path.join(ROOT, 'lib/recipes.js')));
const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'];
const problems = [];
const bad = (m) => problems.push(m);

let FIBER = {};
if (existsSync(path.join(ROOT, 'lib/nutrition.js'))) { try { FIBER = (await import(pathToFileURL(path.join(ROOT, 'lib/nutrition.js')))).FIBER || {}; } catch (e) { console.log('(lib/nutrition.js does not load yet: ' + e.message + ')'); } }

async function allChefs() {
  const out = [];
  for (const f of readdirSync(path.join(ROOT, 'lib/chefs')).filter((f) => f.endsWith('.js'))) {
    try { out.push({ file: f, ...(await import(pathToFileURL(path.join(ROOT, 'lib/chefs', f)))) }); } catch (e) { console.log(`(lib/chefs/${f} does not load: ${e.message})`); }
  }
  return out;
}
function ingredientTable(chefs) {
  const t = { ...INGREDIENTS };
  for (const c of chefs) for (const [id, v] of Object.entries(c.NEW_INGREDIENTS || {})) if (!t[id]) t[id] = v;
  return t;
}
function nutrition(r, ING) {
  const n = { kcal: 0, p: 0, c: 0, f: 0, fiber: 0, cost: 0 };
  for (const l of r.ingredients) {
    const i = ING[l.id];
    if (!i) continue;
    for (const k of ['kcal', 'p', 'c', 'f']) n[k] += (i[k] * l.g) / 100;
    n.fiber += ((i.fiber ?? FIBER[l.id] ?? 0) * l.g) / 100;
    n.cost += (i.pkg.price * l.g) / i.pkg.g;
  }
  n.net = Math.max(0, n.c - n.fiber);
  return n;
}
const groupsOf = (id, ING) => ING[id]?.groups || [];
// Working definitions for chefs. The nutritionists' lib/diets files are the real rules once written.
const ANIMAL = ['red_meat', 'poultry', 'pork', 'fish', 'shellfish', 'eggs', 'dairy', 'animal_fat'];
const MEAT = ['red_meat', 'poultry', 'pork', 'fish', 'shellfish'];
const WORKING = {
  vegan: (r, ING) => r.ingredients.every((l) => !groupsOf(l.id, ING).some((g) => ANIMAL.includes(g)) && l.id !== 'honey'),
  vegetarian: (r, ING) => r.ingredients.every((l) => !groupsOf(l.id, ING).some((g) => MEAT.includes(g))),
  carnivore: (r, ING) => r.ingredients.every((l) => groupsOf(l.id, ING).every((g) => [...ANIMAL, 'seasoning', 'processed'].includes(g))),
  keto: (r, ING) => { const n = nutrition(r, ING); return n.net <= 12 && (n.net * 4) / n.kcal <= 0.1; },
  paleo: (r, ING) => r.ingredients.every((l) => { const g = groupsOf(l.id, ING); return !g.some((x) => ['whole_grain', 'refined_grain', 'legume', 'soy', 'processed'].includes(x)) && (!g.includes('dairy') || l.id === 'butter') && (!g.includes('sweetener') || ['honey', 'maple_syrup'].includes(l.id)); }),
};
const dietFit = (r, ING, rules = WORKING) => Object.keys(rules).filter((d) => rules[d](r, ING));

function checkIngredient(id, v) {
  if (!/^[a-z][a-z0-9_]*$/.test(id)) bad(`ingredient id "${id}" must be lower_snake_case`);
  if (INGREDIENTS[id] && INGREDIENTS[id].addedBy === undefined) bad(`ingredient "${id}" already exists in lib/ingredients.js: use it, don't redefine it`);
  for (const k of ['name', 'aisle', 'kcal', 'p', 'c', 'f', 'fiber', 'pkg', 'search', 'groups']) if (v[k] === undefined) bad(`ingredient ${id}: missing ${k}`);
  if (v.aisle && !AISLE_ORDER.includes(v.aisle)) bad(`ingredient ${id}: aisle must be one of ${AISLE_ORDER.join(', ')}`);
  for (const g of v.groups || []) if (!FOOD_GROUPS.includes(g)) bad(`ingredient ${id}: unknown group ${g}`);
  if (!v.groups?.length) bad(`ingredient ${id}: needs at least one group`);
  const est = v.p * 4 + (v.c - (v.fiber || 0)) * 4 + (v.fiber || 0) * 2 + v.f * 9;
  if (v.kcal && Math.abs(est - v.kcal) / Math.max(v.kcal, 40) > 0.25) bad(`ingredient ${id}: kcal ${v.kcal} doesn't match 4p+4c+9f = ${Math.round(est)} (check the USDA numbers)`);
  if (v.pkg && !(v.pkg.g > 0 && v.pkg.price > 0 && v.pkg.label)) bad(`ingredient ${id}: pkg needs g, price, label`);
}

async function checkChef(file) {
  const m = await import(pathToFileURL(path.resolve(file)));
  const chefs = await allChefs();
  const others = chefs.filter((c) => path.resolve(ROOT, 'lib/chefs', c.file) !== path.resolve(file));
  const ING = ingredientTable([{ NEW_INGREDIENTS: m.NEW_INGREDIENTS }, ...others]);
  const C = m.CHEF;
  if (!C) bad('export CHEF is missing');
  for (const k of ['id', 'name', 'style', 'blurb', 'principles', 'weekNotes', 'tips']) if (C && C[k] === undefined) bad(`CHEF.${k} is missing`);
  for (const [id, v] of Object.entries(m.NEW_INGREDIENTS || {})) checkIngredient(id, v);
  for (const o of others) for (const id of Object.keys(o.NEW_INGREDIENTS || {})) if (m.NEW_INGREDIENTS?.[id]) console.log(`note: ${id} is also added by lib/chefs/${o.file}; the merge keeps one`);
  const own = new Set((m.RECIPES || []).map((r) => r.id));
  const taken = new Set([...RECIPES.filter((r) => !own.has(r.id)).map((r) => r.id), ...others.flatMap((o) => (o.RECIPES || []).map((r) => r.id))]);
  const R = m.RECIPES || [];
  if (!R.length) bad('export RECIPES is empty');
  const seen = new Set();
  console.log(`\n${C?.name} · ${C?.style}\n`);
  console.log('recipe'.padEnd(44), 'meals'.padEnd(22), 'kcal   P    C    F  fib  net   $   fits  (proc% flagged over 15)');
  for (const r of R) {
    if (taken.has(r.id) || seen.has(r.id)) bad(`recipe id ${r.id} is already used`);
    seen.add(r.id);
    for (const k of ['id', 'name', 'meals', 'prepMin', 'tags', 'ingredients', 'steps', 'cuisine', 'chef']) if (r[k] === undefined) bad(`${r.id}: missing ${k}`);
    if (C && r.chef !== C.id) bad(`${r.id}: chef must be "${C.id}"`);
    if (![1, 2, 3].includes(r.skill)) bad(`${r.id}: skill must be 1, 2 or 3 (see Cooking difficulty)`);
    if (!(r.activeMin > 0 && r.totalMin >= r.activeMin)) bad(`${r.id}: needs activeMin and totalMin (totalMin ≥ activeMin)`);
    for (const ml of r.meals || []) if (!MEALS.includes(ml)) bad(`${r.id}: unknown meal ${ml}`);
    for (const l of r.ingredients || []) {
      if (!ING[l.id]) bad(`${r.id}: unknown ingredient ${l.id} (add it to NEW_INGREDIENTS)`);
      if (!(l.g > 0)) bad(`${r.id}: ${l.id} needs grams`);
    }
    if (!(r.steps?.length >= 2)) bad(`${r.id}: needs at least 2 steps`);
    const n = nutrition(r, ING);
    const snack = r.meals?.length === 1 && r.meals[0] === 'snack';
    if (snack ? n.kcal < 80 || n.kcal > 400 : n.kcal < 250 || n.kcal > 900) bad(`${r.id}: ${Math.round(n.kcal)} kcal per base serving is outside ${snack ? '80–400 (snack)' : '250–900 (meal)'}`);
    if (!snack && n.p < 12 && !(r.tags || []).includes('vegan')) console.log(`note: ${r.id} has only ${n.p.toFixed(0)} g protein`);
    const weight = r.ingredients.reduce((s, l) => s + l.g, 0);
    const proc = Math.round((100 * r.ingredients.filter((l) => groupsOf(l.id, ING).includes('processed')).reduce((s, l) => s + l.g, 0)) / Math.max(weight, 1));
    if (proc > 15) bad(`${r.id}: ${proc}% of its weight is processed food (keep it to 15% or less: see Round two)`);
    const fits = dietFit(r, ING);
    for (const t of ['vegan', 'vegetarian', 'keto', 'paleo', 'carnivore']) if ((r.tags || []).includes(t) && !fits.includes(t)) bad(`${r.id}: tagged ${t} but doesn't meet the working definition`);
    console.log(r.name.slice(0, 43).padEnd(44), (r.meals || []).join(',').padEnd(22), [n.kcal, n.p, n.c, n.f, n.fiber, n.net].map((x) => String(Math.round(x)).padStart(4)).join(' '), n.cost.toFixed(2).padStart(5), ' ', fits.join(' '));
  }
  const count = (d) => R.filter((r) => dietFit(r, ING).includes(d));
  console.log('\ncoverage in this file:', Object.keys(WORKING).map((d) => `${d} ${count(d).length}`).join(' · '));
  console.log('meals:', MEALS.map((ml) => `${ml} ${R.filter((r) => r.meals?.includes(ml)).length}`).join(' · '));
  console.log('tips for:', Object.keys(C?.tips || {}).length, 'recipes');
}

async function checkDiet(file) {
  const { DIET: D } = await import(pathToFileURL(path.resolve(file)));
  if (!D) return bad('export DIET is missing');
  for (const k of ['id', 'label', 'blurb', 'macros', 'foods', 'guidance', 'cautions', 'sources', 'plannerNotes']) if (D[k] === undefined) bad(`DIET.${k} is missing`);
  const { p, c, f } = D.macros?.default || {};
  if (Math.round(p + c + f) !== 100) bad('macros.default p + c + f must be 100 (percent of calories)');
  for (const k of ['allowGroups', 'denyGroups', 'preferGroups', 'limitGroups']) for (const g of [].concat(D.foods?.[k] || []).flatMap((x) => (typeof x === 'string' ? [x] : Object.keys(x)))) if (!FOOD_GROUPS.includes(g)) bad(`foods.${k}: unknown group ${g}`);
  const chefs = await allChefs();
  const ING = ingredientTable(chefs);
  const all = [...new Map([...RECIPES, ...chefs.flatMap((c) => c.RECIPES || [])].map((r) => [r.id, r])).values()];
  const ok = all.filter((r) => allowedBy(D, r, ING));
  console.log(`\n${D.label}: allows ${ok.length} of ${all.length} recipes so far (built-in + ${chefs.length} chef files)`);
  console.log(MEALS.map((ml) => `${ml} ${ok.filter((r) => r.meals.includes(ml)).length}`).join(' · '));
  console.log(ok.map((r) => r.id).join(', '));
}
/** How the planner will read a DIET's foods and recipe rules (see BRIEF). */
export function allowedBy(D, r, ING) {
  const F = D.foods || {};
  for (const l of r.ingredients) {
    const g = groupsOf(l.id, ING);
    if (F.denyIds?.includes(l.id)) return false;
    if (F.allowIds?.includes(l.id)) continue;
    if (F.denyGroups?.some((x) => g.includes(x))) return false;
    if (F.allowGroups && !g.every((x) => F.allowGroups.includes(x))) return false;
  }
  const n = nutrition(r, ING);
  const R = D.recipe || {};
  if (R.maxNetCarbsG != null && n.net > R.maxNetCarbsG) return false;
  if (R.maxCarbPct != null && (n.net * 4) / n.kcal * 100 > R.maxCarbPct) return false;
  if (R.minProteinPct != null && (n.p * 4) / n.kcal * 100 < R.minProteinPct) return false;
  if (R.minFatPct != null && (n.f * 9) / n.kcal * 100 < R.minFatPct) return false;
  return true;
}

async function checkNutrition(file) {
  const m = await import(pathToFileURL(path.resolve(file)));
  for (const k of ['FIBER', 'NUTRITION', 'dayStats', 'nutritionPenalty']) if (!m[k]) bad(`export ${k} is missing`);
  const missing = Object.keys(INGREDIENTS).filter((id) => m.FIBER?.[id] === undefined && INGREDIENTS[id].fiber === undefined);
  if (missing.length) bad(`FIBER is missing ${missing.length} ingredients: ${missing.join(', ')}`);
  if (m.dayStats && m.nutritionPenalty) {
    const lines = RECIPES.slice(0, 4).flatMap((r) => r.ingredients).map((l) => ({ id: l.id, g: l.g * 1.5, ingredient: INGREDIENTS[l.id] }));
    const st = m.dayStats(lines);
    const pen = m.nutritionPenalty(st, { kcal: 2200, p: 150, c: 230, f: 75 }, null);
    console.log('sample day stats:', st, '\npenalty:', pen);
    if (!(typeof pen === 'number' && pen >= 0 && pen < 20)) bad('nutritionPenalty must return a number from 0 up (about 0–3 for an ordinary day)');
  }
}

const file = process.argv[2];
if (!file) { console.log('usage: node scripts/team-check.mjs <file>'); process.exit(2); }
if (file.includes('/chefs/')) await checkChef(file);
else if (file.includes('/diets/')) await checkDiet(file);
else await checkNutrition(file);
if (problems.length) { console.log('\nFIX:\n- ' + [...new Set(problems)].join('\n- ')); process.exit(1); }
console.log('\nOK');

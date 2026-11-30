// Meal-planning core. Pure functions with no I/O, imported by both the browser
// (for instant recalculation when a meal is swapped) and the server.
//
// Model: both people eat the SAME recipe at each meal, but each gets their own
// portion, scaled so the meal supplies that person's share of daily calories.
// The planner picks recipes whose protein/carb/fat balance best matches the
// two people's targets, while staying inside the weekly grocery budget.

import { INGREDIENTS, macrosFor, costFor, AISLE_ORDER } from './ingredients.js';

export const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'];
export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const DEFAULT_SPLIT = { breakfast: 0.25, lunch: 0.3, dinner: 0.35, snack: 0.1 };

// Staples most kitchens already have; they're listed but can be ticked off.
export const PANTRY = new Set(['olive_oil', 'butter', 'honey', 'maple_syrup', 'soy_sauce', 'taco_seasoning', 'garlic']);

const MIN_PORTION = 0.5;
const MAX_PORTION = 3;

// ---------------------------------------------------------------- recipes

/**
 * Nutrition and estimated cost for ONE base serving of a recipe.
 * Ingredient lines either reference the database (`id`) or, for imported
 * recipes, carry their own `name`, `g`, macros and optional `estPrice`.
 */
export function recipeNutrition(recipe) {
  const tot = { kcal: 0, p: 0, c: 0, f: 0, cost: 0 };
  for (const line of recipe.ingredients) {
    if (line.id && INGREDIENTS[line.id]) {
      const m = macrosFor(line.id, line.g);
      tot.kcal += m.kcal; tot.p += m.p; tot.c += m.c; tot.f += m.f;
      tot.cost += costFor(line.id, line.g);
    } else {
      tot.kcal += line.kcal || 0; tot.p += line.p || 0; tot.c += line.c || 0; tot.f += line.f || 0;
      tot.cost += line.estPrice || 0;
    }
  }
  return tot;
}

/** Attach computed `nutrition` to every recipe (memoised on the object). */
export function prepareRecipes(recipes) {
  for (const r of recipes) if (!r.nutrition) r.nutrition = recipeNutrition(r);
  return recipes;
}

// ---------------------------------------------------------------- people

/** Normalise a person's targets; fills kcal from macros if missing. */
export function normalisePerson(p) {
  const out = { name: p.name || 'Person', kcal: +p.kcal || 0, p: +p.p || 0, c: +p.c || 0, f: +p.f || 0 };
  const fromMacros = out.p * 4 + out.c * 4 + out.f * 9;
  if (!out.kcal) out.kcal = fromMacros || 2000;
  if (!fromMacros) { // default 30/40/30 split
    out.p = (out.kcal * 0.3) / 4; out.c = (out.kcal * 0.4) / 4; out.f = (out.kcal * 0.3) / 9;
  }
  return out;
}

/** Turn calories + a percentage split into gram targets. */
export function macrosFromSplit(kcal, pPct, cPct, fPct) {
  return { kcal, p: Math.round((kcal * pPct) / 400), c: Math.round((kcal * cPct) / 400), f: Math.round((kcal * fPct) / 900) };
}

// ---------------------------------------------------------------- scoring

export function portionFor(recipe, person, meal, split = DEFAULT_SPLIT) {
  const target = person.kcal * (split[meal] ?? 0.25);
  const raw = target / Math.max(recipe.nutrition.kcal, 1);
  // Round to the nearest quarter serving so amounts are cookable.
  return Math.min(MAX_PORTION, Math.max(MIN_PORTION, Math.round(raw * 4) / 4));
}

/** How far a meal's macros are from each person's per-meal targets (0 = perfect). */
function macroError(recipe, people, meal, split) {
  let err = 0;
  for (const person of people) {
    const share = split[meal] ?? 0.25;
    const mult = portionFor(recipe, person, meal, split);
    const n = recipe.nutrition;
    const rel = (got, want) => (want > 0 ? (got - want) / want : 0);
    const dp = rel(n.p * mult, person.p * share);
    const dc = rel(n.c * mult, person.c * share);
    const df = rel(n.f * mult, person.f * share);
    const dk = rel(n.kcal * mult, person.kcal * share);
    // Under-shooting protein matters most; going over on protein is fine-ish.
    err += 3.5 * (dp < 0 ? dp * dp : 0.3 * dp * dp) + dc * dc + df * df + 1.5 * dk * dk;
  }
  return err / people.length;
}

function mealCost(recipe, people, meal, split) {
  return people.reduce((s, p) => s + recipe.nutrition.cost * portionFor(recipe, p, meal, split), 0);
}

// Small deterministic PRNG so "Regenerate" gives a new plan but a given seed is repeatable.
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

function recipeAllowed(r, meal, prefs) {
  if (!r.meals.includes(meal)) return false;
  if (prefs.vegetarian && !r.tags?.includes('vegetarian')) return false;
  if (prefs.exclude?.length) {
    const ids = r.ingredients.map((i) => i.id || i.name?.toLowerCase());
    if (prefs.exclude.some((x) => ids.includes(x))) return false;
  }
  return true;
}

// ---------------------------------------------------------------- planning

/**
 * Build a week plan.
 * @param {object} o
 * @param {object[]} o.people      [{name,kcal,p,c,f}, ...]
 * @param {object[]} o.recipes     library (built-in + imported)
 * @param {number}   o.budget      weekly grocery budget in dollars
 * @param {number}   [o.days=7]
 * @param {string[]} [o.meals]     which meals to plan
 * @param {object}   [o.locks]     { "dayIndex:meal": recipeId } — kept as-is
 * @param {object}   [o.prefs]     { vegetarian, exclude: [ingredientId] }
 * @param {number}   [o.seed]
 */
export function buildPlan(o) {
  const people = o.people.map(normalisePerson);
  const recipes = prepareRecipes(o.recipes);
  const days = o.days ?? 7;
  const meals = o.meals ?? MEALS;
  const split = normaliseSplit(o.split ?? DEFAULT_SPLIT, meals);
  const locks = o.locks ?? {};
  const prefs = o.prefs ?? {};
  const seed = o.seed ?? Date.now();
  const budget = +o.budget || Infinity;

  // Try increasingly cost-sensitive weightings until the shopping list fits the budget.
  const lambdas = [0, 0.1, 0.25, 0.5, 0.8, 1.2, 1.8, 2.7, 4, 6, 9, 14];
  let best = null;
  for (const lambda of lambdas) {
    const plan = planWithLambda({ people, recipes, days, meals, split, locks, prefs, seed, lambda });
    const list = buildShoppingList(plan, recipes, people);
    plan.estimatedCost = list.total;
    if (!best || plan.estimatedCost < best.estimatedCost) best = plan;
    if (plan.estimatedCost <= budget) { best = plan; break; }
  }
  best.overBudget = best.estimatedCost > budget;
  return best;
}

function normaliseSplit(split, meals) {
  const total = meals.reduce((s, m) => s + (split[m] ?? 0), 0) || 1;
  return Object.fromEntries(meals.map((m) => [m, (split[m] ?? 0) / total]));
}

function planWithLambda({ people, recipes, days, meals, split, locks, prefs, seed, lambda }) {
  const rand = rng(seed);
  const REF_MEAL_COST = 3; // dollars per person-meal; scales the cost term
  const used = new Map(); // recipeId -> times used this week
  const bought = new Map(); // ingredientId -> grams needed so far this week
  const byId = new Map(recipes.map((r) => [r.id, r]));
  const plan = { days: [], people, meals, split, seed };

  // Extra money this recipe adds to the shopping list given what's already on it.
  // Rewards reusing an open bag of spinach over buying a fifth new item.
  const marginalCost = (r, meal) => {
    const mult = people.reduce((s, p) => s + portionFor(r, p, meal, split), 0);
    let cost = 0;
    for (const line of r.ingredients) {
      const ing = line.id && INGREDIENTS[line.id];
      if (!ing) { cost += (line.estPrice || 0) * mult; continue; }
      const before = bought.get(line.id) || 0;
      const after = before + line.g * mult;
      cost += (Math.ceil(after / ing.pkg.g) - Math.ceil(before / ing.pkg.g)) * ing.pkg.price;
    }
    return cost;
  };
  const addToCart = (r, meal) => {
    const mult = people.reduce((s, p) => s + portionFor(r, p, meal, split), 0);
    for (const line of r.ingredients) {
      if (line.id && INGREDIENTS[line.id]) bought.set(line.id, (bought.get(line.id) || 0) + line.g * mult);
    }
  };

  for (let d = 0; d < days; d++) {
    const day = { name: DAY_NAMES[d % 7], meals: {} };
    const usedToday = new Set();
    for (const meal of meals) {
      const key = `${d}:${meal}`;
      const candidates = recipes.filter((r) => recipeAllowed(r, meal, prefs));
      const scored = candidates.map((r) => {
        const times = used.get(r.id) || 0;
        const repeat = times * 0.6 + (times >= 2 ? 1.5 : 0) + (times >= 3 ? 4 : 0) + (usedToday.has(r.id) ? 10 : 0);
        const cost = 0.5 * mealCost(r, people, meal, split) + 0.5 * marginalCost(r, meal);
        const score = macroError(r, people, meal, split) + (lambda * cost) / (REF_MEAL_COST * people.length) + repeat + rand() * 0.25;
        return { id: r.id, score };
      }).sort((a, b) => a.score - b.score);

      const lockedId = locks[key] && byId.has(locks[key]) ? locks[key] : null;
      const chosen = lockedId ?? scored[0]?.id ?? null;
      const options = scored.filter((s) => s.id !== chosen).slice(0, 4).map((s) => s.id);
      day.meals[meal] = { recipeId: chosen, options, locked: !!lockedId };
      if (chosen) {
        used.set(chosen, (used.get(chosen) || 0) + 1);
        usedToday.add(chosen);
        addToCart(byId.get(chosen), meal);
      }
    }
    plan.days.push(day);
  }
  return plan;
}

// ---------------------------------------------------------------- totals

/** Per-person portions and macros for one planned meal. */
export function mealDetail(recipe, people, meal, split = DEFAULT_SPLIT) {
  return people.map((person) => {
    const mult = portionFor(recipe, person, meal, split);
    const n = recipe.nutrition;
    return { mult, kcal: n.kcal * mult, p: n.p * mult, c: n.c * mult, f: n.f * mult, cost: n.cost * mult };
  });
}

/** Daily totals per person for one day of a plan. */
export function dayTotals(day, recipesById, people, split) {
  const totals = people.map(() => ({ kcal: 0, p: 0, c: 0, f: 0, cost: 0 }));
  for (const [meal, slot] of Object.entries(day.meals)) {
    const r = recipesById.get(slot.recipeId);
    if (!r) continue;
    mealDetail(r, people, meal, split).forEach((m, i) => {
      for (const k of ['kcal', 'p', 'c', 'f', 'cost']) totals[i][k] += m[k];
    });
  }
  return totals;
}

// ---------------------------------------------------------------- shopping list

function lineKey(line) {
  return line.id && INGREDIENTS[line.id] ? line.id : 'x:' + (line.name || '').toLowerCase().trim();
}

/**
 * Aggregate everything the week needs into a shopping list with estimated
 * package counts and prices. Live store prices are layered on later by the server.
 */
export function buildShoppingList(plan, recipes, people = plan.people) {
  const byId = recipes instanceof Map ? recipes : new Map(recipes.map((r) => [r.id, r]));
  const need = new Map(); // key -> { grams, line, usedIn:Set }

  plan.days.forEach((day) => {
    for (const [meal, slot] of Object.entries(day.meals)) {
      const r = byId.get(slot.recipeId);
      if (!r) continue;
      if (!r.nutrition) r.nutrition = recipeNutrition(r);
      const totalMult = people.reduce((s, p) => s + portionFor(r, p, meal, plan.split), 0);
      for (const line of r.ingredients) {
        const key = lineKey(line);
        const e = need.get(key) || { grams: 0, line, usedIn: new Set(), estPrice: 0 };
        e.grams += line.g * totalMult;
        if (!(line.id && INGREDIENTS[line.id])) e.estPrice += (line.estPrice || 0) * totalMult;
        e.usedIn.add(r.name);
        need.set(key, e);
      }
    }
  });

  const items = [];
  for (const [key, e] of need) {
    const ing = INGREDIENTS[key];
    if (ing) {
      const packages = Math.max(1, Math.ceil(e.grams / ing.pkg.g - 0.03)); // tiny tolerance for rounding
      items.push({
        key, name: ing.name, aisle: ing.aisle, grams: e.grams, amount: formatAmount(key, e.grams),
        packages, packageLabel: ing.pkg.label, unitPrice: ing.pkg.price, price: packages * ing.pkg.price,
        search: ing.search, pkgGrams: ing.pkg.g, each: ing.each || null,
        pantry: PANTRY.has(key), usedIn: [...e.usedIn], priceSource: 'estimate',
      });
    } else {
      items.push({
        key, name: e.line.name, aisle: e.line.aisle || 'Other', grams: e.grams, amount: formatAmount(null, e.grams),
        packages: 1, packageLabel: '', unitPrice: e.estPrice, price: e.estPrice,
        search: e.line.search || e.line.name, pkgGrams: null, each: null,
        pantry: false, usedIn: [...e.usedIn], priceSource: 'estimate',
      });
    }
  }
  items.sort((a, b) => aisleIndex(a.aisle) - aisleIndex(b.aisle) || a.name.localeCompare(b.name));
  return { items, total: items.reduce((s, i) => s + (i.pantry ? 0 : i.price), 0) };
}

function aisleIndex(a) {
  const i = AISLE_ORDER.indexOf(a);
  return i === -1 ? AISLE_ORDER.length : i;
}

/** Human-friendly amount: counts for whole items, oz/lb otherwise. */
export function formatAmount(id, grams) {
  const ing = id ? INGREDIENTS[id] : null;
  if (ing?.each && ing.each >= 25) {
    const n = grams / ing.each;
    return `${n < 10 ? Math.ceil(n * 2 - 0.05) / 2 : Math.ceil(n)} × ${ing.name.split(',')[0].replace(/s$/, '').toLowerCase()}`;
  }
  const oz = grams / 28.35;
  if (oz >= 16) return `${(oz / 16).toFixed(1)} lb`;
  if (oz >= 1) return `${oz.toFixed(oz < 4 ? 1 : 0)} oz`;
  return `${Math.round(grams)} g`;
}

/** Amount text for one recipe line at a given multiplier, for recipe cards. */
export function lineAmount(line, mult = 1) {
  const g = line.g * mult;
  if (line.id && INGREDIENTS[line.id]) {
    const ing = INGREDIENTS[line.id];
    if (ing.each && ing.each >= 25) {
      const n = Math.round((g / ing.each) * 4) / 4;
      return `${n} (${Math.round(g)} g)`;
    }
  }
  return `${Math.round(g)} g (${(g / 28.35).toFixed(1)} oz)`;
}

export function ingredientName(line) {
  return (line.id && INGREDIENTS[line.id]?.name) || line.name || line.id;
}

// ---------------------------------------------------------------- remix

/**
 * What's in the kitchen for one meal slot: everything bought for the week (whole
 * packages) plus anything ticked "already have", minus what every OTHER meal of the
 * week still needs. Returns Map key -> { grams, name, id, unlimited }.
 */
export function kitchenStock(plan, recipes, people, { have = {}, list = null, skip } = {}) {
  const byId = recipes instanceof Map ? recipes : new Map(recipes.map((r) => [r.id, r]));
  const bought = list?.items?.length ? list : buildShoppingList(plan, byId, people);
  const stock = new Map();
  for (const it of bought.items) {
    const grams = it.pkgGrams ? it.packages * it.pkgGrams : it.grams;
    stock.set(it.key, { key: it.key, id: INGREDIENTS[it.key] ? it.key : null, name: it.name, grams, unlimited: !!have[it.key] || PANTRY.has(it.key) });
  }
  for (const k of Object.keys(have)) if (have[k] && !stock.has(k) && INGREDIENTS[k]) stock.set(k, { key: k, id: k, name: INGREDIENTS[k].name, grams: 0, unlimited: true });
  for (const k of PANTRY) if (!stock.has(k)) stock.set(k, { key: k, id: k, name: INGREDIENTS[k].name, grams: 0, unlimited: true });
  plan.days.forEach((day, d) => {
    for (const [meal, slot] of Object.entries(day.meals)) {
      if (`${d}:${meal}` === skip) continue;
      const r = byId.get(slot.recipeId);
      if (!r) continue;
      const mult = people.reduce((s, p) => s + portionFor(r, p, meal, plan.split), 0);
      for (const line of r.ingredients) {
        const e = stock.get(lineKey(line));
        if (e && !e.unlimited) e.grams -= line.g * mult;
      }
    }
  });
  for (const e of stock.values()) e.grams = Math.max(0, e.grams);
  return stock;
}

/**
 * Remix one meal: ways to swap it out mid-week.
 *  - swaps: the same meal on another day (nothing new to buy)
 *  - fromKitchen: recipes ranked by how little extra they need beyond what's in the kitchen,
 *    then by how well they fit everyone's targets
 *  - leftovers: what's in the kitchen, for creating a brand-new recipe
 */
export function remixOptions(plan, recipes, people, { day, meal, have = {}, list = null, prefs = {}, limit = 6 }) {
  const byId = recipes instanceof Map ? recipes : new Map(recipes.map((r) => [r.id, r]));
  const all = [...byId.values()];
  for (const r of all) if (!r.nutrition) r.nutrition = recipeNutrition(r);
  const split = plan.split || DEFAULT_SPLIT;
  const key = `${day}:${meal}`;
  const current = plan.days[day]?.meals[meal]?.recipeId;

  const swaps = plan.days.map((dd, i) => ({ day: i, name: dd.name, recipeId: dd.meals[meal]?.recipeId }))
    .filter((s) => s.day !== day && s.recipeId && s.recipeId !== current)
    // upcoming days first (nearest first), then earlier days
    .sort((a, b) => ((a.day < day) - (b.day < day)) || (Math.abs(a.day - day) - Math.abs(b.day - day)));

  const stock = kitchenStock(plan, byId, people, { have, list, skip: key });
  const used = new Map();
  plan.days.forEach((dd) => Object.values(dd.meals).forEach((s) => used.set(s.recipeId, (used.get(s.recipeId) || 0) + 1)));

  const fromKitchen = all.filter((r) => r.id !== current && recipeAllowed(r, meal, prefs)).map((r) => {
    const mult = people.reduce((s, p) => s + portionFor(r, p, meal, split), 0);
    let extraCost = 0;
    const missing = [];
    const usesUp = [];
    for (const line of r.ingredients) {
      const k = lineKey(line);
      const need = line.g * mult;
      const e = stock.get(k);
      const ing = line.id && INGREDIENTS[line.id];
      if (e?.unlimited) continue;
      const short = need - (e?.grams || 0);
      if (short <= Math.max(5, need * 0.1)) { // close enough: a little short is fine
        if (e && !PANTRY.has(k)) usesUp.push(e.name);
        continue;
      }
      missing.push(ing ? ing.name : line.name);
      extraCost += ing ? Math.ceil(short / ing.pkg.g) * ing.pkg.price : (line.estPrice || 0) * mult;
    }
    const repeat = (used.get(r.id) || 0) * 0.8;
    const score = extraCost * 1.5 + macroError(r, people, meal, split) * 2 + repeat - usesUp.length * 0.15;
    return { recipeId: r.id, extraCost: Math.round(extraCost * 100) / 100, missing, usesUp: [...new Set(usesUp)], score };
  }).sort((a, b) => a.score - b.score).slice(0, limit);

  const leftovers = [...stock.values()]
    .filter((e) => e.unlimited ? INGREDIENTS[e.key] && !PANTRY.has(e.key) : e.grams >= (INGREDIENTS[e.key]?.each ? INGREDIENTS[e.key].each * 0.9 : 40))
    .map((e) => ({ id: e.id, name: e.name, grams: e.unlimited ? null : Math.round(e.grams) }));
  const pantry = [...PANTRY].map((k) => INGREDIENTS[k]?.name).filter(Boolean);

  return { swaps, fromKitchen, leftovers, pantry };
}

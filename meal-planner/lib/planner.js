// Meal-planning core. Pure functions with no I/O, imported by both the browser
// (for instant recalculation when a meal is swapped) and the server.
//
// Model: both people eat the SAME recipe at each meal, but each gets their own
// portion, scaled so the meal supplies that person's share of daily calories.
// The planner picks recipes whose protein/carb/fat balance best matches the
// two people's targets, while staying inside the weekly grocery budget.

import { INGREDIENTS, macrosFor, costFor, AISLE_ORDER } from './ingredients.js';
import { DIETS } from './diets/index.js';
import * as NUT from './nutrition.js';
const { FIBER, dayStats, nutritionPenalty, dayNotes } = NUT;

export const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'];
export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const DEFAULT_SPLIT = { breakfast: 0.25, lunch: 0.3, dinner: 0.35, snack: 0.1 };

// Staples most kitchens already have; they're listed but can be ticked off.
export const PANTRY = new Set(['olive_oil', 'butter', 'honey', 'maple_syrup', 'soy_sauce', 'taco_seasoning', 'garlic',
  ...Object.keys(INGREDIENTS).filter((k) => INGREDIENTS[k].pantry)]); // + salt, dried spices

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
function macroError(recipe, people, meal, split, strict = false) {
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
    // Under-shooting protein matters most; going over on protein is fine-ish (unless the macros are strict).
    err += 3.5 * (dp < 0 ? dp * dp : (strict ? 0.8 : 0.3) * dp * dp) + dc * dc + df * df + 1.5 * dk * dk;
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

// ---------------------------------------------------------------- foods

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/**
 * Whether a recipe line is a given food: a database id matches itself only ("chicken_breast"); a plain word
 * matches any ingredient whose name has it ("chicken" → breasts and thighs, "bean" → black beans, never
 * "egg" → eggplant).
 */
export function lineIs(line, food) {
  const f = String(food || '').toLowerCase().trim();
  if (!f) return false;
  if (line.id === f) return true;
  if (INGREDIENTS[f]) return false;
  const name = ((line.id && INGREDIENTS[line.id]?.name) || line.name || '').toLowerCase();
  return new RegExp(`(^|[^a-z])${escRe(f.replace(/_/g, ' '))}(s|es)?([^a-z]|$)`).test(name);
}
export const recipeUses = (r, food) => r.ingredients.some((l) => lineIs(l, food));

function recipeAllowed(r, meal, prefs) {
  if (!r.meals.includes(meal)) return false;
  if (prefs.vegetarian && !r.tags?.includes('vegetarian')) return false;
  if (prefs.diet && DIETS[prefs.diet] && !dietAllows(DIETS[prefs.diet], r)) return false;
  if (prefs.exclude?.length && prefs.exclude.some((x) => recipeUses(r, x))) return false;
  return true;
}

// ---------------------------------------------------------------- diets and nutrition

/** A recipe line as a database-shaped ingredient (imported lines carry their own totals). */
function lineIngredient(line) {
  if (line.id && INGREDIENTS[line.id]) return INGREDIENTS[line.id];
  const per = 100 / Math.max(line.g || 1, 1);
  return { kcal: (line.kcal || 0) * per, p: (line.p || 0) * per, c: (line.c || 0) * per, f: (line.f || 0) * per, fiber: 0, groups: [] };
}

/**
 * Whether a diet (lib/diets) allows a recipe: its food rules (allow/deny by group or id; an id rule beats a group
 * rule) and its per-serving rules (net carbs, carb/protein/fat share of calories).
 */
export function dietAllows(D, r) {
  if (!D) return true;
  const F = D.foods || {};
  const n = { kcal: 0, p: 0, c: 0, f: 0, fiber: 0 };
  for (const l of r.ingredients) {
    const ing = lineIngredient(l);
    const g = ing.groups || [];
    if (l.id && F.denyIds?.includes(l.id)) return false;
    if (!(l.id && F.allowIds?.includes(l.id))) {
      if (F.denyGroups?.some((x) => g.includes(x))) return false;
      if (F.allowGroups && (!g.length || !g.every((x) => F.allowGroups.includes(x)))) return false;
    }
    const k = l.g / 100;
    n.kcal += ing.kcal * k; n.p += ing.p * k; n.c += ing.c * k; n.f += ing.f * k; n.fiber += (ing.fiber ?? FIBER[l.id] ?? 0) * k;
  }
  const R = D.recipe || {}, net = Math.max(0, n.c - n.fiber), kcal = Math.max(n.kcal, 1);
  if (R.maxNetCarbsG != null && net > R.maxNetCarbsG) return false;
  if (R.maxCarbPct != null && (net * 400) / kcal > R.maxCarbPct) return false;
  if (R.minProteinPct != null && (n.p * 400) / kcal < R.minProteinPct) return false;
  if (R.minFatPct != null && (n.f * 900) / kcal < R.minFatPct) return false;
  return true;
}

/** Share (0–1, by weight) of a recipe in the diet's preferred food groups. */
function preferShare(D, r) {
  const want = D?.foods?.preferGroups;
  if (!want?.length) return 0;
  let all = 0, good = 0;
  for (const l of r.ingredients) { all += l.g; if ((lineIngredient(l).groups || []).some((g) => want.includes(g))) good += l.g; }
  return all ? good / all : 0;
}

/** dayStats for one person's portion of one recipe; days add these up (addStats). */
const portionStats = (r, mult) => dayStats(r.ingredients.map((l) => ({ id: l.id, g: l.g * mult, ingredient: lineIngredient(l) })));
function addStats(a, b) {
  if (!a) return { ...b, groupG: { ...b.groupG } };
  for (const k in b) if (typeof b[k] === 'number') a[k] = (a[k] || 0) + b[k];
  for (const g in b.groupG) a.groupG[g] = (a.groupG[g] || 0) + b.groupG[g];
  return a;
}
/** Over a diet's daily net-carb cap (keto, carnivore): smooth, ~1 at 50% over. */
function carbCapPenalty(st, D) {
  const cap = D?.perDay?.netCarbsMaxG;
  if (!cap || !st) return 0;
  const over = Math.max(0, (st.c - st.fiberG) / cap - 1);
  return 4 * over * over;
}

/**
 * Nutrition for each day of a plan, per person: dayStats, the general nutrition notes ("Low on fiber…"), and
 * the diet's net-carb count. For the day view.
 */
export function dayNutrition(day, recipesById, people, split = DEFAULT_SPLIT, dietId = null) {
  const D = DIETS[dietId] || null;
  return people.map((person) => {
    let st = null;
    for (const [meal, slot] of Object.entries(day.meals)) {
      const r = recipesById.get(slot.recipeId);
      if (r) st = addStats(st, portionStats(r, portionFor(r, person, meal, split)));
    }
    return st ? { stats: st, notes: dayNotes(st, person, D), netCarbs: Math.max(0, st.c - st.fiberG) } : { stats: null, notes: [], netCarbs: 0 };
  });
}

/**
 * What makes a meal feel like "that again": its main protein and its base (the rice, pasta, oats or bread).
 * Pantry staples never count.
 */
export function mainFoods(r) {
  if (r._mains) return r._mains;
  let prot = null, base = null, bp = 0, bc = 0;
  for (const line of r.ingredients) {
    const key = lineKey(line);
    if (PANTRY.has(key)) continue;
    const ing = line.id && INGREDIENTS[line.id];
    const p = ing ? (ing.p * line.g) / 100 : +line.p || 0;
    const c = ing ? (ing.c * line.g) / 100 : +line.c || 0;
    if (p > bp) { bp = p; prot = key; }
    if (c > bc) { bc = c; base = key; }
  }
  const mains = [...new Set([prot, base].filter(Boolean))];
  Object.defineProperty(r, '_mains', { value: mains, enumerable: false, configurable: true });
  return mains;
}

// ---------------------------------------------------------------- planning

/** How hard the planner works to avoid repeats. Budget pressure softens it: a tight week reuses more. */
export const VARIETY = { budget: 0.45, balanced: 1, max: 1.9 };

/**
 * Cooking difficulty: how much skill and time a member wants to spend. Soft limits, so a thin diet still fills
 * the week; each step past a limit costs more, and a skill-3 recipe on Easy is all but ruled out.
 *   skill: highest comfortable level (1 easy, 2 some technique, 3 involved); active/total: minutes.
 */
export const COOKING = {
  easy: { skill: 1, active: 15, total: 30, label: 'Easy', hint: 'Simple, about 15 min hands-on' },
  moderate: { skill: 2, active: 30, total: 60, label: 'Moderate', hint: 'Some technique, up to 30 min hands-on' },
  any: { skill: 3, active: Infinity, total: Infinity, label: 'Any', hint: 'Bring on the projects' },
};
export const recipeSkill = (r) => r.skill || (r.prepMin > 40 ? 2 : 1);
export const recipeActive = (r) => r.activeMin || Math.min(r.prepMin || 20, 30);
export const recipeTotal = (r) => r.totalMin || r.prepMin || 20;
/** 0 when a recipe sits within the chosen level; grows with every level and minute past it. */
export function cookingPenalty(r, level) {
  const L = COOKING[level];
  if (!L || level === 'any') return 0;
  const over = recipeSkill(r) - L.skill;
  const a = Math.max(0, recipeActive(r) - L.active) / L.active, t = Math.max(0, recipeTotal(r) - L.total) / L.total;
  // Make-ahead batches are easy on the day: half the time penalty.
  const ahead = r.tags?.includes('make-ahead') || r.tags?.includes('meal-prep') ? 0.5 : 1;
  return (over > 0 ? 1.6 * over * over : 0) + ahead * (1.4 * a + 0.6 * t);
}

/**
 * Build a week plan.
 * @param {object} o
 * @param {object[]} o.people      [{name,kcal,p,c,f}, ...]
 * @param {object[]} o.recipes     library (built-in + imported)
 * @param {number}   o.budget      weekly grocery budget in dollars
 * @param {number}   [o.days=7]
 * @param {string[]} [o.meals]     which meals to plan
 * @param {object}   [o.locks]     { "dayIndex:meal": recipeId } — kept as-is
 * @param {object}   [o.prefs]
 *   vegetarian, exclude: [food]   never use these (ingredient ids or words like "mushroom")
 *   include: [food]               work these foods into the week
 *   recipes: [recipeId]           make each of these at least once
 *   recent: [recipeId]            last week's meals, used less this week
 *   strict: bool                  fitness mode: hit every day's macros closely, cost and variety come second
 *   variety: 'budget'|'balanced'|'max'
 * @param {number}   [o.seed]
 */
export function buildPlan(o) {
  const people = o.people.map(normalisePerson);
  const recipes = prepareRecipes(o.recipes);
  const days = o.days ?? 7;
  const meals = o.meals ?? MEALS;
  const split = normaliseSplit(o.split ?? DEFAULT_SPLIT, meals);
  const locks = o.locks ?? {};
  const prefs = cleanPrefs(o.prefs ?? {});
  const seed = o.seed ?? Date.now();
  const budget = +o.budget || Infinity;

  // Try increasingly cost-sensitive weightings until the shopping list fits the budget.
  const lambdas = [0, 0.1, 0.25, 0.5, 0.8, 1.2, 1.8, 2.7, 4, 6, 9, 14];
  let best = null;
  const tried = [];
  for (const lambda of lambdas) {
    const plan = planWithLambda({ people, recipes, days, meals, split, locks, prefs, seed, lambda });
    plan.estimatedCost = buildShoppingList(plan, recipes, people).total;
    tried.push(plan);
    if (plan.estimatedCost <= budget) { best = plan; best.lambda = lambda; break; }
  }
  // A second start at the same weighting (different tie-breaks and swap order) often finds a better week;
  // keep whichever scores lower and still fits the budget.
  if (best) {
    const alt = planWithLambda({ people, recipes, days, meals, split, locks, prefs, seed: seed + 7919, lambda: best.lambda });
    alt.estimatedCost = buildShoppingList(alt, recipes, people).total;
    if (alt.score < best.score - 1e-9 && alt.estimatedCost <= budget) best = alt;
  }
  if (!best) {
    // Nothing fits: stay close to the cheapest week that still makes every recipe the member picked,
    // and of those pick the most varied one.
    const idsOf = (p) => new Set(p.days.flatMap((d) => Object.values(d.meals).map((s) => s.recipeId)));
    const picked = prefs.recipes.filter((id) => recipes.some((r) => r.id === id));
    const keeps = tried.filter((p) => { const s = idsOf(p); return picked.every((id) => s.has(id)); });
    const pool = keeps.length ? keeps : tried;
    const cheapest = Math.min(...pool.map((p) => p.estimatedCost));
    const near = pool.filter((p) => p.estimatedCost <= cheapest * 1.04);
    const varied = (p) => idsOf(p).size;
    best = near.sort((a, b) => varied(b) - varied(a) || a.estimatedCost - b.estimatedCost)[0];
  }
  best.overBudget = best.estimatedCost > budget;
  best.options = { strict: prefs.strict, variety: prefs.variety, diet: prefs.diet, cooking: prefs.cooking };
  delete best.score; delete best.lambda;
  best.fit = planFit(best, recipes);
  return best;
}

function cleanPrefs(p) {
  const list = (v) => (Array.isArray(v) ? [...new Set(v.map((x) => String(x).toLowerCase().trim()).filter(Boolean))].slice(0, 40) : []);
  return {
    vegetarian: !!p.vegetarian,
    exclude: list(p.exclude),
    include: list(p.include),
    recipes: Array.isArray(p.recipes) ? [...new Set(p.recipes.map(String))].slice(0, 21) : [],
    recent: Array.isArray(p.recent) ? p.recent.map(String).slice(0, 60) : [],
    strict: !!p.strict,
    variety: VARIETY[p.variety] ? p.variety : 'balanced',
    diet: DIETS[p.diet] ? p.diet : null,
    cooking: COOKING[p.cooking] ? p.cooking : 'any',
  };
}

function normaliseSplit(split, meals) {
  const total = meals.reduce((s, m) => s + (split[m] ?? 0), 0) || 1;
  return Object.fromEntries(meals.map((m) => [m, (split[m] ?? 0) / total]));
}

/** How far a day's totals are from one person's daily targets (0 = perfect), shaped like macroError. */
function dayError(t, person, share = 1, strict = false) {
  const rel = (got, want) => (want > 0 ? (got - want) / want : 0);
  const dp = rel(t.p, person.p * share), dc = rel(t.c, person.c * share), df = rel(t.f, person.f * share), dk = rel(t.kcal, person.kcal * share);
  return 3.5 * (dp < 0 ? dp * dp : (strict ? 0.8 : 0.3) * dp * dp) + dc * dc + df * df + 1.5 * dk * dk;
}

/** Nutrient-density nudge, 0–0.4: whole, nutrient-dense recipes edge out the rest at equal fit and cost. */
function densityNudge(r) {
  const d = NUT.densityOf(r.ingredients.map((l) => ({ id: l.id, g: l.g, ingredient: lineIngredient(l) })));
  // densityOf is 0–100: under ~35 is mostly refined or fatty food, 55+ is nutrient-rich.
  return Number.isFinite(d) ? 0.4 * Math.max(0, Math.min(1, (d - 30) / 40)) : 0;
}

const REF_MEAL_COST = 3; // dollars per person-meal; scales the cost term

/**
 * One plan at one cost weighting: a greedy first pass that fills the week day by day, then a few rounds of
 * swapping single meals whenever that makes the whole week better (fit + cost + variety). The greedy pass
 * alone front-loads the best recipes and leaves the end of the week with leftovers; the swap rounds fix that.
 */
function planWithLambda({ people, recipes, days, meals, split, locks, prefs, seed, lambda }) {
  const rand = rng(seed);
  const byId = new Map(recipes.map((r) => [r.id, r]));
  const strict = prefs.strict;
  const MW = strict ? 4 : 1; // macro weight
  const DW = strict ? 3 : 0; // whole-day macro weight
  const vw = VARIETY[prefs.variety] * (strict ? 0.7 : 1);
  const costW = lambda / (REF_MEAL_COST * people.length);
  const wanted = new Set(prefs.recipes.filter((id) => byId.has(id)));
  const diet = DIETS[prefs.diet] || null;
  const PW = 40; // daily protein shortfall
  const NW = 0.25; // nutrition (fiber, veg, sugar…) weight per person-day
  const recent = new Set(prefs.recent);
  const CKW = 3; // cooking difficulty
  const cumShare = {};
  meals.reduce((s, m) => (cumShare[m] = s + split[m]), 0);

  // Per recipe × meal: portions, macro error, cost. Every lookup after the first is free.
  const memo = new Map();
  const info = (r, meal) => {
    const k = r.id + '|' + meal;
    let v = memo.get(k);
    if (!v) {
      const mults = people.map((p) => portionFor(r, p, meal, split));
      const n = r.nutrition;
      v = {
        mults, mult: mults.reduce((a, b) => a + b, 0), err: macroError(r, people, meal, split, strict),
        cost: mealCost(r, people, meal, split), mains: mainFoods(r),
        macros: mults.map((m) => ({ kcal: n.kcal * m, p: n.p * m, c: n.c * m, f: n.f * m })),
        include: prefs.include.filter((f) => recipeUses(r, f)),
        prefer: preferShare(diet, r),
        stats: mults.map((m) => portionStats(r, m)),
        cook: CKW * cookingPenalty(r, prefs.cooking),
        dense: NUT.densityOf ? densityNudge(r) : 0,
      };
      memo.set(k, v);
    }
    return v;
  };

  // ---- the shopping list so far, for the "reuse what's already bought" part of the cost
  const bought = new Map();
  const marginalCost = (r, mult) => {
    let cost = 0;
    for (const line of r.ingredients) {
      const ing = line.id && INGREDIENTS[line.id];
      if (!ing) { cost += (line.estPrice || 0) * mult; continue; }
      const before = bought.get(line.id) || 0;
      cost += (Math.ceil((before + line.g * mult) / ing.pkg.g) - Math.ceil(before / ing.pkg.g)) * ing.pkg.price;
    }
    return cost;
  };
  const addToCart = (r, mult) => {
    for (const line of r.ingredients) if (line.id && INGREDIENTS[line.id]) bought.set(line.id, (bought.get(line.id) || 0) + line.g * mult);
  };

  // ---- greedy first pass
  const grid = []; // grid[d][meal] = recipeId
  const slots = [];
  const used = new Map(), lastDay = new Map(), mainCount = new Map(), foodCount = new Map();
  for (let d = 0; d < days; d++) {
    grid.push({});
    const today = new Set(), mainsToday = new Set();
    const acc = people.map(() => ({ kcal: 0, p: 0, c: 0, f: 0 }));
    for (const meal of meals) {
      const key = `${d}:${meal}`;
      const lockedId = locks[key] && byId.has(locks[key]) ? locks[key] : null;
      const candidates = recipes.filter((r) => recipeAllowed(r, meal, prefs));
      const yesterday = d > 0 ? byId.get(grid[d - 1][meal]) : null;
      const scored = candidates.map((r) => {
        const x = info(r, meal);
        let s = MW * x.err + costW * (0.5 * x.cost + 0.5 * marginalCost(r, x.mult)) + rand() * 0.25;
        if (DW) s += DW * people.reduce((e, p, i) => e + dayError(add(acc[i], x.macros[i]), p, cumShare[meal], true), 0) / people.length;
        const times = used.get(r.id) || 0;
        let v = 1.3 * times + (lastDay.get(r.id) === d - 1 ? 0.8 : 0) + (recent.has(r.id) ? 0.5 : 0);
        for (const m of x.mains) {
          v += 0.24 * (mainCount.get(m) || 0) + (mainsToday.has(m) ? 0.6 : 0);
          if (yesterday && mainFoods(yesterday).includes(m)) v += 0.3;
        }
        s += vw * v + (today.has(r.id) ? 10 : 0);
        if (wanted.has(r.id) && !times) s -= 4;
        s += x.cook - x.prefer * 0.4 - x.dense;
        for (const f of x.include) s -= (foodCount.get(f) || 0) === 0 ? 1.5 : (foodCount.get(f) === 1 ? 0.5 : 0);
        return { id: r.id, score: s };
      }).sort((a, b) => a.score - b.score);

      const chosen = lockedId ?? scored[0]?.id ?? null;
      grid[d][meal] = chosen;
      const cands = scored.slice(0, 14).map((s) => s.id);
      for (const id of wanted) if (!cands.includes(id) && byId.get(id).meals.includes(meal) && recipeAllowed(byId.get(id), meal, prefs)) cands.push(id);
      slots.push({ d, meal, locked: !!lockedId, cands });
      if (chosen) {
        const r = byId.get(chosen), x = info(r, meal);
        used.set(chosen, (used.get(chosen) || 0) + 1);
        lastDay.set(chosen, d);
        today.add(chosen);
        for (const m of x.mains) { mainCount.set(m, (mainCount.get(m) || 0) + 1); mainsToday.add(m); }
        for (const f of x.include) foodCount.set(f, (foodCount.get(f) || 0) + 1);
        x.macros.forEach((m, i) => (acc[i] = add(acc[i], m)));
        addToCart(r, x.mult);
      }
    }
  }

  // ---- the whole week's score: what the swap rounds minimise
  // Everything that depends on one day alone (fit, whole-day macros, nutrition, same-day repeats) is cached by
  // that day's meals, so a swap only rescores the day it touches.
  const dayCache = new Map();
  const dayLocal = (d) => {
    const ids = meals.map((m) => grid[d][m]);
    const key = ids.join('|');
    let v = dayCache.get(key);
    if (v !== undefined) return v;
    v = 0;
    const seen = new Set(), dayMains = new Map();
    const tot = people.map(() => ({ kcal: 0, p: 0, c: 0, f: 0 }));
    const nst = people.map(() => null);
    meals.forEach((meal, k) => {
      const id = ids[k];
      if (!id) return;
      const x = info(byId.get(id), meal);
      v += MW * x.err - 0.4 * x.prefer + x.cook - x.dense;
      if (seen.has(id)) v += 10;
      seen.add(id);
      for (const m of x.mains) dayMains.set(m, (dayMains.get(m) || 0) + 1);
      x.stats.forEach((st, i) => (nst[i] = addStats(nst[i], st)));
      x.macros.forEach((m, i) => (tot[i] = add(tot[i], m)));
    });
    for (const c of dayMains.values()) if (c > 1) v += vw * 0.6 * (c - 1);
    nst.forEach((st, i) => { if (st) v += (NW * nutritionPenalty(st, people[i], diet) + carbCapPenalty(st, diet)) / people.length; });
    if (DW) v += (DW * meals.length * people.reduce((e, p, i) => e + dayError(tot[i], p, 1, true), 0)) / people.length;
    // Falling short on protein over the whole day matters more than any one meal shows (flexible mode too).
    v += (PW * people.reduce((e, p, i) => { const sh = Math.max(0, 1 - tot[i].p / Math.max(p.p, 1)); return e + sh * sh; }, 0)) / people.length;
    dayCache.set(key, v);
    return v;
  };

  // ---- the whole week's score: what the swap rounds minimise
  const weekScore = () => {
    let s = 0;
    const count = new Map(), mains = new Map(), foods = new Map(), grams = new Map();
    let extra = 0;
    for (let d = 0; d < days; d++) {
      s += dayLocal(d);
      const prevIds = d > 0 ? Object.values(grid[d - 1]) : [];
      for (const meal of meals) {
        const id = grid[d][meal];
        if (!id) continue;
        const r = byId.get(id), x = info(r, meal);
        count.set(id, (count.get(id) || 0) + 1);
        if (prevIds.includes(id)) s += vw * 0.8;
        if (recent.has(id)) s += vw * 0.5;
        const prev = d > 0 ? byId.get(grid[d - 1][meal]) : null;
        for (const m of x.mains) {
          mains.set(m, (mains.get(m) || 0) + 1);
          if (prev && mainFoods(prev).includes(m)) s += vw * 0.3;
        }
        for (const f of x.include) foods.set(f, (foods.get(f) || 0) + 1);
        for (const line of r.ingredients) {
          if (line.id && INGREDIENTS[line.id]) grams.set(line.id, (grams.get(line.id) || 0) + line.g * x.mult);
          else extra += (line.estPrice || 0) * x.mult;
        }
      }
    }
    for (const c of count.values()) s += vw * 1.3 * (c * (c - 1)) / 2;
    for (const c of mains.values()) s += vw * 0.12 * c * (c - 1);
    for (const id of wanted) if (!count.has(id)) s += 50; // picked by the member: as good as required
    for (const f of prefs.include) { const c = foods.get(f) || 0; s += c === 0 ? 1.5 : c === 1 ? 0.5 : 0; }
    if (costW) {
      let cost = extra;
      for (const [id, g] of grams) { const ing = INGREDIENTS[id]; cost += Math.ceil(g / ing.pkg.g - 0.03) * ing.pkg.price; }
      s += costW * cost;
    }
    return s;
  };

  // ---- recipes the member picked that the greedy pass left out go where they fit best
  for (const id of wanted) {
    if (Object.values(grid).some((day) => Object.values(day).includes(id))) continue;
    let best = null, bestScore = Infinity;
    for (const slot of slots) {
      if (slot.locked || !recipeAllowed(byId.get(id), slot.meal, prefs)) continue;
      const was = grid[slot.d][slot.meal];
      if (wanted.has(was) && Object.values(grid).flatMap((day) => Object.values(day)).filter((x) => x === was).length === 1) continue;
      grid[slot.d][slot.meal] = id;
      const sc = weekScore();
      if (sc < bestScore) { bestScore = sc; best = slot; }
      grid[slot.d][slot.meal] = was;
    }
    if (best) { grid[best.d][best.meal] = id; if (!best.cands.includes(id)) best.cands.push(id); }
  }

  // ---- swap rounds
  let current = weekScore();
  const order = slots.filter((s) => !s.locked && s.cands.length > 1);
  for (let round = 0; round < 3; round++) {
    let improved = false;
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    for (const slot of order) {
      const was = grid[slot.d][slot.meal];
      let bestId = was;
      for (const id of slot.cands) {
        if (id === was) continue;
        grid[slot.d][slot.meal] = id;
        const s = weekScore();
        if (s < current - 1e-9) { current = s; bestId = id; improved = true; }
      }
      grid[slot.d][slot.meal] = bestId;
    }
    // Pair exchange: trade two days' recipes for the same meal. A single swap can't fix "Monday has Tuesday's
    // ideal lunch and vice versa" (each half alone makes things worse); this can, and it never adds a repeat.
    for (const meal of meals) {
      const ms = order.filter((s) => s.meal === meal);
      for (let a = 0; a < ms.length; a++) for (let b = a + 1; b < ms.length; b++) {
        const A = ms[a], B = ms[b], ia = grid[A.d][meal], ib = grid[B.d][meal];
        if (!ia || !ib || ia === ib) continue;
        grid[A.d][meal] = ib; grid[B.d][meal] = ia;
        const s = weekScore();
        if (s < current - 1e-9) { current = s; improved = true; }
        else { grid[A.d][meal] = ia; grid[B.d][meal] = ib; }
      }
    }
    if (!improved) break;
  }

  const plan = { days: [], people, meals, split, seed, score: current };
  for (let d = 0; d < days; d++) {
    const day = { name: DAY_NAMES[d % 7], meals: {} };
    for (const meal of meals) {
      const slot = slots.find((s) => s.d === d && s.meal === meal);
      const chosen = grid[d][meal];
      day.meals[meal] = { recipeId: chosen, options: slot.cands.filter((id) => id !== chosen).slice(0, 4), locked: slot.locked };
    }
    plan.days.push(day);
  }
  return plan;
}

const add = (a, b) => ({ kcal: a.kcal + b.kcal, p: a.p + b.p, c: a.c + b.c, f: a.f + b.f });

/**
 * How closely the week hits each person's targets, and how varied it is: shown under the plan
 * ("protein within 6%"), and checked by the tests.
 */
export function planFit(plan, recipes) {
  const byId = recipes instanceof Map ? recipes : new Map(recipes.map((r) => [r.id, r]));
  const people = plan.people.map((person, i) => {
    const dev = { kcal: 0, p: 0, c: 0, f: 0 };
    for (const day of plan.days) {
      const t = dayTotals(day, byId, plan.people, plan.split)[i];
      for (const k of Object.keys(dev)) dev[k] += person[k] > 0 ? Math.abs(t[k] - person[k]) / person[k] : 0;
    }
    return Object.fromEntries(Object.entries(dev).map(([k, v]) => [k, Math.round((v / plan.days.length) * 1000) / 10]));
  });
  const ids = plan.days.flatMap((d) => Object.values(d.meals).map((s) => s.recipeId).filter(Boolean));
  const level = plan.options?.cooking;
  const harder = level && level !== 'any' ? ids.filter((id) => byId.get(id) && cookingPenalty(byId.get(id), level) > 0.3).length : 0;
  return { people, meals: ids.length, different: new Set(ids).size, harder };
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

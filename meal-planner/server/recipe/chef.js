// The chef: creates a meal from what's in the kitchen using the recipe book.
//
// The book (cookbook.js) decides what can be cooked and in what proportions. The
// local AI then reads the best few pages, picks the one that suits the meal, names
// it and writes the method in a cook's voice. Every AI answer is checked against
// the page; anything that strays (made-up ingredients, missing times, wrong dish)
// is replaced with the book's own wording, so a creation never gets worse than
// the book.

import { z } from 'zod';
import { INGREDIENTS } from '../../lib/ingredients.js';
import { dishesFor, draftRecipe, pageText, short } from './cookbook.js';

export const ChefSchema = z.object({
  dish: z.number().describe('Number of the dish you chose'),
  name: z.string().describe('Appetizing, specific name for the dish'),
  description: z.string().describe('One sentence that makes someone want to cook it'),
  steps: z.array(z.string()).describe('The method, in order'),
  chefTip: z.string().describe('One practical tip for this exact dish'),
});

export const CHEF_SYSTEM = `You are an experienced home-cooking chef writing for a family meal planner. You cook from a trusted recipe book.

How a good cook thinks:
- Season as you go: salt the water, the protein and the vegetables, then taste and adjust at the end.
- Build flavour: brown proteins in a hot pan, soften onions and garlic before liquids, toast spices in oil for a few seconds.
- Balance every plate: something rich, something fresh or crunchy, and a touch of acid (lemon, lime, salsa or tomato).
- Don't crowd the pan; cook in batches so food sears instead of steaming.
- Keep the cook's time short: do things in parallel (start the rice first, chop while it simmers).
- Give exact times, heat levels and doneness cues (165°F for chicken, "until golden", "until it flakes").

Your job:
1. Read the dishes from the recipe book. They already use ONLY what is in this kitchen, in good proportions.
2. Choose the one that will be most delicious for the meal asked for.
3. Give it a specific, appetizing name (e.g. "Garlic-Lime Chicken Burrito Bowls", not "Leftover bowl").
4. Rewrite the method clearly in your own words, keeping EVERY ingredient, amount, time and temperature from the page.
   Do not add ingredients that are not on the page (salt, pepper, water and dried spices are fine).
5. Add one practical tip for this exact dish.`;

// Food words, used to catch the AI naming something that isn't in the recipe.
const FOOD = ['chicken', 'turkey', 'beef', 'steak', 'pork', 'salmon', 'shrimp', 'prawn', 'tilapia', 'fish', 'tuna', 'egg', 'tofu', 'bean', 'chickpea',
  'lentil', 'yogurt', 'cheese', 'cheddar', 'mozzarella', 'feta', 'parmesan', 'milk', 'butter', 'oat', 'oatmeal', 'rice', 'quinoa', 'pasta', 'noodle',
  'spaghetti', 'bread', 'tortilla', 'potato', 'banana', 'apple', 'berry', 'blueberry', 'spinach', 'lettuce', 'romaine', 'broccoli',
  'zucchini', 'carrot', 'asparagus', 'mushroom', 'avocado', 'lime', 'lemon', 'cilantro', 'corn', 'tomato', 'cucumber', 'onion', 'hummus',
  'pesto', 'marinara', 'salsa', 'teriyaki', 'coconut', 'curry', 'honey', 'maple', 'syrup', 'chocolate', 'granola', 'almond', 'peanut', 'bacon',
  'sausage', 'ham', 'cream', 'mayo', 'mayonnaise', 'sugar', 'flour', 'kale', 'cabbage', 'ginger', 'sesame', 'basil', 'olive', 'pineapple', 'mango',
  'strawberry', 'jam', 'quesadilla', 'burrito', 'taco', 'fajita', 'chili', 'soup', 'salad', 'frittata', 'hash', 'smoothie', 'sandwich'];
const ALIASES = {
  salmon: 'fish', tilapia: 'fish', tuna_can: 'fish tuna', cheddar: 'cheese', mozzarella: 'cheese', feta: 'cheese', parmesan: 'cheese', cottage_cheese: 'cheese',
  shrimp: 'prawn', sirloin: 'beef steak', ground_beef: 'beef', ground_turkey: 'turkey', turkey_deli: 'turkey', whole_wheat_bread: 'bread toast',
  english_muffin: 'bread toast muffin', bagel: 'bread toast', coconut_milk: 'coconut curry', curry_paste: 'curry', black_beans: 'bean', chickpeas: 'bean chickpea',
  frozen_veg: 'broccoli carrot pepper corn', corn_tortillas: 'tortilla corn', tortillas: 'tortilla', diced_tomatoes: 'tomato', cherry_tomato: 'tomato',
  oats: 'oat oatmeal', greek_yogurt: 'yogurt', egg_whites: 'egg', eggs: 'egg', olive_oil: 'olive', butter: 'butter',
};
const stem = (w) => {
  w = w.toLowerCase();
  if (w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (/(oes|ches|shes|xes)$/.test(w)) return w.slice(0, -2);
  return /[^su]s$/.test(w) ? w.slice(0, -1) : w;
};

/** The food words a recipe is allowed to mention. */
function allowedWords(recipe, dish) {
  const ok = new Set(['pepper', 'salt', 'water', 'oil', 'spice', 'herb']);
  for (const i of recipe.ingredients) {
    for (const w of `${i.name} ${ALIASES[i.matchId] || ''} ${INGREDIENTS[i.matchId]?.name || ''}`.split(/[^a-z]+/i)) if (w) ok.add(stem(w));
  }
  // Words from the dish's own id and book names (e.g. "tacos", "soup", "burrito").
  for (const w of `${dish.id} ${dish.names.join(' ')}`.replace(/\{\w+\}/g, ' ').split(/[^a-z]+/i)) if (w) ok.add(stem(w));
  // Anything the book's own page says (name and method) is fair game too.
  for (const w of `${recipe.name} ${recipe.steps.join(' ')}`.split(/[^a-z]+/i)) if (w) ok.add(stem(w));
  return ok;
}

/** Food words in `text` that the recipe doesn't contain. */
export function strayFoods(text, allowed) {
  const out = new Set();
  for (const w of text.split(/[^a-z]+/i)) {
    const s = stem(w);
    if (s.length > 2 && FOOD.includes(s) && !allowed.has(s)) out.add(w.toLowerCase());
  }
  return [...out];
}

const METHODS = { roast: /roast/i, grill: /grill/i, bake: /bak(e|ing)/i, fry: /\bfr(y|ied)\b/i, smoke: /smoked/i, braise: /brais/i, poach: /poach/i, steam: /steam/i };
/** A cooking method the name promises that the method never uses (e.g. "Roasted" on a no-cook plate). */
function wrongMethod(name, recipe) {
  const steps = recipe.steps.join(' ');
  for (const [m, re] of Object.entries(METHODS)) if (re.test(name) && !new RegExp(m.slice(0, 4), 'i').test(steps)) return m;
  return null;
}
/** Main ingredients (a real share of the calories) the method never mentions. */
export function leftOut(text, recipe) {
  const words = new Set(text.split(/[^a-z]+/i).filter(Boolean).map(stem));
  const total = recipe.ingredients.reduce((s, i) => s + (i.kcal || 0), 0) || 1;
  return recipe.ingredients
    .filter((i) => i.matchId !== 'none' && i.kcal / total >= 0.08 && !['olive_oil', 'butter'].includes(i.matchId))
    .filter((i) => !`${i.name} ${ALIASES[i.matchId] || ''}`.split(/[^a-z]+/i).filter((w) => w.length > 2).some((w) => words.has(stem(w))))
    .map((i) => i.name);
}

/** Share of words two sentences have in common. */
function overlap(a, b) {
  const wa = new Set(a.toLowerCase().split(/\W+/).filter((w) => w.length > 3));
  const wb = new Set(b.toLowerCase().split(/\W+/).filter((w) => w.length > 3));
  return wa.size ? [...wa].filter((w) => wb.has(w)).length / wa.size : 0;
}

/** Gram amounts and temperatures in `text` that aren't on the book page. */
export function amountsOff(text, recipe) {
  const grams = recipe.ingredients.map((i) => i.grams);
  const bookText = recipe.steps.join(' ');
  const off = [];
  const near = (g, n) => Math.abs(g - n) <= Math.max(2, g * 0.15);
  for (const m of text.matchAll(/(\d+(?:\.\d+)?)\s?(?:g|grams?)\b(?:\s+of)?([^,.;]{0,40})/gi)) {
    const n = +m[1];
    if (n <= 5) continue;
    // Compare with the ingredient named right after the amount, if there is one.
    const after = m[2].toLowerCase().split(/[^a-z]+/).map(stem);
    const named = recipe.ingredients.filter((i) => i.name.toLowerCase().split(/[^a-z]+/).map(stem).some((w) => w.length > 2 && after.includes(w)));
    if (named.length ? !named.some((i) => near(i.grams, n)) : !grams.some((g) => near(g, n))) off.push(`${m[1]} g${named.length ? ` ${named[0].name}` : ''}`);
  }
  for (const m of text.matchAll(/(\d{3})\s?°?\s?F\b/g)) if (!bookText.includes(m[1])) off.push(m[0]);
  return off;
}

/**
 * Merge the AI's answer onto the book page, keeping only the parts that pass the
 * checks. Returns { recipe, used: [...which AI parts were kept], rejected: [...reasons] }.
 */
export function applyChef(pages, answer, { people = 2, meal = 'dinner' } = {}) {
  const rejected = [];
  let pick = Math.round(answer?.dish);
  if (!(pick >= 1 && pick <= pages.length)) {
    if (answer) rejected.push(`dish number ${answer.dish} isn't on the list`);
    pick = 1;
  }
  const filled = pages[pick - 1];
  const recipe = draftRecipe(filled, { people, meal });
  const used = [];
  if (!answer) return { recipe, used, rejected, dish: filled.dish.id };
  const allowed = allowedWords(recipe, filled.dish);

  // Name
  const name = String(answer.name || '').replace(/\s+/g, ' ').trim();
  const nameStray = strayFoods(name, allowed);
  if (name.length < 4 || name.length > 70) rejected.push('name length');
  else if (nameStray.length) rejected.push(`name mentions ${nameStray.join(', ')}`);
  else if (/leftover|random|misc/i.test(name)) rejected.push('dull name');
  else if (wrongMethod(name, recipe)) rejected.push(`name says ${wrongMethod(name, recipe)} but the dish isn't cooked that way`);
  else { recipe.name = name; used.push('name'); }

  // Description
  const desc = String(answer.description || '').trim();
  if (desc.length >= 20 && desc.length <= 220 && !strayFoods(desc, allowed).length) { recipe.description = desc; used.push('description'); }

  // Steps: same dish, nothing invented, still has the times and temperatures.
  const steps = (Array.isArray(answer.steps) ? answer.steps : []).map((s) => String(s).replace(/^\s*(step\s*)?\d+[.):]\s*/i, '').trim())
    .filter((s) => s && !/^(chef'?s\s*)?tip\b/i.test(s));
  const all = steps.join(' ');
  const bookTimed = recipe.steps.filter((s) => /\d/.test(s)).length;
  const stepStray = strayFoods(all, allowed);
  const main = filled.chosen.protein?.[0]?.id || filled.chosen.starch?.[0]?.id;
  const mainWords = main ? `${short(main)} ${ALIASES[main] || ''}`.split(/\s+/).filter(Boolean).map(stem) : [];
  const wrongAmounts = amountsOff(all, recipe);
  if (steps.length < 2 || steps.length > 12) rejected.push(`${steps.length} steps`);
  else if (steps.some((s) => s.length > 420 || s.length < 8)) rejected.push('step length');
  else if (wrongAmounts.length) rejected.push(`steps changed amounts (${wrongAmounts.join(', ')})`);
  else if (leftOut(all, recipe).length) rejected.push(`steps leave out the ${leftOut(all, recipe).join(', ')}`);
  else if (stepStray.length) rejected.push(`steps mention ${stepStray.join(', ')}`);
  else if (steps.filter((s) => /\d/.test(s)).length < Math.ceil(bookTimed * 0.6)) rejected.push('steps lost the times and temperatures');
  else if (mainWords.length && !all.split(/[^a-z]+/i).some((w) => mainWords.includes(stem(w)))) rejected.push(`steps never mention the ${short(main)}`);
  else { recipe.steps = steps; used.push('steps'); }

  // Tip
  const tip = String(answer.chefTip || '').trim();
  const bookTip = filled.dish.tip;
  const sameAsBook = overlap(tip, bookTip) > 0.6;
  if (tip.length >= 15 && tip.length <= 240 && !strayFoods(tip, allowed).length && !sameAsBook) {
    recipe.notes = `Chef's tip: ${tip}\nFrom the book: ${bookTip}`;
    used.push('tip');
  }
  return { recipe, used, rejected, dish: filled.dish.id };
}

/**
 * Create a meal. `ask` is an async (system, user, schema) => answer function for
 * the AI, or null to cook straight from the book.
 * Returns { recipe, pages, used, rejected } or throws if nothing in the book fits.
 */
export async function createMeal({ meal, items, pantry = [], people = 2, vegetarian = false, avoid = [], ask = null, onStep = () => {} }) {
  let dishes = dishesFor(items, pantry, meal, { people, vegetarian, avoid });
  if (!dishes.length && avoid.length) dishes = dishesFor(items, pantry, meal, { people, vegetarian });
  if (!dishes.length) throw new Error(`Nothing in the recipe book can be made for ${meal} from what's left. Try a swap or a library recipe instead.`);
  // Shortlist the best three, preferring different cuisines so the AI has a real choice.
  const pages = [];
  for (const f of dishes) if (pages.length < 3 && !pages.some((p) => p.dish.cuisine === f.dish.cuisine)) pages.push(f);
  for (const f of dishes) if (pages.length < 3 && !pages.includes(f)) pages.push(f);
  onStep(`The recipe book has ${dishes.length} ${meal} ${dishes.length === 1 ? 'dish' : 'dishes'} you can make; shortlisted ${pages.map((p) => draftRecipe(p, { people, meal }).name).join(', ')}`);
  if (!ask) return { ...applyChef(pages, null, { people, meal }), pages };
  const user = `Meal: ${meal}. People: ${people}.${vegetarian ? ' Vegetarian.' : ''}\n\nRecipe book pages:\n\n${pages.map((p, i) => pageText(p, i + 1, { people, meal })).join('\n\n')}\n\nChoose one dish (by its number) and write it up as JSON.`;
  let answer = null;
  try {
    answer = await ask(CHEF_SYSTEM, user, ChefSchema);
  } catch (e) {
    onStep(`The AI chef didn't answer (${e.message}); using the book's own page`);
  }
  return { ...applyChef(pages, answer, { people, meal }), pages };
}

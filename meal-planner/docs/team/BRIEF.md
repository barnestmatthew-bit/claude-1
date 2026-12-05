# Team brief: chefs and nutritionists

You are one member of a team adding to **Meal Planner**, a web app that plans a week of meals for a household
to hit each person's calorie and macro targets inside a weekly grocery budget, then builds the shopping list.
The planner (`lib/planner.js`) picks recipes from a library, scales each person's portion to their calories,
and scores fit, cost and variety. Users are a small beta group in the US, shopping at Kroger, Walmart, Aldi,
Costco, Food Lion and similar stores.

Project folder: `/Users/matthewbarnes/Projects/claude-1-staging/meal-planner` (the STAGING copy).

## Rules for everyone

- Write **only your own file(s)**, named in your assignment. Don't edit any other file, don't commit, don't run
  or restart servers. Never touch `/Users/matthewbarnes/Projects/claude-1` (that's the live app).
- Plain ES modules, no imports except from `../ingredients.js` (or `./ingredients.js`) if you need it. Data first;
  functions only where the schema below asks for them. They must be pure (no I/O) and run in browsers and Node.
- Check your file with `node scripts/team-check.mjs <your file>` and fix everything under FIX until it prints OK.
- Read `lib/ingredients.js` (ingredients, `FOOD_GROUPS`, aisles) and a few recipes in `lib/recipes.js` first.
- You are an AI specialist. Don't invent a human name or credentials: `name` is a short role-style title.
- Write user-facing text in plain, warm, short sentences (the app's voice). No medical claims beyond what your
  sources support; say who should check with a doctor.

## Food groups (shared language)

Every ingredient has `groups` from this fixed list (see `FOOD_GROUPS` in `lib/ingredients.js`):
`red_meat, poultry, pork, fish, shellfish, eggs, dairy, animal_fat, plant_protein, soy, legume, whole_grain,
refined_grain, starchy_veg, vegetable, leafy_green, fruit, nut_seed, oil, sweetener, sauce, spice_herb,
seasoning, processed`. Butter is `dairy` + `animal_fat`. Salt is `seasoning`.

---

## Chefs: `lib/chefs/<id>.js`

```js
export const CHEF = {
  id: 'grill',                      // your assigned id
  name: 'Grill & steakhouse chef',  // role-style title
  style: 'American grill, steakhouse and smokehouse',
  blurb: 'One or two sentences users see on your recipes.',
  principles: ['3–6 short ideas that define how you cook'],
  weekNotes: 'How your dishes combine across a week: batch-cooking, leftovers that become another meal, shared ingredients.',
  tips: { 'recipe-id': 'One-line chef tip shown on the recipe card.' },   // one per recipe you write
  swaps: { ingredient_id: 'A swap you’d suggest, e.g. "chicken thighs: juicier and cheaper than breast"' }, // 3–8
};

export const NEW_INGREDIENTS = {     // only ingredients that don't exist yet; reuse existing ids whenever you can
  ginger: { name: 'Fresh ginger', aisle: 'Produce', kcal: 80, p: 1.8, c: 17.8, f: 0.8, fiber: 2.0,
            groups: ['vegetable', 'spice_herb'], pkg: { g: 113, price: 1.49, label: '4 oz' }, search: 'fresh ginger root',
            pantry: false /* true for salt, pepper, dried spices most kitchens have */ , each: 0 /* grams per piece if counted */ },
};

export const RECIPES = [ /* exactly your quota, see roster */ {
  id: 'smash-burger-lettuce-wrap', name: 'Smash Burger Lettuce Wraps', meals: ['lunch', 'dinner'], prepMin: 15,
  tags: ['keto', 'quick'], cuisine: 'american', chef: 'grill',
  ingredients: [{ id: 'ground_beef', g: 150 }, { id: 'cheddar', g: 20 }, { id: 'romaine', g: 60 }],
  steps: ['Short, concrete steps a home cook can follow.', '…'],
}];
```

- **One base serving** per recipe, amounts in grams (raw/dry weight as bought). The planner scales portions.
  A meal is 250–900 kcal per base serving, a snack 80–400. Aim for real protein in meals (≥ 20 g where the dish allows).
- Macros and cost are computed from the ingredients, never typed. Ingredient values per 100 g from USDA FoodData
  Central; `pkg` is a typical US package and a realistic 2026 price at a mainstream grocer. `kcal` must roughly
  equal 4p + 4c + 9f. Use common, buyable ingredients; budget matters to these users.
- Use common lower_snake ids for new ingredients (`ginger`, `fish_sauce`, `bacon`) so duplicates across chefs merge.
- Tags you may use: `quick` (≤ 20 min), `make-ahead`, `meal-prep`, `freezer`, `no-cook`, `sheet-pan`, `one-pot`,
  `budget`, `high-protein`, `low-carb`, and the diet tags `vegetarian`, `vegan`, `keto`, `paleo`, `carnivore`,
  `gluten-free`, `dairy-free`. Only tag a diet if the checker agrees (its working definitions are below).
- No near-duplicates of the built-in 41 recipes. Varied proteins, bases and flavours, fit for a weeknight.
- Original recipes in your own words.

**Working diet definitions the checker uses** (the nutritionists' files become the real rules later):
vegan = no animal groups and no honey; vegetarian = no meat or fish groups; carnivore = only animal groups
(+ seasoning); keto = ≤ 12 g net carbs per serving and ≤ 10% of calories from net carbs; paleo = no grains,
legumes, soy, processed, dairy (butter is fine), sweeteners other than honey or maple.

## Chef roster (10 recipes each = 60)

| id | style | must include (counted by the checker) |
|---|---|---|
| `grill` | American grill, steakhouse, smokehouse | all 10 carnivore; cover breakfast ≥ 3, lunch ≥ 3, dinner ≥ 3, snack ≥ 2 (a recipe may list several meals) |
| `mediterranean` | Greek, Italian, Levantine, Spanish home cooking | breakfast ≥ 2, snack ≥ 1; keto ≥ 2, vegan ≥ 2, paleo ≥ 1 |
| `latin` | Mexican, Central and South American, Caribbean | breakfast ≥ 2, snack ≥ 1; keto ≥ 2, vegan ≥ 2, paleo ≥ 2 |
| `asian` | Japanese, Korean, Chinese, Thai, Vietnamese, Filipino | breakfast ≥ 2, snack ≥ 1; keto ≥ 2, vegan ≥ 2, paleo ≥ 1 |
| `plant` | plant-forward, Indian and global vegan | all 10 vegan; breakfast ≥ 3, lunch ≥ 3, dinner ≥ 3, snack ≥ 2; high protein where possible (tofu, tempeh, lentils, beans, seitan) |
| `prep` | budget meal-prep, high-protein fitness cooking | all ≥ 30 g protein per meal; breakfast ≥ 3, snack ≥ 2; keto ≥ 3, paleo ≥ 2; cheapest per serving of the team |

---

## Nutritionists: diets, `lib/diets/<id>.js`

The user picks one diet in settings (or none). The planner then only uses recipes the diet allows, starts the
macro split from yours, and nudges choices with your preferences. Research current guidance (position stands,
reviews, government or professional bodies; reputable sources only) and cite them.

```js
export const DIET = {
  id: 'keto', label: 'Keto', name: 'Keto nutrition specialist',
  blurb: 'One sentence shown in settings.',
  macros: {
    default: { p: 25, c: 5, f: 70 },        // percent of calories; sums to 100. The app offers it when the diet is picked.
    range: { p: [20, 35], c: [0, 10], f: [55, 80] },
  },
  perDay: {                                  // per person per day; leave out what doesn't apply
    netCarbsMaxG: 25,                        // net = carbs − fiber
    fiberMinG: 20,
    proteinMinGPerKg: 1.2,
  },
  foods: {
    allowGroups: null,                       // if a list: every ingredient must be ONLY in these groups (carnivore)
    allowIds: [],                            // always allowed, beats the group rules (e.g. a sauce you've checked)
    denyGroups: ['refined_grain'],           // an ingredient in any of these makes a recipe off-limits
    denyIds: ['honey'],
    preferGroups: ['leafy_green'],           // gentle bonus in the planner
    limitGroups: { dairy: 300 },             // soft cap, grams per person per day
  },
  recipe: { maxNetCarbsG: 12, maxCarbPct: 10 /* also minProteinPct, minFatPct */ },  // per base serving
  guidance: ['4–8 short, practical lines users see: what to expect, how to do it well'],
  cautions: ['who should talk to a doctor first, and why'],
  plannerNotes: 'For maintainers: why these numbers, edge cases, what the planner should and shouldn\'t do.',
  sources: [{ title: '…', url: 'https://…' }],
};
```

Run the checker on your file: it shows how many recipes your rules allow per meal (built-in plus every chef
file written so far; chefs are working at the same time, so re-run near the end). A diet must leave enough
recipes to fill a week; if your rules leave a meal with fewer than 3, say which recipes you'd want in
`plannerNotes` (don't write recipes yourself).

## Nutritionist roster

| id | diet |
|---|---|
| `carnivore` | Carnivore (animal foods only) |
| `keto` | Ketogenic |
| `mediterranean` | Mediterranean |
| `vegan` | Plant-based / vegan |
| `paleo` | Paleo |
| `high-protein` | High-protein for training and body recomposition |

## General nutritionist: `lib/nutrition.js`

Nutrition for everyone, whatever the diet. The planner calls your functions for every planned day.

```js
export const FIBER = { oats: 10.1, /* g per 100 g, USDA, for EVERY id in lib/ingredients.js */ };

export const NUTRITION = {
  daily: { fiberPer1000Kcal: 14, vegetableMinG: 300, fruitMinG: 150, sweetenerMaxPctKcal: 10, proteinMinGPerKg: 0.8 /* … your choices */ },
  perMeal: { proteinMinG: 20 /* … */ },
  minKcal: { female: 1200, male: 1500 },    // floors the app should warn under
  guidance: ['6–10 short lines for users'],
  sources: [{ title, url }],
};

// lines: everything one person eats in a day: [{ id, g, ingredient }] where ingredient is the database entry
// (with kcal, p, c, f, groups, and fiber for newer ingredients; use FIBER[id] when ingredient.fiber is missing).
export function dayStats(lines) { return { kcal, p, c, f, fiberG, vegetableG, fruitG, sweetenerG, wholeGrainG, refinedGrainG, legumeG, nutSeedG, fishG, processedG }; }

// stats: from dayStats. person: { kcal, p, c, f } targets. diet: a DIET object or null.
// Return a penalty ≥ 0: 0 for a day that meets the guidance, about 1–3 for a clearly poor day.
// Respect the diet: no fruit/fiber penalty a carnivore or keto user can't meet (use diet.perDay and diet.foods).
export function nutritionPenalty(stats, person, diet) { … }

// Up to 3 short notes for a planned day, e.g. "Low on fiber: add a side of beans or berries". Empty if fine.
export function dayNotes(stats, person, diet) { return []; }
```

Also used: the planner may divide its penalty weight, so keep it smooth (no cliffs) and cheap to compute.

---

# Round two

The library now has 101 recipes (`lib/recipes.js` merges the built-ins with every `lib/chefs/*.js`). Your earlier
`NEW_INGREDIENTS` were merged into `lib/ingredients.js` (search `addedBy:`) and removed from your file. For new
ingredients this round, add a fresh `export const NEW_INGREDIENTS = { … }` to your file again (same shape); the
checker reads it. Run the checker on your file until OK, as before. Diet rules are now real: the checker on a
diet file (`node scripts/team-check.mjs lib/diets/keto.js`) shows what each diet allows.

## Whole foods, nutrient density (everyone, every diet)

- Build on whole, minimally processed, nutrient-dense foods: vegetables (especially leafy greens and colourful
  ones), legumes, whole grains, fish (oily fish weekly), eggs, plain dairy, nuts and seeds, whole cuts of meat,
  fruit. Get protein from food, not powder.
- Keep ingredients in the `processed` group (deli meat, bacon, white bread, flour tortillas, protein powder,
  granola, rice cakes…) to **15% or less of a recipe's weight**; the checker now prints each recipe's processed
  share and flags anything over. Prefer whole-grain bread/tortillas when a dish needs them.
- You may also improve your earlier recipes toward this (keep their ids; don't drop any).

## Assignments

| who | add | notes |
|---|---|---|
| `grill` | 6 carnivore | 2 breakfasts without bacon; 1 organ dish (beef liver, or liver blended into ground beef); 1 canned-fish lunch (sardines, mackerel or salmon); 1 white fish or shrimp dinner; 1 egg-based snack. Whole cuts, light on bacon. |
| `mediterranean` | 4 | 2 vegetable-forward keto meals (≥ 6 g fiber, net carbs within keto rules), 2 paleo snacks |
| `latin` | 4 | 2 vegetable-forward keto meals (≥ 6 g fiber), 2 paleo snacks |
| `asian` | 4 | 3 vegetable-forward keto meals (≥ 6 g fiber), 1 paleo snack |
| `plant` | 4 | high-protein vegan: 3 meals ≥ 30 g protein, 1 snack ≥ 15 g, whole-food (tempeh, tofu, lentils, beans, edamame, seitan), one of them breakfast |
| `prep` | 8 | the high-protein deep dive: 3 snacks ≥ 20 g protein, 2 breakfasts ≥ 35 g, 3 lunches/dinners ≥ 40 g; varied proteins (fish, eggs, dairy, legumes, poultry, lean beef), whole food, cheap, low processed |

Recipe ids must be new and unique; keep using `chef` and `cuisine`, and add a tip for every new recipe.

## Nutritionists, round two

- **General nutritionist** (`lib/nutrition.js`): add nutrient density. Export `DENSITY` (a 0–100 score per 100 kcal
  for every ingredient id in `lib/ingredients.js`, based on a published nutrient-rich-food method such as NRF9.3
  using USDA nutrient data; explain the method in a comment), `densityOf(lines)` (kcal-weighted score for any
  set of lines, same line shape as dayStats), and fold a gentle whole-food/density term into `nutritionPenalty`
  (diet-aware, smooth, about 0–0.8). Also open every source you cited from memory and fix or remove any that
  don't support the claim. Keep the existing exports working.
- **High-protein nutritionist**: write `lib/protein.js`: `PROTEIN_SOURCES` (whole-food protein sources from
  `lib/ingredients.js` ids, with protein per 100 kcal and per dollar computed from the database, plus a short
  note), `TOP_UPS` (8–15 quick, no-cook additions that close a protein gap, e.g. `{ id: 'greek_yogurt', g: 170,
  label: 'a cup of Greek yogurt' }`), and `proteinTopUps(gapG, diet)` returning up to 3 suggestions that fit a
  DIET object (use its foods rules; the planner shows them when a day falls short). Research and cite. Also
  update `lib/diets/high-protein.js` plannerNotes with what you found in the library (meals and snacks with the
  best protein per calorie and per dollar).

## Cooking difficulty (every recipe, rated by its chef)

Every recipe carries three ratings (the Build my week pop-up has a Cooking setting that uses them):

- `skill`: **1** easy: assembly, one pan or pot, a timer; nothing a first-time cook can get wrong.
  **2** moderate: a few components or techniques at once (searing then a pan sauce, a quick stir-fry with prep,
  forming patties, a curry built in stages). **3** involved: precise technique or timing (folding an omelet,
  deep frying, dough, butchery, several components finished together).
- `activeMin`: hands-on minutes (chopping, stirring, tending).
- `totalMin`: start to plate, including oven, simmer, marinating or slow-cook time (not overnight soaking if the
  recipe says make-ahead; mention that in the steps). Keep `prepMin` equal to `totalMin`.

Rate honestly for a home cook on a weeknight. Add these to every recipe in your file, old and new.

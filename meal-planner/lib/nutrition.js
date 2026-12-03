// General nutrition for everyone, whatever the diet: fiber data, daily targets, and the day-level
// penalty and notes the planner uses for every planned day. Pure functions, no imports, no I/O.
//
// Sources are listed in NUTRITION.sources. Numbers are population guidance for healthy adults, not
// medical advice; the app says who should check with a doctor.

/**
 * Dietary fiber, g per 100 g of the food AS BOUGHT (the same basis as lib/ingredients.js: dry rice,
 * dry lentils, dry pasta, raw meat, canned beans as packed). Values are USDA FoodData Central
 * (SR Legacy / Foundation Foods), rounded to 0.1 g. Matching notes:
 * - black_beans: canned, low sodium (91 kcal entry). chickpeas: canned, drained (139 kcal entry).
 * - lentils, white_rice, brown_rice, quinoa, pasta, oats: raw / dry.
 * - tortillas: flour, ready-to-bake (304 kcal entry). granola: commercial-style, between SR homemade (8.9)
 *   and typical store brands (~5); taco_seasoning: dry seasoning mix estimate (spice blends are fiber-rich,
 *   but you eat a few grams). curry_paste: estimate from branded labels (chili, lemongrass, galangal).
 * - Meat, fish, eggs, dairy, oils: 0 (animal foods and pure fats contain no fiber).
 */
export const FIBER = {
  // Protein
  chicken_breast: 0, chicken_thigh: 0, ground_turkey: 0, ground_beef: 0, sirloin: 0, salmon: 0, shrimp: 0,
  tilapia: 0, tuna_can: 0, pork_tenderloin: 0, turkey_deli: 0, eggs: 0, egg_whites: 0,
  tofu: 2.3, black_beans: 6.9, chickpeas: 7.6, lentils: 10.7, protein_powder: 0,
  // Dairy
  greek_yogurt: 0, cottage_cheese: 0, milk: 0, almond_milk: 0.4, cheddar: 0, mozzarella: 0, feta: 0,
  parmesan: 0, butter: 0,
  // Grains & starches
  oats: 10.1, white_rice: 1.3, brown_rice: 3.6, quinoa: 7.0, pasta: 3.2, whole_wheat_bread: 6.0,
  tortillas: 3.5, corn_tortillas: 6.3, english_muffin: 6.7, bagel: 2.1, potato: 2.1, sweet_potato: 3.0,
  granola: 6.5, rice_cakes: 4.2,
  // Produce
  banana: 2.6, apple: 2.4, berries: 3.0, blueberries: 2.4, spinach: 2.2, romaine: 2.1, broccoli: 2.6,
  bell_pepper: 2.1, onion: 1.7, red_onion: 1.7, garlic: 2.1, tomato: 1.2, cherry_tomato: 1.2, cucumber: 0.5,
  carrot: 2.8, zucchini: 1.0, green_beans: 2.7, asparagus: 2.1, mushrooms: 1.0, avocado: 6.7, lime: 2.8,
  lemon: 2.8, cilantro: 2.8, frozen_veg: 2.5, corn_frozen: 2.1,
  // Pantry
  olive_oil: 0, peanut_butter: 6.0, almonds: 12.5, chia_seeds: 34.4, honey: 0.2, maple_syrup: 0,
  soy_sauce: 0.8, salsa: 1.9, marinara: 1.8, pesto: 1.5, teriyaki: 0.1, hummus: 6.0, coconut_milk: 0,
  curry_paste: 3.0, diced_tomatoes: 1.3, chicken_broth: 0, taco_seasoning: 8.0, dark_chocolate: 10.9,

  // Likely chef additions (harmless if unused; chef entries with their own `fiber` win).
  black_pepper: 25.3, bacon: 0, beef_broth: 0, bone_broth: 0, ginger: 2.0, kale: 3.6, cabbage: 2.5,
  cauliflower: 2.0, kidney_beans: 6.4, pinto_beans: 5.5, edamame: 5.2, tempeh: 5.7, peanuts: 8.5,
  walnuts: 6.7, flaxseed: 27.3, frozen_peas: 5.1, strawberries: 2.0, orange: 2.4, mango: 1.6,
};

export const NUTRITION = {
  daily: {
    fiberPer1000Kcal: 14,        // IOM DRI Adequate Intake (≈ 25 g women / 38 g men), used by the DGA
    fiberCapG: 45,               // never ask for more than this from the per-1000-kcal rule
    vegetableMinG: 300,          // DGA ≈ 2.5 cup-eq at 2000 kcal; 2025–2030 DGA: 3+ servings of vegetables
    fruitMinG: 150,              // DGA 2 cup-eq at 2000 kcal; set lower because whole fruit also arrives as snacks the planner can't see
    fruitVegMinG: 400,           // WHO: at least 400 g of fruit and vegetables a day
    sweetenerMaxPctKcal: 10,     // DGA 2020–2025 and WHO: added/free sugars < 10% of calories
    sweetenerIdealPctKcal: 5,    // WHO conditional recommendation; 2025–2030 DGA: as little added sugar as possible
    proteinMinGPerKg: 0.8,       // RDA (adults); 2025–2030 DGA suggests 1.2–1.6 g/kg, so 0.8 is a hard floor only
    proteinMinPctKcal: 10,       // AMDR lower bound (10–35%), used when body weight is unknown
    wholeGrainMinShare: 0.5,     // DGA: make at least half of grains whole
    processedMaxPctKcal: 20,     // soft: 2025–2030 DGA says limit highly processed foods; no official number
  },
  perMeal: {
    proteinMinG: 20,             // ~0.25–0.4 g/kg per meal (Schoenfeld & Aragon 2018; ISSN), ≈ 20–30 g for most adults
    proteinGPerKg: 0.4,
    addedSugarMaxG: 10,          // 2025–2030 DGA practical limit: under 10 g added sugar per meal
  },
  minKcal: { female: 1200, male: 1500 },  // NIH/NHLBI: below this, a diet needs medical supervision
  guidance: [
    'Fill half your plate with vegetables and fruit most days. Frozen and canned count too.',
    'Aim for about 14 g of fiber for every 1000 calories: beans, lentils, oats, whole grains, vegetables, berries and nuts.',
    'Make at least half your grains whole: oats, brown rice, quinoa, whole-wheat bread and corn tortillas.',
    'Spread protein over the day: about 20–40 g at each meal works better than one big dinner.',
    'Keep added sugar low: under 10% of calories, and less is better. Honey and maple syrup count.',
    'Eat fish or seafood about twice a week.',
    'Lean on whole foods; keep packaged, ready-to-eat foods as the extras, not the base.',
    'Eating under about 1200 calories (women) or 1500 (men) a day is hard to do safely alone. Check with a doctor first.',
    'Pregnant or breastfeeding, under 18, or living with kidney disease, diabetes or an eating disorder? Talk to your doctor or a dietitian before changing how you eat.',
  ],
  sources: [
    { title: 'Dietary Guidelines for Americans, 2020–2025 (USDA/HHS)', url: 'https://www.dietaryguidelines.gov/sites/default/files/2021-03/Dietary_Guidelines_for_Americans-2020-2025.pdf' },
    { title: 'Dietary Guidelines for Americans, 2025–2030 (USDA/HHS, Jan 2026)', url: 'https://realfood.gov' },
    { title: 'HHS fact sheet: 2025–2030 Dietary Guidelines', url: 'https://www.hhs.gov/press-room/fact-sheet-historic-reset-federal-nutrition-policy.html' },
    { title: 'Harvard Nutrition Source: DGA 2025–2030 review (protein 1.2–1.6 g/kg, <10 g added sugar per meal)', url: 'https://nutritionsource.hsph.harvard.edu/dietary-guidelines/' },
    { title: 'IOM Dietary Reference Intakes for Energy, Carbohydrate, Fiber, Fat, Fatty Acids, Cholesterol, Protein and Amino Acids (2005)', url: 'https://nap.nationalacademies.org/catalog/10490' },
    { title: 'WHO Guideline: Sugars intake for adults and children (2015)', url: 'https://www.who.int/publications/i/item/9789241549028' },
    { title: 'WHO Healthy diet fact sheet (400 g fruit and vegetables)', url: 'https://www.who.int/news-room/fact-sheets/detail/healthy-diet' },
    { title: 'Schoenfeld & Aragon 2018, How much protein can the body use in a single meal? JISSN', url: 'https://jissn.biomedcentral.com/articles/10.1186/s12970-018-0215-1' },
    { title: 'Jäger et al. 2017, ISSN Position Stand: protein and exercise', url: 'https://jissn.biomedcentral.com/articles/10.1186/s12970-017-0177-8' },
    { title: 'NHLBI Practical Guide: Identification, Evaluation and Treatment of Overweight and Obesity in Adults (calorie floors)', url: 'https://www.nhlbi.nih.gov/files/docs/guidelines/prctgd_c.pdf' },
    { title: 'USDA FoodData Central', url: 'https://fdc.nal.usda.gov/' },
  ],
};

// ---------------------------------------------------------------------------------------------
// Day statistics

const has = (groups, g) => groups.indexOf(g) !== -1;

/**
 * Totals for everything one person eats in a day.
 * lines: [{ id, g, ingredient }]. Group grams count an ingredient's full weight in each of its groups.
 * sweetenerG is an estimate of ADDED sugar in grams: pure sweeteners (honey, maple) count their net
 * carbs; mixed sweet foods (granola, teriyaki, chocolate) count 40% of their net carbs.
 * fruitG leaves out fats that are botanically fruit (coconut milk is fruit + oil).
 * processedKcal and groupG (grams per food group) are extras for the penalty and for diet soft caps.
 */
export function dayStats(lines) {
  const s = {
    kcal: 0, p: 0, c: 0, f: 0, fiberG: 0, vegetableG: 0, fruitG: 0, sweetenerG: 0, wholeGrainG: 0,
    refinedGrainG: 0, legumeG: 0, nutSeedG: 0, fishG: 0, processedG: 0, processedKcal: 0, groupG: {},
  };
  for (const l of lines || []) {
    const ing = l && l.ingredient;
    if (!ing || !(l.g > 0)) continue;
    const k = l.g / 100;
    const kcal = (ing.kcal || 0) * k;
    const c = (ing.c || 0) * k;
    const fib = (ing.fiber ?? FIBER[l.id] ?? 0) * k;
    s.kcal += kcal; s.p += (ing.p || 0) * k; s.c += c; s.f += (ing.f || 0) * k; s.fiberG += fib;
    const groups = ing.groups || [];
    for (const g of groups) s.groupG[g] = (s.groupG[g] || 0) + l.g;
    if (has(groups, 'vegetable') || has(groups, 'leafy_green')) s.vegetableG += l.g;
    if (has(groups, 'fruit') && !has(groups, 'oil')) s.fruitG += l.g;
    if (has(groups, 'sweetener')) {
      const net = Math.max(0, c - fib);
      const pure = groups.every((g) => g === 'sweetener');
      s.sweetenerG += pure ? net : net * 0.4;
    }
    if (has(groups, 'whole_grain')) s.wholeGrainG += l.g;
    if (has(groups, 'refined_grain')) s.refinedGrainG += l.g;
    if (has(groups, 'legume')) s.legumeG += l.g;
    if (has(groups, 'nut_seed')) s.nutSeedG += l.g;
    if (has(groups, 'fish') || has(groups, 'shellfish')) s.fishG += l.g;
    if (has(groups, 'processed')) { s.processedG += l.g; s.processedKcal += kcal; }
  }
  return s;
}

// ---------------------------------------------------------------------------------------------
// Diet awareness

const PLANT_FIBER_GROUPS = ['vegetable', 'leafy_green', 'fruit', 'legume', 'whole_grain', 'nut_seed', 'starchy_veg'];

/** Can this diet eat foods from a group at all? */
function dietAllows(diet, group) {
  const F = diet && diet.foods;
  if (!F) return true;
  if (F.denyGroups && F.denyGroups.indexOf(group) !== -1) return false;
  if (Array.isArray(F.allowGroups) && F.allowGroups.indexOf(group) === -1) return false;
  return true;
}

/** Targets for this person and diet. Cheap; called per day. A target of 0 means "don't check". */
function targetsFor(person, diet, stats) {
  const D = NUTRITION.daily;
  const pd = (diet && diet.perDay) || {};
  const kcal = person && person.kcal > 0 ? person.kcal : Math.max(stats.kcal, 1200);
  const scale = Math.min(1.3, Math.max(0.7, kcal / 2000));
  const lowCarb = pd.netCarbsMaxG != null && pd.netCarbsMaxG <= 60;
  const anyPlant = PLANT_FIBER_GROUPS.some((g) => dietAllows(diet, g));

  let fiber = Math.min(D.fiberCapG, (D.fiberPer1000Kcal * kcal) / 1000);
  if (pd.fiberMinG != null) fiber = pd.fiberMinG;              // the diet's own number wins (0 = off)
  else if (!anyPlant) fiber = 0;                                // carnivore-like: nothing can supply fiber
  else if (lowCarb) fiber = Math.min(fiber, 20);                // keto: fiber from greens, nuts, seeds only

  const vegOk = dietAllows(diet, 'vegetable') || dietAllows(diet, 'leafy_green');
  const veg = vegOk ? D.vegetableMinG * scale * (lowCarb ? 0.8 : 1) : 0;
  const fruit = dietAllows(diet, 'fruit') && !lowCarb ? D.fruitMinG * scale : 0;
  const fruitVeg = veg && fruit ? D.fruitVegMinG * scale : 0;

  const w = person && (person.weightKg || person.kg);
  let protein = (D.proteinMinPctKcal / 100) * kcal / 4;
  if (w > 0) protein = Math.max(protein, w * Math.max(D.proteinMinGPerKg, pd.proteinMinGPerKg || 0));

  const grains = dietAllows(diet, 'whole_grain') && dietAllows(diet, 'refined_grain');
  const floor = person && person.sex === 'male' ? NUTRITION.minKcal.male : NUTRITION.minKcal.female;
  return { kcal, fiber, veg, fruit, fruitVeg, protein, grains, floor, lowCarb };
}

// ---------------------------------------------------------------------------------------------
// Penalty

// Smooth hinges: 0 with zero slope at the threshold, quadratic just past it, never a step.
const short = (actual, target) => (target > 0 ? Math.max(0, 1 - actual / target) : 0); // 0..1
const sq = (x) => x * x;
const soft = (x) => (x * x) / (1 + x); // over-limit: quadratic near 0, ~linear far out, so one bad item can't explode

const W = {
  fiber: 1.2, veg: 0.9, fruit: 0.35, fruitVeg: 0.4, sugar: 0.9, protein: 1.0, grain: 0.3,
  processed: 0.4, floor: 2.0, limits: 0.3,
};

function parts(stats, person, diet) {
  const D = NUTRITION.daily;
  const t = targetsFor(person, diet, stats);
  const kcal = Math.max(stats.kcal, 1);
  const p = {};
  p.fiber = W.fiber * sq(short(stats.fiberG, t.fiber));
  p.veg = W.veg * sq(short(stats.vegetableG, t.veg));
  p.fruit = W.fruit * sq(short(stats.fruitG, t.fruit));
  p.fruitVeg = W.fruitVeg * sq(short(stats.vegetableG + stats.fruitG, t.fruitVeg));
  // Added sugar: gentle from 5% (WHO ideal), reaching W.sugar at 10%, and rising past it.
  const sugarPct = (stats.sweetenerG * 4 * 100) / kcal;
  p.sugar = W.sugar * soft(Math.max(0, sugarPct - D.sweetenerIdealPctKcal) / (D.sweetenerMaxPctKcal - D.sweetenerIdealPctKcal)) * 2;
  p.protein = W.protein * sq(short(stats.p, t.protein));
  if (t.grains) {
    const gr = stats.wholeGrainG + stats.refinedGrainG;
    const refinedShare = gr > 0 ? stats.refinedGrainG / gr : 0;
    const weight = Math.min(1, gr / 150); // a little white rice on a low-grain day barely matters
    p.grain = W.grain * weight * sq(Math.max(0, refinedShare - (1 - D.wholeGrainMinShare)) * 2);
  } else p.grain = 0;
  const procPct = (stats.processedKcal * 100) / kcal;
  p.processed = W.processed * soft(Math.max(0, procPct - D.processedMaxPctKcal) / D.processedMaxPctKcal);
  // Calorie floor: only when the day itself drops below both the safe floor and the person's own target.
  const floor = Math.min(t.floor, t.kcal * 0.9);
  p.floor = W.floor * sq(short(stats.kcal, floor));
  // The diet's soft caps (g/person/day), e.g. carnivore dairy, high-protein sweetener.
  let lim = 0;
  const caps = diet && diet.foods && diet.foods.limitGroups;
  if (caps && stats.groupG) for (const g in caps) if (caps[g] > 0) lim += soft(Math.max(0, (stats.groupG[g] || 0) / caps[g] - 1));
  p.limits = W.limits * lim;
  return { p, t, sugarPct, procPct };
}

/**
 * Penalty ≥ 0 for one person's day: 0 when the day meets the guidance, about 1–3 for a clearly poor day.
 * Sum of smooth hinge terms (no cliffs), each sized so a total miss is worth ~0.3–1.2. Diet-aware:
 * targets a diet can't reach (fiber/fruit/veg for carnivore, fruit for keto) are switched off.
 * person: { kcal, p, c, f } plus optional weightKg and sex ('male'|'female').
 */
export function nutritionPenalty(stats, person, diet) {
  if (!stats) return 0;
  const { p } = parts(stats, person, diet || null);
  let total = 0;
  for (const k in p) total += p[k];
  return Math.round(total * 1000) / 1000;
}

/** Up to 3 short notes for a planned day, worst first. Empty if the day is fine. */
export function dayNotes(stats, person, diet) {
  if (!stats) return [];
  const { p, t, sugarPct } = parts(stats, person, diet || null);
  const notes = [];
  const add = (score, text) => { if (score > 0.12) notes.push({ score, text }); };
  if (p.floor > 0) add(p.floor + 1, `Only about ${Math.round(stats.kcal)} calories today. Going this low is best done with a doctor's help.`);
  const beansOk = dietAllows(diet, 'legume');
  add(p.fiber, `Low on fiber (${Math.round(stats.fiberG)} of ~${Math.round(t.fiber)} g): ` +
    (t.lowCarb ? 'add leafy greens, avocado or chia seeds.' : beansOk ? 'add a side of beans, oats or berries.' : 'add vegetables, berries or nuts.'));
  add(p.veg, `Light on vegetables today (${Math.round(stats.vegetableG)} g): add a salad or a side of greens.`);
  add(p.fruit + p.fruitVeg * 0.5, 'Not much fruit today: an apple, banana or some berries makes an easy snack.');
  add(p.sugar, `Added sugar is about ${Math.round(sugarPct)}% of calories: try plain yogurt or less honey and syrup.`);
  add(p.protein, `Protein is on the low side (${Math.round(stats.p)} g): add eggs, yogurt, beans, tofu or lean meat.`);
  add(p.grain, 'Mostly refined grains today: swap in brown rice, oats or whole-wheat bread.');
  add(p.processed, 'Lots of packaged foods today: a whole-food swap or two would help.');
  add(p.limits, 'Over this diet’s soft limit for some foods today: worth evening out across the week.');
  return notes.sort((a, b) => b.score - a.score).slice(0, 3).map((n) => n.text);
}

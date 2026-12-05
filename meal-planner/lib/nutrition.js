// General nutrition for everyone, whatever the diet: fiber data, daily targets, and the day-level
// penalty and notes the planner uses for every planned day, plus a nutrient-density score per
// ingredient. Pure functions, no I/O; the only import is the shared ingredient database.
//
// Sources are listed in NUTRITION.sources. Numbers are population guidance for healthy adults, not
// medical advice; the app says who should check with a doctor.

import { INGREDIENTS } from './ingredients.js';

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
    densityMin: 45,              // calorie-weighted DENSITY of a day; a whole-food day with produce lands ~45–55
    densityMinLowCarb: 38,       // keto: fat-heavy by design, so a lower bar
    densityMinAnimalOnly: 33,    // carnivore: lean meat, fish, eggs and yogurt reach ~40; ribeye, bacon and cream ~25
  },
  perMeal: {
    proteinMinG: 20,             // ISSN: 0.25 g/kg or 20–40 g per serving; Schoenfeld & Aragon 2018: 0.4 g/kg/meal for muscle gain
    proteinGPerKg: 0.4,
    addedSugarMaxG: 10,          // 2025–2030 DGA (via Harvard review): no meal over 10 g added sugar
  },
  minKcal: { female: 1200, male: 1500 },  // NHLBI guide: weight-loss diets 1000–1200 (women) / 1200–1600 (men); warn below the upper-middle of each
  guidance: [
    'Fill half your plate with vegetables and fruit most days. Frozen and canned count too.',
    'Aim for about 14 g of fiber for every 1000 calories: beans, lentils, oats, whole grains, vegetables, berries and nuts.',
    'Make at least half your grains whole: oats, brown rice, quinoa, whole-wheat bread and corn tortillas.',
    'Spread protein over the day: about 20–40 g at each meal works better than one big dinner.',
    'Keep added sugar low: under 10% of calories, and less is better. Honey and maple syrup count.',
    'Eat fish or seafood about twice a week.',
    'Lean on whole foods; keep packaged, ready-to-eat foods as the extras, not the base.',
    'Under about 1200 calories (women) or 1500 (men) a day it gets hard to eat enough nutrients. Check with a doctor before going lower.',
    'Pregnant or breastfeeding, under 18, or living with kidney disease, diabetes or an eating disorder? Talk to your doctor or a dietitian before changing how you eat.',
  ],
  sources: [
    { title: 'Dietary Guidelines for Americans, 2020–2025, Executive Summary (USDA/HHS): added sugars < 10% of calories, at least half of grains whole', url: 'https://www.dietaryguidelines.gov/sites/default/files/2021-03/DGA_2020-2025_ExecutiveSummary_English.pdf' },
    { title: 'Dietary Guidelines for Americans, 2025–2030 summary (USDA/HHS, Jan 2026): protein 1.2–1.6 g/kg, 3 servings vegetables, 2 fruit, limit highly processed foods, no added sugar recommended', url: 'https://realfood.gov' },
    { title: 'Harvard T.H. Chan Nutrition Source: review of the 2025–2030 DGA (no meal over 10 g added sugar)', url: 'https://nutritionsource.hsph.harvard.edu/dietary-guidelines/' },
    { title: 'DGA 2015–2020 Appendix 7 (archived): DRI-based goals, fiber 14 g per 1000 kcal, protein AMDR 10–35% for adults', url: 'https://webharvest.gov/congress115th/20190108210326/https://health.gov/dietaryguidelines/2015/guidelines/appendix-7' },
    { title: 'IOM/National Academies. Dietary Reference Intakes for Energy, Carbohydrate, Fiber, Fat, Fatty Acids, Cholesterol, Protein, and Amino Acids (2005)', url: 'https://doi.org/10.17226/10490' },
    { title: 'WHO Healthy diet fact sheet: at least 400 g fruit and vegetables; free sugars < 10% of energy, < 5% for further benefit', url: 'https://www.who.int/news-room/fact-sheets/detail/healthy-diet' },
    { title: 'WHO Guideline: Sugars intake for adults and children (2015)', url: 'https://www.who.int/publications/i/item/9789241549028' },
    { title: 'Schoenfeld BJ, Aragon AA. How much protein can the body use in a single meal for muscle-building? JISSN 2018 (0.4 g/kg/meal over ≥ 4 meals)', url: 'https://doi.org/10.1186/s12970-018-0215-1' },
    { title: 'Jäger R et al. ISSN Position Stand: protein and exercise. JISSN 2017 (0.25 g/kg or 20–40 g per serving)', url: 'https://doi.org/10.1186/s12970-017-0177-8' },
    { title: 'NHLBI/NAASO Practical Guide to Overweight and Obesity in Adults (2000): weight-loss diets of 1000–1200 kcal for most women, 1200–1600 for men', url: 'https://www.nhlbi.nih.gov/files/docs/guidelines/prctgd_c.pdf' },
    { title: 'Drewnowski A. Defining nutrient density: development and validation of the Nutrient Rich Foods index. J Am Coll Nutr 2009 (NRF9.3 method)', url: 'https://doi.org/10.1080/07315724.2009.10718106' },
    { title: 'Fulgoni VL, Keast DR, Drewnowski A. Development and validation of the nutrient-rich foods index. J Nutr 2009 (per-100-kcal NRF9.3 validated against HEI)', url: 'https://doi.org/10.3945/jn.108.101360' },
    { title: 'FDA: Daily Value on the Nutrition and Supplement Facts labels (DVs used for density)', url: 'https://www.fda.gov/food/nutrition-facts-label/daily-value-nutrition-and-supplement-facts-labels' },
    { title: 'USDA FoodData Central (fiber and nutrient values)', url: 'https://fdc.nal.usda.gov/' },
  ],
};

// ---------------------------------------------------------------------------------------------
// Nutrient density (NRF9.3, per 100 kcal)
//
// Method: the Nutrient Rich Foods index NRF9.3 (Drewnowski 2009; Fulgoni, Keast & Drewnowski 2009),
// computed per 100 kcal, the basis validated against the Healthy Eating Index:
//   NR9  = Σ %DV per 100 kcal for protein, fiber, vitamins A, C, E, calcium, iron, magnesium, potassium,
//          each capped at 100%
//   LIM3 = Σ %MRV per 100 kcal for saturated fat, added sugar, sodium (not capped)
//   NRF9.3 = NR9 − LIM3
// DVs and MRVs are the current FDA label Daily Values (protein 50 g, fiber 28 g, vit A 900 µg RAE, C 90 mg,
// E 15 mg, Ca 1300 mg, Fe 18 mg, Mg 420 mg, K 4700 mg; sat fat 20 g, added sugar 50 g, sodium 2300 mg).
// Protein, fiber and kcal come from lib/ingredients.js and FIBER; the other ten values are in MICRO below,
// per 100 g as bought, rounded from USDA FoodData Central (SR Legacy). Branded or mixed items (sauces,
// seasoning mixes, granola, whey, fortified plant milks) use typical US label values and are estimates.
// Raw NRF9.3 runs from about −2000 (salt) to 600+ (leafy greens), so DENSITY maps it onto 0–100 with a
// logistic curve centred at 60 with scale 60: oils and sugars land near 10–25, refined grains and fatty
// meats 25–40, lean meats, fish, dairy and beans 40–75, vegetables and fruit 75–100. Foods with almost no
// calories (salt, vinegar, broth) get scored at a 20 kcal floor so they don't blow up; they barely count in
// densityOf, which weights by calories. An ingredient missing from MICRO (a chef adds one later) gets an
// estimate from its protein and fiber plus the typical score of its food group, until someone adds a row.
//
// MICRO: [vitA µg RAE, vitC mg, vitE mg, Ca mg, Fe mg, Mg mg, K mg, satFat g, sodium mg, addedSugar g] per 100 g
const MICRO = {
  chicken_breast: [9, 0, 0.2, 5, 0.4, 28, 370, 0.6, 45, 0],
  chicken_thigh: [10, 0, 0.2, 9, 0.8, 23, 240, 1.8, 95, 0],
  ground_turkey: [10, 0, 0.1, 20, 1.2, 25, 270, 2.3, 70, 0],
  ground_beef: [0, 0, 0.2, 12, 2.3, 20, 320, 4.0, 66, 0],
  sirloin: [0, 0, 0.3, 20, 1.6, 24, 340, 2.7, 55, 0],
  salmon: [58, 3.9, 3.6, 9, 0.3, 27, 363, 3.1, 59, 0],
  shrimp: [0, 0, 1.3, 64, 0.2, 22, 113, 0.1, 300, 0],
  tilapia: [0, 0, 0.4, 10, 0.6, 27, 302, 0.6, 52, 0],
  tuna_can: [5, 0, 0.3, 11, 1.0, 27, 237, 0.2, 247, 0],
  pork_tenderloin: [0, 0, 0.2, 5, 1.0, 27, 400, 1.2, 53, 0],
  turkey_deli: [0, 0, 0.1, 7, 0.4, 20, 350, 0.5, 1000, 2],
  eggs: [160, 0, 1.1, 56, 1.8, 12, 138, 3.1, 142, 0],
  egg_whites: [0, 0, 0, 7, 0.1, 11, 163, 0, 166, 0],
  tofu: [0, 0, 0, 280, 2.7, 58, 150, 1.3, 10, 0],
  black_beans: [0, 0, 0.6, 35, 1.9, 40, 300, 0.1, 140, 0],
  chickpeas: [1, 0.7, 0.3, 43, 1.4, 29, 170, 0.3, 240, 0],
  lentils: [2, 4.5, 0.5, 35, 6.5, 47, 677, 0.2, 6, 0],
  protein_powder: [0, 0, 0, 500, 1.0, 100, 600, 2.5, 250, 3],
  greek_yogurt: [1, 0, 0, 110, 0.1, 11, 141, 0.1, 36, 0],
  cottage_cheese: [21, 0, 0, 111, 0.2, 9, 125, 1.3, 330, 0],
  milk: [55, 0.2, 0, 120, 0, 11, 140, 1.3, 44, 0],
  almond_milk: [60, 0, 4.2, 184, 0.3, 7, 67, 0.1, 72, 0],
  cheddar: [265, 0, 0.7, 710, 0.2, 27, 76, 19, 620, 0],
  mozzarella: [130, 0, 0.4, 780, 0.2, 23, 95, 10, 620, 0],
  feta: [125, 0, 0.2, 493, 0.6, 19, 62, 15, 1100, 0],
  parmesan: [210, 0, 0.3, 850, 0.5, 34, 180, 16, 1800, 0],
  butter: [684, 0, 2.3, 24, 0, 2, 24, 51, 640, 0],
  oats: [0, 0, 0.4, 52, 4.3, 138, 362, 1.1, 6, 0],
  white_rice: [0, 0, 0.1, 28, 4.3, 25, 115, 0.2, 5, 0],
  brown_rice: [0, 0, 0.6, 9, 1.5, 116, 250, 0.6, 4, 0],
  quinoa: [1, 0, 2.4, 47, 4.6, 197, 563, 0.7, 5, 0],
  pasta: [0, 0, 0.1, 21, 3.3, 53, 223, 0.3, 6, 0],
  whole_wheat_bread: [0, 0, 0.4, 160, 2.5, 76, 250, 0.7, 450, 5],
  tortillas: [0, 0, 0.2, 130, 3.5, 20, 150, 2.0, 740, 1],
  corn_tortillas: [0, 0, 0.3, 80, 1.2, 72, 190, 0.4, 45, 0],
  english_muffin: [0, 0, 0.4, 265, 2.5, 47, 210, 0.3, 360, 3],
  bagel: [0, 0, 0.1, 90, 3.8, 25, 100, 0.2, 450, 5],
  potato: [1, 5.7, 0, 13, 0.9, 23, 417, 0, 5, 0],
  sweet_potato: [709, 2.4, 0.3, 30, 0.6, 25, 337, 0, 55, 0],
  granola: [5, 1, 4, 60, 3.0, 120, 400, 3.5, 25, 20],
  rice_cakes: [0, 0, 0.6, 11, 1.5, 130, 290, 0.6, 100, 0],
  banana: [3, 8.7, 0.1, 5, 0.3, 27, 358, 0.1, 1, 0],
  apple: [3, 4.6, 0.2, 6, 0.1, 5, 107, 0, 1, 0],
  berries: [5, 30, 0.8, 15, 0.5, 13, 110, 0, 1, 0],
  blueberries: [3, 9.7, 0.6, 6, 0.3, 6, 77, 0, 1, 0],
  spinach: [469, 28, 2.0, 99, 2.7, 79, 558, 0.1, 79, 0],
  romaine: [436, 4, 0.1, 33, 1.0, 14, 247, 0, 8, 0],
  broccoli: [31, 89, 0.8, 47, 0.7, 21, 316, 0, 33, 0],
  bell_pepper: [157, 128, 1.6, 7, 0.4, 12, 211, 0, 4, 0],
  onion: [0, 7.4, 0, 23, 0.2, 10, 146, 0, 4, 0],
  red_onion: [0, 8.1, 0, 17, 0.2, 11, 197, 0, 1, 0],
  garlic: [0, 31, 0.1, 181, 1.7, 25, 401, 0.1, 17, 0],
  tomato: [42, 14, 0.5, 10, 0.3, 11, 237, 0, 5, 0],
  cherry_tomato: [42, 14, 0.5, 10, 0.3, 11, 237, 0, 5, 0],
  cucumber: [5, 2.8, 0, 16, 0.3, 13, 147, 0, 2, 0],
  carrot: [835, 5.9, 0.7, 33, 0.3, 12, 320, 0, 69, 0],
  zucchini: [10, 18, 0.1, 16, 0.4, 18, 261, 0.1, 8, 0],
  green_beans: [35, 12, 0.4, 37, 1.0, 25, 211, 0, 6, 0],
  asparagus: [38, 5.6, 1.1, 24, 2.1, 14, 202, 0, 2, 0],
  mushrooms: [0, 2.1, 0, 3, 0.5, 9, 318, 0, 5, 0],
  avocado: [7, 10, 2.1, 12, 0.6, 29, 485, 2.1, 7, 0],
  lime: [2, 29, 0.2, 33, 0.6, 6, 102, 0, 2, 0],
  lemon: [1, 53, 0.2, 26, 0.6, 8, 138, 0, 2, 0],
  cilantro: [337, 27, 2.5, 67, 1.8, 26, 521, 0, 46, 0],
  frozen_veg: [100, 30, 0.5, 30, 0.6, 15, 200, 0, 30, 0],
  corn_frozen: [10, 3.5, 0.1, 3, 0.5, 25, 230, 0.2, 1, 0],
  olive_oil: [0, 0, 14, 1, 0.6, 0, 1, 14, 2, 0],
  peanut_butter: [0, 0, 9, 49, 1.7, 170, 560, 10, 400, 9],
  almonds: [0, 0, 25.6, 269, 3.7, 270, 733, 3.8, 1, 0],
  chia_seeds: [0, 1.6, 0.5, 631, 7.7, 335, 407, 3.3, 16, 0],
  honey: [0, 0.5, 0, 6, 0.4, 2, 52, 0, 4, 82],
  maple_syrup: [0, 0, 0, 102, 0.1, 21, 212, 0, 12, 67],
  soy_sauce: [0, 0, 0, 20, 2.0, 40, 200, 0.1, 3300, 0],
  salsa: [20, 4, 1.2, 30, 0.4, 15, 275, 0, 700, 0],
  marinara: [25, 2, 1.5, 30, 0.8, 20, 320, 0.2, 450, 4],
  pesto: [100, 1, 3, 150, 0.5, 30, 150, 7, 700, 0],
  teriyaki: [0, 0, 0, 25, 1.7, 60, 225, 0, 3800, 13],
  hummus: [1, 0, 0.8, 38, 2.4, 71, 228, 1.4, 380, 0],
  coconut_milk: [0, 1, 0.2, 10, 1.0, 20, 100, 6.2, 15, 0],
  curry_paste: [100, 5, 1, 50, 2, 30, 300, 1, 2500, 3],
  diced_tomatoes: [25, 9, 0.8, 30, 1.0, 11, 190, 0, 120, 0],
  chicken_broth: [0, 0, 0, 5, 0.2, 2, 80, 0.1, 140, 0],
  taco_seasoning: [500, 3, 3, 100, 6, 60, 500, 1, 7000, 10],
  dark_chocolate: [2, 0, 0.6, 73, 11.9, 228, 715, 24.5, 20, 24],
  bacon: [11, 0, 0.3, 5, 0.4, 12, 200, 13, 800, 0],
  chuck_roast: [0, 0, 0.2, 10, 2.0, 19, 300, 6.0, 65, 0],
  pork_shoulder: [2, 0.6, 0.2, 15, 1.0, 20, 320, 5, 70, 0],
  ribeye: [0, 0, 0.2, 10, 1.8, 19, 300, 8, 55, 0],
  canned_salmon: [17, 0, 1, 240, 0.5, 30, 326, 1.5, 380, 0],
  heavy_cream: [411, 0.6, 0.9, 66, 0, 7, 95, 23, 27, 0],
  salt: [0, 0, 0, 24, 0.3, 1, 8, 0, 38758, 0],
  sardines_can: [32, 0, 2, 382, 2.9, 39, 397, 1.5, 307, 0],
  kalamata_olives: [20, 0, 3.8, 50, 0.5, 10, 10, 3, 1500, 0],
  cannellini_beans: [0, 1, 0.4, 60, 2, 40, 330, 0.1, 250, 0],
  roasted_red_peppers: [100, 40, 1, 10, 0.5, 10, 150, 0, 600, 0],
  bulgur: [0, 0, 0.1, 35, 2.5, 164, 410, 0.2, 17, 0],
  whole_wheat_pita: [0, 0, 0.3, 15, 3.1, 69, 170, 0.4, 530, 1],
  parsley: [421, 133, 0.8, 138, 6.2, 50, 554, 0.1, 56, 0],
  dried_oregano: [85, 2.3, 18, 1597, 37, 270, 1260, 1.6, 25, 0],
  smoked_paprika: [2463, 0.9, 29, 229, 21, 178, 2280, 2.1, 68, 0],
  plantain: [56, 18, 0.1, 3, 0.6, 37, 499, 0.1, 4, 0],
  jalapeno: [54, 119, 3.6, 12, 0.3, 15, 248, 0, 3, 0],
  cumin: [64, 7.7, 3.3, 931, 66, 366, 1788, 1.5, 168, 0],
  chipotle_adobo: [100, 5, 1, 30, 1.5, 20, 200, 0.2, 1100, 3],
  pinto_beans: [0, 1, 0.9, 43, 1.4, 35, 250, 0.1, 240, 0],
  queso_fresco: [20, 0, 0.3, 566, 0.2, 26, 130, 13, 750, 0],
  cabbage: [5, 37, 0.2, 40, 0.5, 12, 170, 0, 18, 0],
  orange: [11, 53, 0.2, 40, 0.1, 10, 181, 0, 0, 0],
  hominy: [0, 0, 0.1, 10, 0.6, 16, 9, 0.1, 210, 0],
  salsa_verde: [10, 8, 0.5, 10, 0.5, 15, 200, 0, 500, 1],
  jicama: [1, 20, 0.5, 12, 0.6, 12, 150, 0, 4, 0],
  pepitas: [16, 1.9, 2.2, 46, 8.8, 592, 809, 8.7, 7, 0],
  ginger: [0, 5, 0.3, 16, 0.6, 43, 415, 0.2, 13, 0],
  scallions: [50, 19, 0.6, 72, 1.5, 20, 276, 0, 16, 0],
  sesame_oil: [0, 0, 1.4, 0, 0, 0, 0, 14.2, 0, 0],
  rice_vinegar: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  fish_sauce: [4, 0.5, 0, 43, 0.8, 175, 288, 0, 7851, 0],
  gochujang: [300, 1, 1, 30, 2, 30, 300, 0.3, 2500, 20],
  kimchi: [18, 10, 0.1, 33, 2.5, 14, 151, 0.1, 500, 0],
  bok_choy: [223, 45, 0.1, 105, 0.8, 19, 252, 0, 65, 0],
  edamame: [0, 6.1, 0.7, 63, 2.3, 64, 436, 0.6, 6, 0],
  soba_noodles: [0, 0, 0.2, 35, 4.0, 50, 250, 0.1, 800, 0],
  rice_noodles: [0, 0, 0, 18, 0.7, 12, 30, 0.2, 180, 0],
  basil: [264, 18, 0.8, 177, 3.2, 64, 295, 0, 4, 0],
  tempeh: [0, 0, 0, 111, 2.7, 81, 412, 2.2, 9, 0],
  soy_milk: [63, 0, 0.1, 123, 0.5, 15, 120, 0.2, 35, 0],
  red_lentils: [2, 1.7, 0.5, 48, 7.4, 59, 578, 0.4, 7, 0],
  kidney_beans: [0, 1, 0.5, 35, 1.2, 30, 230, 0.1, 250, 0],
  chickpea_flour: [2, 0, 0.8, 45, 4.9, 166, 846, 0.7, 64, 0],
  nutritional_yeast: [0, 0, 0, 30, 4, 100, 1300, 0.5, 50, 0],
  garam_masala: [50, 10, 5, 500, 20, 300, 1500, 2, 80, 0],
  turmeric: [0, 0.7, 4.4, 168, 55, 208, 2080, 1.8, 27, 0],
  frozen_spinach: [470, 2.2, 2.1, 129, 2.0, 75, 346, 0.1, 74, 0],
  coleslaw_mix: [60, 30, 0.2, 40, 0.5, 12, 180, 0, 18, 0],
  garlic_powder: [0, 1.2, 0.7, 79, 5.7, 77, 1193, 0.2, 60, 0],
  beef_liver: [4968, 1.3, 0.4, 5, 4.9, 18, 313, 1.2, 69, 0],
  tahini: [3, 0, 0.3, 426, 9.0, 95, 414, 8.0, 115, 0],
  cauliflower: [0, 48, 0.1, 22, 0.4, 15, 299, 0.1, 30, 0],
};
const DV9 = [900, 90, 15, 1300, 18, 420, 4700]; // vit A, C, E, Ca, Fe, Mg, K (protein 50 g and fiber 28 g handled separately)
const MRV3 = [20, 2300, 50];                     // sat fat g, sodium mg, added sugar g

/** Raw NRF9.3 per 100 kcal for one ingredient entry, or null when there is no MICRO row. */
function nrf93(id, ing) {
  const m = MICRO[id];
  if (!m || !ing) return null;
  const per = 100 / Math.max(ing.kcal || 0, 20);          // grams-of-100g units per 100 kcal
  const cap = (x) => Math.min(100, x);
  let nr = cap(((ing.p || 0) / 50) * 100 * per) + cap(((ing.fiber ?? FIBER[id] ?? 0) / 28) * 100 * per);
  for (let i = 0; i < 7; i++) nr += cap((m[i] / DV9[i]) * 100 * per);
  const lim = ((m[7] / MRV3[0]) + (m[8] / MRV3[1]) + (m[9] / MRV3[2])) * 100 * per;
  return nr - lim;
}
const toScore = (raw) => Math.round(100 / (1 + Math.exp(-(raw - 60) / 60)));

/** Fallback for an ingredient with no MICRO row: protein + fiber part of NR9, plus its group's typical score. */
const GROUP_SCORE = {};
function estimate(id, ing) {
  const per = 100 / Math.max(ing.kcal || 0, 20);
  const pf = Math.min(100, ((ing.p || 0) / 50) * 100 * per) + Math.min(100, ((ing.fiber ?? FIBER[id] ?? 0) / 28) * 100 * per);
  const g = (ing.groups || []).map((x) => GROUP_SCORE[x]).filter((x) => x != null);
  const groupTypical = g.length ? g.reduce((a, b) => a + b, 0) / g.length : 45;
  const sugar = (ing.groups || []).indexOf('sweetener') !== -1 ? -100 : 0;
  return Math.round(0.6 * groupTypical + 0.4 * toScore(pf + sugar));
}

/** Nutrient density, 0–100 per 100 kcal, for every ingredient id in lib/ingredients.js (see method above). */
export const DENSITY = {};
{
  const byGroup = {};
  for (const [id, ing] of Object.entries(INGREDIENTS)) {
    const raw = nrf93(id, ing);
    if (raw == null) continue;
    DENSITY[id] = toScore(raw);
    for (const g of ing.groups || []) (byGroup[g] = byGroup[g] || []).push(DENSITY[id]);
  }
  for (const g in byGroup) { const v = byGroup[g].sort((a, b) => a - b); GROUP_SCORE[g] = v[Math.floor(v.length / 2)]; }
  for (const [id, ing] of Object.entries(INGREDIENTS)) if (DENSITY[id] == null) DENSITY[id] = estimate(id, ing);
}

/** Density of one line's ingredient (works for ingredients not in the shared database, e.g. a chef's draft). */
function densityFor(id, ing) {
  if (DENSITY[id] != null) return DENSITY[id];
  if (!ing) return 45;
  const raw = nrf93(id, ing);
  return raw != null ? toScore(raw) : estimate(id, ing);
}

/**
 * Calorie-weighted nutrient density (0–100) of any set of lines [{ id, g, ingredient }], the same shape
 * dayStats takes. Returns 0 for an empty set. A day near 55+ is nutrient-rich; under ~35 is mostly
 * refined, fatty or sugary food.
 */
export function densityOf(lines) {
  let w = 0, s = 0;
  for (const l of lines || []) {
    if (!l || !(l.g > 0)) continue;
    const ing = l.ingredient || INGREDIENTS[l.id];
    if (!ing) continue;
    const kcal = ((ing.kcal || 0) * l.g) / 100;
    if (kcal <= 0) continue;
    w += kcal; s += kcal * densityFor(l.id, ing);
  }
  return w > 0 ? s / w : 0;
}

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
 * densityKcal is Σ kcal × DENSITY, so stats stay additive; densityKcal / kcal is the day's density (= densityOf).
 */
export function dayStats(lines) {
  const s = {
    kcal: 0, p: 0, c: 0, f: 0, fiberG: 0, vegetableG: 0, fruitG: 0, sweetenerG: 0, wholeGrainG: 0,
    refinedGrainG: 0, legumeG: 0, nutSeedG: 0, fishG: 0, processedG: 0, processedKcal: 0, densityKcal: 0, groupG: {},
  };
  for (const l of lines || []) {
    const ing = l && l.ingredient;
    if (!ing || !(l.g > 0)) continue;
    const k = l.g / 100;
    const kcal = (ing.kcal || 0) * k;
    const c = (ing.c || 0) * k;
    const fib = (ing.fiber ?? FIBER[l.id] ?? 0) * k;
    s.densityKcal += kcal * densityFor(l.id, ing);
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
  const veg = vegOk ? (pd.vegetableMinG ?? D.vegetableMinG) * scale * (lowCarb ? 0.8 : 1) : 0;
  const fruit = dietAllows(diet, 'fruit') && !lowCarb ? (pd.fruitMinG ?? D.fruitMinG) * scale : 0;
  const fruitVeg = veg && fruit ? D.fruitVegMinG * scale : 0;

  const w = person && (person.weightKg || person.kg);
  let protein = (D.proteinMinPctKcal / 100) * kcal / 4;
  if (w > 0) protein = Math.max(protein, w * Math.max(D.proteinMinGPerKg, pd.proteinMinGPerKg || 0));

  const grains = dietAllows(diet, 'whole_grain') && dietAllows(diet, 'refined_grain');
  const floor = person && person.sex === 'male' ? NUTRITION.minKcal.male : NUTRITION.minKcal.female;
  // Density a good day on this diet can reach: animal-only days have no produce to lift the score, and
  // keto days run on fat by design. A diet may set its own perDay.densityMin.
  const density = pd.densityMin ?? (!anyPlant ? D.densityMinAnimalOnly : lowCarb ? D.densityMinLowCarb : D.densityMin);
  return { kcal, fiber, veg, fruit, fruitVeg, protein, grains, floor, lowCarb, density };
}

// ---------------------------------------------------------------------------------------------
// Penalty

// Smooth hinges: 0 with zero slope at the threshold, quadratic just past it, never a step.
const short = (actual, target) => (target > 0 ? Math.max(0, 1 - actual / target) : 0); // 0..1
const sq = (x) => x * x;
const soft = (x) => (x * x) / (1 + x); // over-limit: quadratic near 0, ~linear far out, so one bad item can't explode

const W = {
  fiber: 1.2, veg: 0.9, fruit: 0.35, fruitVeg: 0.4, sugar: 0.9, protein: 1.0, grain: 0.3,
  processed: 0.4, floor: 2.0, limits: 0.3, density: 0.8,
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
  // Whole-food / nutrient density: saturating, so it never tops W.density (0.8). 12 points under the bar ≈ 0.4.
  let density = null;
  if (stats.densityKcal != null && stats.kcal > 0) {
    density = stats.densityKcal / stats.kcal;
    const x = Math.max(0, t.density - density) / 12;
    p.density = W.density * (x * x) / (1 + x * x);
  } else p.density = 0;
  return { p, t, sugarPct, procPct, density };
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
  add(p.density, t.density <= NUTRITION.daily.densityMinAnimalOnly
    ? 'Fairly low in nutrients for the calories today: lean cuts, fish, eggs or liver pack more in than bacon and cream.'
    : t.lowCarb ? 'Fairly low in nutrients for the calories today: trade some cream or bacon for greens, fish or eggs.'
    : 'Fairly low in nutrients for the calories today: swap a refined or sweet item for vegetables, beans or fruit.');
  add(p.limits, 'Over this diet’s soft limit for some foods today: worth evening out across the week.');
  return notes.sort((a, b) => b.score - a.score).slice(0, 3).map((n) => n.text);
}

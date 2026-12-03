// Mediterranean diet: an eating PATTERN, not an exclusion diet.
// Nothing is banned; the planner leans toward plants, fish, legumes, nuts and olive oil,
// and soft-caps red/processed meat, refined grains, sweets and butter.

export const DIET = {
  id: 'mediterranean',
  label: 'Mediterranean',
  name: 'Mediterranean diet nutrition specialist',
  blurb: 'Lots of vegetables, beans, whole grains, fish, nuts and olive oil, with red meat and sweets kept small. Nothing is off the menu.',

  macros: {
    // Roughly what PREDIMED's Mediterranean arms ate: ~40% fat (mostly olive oil and nuts), ~40% carbs, 15–20% protein.
    // Nudged protein to 20% so meals still meet the app's protein floors.
    default: { p: 20, c: 42, f: 38 },
    range: { p: [15, 30], c: [35, 55], f: [30, 45] },
  },

  perDay: {
    fiberMinG: 30,          // whole grains + legumes + veg + fruit make this reachable; ~14 g/1000 kcal at 2,100 kcal
    proteinMinGPerKg: 0.8,  // RDA; no special protein target for this pattern
    vegetableMinG: 400,     // MEDAS: ≥ 2 servings of vegetables a day (≈ 200 g each)
    fruitMinG: 200,         // MEDAS asks for ≥ 3 fruit a day; 200 g is a realistic planner floor
  },

  // Optional weekly targets from MEDAS (14-item screener). Not in the BRIEF schema: the planner may ignore them.
  perWeek: {
    fishMinG: 300,          // ≥ 3 servings fish/shellfish a week (~100 g each); counts fish + shellfish groups
    legumeMinG: 450,        // ≥ 3 servings of legumes a week (~150 g cooked each)
    nutSeedMinG: 90,        // ≥ 3 handfuls of nuts a week (30 g each)
    redMeatMaxG: 350,       // < 1 serving/day of red or processed meat; ~3 servings a week is a good aim
  },

  foods: {
    allowGroups: null,
    allowIds: [],
    denyGroups: [],         // pattern diet: no hard exclusions
    denyIds: [],
    preferGroups: ['vegetable', 'leafy_green', 'legume', 'fish', 'shellfish', 'whole_grain', 'nut_seed', 'oil', 'fruit', 'spice_herb'],
    limitGroups: {
      red_meat: 50,         // soft cap, g/person/day (≈ 350 g a week)
      pork: 50,             // pork counts as red meat here
      processed: 80,        // also catches whole-wheat bread and English muffins (tagged processed), so not too tight
      refined_grain: 75,    // dry weight; white pasta/rice is fine some days, whole grains preferred
      sweetener: 25,        // ≈ AHA added-sugar guidance; honey on yogurt is fine, desserts are occasional
      animal_fat: 10,       // MEDAS: < 1 serving (12 g) of butter/cream a day; olive oil is the main fat
      dairy: 250,           // moderate: yogurt and cheese most days, not heavy cream sauces
    },
  },

  recipe: {},               // no per-recipe macro gates: the pattern is judged across the day and week

  guidance: [
    'Build most meals around vegetables, beans, lentils and whole grains.',
    'Use olive oil as your main cooking fat. Extra-virgin is worth it for salads and drizzling.',
    'Aim for fish or seafood at least 2–3 times a week. Canned tuna and frozen salmon count and save money.',
    'Have beans, lentils or chickpeas at least 3 times a week, and a small handful of nuts most days.',
    'Keep red meat to a few small portions a week, and processed meats to a rare treat.',
    'Fruit is your usual dessert. Save cakes and pastries for once in a while.',
    'Season with garlic, herbs, lemon and spices so you need less salt.',
    'It is a way of eating, not a strict plan. Shared meals and a daily walk are part of it too.',
  ],

  cautions: [
    'If you take blood thinners like warfarin, check with your doctor before eating a lot more leafy greens, as vitamin K can change your dose.',
    'Olive oil and nuts are calorie-dense. If you are trying to lose weight, the planner keeps portions to your calorie target, so measure the oil.',
    'Wine is part of some traditional versions, but you do not need to drink to follow this diet. The app never plans alcohol. Talk to your doctor if you have questions about alcohol.',
    'If you have kidney disease, ask your doctor or dietitian about potassium and protein before adding many beans, nuts and vegetables.',
    'If you have a nut or fish allergy, use the app\'s allergy settings; the diet works fine without either.',
    'If you are pregnant, choose low-mercury fish (salmon, tilapia, shrimp, canned light tuna) and follow your provider\'s limits.',
  ],

  plannerNotes: [
    'Pattern diet: deny lists are empty on purpose. The evidence (PREDIMED 2018 republication, CORDIOPREV 2022) is for the whole pattern, so steer with preferGroups and limitGroups instead of filtering recipes out; otherwise this diet would wrongly ban a weekly steak or a white-pasta night.',
    'Macros: default 20/42/38 (P/C/F) follows PREDIMED intakes (~40% fat, mostly unsaturated). Allow users to slide within the ranges; the important thing is fat quality, which the macro split cannot see.',
    'limitGroups are soft caps in g/person/day. red_meat and pork share one intent (≈ 350 g red meat a week); if the planner can cap a sum, combine them. The processed group includes whole-wheat bread and English muffins, so the cap is loose; processed meat (turkey_deli) is the real target. No group distinguishes extra-virgin olive oil from other oils, or processed meat from other processed foods; a future processed_meat group would help.',
    'perWeek (fish, legumes, nuts, red meat) mirrors the MEDAS screener and is optional. If the planner only scores per day, preferring fish/legume/nut_seed is the stand-in; a weekly bonus for ≥ 3 fish and ≥ 3 legume meals would match the evidence better.',
    'perDay.vegetableMinG and fruitMinG are extensions; nutritionPenalty may read them if present, otherwise use lib/nutrition.js defaults.',
    'Do not plan alcohol. Do not apply keto-style carb gates: fruit, whole grains and legumes are central.',
    'Coverage at time of writing: every recipe allowed (no exclusions). Built-in library only (no chef files existed yet when last checked): 41 of 41, breakfast 10, lunch 15, dinner 21, snack 7. Enough to fill a week. The built-ins lean on chicken and refined grains; there are few fish/seafood meals (salmon, shrimp x2, tilapia, tuna x2), legume meals (lentil soup, chickpea salad, chili, hummus) and nut snacks. More of those (white-fish or sardine dishes, chickpea shakshuka, bean-and-greens soups, yogurt with walnuts, whole-grain salads) would let the preferences bite; the mediterranean chef file should supply many once merged.',
  ].join('\n'),

  sources: [
    { title: 'Estruch R, et al. Primary Prevention of Cardiovascular Disease with a Mediterranean Diet Supplemented with Extra-Virgin Olive Oil or Nuts (PREDIMED, republished). N Engl J Med 2018;378:e34', url: 'https://www.nejm.org/doi/full/10.1056/NEJMoa1800389' },
    { title: 'Harvard T.H. Chan Nutrition Source: PREDIMED retraction and republication', url: 'https://nutritionsource.hsph.harvard.edu/2018/06/22/predimed-retraction-republication' },
    { title: 'Delgado-Lista J, et al. Long-term secondary prevention of cardiovascular disease with a Mediterranean diet and a low-fat diet (CORDIOPREV). Lancet 2022;399:1876–85', url: 'https://pubmed.ncbi.nlm.nih.gov/35525255/' },
    { title: 'Schröder H, et al. A short screener is valid for assessing Mediterranean diet adherence (14-item MEDAS). J Nutr 2011', url: 'https://pubmed.ncbi.nlm.nih.gov/21508208/' },
    { title: 'Oldways Mediterranean Diet Pyramid', url: 'https://oldwayspt.org/resources/oldways-mediterranean-diet-pyramid' },
    { title: 'American Heart Association: What is the Mediterranean Diet?', url: 'https://www.heart.org/en/healthy-living/healthy-eating/eat-smart/nutrition-basics/mediterranean-diet' },
    { title: 'Harvard T.H. Chan Nutrition Source: Diet Review, Mediterranean Diet', url: 'https://nutritionsource.hsph.harvard.edu/healthy-weight/diet-reviews/mediterranean-diet/' },
    { title: 'U.S. News & World Report Best Diets (Mediterranean ranked best overall, 2025)', url: 'https://health.usnews.com/best-diet/mediterranean-diet' },
    { title: 'American Heart Association: Added sugars', url: 'https://www.heart.org/en/healthy-living/healthy-eating/eat-smart/sugar/added-sugars' },
  ],
};

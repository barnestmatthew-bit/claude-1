// Vegan / plant-based diet rules for the planner. See docs/team/BRIEF.md for the schema.
// Research basis: Academy of Nutrition and Dietetics position papers (2016; 2025 adults update),
// NIH Office of Dietary Supplements fact sheets, and sports-nutrition reviews on plant protein.

export const DIET = {
  id: 'vegan',
  label: 'Vegan',
  name: 'Plant-based nutrition specialist',
  blurb: 'All plants, no animal foods or honey, built around beans, soy, whole grains, nuts and greens, with a little extra protein.',

  macros: {
    // Plant-heavy days run higher in carbs and fiber. Protein sits a bit above a typical omnivore split
    // (20% vs ~15–18%) to cover lower digestibility and leucine in plant protein.
    default: { p: 20, c: 52, f: 28 },
    range: { p: [14, 35], c: [35, 65], f: [20, 40] },
  },

  perDay: {
    // RDA is 0.8 g/kg; plant protein is a little less digestible, so aim ~1.0 g/kg for everyone.
    // Active users / lifters should use the high-protein targets (1.6 g/kg) via their macro split.
    proteinMinGPerKg: 1.0,
    fiberMinG: 30,
  },

  foods: {
    allowGroups: null,
    allowIds: [],
    // Every animal group. Butter is dairy + animal_fat, so it's caught here too.
    denyGroups: ['red_meat', 'poultry', 'pork', 'fish', 'shellfish', 'eggs', 'dairy', 'animal_fat'],
    // Honey is grouped only as a sweetener, so it needs an explicit id. The rest are common animal-derived
    // ingredients chefs might add with a non-animal group (e.g. as a 'sauce'); harmless if they don't exist.
    denyIds: [
      'honey', 'fish_sauce', 'oyster_sauce', 'shrimp_paste', 'anchovy', 'anchovies', 'anchovy_paste',
      'worcestershire', 'worcestershire_sauce', 'gelatin', 'mayonnaise', 'mayo', 'ghee', 'lard', 'bacon_fat',
      'whey', 'protein_powder', 'bone_broth', 'beef_broth', 'chicken_broth', 'dashi', 'bonito_flakes',
      'caesar_dressing', 'ranch_dressing', 'parmesan', 'pesto',
    ],
    preferGroups: ['legume', 'soy', 'plant_protein', 'whole_grain', 'nut_seed', 'leafy_green', 'vegetable'],
    // Soft caps, grams per person per day: vegan doesn't mean junk-free; keep packaged foods and sugar modest.
    limitGroups: { processed: 300, sweetener: 40, refined_grain: 200 },
  },

  // No per-recipe macro gate: any plant-only recipe is fine; protein is balanced across the day.
  recipe: {},

  guidance: [
    'Put a protein food at every meal: tofu, tempeh, lentils, beans, edamame, seitan or peanut butter.',
    'Mix your proteins across the day (beans plus grains, soy plus nuts). Bigger portions help plant protein do the same job.',
    'Take vitamin B12 every day or eat B12-fortified foods (soy milk, cereal, nutritional yeast). Plants don\'t provide it.',
    'For iron, pair beans, lentils, tofu and greens with vitamin C (peppers, tomatoes, citrus). Keep tea and coffee away from meals.',
    'Pick calcium-set tofu and fortified soy milk, and eat leafy greens like kale and bok choy for calcium.',
    'Add a spoon of chia, ground flax or a handful of walnuts most days for omega-3.',
    'Use iodized salt when you salt food, and ask about vitamin D, especially in winter.',
    'Fiber jumps on a plant diet. Drink plenty of water and add beans gradually if your stomach needs time.',
  ],

  cautions: [
    'Pregnant or breastfeeding? Talk to your doctor or a dietitian first: B12, iodine, iron, DHA and choline matter even more for the baby.',
    'Planning a vegan diet for a child or teen, or an older adult? Check with a doctor or dietitian so growth and muscle needs are covered.',
    'If you have anemia, osteoporosis, kidney disease, a thyroid condition or an eating disorder history, check with your doctor before changing how you eat.',
    'Been vegan a while without B12? Ask your doctor for a blood test; low B12 can cause tiredness and nerve problems.',
    'Allergic to soy, peanuts or tree nuts? Tell the planner, since many vegan proteins use them.',
  ],

  plannerNotes: [
    'Rules: deny every animal group plus honey by id. denyIds also lists common animal-derived ids a chef might file under',
    '"sauce" (fish_sauce, oyster_sauce, worcestershire, gelatin, mayo, broths, whey) so they never slip through if added later.',
    'protein_powder is whey in lib/ingredients.js; if someone adds a pea/soy powder use a new id like pea_protein (plant_protein).',
    'Watch-list (allowed, but brand-dependent): curry_paste (some Thai brands, e.g. Maesri, contain shrimp paste; Thai Kitchen is vegan),',
    'granola and whole_wheat_bread/bagel/english_muffin (some contain honey or milk), dark_chocolate (check for milk fat).',
    'The shopping list could add a "check label: vegan" hint for these.',
    'Macros: 20/52/28 default with protein up to 35% for lifters. perDay.proteinMinGPerKg 1.0 reflects ~0.8 RDA plus a',
    'digestibility margin (DIAAS of most single plant foods is below animal protein). For training users the planner should',
    'favour soy, seitan, lentils and bigger portions rather than force a per-recipe protein floor, which would wipe out',
    'breakfast and snack coverage. Leucine: aim ~2.5 g per meal, roughly 30–40 g of mixed plant protein.',
    'No per-recipe macro gate. B12, iodine, vitamin D, calcium and omega-3 aren\'t tracked by the planner; they are covered',
    'by guidance text. If micronutrients are added later, iron target for vegans is ~1.8x the RDA and zinc up to 1.5x.',
    'Coverage (team-check with built-in + grill, mediterranean, plant; latin, asian, prep not yet in): 16 of 72 recipes,',
    'breakfast 5, lunch 9, dinner 7, snack 5. Built-ins give only apple-pb and hummus-veggies (snacks). Every meal clears 3,',
    'but breakfast and snack lean on the plant chef; latin and asian vegan recipes should add lunch/dinner variety.',
    'If breakfast stays under ~7, wanted: tofu scramble wrap, peanut-butter oat bowl with soy milk, black-bean breakfast taco.',
  ].join(' '),

  sources: [
    { title: 'Vegetarian Dietary Patterns for Adults: A Position Paper of the Academy of Nutrition and Dietetics (2025)', url: 'https://pubmed.ncbi.nlm.nih.gov/39923894/' },
    { title: 'Position of the Academy of Nutrition and Dietetics: Vegetarian Diets (Melina, Craig, Levin, 2016)', url: 'https://pubmed.ncbi.nlm.nih.gov/27886704/' },
    { title: 'NIH ODS: Vitamin B12 fact sheet for health professionals', url: 'https://ods.od.nih.gov/factsheets/VitaminB12-HealthProfessional/' },
    { title: 'NIH ODS: Iron fact sheet for health professionals (vegetarian intake 1.8x RDA)', url: 'https://ods.od.nih.gov/factsheets/Iron-HealthProfessional/' },
    { title: 'NIH ODS: Zinc fact sheet for health professionals', url: 'https://ods.od.nih.gov/factsheets/Zinc-HealthProfessional/' },
    { title: 'NIH ODS: Calcium fact sheet for health professionals', url: 'https://ods.od.nih.gov/factsheets/Calcium-HealthProfessional/' },
    { title: 'NIH ODS: Iodine fact sheet for health professionals', url: 'https://ods.od.nih.gov/factsheets/Iodine-HealthProfessional/' },
    { title: 'NIH ODS: Omega-3 fatty acids fact sheet for health professionals', url: 'https://ods.od.nih.gov/factsheets/Omega3FattyAcids-HealthProfessional/' },
    { title: 'NIH ODS: Vitamin D fact sheet for health professionals', url: 'https://ods.od.nih.gov/factsheets/VitaminD-HealthProfessional/' },
    { title: 'Going (Green) for Gold: protein nutrition considerations for plant-based athletes (University of Birmingham summary)', url: 'https://birmingham.ac.uk/news/2022/going-green-for-gold-protein-nutrition-considerations-for-plant-based-athletes' },
    { title: 'GSSI Sports Science Exchange: alternative forms of dietary protein for recovery', url: 'https://www.gssiweb.org/en/sports-science-exchange/article/alternative-forms-of-dietary-protein-for-recovery-traditions-challenges-and-opportunities' },
    { title: 'Morton et al. 2018, protein supplementation and resistance training gains (meta-analysis, ~1.6 g/kg)', url: 'https://bjsm.bmj.com/content/52/6/376' },
    { title: 'Leucine content of plant vs animal proteins (Gorissen et al., Amino Acids 2018)', url: 'https://doi.org/10.1007/s00726-018-2640-5' },
  ],
};

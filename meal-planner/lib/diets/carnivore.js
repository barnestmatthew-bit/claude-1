// Carnivore (animal foods only) diet rules for the planner. See docs/team/BRIEF.md for the schema.

export const DIET = {
  id: 'carnivore',
  label: 'Carnivore',
  name: 'Carnivore nutrition specialist',
  blurb: 'Meat, fish, eggs and a little dairy, seasoned with salt. No plants, so almost no carbs and no fiber.',

  macros: {
    // Survey and case data put typical carnivore eaters at roughly 30–40% of calories from protein,
    // 60–70% from fat and near-zero carbs. 2% leaves room for eggs, cheese and cured meats.
    default: { p: 35, c: 2, f: 63 },
    range: { p: [25, 50], c: [0, 5], f: [50, 75] },
  },

  perDay: {
    netCarbsMaxG: 20,       // comes almost entirely from eggs, dairy and cured meats
    proteinMinGPerKg: 1.2,  // easy to reach on this diet; the floor keeps fatty-cut days from going too lean
    // no fiberMinG: animal foods contain none, so a fiber target would be one nobody can meet
  },

  foods: {
    // Every ingredient must be only in these groups. 'processed' is allowed so bacon, deli meat and jerky
    // that are also tagged as meat can pass. A processed item with any plant group (bread, almond milk)
    // still fails, because that group is not on the list.
    allowGroups: ['red_meat', 'poultry', 'pork', 'fish', 'shellfish', 'eggs', 'dairy', 'animal_fat', 'seasoning', 'processed'],
    // Checked exceptions. Broth is meat plus 'sauce'. Black pepper is the one spice most carnivore eaters keep.
    // Ids that don't exist yet are harmless here; they cover what chefs are likely to add.
    allowIds: ['chicken_broth', 'beef_broth', 'bone_broth', 'black_pepper'],
    denyGroups: [],
    // Whey powder is usually sweetened and flavored, and isn't a whole food.
    denyIds: ['protein_powder'],
    preferGroups: ['red_meat', 'fish', 'eggs'],
    limitGroups: {
      dairy: 250,      // milk and soft cheeses carry lactose; keeps the day near zero carb
      processed: 120,  // bacon, deli meat, jerky: salty, often sugar-cured
    },
  },

  recipe: { maxNetCarbsG: 6, maxCarbPct: 8, minProteinPct: 20 },

  guidance: [
    'Build each meal around meat, fish or eggs. Fattier cuts (chuck, thighs, salmon) keep you full longer than very lean ones.',
    'Salt your food well and drink water. The first two weeks can bring headaches, tiredness or cramps as your body sheds water and salt.',
    'Eat beef or chicken liver about once a week. It is one of the few animal foods with vitamin C, plus folate and vitamin A.',
    'Oily fish like salmon and sardines twice a week add omega-3 fats and vitamin D.',
    'Expect bathroom habits to change with no fiber. Some people get constipated, some get loose stools while they adjust.',
    'Keep bacon, deli meat and jerky as extras, not the base. Check jerky labels for sugar.',
    'Ask your doctor for a cholesterol test before you start and again after about three months.',
  ],

  cautions: [
    'Talk to your doctor first if you take insulin, sulfonylureas, SGLT-2 inhibitors or blood-pressure medicine. Cutting carbs this far can drop blood sugar or blood pressure quickly, and doses may need changing.',
    'LDL cholesterol often rises a lot on this diet. If you have heart disease, high LDL or a family history of either, check with your doctor before trying it.',
    'Not suitable without medical advice if you have kidney disease, gout, a history of kidney stones, liver or pancreas problems, or an eating disorder.',
    'Not recommended during pregnancy or breastfeeding, or for children and teens, because of gaps in vitamin C, folate, fiber and some minerals.',
    'Long-term safety has not been studied. Most of what we know comes from self-reported surveys and short studies.',
  ],

  plannerNotes:
    'Why: there are no position stands endorsing carnivore; the rules follow what its eaters actually do (Lennerz 2021 survey, n=2029, ' +
    'mostly beef, eggs, dairy; median carbs well under 20 g/day) and the gaps reviews flag (vitamin C, folate, magnesium, calcium, ' +
    'iodine, fiber; LDL markedly raised, survey mean 172 mg/dL). ' +
    'Rules: allowGroups is strict (animal + seasoning + processed); allowIds lets broth and black pepper through. Recipe caps ' +
    '(≤ 6 g net carbs, ≤ 8% carb kcal, ≥ 20% protein kcal) drop milky or sugar-cured dishes and pure-fat snacks. ' +
    'Planner should: favor variety across beef, poultry, pork and fish; place a liver/organ recipe once a week when one exists; ' +
    'never apply fiber, fruit or vegetable penalties for this diet (nutrition.js should read perDay without fiberMinG and allowGroups); ' +
    'respect limitGroups.dairy and .processed as soft daily caps. Do not show the app\'s general "add vegetables" notes. ' +
    'Coverage (team-check, built-in + chef files at time of writing): 10 of 62 allowed (all from grill.js; none of the 41 built-ins pass): breakfast 3, lunch 6, dinner 5, snack 3. Breakfast is thin and a week will repeat. Wanted next: 2–3 more breakfasts (steak and eggs, sausage patties with eggs, smoked salmon scramble), a weekly beef or chicken liver dish (e.g. liver and onions without onion, chicken liver pâté with butter), a sardine or canned-fish lunch, a shrimp or white-fish dinner, and a jerky or hard-boiled-egg snack. Grill ingredients like bacon must keep a meat group alongside processed, or they will fail allowGroups.',

  sources: [
    { title: 'Lennerz BS et al. Behavioral characteristics and self-reported health status among 2029 adults consuming a "carnivore diet". Curr Dev Nutr 2021', url: 'https://pubmed.ncbi.nlm.nih.gov/34934897/' },
    { title: 'Carnivore diet scoping review: nutrient gaps and health outcomes. Nutrients 2026', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC12845189' },
    { title: 'Nutrient adequacy of carnivore meal plans compared with dietary reference intakes. Nutrients 2025', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC11722875/' },
    { title: 'Klement RJ, Matzat V. Blood parameters in people following a carnivore diet. Cureus 2025', url: 'https://pubmed.ncbi.nlm.nih.gov/40385902/' },
    { title: 'StatPearls: Ketogenic Diet (initiation symptoms, contraindication screening)', url: 'https://www.ncbi.nlm.nih.gov/books/NBK499830/' },
    { title: 'StatPearls: Low-Carbohydrate Diet (lipids, renal effects, SGLT-2 inhibitor caution)', url: 'https://www.ncbi.nlm.nih.gov/books/NBK537084/' },
    { title: 'Symptoms during initiation of a ketogenic diet: a scoping review. Front Nutr 2025', url: 'https://pubmed.ncbi.nlm.nih.gov/40206956/' },
    { title: 'Cleveland Clinic: The carnivore diet', url: 'https://health.clevelandclinic.org/the-carnivore-diet' },
  ],
};

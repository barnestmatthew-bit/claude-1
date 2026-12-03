// Ketogenic diet rules for the planner. See docs/team/BRIEF.md for the schema.
// Numbers come from the sources at the bottom; plannerNotes explains the choices.

export const DIET = {
  id: 'keto',
  label: 'Keto',
  name: 'Keto nutrition specialist',
  blurb: 'Very low carb, moderate protein and mostly fat, built on meat, fish, eggs, cheese, nuts and lots of green vegetables.',

  macros: {
    // Percent of calories. 5% carbs is about 25 g net carbs at 2,000 kcal.
    default: { p: 25, c: 5, f: 70 },
    range: { p: [20, 35], c: [2, 10], f: [55, 78] },
  },

  perDay: {
    netCarbsMaxG: 30,        // ketosis is usually reached under 20–50 g/day; 30 leaves room for vegetables
    fiberMinG: 20,           // reachable with leafy greens, broccoli, avocado, nuts and seeds
    proteinMinGPerKg: 1.2,   // keep lean mass; most keto protocols sit at 1.2–1.7 g/kg
  },

  foods: {
    allowGroups: null,
    // Sugar-free sweeteners count as 'sweetener' but have no net carbs. Allowed if a chef adds them.
    allowIds: ['erythritol', 'stevia', 'monk_fruit', 'allulose', 'monk_fruit_sweetener', 'sugar_free_sweetener'],
    denyGroups: ['refined_grain', 'whole_grain', 'starchy_veg', 'sweetener'],
    denyIds: ['banana', 'apple', 'granola', 'honey', 'maple_syrup', 'teriyaki', 'corn_frozen', 'rice_cakes', 'dark_chocolate'],
    preferGroups: ['leafy_green', 'vegetable', 'fish', 'oil', 'nut_seed', 'eggs'],
    limitGroups: {
      processed: 100,        // bacon, sausage, deli meat: fine sometimes, not every meal
      animal_fat: 40,        // butter, lard, tallow: use olive oil, avocado and nuts for most added fat
      dairy: 250,            // cheese is easy to overdo and crowds out vegetables
      fruit: 200,            // keto fruit here is avocado, lemon, lime, berries in small amounts
    },
  },

  // Per base serving. The planner scales portions, so carb % is what really travels with a recipe.
  recipe: { maxNetCarbsG: 12, maxCarbPct: 10, minFatPct: 40 },

  guidance: [
    'Keep net carbs (carbs minus fiber) to about 20–30 g a day. Your plan is built to stay under that.',
    'The first week can bring "keto flu": tiredness, headache, cramps. It usually passes in a few days.',
    'Salt your food, drink broth and plenty of water, and eat leafy greens and avocado for potassium and magnesium.',
    'Fill half your plate with low-carb vegetables. They bring fiber, vitamins and keep things moving.',
    'Choose olive oil, avocado, nuts, seeds and fish for most of your fat. Go easy on butter, bacon and cheese.',
    'Protein stays moderate: a palm-sized portion of meat, fish or eggs at each meal is about right.',
    'Watch sauces, dressings and "keto" snacks. Sugar and starch hide in labels.',
    'Many people find keto hard to keep up. That is fine: a gentler low-carb plan still helps.',
  ],

  cautions: [
    'If you take insulin or diabetes pills like sulfonylureas, talk to your doctor first. Doses often need to drop fast to avoid low blood sugar.',
    'If you take an SGLT2 inhibitor (such as Jardiance, Farxiga or Invokana), do not start keto without your doctor. The combination can cause dangerous ketoacidosis even with normal blood sugar.',
    'Not advised during pregnancy or breastfeeding unless your care team is guiding it.',
    'If you have kidney disease, a history of kidney stones, liver or pancreas disease, or a gallbladder problem, check with your doctor first.',
    'If you have high cholesterol, especially familial hypercholesterolemia, or heart disease, ask your doctor and get lipids rechecked after a few months.',
    'If you have or had an eating disorder, strict food rules can be risky. Please talk to your care team before starting.',
    'Blood pressure and diuretic medicines may need adjusting as keto lowers water weight and blood pressure.',
  ],

  plannerNotes:
    'Macros: 25/5/70 follows the classic "well-formulated" split (StatPearls gives 55–70% fat, 25–35% protein, 5–10% carb). ' +
    'Daily net-carb cap 30 g is the real limit; ketosis studies use 20–50 g/day. Per recipe I allow up to 12 g net carbs and 10% of calories ' +
    'from net carbs (same as the chefs\' working rule) so the library is wide enough, and the planner must sum the day and keep it under ' +
    'perDay.netCarbsMaxG (penalize smoothly above it, do not hard-fail). A day of all 10% recipes at 2,600 kcal is 65 g, so prefer lower-carb ' +
    'picks for larger people. minFatPct 40 keeps very lean dishes (plain chicken breast with veg) out but lets high-protein keto and grill dishes in; the macro target (70% fat) and the planner pairing them with fattier meals do the rest. ' +
    'Fruit is NOT denied as a group because avocado, lemon, lime and coconut milk are tagged fruit; high-sugar fruits are in denyIds and the ' +
    'per-recipe carb rule catches the rest. Legumes are not denied: tofu and peanut butter can fit in small amounts, and the carb rule catches beans. ' +
    'Sweetener is denied as a group; allowIds lists likely ids for non-nutritive sweeteners if chefs add them (verify they really carry ~0 net carbs; ' +
    'sugar alcohols other than erythritol should count half their carbs). Fiber: the general nutrition penalty should use perDay.fiberMinG (20 g) ' +
    'and never penalize keto days for low fruit or whole grains. Electrolytes cannot be planned from our data; guidance covers them. ' +
    'Coverage (checker with grill, mediterranean, plant chef files; latin, asian, prep not yet written): 14 of 72 recipes allowed, ' +
    'breakfast 4, lunch 8, dinner 7, snack 5. Only hard-boiled-eggs comes from the built-in 41; most of the rest are grill dishes, so the week ' +
    'leans heavily on red meat, bacon and butter. Breakfast is thin (4, mostly eggs and bacon) and vegetables are scarce. Wanted: vegetable-forward ' +
    'egg breakfasts (frittata, shakshuka-style eggs), a non-egg breakfast (chia pudding with coconut milk, Greek-yogurt-free), more fish and ' +
    'chicken-thigh dinners with leafy greens, olive-oil-based salads for lunch, and snacks like tuna-stuffed avocado or cucumber with nut butter.',

  sources: [
    { title: 'StatPearls: Ketogenic Diet (NCBI Bookshelf)', url: 'https://www.ncbi.nlm.nih.gov/books/NBK499830/' },
    { title: 'StatPearls: Low-Carbohydrate Diet (NCBI Bookshelf)', url: 'https://www.ncbi.nlm.nih.gov/books/NBK537084/' },
    { title: 'Harvard T.H. Chan School of Public Health, The Nutrition Source: Diet Review: Ketogenic Diet for Weight Loss', url: 'https://nutritionsource.hsph.harvard.edu/healthy-weight/diet-reviews/ketogenic-diet' },
    { title: 'National Lipid Association scientific statement on low- and very-low-carbohydrate diets (J Clin Lipidol 2019)', url: 'https://pubmed.ncbi.nlm.nih.gov/31611148/' },
    { title: 'FDA Drug Safety Communication: SGLT2 inhibitor labels warn about ketoacidosis', url: 'https://www.fda.gov/drugs/drug-safety-and-availability/fda-revises-labels-sglt2-inhibitors-diabetes-include-warnings-about-too-much-acid-blood-and-serious' },
    { title: 'Euglycemic DKA with an SGLT2 inhibitor and a very low-carbohydrate diet: case report (PMC)', url: 'https://www.ncbi.nlm.nih.gov/pmc/articles/PMC7219989/' },
    { title: 'Symptoms during initiation of a ketogenic diet: a scoping review (Front Nutr 2025)', url: 'https://pubmed.ncbi.nlm.nih.gov/40206956/' },
    { title: 'American Diabetes Association, Standards of Care in Diabetes 2025: Glycemic goals and hypoglycemia', url: 'https://pubmed.ncbi.nlm.nih.gov/39651981/' },
    { title: 'Cleveland Clinic: Keto flu', url: 'https://health.clevelandclinic.org/keto-flu' },
  ],
};

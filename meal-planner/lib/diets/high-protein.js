// High-protein eating for training, muscle gain, body recomposition and fat loss while keeping muscle.
// Numbers follow the ISSN protein position stand (Jäger 2017), the ACSM/AND/DC joint position (Thomas 2016),
// Morton 2018 and Schoenfeld & Aragon 2018. See plannerNotes for how the planner should use them.
export const DIET = {
  id: 'high-protein',
  label: 'High protein',
  name: 'Sports nutrition specialist',
  blurb: 'More protein, spread over the day, with enough carbs to train hard: for building muscle or losing fat while keeping it.',
  macros: {
    // Percent of calories. 30% protein at 2,200 kcal is 165 g, about 2.0 g/kg for an 80 kg person.
    default: { p: 30, c: 40, f: 30 },
    range: { p: [25, 40], c: [25, 55], f: [20, 35] },
  },
  perDay: {
    proteinMinGPerKg: 1.6,   // ISSN 1.4–2.0; Morton 2018 found gains level off near 1.6. Floor, not target.
    proteinMaxGPerKg: 3.1,   // upper end studied in lean people dieting hard (Helms 2014; ISSN). No benefit past it.
    fatMinPctKcal: 20,       // ACSM: going under ~20% of calories from fat is not advised
    fiberMinG: 25,
    proteinMealsMin: 3,      // at least 3 eating times with a real protein dose (see perMealProteinGPerKg)
    perMealProteinGPerKg: 0.4, // Schoenfeld & Aragon 2018: ~0.4 g/kg per meal over ≥ 4 meals; ISSN floor 0.25 g/kg
  },
  foods: {
    allowGroups: null,
    allowIds: [],
    denyGroups: [],          // nothing is off-limits; the recipe rule below does the filtering
    denyIds: [],
    preferGroups: ['poultry', 'fish', 'shellfish', 'eggs', 'dairy', 'soy', 'plant_protein', 'legume', 'vegetable', 'leafy_green'],
    limitGroups: { sweetener: 40, processed: 250 }, // soft caps (g/person/day): protein powder and bread count as processed
  },
  recipe: {
    minProteinPct: 25,       // per base serving: at least 25% of calories from protein
  },
  guidance: [
    'Aim for about 1.6–2.2 g of protein per kg of body weight a day (0.7–1.0 g per lb). Losing fat? The top of that range helps you keep muscle.',
    'Spread it out: 3–5 meals or snacks with 25–40 g of protein each beats one huge dinner.',
    'Make each protein dose count: meat, fish, eggs, dairy, whey and soy are rich in leucine, the amino acid that switches on muscle building. Plant eaters can reach it with a slightly bigger portion or by mixing beans, grains and soy.',
    'Eat a protein meal or shake within a couple of hours before or after training, and one before bed if that suits you.',
    'Carbs fuel hard sessions. Put rice, potatoes, oats or fruit in the meals around your workouts, and keep them on hard training days.',
    'Keep some fat in every day (at least 20% of calories) for hormones and vitamin absorption. Nuts, olive oil, eggs and fish make it easy.',
    'Protein fills you up, so you may feel less hungry. Drink plenty of water and keep eating vegetables for fiber.',
    'Food first. Protein powder is a handy, cheap top-up, not a must.',
  ],
  cautions: [
    'If you have kidney disease, or diabetes or high blood pressure that may affect your kidneys, talk to your doctor before eating more protein. Kidney guidelines (KDIGO 2024) advise about 0.8 g/kg and avoiding more than 1.3 g/kg for many people with CKD.',
    'In healthy kidneys, higher protein has not been shown to cause harm in studies of up to about a year, but long-term data are limited.',
    'Pregnant or breastfeeding, under 18, or with liver disease, gout or a history of an eating disorder? Check with your doctor or a registered dietitian first.',
    'If you take protein powders, look for third-party tested products (for example NSF Certified for Sport). Supplements are not checked by the FDA before sale.',
  ],
  plannerNotes:
    'Why: ISSN (Jäger 2017) gives 1.4–2.0 g/kg/day for most exercising people and 2.3–3.1 g/kg (of lean mass) during calorie restriction; '
    + 'Morton 2018 shows gains level off around 1.6 g/kg (upper CI ~2.2). So perDay.proteinMinGPerKg = 1.6 is a floor, not a goal. '
    + 'The 30/40/30 default lands near 2 g/kg for typical users; on an aggressive cut (low kcal) the same 30% may fall below 1.6 g/kg: '
    + 'when the user has a body weight, compute protein grams as max(pct-based, 1.6 g/kg) and take the extra from carbs first, never fat below 20% kcal. '
    + 'Cap protein near 3.1 g/kg; past that, raise carbs instead. '
    + 'Distribution: aim for ≥ 0.4 g/kg (about 25–40 g) in at least 3 meals; prefer adding a protein snack over making dinner huge. '
    + 'The only recipe rule is minProteinPct 25 per base serving; that drops low-protein snacks (apple-pb, hummus-veggies) and toast/salad dishes below 25%. '
    + 'Nothing is denied by group, so this diet can be combined with exclusions (e.g. vegetarian) without emptying the library; with vegetarian, soy/legume/dairy recipes carry it. '
    + 'Strict · fitness mode: this diet sets the targets (macro split and g/kg floor) and the recipe pool; strict mode decides how hard the planner chases them. '
    + 'They pair well and the app may suggest strict mode when this diet is picked, but must not force it. In strict mode keep the asymmetry: under-shooting protein costs more than going over. '
    + 'Do not let strict mode push fat under 20% of kcal to close a protein gap; scale portions or add a protein snack instead. '
    + 'Without strict mode the diet still filters recipes and starts from its split, and variety/cost keep their normal weight. '
    + 'Carbs around training are guidance only (the planner does not know workout times). perDay.proteinMaxGPerKg, fatMinPctKcal, proteinMealsMin and perMealProteinGPerKg are extra fields the integrator may use for warnings/penalties. '
    + 'Library review (round two, lib/recipes.js with all chefs: 131 recipes): this diet allows 96; breakfast 23, lunch 57, dinner 55, snack 17. '
    + 'Median protein density of allowed recipes is about 8 g per 100 kcal at every meal. '
    + 'Best per calorie: breakfast turkey-egg-bake-squares, turkey-spinach-breakfast-patties, skillet-salmon-cakes (about 10–11 g/100 kcal); '
    + 'lunch/dinner brown-butter-shrimp-skewers (13), tuna-salad-sandwich (13), butter-basted-chicken-thighs and tilapia-white-beans-tomato-skillet (11); '
    + 'snack lemon-chicken-salad-lettuce-cups (17), smoky-tuna-white-bean-cucumber-bites (13), protein-shake and cottage-cheese-jammy-egg-bowl (11). '
    + 'Best per dollar: breakfast diner-pork-patties-eggs (~25 g/$), protein-oats and chicken-cheddar-omelet (~24 g/$); '
    + 'lunch/dinner butter-basted-chicken-thighs (~30 g/$, 43 g for $1.43), oven-pulled-pork (~29 g/$), lemon-tuna-potato-cakes (~22 g/$), chicken-black-bean-enchilada-skillet (~21 g/$); '
    + 'snack lemon-chicken-salad-lettuce-cups and cottage-cheese-egg-muffins (~20 g/$), hard-boiled-eggs (~19 g/$). '
    + 'Ingredients: shrimp, tuna, tilapia, egg whites and chicken breast lead per calorie; lentils, chicken breast/thighs, pork shoulder and canned tuna lead per dollar (see lib/protein.js PROTEIN_SOURCES). '
    + 'When budget is tight, nudge toward chicken thighs, pork, eggs, canned fish and lentils; shrimp and steak are the priciest protein. '
    + 'Gap: high protein + vegan is thin (breakfast 3, lunch 6, dinner 3, snack 2: tofu, tempeh, edamame dishes). Many legume dishes fall under 25% (dal, chana masala, rajma, mujadara); '
    + 'the plant chef could lift them with tofu, tempeh, edamame or seitan, or a 22% floor could be used when the user also excludes animal foods. '
    + 'When a day ends short on protein, show proteinTopUps(gap, diet) from lib/protein.js (whole foods first, diet-aware). '
    + 'Data note for the integrator: beef_liver, cauliflower and tahini are used by recipes but missing from lib/ingredients.js. '
    + 'CKD: if the app ever learns a user has kidney disease, do not offer this diet; KDIGO 2024 advises 0.8 g/kg and avoiding > 1.3 g/kg.',
  sources: [
    { title: 'Jäger R et al. International Society of Sports Nutrition Position Stand: protein and exercise. JISSN 2017;14:20', url: 'https://jissn.biomedcentral.com/articles/10.1186/s12970-017-0177-8' },
    { title: 'Thomas DT, Erdman KA, Burke LM. ACSM / Academy of Nutrition and Dietetics / Dietitians of Canada joint position: Nutrition and Athletic Performance. Med Sci Sports Exerc 2016;48(3):543–568', url: 'https://pubmed.ncbi.nlm.nih.gov/26891166/' },
    { title: 'Morton RW et al. A systematic review, meta-analysis and meta-regression of the effect of protein supplementation on resistance training-induced gains in muscle mass and strength. Br J Sports Med 2018;52:376–384', url: 'https://pubmed.ncbi.nlm.nih.gov/28698222/' },
    { title: 'Schoenfeld BJ, Aragon AA. How much protein can the body use in a single meal for muscle-building? Implications for daily protein distribution. JISSN 2018;15:10', url: 'https://pubmed.ncbi.nlm.nih.gov/29497353/' },
    { title: 'Helms ER et al. A systematic review of dietary protein during caloric restriction in resistance trained lean athletes: a case for higher intakes. Int J Sport Nutr Exerc Metab 2014;24(2):127–138', url: 'https://pubmed.ncbi.nlm.nih.gov/24092765/' },
    { title: 'Devries MC et al. Changes in kidney function do not differ between healthy adults consuming higher- compared with lower- or normal-protein diets: a systematic review and meta-analysis. J Nutr 2018;148(11):1760–1775', url: 'https://pubmed.ncbi.nlm.nih.gov/30383278/' },
    { title: 'KDIGO 2024 Clinical Practice Guideline for the Evaluation and Management of Chronic Kidney Disease', url: 'https://kdigo.org/wp-content/uploads/2024/03/KDIGO-2024-CKD-Guideline.pdf' },
  ],
};

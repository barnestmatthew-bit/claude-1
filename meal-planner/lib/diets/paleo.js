// Paleo diet rules for the planner. See docs/team/BRIEF.md for the schema.
export const DIET = {
  id: 'paleo',
  label: 'Paleo',
  name: 'Paleo nutrition specialist',
  blurb: 'Meat, fish, eggs, vegetables, fruit, nuts and potatoes, with no grains, beans, dairy or added sugar beyond a little honey or maple.',
  macros: {
    // Matches the trial version of paleo (Mellberg 2014, Jönsson 2009): about 30% protein, 30% carbs, 40% fat.
    default: { p: 30, c: 30, f: 40 },
    range: { p: [20, 40], c: [15, 45], f: [25, 55] },
  },
  perDay: {
    fiberMinG: 25,          // reachable from vegetables, fruit, potatoes, nuts and seeds without grains or beans
    proteinMinGPerKg: 1.0,
  },
  foods: {
    allowGroups: null,
    // Allowed even though their groups would block them:
    // butter/ghee (dairy but almost no milk protein or lactose; most modern paleo guides accept them),
    // honey and maple syrup (the paleo sweeteners, kept small by limitGroups.sweetener),
    // dark chocolate (common paleo treat in small amounts), unsweetened almond milk (a nut drink, the usual milk swap),
    // coconut aminos (the paleo stand-in for soy sauce).
    allowIds: ['butter', 'ghee', 'honey', 'maple_syrup', 'dark_chocolate', 'almond_milk', 'coconut_aminos'],
    denyGroups: ['whole_grain', 'refined_grain', 'legume', 'soy', 'dairy', 'sweetener', 'processed'],
    // Corn is a grain; peanuts are a legume even when a file only tags them as nuts.
    denyIds: ['corn_frozen', 'corn', 'sweet_corn', 'cornstarch', 'peanuts', 'peanut_butter', 'peanut_oil', 'edamame'],
    preferGroups: ['vegetable', 'leafy_green', 'fish', 'fruit', 'starchy_veg'],
    limitGroups: { sweetener: 30, red_meat: 200, nut_seed: 60 },
  },
  recipe: {},
  guidance: [
    'Build each plate around a protein, plenty of vegetables, and a fruit or potato for carbs.',
    'Potatoes and sweet potatoes are in. They keep you full and stand in for rice and bread.',
    'Without dairy, calcium takes some planning: canned salmon or sardines with the bones, kale, bok choy, broccoli, almonds, or a fortified almond milk.',
    'Fiber comes from vegetables, fruit, nuts and seeds now, not grains or beans. Aim for vegetables at most meals.',
    'Use iodized salt when you cook. Dairy and bread are big iodine sources, and paleo drops both.',
    'Honey, maple and dark chocolate are fine as small treats, not daily staples.',
    'Choose fresh meat over bacon, sausage and deli meat; processed meats are kept out of your plan.',
    'Olive and avocado oil are easy everyday choices. Butter and ghee are fine too.',
  ],
  cautions: [
    'If you have osteoporosis or low bone density, or are pregnant or breastfeeding, talk to your doctor or a dietitian about calcium, vitamin D and iodine first.',
    'If you have kidney disease, check with your doctor before eating this much protein.',
    'If you take medicine for diabetes or blood pressure, check in with your doctor, since cutting refined carbs can lower both.',
    'If you have high LDL cholesterol or heart disease, ask your doctor how much red meat and butter suits you.',
    'Strict food rules are not a good fit for anyone with a history of disordered eating.',
  ],
  plannerNotes: [
    'Rules: deny grains, legumes, soy, dairy, all sweeteners and processed foods by group, then let back in butter, ghee, honey, maple syrup, dark chocolate, unsweetened almond milk and coconut aminos by id (allowIds beats the groups). Corn and peanuts are denied by id because their groups may not say grain or legume.',
    'Potatoes and white potatoes are allowed (starchy_veg). Early Cordain-style paleo excluded them, but most current paleo guides accept them, and the planner needs a cheap carb when grains are gone.',
    'Processed meats (bacon, sausage, deli meat) stay out because the processed group is denied. That also blocks protein powder. If the team wants to allow sugar-free bacon, add its id to allowIds; I would not, since IARC classes processed meat as carcinogenic.',
    'Seed oils are NOT banned. Paleo social media dislikes them, but Cordain\'s original diet allowed canola and walnut oil, and current reviews find linoleic-acid-rich oils neutral to helpful for heart health. Olive oil is the default fat in recipes anyway.',
    'Macros: default 30/30/40 matches the trials (Mellberg 2014). Range lets users go lower carb (15%) or more carb for training (45%).',
    'Soft caps per person per day: sweeteners 30 g, red meat 200 g raw (prefers fish and poultry for variety and heart health), nuts and seeds 60 g (they are dense; cost and calories add up fast).',
    'Nutrient watch for nutritionPenalty/dayNotes: calcium (no dairy), iodine (no dairy or bread; use iodized salt), fiber. Prefer leafy greens, fish and fruit. No per-recipe macro rules.',
    'Coverage (team-check, 2026-12-03, all 6 chef files): 20 of 101 recipes; breakfast 4, lunch 12, dinner 14, snack 2. Snacks are the gap (only hard-boiled eggs and chile-lime jicama with pepitas). Wanted: 2 to 4 paleo snacks such as apple or banana with almond butter, a trail mix of almonds, coconut flakes and dried fruit, smoked salmon cucumber bites, or a berry and coconut milk chia pudding. Breakfast is thin too (4, all hot, cooked dishes): a no-cook option like a fruit, nut and coconut bowl or make-ahead egg muffins without cheese would help. Most built-in recipes fail only on bread, rice, tortillas or cheese, so dairy-free and grain-free variants of the egg scramble or burrito bowl (with potatoes or cauliflower rice) would add coverage cheaply.',
  ].join(' '),
  sources: [
    { title: 'Manheimer et al. 2015, Paleolithic nutrition for metabolic syndrome: systematic review and meta-analysis (Am J Clin Nutr)', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4588744' },
    { title: 'Mellberg et al. 2014, Long-term effects of a Palaeolithic-type diet in obese postmenopausal women: a 2-year randomized trial (Eur J Clin Nutr)', url: 'https://pubmed.ncbi.nlm.nih.gov/24473459/' },
    { title: 'Manousou et al. 2018, A Paleolithic-type diet results in iodine deficiency: a 2-year randomized trial in postmenopausal obese women (Eur J Clin Nutr)', url: 'https://link.springer.com/10.1038/ejcn.2017.134' },
    { title: 'Pitt 2016, Cutting through the Paleo hype: the evidence for the Palaeolithic diet (Aust Fam Physician)', url: 'https://pubmed.ncbi.nlm.nih.gov/27051985/' },
    { title: 'Harvard T.H. Chan School of Public Health, The Nutrition Source: Diet Review: Paleo Diet for Weight Loss', url: 'https://nutritionsource.hsph.harvard.edu/diet-review/paleo-diet/' },
    { title: 'Ghaedi et al. 2019, Effects of a Paleolithic diet on cardiovascular disease risk factors: systematic review and meta-analysis of RCTs (Adv Nutr)', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6628854' },
    { title: 'Perspective on the health effects of unsaturated fatty acids and commonly consumed plant oils high in unsaturated fat (2024 review, PubMed 39475012)', url: 'https://pubmed.ncbi.nlm.nih.gov/39475012/' },
    { title: 'Academy of Nutrition and Dietetics, Nutrition fact check: seed oils', url: 'https://www.eatrightpro.org/news-center/practice-trends/nutrition-fact-check-seed-oils' },
    { title: 'IARC Monographs Q&A on the carcinogenicity of the consumption of red meat and processed meat (WHO)', url: 'https://www.iarc.who.int/wp-content/uploads/2018/07/Monographs-QA_Vol114.pdf' },
  ],
};

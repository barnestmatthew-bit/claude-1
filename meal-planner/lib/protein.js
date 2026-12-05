// Protein sources and quick protein top-ups, written by the high-protein (sports nutrition) specialist.
//
// PROTEIN_SOURCES  whole-food protein sources from lib/ingredients.js, with protein per 100 kcal and per dollar
//                  computed from the database (USDA values, estimated pack prices), so they follow price edits.
// TOP_UPS          quick, no-cook additions the planner can suggest when a day falls short on protein.
// proteinTopUps(gapG, diet)  up to 3 top-ups that a DIET object (lib/diets) allows, best first.
//
// Why whole foods first: eggs, dairy, fish, meat, soy and pulses bring protein plus the vitamins, minerals and
// fiber a powder lacks, and whole eggs beat egg whites for muscle building at the same protein (van Vliet 2017).
// Animal and soy proteins carry the most leucine per gram; other plant proteins need slightly bigger servings or
// mixing (van Vliet 2015, Gorissen 2018). A dose of about 0.25–0.4 g/kg (20–40 g) per eating time works well
// (ISSN, Schoenfeld & Aragon 2018), so a top-up is sized to deliver roughly 10–30 g.
import { INGREDIENTS } from './ingredients.js';

const r1 = (x) => Math.round(x * 10) / 10;

/** Short notes per source; numbers are added from the database below. */
const SOURCE_NOTES = {
  chicken_breast: 'Leanest everyday meat; the meal-prep workhorse.',
  chicken_thigh: 'Nearly as much protein per dollar as anything here, and juicier than breast.',
  ground_turkey: 'Lean, quick, takes any seasoning.',
  pork_tenderloin: 'Lean as chicken breast and often cheaper per pound.',
  pork_shoulder: 'Cheap per gram of protein; fattier, best slow-cooked and batch-made.',
  ground_beef: 'Iron and B12 alongside the protein; 90% lean keeps fat in check.',
  sirloin: 'Lean steak cut; pricier per gram of protein.',
  chuck_roast: 'Slow-cook cut; good value for batch cooking.',
  tilapia: 'Very lean white fish; frozen fillets keep costs down.',
  shrimp: 'Highest protein per calorie in the list; pricier per gram.',
  tuna_can: 'Cheap, shelf-stable, near pure protein. Choose light tuna and keep it to a few cans a week (mercury).',
  canned_salmon: 'Shelf-stable, adds omega-3 fats; soft bones add calcium.',
  sardines_can: 'Omega-3s, calcium and vitamin D in one cheap can.',
  salmon: 'Omega-3 rich; more calories per gram of protein than white fish.',
  eggs: 'Cheap, complete and leucine-rich. Whole eggs, yolk included, are the better pick.',
  egg_whites: 'Pure protein for very low calories; best mixed with whole eggs.',
  greek_yogurt: 'One of the best protein-per-calorie foods; no cooking needed.',
  cottage_cheese: 'High in casein, a slow protein; a good evening snack.',
  mozzarella: 'Part-skim is the leanest common cheese.',
  milk: 'Cheap whey and casein in a glass; good after training.',
  tofu: 'Complete plant protein, very cheap per gram; safe to eat straight from the pack.',
  tempeh: 'Fermented soybean cake; firmer and higher in protein than tofu.',
  edamame: 'Whole soybeans: protein plus fiber. Microwave from frozen.',
  soy_milk: 'The plant milk closest to dairy milk in protein.',
  lentils: 'The best protein per dollar of any food here, with lots of fiber; pair with grains.',
  red_lentils: 'Cook in 15 minutes; great in soups and dal.',
  black_beans: 'Cheap protein and fiber; more carbs than protein, so pair with a denser source.',
  chickpeas: 'Cheap, filling, versatile; more carbs than protein.',
  cannellini_beans: 'Creamy white beans; same story as other beans.',
  pepitas: 'The highest-protein seed; calorie-dense, so a small handful.',
};

const WHOLE_FOOD = (id) => !(INGREDIENTS[id].groups || []).includes('processed');

/**
 * Whole-food protein sources, computed from lib/ingredients.js. Sorted by protein per 100 kcal.
 *   proteinPer100g, proteinPer100Kcal: grams; proteinPerDollar: grams per dollar at the database pack price.
 */
export const PROTEIN_SOURCES = Object.entries(SOURCE_NOTES)
  .filter(([id]) => INGREDIENTS[id])
  .map(([id, note]) => {
    const i = INGREDIENTS[id];
    return {
      id, name: i.name, groups: i.groups || [], note,
      proteinPer100g: i.p,
      proteinPer100Kcal: r1((i.p * 100) / Math.max(i.kcal, 1)),
      proteinPerDollar: r1((i.p * i.pkg.g) / 100 / i.pkg.price),
      wholeFood: WHOLE_FOOD(id),
    };
  })
  .sort((a, b) => b.proteinPer100Kcal - a.proteinPer100Kcal);

/** Quick, no-cook protein additions. `g` is the amount eaten (raw/as bought, like recipes). */
export const TOP_UPS = [
  { id: 'greek_yogurt', g: 170, label: 'a cup of plain Greek yogurt' },
  { id: 'cottage_cheese', g: 226, label: 'a cup of cottage cheese' },
  { id: 'tuna_can', g: 113, label: 'a can of tuna, drained' },
  { id: 'canned_salmon', g: 100, label: 'half a can of salmon' },
  { id: 'sardines_can', g: 92, label: 'a can of sardines' },
  { id: 'eggs', g: 100, label: 'two hard-boiled eggs (boil a batch ahead)' },
  { id: 'mozzarella', g: 56, label: 'two part-skim string cheeses' },
  { id: 'milk', g: 245, label: 'a glass of milk' },
  { id: 'tofu', g: 120, label: 'a third of a block of extra-firm tofu, cubed' },
  { id: 'edamame', g: 155, label: 'a cup of shelled edamame (3 minutes in the microwave)' },
  { id: 'soy_milk', g: 245, label: 'a glass of soy milk' },
  { id: 'chickpeas', g: 130, label: 'half a can of chickpeas, rinsed' },
  { id: 'pepitas', g: 30, label: 'a quarter cup of pumpkin seeds' },
  { id: 'turkey_deli', g: 85, label: '3 oz of sliced deli turkey' },
  { id: 'protein_powder', g: 30, label: 'a scoop of whey protein in water or milk' },
]
  .filter((t) => INGREDIENTS[t.id])
  .map((t) => {
    const i = INGREDIENTS[t.id], k = t.g / 100;
    return {
      ...t,
      proteinG: r1(i.p * k), kcal: Math.round(i.kcal * k), carbsG: r1(i.c * k), fatG: r1(i.f * k),
      fiberG: r1((i.fiber ?? 0) * k),
      cost: Math.round((i.pkg.price / i.pkg.g) * t.g * 100) / 100,
      wholeFood: WHOLE_FOOD(t.id),
    };
  });

/**
 * Whether a diet allows one top-up. Mirrors dietAllows in lib/planner.js: food rules (an id rule beats a group
 * rule), then the per-serving carb and protein rules. minFatPct is skipped on purpose: a top-up adds protein to a
 * day, and the day's fat is judged as a whole (otherwise keto would be refused tuna).
 */
export function topUpAllowed(t, diet) {
  if (!diet) return true;
  const F = diet.foods || {}, i = INGREDIENTS[t.id];
  const g = i?.groups || [];
  if (!i) return false;
  if (F.denyIds?.includes(t.id)) return false;
  if (!F.allowIds?.includes(t.id)) {
    if (F.denyGroups?.some((x) => g.includes(x))) return false;
    if (F.allowGroups && (!g.length || !g.every((x) => F.allowGroups.includes(x)))) return false;
  }
  const R = diet.recipe || {}, kcal = Math.max(t.kcal, 1);
  const net = Math.max(0, t.carbsG - t.fiberG); // fiber unknown for some older ingredients: errs on the strict side
  if (R.maxNetCarbsG != null && net > R.maxNetCarbsG) return false;
  if (R.maxCarbPct != null && (net * 400) / kcal > R.maxCarbPct) return false;
  if (R.minProteinPct != null && (t.proteinG * 400) / kcal < R.minProteinPct) return false;
  return true;
}

/**
 * Up to 3 top-ups that close a protein gap of `gapG` grams and fit `diet` (a DIET object or null). Best first:
 * whole foods before supplements, close to the gap without big overshoot, lean (protein per calorie), and from
 * different food groups so the three choices feel different. Empty for gaps under 5 g.
 * Each item: { id, g, label, proteinG, kcal, cost, wholeFood }.
 */
export function proteinTopUps(gapG, diet = null) {
  const gap = +gapG || 0;
  if (gap < 5) return [];
  const fits = TOP_UPS.filter((t) => topUpAllowed(t, diet));
  const prefer = diet?.foods?.preferGroups || [];
  const score = (t) => {
    const covers = Math.min(t.proteinG, gap) / gap;            // 0–1: how much of the gap it closes
    const over = Math.max(0, t.proteinG - gap) / Math.max(gap, 10); // overshoot, gently
    const lean = t.proteinG / Math.max(t.kcal, 1) * 10;        // ~0.3–2: grams per 10 kcal
    const liked = (INGREDIENTS[t.id].groups || []).some((x) => prefer.includes(x)) ? 0.15 : 0;
    return 2 * covers - 0.5 * over + 0.4 * lean + liked - (t.wholeFood ? 0 : 1.0) - 0.02 * t.cost;
  };
  // Greedy: each pick lowers the score of later picks that share a food group, so the three feel different.
  const out = [], used = new Set(), left = fits.map((t) => ({ t, s: score(t) }));
  while (out.length < 3 && left.length) {
    const val = ({ t, s }) => s - ((INGREDIENTS[t.id].groups || []).some((x) => used.has(x)) ? 0.8 : 0);
    left.sort((a, b) => val(b) - val(a));
    const { t } = left.shift();
    (INGREDIENTS[t.id].groups || []).forEach((x) => used.add(x));
    out.push({ id: t.id, g: t.g, label: t.label, proteinG: t.proteinG, kcal: t.kcal, cost: t.cost, wholeFood: t.wholeFood });
  }
  return out;
}

export const SOURCES = [
  { title: 'USDA FoodData Central (nutrient values behind lib/ingredients.js)', url: 'https://fdc.nal.usda.gov/' },
  { title: 'Jäger R et al. ISSN Position Stand: protein and exercise. JISSN 2017;14:20', url: 'https://jissn.biomedcentral.com/articles/10.1186/s12970-017-0177-8' },
  { title: 'Schoenfeld BJ, Aragon AA. How much protein can the body use in a single meal for muscle-building? JISSN 2018;15:10', url: 'https://pubmed.ncbi.nlm.nih.gov/29497353/' },
  { title: 'van Vliet S et al. The skeletal muscle anabolic response to plant- versus animal-based protein consumption. J Nutr 2015;145(9):1981–91', url: 'https://pubmed.ncbi.nlm.nih.gov/26224750/' },
  { title: 'Gorissen SHM et al. Protein content and amino acid composition of commercially available plant-based protein isolates. Amino Acids 2018;50(12):1685–95', url: 'https://pubmed.ncbi.nlm.nih.gov/30167963/' },
  { title: 'van Vliet S et al. Consumption of whole eggs promotes greater stimulation of postexercise muscle protein synthesis than consumption of isonitrogenous amounts of egg whites. Am J Clin Nutr 2017;106(6):1401–12', url: 'https://pubmed.ncbi.nlm.nih.gov/28978542/' },
  { title: 'Phillips SM. Current concepts and unresolved questions in dietary protein requirements and supplements in adults. Front Nutr 2017;4:13', url: 'https://pubmed.ncbi.nlm.nih.gov/28534027/' },
  { title: 'FDA/EPA. Advice about eating fish (choose light canned tuna; limits for mercury)', url: 'https://www.fda.gov/food/consumers/advice-about-eating-fish' },
];

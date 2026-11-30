// Text → grocery amounts. Used by the offline recipe parser and receipt scanner.
//
// Turns "1 ½ cups rolled oats" into { id: 'oats', grams: 120 } using unit tables,
// per-ingredient cup weights (USDA/King Arthur reference weights), and a
// keyword matcher against the ingredient database.

import { INGREDIENTS } from './ingredients.js';

// Grams in one US cup, per ingredient. Tablespoon = cup/16, teaspoon = cup/48.
export const CUP_G = {
  oats: 80, white_rice: 185, brown_rice: 190, quinoa: 170, pasta: 100, lentils: 192, granola: 120,
  milk: 245, almond_milk: 240, greek_yogurt: 245, cottage_cheese: 226, egg_whites: 243,
  cheddar: 113, mozzarella: 113, feta: 150, parmesan: 100, butter: 227,
  spinach: 30, romaine: 47, broccoli: 90, berries: 140, blueberries: 148, cherry_tomato: 149, tomato: 180,
  black_beans: 172, chickpeas: 164, corn_frozen: 145, frozen_veg: 130, mushrooms: 70, onion: 160, red_onion: 160,
  bell_pepper: 150, carrot: 128, zucchini: 124, green_beans: 110, cucumber: 120, cilantro: 16, avocado: 150,
  honey: 340, maple_syrup: 315, olive_oil: 216, peanut_butter: 258, soy_sauce: 255, teriyaki: 270,
  salsa: 260, marinara: 250, pesto: 250, hummus: 246, coconut_milk: 240, chicken_broth: 240, diced_tomatoes: 240,
  chia_seeds: 160, almonds: 143, protein_powder: 120, sweet_potato: 133, potato: 150, shrimp: 145,
  chicken_breast: 140, chicken_thigh: 140, ground_turkey: 225, ground_beef: 225, tofu: 250, tuna_can: 160,
  dark_chocolate: 170, curry_paste: 250, taco_seasoning: 100,
};

// Extra words people use for database items (matched as whole words).
const ALIASES = {
  chicken_breast: ['chicken breast', 'chicken breasts', 'chicken'],
  chicken_thigh: ['chicken thigh', 'chicken thighs', 'thighs'],
  ground_turkey: ['ground turkey', 'turkey mince'],
  ground_beef: ['ground beef', 'beef mince', 'minced beef', 'hamburger'],
  sirloin: ['steak', 'sirloin', 'ribeye', 'flank steak', 'skirt steak'],
  salmon: ['salmon'], shrimp: ['shrimp', 'prawns'], tilapia: ['tilapia', 'white fish', 'cod'],
  tuna_can: ['tuna'], pork_tenderloin: ['pork tenderloin', 'pork loin', 'pork'],
  turkey_deli: ['deli turkey', 'turkey slices', 'sliced turkey'],
  eggs: ['egg', 'eggs'], egg_whites: ['egg whites', 'egg white'],
  tofu: ['tofu'], black_beans: ['black beans'], chickpeas: ['chickpeas', 'garbanzo', 'garbanzo beans'],
  lentils: ['lentils'], protein_powder: ['protein powder', 'whey', 'scoop protein'],
  greek_yogurt: ['greek yogurt', 'yogurt', 'yoghurt'], cottage_cheese: ['cottage cheese'],
  milk: ['milk', 'whole milk', '2% milk'], almond_milk: ['almond milk'],
  cheddar: ['cheddar', 'shredded cheese', 'cheese'], mozzarella: ['mozzarella', 'mozz'],
  feta: ['feta'], parmesan: ['parmesan', 'parm', 'parmigiano'], butter: ['butter'],
  oats: ['oats', 'oatmeal', 'rolled oats'], white_rice: ['rice', 'white rice', 'jasmine rice', 'basmati rice'],
  brown_rice: ['brown rice'], quinoa: ['quinoa'],
  pasta: ['pasta', 'spaghetti', 'penne', 'rigatoni', 'noodles', 'linguine', 'fettuccine', 'macaroni', 'orzo'],
  whole_wheat_bread: ['bread', 'toast', 'sourdough'], tortillas: ['tortilla', 'tortillas', 'wrap', 'wraps'],
  corn_tortillas: ['corn tortillas', 'corn tortilla'], english_muffin: ['english muffin', 'english muffins'],
  bagel: ['bagel', 'bagels'], potato: ['potato', 'potatoes', 'russet'], sweet_potato: ['sweet potato', 'sweet potatoes'],
  granola: ['granola'], rice_cakes: ['rice cake', 'rice cakes'],
  banana: ['banana', 'bananas'], apple: ['apple', 'apples'], berries: ['berries', 'frozen berries', 'mixed berries', 'strawberries', 'raspberries'],
  blueberries: ['blueberries'], spinach: ['spinach'], romaine: ['romaine', 'lettuce'],
  broccoli: ['broccoli'], bell_pepper: ['bell pepper', 'bell peppers', 'peppers', 'red pepper', 'green pepper'],
  onion: ['onion', 'onions', 'yellow onion', 'white onion'], red_onion: ['red onion'],
  garlic: ['garlic', 'garlic cloves', 'clove garlic', 'cloves garlic'], tomato: ['tomato', 'tomatoes'],
  cherry_tomato: ['cherry tomatoes', 'grape tomatoes'], cucumber: ['cucumber', 'cucumbers'],
  carrot: ['carrot', 'carrots'], zucchini: ['zucchini'], green_beans: ['green beans'], asparagus: ['asparagus'],
  mushrooms: ['mushroom', 'mushrooms'], avocado: ['avocado', 'avocados'], lime: ['lime', 'limes', 'lime juice'],
  lemon: ['lemon', 'lemons', 'lemon juice'], cilantro: ['cilantro'], frozen_veg: ['stir fry vegetables', 'frozen vegetables', 'mixed vegetables'],
  corn_frozen: ['corn'], olive_oil: ['olive oil', 'oil', 'evoo', 'avocado oil', 'vegetable oil'],
  peanut_butter: ['peanut butter', 'pb'], almonds: ['almonds'], chia_seeds: ['chia', 'chia seeds'],
  honey: ['honey'], maple_syrup: ['maple syrup', 'maple'], soy_sauce: ['soy sauce', 'soy', 'tamari', 'coconut aminos'],
  salsa: ['salsa'], marinara: ['marinara', 'pasta sauce', 'tomato sauce'], pesto: ['pesto'],
  teriyaki: ['teriyaki'], hummus: ['hummus'], coconut_milk: ['coconut milk'], curry_paste: ['curry paste'],
  diced_tomatoes: ['diced tomatoes', 'canned tomatoes', 'crushed tomatoes'], chicken_broth: ['broth', 'stock', 'chicken broth', 'chicken stock'],
  taco_seasoning: ['taco seasoning'], dark_chocolate: ['dark chocolate', 'chocolate', 'chocolate chips'],
};

// Ingredients with no database entry that still show up a lot; macros per 100 g.
export const EXTRAS = {
  'salt and pepper': { kcal: 0, p: 0, c: 0, f: 0, aisle: 'Spices' },
  salt: { kcal: 0, p: 0, c: 0, f: 0, aisle: 'Spices' },
  pepper: { kcal: 0, p: 0, c: 0, f: 0, aisle: 'Spices' },
  'black pepper': { kcal: 0, p: 0, c: 0, f: 0, aisle: 'Spices' },
  paprika: { kcal: 0, p: 0, c: 0, f: 0, aisle: 'Spices' },
  'smoked paprika': { kcal: 0, p: 0, c: 0, f: 0, aisle: 'Spices' },
  'garlic powder': { kcal: 0, p: 0, c: 0, f: 0, aisle: 'Spices' },
  'onion powder': { kcal: 0, p: 0, c: 0, f: 0, aisle: 'Spices' },
  cumin: { kcal: 0, p: 0, c: 0, f: 0, aisle: 'Spices' },
  'chili powder': { kcal: 0, p: 0, c: 0, f: 0, aisle: 'Spices' },
  oregano: { kcal: 0, p: 0, c: 0, f: 0, aisle: 'Spices' },
  cinnamon: { kcal: 0, p: 0, c: 0, f: 0, aisle: 'Spices' },
  'italian seasoning': { kcal: 0, p: 0, c: 0, f: 0, aisle: 'Spices' },
  'red pepper flakes': { kcal: 0, p: 0, c: 0, f: 0, aisle: 'Spices' },
  sriracha: { kcal: 93, p: 1.9, c: 19.2, f: 0.9, aisle: 'International' },
  'hot sauce': { kcal: 11, p: 0.5, c: 1.8, f: 0.4, aisle: 'Oils & Condiments' },
  gochujang: { kcal: 220, p: 4, c: 44, f: 2, aisle: 'International' },
  'sesame oil': { kcal: 884, p: 0, c: 0, f: 100, aisle: 'International' },
  'rice vinegar': { kcal: 18, p: 0, c: 0, f: 0, aisle: 'International' },
  vinegar: { kcal: 18, p: 0, c: 0, f: 0, aisle: 'Oils & Condiments' },
  mayo: { kcal: 680, p: 1, c: 0.6, f: 75, aisle: 'Oils & Condiments' },
  mayonnaise: { kcal: 680, p: 1, c: 0.6, f: 75, aisle: 'Oils & Condiments' },
  mustard: { kcal: 60, p: 4, c: 5, f: 3, aisle: 'Oils & Condiments' },
  'dijon mustard': { kcal: 60, p: 4, c: 5, f: 3, aisle: 'Oils & Condiments' },
  ketchup: { kcal: 101, p: 1, c: 27, f: 0.1, aisle: 'Oils & Condiments' },
  'bbq sauce': { kcal: 172, p: 0.8, c: 41, f: 0.6, aisle: 'Oils & Condiments' },
  'brown sugar': { kcal: 380, p: 0, c: 98, f: 0, aisle: 'Baking' },
  sugar: { kcal: 387, p: 0, c: 100, f: 0, aisle: 'Baking' },
  flour: { kcal: 364, p: 10, c: 76, f: 1, aisle: 'Baking' },
  cornstarch: { kcal: 381, p: 0.3, c: 91, f: 0.1, aisle: 'Baking' },
  'cream cheese': { kcal: 342, p: 6, c: 4, f: 34, aisle: 'Dairy & Eggs' },
  'sour cream': { kcal: 198, p: 2.4, c: 4.6, f: 19, aisle: 'Dairy & Eggs' },
  'heavy cream': { kcal: 340, p: 2.8, c: 2.7, f: 36, aisle: 'Dairy & Eggs' },
  'ginger': { kcal: 80, p: 1.8, c: 18, f: 0.8, aisle: 'Produce' },
  'green onion': { kcal: 32, p: 1.8, c: 7.3, f: 0.2, aisle: 'Produce' },
  'scallions': { kcal: 32, p: 1.8, c: 7.3, f: 0.2, aisle: 'Produce' },
  'parsley': { kcal: 36, p: 3, c: 6, f: 0.8, aisle: 'Produce' },
  'basil': { kcal: 23, p: 3.2, c: 2.7, f: 0.6, aisle: 'Produce' },
  'bacon': { kcal: 541, p: 37, c: 1.4, f: 42, aisle: 'Meat & Seafood' },
  'sausage': { kcal: 301, p: 12, c: 2, f: 27, aisle: 'Meat & Seafood' },
  'vanilla': { kcal: 288, p: 0, c: 13, f: 0, aisle: 'Baking' },
  'baking powder': { kcal: 53, p: 0, c: 28, f: 0, aisle: 'Baking' },
  'cocoa powder': { kcal: 228, p: 20, c: 58, f: 14, aisle: 'Baking' },
};

const UNIT_ALIASES = {
  g: ['g', 'gram', 'grams', 'gr'], kg: ['kg', 'kilogram', 'kilograms'],
  oz: ['oz', 'ounce', 'ounces'], lb: ['lb', 'lbs', 'pound', 'pounds'],
  ml: ['ml', 'milliliter', 'milliliters'], l: ['l', 'liter', 'liters', 'litre', 'litres'],
  cup: ['cup', 'cups', 'c'], tbsp: ['tbsp', 'tbs', 'tbl', 'tablespoon', 'tablespoons', 'tbsps', 'T'],
  tsp: ['tsp', 'teaspoon', 'teaspoons', 'tsps', 't'], clove: ['clove', 'cloves'],
  can: ['can', 'cans', 'tin', 'tins'], slice: ['slice', 'slices'], stick: ['stick', 'sticks'],
  scoop: ['scoop', 'scoops'], handful: ['handful', 'handfuls'], pinch: ['pinch', 'pinches', 'dash', 'dashes', 'sprinkle'],
  piece: ['piece', 'pieces', 'whole', 'large', 'medium', 'small', 'fillet', 'fillets', 'breast', 'breasts', 'thigh', 'thighs', 'head', 'heads', 'bunch', 'package', 'pack', 'block', 'bag', 'jar'],
};
const UNIT_LOOKUP = new Map();
for (const [u, words] of Object.entries(UNIT_ALIASES)) for (const w of words) UNIT_LOOKUP.set(w, u);

const NUMBER_WORDS = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, half: 0.5, quarter: 0.25, couple: 2, few: 3,
};
const FRACTIONS = { '½': 0.5, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 0.25, '¾': 0.75, '⅛': 0.125, '⅕': 0.2 };

// Quantity at the start of a string: "1 1/2", "1½", "½", "1-2", "0.5", "two", "a half"
const QTY_RE = /^\s*((?:(?:a|one)\s+(?:half|quarter|third)(?:\s+of)?\b)|(?:half\s+(?:a|an)\b)|(?:three\s+quarters?(?:\s+of)?\b)|(?:\d+\s+\d+\/\d+)|(?:\d+\s*[½⅓⅔¼¾⅛⅕])|(?:\d+\/\d+)|(?:\d+(?:\.\d+)?\s*(?:-|–|to)\s*\d+(?:\.\d+)?)|(?:\d+(?:\.\d+)?)|[½⅓⅔¼¾⅛⅕]|(?:(?:a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|half|quarter|couple(?: of)?|few)\b(?:\s+(?:and\s+)?(?:a\s+)?half\b)?))/i;

export function parseQuantity(str) {
  const m = str.match(QTY_RE);
  if (!m) return null;
  const raw = m[1].toLowerCase().trim();
  let value;
  if (/^\d+\s+\d+\/\d+$/.test(raw)) { const [w, f] = raw.split(/\s+/); const [n, d] = f.split('/'); value = +w + n / d; }
  else if (/^\d+\s*[½⅓⅔¼¾⅛⅕]$/.test(raw)) value = parseInt(raw, 10) + FRACTIONS[raw.slice(-1)];
  else if (/^\d+\/\d+$/.test(raw)) { const [n, d] = raw.split('/'); value = n / d; }
  else if (/(-|–|to)/.test(raw) && /^\d/.test(raw)) { const [a, b] = raw.split(/\s*(?:-|–|to)\s*/); value = (+a + +b) / 2; }
  else if (/^\d/.test(raw)) value = parseFloat(raw);
  else if (FRACTIONS[raw]) value = FRACTIONS[raw];
  else if (/^(?:a|one)\s+(half|quarter|third)/.test(raw)) value = { half: 0.5, quarter: 0.25, third: 1 / 3 }[raw.split(/\s+/)[1]];
  else if (/^half\s+an?$/.test(raw)) value = 0.5;
  else if (/^three\s+quarter/.test(raw)) value = 0.75;
  else {
    const words = raw.replace(/ of$/, '').split(/\s+/);
    value = NUMBER_WORDS[words[0]] ?? 1;
    if (/half$/.test(raw) && words.length > 1) value += 0.5;
  }
  if (!isFinite(value) || value <= 0) return null;
  return { value, rest: str.slice(m[0].length) };
}

function tokens(s) {
  return s.toLowerCase().replace(/[^a-z0-9%\s]/g, ' ').split(/\s+/).filter(Boolean);
}

// Phrase index: longest alias wins ("brown rice" beats "rice", "sweet potato" beats "potato").
// Extras go first so equal-length ties ("pepper") resolve to the spice, not bell peppers.
const PHRASES = [];
for (const name of Object.keys(EXTRAS)) PHRASES.push({ id: null, extra: name, words: tokens(name) });
for (const [id, words] of Object.entries(ALIASES)) for (const w of words) PHRASES.push({ id, words: tokens(w) });
for (const [id, ing] of Object.entries(INGREDIENTS)) PHRASES.push({ id, words: tokens(ing.name.split(',')[0]) });
PHRASES.sort((a, b) => b.words.length - a.words.length);

/** Find the best-matching database ingredient (or known extra) in free text. */
export function matchIngredient(text) {
  const t = tokens(text);
  const same = (a, b) => a === b || a + 's' === b || b + 's' === a || a + 'es' === b || b + 'es' === a ||
    (a.endsWith('ies') && a.slice(0, -3) + 'y' === b) || (b.endsWith('ies') && b.slice(0, -3) + 'y' === a);
  for (const ph of PHRASES) {
    for (let i = 0; i + ph.words.length <= t.length; i++) {
      if (ph.words.every((w, k) => (ph.extra ? t[i + k] === w : same(t[i + k], w)))) return { id: ph.id, extra: ph.extra || null, at: i, len: ph.words.length };
    }
  }
  return null;
}

// Words allowed between an amount and the food ("2 large boneless chicken breasts").
const DESCRIPTORS = new Set('of the a an large small medium big fresh boneless skinless cooked uncooked raw frozen chopped diced minced shredded grated sliced extra firm lean whole dry dried canned crushed baby plain nonfat low fat sodium reduced unsweetened sweetened organic ripe heaping level packed some your my favorite good'.split(' '));
DESCRIPTORS.delete('my'); DESCRIPTORS.delete('favorite'); DESCRIPTORS.delete('good'); DESCRIPTORS.delete('your');

/** True when the food is named right after the amount, with only descriptive words in between. */
export function foodFollowsAmount(rest) {
  const m = matchIngredient(rest);
  if (!m) return false;
  return tokens(rest).slice(0, m.at).every((w) => DESCRIPTORS.has(w));
}

/**
 * Parse one ingredient phrase, e.g. "2 tbsp honey", "1 lb chicken thighs", "3 cloves garlic, minced".
 * Returns null if it doesn't look like an ingredient.
 */
export function parseIngredientPhrase(phrase) {
  let s = phrase.replace(/^[\s•\-*–·▪●◦✔✓☑️✅🔸🔹➡️👉]+/u, '').replace(/\([^)]*\)/g, ' ').trim();
  const q = parseQuantity(s);
  let qty = null;
  let unit = null;
  if (q) {
    qty = q.value;
    s = q.rest.trim();
    const m = s.match(/^([a-zA-Z]+)\.?\b/);
    if (m && UNIT_LOOKUP.has(m[1]) && !(m[1] === 'T' || m[1] === 't') ) { unit = UNIT_LOOKUP.get(m[1]); s = s.slice(m[0].length).trim(); }
    else if (m && (m[1] === 'T' || m[1] === 't')) { unit = m[1] === 'T' ? 'tbsp' : 'tsp'; s = s.slice(m[0].length).trim(); }
    else if (m && UNIT_LOOKUP.has(m[1].toLowerCase())) { unit = UNIT_LOOKUP.get(m[1].toLowerCase()); s = s.slice(m[0].length).trim(); }
    s = s.replace(/^of\s+/i, '');
  }
  const name = s.split(/,|\bfor\b|\bto taste\b|\bdivided\b|\bchopped\b|\bminced\b|\bdiced\b|\bsliced\b/i)[0].trim();
  const match = matchIngredient(s);
  if (!match) return qty != null && name && name.split(/\s+/).length <= 5 && /[a-z]/i.test(name) ? { qty, unit, name, id: null, extra: null } : null;
  return { qty, unit, name: name || s, id: match.id, extra: match.extra, cooked: /\bcooked\b/i.test(phrase) };
}

// Recipes often say "1 cup cooked rice"; the planner and the store sell it dry.
const COOKED = { white_rice: { cup: 158, dry: 0.35 }, brown_rice: { cup: 195, dry: 0.38 }, quinoa: { cup: 185, dry: 0.36 }, pasta: { cup: 140, dry: 0.42 }, lentils: { cup: 198, dry: 0.4 } };

/** Grams for a parsed amount of an ingredient. `guessed` is true when the amount was assumed. */
export function toGrams(parsed) {
  const c = parsed.cooked && COOKED[parsed.id];
  if (!c) return rawGrams(parsed);
  const volume = ['cup', 'tbsp', 'tsp', 'ml', 'l'].includes(parsed.unit);
  const r = rawGrams(parsed, volume ? c.cup : undefined);
  return { ...r, grams: r.grams * c.dry };
}

function rawGrams({ qty, unit, id, extra }, cupOverride) {
  const ing = id ? INGREDIENTS[id] : null;
  const cup = cupOverride || (id && CUP_G[id]) || (extra && /powder|paprika|cumin|oregano|cinnamon|seasoning|flakes|pepper|salt/.test(extra) ? 130 : 240);
  if (qty == null) {
    // No amount given: a typical single-recipe amount.
    if (extra && EXTRAS[extra]?.kcal === 0) return { grams: 2, guessed: true };
    if (ing?.each && ing.each >= 25) return { grams: ing.each, guessed: true };
    return { grams: ing ? Math.min(ing.pkg.g, 150) : 30, guessed: true };
  }
  switch (unit) {
    case 'g': return { grams: qty };
    case 'kg': return { grams: qty * 1000 };
    case 'oz': return { grams: qty * 28.35 };
    case 'lb': return { grams: qty * 453.6 };
    case 'ml': return { grams: qty * (cup / 240) };
    case 'l': return { grams: qty * 1000 * (cup / 240) };
    case 'cup': return { grams: qty * cup };
    case 'tbsp': return { grams: qty * (cup / 16) };
    case 'tsp': return { grams: qty * (cup / 48) };
    case 'pinch': return { grams: qty * 0.4 };
    case 'clove': return { grams: qty * 3 };
    case 'stick': return { grams: qty * 113 };
    case 'scoop': return { grams: qty * 30 };
    case 'handful': return { grams: qty * 30 };
    case 'slice': return { grams: qty * (id === 'whole_wheat_bread' ? 32 : id === 'cheddar' ? 21 : 20) };
    case 'can': return { grams: qty * (ing && /can/.test(ing.pkg.label) ? ing.pkg.g : 400) };
    default: // counted items: "2 chicken breasts", "3 eggs", "1 large onion"
      if (ing?.each) return { grams: qty * ing.each };
      if (id === 'chicken_breast') return { grams: qty * 225 };
      if (id === 'chicken_thigh') return { grams: qty * 110 };
      if (id === 'salmon' || id === 'tilapia') return { grams: qty * 150 };
      if (id === 'sirloin') return { grams: qty * 225 };
      if (id === 'tofu') return { grams: qty * 397 };
      if (ing && qty <= 3 && ing.pkg.g < 600) return { grams: qty * ing.pkg.g, guessed: true };
      if (ing) return { grams: qty * 100, guessed: true };
      return { grams: qty * 15, guessed: true };
  }
}

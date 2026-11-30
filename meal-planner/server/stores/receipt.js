// Receipt scanning: photo → OCR → price lines → suggested ingredient matches.
// Receipts use heavy abbreviations ("GV 2% MLK 1/2GAL"), so lines are expanded
// before matching, and you confirm each match in the app before it's saved.

import { matchIngredient } from '../../lib/units.js';
import { INGREDIENTS } from '../../lib/ingredients.js';
import { parseSize } from './pricing.js';

const ABBREV = {
  chkn: 'chicken', chk: 'chicken', chick: 'chicken', brst: 'breast', bnls: 'boneless', bnlss: 'boneless', sknls: 'skinless', b: '',
  thgh: 'thighs', thghs: 'thighs', grnd: 'ground', gr: 'ground', trky: 'turkey', tky: 'turkey', bf: 'beef', bef: 'beef', stk: 'steak', srln: 'sirloin',
  slmn: 'salmon', salm: 'salmon', shrmp: 'shrimp', tilap: 'tilapia', tna: 'tuna',
  mlk: 'milk', yog: 'yogurt', ygrt: 'yogurt', yogrt: 'yogurt', grk: 'greek', chs: 'cheese', chse: 'cheese', shrd: 'shredded', shred: 'shredded',
  ched: 'cheddar', chdr: 'cheddar', mozz: 'mozzarella', moz: 'mozzarella', parm: 'parmesan', cot: 'cottage', cttg: 'cottage', bttr: 'butter', btr: 'butter',
  egg: 'eggs', eggs: 'eggs', lg: 'large', xl: 'large', wht: 'white', whts: 'whites',
  bnna: 'banana', ban: 'banana', bana: 'banana', bananas: 'banana', appl: 'apple', strwb: 'strawberries', strawb: 'strawberries', blubry: 'blueberries', bluebry: 'blueberries', blueb: 'blueberries', berr: 'berries',
  tom: 'tomato', toms: 'tomatoes', tomat: 'tomato', pot: 'potato', pots: 'potatoes', potat: 'potato', swt: 'sweet', swtpot: 'sweet potato',
  brcli: 'broccoli', brocc: 'broccoli', broc: 'broccoli', spnch: 'spinach', spin: 'spinach', rom: 'romaine', avo: 'avocado', avoc: 'avocado', avcdo: 'avocado',
  onin: 'onion', onn: 'onion', ylw: 'yellow', yel: 'yellow', grlc: 'garlic', cuc: 'cucumber', cuke: 'cucumber', carr: 'carrots', crrt: 'carrots', zuc: 'zucchini', zucc: 'zucchini',
  mush: 'mushrooms', mshrm: 'mushrooms', pep: 'pepper', pepr: 'pepper', bel: 'bell', cil: 'cilantro', lmn: 'lemon', lme: 'lime',
  pb: 'peanut butter', pnut: 'peanut', pnt: 'peanut', evoo: 'olive oil', oo: 'olive oil', oliv: 'olive', hny: 'honey', mapl: 'maple', syr: 'syrup',
  rce: 'rice', jas: 'jasmine', jasm: 'jasmine', brn: 'brown', qnoa: 'quinoa', pst: 'pasta', spag: 'spaghetti', pen: 'penne', oat: 'oats', oatml: 'oatmeal',
  brd: 'bread', bred: 'bread', ww: 'whole wheat', tort: 'tortillas', torts: 'tortillas', flr: 'flour', crn: 'corn', eng: 'english', muff: 'muffin', mffn: 'muffin',
  alm: 'almond', almd: 'almond', almnd: 'almond', bns: 'beans', blk: 'black', chkpea: 'chickpeas', garb: 'garbanzo', lent: 'lentils',
  frz: 'frozen', frzn: 'frozen', veg: 'vegetables', vgtbl: 'vegetables', stirfry: 'stir fry', choc: 'chocolate', dk: 'dark', drk: 'dark',
  soy: 'soy', sce: 'sauce', sauc: 'sauce', marin: 'marinara', bro: 'broth', brth: 'broth', stck: 'stock', cocnt: 'coconut', hmms: 'hummus', hum: 'hummus',
  prot: 'protein', pwdr: 'powder', whey: 'whey', grnla: 'granola',
  // store-brand prefixes carry no meaning for matching
  gv: '', ks: '', kro: '', krg: '', kr: '', mm: '', hb: '', heb: '', tj: '', tjs: '', sig: '', gg: '', sel: '', org: '', o: '', nat: '',
};

const SKIP = /\b(sub ?total|total|tax|change|cash|visa|master ?card|amex|debit|credit|balance|savings?|you saved|coupon|discount|card|tend|due|points|items? sold|account|approved|auth|ref|member|reward|bottle dep|deposit|bag fee|thank|receipt|store|tel|phone|www|survey)\b/i;

export function expandLine(name) {
  return name.toLowerCase().replace(/[^a-z0-9%/. ]/g, ' ').split(/\s+/)
    .map((w) => (w in ABBREV ? ABBREV[w] : w)).filter(Boolean).join(' ');
}

/**
 * Parse OCR text from a receipt into priced lines with an ingredient suggestion.
 * Handles "ITEM NAME   3.49", "ITEM 3.49 F", and weighed items whose price is
 * on the next line ("1.23 lb @ 0.59 /lb   0.73").
 */
function makeLine(name, price) {
  // OCR often reads "OZ" as "0Z": "320Z" → "32 oz".
  const fixed = name.replace(/(\d)[0O]Z\b/gi, '$1 oz').replace(/(\d)(gal|oz|lb|ct)\b/gi, '$1 $2');
  const expanded = expandLine(fixed);
  const id = matchIngredient(expanded)?.id || null;
  const grams = parseSize(fixed.toLowerCase(), id && INGREDIENTS[id]?.each) || null;
  return { text: name, expanded, price, suggestion: id, grams };
}

export function parseReceipt(text) {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const out = [];
  let pendingName = null; // a name-only line, e.g. "BANANAS" above its weight line
  for (const line of lines) {
    const w = line.match(/(\d+(?:\.\d+)?)\s*lb\s*@\s*\$?(\d+(?:\.\d+)?)\s*\/?\s*lb/i);
    if (w) {
      if (pendingName) { out.push(makeLine(pendingName, +w[2])); pendingName = null; }
      if (out.length) Object.assign(out[out.length - 1], { perLb: +w[2], weightLb: +w[1] });
      continue;
    }
    const m = line.match(/^(.*?[a-z]{2}.*?)\s+\$?(\d{1,3}[.,]\d{2})(?:\s*-)?\s*[A-Z*]{0,3}\s*$/i);
    if (!m) {
      pendingName = /[a-z]{3}/i.test(line) && !SKIP.test(line) && line.length < 40 ? line : null;
      continue;
    }
    pendingName = null;
    if (SKIP.test(m[1])) continue;
    const name = m[1].replace(/^\d{4,}\s+/, '').replace(/\s+\d{6,}$/, '').trim(); // drop UPC / item numbers
    const price = +m[2].replace(',', '.');
    if (price <= 0 || price > 200 || name.length < 3) continue;
    out.push(makeLine(name, price));
  }
  // Weighed produce: store the per-pound price as a 1 lb "package".
  for (const l of out) if (l.perLb) { l.price = l.perLb; l.grams = 453.6; l.label = '1 lb'; }
  return out;
}

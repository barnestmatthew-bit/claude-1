// Built-in recipe parser: no AI, no internet, no API key.
//
// Pulls ingredient amounts out of the caption, on-screen text (OCR) and the
// spoken transcript with pattern matching, converts them to grams, and looks
// up nutrition and prices in the app's own database. It's good at captions or
// overlays that list amounts ("2 tbsp honey"). It's weaker when the creator
// only talks loosely ("a little bit of honey"); a local AI model does better there.

import { parseIngredientPhrase, parseQuantity, toGrams, EXTRAS, foodFollowsAmount } from '../../lib/units.js';
import { INGREDIENTS, macrosFor, costFor } from '../../lib/ingredients.js';

const SECTION_ING = /^\W*(ingredients?|you(?:'ll)? need|what you need|shopping list)\b/i;
const SECTION_STEPS = /^\W*(instructions?|directions?|method|steps?|how to( make)?)\b/i;
const COOK_VERBS = /\b(add|mix|stir|bake|cook|air ?fry|preheat|season|combine|whisk|pour|top|serve|simmer|boil|sear|fry|chop|slice|dice|marinate|blend|roast|grill|flip|toss|drizzle|sprinkle|layer|spread|heat|melt|fold|knead|microwave|refrigerate|chill|let (?:it )?rest|garnish|shred|saute|sauté|broil|reduce|cover|transfer|place|put|squeeze|mash|coat|dip|wrap|assemble|steam|drain|rinse|cut|crack|beat)\b/i;
const MEAT = new Set(['chicken_breast', 'chicken_thigh', 'ground_turkey', 'ground_beef', 'sirloin', 'salmon', 'shrimp', 'tilapia', 'tuna_can', 'pork_tenderloin', 'turkey_deli', 'chicken_broth']);
const NOT_FOOD = /\b(servings?|portions?|people|minutes?|mins?|hours?|hrs?|seconds?|days?|degrees|°|calories|cals?|kcal|protein|carbs?|fat|grams? of|macros?|meals?|bowls?|times?|steps?|ingredients?|followers|likes|views|dollars?|\$)\b|^\d/i;
const PRIORITY = { 'extra text': 0, caption: 1, 'on-screen text': 2, transcript: 3 };

function cleanLine(l) {
  return l.replace(/https?:\/\/\S+/g, '').replace(/[#@][\w.]+/g, '').replace(/\s+/g, ' ').trim();
}

/** Split structured text (caption, overlays) into candidate ingredient phrases. */
function listCandidates(text) {
  const out = [];
  let section = null;
  for (const rawLine of text.split(/\r?\n|(?<=\S)\s*[•|]\s*/)) {
    const line = cleanLine(rawLine);
    if (!line) continue;
    if (SECTION_ING.test(line)) { section = 'ing'; const rest = line.replace(SECTION_ING, '').replace(/^[\s:–-]+/, ''); if (rest) out.push(...splitList(rest).map((p) => ({ p, listed: true }))); continue; }
    if (SECTION_STEPS.test(line)) { section = 'steps'; continue; }
    if (section === 'steps') continue;
    const bullet = /^[\s•\-*–·▪●◦✔✓☑✅🔸🔹➡👉\d.)]{1,4}\s*\S/u.test(rawLine) && !/^\d+\s*[a-z]/i.test(rawLine.trim());
    for (const p of splitList(line)) out.push({ p: fromFirstAmount(p), listed: section === 'ing' || bullet });
  }
  return out;
}

/** "Cottage cheese egg bites 🥚 6 eggs" → "6 eggs" (a list item glued to a title). */
function fromFirstAmount(p) {
  if (parseQuantity(p)) return p;
  const m = p.match(/(?:^|\s)(\d+(?:[./]\d+)?\s*[½¼¾⅓⅔]?\s+\S.*)$/u);
  return m && parseIngredientPhrase(m[1])?.qty != null ? m[1] : p;
}

function splitList(line) {
  // "2 chicken breasts, 1 cup rice, 2 tbsp honey" → three phrases; keep "garlic, minced" together.
  const parts = line.split(/(?<=[a-z)])\.\s+|\s*[,;]\s*|\s+\+\s+|\s+and\s+(?=\d|a |an |one |two |three |half )/i);
  const merged = [];
  for (const part of parts) {
    if (merged.length && !parseQuantity(part) && /^(minced|diced|chopped|sliced|drained|rinsed|divided|softened|melted|optional|to taste|cubed|shredded|grated|peeled|halved|crushed|room temp)/i.test(part)) {
      merged[merged.length - 1] += ', ' + part;
    } else merged.push(part);
  }
  return merged.filter(Boolean);
}

/** Find spoken amounts like "add two tablespoons of honey" anywhere in a transcript. */
function spokenCandidates(text) {
  const out = [];
  const words = text.replace(/[.,!?;:]/g, ' $& ').split(/\s+/);
  for (let i = 0; i < words.length; i++) {
    const window = words.slice(i, i + 9).join(' ');
    const q = parseQuantity(window);
    if (!q || !/^\S/.test(window)) continue;
    const phrase = window.split(/\s[.,!?;:]\s|\s(?:and|then|into|in|on|with|until|to|for|over|at|while)\s/)[0];
    const parsed = parseIngredientPhrase(phrase);
    if (!parsed || !(parsed.id || parsed.extra)) continue;
    // The food must come right after the amount ("2 tbsp honey"), not "one of my favorite chicken recipes".
    const afterUnit = q.rest.trim().replace(/^[a-zA-Z]+\.?\s+/, (w) => (/^(cups?|tbsps?|tablespoons?|teaspoons?|tsps?|ounces?|oz|pounds?|lbs?|grams?|g|cloves?|cans?|scoops?|slices?|sticks?|handfuls?|pinch(es)?|bags?|blocks?|packages?|jars?)\.?\s+$/i.test(w) ? '' : w));
    if (!foodFollowsAmount(afterUnit)) continue;
    out.push({ p: phrase, listed: true });
    i += 2;
  }
  return out;
}

function firstMatch(re, ...texts) {
  for (const t of texts) { const m = t && t.match(re); if (m) return m; }
  return null;
}

function titleCase(s) {
  return s.replace(/\w\S*/g, (w) => (w.length > 3 || /^[a-z]/.test(w) ? w[0].toUpperCase() + w.slice(1) : w));
}

/**
 * @param {object} src  { caption, transcript, ocrText, extraText }
 * @returns raw recipe in the same shape the AI engines return (see schema.js)
 */
export function parseRecipe({ caption = '', transcript = '', ocrText = '', extraText = '' }) {
  const found = new Map(); // key -> ingredient
  const uncertainties = [];
  const sourcesUsed = new Set();

  const consider = (cands, source) => {
    for (const { p, listed } of cands) {
      const parsed = parseIngredientPhrase(p);
      if (!parsed) continue;
      if (!parsed.id && !parsed.extra && !(listed && parsed.qty != null)) continue;
      if (!parsed.id && !parsed.extra && NOT_FOOD.test(parsed.name)) continue;
      if (parsed.qty == null && !listed) continue;
      const key = parsed.id || parsed.extra || parsed.name.toLowerCase();
      const prev = found.get(key);
      if (prev && (PRIORITY[prev.source] < PRIORITY[source] || (prev.qty != null && parsed.qty == null))) continue;
      if (prev && prev.source === source && prev.qty != null) continue;
      const { grams, guessed } = toGrams(parsed);
      found.set(key, { ...parsed, grams, guessed: !!guessed, source, quantity: p.replace(/^[\s•\-*–·▪●◦✔✓☑✅🔸🔹➡👉]+/u, '').trim() });
      sourcesUsed.add(source);
    }
  };
  if (extraText) consider(listCandidates(extraText), 'extra text');
  if (caption) consider(listCandidates(caption), 'caption');
  if (ocrText) consider(listCandidates(ocrText.replace(/^[lI|](?=\s+[a-z])/gm, '1')), 'on-screen text');
  if (transcript) consider(spokenCandidates(transcript), 'transcript');

  const ingredients = [];
  for (const f of found.values()) {
    let m;
    let price;
    let aisle;
    let name = f.name;
    if (f.id) {
      m = macrosFor(f.id, f.grams);
      price = costFor(f.id, f.grams);
      aisle = INGREDIENTS[f.id].aisle;
      name = f.name && f.name.length < 40 ? f.name : INGREDIENTS[f.id].name;
    } else if (f.extra) {
      const e = EXTRAS[f.extra];
      const k = f.grams / 100;
      m = { kcal: e.kcal * k, p: e.p * k, c: e.c * k, f: e.f * k };
      price = e.kcal === 0 ? 0.1 : 0.5;
      aisle = e.aisle === 'Baking' ? 'Other' : e.aisle;
      name = f.extra;
    } else {
      m = { kcal: 0, p: 0, c: 0, f: 0 };
      price = 0.75;
      aisle = 'Other';
      uncertainties.push(`No nutrition data for "${f.name}"; counted as 0 calories. Edit it or check the label.`);
    }
    if (f.guessed) uncertainties.push(`Amount of ${name} wasn't given; assumed ${Math.round(f.grams)} g.`);
    ingredients.push({
      name, quantity: f.quantity.slice(0, 60), grams: f.grams, matchId: f.id || 'none',
      kcal: m.kcal, protein: m.p, carbs: m.c, fat: m.f, estimatedPriceUSD: price, aisle,
    });
  }

  const all = [extraText, caption, ocrText, transcript].join('\n');
  const totalKcal = ingredients.reduce((s, i) => s + i.kcal, 0);
  const totalP = ingredients.reduce((s, i) => s + i.protein, 0);

  // ---- servings
  const sv = firstMatch(/\b(?:serves|servings?:?|makes|feeds|yields?)\s*(?:about\s*)?(\d{1,2})\b|\b(\d{1,2})\s*(?:servings|portions|meal ?preps?|meals|bowls)\b/i, extraText, caption, ocrText, transcript);
  let servings = sv ? +(sv[1] || sv[2]) : 0;
  if (!servings) {
    servings = Math.min(8, Math.max(1, Math.round(totalKcal / 550)));
    uncertainties.push(`Number of servings wasn't stated; assumed ${servings} (about ${Math.round(totalKcal / servings)} kcal each).`);
  }

  // ---- steps
  let steps = [];
  const stepSrc = [extraText, caption].filter(Boolean).join('\n');
  let inSteps = false;
  for (const l of stepSrc.split(/\r?\n/)) {
    const line = cleanLine(l);
    if (SECTION_STEPS.test(line)) { inSteps = true; continue; }
    if (SECTION_ING.test(line)) { inSteps = false; continue; }
    const numbered = line.match(/^(?:step\s*)?\d{1,2}[.):-]\s*(.+)/i);
    if (numbered && COOK_VERBS.test(numbered[1])) steps.push(numbered[1]);
    else if (inSteps && line.length > 8) steps.push(line.replace(/^[\s•\-*–]+/, ''));
  }
  if (!steps.length && stepSrc) {
    steps = stepSrc.split(/(?<=[.!?])\s+|\r?\n/).map(cleanLine)
      .map((x) => x.replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '').trim())
      .filter((x) => x.length > 8 && /^\W*(add|mix|stir|bake|cook|air ?fry|preheat|season|combine|whisk|pour|top|serve|simmer|boil|sear|fry|roast|grill|blend|microwave|chill|refrigerate|layer|spread|heat|toss)\b/i.test(x));
  }
  if (!steps.length && transcript) {
    steps = transcript.split(/(?<=[.!?])\s+|\s+(?:then|next|after that|now|once that's done)\s+/i)
      .map((s) => s.trim().replace(/^(so|and|okay|ok|alright|now|then|first|next)[, ]+/i, ''))
      .filter((s) => s.length > 12 && s.length < 220 && COOK_VERBS.test(s));
  }
  if (!steps.length && ocrText) steps = ocrText.split(/\r?\n/).filter((s) => s.length > 10 && COOK_VERBS.test(s));
  steps = [...new Set(steps.map((s) => s[0].toUpperCase() + s.slice(1).replace(/\s+/g, ' ').replace(/([^.!?])$/, '$1.')))].slice(0, 12);
  if (!steps.length) uncertainties.push('No cooking steps found in the caption or speech. Add them before saving.');

  // ---- name
  const firstLine = (caption || extraText || '').split(/\r?\n/).map(cleanLine)
    .find((l) => l.replace(/[\p{Extended_Pictographic}️]/gu, '').trim().length > 3 && !SECTION_ING.test(l) && !parseQuantity(l)) || '';
  let name = firstLine.replace(/^[\p{Extended_Pictographic}️\s]+/u, '').split(/[!|.,]|[\p{Extended_Pictographic}️]|\s[-–:]\s|\s\d/u)[0].trim().slice(0, 60);
  if (!name || name.split(/\s+/).length > 9) {
    const main = ingredients.filter((i) => i.matchId !== 'none').sort((a, b) => b.kcal - a.kcal).slice(0, 2).map((i) => INGREDIENTS[i.matchId].name.split(/[,(]/)[0].replace(/s$/, ''));
    name = main.length ? `${main.join(' & ')} recipe` : 'TikTok recipe';
  }
  name = /[A-Z]/.test(name) ? name : titleCase(name);

  // ---- time, meals, tags
  const t = firstMatch(/(?:ready in|takes?|in (?:just |only |under )?|prep(?: time)?:?|total(?: time)?:?|cook time:?)\s*(\d{1,3})\s*(?:min|mins|minutes)\b/i, extraText, caption, ocrText, transcript);
  const prepMinutes = t ? +t[1] : 30;
  const perServing = totalKcal / servings;
  const lower = all.toLowerCase();
  const meals = ['breakfast', 'lunch', 'dinner', 'snack'].filter((m) => lower.includes(m));
  if (/\bdessert\b/.test(lower) && !meals.includes('snack')) meals.push('snack');
  if (!meals.length) {
    const ids = new Set(ingredients.map((i) => i.matchId));
    if (perServing < 320) meals.push('snack');
    else if (['oats', 'eggs', 'egg_whites', 'greek_yogurt', 'granola', 'english_muffin', 'bagel'].some((x) => ids.has(x)) && ![...ids].some((x) => MEAT.has(x) && x !== 'turkey_deli')) meals.push('breakfast');
    else meals.push('lunch', 'dinner');
  }
  const tags = [];
  if ((totalKcal && (totalP * 4) / totalKcal >= 0.3) || /high[ -]protein/.test(lower)) tags.push('high-protein');
  if (ingredients.length && !ingredients.some((i) => MEAT.has(i.matchId) || /bacon|sausage/.test(i.name))) tags.push('vegetarian');
  for (const [re, tag] of [[/air ?fr(y|yer)/, 'air-fryer'], [/meal ?prep/, 'meal-prep'], [/one ?pan|sheet ?pan/, 'sheet-pan'], [/slow cooker|crock ?pot/, 'slow-cooker'], [/no ?bake|no ?cook/, 'no-cook']]) {
    if (re.test(lower)) tags.push(tag);
  }

  return {
    isRecipe: ingredients.length >= 2,
    name,
    description: '',
    servings,
    prepMinutes,
    meals,
    tags,
    ingredients,
    steps,
    notes: ingredients.length >= 2 ? '' : 'Could not find at least two ingredients with amounts. Try pasting the recipe text from the caption or comments.',
    sourcesUsed: [...sourcesUsed],
    uncertainties,
  };
}

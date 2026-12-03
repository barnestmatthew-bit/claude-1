// Camera features (behind the "camera" switch, server/features.js):
//   barcode   a scanned UPC/EAN → product name, size and nutrition (Open Food Facts, free, no key) and the
//             app ingredients it most likely is, so the member can mark it as in the kitchen and save a price
//   meal      a photo of a plate → what's on it with rough calories and macros, from a LOCAL vision model
//             (Ollama, e.g. qwen2.5vl:3b). The photo is never written to disk or sent anywhere else.
//   menu      a photo (or pasted text) of a restaurant menu → dishes with rough nutrition, ranked by how
//             well they fit what's left of that person's day
// Photos and menus run one at a time as jobs, polled like recipe imports: a small vision model on a laptop
// takes 20–60 seconds.

import { randomUUID } from 'node:crypto';
import { writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import { INGREDIENTS } from '../lib/ingredients.js';
import { cached } from './stores/pricing.js';
import { ollamaModel } from './recipe/ollama.js';
import { ocrAvailable, ocrImage } from './recipe/ocr.js';

const HOST = () => (process.env.OLLAMA_HOST || 'http://127.0.0.1:11434').replace(/\/$/, '');
const VISION = ['qwen2.5vl', 'qwen3-vl', 'llama3.2-vision', 'gemma3', 'llava', 'minicpm-v', 'moondream'];

/** The local model that can see pictures, or null. OLLAMA_VISION_MODEL picks one by name. */
export async function visionModel() {
  try {
    const res = await fetch(`${HOST()}/api/tags`, { signal: AbortSignal.timeout(1500) });
    if (!res.ok) return null;
    const names = ((await res.json()).models || []).map((m) => m.name);
    const want = process.env.OLLAMA_VISION_MODEL;
    if (want) return names.find((n) => n === want || n.startsWith(want + ':')) || null;
    for (const v of VISION) { const hit = names.find((n) => n.startsWith(v)); if (hit) return hit; }
    return null;
  } catch { return null; }
}

// ------------------------------------------------------------------ matching words to the app's ingredients
const STOP = new Set(['and', 'with', 'the', 'of', 'in', 'a', 'fresh', 'frozen', 'organic', 'boneless', 'skinless', 'whole', 'large', 'small', 'oz', 'lb', 'ct', 'pack', 'value', 'brand', 'style', 'natural', 'original', 'classic']);
const stem = (w) => w.replace(/(ies)$/, 'y').replace(/(es|s)$/, '');
const words = (s) => String(s || '').toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w)).map(stem);

/** The app ingredients a product or dish name most likely is, best first: [{ key, name, score }]. */
export function matchIngredients(text, limit = 5) {
  const want = new Set(words(text));
  if (!want.size) return [];
  const out = [];
  for (const [key, ing] of Object.entries(INGREDIENTS)) {
    const own = [...new Set([...words(ing.name.split(',')[0]), ...words(ing.search)])];
    const main = words(ing.name.split(',')[0]);
    const hits = own.filter((w) => want.has(w)).length;
    if (!hits) continue;
    const mainHits = main.filter((w) => want.has(w)).length;
    const score = mainHits / main.length + 0.25 * (hits / own.length);
    out.push({ key, name: ing.name, score: Math.round(score * 100) / 100 });
  }
  return out.sort((a, b) => b.score - a.score).filter((m) => m.score >= 0.75).slice(0, limit); // half a name ("white …") isn't a match
}

// ------------------------------------------------------------------ barcode
export const validCode = (c) => /^\d{8,14}$/.test(String(c || ''));
const n1 = (v) => (Number.isFinite(+v) && v !== '' && v != null ? Math.round(+v * 10) / 10 : null);

/** Crowd-sourced nutrition is sometimes per package or in kJ: more than 100 g of macros or 900 kcal per 100 g can't be right. */
const sanePer100 = (x) => (x.kcal > 900 || (x.p || 0) + (x.c || 0) + (x.f || 0) > 100 ? { kcal: null, p: null, c: null, f: null } : x);

/** The label's suggested serving: its own numbers when the label gives them, else worked out from per 100 g. */
export function servingFacts(p, per100) {
  const g = +p.serving_quantity > 0 && +p.serving_quantity < 2000 ? Math.round(+p.serving_quantity * 10) / 10 : null;
  const label = String(p.serving_size || '').trim().slice(0, 40) || (g ? `${g} g` : '');
  if (!label && !g) return null;
  const nm = p.nutriments || {};
  const own = { kcal: n1(nm['energy-kcal_serving']), p: n1(nm.proteins_serving), c: n1(nm.carbohydrates_serving), f: n1(nm.fat_serving) };
  const sane = own.kcal != null && own.kcal < 3000 && (!g || own.kcal <= g * 9.5);
  const facts = sane ? own : g && per100.kcal != null
    ? Object.fromEntries(Object.entries(per100).map(([k, v]) => [k, v == null ? null : Math.round(v * g / 10) / 10]))
    : null;
  return facts ? { label, grams: g, ...facts } : null;
}

/** Product facts for a barcode from Open Food Facts. Only the barcode number is sent. */
export async function lookupBarcode(code) {
  if (!validCode(code)) throw Object.assign(new Error('That barcode should be 8 to 14 digits.'), { status: 400 });
  const p = await cached(`off2|${code}`, 30 * 864e5, async () => {
    const url = `https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,generic_name,brands,quantity,product_quantity,product_quantity_unit,serving_size,serving_quantity,nutriments,categories_tags`;
    const res = await fetch(url, { headers: { 'User-Agent': 'MealPlanner/1.0 (self-hosted meal planning app)' }, signal: AbortSignal.timeout(9000) });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`The product lookup is not answering right now (${res.status}).`);
    const j = await res.json();
    return j.status === 1 ? j.product : null;
  });
  if (!p) return { code, found: false, matches: [] };
  const name = (p.product_name || p.generic_name || '').trim();
  const brand = String(p.brands || '').split(',')[0].trim();
  const nm = p.nutriments || {};
  const grams = p.product_quantity && /^(g|ml)?$/i.test(p.product_quantity_unit || 'g') ? Math.round(+p.product_quantity) || null : null;
  const cats = (p.categories_tags || []).map((c) => c.replace(/^[a-z]{2}:/, '').replace(/-/g, ' ')).slice(-3).join(' ');
  const per100 = sanePer100({ kcal: n1(nm['energy-kcal_100g']), p: n1(nm.proteins_100g), c: n1(nm.carbohydrates_100g), f: n1(nm.fat_100g) });
  return {
    code, found: !!name, name, brand, size: p.quantity || '', grams,
    per100, serving: servingFacts(p, per100),
    matches: matchIngredients(`${name} ${cats}`),
    source: 'Open Food Facts',
  };
}

// ------------------------------------------------------------------ jobs (one vision task at a time)
const jobs = new Map();
let queue = Promise.resolve();

function startJob(userId, kind, work) {
  const id = randomUUID();
  const job = { id, userId, kind, status: 'queued', at: Date.now() };
  jobs.set(id, job);
  for (const [k, j] of jobs) if (Date.now() - j.at > 60 * 60e3) jobs.delete(k);
  queue = queue.then(async () => {
    job.status = 'working';
    try { job.result = await work(); job.status = 'done'; } catch (e) { job.status = 'failed'; job.error = e.message; }
  });
  return job;
}
export const getJob = (id, userId) => { const j = jobs.get(id); return j && j.userId === userId ? { id: j.id, kind: j.kind, status: j.status, result: j.result, error: j.error } : null; };

/** Plain-text answer about a photo. The small vision model gets much worse when forced into a JSON format. */
async function visionText(model, prompt, image) {
  const res = await fetch(`${HOST()}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, stream: false, options: { temperature: 0.1, num_ctx: 4096 }, keep_alive: '10m',
      messages: [{ role: 'user', content: prompt, images: [image.toString('base64')] }] }),
    signal: AbortSignal.timeout(5 * 60_000),
  });
  if (!res.ok) throw new Error(`The local photo AI had a problem (${res.status}).`);
  return String((await res.json()).message?.content || '').trim();
}

async function textChat(model, system, user, schema, ctx = 8192) {
  const res = await fetch(`${HOST()}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, stream: false, format: z.toJSONSchema(schema), options: { temperature: 0.1, num_ctx: ctx }, keep_alive: '10m',
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
    signal: AbortSignal.timeout(5 * 60_000),
  });
  if (!res.ok) throw new Error(`The local AI had a problem (${res.status}).`);
  return schema.parse(JSON.parse((await res.json()).message?.content || '{}'));
}

const clampN = (v, max) => Math.max(0, Math.min(max, Math.round(+v || 0)));

// ------------------------------------------------------------------ meal photo
const MEAL_WORDS = /^(breakfast|brunch|lunch|dinner|supper|snacks?|meals?|food|drinks?|dessert)$/i;

// Short keys: the small model writes about 10 words a second here, so every key costs time.
const PlateSchema = z.object({
  items: z.array(z.object({ name: z.string(), g: z.number(), kcal: z.number(), p: z.number(), c: z.number(), f: z.number() })).default([]),
});
// Step 1, the photo model: what's on the plate, in plain words.
const PLATE_LIST = `List every food and drink you can see in this photo, one per line, with a rough portion as served (like '1 cup' or '150 g'). No other text. If there is no food or drink in the photo (for example a screenshot of an app, a document or a room), reply only: NONE`;
// Step 2, the text model: numbers for that list.
const PLATE_NUTRITION = `You estimate nutrition for a food log. For each food in the list, give a short plain name, g (the weight in
grams as served, cooked), kcal, and p, c, f (grams of protein, carbs and fat) for that portion. Use typical values for cooked,
ready-to-eat food. Keep the same foods in the same order; don't add any.`;

/** The photo model's list as lines, or [] for "no food". */
export function plateLines(text) {
  const t = String(text || '').trim();
  if (!t || /^\W*none\W*$/i.test(t) || /no (food|drink)/i.test(t)) return [];
  return t.split(/\n+/).map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').replace(/\*\*/g, '').trim())
    .filter((l) => l && l.length < 120 && !/^none$/i.test(l) && !MEAL_WORDS.test(l.replace(/[:,].*$/, '').trim())).slice(0, 10);
}

// Cooked, ready-to-eat values per 100 g (USDA FoodData Central, rounded) for common plate foods. The small model's own
// numbers run low; when a name matches and there's a weight, these win. [pattern, kcal, protein, carbs, fat]
const COOKED = [
  [/\bbrown rice\b/i, 123, 3, 26, 1], [/\brice\b/i, 130, 3, 28, 0], [/pasta|spaghetti|penne|noodles?|macaroni/i, 158, 6, 31, 1],
  [/quinoa/i, 120, 4, 21, 2], [/sweet potato/i, 90, 2, 21, 0], [/fries/i, 312, 3, 41, 15], [/mashed potato/i, 113, 2, 17, 4],
  [/potato/i, 93, 2, 21, 0], [/chicken breast|grilled chicken/i, 165, 31, 0, 4], [/chicken/i, 200, 26, 0, 10],
  [/salmon/i, 206, 22, 0, 12], [/shrimp/i, 99, 24, 0, 0], [/\b(fish|tilapia|cod)\b/i, 128, 26, 0, 3],
  [/ground beef|burger patty/i, 254, 26, 0, 17], [/steak|beef/i, 250, 26, 0, 15], [/pork/i, 242, 27, 0, 14],
  [/bacon/i, 541, 37, 1, 42], [/\beggs?\b/i, 155, 13, 1, 11], [/tofu/i, 144, 17, 3, 9],
  [/black beans|beans|lentils/i, 125, 8, 22, 1], [/bread|toast/i, 265, 9, 49, 3], [/tortilla/i, 300, 8, 50, 7],
  [/broccoli/i, 35, 2, 7, 0], [/carrots?/i, 35, 1, 8, 0], [/green beans/i, 35, 2, 8, 0], [/spinach|salad|lettuce|greens/i, 20, 2, 3, 0],
  [/onions?/i, 44, 1, 10, 0], [/avocado/i, 160, 2, 9, 15], [/cheese/i, 400, 25, 1, 33], [/banana/i, 89, 1, 23, 0], [/apple/i, 52, 0, 14, 0],
];
export function cookedPer100(name) { const m = COOKED.find(([re]) => re.test(name)); return m ? { kcal: m[1], p: m[2], c: m[3], f: m[4] } : null; }

/** Tidies the model's guess. The app's ingredient catalog is raw or dry weight, so cooked food keeps the photo's numbers. */
export function tidyPlate(raw) {
  if (raw.isFood === false) return { items: [], total: { kcal: 0, p: 0, c: 0, f: 0 }, isFood: false };
  const items = (raw.items || []).slice(0, 8).map((i) => {
    const it = { name: String(i.name || '').slice(0, 60), portion: String(i.portion || '').slice(0, 40), grams: clampN(i.grams, 2000),
      kcal: clampN(i.kcal, 2500), p: clampN(i.protein_g, 250), c: clampN(i.carbs_g, 400), f: clampN(i.fat_g, 250) };
    const std = it.grams > 0 && cookedPer100(it.name);
    if (std) { const k = it.grams / 100; return { ...it, kcal: Math.round(std.kcal * k), p: Math.round(std.p * k), c: Math.round(std.c * k), f: Math.round(std.f * k) }; }
    // A guess whose calories don't match its own macros: trust the macros.
    const fromMacros = it.p * 4 + it.c * 4 + it.f * 9;
    if (fromMacros > 0 && (it.kcal === 0 || Math.abs(it.kcal - fromMacros) / fromMacros > 0.35)) it.kcal = Math.round(fromMacros);
    return it;
  }).filter((i) => i.name && i.kcal > 0 && !MEAL_WORDS.test(i.name));
  // Every item with no protein and no carbs is a misread (text on a screen), not a plate of butter.
  if (items.length && items.every((i) => i.p === 0 && i.c === 0)) return { items: [], total: { kcal: 0, p: 0, c: 0, f: 0 }, isFood: false };
  const total = items.reduce((t, i) => ({ kcal: t.kcal + i.kcal, p: t.p + i.p, c: t.c + i.c, f: t.f + i.f }), { kcal: 0, p: 0, c: 0, f: 0 });
  return { items, total, isFood: items.length > 0 };
}

export async function startMealPhoto(userId, image) {
  const model = await visionModel();
  if (!model) throw Object.assign(new Error('The photo AI is not installed on this server yet. Ask the app owner.'), { status: 503 });
  return startJob(userId, 'meal', async () => {
    const lines = plateLines(await visionText(model, PLATE_LIST, image));
    if (!lines.length) return { ...tidyPlate({ isFood: false }), model };
    // The photo model is already loaded and does this text step well; using it avoids swapping models on a small Mac.
    const parsed = await textChat(model, PLATE_NUTRITION, `Foods in the photo:\n${lines.join('\n')}`, PlateSchema, 4096); // same context as the photo step: no reload
    const portion = (i) => (lines[i] || '').split(/[:,(–-]\s*/).slice(1).join(' ').replace(/\)$/, '').trim();
    const items = parsed.items.map((x, i) => ({ name: x.name, portion: portion(i), grams: x.g, kcal: x.kcal, protein_g: x.p, carbs_g: x.c, fat_g: x.f }));
    return { ...tidyPlate({ items }), seen: lines, model };
  });
}

// ------------------------------------------------------------------ eating out: read a menu, rank the dishes
const MenuSchema = z.object({
  restaurant: z.string().optional(),
  dishes: z.array(z.object({ name: z.string(), description: z.string().optional(), kcal: z.number(),
    protein_g: z.number(), carbs_g: z.number(), fat_g: z.number(), vegetarian: z.boolean().optional() })).default([]),
});
const MENU_SYSTEM = `You read restaurant menus for a nutrition app. From the menu text, list the main dishes (up to 25; skip drinks,
desserts, sides under $5 and section headings). For each: the dish name as printed, a short description, and your best
estimate of calories, protein, carbs and fat for one restaurant portion as served, and whether it is vegetarian.
Restaurant portions are large: estimate honestly, don't round down.`;
const MENU_READ = `Read this restaurant menu. Write out each dish exactly as printed, one per line: name, description and price. No other text. If it is not a menu, reply only: NONE`;

// Typical sit-down restaurant portions, as a floor under the small local model's guesses (it tends to guess low).
// Rough published ranges for US chain restaurants; a dish can match several (a burger with fries).
const FLOORS = [
  [/\b(cheese)?burger\b/i, 750], [/\bdouble\b/i, 250], [/\bbacon\b/i, 150], [/\bfries\b|\bchips\b/i, 400],
  [/alfredo|carbonara/i, 1100], [/mac(aroni)? (and|&|n') ?cheese/i, 900], [/nachos/i, 1300], [/\bwings?\b/i, 850],
  [/quesadilla|burrito|chimichanga/i, 900], [/\bpizza\b/i, 800], [/fried|tenders|fish (and|&|n') chips/i, 850],
  [/sandwich|\bsub\b|\bwrap\b|panini/i, 600], [/pulled pork|brisket/i, 300], [/steak|sirloin|ribeye|strip/i, 550],
  [/baked potato|mashed/i, 250], [/caesar/i, 600], [/pasta|spaghetti|fettuccine|lasagna/i, 800],
];
export function restaurantFloor(name) {
  return FLOORS.reduce((t, [re, k]) => t + (re.test(name) ? k : 0), 0);
}

/**
 * Ranks dishes for one person and one meal.
 * target: calories to aim for (what's left today, capped at a fair share for one meal); protein: grams still to get.
 */
export function rankDishes(dishes, { target, protein = 0, vegetarian = false }) {
  const t = Math.max(250, target || 700);
  return dishes
    .map((d) => {
      const p = clampN(d.protein_g, 300), c = clampN(d.carbs_g, 500), f = clampN(d.fat_g, 300);
      // A small model sometimes skips calories or gets them wrong: if they disagree with its macros, use the larger.
      const kcal = Math.max(clampN(d.kcal, 4000), p * 4 + c * 4 + f * 9, restaurantFloor(`${d.name} ${d.description || ''}`));
      return { name: String(d.name).slice(0, 80), description: String(d.description || '').slice(0, 160), kcal, p, c, f, vegetarian: !!d.vegetarian };
    })
    .filter((d) => d.name && d.kcal > 0 && (!vegetarian || d.vegetarian))
    .map((d) => {
      const over = d.kcal > t ? (d.kcal - t) / t : 0;
      const under = d.kcal < t ? (t - d.kcal) / t : 0;
      const fit = Math.max(0, 1 - over * 1.6 - under * 0.6); // going over hurts more than coming in under
      const pro = Math.min(1, d.p / Math.max(25, Math.min(protein || 35, 60)));
      const score = Math.round((fit * 0.7 + pro * 0.3) * 100);
      const why = [d.kcal > t * 1.15 ? `about ${d.kcal - t} kcal over what's left` : d.kcal < t * 0.6 ? 'light; room for a side' : 'fits what you have left',
        d.p >= 30 ? `${d.p} g protein` : d.p < 15 ? 'low in protein' : null].filter(Boolean).join(' · ');
      return { ...d, score, why };
    })
    .sort((a, b) => b.score - a.score);
}

export async function startMenu(userId, { image, text, target, protein, vegetarian }) {
  return startJob(userId, 'menu', async () => {
    let read = String(text || '').slice(0, 12000);
    let parsed = null;
    if (!read && image && (await ocrAvailable())) {
      const dir = await mkdtemp(path.join(tmpdir(), 'mealplan-menu-'));
      try { const f = path.join(dir, 'menu.img'); await writeFile(f, image); read = await ocrImage(f, 4); } finally { rm(dir, { recursive: true, force: true }).catch(() => {}); }
    }
    const letters = (read.match(/[a-z]/gi) || []).length;
    if (letters >= 60) {
      const model = await ollamaModel();
      if (!model) throw new Error('The local AI is not running on this server.');
      parsed = await textChat(model, MENU_SYSTEM, `Menu text:\n${read}`, MenuSchema);
    } else if (image) {
      const model = await visionModel();
      if (!model) throw new Error('Could not read that menu. Try a sharper, straight-on photo, or paste the menu text.');
      read = await visionText(model, MENU_READ, image);
      if (!read || /^\W*none\W*$/i.test(read)) throw new Error('No dishes found on that menu. Try a closer photo of one page, or paste the menu text.');
      const text = await ollamaModel();
      if (!text) throw new Error('The local AI is not running on this server.');
      parsed = await textChat(text, MENU_SYSTEM, `Menu text:\n${read.slice(0, 12000)}`, MenuSchema);
    } else throw new Error('Add a photo of the menu or paste its text.');
    const ranked = rankDishes(parsed.dishes || [], { target, protein, vegetarian });
    if (!ranked.length) throw new Error('No dishes found on that menu. Try a closer photo of one page.');
    return { restaurant: parsed.restaurant || '', target: Math.round(target || 0), dishes: ranked.slice(0, 20) };
  });
}

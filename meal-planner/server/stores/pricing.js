// Shared price logic for every store: package-size parsing, picking the right
// product for a shopping-list item, and pricing a whole list.
//
// Price order for each item:
//   1. Your price book for that store (receipt scans and prices you typed in)
//   2. The store's live price
//   3. The app's built-in estimate

const G_PER = { oz: 28.35, 'fl oz': 29.57, lb: 453.6, g: 1, kg: 1000, gal: 3785, qt: 946, pt: 473, l: 1000, ml: 1 };

/** Parse sizes like "16 oz", "1/2 gal", "12 ct", "2 lb", "32 fl oz", "Milk - 0.5gal". Last size in the text wins. */
export function parseSize(size, eachGrams) {
  if (!size) return null;
  const s = size.toLowerCase().replace(/\s+/g, ' ').trim();
  let m = s.match(/(\d+)\s*(?:ct|count|pk|pack)\b.*?(\d+(?:\.\d+)?)\s*(fl oz|oz|lb|g)\b/); // "6 ct / 2.3 oz" (per piece)
  if (m) return +m[1] * +m[2] * G_PER[m[3]];
  const all = [...s.matchAll(/(\d+\/\d+|\d*\.\d+|\d+)\s*-?\s*(fl\.? ?oz|ounces?|oz|lbs?|pounds?|kg|g|grams?|gallons?|gal|qt|quarts?|pt|pints?|ml|liters?|l)\b/g)];
  if (all.length) {
    const [, num, unitRaw] = all[all.length - 1];
    const n = num.includes('/') ? num.split('/').reduce((a, b) => a / b) : +num;
    const unit = unitRaw.replace('.', '').replace(/^fl ?oz$/, 'fl oz').replace(/^(ounces?)$/, 'oz').replace(/^(lbs|pounds?)$/, 'lb')
      .replace(/^grams?$/, 'g').replace(/^gallons?$/, 'gal').replace(/^quarts?$/, 'qt').replace(/^pints?$/, 'pt').replace(/^liters?$/, 'l');
    if (G_PER[unit] && n > 0) return n * G_PER[unit];
  }
  m = s.match(/(\d+)\s*(?:ct|count|pk|pack|each|pc|pcs)\b/);
  if (m && eachGrams) return +m[1] * eachGrams;
  if (/\beach\b|^1 ea|\bea\b/.test(s) && eachGrams) return eachGrams;
  return null;
}

/**
 * Choose a product for one list item from a store's search results.
 * products: [{ productId, description, brand, size, price, regularPrice, soldBy, image, url, inStock }]
 * mode "value": lowest total cost among the 6 most relevant results.
 * mode "match": the first relevant, in-stock result.
 */
export function chooseProduct(products, item, mode) {
  const options = [];
  for (const p of products) {
    if (!p.price || p.inStock === false) continue;
    let grams;
    let qty;
    let cost;
    if (p.soldBy === 'WEIGHT') {
      const lbs = Math.max(0.5, Math.ceil((item.grams / 453.6) * 4) / 4);
      grams = 453.6; qty = lbs; cost = p.price * lbs;
    } else {
      grams = parseSize(p.size, item.each) ?? parseSize(p.description, item.each) ?? (item.each || null);
      if (!grams) continue;
      qty = Math.max(1, Math.ceil(item.grams / grams - 0.03));
      cost = qty * p.price;
    }
    options.push({
      ...p,
      size: p.soldBy === 'WEIGHT' ? `${qty} lb` : p.size || '',
      unitPrice: p.price,
      onSale: !!(p.regularPrice && p.price < p.regularPrice),
      qty,
      cost,
    });
  }
  if (!options.length) return null;
  if (mode === 'value') return options.slice(0, 6).sort((a, b) => a.cost - b.cost)[0];
  return options[0];
}

async function mapLimit(arr, limit, fn) {
  const out = new Array(arr.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, arr.length) }, async () => {
    while (i < arr.length) { const k = i++; out[k] = await fn(arr[k], k); }
  }));
  return out;
}

const BOOK_MAX_AGE_DAYS = 120;

/**
 * Price a shopping list.
 * @param list     from lib/planner.js buildShoppingList()
 * @param o.search async (term) => products[]  (omit for price-book-only stores)
 * @param o.book   price-book entries for this store: { [itemKey]: { price, grams, label, date } }
 * @param o.mode   'value' | 'match'
 */
export async function priceList(list, { search, book = {}, mode = 'value', concurrency = 4 }) {
  let blocked = null;
  const items = await mapLimit(list.items, concurrency, async (item) => {
    const mine = book[item.key];
    if (mine && mine.price > 0 && (Date.now() - new Date(mine.date).getTime()) / 864e5 < BOOK_MAX_AGE_DAYS) {
      const grams = mine.grams || item.pkgGrams || item.grams;
      const qty = Math.max(1, Math.ceil(item.grams / grams - 0.03));
      return { ...item, price: qty * mine.price, packages: qty, packageLabel: mine.label || '', unitPrice: mine.price, product: null, priceSource: 'mine', note: `Your price from ${mine.source === 'receipt' ? 'a receipt' : 'your price book'}, ${new Date(mine.date).toLocaleDateString()}` };
    }
    if (!search || blocked) return { ...item, priceSource: 'estimate', note: blocked || undefined };
    try {
      const pick = chooseProduct(await search(item.search, item), item, mode);
      if (!pick) return { ...item, priceSource: 'estimate', note: 'Not found at this store, so this is an estimate.' };
      return { ...item, price: pick.cost, packages: pick.qty, packageLabel: pick.size, unitPrice: pick.unitPrice, product: pick, priceSource: 'live' };
    } catch (e) {
      // A blocked or changed website fails every request the same way; stop hammering it.
      if (e.blocked) blocked = e.message;
      return { ...item, priceSource: 'estimate', note: e.message };
    }
  });
  return {
    items,
    total: items.reduce((s, i) => s + (i.pantry ? 0 : i.price), 0),
    liveCount: items.filter((i) => i.priceSource === 'live').length,
    mineCount: items.filter((i) => i.priceSource === 'mine').length,
    error: blocked,
  };
}

/** Error that means the whole site is unreachable or refusing us, not just one product. */
export class StoreBlockedError extends Error {
  constructor(message) { super(message); this.blocked = true; }
}

/** Browser-like headers for store websites that serve their own pages' JSON. */
export const BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'en-US,en;q=0.9',
};

/** Small per-process cache so re-pricing the same week doesn't refetch everything. */
const cache = new Map();
export async function cached(key, ms, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ms) return hit.value;
  const value = await fn();
  cache.set(key, { at: Date.now(), value });
  return value;
}

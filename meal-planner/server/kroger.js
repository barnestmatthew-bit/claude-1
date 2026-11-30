// Live grocery prices from the Kroger Public API (developer.kroger.com).
// Covers every Kroger-family banner: Kroger, Ralphs, Fred Meyer, King Soopers,
// Smith's, Fry's, QFC, Dillons, Harris Teeter, Mariano's, Pick 'n Save, Food 4 Less, etc.
//
// Needs KROGER_CLIENT_ID and KROGER_CLIENT_SECRET (free; register an app with the
// "product.compact" scope). Without them the app falls back to estimated prices.

const BASE = 'https://api.kroger.com/v1';
const G_PER = { oz: 28.35, 'fl oz': 29.57, lb: 453.6, g: 1, kg: 1000, gal: 3785, qt: 946, pt: 473, l: 1000, ml: 1 };

let token = null;
let tokenExpires = 0;
const productCache = new Map(); // `${locationId}|${term}` -> { at, data }
const CACHE_MS = 6 * 60 * 60 * 1000;

export function krogerConfigured() {
  return !!(process.env.KROGER_CLIENT_ID && process.env.KROGER_CLIENT_SECRET);
}

async function getToken() {
  if (token && Date.now() < tokenExpires - 60_000) return token;
  const auth = Buffer.from(`${process.env.KROGER_CLIENT_ID}:${process.env.KROGER_CLIENT_SECRET}`).toString('base64');
  const res = await fetch(`${BASE}/connect/oauth2/token`, {
    method: 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials&scope=product.compact',
  });
  if (!res.ok) throw new Error(`Kroger auth failed (${res.status}). Check KROGER_CLIENT_ID / KROGER_CLIENT_SECRET.`);
  const j = await res.json();
  token = j.access_token;
  tokenExpires = Date.now() + j.expires_in * 1000;
  return token;
}

async function api(path, params) {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) if (v != null) url.searchParams.set(k, v);
  const res = await fetch(url, { headers: { Authorization: `Bearer ${await getToken()}`, Accept: 'application/json' } });
  if (res.status === 401) { token = null; return api(path, params); }
  if (!res.ok) throw new Error(`Kroger API ${path} → ${res.status}`);
  return res.json();
}

/** Stores near a ZIP code or lat/long. */
export async function findStores({ zip, lat, lon, radius = 15 }) {
  const params = { 'filter.limit': 12, 'filter.radiusInMiles': radius };
  if (lat && lon) params['filter.latLong.near'] = `${lat},${lon}`;
  else params['filter.zipCode.near'] = zip;
  const j = await api('/locations', params);
  return (j.data || []).map((s) => ({
    id: s.locationId,
    name: s.name,
    chain: s.chain,
    address: `${s.address?.addressLine1 ?? ''}, ${s.address?.city ?? ''}, ${s.address?.state ?? ''} ${s.address?.zipCode ?? ''}`,
  }));
}

async function searchProducts(term, locationId) {
  const key = `${locationId}|${term}`;
  const hit = productCache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;
  const j = await api('/products', { 'filter.term': term, 'filter.locationId': locationId, 'filter.limit': 10 });
  productCache.set(key, { at: Date.now(), data: j.data || [] });
  return j.data || [];
}

/** Parse Kroger size strings like "16 oz", "1/2 gal", "12 ct", "2 lb", "32 fl oz". */
export function parseSize(size, eachGrams) {
  if (!size) return null;
  const s = size.toLowerCase().replace(/\s+/g, ' ').trim();
  let m = s.match(/(\d+)\s*(?:ct|count|pk|pack)\b.*?(\d+(?:\.\d+)?)\s*(fl oz|oz|lb|g)\b/); // "6 ct / 2.3 oz" (per piece)
  if (m) return +m[1] * +m[2] * G_PER[m[3]];
  m = s.match(/(\d+\/\d+|\d+(?:\.\d+)?)\s*(fl oz|oz|lb|lbs|g|kg|gal|qt|pt|l|ml)\b/);
  if (m) {
    const n = m[1].includes('/') ? m[1].split('/').reduce((a, b) => a / b) : +m[1];
    return n * G_PER[m[2].replace('lbs', 'lb')];
  }
  m = s.match(/(\d+)\s*(?:ct|count|pk|pack|each)\b/);
  if (m && eachGrams) return +m[1] * eachGrams;
  if (/each|^1 ea/.test(s) && eachGrams) return eachGrams;
  return null;
}

/**
 * Pick the best product for one shopping-list item and work out how many to buy.
 * mode "value": cheapest per gram among relevant results (store brands win).
 * mode "match": the most relevant in-stock result, i.e. what Kroger ranks first.
 */
function chooseProduct(products, item, mode) {
  const options = [];
  for (const p of products) {
    for (const it of p.items || []) {
      const price = it.price?.promo || it.price?.regular;
      if (!price) continue;
      if (it.inventory?.stockLevel === 'TEMPORARILY_OUT_OF_STOCK') continue;
      let grams;
      let qty;
      let cost;
      if (it.soldBy === 'WEIGHT') {
        // Price is per pound; buy exactly what's needed.
        const lbs = Math.max(0.5, Math.ceil((item.grams / 453.6) * 4) / 4);
        grams = 453.6; qty = lbs; cost = price * lbs;
      } else {
        grams = parseSize(it.size, item.each) ?? (item.each || null);
        if (!grams) continue;
        qty = Math.max(1, Math.ceil(item.grams / grams - 0.03));
        cost = qty * price;
      }
      options.push({
        productId: p.productId,
        description: p.description,
        brand: p.brand,
        size: it.soldBy === 'WEIGHT' ? `${qty} lb` : it.size,
        unitPrice: price,
        regularPrice: it.price?.regular,
        onSale: !!(it.price?.promo && it.price.promo < it.price.regular),
        qty,
        cost,
        perGram: price / grams,
        soldBy: it.soldBy,
        image: p.images?.find((im) => im.featured)?.sizes?.find((sz) => sz.size === 'thumbnail')?.url,
        url: p.productPageURI ? `https://www.kroger.com${p.productPageURI}` : `https://www.kroger.com/search?query=${encodeURIComponent(item.search)}`,
      });
    }
  }
  if (!options.length) return null;
  if (mode === 'value') {
    // Only consider the top 6 by relevance so "cheapest" doesn't drift to an unrelated product.
    return options.slice(0, 6).sort((a, b) => a.cost - b.cost)[0];
  }
  return options[0];
}

/** Add live prices to a shopping list produced by lib/planner.js buildShoppingList(). */
export async function priceShoppingList(list, locationId, mode = 'value') {
  const items = await mapLimit(list.items, 4, async (item) => {
    try {
      const products = await searchProducts(item.search, locationId);
      const pick = chooseProduct(products, item, mode);
      if (!pick) return { ...item, priceSource: 'estimate', note: 'Not found at this store, so this is an estimate.' };
      return { ...item, price: pick.cost, packages: pick.qty, packageLabel: pick.size, unitPrice: pick.unitPrice, product: pick, priceSource: 'live' };
    } catch (e) {
      return { ...item, priceSource: 'estimate', note: e.message };
    }
  });
  return {
    items,
    total: items.reduce((s, i) => s + (i.pantry ? 0 : i.price), 0),
    liveCount: items.filter((i) => i.priceSource === 'live').length,
  };
}

async function mapLimit(arr, limit, fn) {
  const out = new Array(arr.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, arr.length) }, async () => {
    while (i < arr.length) { const k = i++; out[k] = await fn(arr[k], k); }
  }));
  return out;
}

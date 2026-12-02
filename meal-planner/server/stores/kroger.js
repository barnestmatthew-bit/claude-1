// Kroger family (Kroger, Ralphs, Fred Meyer, King Soopers, Smith's, Fry's, QFC,
// Dillons, Harris Teeter, Mariano's, Pick 'n Save, Food 4 Less, ...).
// Official API: free keys at developer.kroger.com (scope "product.compact").
// Store-specific shelf and sale prices.

import { cached } from './pricing.js';

const BASE = 'https://api.kroger.com/v1';
let token = null;
let tokenExpires = 0;

export const id = 'kroger';
export const label = 'Kroger family';
export const note = 'Official Kroger API. Store-accurate shelf and sale prices. Needs free API keys.';

export function available() {
  return !!(process.env.KROGER_CLIENT_ID && process.env.KROGER_CLIENT_SECRET);
}
export const unavailableReason = 'Add free KROGER_CLIENT_ID / KROGER_CLIENT_SECRET to .env (see README).';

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

async function api(path, params, retried = false) {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) if (v != null) url.searchParams.set(k, v);
  const res = await fetch(url, { headers: { Authorization: `Bearer ${await getToken()}`, Accept: 'application/json' } });
  if (res.status === 401 && !retried) { token = null; return api(path, params, true); }
  if (!res.ok) throw new Error(`Kroger API ${path} → ${res.status}`);
  return res.json();
}

export async function findStores({ zip, lat, lon, radius = 15, limit = 12 }) {
  const params = { 'filter.limit': limit, 'filter.radiusInMiles': radius };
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

export async function search(term, store) {
  return cached(`kroger|${store.id}|${term}`, 6 * 3600e3, async () => {
    const j = await api('/products', { 'filter.term': term, 'filter.locationId': store.id, 'filter.limit': 10 });
    const out = [];
    for (const p of j.data || []) {
      for (const it of p.items || []) {
        const price = it.price?.promo || it.price?.regular;
        if (!price) continue;
        out.push({
          productId: p.productId,
          description: p.description,
          brand: p.brand,
          size: it.size,
          price,
          regularPrice: it.price?.regular,
          soldBy: it.soldBy === 'WEIGHT' ? 'WEIGHT' : 'UNIT',
          inStock: it.inventory?.stockLevel !== 'TEMPORARILY_OUT_OF_STOCK',
          image: p.images?.find((im) => im.featured)?.sizes?.find((sz) => sz.size === 'thumbnail')?.url,
          url: p.productPageURI ? `https://www.kroger.com${p.productPageURI}` : `https://www.kroger.com/search?query=${encodeURIComponent(term)}`,
        });
      }
    }
    return out;
  });
}

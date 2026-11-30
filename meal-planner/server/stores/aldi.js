// Aldi (US): reads the product-search service aldi.us's own pages use.
// Aldi prices are nearly the same at every store in a region.
//
// Unofficial and EXPERIMENTAL: the response format here is from aldi.us's
// public site and may change. On failure the app falls back to your price book.

import { cached, StoreBlockedError, BROWSER_HEADERS } from './pricing.js';

const BASE = 'https://api.aldi.us';

export const id = 'aldi';
export const label = 'Aldi';
export const note = 'Reads aldi.us public product search. Experimental, so it may stop working.';
export const available = () => process.env.DISABLE_ALDI !== '1';

async function get(path, params) {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) if (v != null && v !== '') url.searchParams.set(k, v);
  let res;
  try {
    res = await fetch(url, { headers: { ...BROWSER_HEADERS, Origin: 'https://www.aldi.us', Referer: 'https://www.aldi.us/' }, signal: AbortSignal.timeout(15_000) });
  } catch (e) {
    throw new StoreBlockedError(`Couldn't reach Aldi (${e.cause?.code || e.message}).`);
  }
  if ([401, 403, 429].includes(res.status)) throw new StoreBlockedError(`Aldi refused the request (${res.status}). Use your price book for Aldi.`);
  if (!res.ok) throw new StoreBlockedError(`Aldi's product service returned ${res.status}; it may have changed.`);
  return res.json();
}

export async function findStores({ zip, lat, lon }) {
  try {
    const j = await get('/v2/service-points', { serviceType: 'walk-in', zipCode: zip, latitude: lat, longitude: lon, includeNearbyServicePoints: 'true', limit: 8 });
    const list = (j.data || j.servicePoints || []).slice(0, 8);
    if (list.length) {
      return list.map((s) => ({
        id: String(s.id || s.servicePointId),
        zip,
        name: `Aldi ${s.name || s.address?.city || ''}`.trim(),
        chain: 'ALDI',
        address: [s.address?.address1 || s.address?.street, s.address?.city, s.address?.regionCode || s.address?.state, s.address?.zipCode].filter(Boolean).join(', '),
      }));
    }
  } catch { /* fall through to area pricing */ }
  if (!zip) throw new Error('Enter a ZIP code for Aldi prices.');
  return [{ id: '', zip, name: `Aldi near ${zip}`, chain: 'ALDI', address: 'Regional Aldi prices' }];
}

/** Normalise one product-search result. Exported for tests. */
export function toProduct(p) {
  const cents = p.price?.amountRelevant ?? p.price?.amount;
  const price = typeof cents === 'number' ? (Number.isInteger(cents) && cents > 50 ? cents / 100 : cents) : parseFloat(String(p.price?.amountRelevantDisplay || '').replace(/[^\d.]/g, '')) || null;
  const perLb = /\/\s*lb/i.test(p.price?.amountRelevantDisplay || '') || /per lb/i.test(p.sellingSize || '');
  return {
    productId: p.sku,
    description: p.name,
    brand: p.brandName || '',
    size: perLb ? '1 lb' : p.sellingSize || '',
    price,
    regularPrice: p.price?.wasPriceDisplay ? parseFloat(p.price.wasPriceDisplay.replace(/[^\d.]/g, '')) : price,
    soldBy: perLb ? 'WEIGHT' : 'UNIT',
    image: p.assets?.[0]?.url?.replace('{width}', '200').replace('{slug}', p.urlSlugText || 'product'),
    url: p.urlSlugText ? `https://www.aldi.us/product/${p.urlSlugText}-${p.sku}` : `https://www.aldi.us/results?q=${encodeURIComponent(p.name)}`,
  };
}

export async function search(term, store) {
  return cached(`aldi|${store.id || store.zip}|${term}`, 12 * 3600e3, async () => {
    const j = await get('/v3/product-search', { currency: 'USD', serviceType: 'walk-in', q: term, limit: 12, offset: 0, sort: 'relevance', servicePoint: store.id || undefined });
    if (!Array.isArray(j.data)) throw new StoreBlockedError('Aldi\'s product search has changed, so live Aldi prices are unavailable.');
    return j.data.map(toProduct).filter((p) => p.price);
  });
}

// Target: reads the same product-search service target.com's own pages use
// (no account or key needed). Prices are for the store you pick.
//
// This is not an official, documented API. Target can change or block it at
// any time; when that happens the app falls back to your price book and estimates.

import { cached, StoreBlockedError, BROWSER_HEADERS } from './pricing.js';
import { randomBytes } from 'node:crypto';

// The public key target.com's own web pages send with these requests.
const KEY = () => process.env.TARGET_API_KEY || '9f36aeafbe60771e321a7cc95a78140772ab3e96';
const BASE = 'https://redsky.target.com/redsky_aggregations/v1/web';
const visitor = randomBytes(16).toString('hex').toUpperCase();

export const id = 'target';
export const label = 'Target';
export const note = 'Reads target.com\'s public product search. Store-specific prices. Unofficial, so it may stop working.';
export const available = () => process.env.DISABLE_TARGET !== '1';

async function get(path, params) {
  const url = new URL(`${BASE}/${path}`);
  for (const [k, v] of Object.entries({ key: KEY(), channel: 'WEB', ...params })) if (v != null) url.searchParams.set(k, v);
  let res;
  try {
    res = await fetch(url, { headers: { ...BROWSER_HEADERS, Origin: 'https://www.target.com', Referer: 'https://www.target.com/' }, signal: AbortSignal.timeout(15_000) });
  } catch (e) {
    throw new StoreBlockedError(`Couldn't reach Target (${e.cause?.code || e.message}).`);
  }
  if (res.status === 401 || res.status === 403 || res.status === 429) throw new StoreBlockedError(`Target refused the request (${res.status}). Try again later, or use your price book.`);
  if (!res.ok) throw new Error(`Target returned ${res.status}`);
  return res.json();
}

export async function findStores({ zip, lat, lon }) {
  if (!zip && !(lat && lon)) throw new Error('Enter a ZIP code to find Target stores.');
  const j = await get('nearby_stores_v1', { limit: 8, within: 25, place: zip || `${lat},${lon}` });
  const stores = j?.data?.nearby_stores?.stores || [];
  return stores.map((s) => ({
    id: String(s.store_id),
    name: `Target ${s.location_name || ''}`.trim(),
    chain: 'TARGET',
    zip: s.mailing_address?.postal_code?.slice(0, 5) || zip,
    address: [s.mailing_address?.address_line1, s.mailing_address?.city, s.mailing_address?.region, s.mailing_address?.postal_code].filter(Boolean).join(', '),
  }));
}

function money(v) {
  if (typeof v === 'number') return v;
  const m = String(v ?? '').match(/\d+(?:\.\d+)?/);
  return m ? +m[0] : null;
}

/** Normalise one plp_search_v2 product. Exported for tests. */
export function toProduct(p) {
  const title = (p.item?.product_description?.title || '').replace(/&#\d+;/g, (e) => String.fromCharCode(+e.slice(2, -1))).replace(/&amp;/g, '&');
  const price = money(p.price?.current_retail) ?? money(p.price?.current_retail_min) ?? money(p.price?.formatted_current_price);
  const reg = money(p.price?.reg_retail) ?? money(p.price?.formatted_comparison_price);
  const perLb = /\/\s*lb|per pound/i.test(`${p.price?.formatted_current_price || ''} ${p.price?.formatted_current_price_type || ''}`);
  const size = title.split(/\s+-\s+/).slice(1).find((part) => /\d|each/i.test(part)) || '';
  return {
    productId: p.tcin,
    description: title.split(/\s+-\s+/)[0],
    brand: p.item?.primary_brand?.name || '',
    size: perLb ? '1 lb' : size,
    price,
    regularPrice: reg && reg > price ? reg : price,
    soldBy: perLb ? 'WEIGHT' : 'UNIT',
    image: p.item?.enrichment?.image_info?.primary_image?.url || p.item?.enrichment?.images?.primary_image_url,
    url: p.item?.enrichment?.buy_url || `https://www.target.com/p/-/A-${p.tcin}`,
  };
}

export async function search(term, store) {
  return cached(`target|${store.id}|${term}`, 6 * 3600e3, async () => {
    const j = await get('plp_search_v2', {
      keyword: term, count: 12, offset: 0, page: `/s/${term}`, platform: 'desktop',
      default_purchasability_filter: 'true', include_sponsored: 'false',
      pricing_store_id: store.id, store_ids: store.id, scheduled_delivery_store_id: store.id,
      visitor_id: visitor, zip: store.zip,
    });
    if (!j?.data?.search) throw new StoreBlockedError('Target\'s search response has changed, so live Target prices are unavailable.');
    return (j.data.search.products || []).map(toProduct).filter((p) => p.price);
  });
}

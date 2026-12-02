// Store registry: every place the app can get prices from.

import * as kroger from './kroger.js';
import * as target from './target.js';
import * as walmart from './walmart.js';
import * as aldi from './aldi.js';
import * as costco from './costco.js';
import * as foodlion from './foodlion.js';
import * as harristeeter from './harristeeter.js';
import * as book from './pricebook.js';
import { priceList } from './pricing.js';

export const PROVIDERS = { kroger, harristeeter, target, walmart, costco, aldi, foodlion };

/** Whether a chain looks up live prices right now (chains without a feed use your price book and estimates). */
const isLive = (p) => !!(p && p.available() && typeof p.search === 'function' && (p.live ? p.live() : true));

export function providerList() {
  return Object.values(PROVIDERS).map((p) => ({
    id: p.id, label: p.label, note: p.note, available: p.available(), live: isLive(p), reason: p.available() ? null : p.unavailableReason,
  }));
}

/**
 * Price a list at one store.
 * store: { provider: 'target'|'kroger'|'walmart'|'aldi'|'custom', id, zip, name }
 * userId: whose price book to use.
 */
export async function priceAtStore(list, store, mode, userId) {
  const key = book.storeKey(store.provider, store.id, store.name);
  const mine = userId ? await book.itemsFor(userId, key) : {};
  const p = PROVIDERS[store.provider];
  const search = isLive(p) ? (term) => p.search(term, store) : null;
  const result = await priceList(list, { search, book: mine, mode });
  return { ...result, storeKey: key, provider: store.provider, storeName: store.name, source: search ? store.provider : 'book' };
}

/**
 * Price the same list at several stores near a ZIP (first store of each chain,
 * plus every store in your price book) so you can see which is cheapest.
 */
export async function compareStores(list, { zip, lat, lon, mode, skip = [] }, userId) {
  const jobs = [];
  const all = userId ? await book.load(userId) : { stores: {} };
  for (const p of Object.values(PROVIDERS)) {
    if (!p.available() || skip.includes(p.id)) continue;
    jobs.push((async () => {
      try {
        // A chain without live prices only joins the comparison once you have prices of your own there.
        if (!isLive(p) && !Object.keys(all.stores[book.storeKey(p.id, '', p.label)]?.items || {}).length) return null;
        const stores = await p.findStores({ zip, lat, lon });
        if (!stores.length) return { provider: p.id, label: p.label, error: 'No stores nearby' };
        const s = { ...stores[0], provider: p.id, zip: stores[0].zip || zip };
        const r = await priceAtStore(list, s, mode, userId);
        return { provider: p.id, label: p.label, store: s, total: r.total, live: r.liveCount, mine: r.mineCount, count: r.items.length, error: r.liveCount || (!isLive(p) && r.mineCount) ? null : r.error || 'No live prices found' };
      } catch (e) {
        return { provider: p.id, label: p.label, error: e.message };
      }
    })());
  }
  for (const [key, s] of Object.entries(all.stores)) {
    if (!key.startsWith('custom:')) continue;
    jobs.push((async () => {
      const store = { provider: 'custom', id: null, name: s.name };
      const r = await priceAtStore(list, store, mode, userId);
      return { provider: 'custom', label: s.name, store, total: r.total, live: 0, mine: r.mineCount, count: r.items.length, error: null };
    })());
  }
  return (await Promise.all(jobs)).filter(Boolean);
}

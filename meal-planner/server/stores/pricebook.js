// Your own prices, per store: from scanned receipts or typed in on the grocery
// list. Works for any store (Costco, Publix, H-E-B, Trader Joe's, a local market)
// and always reflects what you actually paid. Each user has their own price book,
// saved in the database (see server/db.js).

import { prices } from '../db.js';

export async function load(userId) {
  return prices.load(userId);
}

/** Stable key for a store: "target:1234", or "custom:costco-eastgate" for stores without live prices. */
export function storeKey(provider, storeId, name) {
  if (provider && provider !== 'custom') return `${provider}:${storeId || 'area'}`;
  return `custom:${String(name || 'my-store').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'my-store'}`;
}

export async function itemsFor(userId, key) {
  return prices.load(userId).stores[key]?.items || {};
}

/** Add or update prices. entries: [{ key, price, grams, label, source }] */
export async function setPrices(userId, key, name, entries) {
  const book = prices.load(userId);
  const store = (book.stores[key] ??= { name: name || key, items: {} });
  if (name) store.name = name;
  for (const e of entries) {
    if (!e.key || !(+e.price > 0)) continue;
    store.items[e.key] = {
      price: Math.round(+e.price * 100) / 100,
      grams: +e.grams > 0 ? +e.grams : null,
      label: String(e.label || '').slice(0, 40),
      source: e.source === 'receipt' ? 'receipt' : 'manual',
      date: new Date().toISOString(),
    };
  }
  prices.putStore(userId, key, store);
  return store;
}

export async function removePrice(userId, key, itemKey) {
  const store = prices.load(userId).stores[key];
  if (!store) return;
  delete store.items[itemKey];
  prices.putStore(userId, key, store);
}

export async function removeStore(userId, key) {
  prices.removeStore(userId, key);
}

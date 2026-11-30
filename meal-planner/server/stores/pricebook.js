// Your own prices, per store: from scanned receipts or typed in on the grocery
// list. Works for any store (Costco, Publix, H-E-B, Trader Joe's, a local market)
// and always reflects what you actually paid. Saved in data/pricebook.json.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../data/pricebook.json');

export async function load() {
  try { return JSON.parse(await readFile(FILE, 'utf8')); } catch { return { stores: {} }; }
}

async function save(book) {
  await mkdir(path.dirname(FILE), { recursive: true });
  await writeFile(FILE, JSON.stringify(book, null, 2));
}

/** Stable key for a store: "target:1234", or "custom:costco-eastgate" for stores without live prices. */
export function storeKey(provider, storeId, name) {
  if (provider && provider !== 'custom') return `${provider}:${storeId || 'area'}`;
  return `custom:${String(name || 'my-store').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'my-store'}`;
}

export async function itemsFor(key) {
  return (await load()).stores[key]?.items || {};
}

/** Add or update prices. entries: [{ key, price, grams, label, source }] */
export async function setPrices(key, name, entries) {
  const book = await load();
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
  await save(book);
  return store;
}

export async function removePrice(key, itemKey) {
  const book = await load();
  if (book.stores[key]) delete book.stores[key].items[itemKey];
  await save(book);
}

export async function removeStore(key) {
  const book = await load();
  delete book.stores[key];
  await save(book);
}

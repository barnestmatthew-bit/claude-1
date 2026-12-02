// Harris Teeter: a Kroger-family chain, so with Kroger API keys (KROGER_CLIENT_ID/SECRET) it gets exact
// shelf and sale prices for the Harris Teeter you pick. Without keys, it works like Costco and Food Lion:
// your receipts plus estimates.

import * as kroger from './kroger.js';
import { bookChain } from './bookchain.js';

const book = bookChain('harristeeter', 'Harris Teeter', '');
export const id = 'harristeeter';
export const label = 'Harris Teeter';
export const available = () => true;
export const live = () => kroger.available();
export const note = 'Official Kroger API once Kroger keys are added (exact shelf and sale prices); until then, your receipts plus estimates.';

// Kroger's location data tags Harris Teeter stores with the chain code HART.
export const isHT = (s) => /harris\s*teeter/i.test(`${s.chain || ''} ${s.name || ''}`) || /^(HT|HART)$/i.test(s.chain || '');

export async function findStores(q) {
  if (!live()) return book.findStores(q);
  // Up to 100 miles: Harris Teeters cluster in a few areas, and Kroger lists the nearest stores first.
  const all = await kroger.findStores({ ...q, radius: 100, limit: 200 });
  const ht = all.filter(isHT).slice(0, 12);
  if (!ht.length) throw new Error('No Harris Teeter within 100 miles of that ZIP.');
  return ht;
}

export async function search(term, store) {
  const found = await kroger.search(term, store);
  // Same product pages, on Harris Teeter's own site.
  return found.map((p) => ({ ...p, url: String(p.url || '').replace('https://www.kroger.com', 'https://www.harristeeter.com') }));
}

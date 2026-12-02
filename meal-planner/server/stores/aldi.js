// Aldi (US). Aldi's old product-search service (api.aldi.us) shut down when aldi.us moved onto Instacart in
// March 2026, and the new site has no public price feed. So Aldi is priced from your price book (scan an
// Aldi receipt) plus estimates, and ordering goes through aldi.us, Instacart, DoorDash or Uber Eats
// (lib/shop-links.js).

import { bookChain } from './bookchain.js';

const c = bookChain('aldi', 'Aldi', 'Prices from your Aldi receipts, plus estimates. Aldi prices are nearly the same across a region.');
export const { id, label, note, available, live, findStores } = c;

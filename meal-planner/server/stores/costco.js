// Costco. No public price feed (costco.com blocks automated requests, and warehouse prices differ from
// costco.com's). Priced from your Costco receipts plus estimates.
import { bookChain } from './bookchain.js';
const c = bookChain('costco', 'Costco', 'Prices from your Costco receipts, plus estimates. Scan a receipt to make it exact.');
export const { id, label, note, available, live, findStores } = c;

// Food Lion. foodlion.com blocks automated requests and has no public API, so it's priced from your Food
// Lion receipts plus estimates.
import { bookChain } from './bookchain.js';
const c = bookChain('foodlion', 'Food Lion', 'Prices from your Food Lion receipts, plus estimates. Scan a receipt to make it exact.');
export const { id, label, note, available, live, findStores } = c;

// A chain with no live price feed (Costco, Food Lion, Aldi since its site moved to Instacart, and Harris
// Teeter until Kroger keys are added). Prices come from your price book (scanned receipts and prices you
// type in) for that chain, and estimates fill the gaps. One price book per chain ("costco:area"), since
// these chains price nearly the same across a region.

export function bookChain(id, label, note) {
  return {
    id, label, note,
    available: () => true,
    live: () => false,
    async findStores({ zip } = {}) {
      return [{ id: '', zip, name: label, chain: label.toUpperCase(), address: 'Your prices from receipts, plus estimates' }];
    },
  };
}

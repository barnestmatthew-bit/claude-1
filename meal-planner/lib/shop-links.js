// Where you can get each store's groceries for pickup or delivery, and how to open each one.
// Shared by the server (tests) and the browser (the "Order it" panel's shop-along sheet).
//
// Most of these services have no public way to fill a cart, so the app opens each item's search on the
// service ("find"), and you tap Add there. Services with no item search (DoorDash, Uber Eats) open the
// store, and the app copies the list for you. Checked by hand on 2026-12-02; availability varies by area.

const q = (s) => encodeURIComponent(s);

export const CHAINS = {
  costco: {
    label: 'Costco',
    note: 'Same-Day and the delivery apps need a Costco membership. No curbside grocery pickup at most warehouses.',
    services: [
      { id: 'costco-sameday', name: 'Costco Same-Day', ways: ['delivery'], tag: 'As fast as 1 hour', home: 'https://sameday.costco.com/', find: (t) => `https://sameday.costco.com/store/costco/s?k=${q(t)}`, note: 'Costco’s own same-day site, powered by Instacart.' },
      { id: 'instacart', name: 'Instacart', ways: ['delivery', 'pickup'], home: 'https://www.instacart.com/store/costco', find: (t) => `https://www.instacart.com/store/costco/s?k=${q(t)}` },
      { id: 'doordash', name: 'DoorDash', ways: ['delivery'], home: 'https://www.doordash.com/search/store/costco/', note: 'Link your Costco membership in DoorDash.' },
      { id: 'ubereats', name: 'Uber Eats', ways: ['delivery'], home: 'https://www.ubereats.com/search?q=Costco', note: 'Add your Costco membership number in Uber Eats.' },
      { id: 'costco-2day', name: 'Costco.com 2-Day', ways: ['shipping'], tag: 'Pantry & bulk', home: 'https://www.costco.com/grocery-household.html', find: (t) => `https://www.costco.com/s?keyword=${q(t)}`, note: 'Shipped in about two days. Best for pantry staples, not fresh food.' },
    ],
  },
  harristeeter: {
    label: 'Harris Teeter',
    note: 'Harris Teeter is part of the Kroger family.',
    services: [
      { id: 'ht', name: 'Harris Teeter', ways: ['pickup', 'delivery'], tag: 'ExpressLane pickup', home: 'https://www.harristeeter.com/', find: (t) => `https://www.harristeeter.com/search?query=${q(t)}&searchType=default_search`, note: 'Harris Teeter’s own pickup (ExpressLane) and delivery.' },
      { id: 'ubereats', name: 'Uber Eats', ways: ['delivery'], home: 'https://www.ubereats.com/search?q=Harris%20Teeter', note: 'Where available (Kroger brands joined Uber Eats in 2026).' },
    ],
  },
  aldi: {
    label: 'Aldi',
    note: 'Aldi’s website and app run on Instacart, so prices match across both.',
    services: [
      { id: 'aldi', name: 'Aldi', ways: ['pickup', 'delivery'], tag: 'Curbside', home: 'https://www.aldi.us/', find: (t) => `https://www.aldi.us/store/aldi/s?k=${q(t)}`, note: 'Aldi’s own site: curbside pickup or delivery.' },
      { id: 'instacart', name: 'Instacart', ways: ['delivery', 'pickup'], home: 'https://www.instacart.com/store/aldi', find: (t) => `https://www.instacart.com/store/aldi/s?k=${q(t)}` },
      { id: 'doordash', name: 'DoorDash', ways: ['delivery'], home: 'https://www.doordash.com/search/store/aldi/' },
      { id: 'ubereats', name: 'Uber Eats', ways: ['delivery'], home: 'https://www.ubereats.com/search?q=Aldi' },
    ],
  },
  foodlion: {
    label: 'Food Lion',
    services: [
      { id: 'foodlion', name: 'Food Lion To Go', ways: ['pickup', 'delivery'], home: 'https://foodlion.com/', find: (t) => `https://foodlion.com/product-search/${q(t)}`, note: 'Food Lion’s own pickup and home delivery.' },
      { id: 'instacart', name: 'Instacart', ways: ['delivery', 'pickup'], home: 'https://www.instacart.com/store/food-lion', find: (t) => `https://www.instacart.com/store/food-lion/s?k=${q(t)}` },
      { id: 'doordash', name: 'DoorDash', ways: ['delivery'], home: 'https://www.doordash.com/search/store/food%20lion/' },
      { id: 'ubereats', name: 'Uber Eats', ways: ['delivery'], home: 'https://www.ubereats.com/search?q=Food%20Lion' },
    ],
  },
};

export const WAY_LABEL = { pickup: 'Pickup', delivery: 'Delivery', shipping: 'Shipping' };

/** What to type into a store's search for a list item: "Chicken breast, boneless" → "chicken breast". */
export function searchTerm(item) {
  return String(item?.name || '').split(/[,(]/)[0].trim().toLowerCase();
}

/** The list as plain text, for pasting into an app's notes or search (DoorDash, Uber Eats). */
export function listText(items) {
  return items.map((i) => `• ${String(i.name).split(',')[0].trim()}${i.amount ? ` (${i.amount})` : ''}`).join('\n');
}

export const chainFor = (provider) => (CHAINS[provider] ? provider : null);

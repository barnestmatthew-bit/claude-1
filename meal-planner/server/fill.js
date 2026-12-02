// "Fill my cart": the member's own bookmark (public/fill.js, built into the bookmark by the app) adds the grocery
// list to their cart on a store's website, using that site's own requests in their own browser session. The list
// travels in the store's address and the clipboard, so the server's part is small: the ordering terms gate
// (server/index.js) and a record that a hand-off happened. Nothing here signs in to a store or sees store accounts.

export const FILL_SITES = {
  foodlion: { label: 'Food Lion' },
  aldi: { label: 'Aldi' },
  'costco-sameday': { label: 'Costco Same-Day' },
};

export const isFillSite = (site) => Object.hasOwn(FILL_SITES, site);

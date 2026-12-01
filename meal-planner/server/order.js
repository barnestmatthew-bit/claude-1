// Ordering: send the grocery list somewhere you can check out for delivery or pickup.
//
//   Instacart  POST /idp/v1/products/products_link (Instacart Developer Platform). Builds a shopping-list page;
//              the shopper picks a store, then delivery or pickup, and checks out on Instacart.
//              Needs INSTACART_API_KEY (dashboard.instacart.com). INSTACART_ENV=development uses the dev server.
//   Walmart    walmart.com/sc/cart/addToCart?items=ID_QTY,... (Walmart's documented add-to-cart link).
//              No key needed. Only lines priced at Walmart (with a real item id) can go in; pickup or delivery
//              is chosen in Walmart's checkout.
//   Kroger     PUT /v1/cart/add with modality PICKUP or DELIVERY, on the member's own Kroger account
//              (OAuth authorization code, scope cart.basic:write). Needs KROGER_CLIENT_ID/SECRET.

const KROGER = 'https://api.kroger.com/v1';

export const instacartOn = () => !!process.env.INSTACART_API_KEY;
export const krogerOn = () => !!(process.env.KROGER_CLIENT_ID && process.env.KROGER_CLIENT_SECRET);
const instacartBase = () => (process.env.INSTACART_ENV === 'development' ? 'https://connect.dev.instacart.tools' : 'https://connect.instacart.com');

/** Items still to buy, as the browser sends them (from the priced or estimated list). */
export function toBuy(items, have = {}) {
  return (Array.isArray(items) ? items : []).filter((i) => i && i.name && !have[i.key]).slice(0, 200);
}

// Instacart understands these units (docs: units_of_measurement); anything else is sent as packages.
const UNIT = [
  [/^(lb|lbs|pound|pounds)\b/i, 'lb'], [/^(oz|ounce|ounces)\b/i, 'oz'], [/^(fl ?oz)\b/i, 'fl oz container'],
  [/^(g|gram|grams)\b/i, 'g'], [/^(kg|kilograms?)\b/i, 'kg'], [/^(gal|gallons?)\b/i, 'gallon'],
  [/^(qt|quarts?)\b/i, 'quart'], [/^(pt|pints?)\b/i, 'pint'], [/^(l|liters?|litres?)\b/i, 'liter'], [/^(ml)\b/i, 'ml'],
  [/^(ct|count|each|ea|pk|pack)\b/i, 'each'], [/^(bunch(es)?)\b/i, 'bunch'], [/^(heads?)\b/i, 'head'], [/^(cans?)\b/i, 'can'],
];

/** "2 × 16 oz", "3 lb bag", "12 ct" → an Instacart measurement for the whole amount to buy. */
export function measurement(item) {
  const packages = Math.max(1, Math.round(+item.packages || 1));
  const label = String(item.product?.size || item.packageLabel || '').trim().toLowerCase();
  const m = label.match(/^(\d+(?:\.\d+)?)\s*([a-z ]+)/);
  if (m) {
    const unit = UNIT.find(([re]) => re.test(m[2].trim()))?.[1];
    if (unit) return unit === 'each' ? { quantity: packages * +m[1], unit: 'each' } : { quantity: Math.round(packages * +m[1] * 100) / 100, unit };
  }
  return { quantity: packages, unit: packages === 1 ? 'package' : 'packages' };
}

export function instacartPayload(items, { title, linkback }) {
  return {
    title: String(title || 'Groceries').slice(0, 120),
    link_type: 'shopping_list',
    expires_in: 30,
    landing_page_configuration: linkback ? { partner_linkback_url: linkback } : undefined,
    line_items: items.map((i) => {
      const name = String(i.name).split(',')[0].trim(); // "Chicken breast, boneless" → the search term
      return { name, display_text: i.amount ? `${name} (${i.amount})` : name, line_item_measurements: [measurement(i)] };
    }),
  };
}

export async function instacartLink(items, opts) {
  if (!instacartOn()) throw Object.assign(new Error('Instacart is not set up yet. The app owner can add an Instacart API key on the setup page.'), { status: 503 });
  if (!items.length) throw Object.assign(new Error('Nothing left to buy on the list.'), { status: 400 });
  const res = await fetch(`${instacartBase()}/idp/v1/products/products_link`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.INSTACART_API_KEY}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(instacartPayload(items, opts)),
    signal: AbortSignal.timeout(15000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.products_link_url) {
    console.warn('[instacart]', res.status, JSON.stringify(body).slice(0, 300));
    throw Object.assign(new Error(res.status === 401 || res.status === 403 ? 'Instacart rejected the API key. Check it on the setup page.' : 'Instacart could not build the list right now. Try again shortly.'), { status: 502 });
  }
  return body.products_link_url;
}

/** Walmart's numeric item id, from the product we priced (its id or the end of its walmart.com/ip/... link). */
export function walmartItemId(p) {
  if (!p) return null;
  if (/^\d{4,15}$/.test(String(p.productId || ''))) return String(p.productId);
  const m = String(p.url || '').match(/walmart\.com\/ip\/(?:[^/?#]+\/)?(\d{4,15})(?:[/?#]|$)/);
  return m ? m[1] : null;
}

export function walmartCartUrl(items) {
  const parts = [], skipped = [];
  for (const i of items) {
    const id = walmartItemId(i.product);
    if (!id) { skipped.push(i.name); continue; }
    const qty = i.product?.soldBy === 'WEIGHT' ? 1 : Math.max(1, Math.round(+i.packages || 1));
    parts.push(`${id}_${qty}`);
  }
  return { url: parts.length ? `https://www.walmart.com/sc/cart/addToCart?items=${parts.join(',')}` : null, included: parts.length, skipped };
}

// ---------------------------------------------------------------- Kroger cart (the member's own account)
export function krogerAuthUrl(redirectUri, state) {
  const q = new URLSearchParams({ client_id: process.env.KROGER_CLIENT_ID, redirect_uri: redirectUri, response_type: 'code', scope: 'cart.basic:write profile.compact', state });
  return `${KROGER}/connect/oauth2/authorize?${q}`;
}

async function krogerToken(params) {
  const auth = Buffer.from(`${process.env.KROGER_CLIENT_ID}:${process.env.KROGER_CLIENT_SECRET}`).toString('base64');
  const res = await fetch(`${KROGER}/connect/oauth2/token`, {
    method: 'POST', headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params), signal: AbortSignal.timeout(15000),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.access_token) { console.warn('[kroger oauth]', res.status, j.error || ''); throw Object.assign(new Error('Kroger sign-in failed. Try connecting again.'), { status: 502 }); }
  return { access: j.access_token, refresh: j.refresh_token || params.refresh_token || null, expiresAt: Date.now() + (j.expires_in || 1800) * 1000 };
}
export const krogerExchange = (code, redirectUri) => krogerToken({ grant_type: 'authorization_code', code, redirect_uri: redirectUri });
export const krogerRefresh = (refresh) => krogerToken({ grant_type: 'refresh_token', refresh_token: refresh });

/** Kroger's productId is the item's 13-digit UPC. */
export function krogerCartItems(items, modality) {
  const out = [], skipped = [];
  for (const i of items) {
    const upc = String(i.product?.upc || i.product?.productId || '');
    if (!/^\d{12,14}$/.test(upc)) { skipped.push(i.name); continue; }
    out.push({ upc, quantity: Math.max(1, Math.round(+i.packages || 1)), modality: modality === 'DELIVERY' ? 'DELIVERY' : 'PICKUP' });
  }
  return { items: out, skipped };
}

export async function krogerAddToCart(accessToken, cartItems) {
  const res = await fetch(`${KROGER}/cart/add`, {
    method: 'PUT', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ items: cartItems }), signal: AbortSignal.timeout(20000),
  });
  if (res.status === 401) throw Object.assign(new Error('expired'), { expired: true });
  if (!res.ok) { console.warn('[kroger cart]', res.status, (await res.text()).slice(0, 200)); throw Object.assign(new Error('Kroger did not accept the items. Try again shortly.'), { status: 502 }); }
}

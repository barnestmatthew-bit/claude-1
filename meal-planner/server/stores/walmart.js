// Walmart: reads the product data embedded in walmart.com search pages.
//
// Walmart has no public price API. Its search pages carry their results as JSON
// (the __NEXT_DATA__ block), which this reads. Prices are walmart.com pickup
// prices for your area, which usually match the store shelf, but not always.
//
// Walmart aggressively blocks automated requests. If plain requests are blocked
// and you've installed Playwright (npm i playwright && npx playwright install chromium),
// set WALMART_BROWSER=1 to load the pages in a real browser instead.
// This is unofficial and can stop working at any time.

import { cached, StoreBlockedError, BROWSER_HEADERS } from './pricing.js';

export const id = 'walmart';
export const label = 'Walmart';
export const note = 'Reads walmart.com search pages (area pricing by ZIP). Walmart often blocks this.';
export const available = () => process.env.DISABLE_WALMART !== '1';

export async function findStores({ zip }) {
  if (!zip) throw new Error('Enter a ZIP code for Walmart prices.');
  // walmart.com prices by area rather than by store page, so a ZIP is enough.
  return [{ id: `zip-${zip}`, zip, name: `Walmart near ${zip}`, chain: 'WALMART', address: 'walmart.com pickup prices for this area' }];
}

/** Pull search results out of a walmart.com search page. Exported for tests. */
export function parseSearchPage(html) {
  if (/Robot or human|px-captcha|blocked/i.test(html) && !html.includes('__NEXT_DATA__')) {
    throw new StoreBlockedError('Walmart blocked the request (bot check). Use your price book for Walmart, or see README → Walmart.');
  }
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) throw new StoreBlockedError('Walmart\'s page layout has changed, so live Walmart prices are unavailable.');
  const data = JSON.parse(m[1]);
  const stacks = data?.props?.pageProps?.initialData?.searchResult?.itemStacks || [];
  const out = [];
  for (const stack of stacks) {
    for (const it of stack.items || []) {
      if (it.__typename && it.__typename !== 'Product') continue;
      const price = it.priceInfo?.currentPrice?.price ?? it.price;
      if (!price || !it.name) continue;
      const perLb = /\/lb|per lb/i.test(`${it.priceInfo?.currentPrice?.priceString || ''} ${it.priceInfo?.unitPrice?.priceString || ''}`) && it.salesUnitType === 'WEIGHT';
      out.push({
        productId: it.usItemId || it.id,
        description: it.name,
        brand: it.brand || '',
        size: perLb ? '1 lb' : '',
        price,
        regularPrice: it.priceInfo?.wasPrice?.price || price,
        soldBy: perLb ? 'WEIGHT' : 'UNIT',
        inStock: it.availabilityStatusV2?.value ? it.availabilityStatusV2.value === 'IN_STOCK' : true,
        image: it.imageInfo?.thumbnailUrl || it.image,
        url: it.canonicalUrl ? `https://www.walmart.com${it.canonicalUrl.split('?')[0]}` : `https://www.walmart.com/search?q=${encodeURIComponent(it.name)}`,
      });
    }
  }
  return out;
}

async function fetchPage(url, zip) {
  if (process.env.WALMART_BROWSER === '1') return fetchWithBrowser(url, zip);
  let res;
  try {
    res = await fetch(url, {
      headers: {
        ...BROWSER_HEADERS,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        Cookie: zip ? `locGuestData=${encodeURIComponent(JSON.stringify({ intent: 'PICKUP', postalCode: { base: zip } }))}` : '',
      },
      signal: AbortSignal.timeout(20_000),
    });
  } catch (e) {
    throw new StoreBlockedError(`Couldn't reach Walmart (${e.cause?.code || e.message}).`);
  }
  if (res.status === 403 || res.status === 429 || res.status === 412) throw new StoreBlockedError(`Walmart blocked the request (${res.status}). Use your price book for Walmart, or see README → Walmart.`);
  return res.text();
}

let browser = null;
async function fetchWithBrowser(url) {
  let pw;
  try { pw = await import('playwright'); } catch {
    throw new StoreBlockedError('WALMART_BROWSER=1 needs Playwright: npm i playwright && npx playwright install chromium');
  }
  browser ??= await pw.chromium.launch({ headless: process.env.WALMART_BROWSER_HEADLESS !== '0' });
  const page = await browser.newPage({ userAgent: BROWSER_HEADERS['User-Agent'] });
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    return await page.content();
  } finally {
    await page.close();
  }
}

export async function search(term, store) {
  return cached(`walmart|${store.zip}|${term}`, 6 * 3600e3, async () => {
    const html = await fetchPage(`https://www.walmart.com/search?q=${encodeURIComponent(term)}`, store.zip);
    return parseSearchPage(html);
  });
}

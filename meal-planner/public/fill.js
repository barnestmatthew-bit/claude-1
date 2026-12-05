// The cart filler. The whole script lives inside the member's "Fill my cart" bookmark (the app builds the bookmark
// from this file: Order panel → Fill cart → setup), so it needs nothing from the app's server while it runs. Some
// store pages (Costco Same-Day) block every request to sites they don't know, so loading it from the app can't work.
// The list arrives in the store's address (#mpfill=<base64url JSON {v, s: site, i: [[name, search, qty]]}>), or,
// if a store's sign-in or guest page drops that, from the clipboard, where the app copied the same text.
// It searches the store for each item, picks the closest plain match, and adds it to the shopper's own cart with
// the site's own requests, in their own browser session. It never signs in, never checks out, and sends nothing
// anywhere but the store's own site.
//
// Sites: Food Lion (foodlion.com), and Instacart-run storefronts: Aldi (aldi.us) and Costco Same-Day.
// These are the sites' private requests, so a site redesign can break a store here; each adapter fails loudly.
(() => {
  if (window.__mpFill) return window.__mpFill.focus();
  const VERSION = 6; // shown in the panel; bump when the bookmark needs reinstalling
  const host = location.hostname.replace(/^www\./, '');

  // ------------------------------------------------------------------ panel
  const box = document.createElement('div');
  box.id = 'mp-fill';
  box.attachShadow({ mode: 'open' }).innerHTML = `<style>
    :host { all: initial; position: fixed; z-index: 2147483647; right: 16px; bottom: 16px; width: min(380px, calc(100vw - 32px)); }
    .p { font: 14px/1.4 -apple-system, system-ui, sans-serif; color: #1d1b16; background: #fdf8ec; border-radius: 22px; box-shadow: 0 18px 50px rgba(0,0,0,.28); overflow: hidden; }
    .h { display: flex; align-items: center; gap: 10px; padding: 14px 16px 8px; }
    .orb { width: 26px; height: 26px; border-radius: 50%; flex: none; background: radial-gradient(circle at 34% 30%, #ffd9a8, #e8742c 50%, #8c3a10); }
    .h b { flex: 1; font-size: 15px; }
    .x { border: 0; background: #efe6d2; width: 30px; height: 30px; border-radius: 50%; cursor: pointer; font-size: 14px; }
    .s { padding: 0 16px 8px; color: #6b6355; font-size: 13px; }
    .m { height: 6px; margin: 0 16px 10px; border-radius: 9px; background: #efe6d2; overflow: hidden; } .m i { display: block; height: 100%; width: 0; background: #e8742c; transition: width .2s; }
    ul { list-style: none; margin: 0; padding: 0 16px; max-height: 42vh; overflow: auto; }
    li { display: flex; gap: 8px; padding: 6px 0; border-top: 1px solid #efe6d2; font-size: 13px; }
    li span:first-child { width: 16px; flex: none; text-align: center; } li em { color: #6b6355; font-style: normal; display: block; font-size: 12px; }
    li a { color: #b4521a; }
    .f { display: flex; gap: 8px; padding: 12px 16px 14px; }
    .f button { flex: 1; min-height: 40px; border: 0; border-radius: 99px; font: 600 14px -apple-system, system-ui, sans-serif; cursor: pointer; background: #1d1b16; color: #fdf8ec; }
    .f button.g { background: #efe6d2; color: #1d1b16; }
  </style><div class="p"><div class="h"><span class="orb"></span><b>Filling your cart</b><small style="color:#9b917f;font-size:11px">v${VERSION}</small><button class="x" aria-label="Close">✕</button></div>
    <div class="s">Getting your list…</div><div class="m"><i></i></div><ul></ul><div class="f" hidden></div></div>`;
  const $ = (s) => box.shadowRoot.querySelector(s);
  document.documentElement.append(box);
  $('.x').onclick = () => { box.remove(); delete window.__mpFill; };
  window.__mpFill = { focus: () => box.scrollIntoView() };
  const status = (t) => { $('.s').textContent = t; };
  const meter = (n, of) => { $('.m i').style.width = `${of ? (n / of) * 100 : 0}%`; };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const line = (icon, html) => { const li = document.createElement('li'); li.innerHTML = `<span>${icon}</span><span>${html}</span>`; $('ul').append(li); li.scrollIntoView({ block: 'nearest' }); return li; };
  const finish = (buttons) => { const f = $('.f'); f.hidden = false; f.innerHTML = ''; for (const [label, fn, ghost] of buttons) { const b = document.createElement('button'); b.textContent = label; if (ghost) b.className = 'g'; b.onclick = fn; f.append(b); } };
  const fail = (msg) => { $('.h b').textContent = 'Couldn’t fill the cart'; status(msg); finish([['Close', () => $('.x').click()]]); };

  // ------------------------------------------------------------------ matching
  const words = (s) => String(s).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w.length > 1).map((w) => w.replace(/(ies)$/, 'y').replace(/(es|s)$/, ''));
  const SKIP = /\b(dog|cat|pet|baby food|candle|shampoo|soap|lotion|gift card)\b/i;
  // Words that mean "a fancier or different product" unless the list asked for them.
  const EXTRA = ['organic', 'flavored', 'cookie', 'dough', 'candy', 'snack', 'cup', 'portable', 'kid', 'mini', 'seasoned', 'marinated', 'breaded', 'frozen', 'dessert', 'flip', 'blend', 'fat free', 'juice', 'soup', 'noodle', 'stuffed', 'sauce', 'dip', 'chip', 'bar', 'butter', 'veggie', 'dressing', 'spread', 'mix', 'seasoning', 'powder', 'cooked', 'instant', 'bowl', 'ready', 'microwavable', 'variety', 'pack'];
  // The stores' own everyday brands: usually the plain, good-value version of a staple.
  const HOUSE = /^(food lion|aldi|kirkland|kirkwood|happy harvest|northern catch|peanut delight|friendly farms|happy farms|millville|l'oven fresh|chef's cupboard|carlini|baker's corner|stonemill|casa mamita|reggano|countryside creamery|southern grove|season's choice|fit & active|nature's nectar|clancy's|usda produce|fresh from the start)\b/i;
  /** The plainest candidate that covers the search words, with the store's own ranking as the tie-breaker. */
  function pick(term, cands) {
    const want = words(term), wanted = new Set(want);
    let best = null, bestScore = -Infinity;
    cands.forEach((c, i) => {
      if (!c || c.out || SKIP.test(c.name)) return;
      const name = words(c.name), have = new Set(name);
      const hit = want.filter((w) => have.has(w)).length;
      if (!hit || hit / want.length < 0.5) return;
      const brand = new Set(words(c.brand || ''));
      const extra = name.filter((w) => !wanted.has(w) && !brand.has(w)).length;
      const fancy = EXTRA.filter((x) => words(x).every((w) => have.has(w)) && !words(x).every((w) => wanted.has(w))).length;
      const phrase = want.length > 1 && ` ${name.join(' ')} `.includes(` ${want.join(' ')} `) ? 0.3 : 0; // "baby spinach" together, not "baby bella … spinach"
      const score = hit / want.length + phrase + (HOUSE.test(c.brand || c.name) ? 0.1 : 0) - extra * 0.02 - fancy * 0.5 - i * 0.01;
      if (score > bestScore) { best = c; bestScore = score; }
    });
    return bestScore >= 0.6 ? best : null; // a doubtful match is left for you, not put in the cart
  }
  const label = (brand, name) => (brand && !String(name).toLowerCase().startsWith(String(brand).toLowerCase()) ? `${brand} ${name}` : String(name));

  async function pool(list, n, fn) {
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { const k = i++; await fn(list[k], k); } }));
  }
  async function json(url, opts = {}) {
    const r = await fetch(url, { credentials: 'include', ...opts, headers: { Accept: 'application/json', ...(opts.body ? { 'Content-Type': 'application/json' } : {}), ...(opts.headers || {}) } });
    // A store that wants to check a person is there answers with a block or a web page instead of data. The filler
    // stops right there and leaves the check to the shopper; it never tries to answer it or get round it.
    const page = !/json/i.test(r.headers.get('content-type') || '');
    if (r.status === 403 || r.status === 429 || (r.ok && page)) throw Object.assign(new Error('check'), { check: true });
    if (!r.ok) throw new Error(`${r.status} from ${new URL(url, location.href).pathname}`);
    return r.json();
  }

  // ------------------------------------------------------------------ Food Lion (Ahold Delhaize's site)
  const foodLion = {
    async setup() {
      const user = await json('/api/v1.0/current/user');
      const userId = user.userId || 2;
      const cartId = localStorage.getItem('ActiveCart') || (document.cookie.match(/(?:^|; )cartId=(\d+)/) || [])[1];
      if (!cartId) throw new Error('Pick your store on Food Lion (or add any one item), then tap the bookmark again.');
      let sl = null;
      try { sl = (await json('/api/v1/cart/cartByCartId', { method: 'POST', body: JSON.stringify({ cartId: String(cartId), includeServiceLocation: true }) })).body?.serviceLocationId; } catch { /* try the profile */ }
      if (!sl) sl = (await json(`/api/v6.0/user/${userId}/profile`)).response?.refData?.customerDefaultDeliveryServiceLocation?.serviceLocationId;
      if (!sl) throw new Error('Pick your Food Lion store first, then tap the bookmark again.');
      return { userId, cartId: String(cartId), sl, store: String(sl) };
    },
    // As light as it can be: one search at a time, small result pages, and remembered matches skip the search.
    lanes: 1,
    async search(ctx, term) {
      const q = new URLSearchParams({ sort: 'bestMatch asc', filter: '', start: '0', rows: '8', flags: 'true', keywords: term, nutrition: 'false', facetExcludeFilter: 'true', semanticSearch: 'false', platform: 'web', includeSponsoredProducts: 'false' });
      const j = await json(`/api/v6.0/products/${ctx.userId}/${ctx.sl}?${q}`);
      return (j.response?.products || []).map((p) => ({ id: p.prodId, brand: p.brand, name: label(p.brand, p.name), size: p.size, price: p.price, out: p.flags?.outOfStock || p.flags?.longTermOutOfStock }));
    },
    async add(ctx, picks) {
      const done = [];
      for (const { item, match } of picks) {
        const r = await json('/api/v1/cart/item', { method: 'PUT', body: JSON.stringify({ cartId: ctx.cartId, productId: match.id, quantity: item.qty }) })
          .catch((e) => { if (e.check) throw Object.assign(e, { done }); return { error: e.message }; });
        done.push(r?.result === 'SUCCESS' || r?.body?.product?.code === 'SUCCESS');
      }
      return done;
    },
    cart: '/cart',
  };

  // ------------------------------------------------------------------ Instacart storefronts (Aldi, Costco Same-Day)
  const instacart = {
    async setup() {
      // Persisted-query ids come from the site's own published list, so a new site build keeps working.
      const names = [...performance.getEntriesByType('resource').map((e) => e.name), ...[...document.scripts].map((s) => s.src)];
      let hashUrl = names.find((n) => /operation-hashes.*\.js/.test(n));
      if (!hashUrl) {
        // Not loaded yet (Costco's home page): the site's startup file names it.
        for (const rt of names.filter((n) => /runtime\.webpack_bundle.*\.js/.test(n))) {
          const t = await fetch(rt).then((r) => r.text()).catch(() => '');
          const id = (t.match(/(\d+):"operation-hashes"/) || [])[1];
          const h = id && (t.match(new RegExp(`${id}:"([0-9a-f]{12,})"`)) || [])[1];
          if (h) { hashUrl = rt.replace(/[^/]+$/, '') + `operation-hashes-${h}-v3.webpack_chunk.js`; break; }
        }
      }
      if (!hashUrl) throw new Error('This page hasn’t finished loading. Wait a moment, then tap the bookmark again.');
      const text = await (await fetch(hashUrl)).text();
      const H = (n) => (text.match(new RegExp(`"${n}":"([0-9a-f]{64})"`)) || [])[1];
      const hash = { search: H('SearchResultsPlacements'), items: H('Items'), cart: H('ActiveCartId'), update: H('UpdateCartItemsMutation') };
      if (Object.values(hash).some((h) => !h)) throw new Error('This store changed its site, so the filler needs an update.');
      // The shop, zone and ZIP the page is using, from its own requests.
      let shop = null;
      for (const n of names) {
        if (!/graphql\?/.test(n)) continue;
        try {
          const v = JSON.parse(new URL(n).searchParams.get('variables') || '{}');
          if (v.shopId && v.zoneId && v.postalCode) { shop = { shopId: String(v.shopId), zoneId: String(v.zoneId), postalCode: String(v.postalCode) }; break; }
        } catch { /* not this one */ }
      }
      if (!shop) {
        // Open a search once so the page reveals its store, then come back.
        sessionStorage.setItem('mpfill-resume', '1');
        location.href = `${location.pathname.split('/').slice(0, 3).join('/')}/s?k=milk${location.hash}`;
        throw Object.assign(new Error('Finding your store… tap the bookmark again when the page loads.'), { soft: true });
      }
      const gql = (op, vars) => json(`/graphql?operationName=${op}&variables=${encodeURIComponent(JSON.stringify(vars))}&extensions=${encodeURIComponent(JSON.stringify({ persistedQuery: { version: 1, sha256Hash: hash[{ SearchResultsPlacements: 'search', Items: 'items', ActiveCartId: 'cart' }[op]] } }))}`);
      const basket = (await gql('ActiveCartId', { addressId: null, shopId: shop.shopId })).data?.shopBasket;
      if (!basket?.cartId) throw new Error('Couldn’t find your cart on this site. Sign in or pick delivery/pickup, then tap the bookmark again.');
      return { hash, shop, gql, cartId: basket.cartId, cartType: basket.cartType || 'grocery', store: shop.shopId };
    },
    async search(ctx, term) {
      const v = { action: null, query: term, pageViewId: crypto.randomUUID(), elevatedProductId: null, searchSource: 'search', filters: [], disableReformulation: false, disableLlm: false, forceInspiration: false, orderBy: 'bestMatch', clusterId: null, includeDebugInfo: false, clusteringStrategy: null, contentManagementSearchParams: { itemGridColumnCount: 4 }, ...ctx.shop, first: 8 };
      const j = await ctx.gql('SearchResultsPlacements', v);
      const ids = [];
      for (const pl of j.data?.searchResultsPlacements?.placements || []) {
        const c = pl.content;
        if (!/SearchItemGrid$/.test(c?.__typename || '') || !Array.isArray(c.itemIds)) continue;
        for (const id of c.itemIds) if (!ids.includes(id)) ids.push(id);
        if (ids.length >= 10) break;
      }
      if (!ids.length) return [];
      const items = (await ctx.gql('Items', { ids: ids.slice(0, 10), ...ctx.shop })).data?.items || [];
      const byId = new Map(items.map((it) => [it.id, it]));
      return ids.map((id) => byId.get(id)).filter(Boolean).map((it) => ({
        id: it.id, brand: it.brandName, name: label(it.brandName, it.name), size: it.size,
        out: it.availability ? it.availability.available === false : false,
        qtyType: it.quantityAttributes?.quantityType === 'weight' ? 'weight' : 'each',
        max: it.quantityAttributes?.max || 99,
      }));
    },
    async add(ctx, picks) {
      const send = async (batch) => {
        const cartItemUpdates = batch.map(({ item, match }) => ({ itemId: match.id, quantity: match.qtyType === 'weight' ? 1 : Math.min(item.qty, match.max), quantityType: match.qtyType, trackingParams: {} }));
        const r = await json('/graphql?operationName=UpdateCartItemsMutation', { method: 'POST', body: JSON.stringify({ operationName: 'UpdateCartItemsMutation', variables: { cartItemUpdates, cartType: ctx.cartType, requestTimestamp: Date.now(), cartId: ctx.cartId }, extensions: { persistedQuery: { version: 1, sha256Hash: ctx.hash.update } } }) });
        const u = r.data?.updateCartItems;
        if (u?.__typename === 'CartsCartItemUpdateActionRequiredResponse') throw new Error('The site wants you to sign in or choose delivery/pickup first. Do that, then tap the bookmark again.');
        // The site names a product several ways (items_<shop>-<id>, item_<n>, the bare product id), and the phone and
        // computer sites don't always use the same one, so any of them counts. updatedItemIds echoes what was sent.
        const seen = new Set();
        for (const c of u?.cart?.cartItemCollection?.cartItems || []) { const b = c.basketProduct || {}; [b.id, b.v4ItemId, b.legacyV3Id, b.productId].forEach((x) => x && seen.add(String(x))); }
        for (const x of u?.updatedItemIds || []) if (x?.itemId && !x.cartItemUpdatePostUpdateAction) seen.add(String(x.itemId));
        const ok = batch.map(({ match }) => seen.has(String(match.id)) || seen.has(String(match.id).split('-').pop()));
        const why = r.errors?.[0]?.message || (u && !/Success/.test(u.__typename || '') ? u.__typename : '') || (!u ? 'no answer from the cart' : '');
        return { ok, why };
      };
      // The whole list at once, as the site's own "add all" does; if none of it shows up, try smaller batches.
      let { ok, why } = await send(picks);
      if (!ok.some(Boolean)) {
        ok = [];
        for (let i = 0; i < picks.length; i += 8) { const b = await send(picks.slice(i, i + 8)); ok.push(...b.ok); why = why || b.why; }
      }
      if (!ok.some(Boolean)) throw new Error(`The store didn’t accept the items${why ? ` (${why})` : ''}. Open the cart to check, pick delivery or pickup, then tap the bookmark again.`);
      return ok;
    },
  };

  const SITES = { 'foodlion.com': ['foodlion', foodLion], 'aldi.us': ['aldi', instacart], 'sameday.costco.com': ['costco-sameday', instacart] };
  const [siteId, site] = SITES[host] || [];

  // ------------------------------------------------------------------ run
  const CODE = /mpfill[=:]([\w-]{8,})/;
  function decode(code) {
    try {
      const bin = atob(code.replace(/-/g, '+').replace(/_/g, '/'));
      const j = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0))));
      return j && j.s && Array.isArray(j.i) ? j : null;
    } catch { return null; }
  }
  /** The list: from the address, from this tab's memory (after a store redirect), or from the clipboard. */
  async function listData() {
    const fromHash = (location.hash.match(CODE) || [])[1];
    if (fromHash && decode(fromHash)) { sessionStorage.setItem('mpfill', fromHash); return decode(fromHash); }
    const saved = sessionStorage.getItem('mpfill');
    if (saved && decode(saved)) return decode(saved);
    try { const t = ((await navigator.clipboard.readText()).match(CODE) || [])[1]; if (t && decode(t)) return decode(t); } catch { /* no clipboard access */ }
    const typed = (prompt('Paste the list code from the meal planner (tap Fill cart there first; it copies the code):') || '').match(CODE)?.[1] || '';
    return decode(typed);
  }

  (async () => {
    if (!site) return fail('This bookmark works on Food Lion, Aldi and Costco Same-Day. Open one of those from the app’s Fill cart button.');
    const list = await listData();
    if (!list) return fail('No list to add. In the meal planner, tap Fill cart for this store first.');
    if (list.s !== siteId) return fail(`This list is for another store. In the meal planner, tap Fill cart for this store.`);
    const STORE = { foodlion: 'Food Lion', aldi: 'Aldi', 'costco-sameday': 'Costco' }[siteId];
    // The store asked to check a person is there: stop, keep what's done, and let the shopper do the check.
    const pause = () => {
      $('.h b').textContent = 'Paused for the store’s check';
      status(`${STORE} wants to check a person is shopping. Do that on the page yourself, then tap the bookmark again: it carries on from here.`);
      finish([['Close', () => $('.x').click()]]);
    };
    let ctx;
    try { status('Finding your store and cart…'); ctx = await site.setup(); } catch (e) { return e.check ? pause() : e.soft ? status(e.message) : fail(e.message); }

    // Matches found on earlier runs at this store, so a repeat list (most of a weekly shop) needs no searching.
    const memoKey = `mpfill-memo:${siteId}:${ctx.store}`;
    const memo = (() => { try { return JSON.parse(localStorage.getItem(memoKey) || '{}'); } catch { return {}; } })();
    const MONTH = 30 * 864e5;
    const remember = () => { try { localStorage.setItem(memoKey, JSON.stringify(memo)); } catch { /* storage full */ } };
    // Items this list already put in the cart before a pause, so they aren't added twice.
    const listKey = sessionStorage.getItem('mpfill') || '';
    const doneKey = 'mpfill-done';
    const prior = (() => { try { const d = JSON.parse(sessionStorage.getItem(doneKey) || '{}'); return d.list === listKey ? d : { list: listKey, names: [] }; } catch { return { list: listKey, names: [] }; } })();
    const saveDone = (names) => sessionStorage.setItem(doneKey, JSON.stringify({ list: listKey, names: [...new Set([...prior.names, ...names])] }));

    // Costco sells bulk packs, so the list's package counts (sized for a regular store) would mean 4 cases, not 4 cans.
    const bulk = siteId === 'costco-sameday';
    const all = list.i.slice(0, 120).map(([name, term, qty]) => ({ name: String(name), term: String(term || name).toLowerCase(), qty: bulk ? 1 : Math.max(1, Math.min(12, +qty || 1)) }));
    const already = all.filter((it) => prior.names.includes(it.name));
    const items = all.filter((it) => !prior.names.includes(it.name)), picks = [], missing = [];
    let n = 0, stopped = false;
    status(already.length ? `Carrying on: ${items.length} items left…` : `Matching ${items.length} items…`);
    await pool(items, site.lanes || 4, async (item) => {
      if (stopped) return;
      let match = null;
      const m = memo[item.term];
      if (m && Date.now() - m.t < MONTH) match = m;
      else {
        try { match = pick(item.term, await site.search(ctx, item.term)); } catch (e) { if (e.check) { stopped = true; return; } }
        if (match) memo[item.term] = { id: match.id, brand: match.brand, name: match.name, size: match.size, qtyType: match.qtyType, max: match.max, t: Date.now() };
      }
      if (match) picks.push({ item, match }); else missing.push(item);
      meter(++n, items.length * 1.25);
    });
    remember();
    if (stopped) {
      // Add what's already matched before pausing, unless the store is blocking everything right now.
      if (picks.length) { try { const ok = await site.add(ctx, picks); saveDone(picks.filter((_, i) => ok[i]).map((p) => p.item.name)); } catch (e) { if (e.done) saveDone(picks.filter((_, i) => e.done[i]).map((p) => p.item.name)); } }
      return pause();
    }
    if (!picks.length && !already.length) return fail('None of the items matched anything on this site. Is the right store picked?');
    status(`Adding ${picks.length} items to your cart…`);
    let ok = [];
    if (picks.length) {
      try { ok = await site.add(ctx, picks); } catch (e) {
        if (!e.check) return fail(e.message);
        if (e.done) saveDone(picks.filter((_, i) => e.done[i]).map((p) => p.item.name));
        return pause();
      }
    }
    // A remembered match the store wouldn't take is probably gone; search for it fresh next time.
    picks.forEach(({ item }, i) => { if (!ok[i]) delete memo[item.term]; });
    remember();
    meter(1, 1);
    const added = [...already.map((item) => ({ item, match: { name: 'Added before the pause' } })), ...picks.filter((_, i) => ok[i])];
    for (const item of already) line('✓', `${esc(item.name)}<em>Added before the pause</em>`);
    for (const [i, { item, match }] of picks.entries()) line(ok[i] ? '✓' : '✕', `${esc(item.name)}${item.qty > 1 ? ` × ${item.qty}` : ''}<em>${esc(match.name)}${match.size ? ` · ${esc(match.size)}` : ''}</em>`);
    const searchUrl = (term) => (siteId === 'foodlion' ? `/product-search/${encodeURIComponent(term)}` : `${location.pathname.split('/').slice(0, 3).join('/')}/s?k=${encodeURIComponent(term)}`);
    for (const item of [...missing, ...picks.filter((_, i) => !ok[i]).map((p) => p.item)]) line('?', `${esc(item.name)}<em>Not found. <a href="${searchUrl(item.term)}">Search for it</a></em>`);
    sessionStorage.removeItem('mpfill');
    sessionStorage.removeItem(doneKey);
    $('.h b').textContent = `Added ${added.length} of ${all.length}`;
    status(added.length === all.length ? 'Everything’s in your cart. Check it over, then check out.' : 'Check the cart, and add the rest by hand.');
    finish([['See cart', () => location.reload()], ['Close', () => $('.x').click(), true]]);
  })().catch((e) => fail(e.check ? 'The store wants to check a person is shopping. Do that on the page yourself, then tap the bookmark again.' : e.message || String(e)));
})();

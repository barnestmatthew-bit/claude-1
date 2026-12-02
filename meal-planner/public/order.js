// "Order it": send the grocery list to Instacart, a Walmart cart, or the member's own Kroger cart,
// then check out there for delivery or pickup. Shared by the classic Groceries tab and Kitchen Pass's Receipt.
// "Shop at" adds every pickup and delivery route for Costco, Harris Teeter, Aldi and Food Lion
// (lib/shop-links.js): a shop-along sheet opens each item's search on the service you pick, and ticks
// what's in your cart; services without item search open the store and copy the list.
//   const panel = mountOrder(el, { state(), api, toast, icon, isOwner })   panel.refresh() after the list changes

import { CHAINS, WAY_LABEL, searchTerm, listText } from '/lib/shop-links.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const walmartId = (p) => p && (/^\d{4,15}$/.test(String(p.productId || '')) || /walmart\.com\/ip\/(?:[^/?#]+\/)?\d{4,15}/.test(String(p.url || '')));
const krogerUpc = (p) => p && /^\d{12,14}$/.test(String(p.upc || p.productId || ''));

export function mountOrder(el, ctx) {
  let opts = null;
  let modality = localStorage.getItem('mp-kroger-modality') || 'PICKUP';
  let picked = localStorage.getItem('mp-order-chain') || ''; // the "Shop at" store you last chose
  // The store whose routes to show: the one you picked here, else the one the list was priced at.
  const chainNow = () => picked || (CHAINS[ctx.state().list?.provider] ? ctx.state().list.provider : '');

  const remaining = () => {
    const s = ctx.state();
    return s.list ? s.list.items.filter((i) => !s.have?.[i.key]) : [];
  };

  async function load() {
    try { opts = await ctx.api('/api/order/options'); } catch { opts = { instacart: false, walmart: true, kroger: { configured: false } }; }
    draw();
  }

  function draw() {
    const s = ctx.state();
    if (!s.list || !opts) { el.innerHTML = ''; return; }
    const items = remaining();
    const wm = items.filter((i) => walmartId(i.product)).length;
    const kr = items.filter((i) => krogerUpc(i.product)).length;
    const row = (id, title, sub, action, enabled = true) => `
      <div class="od-row ${enabled ? '' : 'off'}">
        <span class="od-text"><b>${title}</b><small>${sub}</small></span>
        ${action}
      </div>`;
    el.innerHTML = `
      <section class="od">
        <div class="od-head"><span class="od-title">Order it</span><span class="od-sub">${items.length} items to buy · checkout happens on the store's site</span></div>
        ${row('instacart', 'Instacart', opts.instacart ? 'Pick almost any local store, then delivery or pickup' : ctx.isOwner ? 'Add an Instacart key on the <a href="/setup">setup page</a> to turn this on' : 'Not turned on yet',
          `<button class="od-btn" data-order="instacart" ${opts.instacart && items.length ? '' : 'disabled'}>Shop on Instacart</button>`, opts.instacart)}
        ${row('walmart', 'Walmart', wm ? `${wm} of ${items.length} items go straight into your Walmart cart; choose pickup or delivery at checkout` : 'Price the list at Walmart first to fill a Walmart cart',
          `<button class="od-btn" data-order="walmart" ${wm ? '' : 'disabled'}>Fill Walmart cart</button>`, wm > 0)}
        ${opts.kroger.configured ? row('kroger', 'Kroger family', !opts.kroger.linked ? 'Connect your Kroger account to fill your own cart' : kr ? `${kr} of ${items.length} items, for` : 'Price the list at a Kroger-family store first',
          !opts.kroger.linked ? '<a class="od-btn" href="/auth/kroger">Connect Kroger</a>'
            : `<span class="od-kr"><span class="od-seg" role="group" aria-label="Pickup or delivery"><button data-mod="PICKUP" aria-pressed="${modality === 'PICKUP'}">Pickup</button><button data-mod="DELIVERY" aria-pressed="${modality === 'DELIVERY'}">Delivery</button></span>
               <button class="od-btn" data-order="kroger" ${kr ? '' : 'disabled'}>Send to Kroger</button></span>`, !opts.kroger.linked || kr > 0) : ''}
        ${shopAt(items)}
        <p class="od-note" id="od-note" role="status"></p>
      </section>`;
  }

  function shopAt(items) {
    const cur = chainNow(), chain = CHAINS[cur];
    const chips = Object.entries(CHAINS).map(([id, c]) => `<button data-chain="${id}" aria-pressed="${id === cur}">${esc(c.label)}</button>`).join('');
    const ways = (svc) => svc.ways.map((w) => `<span class="od-way">${WAY_LABEL[w]}</span>`).join('') + (svc.tag ? `<span class="od-way tag">${esc(svc.tag)}</span>` : '');
    return `
      <div class="od-shop">
        <div class="od-text"><b>Shop at</b><small>${chain ? esc(chain.note || 'Every way to get it picked up or delivered. Availability depends on your address.') : 'Pick a store to see every way to get it picked up or delivered.'}</small></div>
        <div class="od-chips" role="group" aria-label="Store">${chips}</div>
      </div>
      ${chain ? chain.services.map((svc) => `
      <div class="od-row">
        <span class="od-text"><b>${esc(svc.name)}</b><span class="od-ways">${ways(svc)}</span>${svc.note ? `<small>${esc(svc.note)}</small>` : ''}</span>
        ${svc.find
          ? `<button class="od-btn" data-shop="${svc.id}" ${items.length ? '' : 'disabled'}>Shop the list</button>`
          : `<button class="od-btn" data-open="${svc.id}" ${items.length ? '' : 'disabled'}>Copy list &amp; open</button>`}
      </div>`).join('') : ''}`;
  }

  // ---- the shop-along sheet: every item with a Find link into the service, ticked off as you add them
  const tickKey = (cur, svc, items) => `mp-shop:${cur}:${svc}:${items.map((i) => i.key).join('|').length}:${items.length}`;
  function shopAlong(cur, svc) {
    const items = remaining();
    const key = tickKey(cur, svc.id, items);
    let ticks = {};
    try { ticks = JSON.parse(localStorage.getItem(key) || '{}'); } catch { /* fresh */ }
    document.querySelector('.od-sheet')?.remove();
    const d = document.createElement('dialog');
    d.className = 'od-sheet';
    d.setAttribute('aria-label', `Shop the list on ${svc.name}`);
    const draw = () => {
      const done = items.filter((i) => ticks[i.key]).length;
      d.innerHTML = `
        <div class="ods-head">
          <div><span class="ods-k">${esc(CHAINS[cur].label)} · ${svc.ways.map((w) => WAY_LABEL[w]).join(' or ')}</span><b>${esc(svc.name)}</b>
            <small>Tap <em>Find</em>, add it to your cart there, then tick it here. Check out on ${esc(svc.name)} when you’re done.</small></div>
          <button class="ods-x" aria-label="Close">✕</button>
        </div>
        <div class="ods-bar"><span>${done} of ${items.length} in your cart</span><span class="ods-meter"><i style="width:${items.length ? (done / items.length) * 100 : 0}%"></i></span></div>
        <ul class="ods-list">${items.map((i) => `
          <li class="${ticks[i.key] ? 'done' : ''}">
            <label><input type="checkbox" data-k="${esc(i.key)}" ${ticks[i.key] ? 'checked' : ''}><span>${esc(String(i.name).split(',')[0])}${i.amount ? `<small>${esc(i.amount)}</small>` : ''}</span></label>
            <a class="od-btn ods-find" href="${esc(svc.find(searchTerm(i)))}" target="_blank" rel="noopener">Find</a>
          </li>`).join('')}</ul>
        <div class="ods-foot"><button class="od-btn ghost" data-copy>Copy list</button><a class="od-btn" href="${esc(svc.home)}" target="_blank" rel="noopener">Go to checkout</a></div>`;
    };
    draw();
    d.addEventListener('change', (e) => {
      const k = e.target.dataset?.k;
      if (!k) return;
      if (e.target.checked) ticks[k] = 1; else delete ticks[k];
      localStorage.setItem(key, JSON.stringify(ticks));
      const y = d.querySelector('.ods-list').scrollTop;
      draw(); d.querySelector('.ods-list').scrollTop = y;
    });
    d.addEventListener('click', async (e) => {
      if (e.target === d || e.target.closest('.ods-x')) return d.close();
      if (e.target.closest('[data-copy]')) { await copy(listText(items)); }
    });
    d.addEventListener('close', () => d.remove());
    document.body.append(d);
    d.showModal();
  }

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); ctx.toast('List copied'); return true; } catch { ctx.toast('Could not copy the list on this device'); return false; }
  }

  el.onclick = async (e) => {
    const c = e.target.closest('[data-chain]');
    if (c) { picked = c.dataset.chain === chainNow() ? 'none' : c.dataset.chain; localStorage.setItem('mp-order-chain', picked); return draw(); }
    const sh = e.target.closest('[data-shop], [data-open]');
    if (sh) {
      const cur = chainNow(), svc = CHAINS[cur]?.services.find((x) => x.id === (sh.dataset.shop || sh.dataset.open));
      if (!svc) return;
      if (sh.dataset.shop) return shopAlong(cur, svc);
      // No item search on this service: copy the list, then open the store there.
      const win = window.open(svc.home, '_blank', 'noopener');
      await copy(`${CHAINS[cur].label} list\n${listText(remaining())}`);
      if (!win) location.href = svc.home;
      return;
    }
    const m = e.target.closest('[data-mod]');
    if (m) { modality = m.dataset.mod; localStorage.setItem('mp-kroger-modality', modality); return draw(); }
    const b = e.target.closest('[data-order]');
    if (!b || b.disabled) return;
    const service = b.dataset.order;
    const s = ctx.state();
    // Open the tab now, while we still have the tap: browsers block pop-ups opened after a wait.
    const win = service === 'kroger' ? null : window.open('', '_blank');
    b.disabled = true;
    const label = b.textContent;
    b.textContent = 'Sending…';
    try {
      const r = await ctx.api(`/api/order/${service}`, { method: 'POST', body: JSON.stringify({ items: remaining(), modality, title: `Groceries for the week of ${new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}${s.list?.storeName ? ` · ${s.list.storeName}` : ''}` }) });
      const note = el.querySelector('#od-note');
      if (service === 'kroger') {
        note.innerHTML = `Added ${r.added} items to your Kroger cart for ${r.modality === 'DELIVERY' ? 'delivery' : 'pickup'}${r.skipped.length ? ` (${r.skipped.length} without a Kroger product were left off)` : ''}. <a href="${esc(r.url)}" target="_blank" rel="noopener">Open your Kroger cart</a> to pick a time and check out.`;
      } else {
        if (win) win.location = r.url; else location.href = r.url;
        note.textContent = service === 'walmart'
          ? `Opened Walmart with ${r.included} items${r.skipped.length ? `; ${r.skipped.length} without a Walmart product were left off: ${r.skipped.slice(0, 4).join(', ')}${r.skipped.length > 4 ? '…' : ''}` : ''}.`
          : `Opened your list on Instacart. Pick a store, then delivery or pickup.`;
      }
    } catch (err) {
      win?.close();
      if (/Connect/.test(err.message) && opts.kroger) { opts.kroger.linked = false; draw(); }
      ctx.toast(err.message);
    } finally {
      b.disabled = false;
      b.textContent = label;
    }
  };

  load();
  return { refresh: () => (opts ? draw() : load()) };
}

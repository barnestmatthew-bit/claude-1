// "Order it": send the grocery list to Instacart, a Walmart cart, or the member's own Kroger cart,
// then check out there for delivery or pickup. Shared by the classic Groceries tab and Kitchen Pass's Receipt.
//   const panel = mountOrder(el, { state(), api, toast, icon, isOwner })   panel.refresh() after the list changes

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const walmartId = (p) => p && (/^\d{4,15}$/.test(String(p.productId || '')) || /walmart\.com\/ip\/(?:[^/?#]+\/)?\d{4,15}/.test(String(p.url || '')));
const krogerUpc = (p) => p && /^\d{12,14}$/.test(String(p.upc || p.productId || ''));

export function mountOrder(el, ctx) {
  let opts = null;
  let modality = localStorage.getItem('mp-kroger-modality') || 'PICKUP';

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
        <p class="od-note" id="od-note" role="status"></p>
      </section>`;
  }

  el.onclick = async (e) => {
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

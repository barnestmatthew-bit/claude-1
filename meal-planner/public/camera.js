// The camera sheet (classic layouts and Kitchen Pass), behind the "camera" switch:
//   Scan      a barcode → which ingredient it is → "I have this" and/or a price at a store (price book)
//   Meal      a photo of a plate → the local AI's estimate → edit → log it
//   Eating out  a photo (or text) of a menu → dishes ranked for what's left of your day → log one
// Barcodes are read on the phone: the browser's own reader where there is one (Android), else ZXing
// (public/vendor/zxing.min.js, Apache-2.0), loaded only when needed. Photos are shrunk on the phone first.
//
//   openCamera(ctx, 'scan' | 'meal' | 'menu')
//   ctx: { api, toast, me, state(), save(), people(), onLogged() }

import { canDo } from '/table.js';
import { INGREDIENTS } from '/lib/ingredients.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const iso = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'];
const mealNow = () => { const h = new Date().getHours(); return h < 10 ? 'breakfast' : h < 15 ? 'lunch' : h < 21 ? 'dinner' : 'snack'; };

const CSS = `
.cam { width: min(560px, 100vw); max-height: min(92dvh, 860px); margin: auto auto 0; padding: 0; border: 0; border-radius: 22px 22px 0 0;
  background: var(--c-surface); color: var(--c-text); box-shadow: 0 -12px 40px rgba(0,0,0,.3); overflow: hidden; }
.cam[open] { display: grid; grid-template-rows: auto auto 1fr; }
@media (min-width: 700px) { .cam { margin: auto; border-radius: 22px; } }
.cam::backdrop { background: color-mix(in srgb, #0b0d0c 60%, transparent); }
.cam-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 18px 18px 8px; }
.cam-head b { font: 600 var(--fs-title3, 20px)/1.2 var(--font-sans); }
.cam-x { width: 40px; height: 40px; border-radius: 50%; border: 0; background: var(--c-surface-2); color: var(--c-text); cursor: pointer; flex: none; }
.cam-tabs { display: flex; gap: 4px; margin: 0 18px 6px; padding: 3px; border-radius: 999px; background: var(--c-surface-2); }
.cam-tabs button { flex: 1; min-height: 38px; border: 0; border-radius: 999px; background: transparent; color: var(--c-muted); font: 600 13px var(--font-sans); cursor: pointer; }
.cam-tabs button[aria-pressed="true"] { background: var(--c-inverse); color: var(--c-on-inverse); }
.cam-body { overflow-y: auto; overscroll-behavior: contain; padding: 8px 18px calc(20px + env(safe-area-inset-bottom)); display: grid; gap: 12px; align-content: start; }
.cam-view { position: relative; border-radius: 18px; overflow: hidden; background: #000; aspect-ratio: 4 / 3; }
.cam-view video { width: 100%; height: 100%; object-fit: cover; display: block; }
.cam-aim { position: absolute; inset: 30% 12%; border: 2px solid rgba(255,255,255,.85); border-radius: 12px; box-shadow: 0 0 0 999px rgba(0,0,0,.25); pointer-events: none; }
.cam-facts b { font-weight: 600; color: var(--c-text); }
.cam-link { padding: 0; border: 0; background: none; color: var(--c-accent); font: inherit; text-decoration: underline; cursor: pointer; }
.cam-note { margin: 0; color: var(--c-muted); font-size: var(--fs-caption, 12.5px); line-height: 1.45; }
.cam-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.cam-row > * { flex: 1 1 140px; min-width: 0; }
.cam input:not([type=checkbox]), .cam select, .cam textarea { min-height: 44px; padding: 0 12px; border-radius: 12px; border: 1px solid var(--c-border); background: var(--c-surface-2); color: var(--c-text); font: 500 15px var(--font-sans); width: 100%; box-sizing: border-box; }
.cam textarea { padding: 10px 12px; min-height: 110px; resize: vertical; }
.cam label.cam-f { display: grid; gap: 4px; font: 600 11px var(--font-mono, ui-monospace, monospace); letter-spacing: .08em; text-transform: uppercase; color: var(--c-muted); }
.cam-btn { min-height: 46px; padding: 0 18px; border-radius: 999px; border: 0; background: var(--c-surface-2); color: var(--c-text); font: 600 14px var(--font-sans); cursor: pointer; text-align: center; display: inline-flex; align-items: center; justify-content: center; text-decoration: none; }
.cam-btn.go { background: var(--c-inverse); color: var(--c-on-inverse); }
.cam-btn:disabled { opacity: .45; cursor: default; }
.cam-card { display: grid; gap: 10px; padding: 14px; border-radius: 16px; background: var(--c-surface-2); }
.cam-card h3 { margin: 0; font: 600 17px/1.3 var(--font-sans); }
.cam-card small { color: var(--c-muted); }
.cam-check { display: flex; gap: 10px; align-items: center; font-size: 14.5px; cursor: pointer; }
.cam-check input { width: 22px; height: 22px; accent-color: var(--c-accent); flex: none; }
.cam-items { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
.cam-items li { display: grid; grid-template-columns: 1fr 74px 34px; gap: 6px; align-items: center; }
.cam-items li input { min-height: 40px; }
.cam-items .cam-del { width: 34px; height: 34px; border-radius: 50%; border: 0; background: transparent; color: var(--c-muted); cursor: pointer; font-size: 18px; }
.cam-total { display: flex; justify-content: space-between; font: 600 14px var(--font-sans); }
.cam-dish { display: grid; gap: 4px; padding: 12px 14px; border-radius: 14px; background: var(--c-surface-2); }
.cam-dish.best { outline: 2px solid var(--c-accent); }
.cam-dish b { font-size: 15px; }
.cam-dish .cam-meta { display: flex; flex-wrap: wrap; gap: 6px 12px; font: 500 12.5px var(--font-mono, ui-monospace, monospace); color: var(--c-muted); }
.cam-dish .cam-why { font-size: 13px; }
.cam-dish button { justify-self: start; min-height: 36px; padding: 0 14px; margin-top: 4px; }
.cam-wait { display: grid; gap: 10px; justify-items: center; padding: 24px 0; text-align: center; color: var(--c-muted); }
.cam-spin { width: 34px; height: 34px; border-radius: 50%; border: 3px solid var(--c-surface-2); border-top-color: var(--c-accent); animation: cam-spin 1s linear infinite; }
@keyframes cam-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .cam-spin { animation-duration: 3s; } }`;

function style() {
  if (document.getElementById('camera-css')) return;
  const s = document.createElement('style');
  s.id = 'camera-css';
  s.textContent = CSS;
  document.head.append(s);
}

/** Shrinks a photo to at most `max` px on the long side, as a JPEG blob (faster to send and to read). */
async function shrink(file, max = 896) {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return file;
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((r) => c.toBlob((b) => r(b || file), 'image/jpeg', 0.82));
}

async function poll(api, id, onTick) {
  const start = Date.now();
  for (;;) {
    await new Promise((r) => setTimeout(r, 2000));
    const j = await api(`/api/camera/job/${id}`);
    onTick?.(Math.round((Date.now() - start) / 1000), j.status);
    if (j.status === 'done') return j.result;
    if (j.status === 'failed') throw new Error(j.error || 'That did not work.');
    if (Date.now() - start > 6 * 60e3) throw new Error('That is taking too long. Try again in a minute.');
  }
}

let zxing = null;
function loadZxing() {
  zxing ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = '/vendor/zxing.min.js';
    s.onload = () => resolve(window.ZXing);
    s.onerror = () => reject(new Error('Could not load the barcode reader.'));
    document.head.append(s);
  });
  return zxing;
}

/** Reads barcodes from the camera until stop() or a code is found. */
async function scanner(video, onCode) {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
  video.srcObject = stream;
  video.setAttribute('playsinline', '');
  video.muted = true;
  await video.play();
  let stopped = false, timer = null;
  const stop = () => { stopped = true; clearTimeout(timer); stream.getTracks().forEach((t) => t.stop()); };
  let read;
  if ('BarcodeDetector' in window) {
    const det = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
    read = async () => (await det.detect(video))[0]?.rawValue || null;
  } else {
    const Z = await loadZxing();
    const hints = new Map([[Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E]], [Z.DecodeHintType.TRY_HARDER, true]]);
    const reader = new Z.MultiFormatReader();
    reader.setHints(hints);
    const c = document.createElement('canvas');
    read = async () => {
      // The middle band of the frame, where the aiming box is.
      const w = video.videoWidth, h = video.videoHeight;
      if (!w) return null;
      c.width = Math.round(w * 0.8); c.height = Math.round(h * 0.45);
      c.getContext('2d', { willReadFrequently: true }).drawImage(video, w * 0.1, h * 0.275, c.width, c.height, 0, 0, c.width, c.height);
      try { return reader.decode(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(c)))).getText(); } catch { return null; }
    };
  }
  const tick = async () => {
    if (stopped) return;
    const code = await read().catch(() => null);
    if (code && /^\d{8,14}$/.test(code)) { navigator.vibrate?.(60); stop(); onCode(code); return; }
    timer = setTimeout(tick, 220);
  };
  tick();
  return stop;
}

export function openCamera(ctx, start = 'scan') {
  style();
  document.querySelector('.cam')?.close();
  const d = document.createElement('dialog');
  d.className = 'cam';
  d.setAttribute('aria-label', 'Camera');
  const canPlan = canDo(ctx.me, 'plan');
  let tab = start, stopScan = null;
  const T = { scan: 'Scan', meal: 'Meal photo', menu: 'Eating out' };
  const people = () => ctx.people().map((p) => p.name);
  // Without "log for everyone", a Table member logs only as themselves.
  const loggable = () => (canDo(ctx.me, 'logAll') ? people() : people().filter((n) => n === ctx.me.table?.person));
  const personSelect = (name = 'person') => {
    const list = loggable();
    if (!list.length) return `<p class="cam-note">Ask ${esc(ctx.me.table?.headName || 'the head of your Table')} to pick who you are in the plan, then you can log here.</p>`;
    return list.length > 1 ? `<label class="cam-f">Who<select name="${name}">${list.map((n) => `<option>${esc(n)}</option>`).join('')}</select></label>` : `<input type="hidden" name="${name}" value="${esc(list[0])}">`;
  };

  d.innerHTML = `
    <div class="cam-head"><b>Camera</b><button class="cam-x" aria-label="Close">✕</button></div>
    <div class="cam-tabs" role="tablist">${Object.entries(T).map(([k, v]) => `<button role="tab" data-tab="${k}">${v}</button>`).join('')}</div>
    <div class="cam-body"></div>`;
  const body = d.querySelector('.cam-body');

  const stopCamera = () => { stopScan?.(); stopScan = null; };
  const show = (k) => {
    stopCamera();
    tab = k;
    d.querySelectorAll('.cam-tabs button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === k)));
    ({ scan: drawScan, meal: drawMeal, menu: drawMenu })[k]();
  };

  // ------------------------------------------------------------ scan a barcode
  function drawScan() {
    body.innerHTML = `
      <div class="cam-view"><video></video><span class="cam-aim"></span></div>
      <p class="cam-note" id="cam-status">Point the camera at the barcode. Hold it steady, about a hand's length away.</p>
      <form class="cam-row" id="cam-manual"><input inputmode="numeric" pattern="[0-9]*" maxlength="14" placeholder="Or type the numbers under the barcode" aria-label="Barcode number"><button class="cam-btn">Look up</button></form>`;
    const status = body.querySelector('#cam-status');
    if (!navigator.mediaDevices?.getUserMedia) status.textContent = 'This browser can’t use the camera here. Type the numbers instead.';
    else scanner(body.querySelector('video'), lookup).then((s) => { stopScan = s; }).catch((e) => {
      status.textContent = /denied|NotAllowed/i.test(e.name + e.message) ? 'Camera access is off for this site. Allow it in your browser settings, or type the numbers.' : `The camera didn’t start (${e.message}). Type the numbers instead.`;
    });
    body.querySelector('#cam-manual').onsubmit = (e) => {
      e.preventDefault();
      const v = e.target.querySelector('input').value.replace(/\D/g, '');
      if (v.length >= 8) { stopCamera(); lookup(v); } else ctx.toast('A barcode has 8 to 14 digits');
    };
  }

  // Nutrition line: the label's serving size first, with a switch to per 100 g.
  const line = (x) => `${Math.round(x.kcal)} kcal · ${x.p ?? '?'} g protein · ${x.c ?? '?'} g carbs · ${x.f ?? '?'} g fat`;
  function facts(r) {
    const n = r.per100 || {}, sv = r.serving;
    if (sv?.kcal != null) {
      return `<small class="cam-facts" data-facts><b>Per serving</b> · ${esc(sv.label)}<br>${line(sv)}${n.kcal != null ? ` · <button type="button" class="cam-link" data-per="100">per 100 g</button>` : ''}</small>`
        + (n.kcal != null ? `<small class="cam-facts" data-facts hidden><b>Per 100 g</b><br>${line(n)} · <button type="button" class="cam-link" data-per="serving">per serving</button></small>` : '');
    }
    return n.kcal != null ? `<small class="cam-facts"><b>Per 100 g</b> (no serving size on the label): ${line(n)}</small>` : '';
  }

  async function lookup(code) {
    body.innerHTML = `<div class="cam-wait"><span class="cam-spin"></span>Looking up ${esc(code)}…</div>`;
    let r;
    try { r = await ctx.api(`/api/camera/barcode/${code}`); } catch (e) { body.innerHTML = `<p class="cam-note">${esc(e.message)}</p><button class="cam-btn go" data-again>Scan again</button>`; return; }
    const s = ctx.state();
    const stores = [...new Map((s.stores || []).filter((x) => x.name).map((x) => [x.name, x])).values()];
    const n = r.per100 || {};
    body.innerHTML = `
      <div class="cam-card">
        <h3>${r.found ? esc(r.name) : 'Not in the product database'}</h3>
        <small>${r.found ? [r.brand, r.size].filter(Boolean).map(esc).join(' · ') : `Barcode ${esc(code)}. Pick what it is below.`}</small>
        ${facts(r)}
      </div>
      <form id="cam-save" class="cam-card">
        <label class="cam-f">This is<select name="key">
          ${r.matches.length ? `<optgroup label="Best matches">${r.matches.map((m) => `<option value="${esc(m.key)}">${esc(m.name)}</option>`).join('')}</optgroup>` : '<option value="">Pick an ingredient…</option>'}
          <optgroup label="All ingredients">${Object.entries(INGREDIENTS).sort((a, b) => a[1].name.localeCompare(b[1].name)).map(([k, i]) => `<option value="${esc(k)}">${esc(i.name)}</option>`).join('')}</optgroup>
          ${r.matches.length ? '<option value="">None of these</option>' : ''}</select></label>
        ${canPlan ? `
        <label class="cam-check"><input type="checkbox" name="have" checked> I have this at home</label>
        <div class="cam-row">
          <label class="cam-f">Price<input name="price" inputmode="decimal" placeholder="$0.00"></label>
          <label class="cam-f">Package size<input name="size" value="${esc(r.size || '')}" placeholder="e.g. 16 oz, 1 lb, 500 g"></label>
          <label class="cam-f">Store<select name="store">${stores.map((x, i) => `<option value="${i}">${esc(x.name)}</option>`).join('')}<option value="other">Other store…</option></select></label>
        </div>
        <input name="other" placeholder="Store name" hidden aria-label="Store name">
        <p class="cam-note">The price goes in your price book, so lists priced at that store use it. Check the package size: it sets the price per pound.</p>
        <button class="cam-btn go">Save</button>` : '<p class="cam-note">View only: you can scan to look things up, but not change the kitchen or prices.</p>'}
      </form>
      <button class="cam-btn" data-again>Scan another</button>`;
    const f = body.querySelector('#cam-save');
    const other = f.querySelector('[name=other]');
    const storeSel = f.querySelector('[name=store]');
    if (storeSel) { const sync = () => { other.hidden = storeSel.value !== 'other'; }; storeSel.onchange = sync; sync(); }
    f.onsubmit = async (e) => {
      e.preventDefault();
      if (!canPlan) return;
      const v = Object.fromEntries(new FormData(f));
      const price = parseFloat(String(v.price || '').replace(/[^0-9.]/g, ''));
      if (!v.key && (v.have || price)) return ctx.toast('Pick which ingredient it is first');
      let msg = [];
      if (v.key && v.have) { s.have = { ...(s.have || {}), [v.key]: true }; ctx.save(); msg.push('marked as in your kitchen'); }
      if (v.key && price > 0) {
        const st = v.store === 'other' ? { provider: 'custom', id: null, name: String(v.other || '').trim() } : stores[+v.store];
        if (!st?.name) return ctx.toast('Add the store name');
        try {
          await ctx.api('/api/pricebook', { method: 'POST', body: JSON.stringify({ store: { provider: st.provider || 'custom', id: st.id ?? null, name: st.name },
            entries: [{ key: v.key, price, label: String(v.size || '').trim(), grams: String(v.size || '').trim() === String(r.size || '').trim() ? r.grams || 0 : 0, source: 'barcode' }] }) });
          msg.push(`$${price.toFixed(2)} saved for ${st.name}`);
        } catch (err) { return ctx.toast(err.message); }
      }
      ctx.toast(msg.length ? msg.join(', ').replace(/^./, (c) => c.toUpperCase()) : 'Nothing to save');
      if (msg.length) { ctx.onLogged?.(); drawScan(); }
    };
  }

  // ------------------------------------------------------------ meal photo
  function drawMeal() {
    body.innerHTML = `
      <p class="cam-note">Take a photo of your plate. The AI on the app’s own computer estimates what’s there; you check it before it’s logged. The photo isn’t kept.</p>
      <label class="cam-btn go">Take or choose a photo<input type="file" accept="image/*" capture="environment" hidden></label>`;
    body.querySelector('input[type=file]').onchange = (e) => e.target.files[0] && readPlate(e.target.files[0]);
  }

  async function readPlate(file) {
    body.innerHTML = `<div class="cam-wait"><span class="cam-spin"></span><span id="cam-tick">Sending the photo…</span><small>A small AI on a laptop: this can take a minute or two.</small></div>`;
    let r;
    try {
      const blob = await shrink(file);
      const { id } = await ctx.api('/api/camera/meal', { method: 'POST', body: blob, headers: { 'Content-Type': 'image/jpeg' } });
      r = await poll(ctx.api, id, (s, st) => { const t = body.querySelector('#cam-tick'); if (t) t.textContent = st === 'queued' ? `Waiting for the AI… ${s}s` : `Looking at your plate… ${s}s`; });
    } catch (e) { body.innerHTML = `<p class="cam-note">${esc(e.message)}</p><button class="cam-btn go" data-retry="meal">Try another photo</button>`; return; }
    if (!r.isFood) { body.innerHTML = '<p class="cam-note">No food found in that photo. Try again closer, with the whole plate in view.</p><button class="cam-btn go" data-retry="meal">Try another photo</button>'; return; }
    plateForm(r.items);
  }

  function plateForm(items) {
    const row = (i) => `<li><input name="n" value="${esc(i.name)}" aria-label="Food"><input name="k" inputmode="numeric" value="${i.kcal}" aria-label="Calories"><button type="button" class="cam-del" aria-label="Remove">×</button>
      <input type="hidden" name="p" value="${i.p || 0}"><input type="hidden" name="c" value="${i.c || 0}"><input type="hidden" name="f" value="${i.f || 0}"></li>`;
    body.innerHTML = `
      <form id="cam-plate" class="cam-card">
        <h3>What the AI sees</h3>
        <small>Rough estimates: fix anything that’s off. Calories per item.</small>
        <ul class="cam-items">${items.map(row).join('')}</ul>
        <button type="button" class="cam-btn" data-add>Add something it missed</button>
        <div class="cam-total"><span>Total</span><span id="cam-sum"></span></div>
        <div class="cam-row"><label class="cam-f">Meal<select name="meal">${MEALS.map((m) => `<option ${m === mealNow() ? 'selected' : ''}>${m}</option>`).join('')}</select></label>${personSelect()}</div>
        <button class="cam-btn go"${loggable().length ? '' : ' disabled'}>Log it</button>
      </form>`;
    const f = body.querySelector('#cam-plate');
    const sum = () => {
      const k = [...f.querySelectorAll('[name=k]')].reduce((t, x) => t + (+x.value || 0), 0);
      const p = [...f.querySelectorAll('[name=p]')].reduce((t, x) => t + (+x.value || 0), 0);
      f.querySelector('#cam-sum').textContent = `${Math.round(k)} kcal · ${Math.round(p)} g protein`;
    };
    sum();
    f.oninput = sum;
    f.onclick = (e) => {
      if (e.target.closest('.cam-del')) { e.target.closest('li').remove(); sum(); }
      if (e.target.closest('[data-add]')) { f.querySelector('.cam-items').insertAdjacentHTML('beforeend', row({ name: '', kcal: '' })); f.querySelector('.cam-items li:last-child input').focus(); }
    };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const lis = [...f.querySelectorAll('.cam-items li')].map((li) => ({ name: li.querySelector('[name=n]').value.trim(), kcal: +li.querySelector('[name=k]').value || 0,
        p: +li.querySelector('[name=p]').value || 0, c: +li.querySelector('[name=c]').value || 0, f: +li.querySelector('[name=f]').value || 0 })).filter((i) => i.name && i.kcal > 0);
      if (!lis.length) return ctx.toast('Add at least one food');
      const t = lis.reduce((a, i) => ({ kcal: a.kcal + i.kcal, p: a.p + i.p, c: a.c + i.c, f: a.f + i.f }), { kcal: 0, p: 0, c: 0, f: 0 });
      const v = Object.fromEntries(new FormData(f));
      await logIt({ name: lis.map((i) => i.name).join(', '), meal: v.meal, person: v.person, ...t });
    };
  }

  async function logIt({ name, meal, person, kcal, p, c, f }) {
    // Logged as an extra for today, so it adds to what was planned rather than replacing it.
    // The food log keeps extras under an "extra-…" key; the meal itself goes in the name.
    const entry = { day: iso(), meal: `extra-${Date.now().toString(36)}`, person, status: 'other', name: `${meal[0].toUpperCase()}${meal.slice(1)}: ${name}`.slice(0, 120), kcal: Math.round(kcal), p: Math.round(p), c: Math.round(c), f: Math.round(f) };
    try { await ctx.api('/api/log/meal', { method: 'PUT', body: JSON.stringify({ entries: [entry] }) }); } catch (e) { return ctx.toast(e.message); }
    ctx.toast(`Logged ${Math.round(kcal)} kcal for ${person}`);
    ctx.onLogged?.();
    d.close();
  }

  // ------------------------------------------------------------ eating out
  function drawMenu() {
    body.innerHTML = `
      <p class="cam-note">Snap the menu (one page at a time works best) or paste it. You’ll get the dishes that fit what’s left of your day.</p>
      <form id="cam-menu" class="cam-card">
        <div class="cam-row">${personSelect() || ''}<label class="cam-check"><input type="checkbox" name="veg" ${ctx.state().vegetarian ? 'checked' : ''}> Vegetarian only</label></div>
        <label class="cam-btn go">Photo of the menu<input type="file" accept="image/*" capture="environment" hidden></label>
        <details><summary class="cam-note">Or paste the menu text</summary><textarea name="text" placeholder="Paste dishes from the restaurant’s website"></textarea><button class="cam-btn" data-text>Use this text</button></details>
      </form>`;
    const f = body.querySelector('#cam-menu');
    const go = async (payload) => {
      const v = Object.fromEntries(new FormData(f));
      const who = v.person || people()[0] || '';
      body.innerHTML = `<div class="cam-wait"><span class="cam-spin"></span><span id="cam-tick">Reading the menu…</span><small>The AI on the app’s computer reads it; give it a minute.</small></div>`;
      try {
        const q = new URLSearchParams({ person: who, day: iso(), vegetarian: v.veg ? '1' : '' });
        const start = payload.image
          ? await ctx.api(`/api/camera/menu?${q}`, { method: 'POST', body: payload.image, headers: { 'Content-Type': 'image/jpeg' } })
          : await ctx.api('/api/camera/menu', { method: 'POST', body: JSON.stringify({ text: payload.text, person: who, day: iso(), vegetarian: !!v.veg }) });
        const r = await poll(ctx.api, start.id, (s) => { const t = body.querySelector('#cam-tick'); if (t) t.textContent = `Reading the menu… ${s}s`; });
        menuResults(r, start, who);
      } catch (e) { body.innerHTML = `<p class="cam-note">${esc(e.message)}</p><button class="cam-btn go" data-retry="menu">Try again</button>`; }
    };
    f.querySelector('input[type=file]').onchange = async (e) => e.target.files[0] && go({ image: await shrink(e.target.files[0], 1600) });
    f.querySelector('[data-text]').onclick = (e) => { e.preventDefault(); const t = f.querySelector('textarea').value.trim(); if (t.length < 20) return ctx.toast('Paste a few dishes first'); go({ text: t }); };
    f.onsubmit = (e) => e.preventDefault();
  }

  function menuResults(r, start, who) {
    body.innerHTML = `
      <div class="cam-card"><h3>${r.restaurant ? esc(r.restaurant) : 'Best picks'} for ${esc(who)}</h3>
        <small>${start.kcalLeft ? `${start.kcalLeft} kcal left today; aiming for about ${start.target} for this meal.` : `Aiming for about ${start.target} kcal for this meal.`} Restaurant numbers are rough guesses.</small></div>
      ${r.dishes.map((x, i) => `
        <div class="cam-dish${i === 0 ? ' best' : ''}">
          <b>${esc(x.name)}</b>${x.description ? `<small class="cam-note">${esc(x.description)}</small>` : ''}
          <span class="cam-meta"><span>~${x.kcal} kcal</span><span>${x.p} g protein</span><span>${x.c} g carbs</span><span>${x.f} g fat</span></span>
          <span class="cam-why">${esc(x.why)}</span>
          ${loggable().includes(who) ? `<button class="cam-btn" data-log="${i}">I had this</button>` : ''}
        </div>`).join('')}
      <button class="cam-btn" data-retry="menu">Another menu</button>`;
    body.onclick = (e) => {
      const b = e.target.closest('[data-log]');
      if (!b) return;
      const x = r.dishes[+b.dataset.log];
      logIt({ name: (r.restaurant ? `${r.restaurant}: ` : '') + x.name, meal: mealNow(), person: who, kcal: x.kcal, p: x.p, c: x.c, f: x.f });
    };
  }

  d.addEventListener('click', (e) => {
    if (e.target === d || e.target.closest('.cam-x')) return d.close();
    const t = e.target.closest('[data-tab]');
    if (t) return show(t.dataset.tab);
    if (e.target.closest('[data-again]')) return drawScan();
    if (e.target.closest('[data-per]')) { for (const x of body.querySelectorAll('[data-facts]')) x.hidden = !x.hidden; return; }
    const r = e.target.closest('[data-retry]');
    if (r) { body.onclick = null; return show(r.dataset.retry); }
  });
  d.addEventListener('close', () => { stopCamera(); d.remove(); });
  document.body.append(d);
  d.showModal();
  show(start);
}

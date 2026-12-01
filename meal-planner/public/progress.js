// Progress: what you actually ate, your weight, and what groceries really cost.
// One module shared by the classic layouts (Progress tab) and Kitchen Pass (Logbook station).
// Everything here is the member's own data: it is never used for ads, and the owner's dashboard only sees counts.
//
//   mountProgress(el, ctx)  ctx = { state(), people(), recipesById(), api, toast, mealDetail, split(), icon }

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r0 = (n) => Math.round(n);
const money = (n) => '$' + (n ?? 0).toFixed(2);
const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const fromIso = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const weekday = (d) => d.toLocaleDateString('en-US', { weekday: 'long' });
const monday = (d) => addDays(d, -((d.getDay() + 6) % 7));
const short = (s) => fromIso(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const MEAL_TIME = { breakfast: '08:00', lunch: '12:30', snack: '15:30', dinner: '18:30' };

export function mountProgress(el, ctx) {
  let data = { meals: [], weights: [], spending: [], priceChanges: [] };
  let dayIso = iso(new Date());
  let unit = localStorage.getItem('mp-weight-unit') || 'lb';
  let otherOpen = null; // "day|meal|person" whose "other" editor is open

  const st = () => ctx.state();
  const key = (day, meal, person) => `${day}|${meal}|${person}`;
  const logged = () => new Map(data.meals.map((m) => [key(m.day, m.meal, m.person), m]));

  async function load() {
    try { data = await ctx.api(`/api/log?from=${iso(addDays(new Date(), -120))}&to=${iso(new Date())}`); } catch (e) { ctx.toast(e.message); }
    draw();
  }

  /** Planned meals for a date (by weekday), with each person's planned portion. */
  function plannedFor(dIso) {
    const plan = st().plan;
    if (!plan) return [];
    const day = plan.days.find((d) => d.name === weekday(fromIso(dIso)));
    if (!day) return [];
    const ppl = ctx.people();
    const sp = plan.split || ctx.split();
    const byId = ctx.recipesById();
    return Object.entries(day.meals).sort((a, b) => MEAL_TIME[a[0]].localeCompare(MEAL_TIME[b[0]])).map(([meal, slot]) => {
      const r = byId.get(slot.recipeId);
      return { meal, recipe: r, detail: r ? ctx.mealDetail(r, ppl, meal, sp) : [] };
    });
  }

  function dayTotals(dIso, person) {
    return data.meals.filter((m) => m.day === dIso && m.person === person && m.status !== 'skipped')
      .reduce((t, m) => ({ kcal: t.kcal + (m.kcal || 0), p: t.p + (m.p || 0), n: t.n + 1 }), { kcal: 0, p: 0, n: 0 });
  }

  // ---------------------------------------------------------------- drawing
  function draw() {
    const ppl = ctx.people();
    const today = iso(new Date());
    const lead = ppl[0];
    const tToday = lead ? dayTotals(today, lead.name) : { kcal: 0 };
    el.innerHTML = `
      <div class="pg">
        <header class="pg-head">
          <div class="a-stat">
            <span class="a-label">Eaten today${ppl.length > 1 ? ` · ${esc(lead.name)}` : ''}</span>
            <span class="a-hero">${r0(tToday.kcal).toLocaleString()}<span class="a-unit">of ${lead ? lead.kcal.toLocaleString() : '—'} kcal</span></span>
          </div>
          <p class="pg-note">Only you see this. It is never used for ads, and the app owner only sees how many people use tracking.</p>
        </header>
        ${logSection(ppl)}
        ${weekSection(ppl)}
        ${weightSection(ppl)}
        ${spendSection()}
      </div>`;
  }

  function logSection(ppl) {
    const days = Array.from({ length: 7 }, (_, i) => iso(addDays(new Date(), -i)));
    const planned = plannedFor(dayIso);
    const L = logged();
    const extras = data.meals.filter((m) => m.day === dayIso && m.meal.startsWith('extra'));
    const btn = (k, status, label, current) => `<button class="pg-pill" data-log="${esc(k)}" data-status="${status}" aria-pressed="${current === status}">${label}</button>`;
    return `
      <section class="pg-card">
        <div class="pg-title"><span class="a-title3">What you ate</span><span class="a-label">Tap what happened</span></div>
        <div class="pg-days" role="group" aria-label="Day">${days.map((d, i) => `<button data-day="${d}" aria-pressed="${d === dayIso}">${i === 0 ? 'Today' : i === 1 ? 'Yesterday' : fromIso(d).toLocaleDateString(undefined, { weekday: 'short' })}<small>${short(d)}</small></button>`).join('')}</div>
        ${!st().plan ? '<p class="pg-empty">Build a week plan first; its meals show up here to tick off.</p>'
          : !planned.length ? `<p class="pg-empty">Nothing was planned for ${esc(weekday(fromIso(dayIso)))}. Add what you ate below.</p>` : ''}
        ${planned.map(({ meal, recipe, detail }) => `
          <div class="pg-meal">
            <div class="pg-meal-head"><span class="a-label">${meal} · ${MEAL_TIME[meal]}</span><b>${esc(recipe?.name || 'Nothing planned')}</b>
              ${recipe && ppl.length > 1 ? `<button class="pg-link" data-all="${meal}">Everyone ate it</button>` : ''}</div>
            ${recipe ? ppl.map((p, i) => {
              const k = key(dayIso, meal, p.name);
              const cur = L.get(k);
              return `<div class="pg-row">
                <span class="pg-who">${esc(p.name)}<small>${r0(detail[i].kcal)} kcal planned</small></span>
                <span class="pg-pills">${btn(k, 'ate', 'Ate it', cur?.status)}${btn(k, 'skipped', 'Skipped', cur?.status)}${btn(k, 'other', 'Something else', cur?.status)}</span>
                ${cur?.status === 'other' && otherOpen !== k ? `<span class="pg-other-sum">${esc(cur.name || 'Something else')} · ${r0(cur.kcal || 0)} kcal</span>` : ''}
                ${otherOpen === k ? otherForm(k, cur) : ''}
              </div>`;
            }).join('') : ''}
          </div>`).join('')}
        ${extras.length ? `<div class="pg-meal"><div class="pg-meal-head"><span class="a-label">Extras</span></div>${extras.map((m) => `
          <div class="pg-row"><span class="pg-who">${esc(m.person)}<small>${esc(m.name || 'Extra')}</small></span><span class="num">${r0(m.kcal || 0)} kcal</span>
          <button class="pg-link" data-del-extra="${esc(key(m.day, m.meal, m.person))}">Remove</button></div>`).join('')}</div>` : ''}
        <details class="pg-extra"><summary>${ctx.icon('plus')}Add something else you ate</summary>
          <form class="pg-form" data-form="extra">
            ${ppl.length > 1 ? `<select name="person" aria-label="Who">${ppl.map((p) => `<option>${esc(p.name)}</option>`).join('')}</select>` : `<input type="hidden" name="person" value="${esc(ppl[0]?.name || 'Me')}">`}
            <input name="name" placeholder="What, e.g. latte" maxlength="80" required>
            <input name="kcal" type="number" min="0" max="5000" inputmode="numeric" placeholder="kcal" required>
            <input name="p" type="number" min="0" max="400" inputmode="numeric" placeholder="protein g">
            <button class="a-btn a-btn--primary">Add</button>
          </form></details>
      </section>`;
  }

  function otherForm(k, cur) {
    return `<form class="pg-form pg-other" data-form="other" data-k="${esc(k)}">
      <input name="name" placeholder="What did you have?" maxlength="80" value="${esc(cur?.name || '')}">
      <input name="kcal" type="number" min="0" max="5000" inputmode="numeric" placeholder="kcal" value="${cur?.kcal ?? ''}" required>
      <input name="p" type="number" min="0" max="400" inputmode="numeric" placeholder="protein g" value="${cur?.p ?? ''}">
      <button class="a-btn a-btn--primary">Save</button></form>`;
  }

  /** One small column chart per person: kcal eaten each of the last 7 days, with the target as a reference line. */
  function weekSection(ppl) {
    const days = Array.from({ length: 7 }, (_, i) => iso(addDays(new Date(), i - 6)));
    return `
      <section class="pg-card">
        <div class="pg-title"><span class="a-title3">The last 7 days</span><span class="a-label">Calories eaten · line is the target</span></div>
        <div class="pg-multiples">${ppl.map((p) => {
          const t = days.map((d) => dayTotals(d, p.name));
          const logged = t.filter((x) => x.n);
          const avg = logged.length ? logged.reduce((s, x) => s + x.kcal, 0) / logged.length : 0;
          const avgP = logged.length ? logged.reduce((s, x) => s + x.p, 0) / logged.length : 0;
          return `<figure class="pg-fig">
            <figcaption><b>${esc(p.name)}</b><span>${logged.length ? `avg ${r0(avg).toLocaleString()} of ${p.kcal.toLocaleString()} kcal · ${r0(avgP)} of ${p.p} g protein` : 'Nothing logged yet'}</span></figcaption>
            ${columns(days.map((d, i) => ({ label: fromIso(d).toLocaleDateString(undefined, { weekday: 'narrow' }), title: `${short(d)}: ${t[i].n ? `${r0(t[i].kcal)} kcal, ${r0(t[i].p)} g protein` : 'not logged'}`, value: t[i].n ? t[i].kcal : null })), p.kcal, 'kcal')}
            ${table(['Day', 'kcal', 'Protein g'], days.map((d, i) => [short(d), t[i].n ? r0(t[i].kcal) : '—', t[i].n ? r0(t[i].p) : '—']))}
          </figure>`;
        }).join('')}</div>
      </section>`;
  }

  function weightSection(ppl) {
    const today = iso(new Date());
    return `
      <section class="pg-card">
        <div class="pg-title"><span class="a-title3">Weight</span>
          <span class="pg-unit" role="group" aria-label="Unit"><button data-unit="lb" aria-pressed="${unit === 'lb'}">lb</button><button data-unit="kg" aria-pressed="${unit === 'kg'}">kg</button></span></div>
        <div class="pg-multiples">${ppl.map((p) => {
          const pts = data.weights.filter((w) => w.person === p.name).map((w) => ({ day: w.day, v: conv(w.value, w.unit) }));
          const todayW = pts.find((x) => x.day === today);
          const first = pts[0], last = pts[pts.length - 1];
          const diff = first && last && first !== last ? last.v - first.v : null;
          return `<figure class="pg-fig">
            <figcaption><b>${esc(p.name)}</b><span>${last ? `${last.v.toFixed(1)} ${unit}${diff != null ? ` · ${diff > 0 ? '+' : ''}${diff.toFixed(1)} since ${short(first.day)}` : ''}` : 'No weigh-ins yet'}</span></figcaption>
            ${pts.length > 1 ? line(pts) : ''}
            <form class="pg-form" data-form="weight" data-person="${esc(p.name)}">
              <input name="value" type="number" step="0.1" min="1" inputmode="decimal" placeholder="Today's weight" value="${todayW ? todayW.v.toFixed(1) : ''}" aria-label="${esc(p.name)}: today's weight in ${unit}">
              <button class="a-btn a-btn--soft">${todayW ? 'Update' : 'Log'} today</button></form>
            ${pts.length ? table(['Date', `Weight (${unit})`], pts.slice(-30).reverse().map((x) => [short(x.day), x.v.toFixed(1)])) : ''}
          </figure>`;
        }).join('')}</div>
      </section>`;
  }

  function spendSection() {
    const s = st();
    const week = iso(monday(new Date()));
    const cur = data.spending.find((w) => w.week === week);
    const planned = s.list ? s.list.items.reduce((t, i) => t + (s.have?.[i.key] ? 0 : i.price), 0) : null;
    const weeks = Array.from({ length: 12 }, (_, i) => iso(addDays(monday(new Date()), (i - 11) * 7)));
    const rows = weeks.map((w) => data.spending.find((x) => x.week === w));
    const tracked = rows.filter((r) => r?.spent != null);
    const avg = tracked.length ? tracked.reduce((t, r) => t + r.spent, 0) / tracked.length : null;
    return `
      <section class="pg-card">
        <div class="pg-title"><span class="a-title3">Groceries and spending</span><span class="a-label">Week of ${short(week)}</span></div>
        <div class="pg-stats">
          <div class="a-stat"><span class="a-label">Budget</span><span class="a-stat__value">$${s.budget}</span></div>
          <div class="a-stat"><span class="a-label">List total</span><span class="a-stat__value">${planned != null ? money(planned) : '—'}</span></div>
          <div class="a-stat"><span class="a-label">Spent</span><span class="a-stat__value">${cur?.spent != null ? money(cur.spent) : '—'}</span></div>
        </div>
        <form class="pg-form" data-form="spend">
          <input name="spent" type="number" step="0.01" min="0" inputmode="decimal" placeholder="What you spent this week" value="${cur?.spent ?? ''}" aria-label="What you spent this week">
          <input name="store" placeholder="Store" maxlength="80" value="${esc(cur?.store || s.list?.storeName || s.listStore?.name || '')}" aria-label="Store">
          <button class="a-btn a-btn--primary">Save</button>
        </form>
        <figure class="pg-fig">
          <figcaption><b>Last 12 weeks</b><span>${avg != null ? `avg ${money(avg)} a week · line is your budget` : 'Save what you spend each week to see the trend'}</span></figcaption>
          ${tracked.length ? columns(weeks.map((w, i) => ({ label: fromIso(w).toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' }), title: `Week of ${short(w)}: ${rows[i]?.spent != null ? `${money(rows[i].spent)} of $${rows[i].budget ?? s.budget}` : 'not tracked'}`, value: rows[i]?.spent ?? null })), s.budget, '$') : ''}
          ${tracked.length ? table(['Week of', 'Spent', 'Budget', 'Store'], tracked.map((r) => [short(r.week), money(r.spent), r.budget != null ? '$' + r.budget : '—', r.store || '—'])) : ''}
        </figure>
        <div class="pg-sub"><b>Price changes</b><span class="muted">${data.priceChanges.length ? 'At the stores you price your list at' : 'Shown once a store price changes between lists'}</span></div>
        ${data.priceChanges.length ? `<ul class="pg-prices">${data.priceChanges.slice(0, 12).map((c) => `<li><span>${esc(c.name || c.item)}<small>${esc(c.store || '')}</small></span>
          <span class="num">${money(c.prev)} → ${money(c.price)}</span><span class="pg-chg">${c.change > 0 ? 'up' : 'down'} ${Math.abs(c.change * 100).toFixed(0)}%</span></li>`).join('')}</ul>` : ''}
      </section>`;
  }

  // ---------------------------------------------------------------- charts (single series, Atlas marks)
  /** Columns from one baseline, 4px rounded tops, the reference value as a hairline. Missing values draw nothing. */
  function columns(points, ref, kind) {
    const W = 320, H = 132, padL = 34, padB = 20, padT = 10;
    const max = Math.max(ref || 0, ...points.map((p) => p.value || 0)) * 1.1 || 1;
    const nice = niceMax(max);
    const y = (v) => padT + (H - padT - padB) * (1 - v / nice);
    const band = (W - padL) / points.length;
    const bw = Math.min(24, band * 0.62);
    const fmt = (v) => (kind === '$' ? '$' + r0(v) : r0(v) >= 1000 ? (v / 1000).toFixed(v % 1000 ? 1 : 0) + 'k' : r0(v));
    const ticks = [0, nice / 2, nice];
    return `<svg class="pg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(points.map((p) => p.title).join('; '))}">
      ${ticks.map((t) => `<line x1="${padL}" x2="${W}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${padL - 6}" y="${y(t) + 3.5}" class="tick" text-anchor="end">${fmt(t)}</text>`).join('')}
      ${points.map((p, i) => {
        const x = padL + band * i + (band - bw) / 2;
        const label = `<text x="${x + bw / 2}" y="${H - 5}" class="tick" text-anchor="middle">${esc(p.label)}</text>`;
        if (p.value == null) return `<g><title>${esc(p.title)}</title>${label}</g>`;
        const top = y(p.value), h = Math.max(1, y(0) - top), r = Math.min(4, h, bw / 2);
        return `<g class="bar"><title>${esc(p.title)}</title><rect x="${x - 4}" y="${padT}" width="${bw + 8}" height="${H - padT - padB}" class="hit"/>
          <path d="M${x},${y(0)} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${y(0)} Z" class="col"/>${label}</g>`;
      }).join('')}
      ${ref ? `<line x1="${padL}" x2="${W}" y1="${y(ref)}" y2="${y(ref)}" class="ref"/><text x="${W}" y="${y(ref) - 4}" class="tick ref-t" text-anchor="end">${kind === '$' ? 'budget' : 'target'} ${fmt(ref)}</text>` : ''}
    </svg>`;
  }

  /** A 2px line with an end dot and its value; the axis is the first and last date. */
  function line(pts) {
    const W = 320, H = 110, padL = 8, padR = 44, padT = 12, padB = 20;
    const t0 = fromIso(pts[0].day).getTime(), t1 = fromIso(pts[pts.length - 1].day).getTime() || t0 + 1;
    const vs = pts.map((p) => p.v);
    const lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo || 1;
    const x = (d) => padL + (W - padL - padR) * ((fromIso(d).getTime() - t0) / Math.max(1, t1 - t0));
    const y = (v) => padT + (H - padT - padB) * (1 - (v - lo + span * 0.15) / (span * 1.3));
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.day).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
    const last = pts[pts.length - 1];
    return `<svg class="pg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Weight from ${pts[0].v.toFixed(1)} on ${short(pts[0].day)} to ${last.v.toFixed(1)} on ${short(last.day)}">
      <line x1="${padL}" x2="${W - padR}" y1="${H - padB}" y2="${H - padB}" class="grid"/>
      <path d="${d}" class="ln"/>
      ${pts.map((p) => `<circle cx="${x(p.day)}" cy="${y(p.v)}" r="9" class="hit"><title>${short(p.day)}: ${p.v.toFixed(1)} ${unit}</title></circle>`).join('')}
      <circle cx="${x(last.day)}" cy="${y(last.v)}" r="4.5" class="dot"/>
      <text x="${x(last.day) + 9}" y="${y(last.v) + 4}" class="val">${last.v.toFixed(1)}</text>
      <text x="${padL}" y="${H - 5}" class="tick">${short(pts[0].day)}</text><text x="${W - padR}" y="${H - 5}" class="tick" text-anchor="end">${short(last.day)}</text>
    </svg>`;
  }

  const table = (head, rows) => `<details class="pg-table"><summary>Show as a table</summary><table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></details>`;
  const niceMax = (v) => { const p = 10 ** Math.floor(Math.log10(v)); return Math.ceil(v / p / 0.5) * 0.5 * p; };
  const conv = (v, from) => (from === unit ? v : from === 'kg' ? v * 2.20462 : v / 2.20462);

  // ---------------------------------------------------------------- actions
  async function saveMeal(entries) {
    try { await ctx.api('/api/log/meal', { method: 'PUT', body: JSON.stringify({ entries }) }); } catch (e) { return ctx.toast(e.message); }
    await load();
  }
  function plannedEntry(k, status) {
    const [day, meal, person] = k.split('|');
    const item = plannedFor(day).find((x) => x.meal === meal);
    const i = ctx.people().findIndex((p) => p.name === person);
    const d = item?.detail[i];
    return { day, meal, person, status, recipeId: item?.recipe?.id, name: item?.recipe?.name, kcal: d?.kcal, p: d?.p, c: d?.c, f: d?.f };
  }

  el.onclick = async (e) => {
    const b = e.target.closest('button');
    if (!b || b.closest('form')) return;
    if (b.dataset.day) { dayIso = b.dataset.day; otherOpen = null; return draw(); }
    if (b.dataset.unit) { unit = b.dataset.unit; localStorage.setItem('mp-weight-unit', unit); return draw(); }
    if (b.dataset.all) return saveMeal(ctx.people().map((p) => plannedEntry(key(dayIso, b.dataset.all, p.name), 'ate')));
    if (b.dataset.delExtra) { const [day, meal, person] = b.dataset.delExtra.split('|'); return saveMeal([{ day, meal, person, status: null }]); }
    if (b.dataset.log) {
      const k = b.dataset.log;
      const cur = logged().get(k);
      if (b.dataset.status === 'other') { otherOpen = otherOpen === k ? null : k; return draw(); }
      otherOpen = null;
      return saveMeal([cur?.status === b.dataset.status ? { ...plannedEntry(k, null) } : plannedEntry(k, b.dataset.status)]);
    }
  };
  el.onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    const v = Object.fromEntries(new FormData(f));
    if (f.dataset.form === 'other') {
      const [day, meal, person] = f.dataset.k.split('|');
      otherOpen = null;
      return saveMeal([{ day, meal, person, status: 'other', name: v.name || 'Something else', kcal: +v.kcal, p: v.p === '' ? null : +v.p }]);
    }
    if (f.dataset.form === 'extra') {
      return saveMeal([{ day: dayIso, meal: `extra-${Date.now().toString(36)}`, person: v.person, status: 'other', name: v.name, kcal: +v.kcal, p: v.p === '' ? null : +v.p }]);
    }
    try {
      if (f.dataset.form === 'weight') {
        await ctx.api('/api/log/weight', { method: 'PUT', body: JSON.stringify({ person: f.dataset.person, day: iso(new Date()), value: v.value === '' ? null : +v.value, unit }) });
        ctx.toast(v.value === '' ? 'Weigh-in removed' : 'Weight logged');
      }
      if (f.dataset.form === 'spend') {
        const s = st();
        const planned = s.list ? s.list.items.reduce((t, i) => t + (s.have?.[i.key] ? 0 : i.price), 0) : null;
        await ctx.api('/api/log/spend', { method: 'PUT', body: JSON.stringify({ week: iso(monday(new Date())), budget: s.budget, planned, spent: v.spent === '' ? null : +v.spent, store: v.store }) });
        ctx.toast('Saved this week\'s spending');
      }
    } catch (err) { return ctx.toast(err.message); }
    load();
  };

  load();
  return { refresh: load };
}

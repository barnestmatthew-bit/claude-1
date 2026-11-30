import {
  MEALS, DEFAULT_SPLIT, mealDetail, dayTotals, normalisePerson, macrosFromSplit,
  prepareRecipes, ingredientName, lineAmount, recipeNutrition, buildShoppingList, remixOptions,
} from '/lib/planner.js';
import { INGREDIENTS } from '/lib/ingredients.js';

// ------------------------------------------------------------------ state

const PRESETS = {
  balanced: { label: 'Balanced', p: 30, c: 40, f: 30 },
  highProtein: { label: 'High protein', p: 40, c: 35, f: 25 },
  lowCarb: { label: 'Low carb', p: 35, c: 20, f: 45 },
  endurance: { label: 'High carb', p: 25, c: 55, f: 20 },
};

const DEFAULT_STATE = {
  people: [
    { name: 'Me', kcal: 2500, ...macrosFromSplit(2500, 30, 40, 30), preset: 'balanced' },
    { name: 'Her', kcal: 1700, ...macrosFromSplit(1700, 30, 40, 30), preset: 'balanced' },
  ],
  budget: 150,
  meals: [...MEALS],
  vegetarian: false,
  days: 7,
  plan: null,
  changed: {},          // "day:meal" -> true when picked by hand
  zip: '',
  provider: '',
  store: '',
  customStore: '',
  listStore: null,
  stores: [],
  priceMode: 'value',
  have: {},             // ingredient key -> true when already in the kitchen
  list: null,
};

let me = null;                 // the signed-in account (from /api/me)
let state = structuredClone(DEFAULT_STATE);
let recipes = [];
let recipesById = new Map();
let config = { kroger: false, claude: false };

// Each account keeps a copy in this browser (opens instantly, works offline) and on the
// server (follows you to your other devices). The newer of the two wins at start-up.
const localKey = () => `mealplanner:${me?.id || 'anon'}`;
const withDefaults = (s) => ({ ...structuredClone(DEFAULT_STATE), ...(s || {}) });

function loadLocal() {
  try {
    let raw = localStorage.getItem(localKey());
    if (!raw && me?.isAdmin) raw = localStorage.getItem('mealplanner'); // from before accounts
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

let syncTimer = null;
function save() {
  state._savedAt = Date.now();
  try { localStorage.setItem(localKey(), JSON.stringify(state)); } catch { /* private mode */ }
  clearTimeout(syncTimer);
  syncTimer = setTimeout(pushState, 1500);
}
async function pushState() {
  try { await api('/api/state', { method: 'PUT', body: JSON.stringify({ state }) }); } catch { /* offline: next save retries */ }
}

async function loadState() {
  const local = loadLocal();
  let remote = null;
  try { remote = (await api('/api/state')).state; } catch { /* offline: use this device's copy */ }
  const newest = [local, remote].filter(Boolean).sort((a, b) => (b._savedAt || 0) - (a._savedAt || 0))[0];
  state = withDefaults(newest);
  if (!newest && me?.name) state.people[0].name = me.name;
  if (!newest) state.people[1].name = 'Partner';
  if (newest !== remote) pushState();
  try { localStorage.setItem(localKey(), JSON.stringify(state)); } catch { /* private mode */ }
}

// ------------------------------------------------------------------ helpers

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => '$' + (n ?? 0).toFixed(2);
const r0 = (n) => Math.round(n);
const cap = (s) => s[0].toUpperCase() + s.slice(1);

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: opts.body && typeof opts.body === 'string' ? { 'Content-Type': 'application/json' } : opts.headers,
  });
  if (res.status === 401) { location.href = '/login'; throw new Error('Please sign in'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), 3200);
}

function people() { return state.people.map(normalisePerson); }

function split() {
  const total = state.meals.reduce((s, m) => s + DEFAULT_SPLIT[m], 0);
  return Object.fromEntries(state.meals.map((m) => [m, DEFAULT_SPLIT[m] / total]));
}

// ------------------------------------------------------------------ tabs

$$('.tabs button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
function showTab(name) {
  $$('.tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  $$('.tab').forEach((t) => t.classList.toggle('active', t.id === `tab-${name}`));
  if (name === 'recipes') renderRecipes();
  if (name === 'groceries' && state.plan && !state.list) buildList();
}

// ------------------------------------------------------------------ people

const MAX_PEOPLE = 8;
const NUM_WORDS = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'];
/** Each person's colour (CSS --pc0 … --pc7), used on their card, dots and chips. */
const pc = (i) => `style="--pc:var(--pc${i % MAX_PEOPLE})"`;
const newPerson = (i) => ({ name: `Person ${i + 1}`, kcal: 2000, ...macrosFromSplit(2000, 30, 40, 30), preset: 'balanced' });

function renderHeadcount() {
  const n = state.people.length;
  $('#headcount').value = n;
  $('#headcount-out').textContent = n;
  $('#headcount-word').textContent = n === 1 ? 'person' : 'people';
  $('#brand-for').textContent = `for ${NUM_WORDS[n - 1] || n}`;
}

/** Grow or shrink the list. People you slide away are remembered, so sliding back brings them back. */
function setHeadcount(n) {
  n = Math.max(1, Math.min(MAX_PEOPLE, n));
  const old = state.people.length;
  if (n === old) return;
  state.peopleStash ||= [];
  if (n < old) state.peopleStash = [...state.people.slice(n), ...state.peopleStash].slice(0, MAX_PEOPLE);
  else while (state.people.length < n) state.people.push(state.peopleStash.shift() || newPerson(state.people.length));
  state.people = state.people.slice(0, n);
  // Keep the same budget per person.
  const { min, max } = budgetRange();
  state.budget = Math.max(min, Math.min(max, Math.round((state.budget * n) / old / 5) * 5));
  save(); renderHeadcount(); renderPeople(); renderBudget();
}
$('#headcount').addEventListener('input', (e) => setHeadcount(+e.target.value));
$('#headcount').addEventListener('change', () => { if (state.plan) buildPlan(); });

function renderPeople() {
  $('#people').innerHTML = state.people.map((p, i) => {
    const fromMacros = p.p * 4 + p.c * 4 + p.f * 9;
    const diff = fromMacros - p.kcal;
    return `
    <div class="person" data-i="${i}" ${pc(i)}>
      <input class="name" value="${esc(p.name)}" data-k="name" aria-label="Name">
      <div class="kcal-row"><input type="number" min="1000" max="6000" step="50" value="${p.kcal}" data-k="kcal" aria-label="Calories"> <span class="muted">calories / day</span></div>
      <div class="presets">${Object.entries(PRESETS).map(([k, v]) =>
        `<button data-preset="${k}" class="${p.preset === k ? 'active' : ''}">${v.label} ${v.p}/${v.c}/${v.f}</button>`).join('')}</div>
      <div class="macros">
        <label>Protein (g)<input type="number" min="0" value="${p.p}" data-k="p"></label>
        <label>Carbs (g)<input type="number" min="0" value="${p.c}" data-k="c"></label>
        <label>Fat (g)<input type="number" min="0" value="${p.f}" data-k="f"></label>
      </div>
      <div class="macro-check ${Math.abs(diff) > 75 ? 'off' : ''}">
        Macros add up to ${r0(fromMacros)} kcal${Math.abs(diff) > 75 ? ` (${diff > 0 ? '+' : ''}${r0(diff)} vs. your calorie target)` : ' ✓'} ·
        ${r0((p.p * 400) / Math.max(fromMacros, 1))}% P / ${r0((p.c * 400) / Math.max(fromMacros, 1))}% C / ${r0((p.f * 900) / Math.max(fromMacros, 1))}% F
      </div>
    </div>`;
  }).join('');
  updateSetupSummary();
}

$('#people').addEventListener('change', (e) => {
  const card = e.target.closest('.person');
  if (!card) return;
  const p = state.people[+card.dataset.i];
  const k = e.target.dataset.k;
  if (k === 'name') p.name = e.target.value.trim() || p.name;
  else if (k === 'kcal') {
    const newK = +e.target.value || p.kcal;
    // Keep the same macro percentages when calories change.
    const fromMacros = p.p * 4 + p.c * 4 + p.f * 9 || newK;
    const pct = { p: (p.p * 400) / fromMacros, c: (p.c * 400) / fromMacros, f: (p.f * 900) / fromMacros };
    Object.assign(p, macrosFromSplit(newK, pct.p, pct.c, pct.f));
  } else if (k) { p[k] = +e.target.value || 0; p.preset = null; }
  save(); renderPeople(); refreshPlanView();
});
$('#people').addEventListener('click', (e) => {
  const b = e.target.closest('[data-preset]');
  if (!b) return;
  const p = state.people[+b.closest('.person').dataset.i];
  const pre = PRESETS[b.dataset.preset];
  Object.assign(p, macrosFromSplit(p.kcal, pre.p, pre.c, pre.f), { preset: b.dataset.preset });
  save(); renderPeople(); refreshPlanView();
});

function updateSetupSummary() {
  $('#setup-summary').textContent = state.people.map((p) => `${p.name}: ${p.kcal} kcal, ${p.p}P/${p.c}C/${p.f}F`).join(' · ') + ` · ${money(state.budget).replace('.00', '')}/week`;
}

// ------------------------------------------------------------------ budget & options

// Per person per week; the slider and its labels scale with the number of people.
const TIERS = [[45, 'Tight'], [85, 'Moderate'], [130, 'Comfortable'], [Infinity, 'Premium']];
function budgetRange() {
  const n = state.people.length;
  return { min: Math.max(30, 30 * n), max: 200 * n, step: n > 3 ? 10 : 5 };
}
function renderBudget() {
  const { min, max, step } = budgetRange();
  const el = $('#budget');
  Object.assign(el, { min, max, step });
  state.budget = Math.max(min, Math.min(max, state.budget));
  el.value = state.budget;
  $('#budget-min').textContent = `$${min} · Tight`;
  $('#budget-max').textContent = `$${max} · Premium`;
  $('#budget-out').textContent = `$${state.budget}/week`;
  $('#budget-tier').textContent = TIERS.find(([t]) => state.budget / state.people.length <= t)[1];
  updateSetupSummary();
}
$('#budget').addEventListener('input', (e) => { state.budget = +e.target.value; renderBudget(); save(); });
$('#budget').addEventListener('change', () => { if (state.plan) buildPlan(); });

function renderOptions() {
  $('#meal-checks').innerHTML = MEALS.map((m) =>
    `<label class="inline"><input type="checkbox" value="${m}" ${state.meals.includes(m) ? 'checked' : ''}> ${cap(m)}</label>`).join('');
  $('#vegetarian').checked = state.vegetarian;
  $('#days').value = String(state.days);
}
$('#meal-checks').addEventListener('change', () => {
  state.meals = $$('#meal-checks input:checked').map((i) => i.value);
  if (!state.meals.length) { state.meals = ['dinner']; renderOptions(); }
  save();
});
$('#vegetarian').addEventListener('change', (e) => { state.vegetarian = e.target.checked; save(); });
$('#days').addEventListener('change', (e) => { state.days = +e.target.value; save(); });

// ------------------------------------------------------------------ plan

$('#build').addEventListener('click', () => buildPlan());

async function buildPlan() {
  const btn = $('#build');
  btn.disabled = true; btn.textContent = 'Planning…';
  try {
    const locks = {};
    if (state.plan) {
      state.plan.days.forEach((d, i) => {
        for (const [meal, slot] of Object.entries(d.meals)) if (state.changed[`${i}:${meal}`]) locks[`${i}:${meal}`] = slot.recipeId;
      });
    }
    state.plan = await api('/api/plan', {
      method: 'POST',
      body: JSON.stringify({
        people: people(), budget: state.budget, days: state.days, meals: state.meals,
        prefs: { vegetarian: state.vegetarian }, locks, seed: Math.floor(Math.random() * 1e9),
      }),
    });
    state.list = null;
    save();
    renderPlan();
    $('#setup').open = false;
  } catch (e) {
    toast(e.message);
  } finally {
    btn.disabled = false; btn.textContent = 'Rebuild my week';
  }
}

/** Recalculate portions/totals after targets change, without re-picking recipes. */
function refreshPlanView() {
  if (!state.plan) return;
  state.plan.people = people();
  state.list = null;
  save();
  renderPlan();
}

function renderPlan() {
  const plan = state.plan;
  if (!plan) { $('#plan').innerHTML = ''; $('#week-summary').classList.add('hidden'); return; }
  const ppl = people();
  const sp = plan.split || split();

  $('#plan').innerHTML = plan.days.map((day, d) => {
    const totals = dayTotals(day, recipesById, ppl, sp);
    return `
    <article class="day">
      <div class="day-head">
        <h3>${day.name}</h3>
        <div class="totals">${ppl.map((p, i) => totalsChips(p, totals[i], i)).join('')}</div>
      </div>
      <div class="day-meals">
        ${Object.entries(day.meals).map(([meal, slot]) => slotHtml(d, meal, slot, ppl, sp)).join('')}
      </div>
    </article>`;
  }).join('');
  renderSummary();
}

function totalsChips(p, t, i) {
  const chip = (got, want, unit, label) => {
    const off = want ? Math.abs(got - want) / want : 0;
    return `<span class="chip ${off > 0.12 ? 'warn' : ''}" title="${label}: ${r0(got)} of ${r0(want)}${unit}">${label} ${r0(got)}${unit}</span>`;
  };
  return `<span class="t"><span class="dot" ${pc(i)}></span>${esc(p.name)}
    ${chip(t.kcal, p.kcal, '', 'kcal')} ${chip(t.p, p.p, 'g', 'P')} ${chip(t.c, p.c, 'g', 'C')} ${chip(t.f, p.f, 'g', 'F')}</span>`;
}

function slotHtml(d, meal, slot, ppl, sp) {
  const r = recipesById.get(slot.recipeId);
  const key = `${d}:${meal}`;
  const recommended = slot.options || [];
  const all = recipes.filter((x) => x.meals.includes(meal) && (!state.vegetarian || x.tags?.includes('vegetarian')));
  const opt = (id, prefix = '') => {
    const x = recipesById.get(id);
    return x ? `<option value="${esc(id)}" ${id === slot.recipeId ? 'selected' : ''}>${prefix}${esc(x.name)}</option>` : '';
  };
  const detail = r ? mealDetail(r, ppl, meal, sp) : [];
  return `
  <div class="slot ${state.changed[key] ? 'changed' : ''}" data-key="${key}">
    <div class="meal"><span>${meal}</span>${state.changed[key] ? '<span title="Your pick: kept when you rebuild">📌 your pick</span>' : ''}</div>
    <select data-key="${key}" aria-label="${meal} on day ${d + 1}">
      <optgroup label="Picked for you">${opt(slot.recipeId, state.changed[key] ? '' : '★ ')}</optgroup>
      <optgroup label="Other good fits">${recommended.filter((id) => id !== slot.recipeId).map((id) => opt(id)).join('')}</optgroup>
      <optgroup label="All ${meal} recipes">${all.filter((x) => x.id !== slot.recipeId && !recommended.includes(x.id)).map((x) => opt(x.id)).join('')}</optgroup>
    </select>
    ${r ? `<div class="portions">${detail.map((m, i) => `<span><span class="dot" ${pc(i)}></span> ${m.mult}× · ${r0(m.kcal)} kcal · ${r0(m.p)}g P</span>`).join('')}</div>
    <div class="slot-actions"><button class="view" data-recipe="${esc(r.id)}" data-meal="${meal}">View recipe →</button>
    <button class="remix-btn" data-remix="${key}" title="Swap this meal for something else">⟳ Remix</button></div>` : '<span class="muted small">No recipe fits; add one from TikTok</span>'}
  </div>`;
}

$('#plan').addEventListener('change', (e) => {
  const sel = e.target.closest('select[data-key]');
  if (!sel) return;
  const [d, meal] = sel.dataset.key.split(':');
  const slot = state.plan.days[+d].meals[meal];
  const prev = slot.recipeId;
  slot.recipeId = sel.value;
  if (!slot.options.includes(prev)) slot.options.unshift(prev);
  state.changed[sel.dataset.key] = true;
  state.list = null;
  save();
  renderPlan();
});
$('#plan').addEventListener('click', (e) => {
  const rx = e.target.closest('[data-remix]');
  if (rx) { const [d, meal] = rx.dataset.remix.split(':'); return openRemix(+d, meal); }
  const b = e.target.closest('[data-recipe]');
  if (b) openRecipe(b.dataset.recipe, b.dataset.meal);
});

// ------------------------------------------------------------------ remix
// Mid-week change of heart: shuffle with another day, pick something that uses
// what's already in the kitchen, or have the local AI create a new meal from it.

function setSlot(d, meal, recipeId, { newGroceries = false } = {}) {
  const slot = state.plan.days[d].meals[meal];
  const prev = slot.recipeId;
  slot.recipeId = recipeId;
  slot.options = [prev, ...(slot.options || []).filter((id) => id !== prev && id !== recipeId)].slice(0, 5);
  state.changed[`${d}:${meal}`] = true;
  if (newGroceries) state.list = null; // the list now needs a few extra items
  save();
  renderPlan();
}

function openRemix(d, meal) {
  const ppl = people();
  const day = state.plan.days[d];
  const cur = recipesById.get(day.meals[meal].recipeId);
  const rx = remixOptions(state.plan, recipesById, ppl, {
    day: d, meal, have: state.have, list: state.list, prefs: { vegetarian: state.vegetarian },
  });
  const name = (id) => esc(recipesById.get(id)?.name || '?');
  const sp = state.plan.split || split();
  const kcal = (id) => { const r = recipesById.get(id); return r ? r0(mealDetail(r, ppl, meal, sp).reduce((s, m) => s + m.kcal, 0) / ppl.length) : 0; };
  const leftoverText = rx.leftovers.slice(0, 14).map((l) => esc(l.name.split(',')[0])).join(', ');

  $('#modal-body').innerHTML = `
    <div class="modal-head"><h2>Remix ${esc(day.name)}'s ${meal}</h2><button onclick="this.closest('dialog').close()" aria-label="Close">✕</button></div>
    <p class="muted small">Instead of <strong>${esc(cur?.name || 'this meal')}</strong>:</p>

    <h3>Shuffle with another day</h3>
    <p class="small muted">Trade places with that day's ${meal}. Nothing new to buy.</p>
    <div class="remix-list">${rx.swaps.length ? rx.swaps.map((s) => `
      <button class="remix-opt" data-swap="${s.day}"><span><strong>${name(s.recipeId)}</strong><br><span class="small muted">from ${esc(s.name)} · ~${kcal(s.recipeId)} kcal each</span></span><span class="tag">swap</span></button>`).join('')
      : '<p class="small muted">No other days to swap with.</p>'}</div>

    <h3>Use what you have</h3>
    <p class="small muted">Ranked by how little you'd need to buy, then by how well it fits everyone's targets.</p>
    <div class="remix-list">${rx.fromKitchen.map((f) => `
      <button class="remix-opt" data-pick="${esc(f.recipeId)}" data-extra="${f.extraCost > 0 ? 1 : 0}"><span><strong>${name(f.recipeId)}</strong><br>
        <span class="small muted">${f.missing.length ? `Buy: ${esc(f.missing.map((m) => m.split(',')[0]).join(', '))}` : 'Everything is in your kitchen'}${f.usesUp.length ? ` · uses your ${esc(f.usesUp.slice(0, 3).map((m) => m.split(',')[0].toLowerCase()).join(', '))}` : ''}</span></span>
        <span class="tag ${f.extraCost ? '' : 'ok'}">${f.extraCost ? '+' + money(f.extraCost) : 'nothing new'}</span></button>`).join('')}</div>

    <h3>Create something new</h3>
    <p class="small muted">The local AI invents a ${meal} using only what's left this week${leftoverText ? `: ${leftoverText}${rx.leftovers.length > 14 ? '…' : ''}` : ''}. Takes a minute or two.</p>
    <div class="row"><button class="primary" id="remix-create" ${rx.leftovers.length < 2 ? 'disabled' : ''}>Create a new ${meal}</button></div>
    <div id="remix-progress"></div>`;
  $('#modal').showModal();

  $('#modal-body').onclick = (e) => {
    const sw = e.target.closest('[data-swap]');
    if (sw) {
      const d2 = +sw.dataset.swap;
      const a = day.meals[meal];
      const b = state.plan.days[d2].meals[meal];
      [a.recipeId, b.recipeId] = [b.recipeId, a.recipeId];
      state.changed[`${d}:${meal}`] = true;
      state.changed[`${d2}:${meal}`] = true;
      save(); renderPlan();
      $('#modal').close();
      return toast(`Swapped with ${state.plan.days[d2].name}`);
    }
    const pk = e.target.closest('[data-pick]');
    if (pk) {
      setSlot(d, meal, pk.dataset.pick, { newGroceries: pk.dataset.extra === '1' });
      $('#modal').close();
      toast(pk.dataset.extra === '1' ? 'Swapped. Your grocery list will add the extra items.' : 'Swapped. Nothing new to buy.');
    }
  };

  $('#remix-create').onclick = async (e) => {
    e.target.disabled = true;
    const box = $('#remix-progress');
    box.innerHTML = '<ul class="steps-live"><li class="running">Starting…</li></ul>';
    try {
      const { id } = await api('/api/remix/create', { method: 'POST', body: JSON.stringify({
        meal, items: rx.leftovers, pantry: rx.pantry, people: ppl.length, vegetarian: state.vegetarian,
        mealKcal: Math.round(ppl.reduce((s, p) => s + p.kcal * (sp[meal] || 0.3), 0) / ppl.length),
      }) });
      for (;;) {
        await new Promise((r) => setTimeout(r, 1500));
        const job = await api(`/api/tiktok/${id}`);
        box.innerHTML = `<ul class="steps-live">${job.steps.map((s) => `<li class="${s.state}">${esc(s.text)}</li>`).join('')}</ul>${job.error ? `<p class="error">${esc(job.error)}</p>` : ''}`;
        if (job.status === 'error') { e.target.disabled = false; return; }
        if (job.status === 'done') {
          const r = job.recipe;
          await api('/api/recipes', { method: 'POST', body: JSON.stringify({ recipe: r }) });
          await loadRecipes();
          setSlot(d, meal, r.id, { newGroceries: true });
          $('#modal').close();
          toast(`New ${meal}: ${r.name}. Saved to your recipes.`);
          return openRecipe(r.id, meal);
        }
      }
    } catch (err) {
      box.innerHTML = `<p class="error">${esc(err.message)}</p>`;
      e.target.disabled = false;
    }
  };
}

function renderSummary() {
  const el = $('#week-summary');
  const plan = state.plan;
  if (!plan) return el.classList.add('hidden');
  el.classList.remove('hidden');
  const ppl = people();
  const sp = plan.split || split();
  const avg = ppl.map(() => ({ kcal: 0, p: 0, c: 0, f: 0 }));
  plan.days.forEach((d) => dayTotals(d, recipesById, ppl, sp).forEach((t, i) => {
    for (const k of ['kcal', 'p', 'c', 'f']) avg[i][k] += t[k] / plan.days.length;
  }));
  const cost = state.list ? listTotal() : buildShoppingList(plan, recipesById, ppl).total;
  const over = cost > state.budget;
  el.innerHTML = `
    <div><div class="small muted">Groceries${state.list?.source === 'kroger' ? ' (live prices)' : ' (estimate)'}</div>
      <span class="big ${over ? 'over' : 'under'}">${money(cost)}</span> <span class="muted">of $${state.budget}</span></div>
    ${ppl.map((p, i) => `<div class="small"><span class="who"><span class="dot" ${pc(i)}></span><strong>${esc(p.name)}</strong></span> averages
      ${r0(avg[i].kcal)} kcal · ${r0(avg[i].p)}P / ${r0(avg[i].c)}C / ${r0(avg[i].f)}F a day</div>`).join('')}
    ${over && !state.list && plan.overBudget ? `<div class="small" style="color:var(--bad)">This is the cheapest plan that still hits your calories. Raise the budget or drop a meal.</div>` : ''}
    <button id="to-groceries">Grocery list →</button>`;
  $('#to-groceries').onclick = () => showTab('groceries');
}

// ------------------------------------------------------------------ recipe modal

function openRecipe(id, meal) {
  const r = recipesById.get(id);
  if (!r) return;
  const ppl = people();
  const n = r.nutrition;
  const detail = meal ? mealDetail(r, ppl, meal, state.plan?.split || split()) : null;
  const totalMult = detail ? detail.reduce((s, m) => s + m.mult, 0) : 1;
  $('#modal-body').innerHTML = `
    <div class="modal-head">
      <div>
        <h2>${esc(r.name)}</h2>
        ${r.description ? `<p class="muted">${esc(r.description)}</p>` : ''}
        <div class="tags">${(r.tags || []).map((t) => `<span class="tag ${t === 'tiktok' ? 'tiktok' : ''}">${esc(t)}</span>`).join('')}
          ${r.prepMin ? `<span class="tag">⏱ ${r.prepMin} min</span>` : ''}</div>
      </div>
      <button onclick="this.closest('dialog').close()" aria-label="Close">✕</button>
    </div>
    <div class="macro-line"><strong>Per base serving:</strong>
      <span class="chip">${r0(n.kcal)} kcal</span><span class="chip">${r0(n.p)}g protein</span><span class="chip">${r0(n.c)}g carbs</span><span class="chip">${r0(n.f)}g fat</span><span class="chip">≈ ${money(n.cost)}</span></div>
    ${detail ? `<p class="small muted">Cook ${totalMult} servings' worth, then split: ${ppl.map((p, i) => `${esc(p.name)} gets ${detail[i].mult}× (${r0(detail[i].kcal)} kcal, ${r0(detail[i].p)}g P)`).join(', ')}.</p>` : ''}
    <table>
      <thead><tr><th>Ingredient</th>${detail ? ppl.map((p) => `<th class="num">${esc(p.name)}</th>`).join('') + '<th class="num">Cook total</th>' : '<th class="num">1 serving</th>'}</tr></thead>
      <tbody>${r.ingredients.map((line) => `<tr>
        <td>${esc(ingredientName(line))}${line.quantity ? ` <span class="muted small">(video: ${esc(line.quantity)})</span>` : ''}</td>
        ${detail ? detail.map((m) => `<td class="num">${lineAmount(line, m.mult)}</td>`).join('') + `<td class="num"><strong>${lineAmount(line, totalMult)}</strong></td>` : `<td class="num">${lineAmount(line, 1)}</td>`}
      </tr>`).join('')}</tbody>
    </table>
    <h3>Steps</h3>
    <ol class="steps">${r.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
    ${r.notes ? `<p class="small"><strong>Notes:</strong> ${esc(r.notes)}</p>` : ''}
    ${r.uncertainties?.length ? `<div class="note"><strong>Estimated:</strong> ${r.uncertainties.map(esc).join(' · ')}</div>` : ''}
    ${r.source?.url ? `<p class="small"><a href="${esc(r.source.url)}" target="_blank" rel="noopener">Original TikTok${r.source.author ? ` by @${esc(r.source.author)}` : ''} ↗</a></p>` : ''}
    ${/^(tt|rx)-/.test(r.id) ? `<button class="ghost" id="delete-recipe" style="color:var(--bad)">Delete this recipe</button>` : ''}`;
  const delBtn = $('#delete-recipe');
  if (delBtn) delBtn.onclick = async () => {
    if (!confirm(`Delete "${r.name}"?`)) return;
    await api(`/api/recipes/${encodeURIComponent(r.id)}`, { method: 'DELETE' });
    $('#modal').close();
    await loadRecipes();
    renderRecipes();
    toast('Recipe deleted');
  };
  $('#modal').showModal();
}
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') e.target.close(); });

// ------------------------------------------------------------------ recipes tab

function renderRecipes() {
  const q = $('#recipe-search').value.toLowerCase().trim();
  const meal = $('#recipe-meal').value;
  const list = recipes.filter((r) => (!meal || r.meals.includes(meal)) &&
    (!q || r.name.toLowerCase().includes(q) || r.ingredients.some((i) => ingredientName(i).toLowerCase().includes(q)) || r.tags?.some((t) => t.includes(q))));
  $('#recipe-grid').innerHTML = list.map((r) => `
    <button class="card" data-recipe="${esc(r.id)}">
      <span class="title">${esc(r.name)}</span>
      <span class="small muted">${r.meals.map(cap).join(' · ')}${r.prepMin ? ` · ${r.prepMin} min` : ''}</span>
      <span class="macro-line small"><span class="chip">${r0(r.nutrition.kcal)} kcal</span><span class="chip">${r0(r.nutrition.p)}P</span><span class="chip">${r0(r.nutrition.c)}C</span><span class="chip">${r0(r.nutrition.f)}F</span><span class="muted">${money(r.nutrition.cost)}/serving</span></span>
      <span class="tags">${(r.tags || []).slice(0, 4).map((t) => `<span class="tag ${t === 'tiktok' ? 'tiktok' : ''}">${esc(t)}</span>`).join('')}</span>
    </button>`).join('') || '<p class="muted">No recipes match.</p>';
}
$('#recipe-search').addEventListener('input', renderRecipes);
$('#recipe-meal').addEventListener('change', renderRecipes);
$('#recipe-grid').addEventListener('click', (e) => {
  const c = e.target.closest('[data-recipe]');
  if (c) openRecipe(c.dataset.recipe);
});

async function loadRecipes() {
  recipes = prepareRecipes(await api('/api/recipes'));
  recipesById = new Map(recipes.map((r) => [r.id, r]));
}

// ------------------------------------------------------------------ groceries

const CHAIN_HINTS = {
  kroger: 'Official Kroger API: exact shelf and sale prices at the store you pick (Kroger, Ralphs, Fred Meyer, King Soopers, Smith’s, Fry’s, Harris Teeter, QFC…).',
  target: 'Reads target.com’s own product search, so prices are for the Target store you pick. Unofficial: if Target changes its site, the app falls back to your prices and estimates.',
  walmart: 'Reads walmart.com search pages, so these are Walmart’s pickup prices for your ZIP. Walmart often blocks this. If it does, scan a Walmart receipt below instead.',
  aldi: 'Reads aldi.us product search (experimental). Aldi prices are nearly identical across a region.',
  custom: 'Uses only prices from your price book (receipts and prices you type in), plus estimates for anything missing. Works for any store.',
};

function currentStore() {
  if (state.provider === 'custom') {
    const name = state.customStore?.trim();
    return name ? { provider: 'custom', id: null, name } : null;
  }
  const s = state.stores.find((x) => x.id === state.store && x.provider === state.provider);
  return s || null;
}

function renderStores() {
  const providers = config.providers || [];
  $('#chain').innerHTML = `<option value="">Estimated prices only</option>` +
    providers.map((p) => `<option value="${p.id}" ${p.id === state.provider ? 'selected' : ''} ${p.available ? '' : 'disabled'}>${esc(p.label)}${p.available ? '' : ' (needs setup)'}</option>`).join('') +
    `<option value="custom" ${state.provider === 'custom' ? 'selected' : ''}>Another store (my prices)</option>`;
  const custom = state.provider === 'custom';
  $('#zip').value = state.zip;
  $$('#find-stores, #geo, #store').forEach((el) => el.classList.toggle('hidden', custom || !state.provider));
  $('#custom-store').classList.toggle('hidden', !custom);
  $('#custom-store').value = state.customStore || '';
  $('#custom-stores').innerHTML = Object.entries(book.stores || {}).filter(([k]) => k.startsWith('custom:')).map(([, s]) => `<option value="${esc(s.name)}">`).join('');
  const stores = state.stores.filter((s) => s.provider === state.provider);
  $('#store').innerHTML = stores.length
    ? stores.map((s) => `<option value="${esc(s.id)}" ${s.id === state.store ? 'selected' : ''}>${esc(s.name)}${s.address ? ` (${esc(s.address)})` : ''}</option>`).join('')
    : '<option value="">Find stores first</option>';
  $$('#price-mode button').forEach((b) => b.classList.toggle('active', b.dataset.mode === state.priceMode));
  const p = providers.find((x) => x.id === state.provider);
  $('#store-hint').innerHTML = !state.provider
    ? 'Pick a store to get real prices. <b>Compare stores</b> prices your list at every chain near your ZIP, plus your saved stores.'
    : `${esc(CHAIN_HINTS[state.provider] || p?.note || '')} <b>Cheapest option</b> picks the lowest-cost matching product (often the store brand). <b>Best match</b> takes the store’s top result.`;
  const st = currentStore();
  $('#receipt-store-label').textContent = st ? `Prices will be saved for: ${st.name}` : 'Pick a store above first (or choose “Another store” and type its name).';
  renderBook();
}

async function findStores(params) {
  if (!state.provider || state.provider === 'custom') return;
  const btn = $('#find-stores');
  btn.disabled = true;
  try {
    const found = await api('/api/stores?' + new URLSearchParams({ provider: state.provider, ...params }));
    state.stores = [...state.stores.filter((s) => s.provider !== state.provider), ...found.map((s) => ({ ...s, provider: state.provider, zip: s.zip || params.zip }))];
    state.store = found[0]?.id ?? '';
    if (!found.length) toast('No stores found nearby');
    state.list = null;
    save(); renderStores();
  } catch (e) { toast(e.message); } finally { btn.disabled = false; }
}
$('#chain').addEventListener('change', (e) => {
  state.provider = e.target.value;
  const first = state.stores.find((s) => s.provider === state.provider);
  state.store = first?.id ?? '';
  state.list = null; save(); renderStores();
  if (state.provider && state.provider !== 'custom' && !first && /^\d{5}$/.test(state.zip)) findStores({ zip: state.zip });
});
$('#find-stores').addEventListener('click', () => {
  state.zip = $('#zip').value.trim();
  findStores({ zip: state.zip });
});
$('#zip').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#find-stores').click(); });
$('#geo').addEventListener('click', () => {
  if (!navigator.geolocation) return toast('Location not available in this browser');
  navigator.geolocation.getCurrentPosition(
    (pos) => findStores({ lat: pos.coords.latitude.toFixed(4), lon: pos.coords.longitude.toFixed(4) }),
    () => toast('Could not get your location; enter a ZIP instead'),
  );
});
$('#store').addEventListener('change', (e) => { state.store = e.target.value; state.list = null; save(); renderStores(); });
$('#custom-store').addEventListener('change', (e) => { state.customStore = e.target.value.trim(); state.list = null; save(); renderStores(); });
$('#price-mode').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  state.priceMode = b.dataset.mode; state.list = null; save(); renderStores();
});
$('#get-prices').addEventListener('click', buildList);

async function buildList() {
  if (!state.plan) { $('#groceries').innerHTML = '<p class="muted">Build a week plan first.</p>'; return; }
  const store = currentStore();
  if (state.provider && !store) toast(state.provider === 'custom' ? 'Type the store name first' : 'Find and pick a store first; showing estimates for now');
  const btn = $('#get-prices');
  btn.disabled = true; btn.textContent = store ? 'Checking prices… (can take ~30 s)' : 'Building…';
  try {
    state.list = await api('/api/shopping-list', {
      method: 'POST',
      body: JSON.stringify({ plan: state.plan, store, mode: state.priceMode }),
    });
    state.listStore = store;
    // Pantry staples start ticked as "already have".
    for (const it of state.list.items) if (it.pantry && !(it.key in state.have)) state.have[it.key] = true;
    save();
    renderList();
    renderSummary();
    if (state.list.error) toast(state.list.error);
  } catch (e) { toast(e.message); } finally {
    btn.disabled = false; btn.textContent = 'Build grocery list';
  }
}

// ---- compare stores
$('#compare').addEventListener('click', async () => {
  if (!state.plan) return toast('Build a week plan first');
  const zip = $('#zip').value.trim() || state.zip;
  if (!/^\d{5}$/.test(zip) && !Object.keys(book.stores || {}).length) {
    state.provider = state.provider || 'target'; renderStores();
    return toast('Enter your ZIP code first');
  }
  state.zip = zip; save();
  const btn = $('#compare');
  btn.disabled = true; btn.textContent = 'Comparing… (up to a minute)';
  $('#compare-results').innerHTML = '';
  try {
    const r = await api('/api/compare', { method: 'POST', body: JSON.stringify({ plan: state.plan, zip, mode: state.priceMode }) });
    const ok = r.stores.filter((x) => !x.error || x.mine).sort((a, b) => a.total - b.total);
    const bad = r.stores.filter((x) => x.error && !x.mine);
    $('#compare-results').innerHTML = `
      <div class="panel">
        <h3>Your list at stores near ${esc(zip)}</h3>
        <table>
          <thead><tr><th>Store</th><th class="num">Total</th><th class="num">Real prices</th><th></th></tr></thead>
          <tbody>
            ${ok.map((x, i) => `<tr>
              <td>${i === 0 ? '🏆 ' : ''}<strong>${esc(x.label)}</strong><div class="small muted">${esc(x.store?.name || '')}${x.store?.address ? ` · ${esc(x.store.address)}` : ''}</div></td>
              <td class="num"><strong>${money(x.total)}</strong></td>
              <td class="num small">${x.live + x.mine}/${x.count}${x.mine ? ` <span class="muted">(${x.mine} yours)</span>` : ''}</td>
              <td><button data-use="${i}">Use</button></td></tr>`).join('')}
            <tr><td class="muted">App estimate (national averages)</td><td class="num muted">${money(r.estimate)}</td><td></td><td></td></tr>
          </tbody>
        </table>
        ${bad.length ? `<p class="small muted">No prices from: ${bad.map((x) => `<b>${esc(x.label)}</b> (${esc(x.error)})`).join('; ')}</p>` : ''}
        <p class="small muted">Items a store didn't have are counted at the estimate, so compare the “Real prices” column too.</p>
      </div>`;
    $$('#compare-results [data-use]').forEach((b) => b.addEventListener('click', () => {
      const x = ok[+b.dataset.use];
      state.provider = x.provider;
      if (x.provider === 'custom') state.customStore = x.store.name;
      else {
        state.stores = [...state.stores.filter((s) => !(s.provider === x.provider && s.id === x.store.id)), { ...x.store, provider: x.provider }];
        state.store = x.store.id;
      }
      save(); renderStores(); buildList();
    }));
  } catch (e) { toast(e.message); } finally {
    btn.disabled = false; btn.textContent = 'Compare stores';
  }
});

// ---- price book & receipts
let book = { stores: {} };
async function loadBook() {
  try { book = await api('/api/pricebook'); } catch { /* server too old */ }
}

function renderBook() {
  const entries = Object.entries(book.stores || {});
  $('#book-summary').innerHTML = entries.length
    ? `<strong>Your price book:</strong> ${entries.map(([k, s]) => `<span class="tag">${esc(s.name)} · ${Object.keys(s.items).length} prices <button class="ghost small" data-del-store="${esc(k)}" title="Delete" style="padding:0 4px">✕</button></span>`).join(' ')}`
    : '<span class="muted">No saved prices yet.</span>';
}
$('#book-summary').addEventListener('click', async (e) => {
  const k = e.target.dataset.delStore;
  if (!k || !confirm(`Delete all saved prices for ${book.stores[k]?.name}?`)) return;
  await api(`/api/pricebook?store=${encodeURIComponent(k)}`, { method: 'DELETE' });
  await loadBook(); renderStores();
});

const ING_OPTIONS = () => Object.entries(INGREDIENTS).sort((a, b) => a[1].name.localeCompare(b[1].name));
let receiptLines = [];

$('#receipt-file').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  if (!currentStore()) return toast('Pick the store first (or choose “Another store” and type its name)');
  $('#receipt-lines').innerHTML = '<p class="muted">Reading receipt…</p>';
  try {
    const r = await api('/api/receipt', { method: 'POST', body: f, headers: { 'Content-Type': f.type || 'image/jpeg' } });
    receiptLines = r.lines;
    renderReceipt();
  } catch (err) { $('#receipt-lines').innerHTML = `<p class="error">${esc(err.message)}</p>`; }
});

function renderReceipt() {
  if (!receiptLines.length) { $('#receipt-lines').innerHTML = '<p class="muted">No priced items found. Try a flatter, brighter photo.</p>'; return; }
  const opts = ING_OPTIONS();
  $('#receipt-lines').innerHTML = `
    <table class="edit-table">
      <thead><tr><th>On receipt</th><th>Is this…</th><th>Package</th><th class="num">Price</th></tr></thead>
      <tbody>${receiptLines.map((l, i) => `<tr>
        <td class="small">${esc(l.text)}</td>
        <td><select data-r="${i}" data-f="suggestion"><option value="">— skip —</option>${opts.map(([id, ing]) => `<option value="${id}" ${id === l.suggestion ? 'selected' : ''}>${esc(ing.name)}</option>`).join('')}</select></td>
        <td><input data-r="${i}" data-f="label" placeholder="${esc(l.suggestion ? INGREDIENTS[l.suggestion].pkg.label : 'e.g. 16 oz')}" value="${esc(l.label || (l.grams ? sizeLabel(l.grams) : ''))}" style="width:90px"></td>
        <td class="num"><input data-r="${i}" data-f="price" type="number" step="0.01" min="0" value="${l.price}" class="g"></td></tr>`).join('')}</tbody>
    </table>
    <div class="actions"><button class="primary" id="save-receipt">Save ${receiptLines.filter((l) => l.suggestion).length} prices</button>
      <span class="small muted">Check each match. Unmatched lines are skipped.</span></div>`;
  $('#save-receipt').onclick = saveReceipt;
}
$('#receipt-lines').addEventListener('change', (e) => {
  const i = e.target.dataset.r;
  if (i === undefined) return;
  receiptLines[+i][e.target.dataset.f] = e.target.dataset.f === 'price' ? +e.target.value : e.target.value || null;
  if (e.target.dataset.f === 'label') receiptLines[+i].grams = null;
  if (e.target.dataset.f === 'suggestion') renderReceipt();
});

function sizeLabel(g) {
  const oz = g / 28.35;
  return oz >= 16 ? `${+(oz / 16).toFixed(2)} lb` : `${+oz.toFixed(1)} oz`;
}

async function saveReceipt() {
  const store = currentStore();
  const entries = receiptLines.filter((l) => l.suggestion && l.price > 0)
    .map((l) => ({ key: l.suggestion, price: l.price, grams: l.grams, label: l.label || (l.grams ? sizeLabel(l.grams) : ''), source: 'receipt' }));
  if (!entries.length) return toast('Nothing to save');
  await api('/api/pricebook', { method: 'POST', body: JSON.stringify({ store, entries }) });
  await loadBook();
  receiptLines = [];
  $('#receipt-lines').innerHTML = `<p>✓ Saved ${entries.length} prices for ${esc(store.name)}.</p>`;
  renderStores();
  if (state.plan) buildList();
}

// ---- type a price on the list
async function editPrice(key) {
  const it = state.list.items.find((x) => x.key === key);
  const store = state.listStore || currentStore() || { provider: 'custom', name: 'My prices' };
  const price = prompt(`What does ${it.name} cost at ${store.name}?\n(price for one package)`, it.unitPrice ? it.unitPrice.toFixed(2) : '');
  if (price === null || !(+price > 0)) return;
  const label = prompt('Package size (e.g. 16 oz, 2 lb, 12 ct, each):', it.packageLabel || INGREDIENTS[key]?.pkg.label || '');
  if (label === null) return;
  await api('/api/pricebook', { method: 'POST', body: JSON.stringify({ store, entries: [{ key, price: +price, label, source: 'manual' }] }) });
  await loadBook();
  toast(`Saved. ${it.name} is now ${money(+price)} at ${store.name}.`);
  buildList();
}

function listTotal() {
  return state.list.items.reduce((s, i) => s + (state.have[i.key] ? 0 : i.price), 0);
}

function renderList() {
  const list = state.list;
  if (!list) return;
  const groups = new Map();
  for (const it of list.items) {
    if (!groups.has(it.aisle)) groups.set(it.aisle, []);
    groups.get(it.aisle).push(it);
  }
  const total = listTotal();
  $('#groceries').innerHTML = `
    <div class="panel total-bar">
      <div>
        <div class="small muted">${list.storeName ? `${esc(list.storeName)} · ${list.liveCount || 0} live + ${list.mineCount || 0} yours out of ${list.items.length} items` : 'Estimated prices (pick a store for real ones)'}${list.error ? ` · <span style="color:var(--warn)">${esc(list.error)}</span>` : ''}</div>
        <span class="summary big ${total > state.budget ? 'over' : 'under'}" style="all:unset;font-size:24px;font-weight:700;color:${total > state.budget ? 'var(--bad)' : 'var(--accent)'}">${money(total)}</span>
        <span class="muted"> of $${state.budget} budget · ${list.items.filter((i) => !state.have[i.key]).length} items to buy</span>
      </div>
      <div class="row" style="margin:0">
        <button id="copy-list">Copy list</button>
        <button id="print-list">Print</button>
      </div>
    </div>
    <div class="panel">
      ${[...groups].map(([aisle, items]) => `
        <div class="aisle"><h3>${esc(aisle)}</h3>
          ${items.map((it) => itemHtml(it)).join('')}
        </div>`).join('')}
    </div>`;
  $('#copy-list').onclick = copyList;
  $('#print-list').onclick = () => window.print();
}

function itemHtml(it) {
  const have = !!state.have[it.key];
  const p = it.product;
  return `
  <label class="item ${have ? 'have' : ''}">
    <input type="checkbox" data-have="${esc(it.key)}" ${have ? 'checked' : ''} title="Already have it">
    <div>
      <div class="iname">${esc(it.name)} <span class="muted small">need ${esc(it.amount)}</span></div>
      <div class="sub">
        ${p ? `Buy ${p.soldBy === 'WEIGHT' ? esc(p.size) : `${it.packages} × ${esc(p.size || '')}`}: <a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.brand ? `${p.brand} · ` : '')}${esc(p.description)}</a>`
          : `Buy ${it.packages}${it.packageLabel ? ` × ${esc(it.packageLabel)}` : ''}`}
        ${it.pantry ? ' · pantry staple' : ''}
        ${it.note ? ` · <span title="${esc(it.note)}">${esc(it.priceSource === 'estimate' && it.note.length > 60 ? 'price is an estimate' : it.note)}</span>` : ''}
      </div>
      <div class="sub">For: ${esc(it.usedIn.slice(0, 4).join(', '))}${it.usedIn.length > 4 ? ` +${it.usedIn.length - 4} more` : ''}</div>
    </div>
    <div class="price">${money(it.price)}
      <span class="badge ${it.priceSource === 'live' ? 'live' : it.priceSource === 'mine' ? 'mine' : ''}">${{ live: 'live', mine: 'yours' }[it.priceSource] || 'est.'}</span>
      <button class="ghost edit" data-edit="${esc(it.key)}" title="Enter the price you pay">✎</button>
      ${p?.onSale ? `<div><span class="badge sale">sale, reg ${money(p.regularPrice)}</span></div>` : ''}
    </div>
  </label>`;
}

$('#groceries').addEventListener('click', (e) => {
  const k = e.target.dataset.edit;
  if (k) { e.preventDefault(); editPrice(k); }
});
$('#groceries').addEventListener('change', (e) => {
  const k = e.target.dataset.have;
  if (k === undefined) return;
  state.have[k] = e.target.checked;
  save();
  renderList();
});

function copyList() {
  const lines = [];
  let aisle = '';
  for (const it of state.list.items) {
    if (state.have[it.key]) continue;
    if (it.aisle !== aisle) { aisle = it.aisle; lines.push('', aisle.toUpperCase()); }
    const what = it.product ? `${it.product.brand ? it.product.brand + ' ' : ''}${it.product.description} (${it.product.size})` : it.name;
    lines.push(`☐ ${it.packages > 1 && !it.product?.soldBy?.includes('WEIGHT') ? it.packages + ' × ' : ''}${what} ${money(it.price)}`);
  }
  lines.push('', `TOTAL ≈ ${money(listTotal())}`);
  navigator.clipboard.writeText(lines.join('\n').trim()).then(() => toast('Grocery list copied'), () => toast('Copy failed'));
}

// ------------------------------------------------------------------ TikTok import

$('#tt-go').addEventListener('click', () => {
  const url = $('#tt-url').value.trim();
  if (!url) return toast('Paste a TikTok link first');
  startImport(api('/api/tiktok', { method: 'POST', body: JSON.stringify({ url, text: $('#tt-text').value.trim() || undefined }) }));
});
$('#tt-url').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#tt-go').click(); });
$('#tt-text-go').addEventListener('click', () => {
  const text = $('#tt-text').value.trim();
  if (!text) return toast('Paste some text first');
  startImport(api('/api/tiktok', { method: 'POST', body: JSON.stringify({ text }) }));
});
$('#tt-file').addEventListener('change', (e) => {
  const f = e.target.files[0];
  if (!f) return;
  const text = $('#tt-text').value.trim();
  startImport(api('/api/tiktok/upload' + (text ? `?text=${encodeURIComponent(text.slice(0, 1500))}` : ''), { method: 'POST', body: f, headers: { 'Content-Type': f.type || 'video/mp4' } }));
  e.target.value = '';
});

let importedRecipe = null;

async function startImport(promise) {
  $('#tt-result').innerHTML = '';
  $('#tt-progress').innerHTML = '<div class="panel"><ul class="steps-live"><li class="running">Starting…</li></ul></div>';
  $$('#tt-go, #tt-text-go').forEach((b) => (b.disabled = true));
  try {
    const { id } = await promise;
    for (;;) {
      await new Promise((r) => setTimeout(r, 1200));
      const job = await api(`/api/tiktok/${id}`);
      $('#tt-progress').innerHTML = `<div class="panel"><ul class="steps-live">${job.steps.map((s) => `<li class="${s.state}">${esc(s.text)}</li>`).join('')}</ul>
        ${job.error ? `<p class="error">${esc(job.error)}</p>` : ''}</div>`;
      if (job.status === 'done') { importedRecipe = job.recipe; renderImported(); break; }
      if (job.status === 'error') break;
    }
  } catch (e) {
    $('#tt-progress').innerHTML = `<div class="panel"><p class="error">${esc(e.message)}</p></div>`;
  } finally {
    $$('#tt-go, #tt-text-go').forEach((b) => (b.disabled = false));
  }
}

function renderImported() {
  const r = importedRecipe;
  r.nutrition = recipeNutrition(r);
  const n = r.nutrition;
  $('#tt-result').innerHTML = `
    <div class="panel">
      <div class="row" style="margin-top:0"><input id="tt-name" value="${esc(r.name)}" style="flex:1;font-size:18px;font-weight:600" aria-label="Recipe name"></div>
      <p class="muted">${esc(r.description || '')}</p>
      <div class="checks" id="tt-meals">${MEALS.map((m) => `<label class="inline"><input type="checkbox" value="${m}" ${r.meals.includes(m) ? 'checked' : ''}> ${cap(m)}</label>`).join('')}</div>
      <div class="macro-line"><strong>Per serving</strong> (video makes ${r.servingsInVideo}):
        <span class="chip">${r0(n.kcal)} kcal</span><span class="chip">${r0(n.p)}g P</span><span class="chip">${r0(n.c)}g C</span><span class="chip">${r0(n.f)}g F</span><span class="chip">≈ ${money(n.cost)}</span></div>
      <p class="small muted">Made with: ${esc(r.engine || 'n/a')} · Read from: ${(r.sourcesUsed || []).join(', ') || 'n/a'}. Check the amounts, then edit any grams before saving. Ingredients marked ✓ use the app's nutrition and price data.</p>
      <table class="edit-table">
        <thead><tr><th>Ingredient</th><th>In video</th><th class="num">g / serving</th></tr></thead>
        <tbody>${r.ingredients.map((l, i) => `<tr>
          <td>${l.id ? '✓ ' : ''}${esc(ingredientName(l))}</td>
          <td class="muted">${esc(l.quantity || '')}</td>
          <td class="num"><input class="g" type="number" min="0" step="1" value="${r0(l.g)}" data-i="${i}"></td></tr>`).join('')}</tbody>
      </table>
      <h3>Steps</h3>
      <ol class="steps">${r.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
      ${r.notes ? `<p class="small"><strong>Notes:</strong> ${esc(r.notes)}</p>` : ''}
      ${r.uncertainties?.length ? `<div class="note"><strong>Had to estimate:</strong> ${r.uncertainties.map(esc).join(' · ')}</div>` : ''}
      <div class="actions"><button class="primary" id="tt-save">Save to my recipes</button>
        <span class="small muted">Saved recipes are used when you build your week, and you can pick them in any matching meal slot.</span></div>
    </div>`;
  $$('#tt-result input.g').forEach((inp) => inp.addEventListener('change', () => {
    const line = r.ingredients[+inp.dataset.i];
    const newG = Math.max(0, +inp.value || 0);
    if (!line.id && line.g > 0) { // scale the per-line macros Claude estimated
      const k = newG / line.g;
      for (const f of ['kcal', 'p', 'c', 'f', 'estPrice']) line[f] = (line[f] || 0) * k;
    }
    line.g = newG;
    renderImported();
  }));
  $('#tt-save').onclick = async () => {
    r.name = $('#tt-name').value.trim() || r.name;
    r.meals = $$('#tt-meals input:checked').map((i) => i.value);
    if (!r.meals.length) return toast('Pick at least one meal type');
    const { nutrition, ...clean } = r;
    try {
      await api('/api/recipes', { method: 'POST', body: JSON.stringify({ recipe: clean }) });
      await loadRecipes();
      if (state.plan) renderPlan();
      toast(`Saved “${r.name}”. It's now in your recipe options.`);
      $('#tt-result').innerHTML = '';
      $('#tt-progress').innerHTML = '';
      $('#tt-url').value = '';
    } catch (e) { toast(e.message); }
  };
}

// ------------------------------------------------------------------ phone

async function openPhone() {
  let info;
  try { info = await api('/api/phone'); } catch (e) { return toast(e.message); }
  const isIOS = /iPhone|iPad/.test(navigator.userAgent);
  const shareUrl = `${info.url}/share?url=`;
  $('#modal-body').innerHTML = `
    <div class="modal-head"><h2>Use it on your phone</h2><button onclick="this.closest('dialog').close()" aria-label="Close">✕</button></div>
    <div class="phone-box">
      <div>${info.qr}</div>
      <div>
        <p><strong>1. Open it.</strong> With your phone on the same Wi-Fi as this computer, scan the code with the camera, or type:</p>
        <p>${info.urls.map((u) => `<code>${esc(u)}</code>`).join('<br>')}</p>
        <p class="small muted">If one address doesn't load, try the next. On a Mac, click <b>Allow</b> if macOS asks whether “node” may accept incoming connections.${info.password ? '' : ' Set <code>APP_PASSWORD</code> in <code>.env</code> to keep others on your Wi-Fi out.'}</p>
      </div>
    </div>
    <h3>2. Add it to your home screen</h3>
    <ul class="steps-plain">
      <li><b>iPhone (Safari):</b> tap Share <span aria-hidden="true">⎙</span> → <b>Add to Home Screen</b>. It then opens full-screen like an app.</li>
      <li><b>Android (Chrome):</b> tap ⋮ → <b>Add to Home screen</b> (or <b>Install app</b>).</li>
    </ul>
    <h3>3. Send TikToks straight to it</h3>
    <ul class="steps-plain">
      <li><b>Android:</b> once it's installed over HTTPS (see “Away from home”), “Meals” appears in TikTok's <b>Share → More</b> menu.</li>
      <li><b>iPhone:</b> make a one-time Shortcut. In the Shortcuts app: <b>+</b> → <b>Add Action</b> → <b>URL</b> and enter <code>${esc(shareUrl)}</code>. Then add <b>Shortcut Input</b> right after it (tap the end of the URL → <b>Select Variable</b> → Shortcut Input). Add the action <b>Open URLs</b>. In the shortcut's settings (ⓘ) turn on <b>Show in Share Sheet</b> and name it “Add to Meals”. In TikTok: <b>Share → More → Add to Meals</b>.</li>
    </ul>
    <h3>Away from home</h3>
    <p class="small">The app runs on this computer, so your phone needs to reach it. On your home Wi-Fi it just works. To reach it from anywhere, privately and for free, install <a href="https://tailscale.com/download" target="_blank" rel="noopener">Tailscale</a> on this computer and your phone (same account). Then run <code>tailscale serve --bg ${location.port || 3000}</code> on this computer and open the <code>https://…ts.net</code> address it prints. Over HTTPS, the app also keeps working offline in the store and can use your location to find stores.</p>
    <p class="small muted">Keep this computer awake while you use it from your phone (for example, run <code>caffeinate -s npm start</code> on a Mac).</p>`;
  $('#modal').showModal();
}
$('#share-help').addEventListener('click', (e) => { e.preventDefault(); openPhone(); });

// ------------------------------------------------------------------ account

function renderAccountButton() {
  if (!me) return;
  $('#account .avatar').textContent = (me.name || '?').trim()[0].toUpperCase();
  $('#account .acct-name').textContent = me.name;
}

async function shareOrCopy(url, title) {
  if (navigator.share) { try { await navigator.share({ title, url }); return; } catch { /* cancelled: fall back to copy */ } }
  try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch { toast('Copy the link from the box'); }
}

async function openAccount() {
  $('#modal-body').innerHTML = `
    <div class="modal-head"><h2>${esc(me.name)}</h2><button onclick="this.closest('dialog').close()" aria-label="Close">✕</button></div>
    <p class="muted small">${me.email ? esc(me.email) + ' · ' : ''}${me.isAdmin ? 'Owner' : 'Member'} · ${me.importsLeft} TikTok imports left today</p>

    <h3>Invite a friend</h3>
    <p class="small muted">Makes a link that lets one person create their own account, with their own plan, recipes and prices. It works for 14 days.</p>
    <div class="row"><button class="primary" id="mk-invite">Create invite link</button></div>
    <div id="invite-out"></div>

    <h3>Use on another device</h3>
    <p class="small muted">A one-time link that signs this account in on another phone or computer (good for 30 minutes).</p>
    <div class="row"><button id="mk-signin">Create sign-in link</button> <button class="ghost" id="phone-setup">Phone setup &amp; TikTok sharing</button></div>
    <div id="signin-out"></div>

    <h3>Your name</h3>
    <div class="row"><input id="my-name" value="${esc(me.name)}" maxlength="60" aria-label="Your name"> <button id="save-name">Save</button></div>

    <h3>Privacy</h3>
    <label class="inline"><input type="checkbox" id="ads-consent" ${me.adsConsent ? 'checked' : ''}> Personalized ads and offers</label>
    <p class="small muted">Uses what you do in the app (budgets, stores, kinds of recipes), never your calorie or health targets. Turning it off deletes what was recorded. <a href="/privacy" target="_blank">Privacy details</a></p>
    <div class="row"><a href="/api/me/export" download><button class="ghost" type="button" tabindex="-1">Download my data</button></a>
    ${me.isAdmin ? '' : '<button class="ghost" id="delete-me" style="color:var(--bad)">Delete my account</button>'}</div>

    ${me.isAdmin ? '<h3>Members</h3><div id="members" class="small muted">Loading…</div>' : ''}

    <form method="post" action="/logout" class="row" style="margin-top:22px"><button class="ghost" style="color:var(--bad)">Sign out</button></form>`;
  $('#modal').showModal();

  const linkBox = (url, note) => `<div class="row"><input readonly value="${esc(url)}" style="flex:1 1 220px" onclick="this.select()"> <button class="primary" data-share="${esc(url)}">Share</button></div><p class="small muted">${note}</p>`;
  $('#mk-invite').onclick = async () => {
    try {
      const r = await api('/api/invites', { method: 'POST', body: JSON.stringify({}) });
      $('#invite-out').innerHTML = linkBox(r.url, `Works once, for ${r.days} days. Your friend opens it and picks a name.`);
    } catch (e) { toast(e.message); }
  };
  $('#mk-signin').onclick = async () => {
    try {
      const r = await api('/api/signin-link', { method: 'POST', body: '{}' });
      $('#signin-out').innerHTML = linkBox(r.url, `Works once, for ${r.minutes} minutes. Open it on the other device. Don't send it to anyone else.`);
    } catch (e) { toast(e.message); }
  };
  $('#modal-body').addEventListener('click', (e) => {
    const b = e.target.closest('[data-share]');
    if (b) shareOrCopy(b.dataset.share, 'Meal Planner');
  });
  $('#phone-setup').onclick = () => openPhone();
  $('#ads-consent').onchange = (e) => setConsent(e.target.checked);
  if ($('#delete-me')) $('#delete-me').onclick = async () => {
    const typed = prompt('This deletes your account, plan, recipes and prices for good. Type DELETE to confirm.');
    if (typed !== 'DELETE') return;
    try {
      await api('/api/me', { method: 'DELETE', body: JSON.stringify({ confirm: 'DELETE' }) });
      try { localStorage.removeItem(localKey()); } catch { /* ignore */ }
      location.href = '/login';
    } catch (e) { toast(e.message); }
  };
  $('#save-name').onclick = async () => {
    const name = $('#my-name').value.trim();
    if (!name) return;
    await api('/api/me', { method: 'PATCH', body: JSON.stringify({ name }) });
    me.name = name;
    renderAccountButton();
    toast('Saved');
  };
  if (me.isAdmin) {
    try {
      const list = await api('/api/users');
      $('#members').innerHTML = list.map((u) => `<div class="row" style="margin:6px 0;justify-content:space-between">
        <span><strong>${esc(u.name)}</strong>${u.email ? ' · ' + esc(u.email) : ''}${u.is_admin ? ' · owner' : ''}<br><span class="muted">joined ${new Date(u.created_at).toLocaleDateString()}${u.last_seen ? ' · last seen ' + new Date(u.last_seen).toLocaleDateString() : ''}</span></span>
        ${u.is_admin ? '' : `<button class="ghost small" data-remove="${u.id}" style="color:var(--bad)">Remove</button>`}</div>`).join('');
      $('#members').onclick = async (e) => {
        const b = e.target.closest('[data-remove]');
        if (!b || !confirm('Remove this member and all their data? This cannot be undone.')) return;
        await api(`/api/users/${b.dataset.remove}`, { method: 'DELETE' });
        b.closest('.row').remove();
        toast('Member removed');
      };
    } catch (e) { $('#members').textContent = e.message; }
  }
}
$('#account').addEventListener('click', openAccount);

async function setConsent(ads) {
  try {
    await api('/api/consent', { method: 'POST', body: JSON.stringify({ ads }) });
    me.adsConsent = ads;
    toast(ads ? 'Personalized ads on. Thanks!' : 'Personalized ads off');
  } catch (e) { toast(e.message); }
}

// Asked once per account. Both answers get the same weight; it can be changed later.
function askConsent() {
  $('#modal-body').innerHTML = `
    <div class="modal-head"><h2>Personalized ads?</h2></div>
    <p>This app is free. To keep it that way it may show ads and offers, for example grocery deals at stores you use.</p>
    <p>If you allow it, we'll use what you do in the app (your budget, the stores you pick, the kinds of recipes you save) to make those ads more relevant.
    We never use your calorie, macro or other health targets for ads, and we don't sell your information.</p>
    <p class="small muted">You can change this any time in your account menu. <a href="/privacy" target="_blank">Privacy details</a></p>
    <div class="row" style="gap:12px"><button class="primary" data-consent="1" style="flex:1">Allow</button><button data-consent="0" style="flex:1">No thanks</button></div>`;
  $('#modal').showModal();
  $('#modal-body').querySelectorAll('[data-consent]').forEach((b) => b.addEventListener('click', async () => {
    await setConsent(b.dataset.consent === '1');
    $('#modal').close();
  }));
}

// Links shared from TikTok (Android share sheet / iPhone Shortcut) arrive as /?import=…
function handleSharedLink() {
  const params = new URLSearchParams(location.search);
  const shared = params.get('import');
  if (location.hash === '#import' || shared !== null) showTab('import');
  if (shared !== null) {
    history.replaceState(null, '', '/');
    const link = shared.match(/https?:\/\/\S+/)?.[0];
    if (link) {
      $('#tt-url').value = link;
      $('#tt-go').click();
    } else if (shared.trim()) {
      $('#tt-text').value = shared;
      $('.more').open = true;
    }
  }
}

if (navigator.clipboard?.readText) {
  $('#tt-paste').classList.remove('hidden');
  $('#tt-paste').addEventListener('click', async () => {
    try {
      const t = await navigator.clipboard.readText();
      const link = t.match(/https?:\/\/\S+/)?.[0];
      if (!link) return toast('No link on the clipboard');
      $('#tt-url').value = link;
      $('#tt-go').click();
    } catch { toast('Paste the link into the box instead'); }
  });
}

if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('/sw.js').catch(() => {});

function renderEngine() {
  const tips = {
    parser: 'Works offline, and works best when the caption or on-screen text lists amounts. For videos where amounts are only spoken loosely, install <a href="https://ollama.com" target="_blank" rel="noopener">Ollama</a> and run <code>ollama pull qwen2.5:7b</code>, and the app will use that free local AI automatically.',
    ollama: 'Free AI running on your computer. Nothing leaves your machine.',
    claude: 'Uses Claude, and also looks at the video frames directly.',
  };
  $('#engine-status').innerHTML = `<strong>Recipe engine:</strong> ${esc(config.engine || 'Built-in parser')} · On-screen text: ${config.ocr ? 'on' : 'off (install Tesseract)'}<br><span class="muted">${tips[config.engineName] || ''}</span>`;
}

// ------------------------------------------------------------------ boot

(async function init() {
  try {
    me = await api('/api/me');
  } catch (e) {
    toast('Could not reach the server: ' + e.message);
    return;
  }
  renderAccountButton();
  await loadState();
  renderHeadcount();
  renderPeople();
  renderBudget();
  renderOptions();
  renderStores();
  try {
    [config] = await Promise.all([api('/api/config'), loadRecipes(), loadBook()]);
  } catch (e) {
    toast('Could not reach the server: ' + e.message);
    return;
  }
  if (me.adsConsent === null) askConsent();
  if (new URLSearchParams(location.search).get('welcome')) {
    history.replaceState(null, '', '/');
    toast(`Welcome, ${me.name}! Set your targets, then tap Build my week.`);
  }
  renderStores();
  renderEngine();
  handleSharedLink();
  if (state.plan) {
    $('#setup').open = false;
    $('#build').textContent = 'Rebuild my week';
    renderPlan();
    if (state.list) renderList();
  }
})();

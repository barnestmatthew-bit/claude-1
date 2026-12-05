// Kitchen Pass: the whole app redesigned as a working kitchen.
//   Pass      the week as order tickets clipped to a rail, with "next up" and a plate per person
//   Desk      targets and budget as a mixing desk: one channel strip per person, a master budget knob
//   Receipt   the grocery list as a printed till receipt under a cash-register display
//   Card box  recipes as index cards behind divider tabs, searched with a label maker
//   Logbook   what you actually ate, your weight, and what groceries really cost (shared progress.js)
//   Printer   TikTok import as a ticket printer that prints the recipe out of its slot
// Shares the account, saved state, recipes and server with the classic layouts (public/app.js).

import {
  MEALS, DEFAULT_SPLIT, mealDetail, dayTotals, normalisePerson, macrosFromSplit,
  prepareRecipes, ingredientName, lineAmount, recipeNutrition, buildShoppingList, remixOptions,
} from '/lib/planner.js';
import { INGREDIENTS } from '/lib/ingredients.js';
import { icon, hydrateIcons } from '/icons.js';
import { mountProgress } from '/progress.js';
import { mountOrder } from '/order.js';
import { offerTour } from '/intro.js';
import { offerUpdate } from '/updates.js';
import { mountSphere } from '/sphere.js';
import { markChannel } from '/channel.js';
import { openCamera } from '/camera.js';
import { applyTable, canDo, sharedTable, tableKey, tableTag, tableWelcome, tableHtml, bindTable } from '/table.js';
import { termsHtml, bindTerms, lockDialog, signInHtml, bindSignIn, ownerLinksHtml, returnMessage } from '/members.js';
import { syncLook, saveLook, carrySearch } from '/look.js';
import { openShortcut, shortcutNote } from '/shortcut.js';
import { openBuildWeek, ctaHtml, weekDue, fitLine, planPrefs, chefTipHtml, difficultyHtml, dayNotesHtml, DIET_LIST, weekPrefs } from '/buildweek.js';

hydrateIcons();

// ------------------------------------------------------------------ state (same shape and storage as app.js)

const PRESETS = {
  balanced: { label: 'Balanced', p: 30, c: 40, f: 30 },
  highProtein: { label: 'High protein', p: 40, c: 35, f: 25 },
  lowCarb: { label: 'Low carb', p: 35, c: 20, f: 45 },
  endurance: { label: 'High carb', p: 25, c: 55, f: 20 },
};
const DEFAULT_STATE = {
  people: [
    { name: 'Me', kcal: 2000, ...macrosFromSplit(2000, 30, 40, 30), preset: 'balanced' }, // new accounts start with one person
  ],
  budget: 75, meals: [...MEALS], vegetarian: false, days: 7, plan: null, changed: {},
  zip: '', provider: '', store: '', customStore: '', listStore: null, stores: [], priceMode: 'value', have: {}, list: null,
};

let me = null;
let state = structuredClone(DEFAULT_STATE);
let recipes = [];
let recipesById = new Map();
let config = { providers: [] };
let book = { stores: {} };

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => '$' + (n ?? 0).toFixed(2);
const r0 = (n) => Math.round(n);
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ui = () => window.AtlasUI;

const localKey = () => tableKey(me); // per Table, so joining one never mixes in your own plan
const withDefaults = (s) => ({ ...structuredClone(DEFAULT_STATE), ...(s || {}) });

async function api(path, opts = {}) {
  const res = await fetch(path, { ...opts, headers: opts.body && typeof opts.body === 'string' ? { 'Content-Type': 'application/json' } : opts.headers });
  if (res.status === 401) { location.href = '/login'; throw new Error('Please sign in'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

let syncTimer = null;
function save() {
  if (!canDo(me, 'plan')) return; // view-only at a shared Table: changes stay on screen, never saved
  state._savedAt = Date.now();
  try { localStorage.setItem(localKey(), JSON.stringify(state)); } catch { /* private mode */ }
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => api('/api/state', { method: 'PUT', body: JSON.stringify({ state }) }).catch(() => {}), 1500);
}
async function loadState() {
  let local = null;
  try { local = JSON.parse(localStorage.getItem(localKey()) || 'null'); } catch { /* ignore */ }
  let remote = null;
  try { remote = (await api('/api/state')).state; } catch { /* offline */ }
  const newest = !canDo(me, 'plan') && remote ? remote : [local, remote].filter(Boolean).sort((a, b) => (b._savedAt || 0) - (a._savedAt || 0))[0];
  state = withDefaults(newest);
  if (!newest && me?.name) state.people[0].name = me.name;
  if (newest && newest !== remote && canDo(me, 'plan')) api('/api/state', { method: 'PUT', body: JSON.stringify({ state }) }).catch(() => {});
  if (state.plan && !state.plan.builtAt) { state.plan.builtAt = Date.now(); save(); } // weeks built before this was kept: start the clock now
}

/** Fire the week: the pop-up with this week's choices, then the build. */
function openWeek() {
  if (!canDo(me, 'plan')) return;
  const { min, max, step } = budgetRange();
  openBuildWeek({
    state, recipes, people, save, verb: 'Fire the week', budget: { min, max, step: step * 2 },
    onBuild: () => buildPlan(),
    onTargets: () => go('desk'),
  });
}
const weekCta = () => ctaHtml(canDo(me, 'plan') ? weekDue(state.plan) : null, { verb: 'Fire the week' });

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), 3200);
}

const people = () => state.people.map(normalisePerson);
function split() {
  const total = state.meals.reduce((s, m) => s + DEFAULT_SPLIT[m], 0);
  return Object.fromEntries(state.meals.map((m) => [m, DEFAULT_SPLIT[m] / total]));
}
const pc = (i) => `style="--pc:var(--pc${i % 8})"`;

// ------------------------------------------------------------------ sheet (one bottom sheet for everything)

function sheet(html, { wide = false } = {}) {
  const d = $('#sheet');
  d.classList.toggle('wide', wide);
  $('#sheet-body').innerHTML = html;
  $('#sheet-body').onclick = null;
  if (!d.open) d.showModal();
  $('#sheet-body').scrollTop = 0;
  return $('#sheet-body');
}
const closeSheet = () => $('#sheet').close();
const sheetHead = (label, title, sub = '') => `
  <div class="sheet-head"><div><span class="a-label">${label}</span><h2>${title}</h2>${sub ? `<p class="muted">${sub}</p>` : ''}</div>
  <button class="round" data-close aria-label="Close">${icon('x')}</button></div>`;
$('#sheet').addEventListener('click', (e) => {
  if ($('#sheet').classList.contains('locked')) return;
  if (e.target.id === 'sheet' || e.target.closest('[data-close]')) closeSheet();
});

// ------------------------------------------------------------------ stations

const STATIONS = ['pass', 'desk', 'receipt', 'box', 'log', 'printer'];
let logView = null;
let station = 'pass';

function go(name) {
  if (!STATIONS.includes(name)) name = 'pass';
  if ((name === 'desk' && !canDo(me, 'plan')) || (name === 'printer' && !canDo(me, 'recipes'))) name = 'pass'; // not theirs to change
  station = name;
  $$('.stations [data-station]').forEach((b) => (b.dataset.station === name ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  $$('.station').forEach((s) => s.classList.toggle('on', s.id === `st-${name}`));
  history.replaceState(null, '', `/pass#${name}`);
  scrollTo({ top: 0 });
  render();
}
function render() {
  if (station === 'pass') renderPass();
  else if (station === 'desk') renderDesk();
  else if (station === 'receipt') { if (state.plan && !state.list) buildList(); else renderReceipt(); }
  else if (station === 'box') renderBox();
  else if (station === 'log') {
    if (!logView) logView = mountProgress($('#st-log'), { state: () => state, people, recipesById: () => recipesById, api, toast, mealDetail, split, icon });
    else logView.refresh();
  } else renderPrinter();
}
$$('.stations [data-station]').forEach((b) => b.addEventListener('click', () => go(b.dataset.station)));
addEventListener('hashchange', () => { const h = location.hash.slice(1); if (STATIONS.includes(h) && h !== station && me) go(h); });

// ================================================================== PASS

const MEAL_TIME = { breakfast: '08:00', lunch: '12:30', snack: '15:30', dinner: '18:30' };
const byTime = (a, b) => MEAL_TIME[a].localeCompare(MEAL_TIME[b]);
const TILT = [-1.6, 1.2, -0.7, 1.5];
let dayIdx = null;

function todayIndex() {
  const name = new Date().toLocaleDateString('en-US', { weekday: 'long' });
  return state.plan ? state.plan.days.findIndex((d) => d.name === name) : -1;
}

/** The next meal to cook: later today if the plan has today, otherwise the plan's first meal. */
function nextUp() {
  const plan = state.plan;
  if (!plan) return null;
  const now = new Date().toTimeString().slice(0, 5);
  const t = todayIndex();
  const mealsOf = (d) => Object.keys(plan.days[d].meals).sort(byTime);
  if (t >= 0) {
    const later = mealsOf(t).find((m) => MEAL_TIME[m] > now);
    if (later) return { d: t, meal: later, today: true };
    if (plan.days[t + 1]) return { d: t + 1, meal: mealsOf(t + 1)[0], tomorrow: true };
  }
  return { d: 0, meal: mealsOf(0)[0] };
}

function renderPass() {
  const el = $('#st-pass');
  const plan = state.plan;
  if (!plan) {
    el.innerHTML = `${weekCta()}
      <div class="rail-wrap empty"><div class="rail" aria-hidden="true"></div>
        <div class="tickets"><article class="ticket blank" style="--r:-1deg"><span class="clip" aria-hidden="true"></span>
          <header><span class="a-label">No orders yet</span></header>
          <p class="dish-static">Nothing on the rail.</p>
          <p class="muted">Fire the week and the tickets land here. Who's eating and their targets are at the desk.</p>
          <footer><button class="btn" data-go="desk">Go to the desk</button></footer></article></div></div>`;
    return;
  }
  const ppl = people();
  const sp = plan.split || split();
  const next = nextUp();
  if (dayIdx === null || !plan.days[dayIdx]) dayIdx = next?.d ?? 0;
  const day = plan.days[dayIdx];
  const nextR = next && recipesById.get(plan.days[next.d].meals[next.meal]?.recipeId);
  const totals = dayTotals(day, recipesById, ppl, sp);
  const when = next?.today ? 'Today' : next?.tomorrow ? 'Tomorrow' : plan.days[next?.d ?? 0].name;

  el.innerHTML = `${weekCta()}
    <div class="service">
      <div class="next">
        <span class="a-label">Next up · ${esc(when)} ${esc(next?.meal || '')}</span>
        <span class="a-hero">${MEAL_TIME[next?.meal] || '--:--'}</span>
        <button class="next-dish" data-recipe="${esc(nextR?.id || '')}" data-meal="${esc(next?.meal || '')}">${esc(nextR?.name || 'Nothing planned')} ${icon('arrow')}</button>
      </div>
      <div class="spike" role="group" aria-label="Day">
        ${plan.days.map((d, i) => `<button class="order" data-day="${i}" aria-pressed="${i === dayIdx}">
          <span class="no">#${String(i + 1).padStart(2, '0')}</span><b>${esc(d.name.slice(0, 3))}</b>
          <span class="pips">${Object.keys(d.meals).sort(byTime).map((m) => `<i class="${state.changed[`${i}:${m}`] ? 'mine' : ''}"></i>`).join('')}</span></button>`).join('')}
      </div>
    </div>

    <div class="rail-wrap"><div class="rail" aria-hidden="true"></div>
      <div class="tickets">${Object.keys(day.meals).sort(byTime).map((meal, k) => ticketHtml(dayIdx, meal, ppl, sp, k, next)).join('')}</div>
    </div>

    <div class="board">
      <div class="board-head"><span class="a-label">${esc(day.name)} on the plate</span><span class="muted small">Share of calories from protein, carbs and fat</span></div>
      <div class="plates">${ppl.map((p, i) => plateHtml(p, totals[i], i)).join('')}</div>
      ${dayNotesHtml(day, recipesById, ppl, sp, state.weekPrefs?.diet)}
      <div class="legend"><span><i style="background:var(--c-data-2)"></i>Protein</span><span><i style="background:var(--c-data-3)"></i>Carbs</span><span><i style="background:var(--c-data-4)"></i>Fat</span></div>
    </div>

    <div class="pass-foot">
      <button class="btn" data-go="desk">${icon('sliders')}Change targets</button>
      <button class="btn" id="refire">${icon('shuffle')}Re-fire the week</button>
      <button class="btn primary" data-go="receipt">Groceries ${icon('arrow')}</button>
    </div>`;
}

function ticketHtml(d, meal, ppl, sp, k, next) {
  const slot = state.plan.days[d].meals[meal];
  const r = recipesById.get(slot.recipeId);
  const key = `${d}:${meal}`;
  const isNext = next && next.d === d && next.meal === meal;
  const detail = r ? mealDetail(r, ppl, meal, sp) : [];
  return `
  <article class="ticket ${isNext ? 'is-next' : ''}" style="--r:${TILT[k % 4]}deg">
    <span class="clip" aria-hidden="true"></span>
    <header><span class="a-label">${meal}</span><span class="a-label">${MEAL_TIME[meal]}${isNext ? ' · next' : ''}</span></header>
    <button class="dish" data-menu="${key}" aria-label="Change ${meal}: ${esc(r?.name || 'nothing')}">${esc(r?.name || 'Nothing fits')}<span class="chev">${icon('chevron')}</span></button>
    ${r ? `<ul class="covers">${detail.map((m, i) => `<li ${pc(i)}><span class="dot"></span><span class="who">${esc(ppl[i].name)}</span><span>${m.mult}×</span><span class="num">${r0(m.kcal)}</span><span class="num">${r0(m.p)}g</span></li>`).join('')}</ul>` : ''}
    <footer>
      <span class="f-left">${state.changed[key] ? '<span class="stamp" title="You picked this; it stays when you re-fire the week">Your pick</span>' : `<span class="a-label">${r?.prepMin ? `${r.prepMin} min` : ''}</span>`}</span>
      <span class="t-actions">
        ${r ? `<button class="tbtn" data-recipe="${esc(r.id)}" data-meal="${meal}">Recipe</button>` : ''}
        <button class="tbtn" data-remix="${key}">${icon('shuffle')}Remix</button>
      </span>
    </footer>
  </article>`;
}

/** A plate: a ring split into protein, carbs and fat by calories, with the day's total in the middle. */
function plateHtml(p, t, i) {
  const e = { p: t.p * 4, c: t.c * 4, f: t.f * 9 };
  const sum = e.p + e.c + e.f || 1;
  const R = 52, C = 2 * Math.PI * R;
  let off = 0;
  const seg = (v, col) => {
    const len = (v / sum) * C;
    const s = `<circle r="${R}" cx="70" cy="70" fill="none" stroke="var(${col})" stroke-width="18" stroke-dasharray="${Math.max(len - 3, 0)} ${C}" stroke-dashoffset="${-off}" stroke-linecap="round" transform="rotate(-90 70 70)"/>`;
    off += len;
    return s;
  };
  const diff = (t.kcal - p.kcal) / (p.kcal || 1);
  const word = Math.abs(diff) > 0.12 ? (diff > 0 ? 'over' : 'under') : 'on target';
  return `
  <div class="plate" ${pc(i)}>
    <svg viewBox="0 0 140 140" aria-hidden="true"><circle r="66" cx="70" cy="70" class="rim"/>${seg(e.p, '--c-data-2')}${seg(e.c, '--c-data-3')}${seg(e.f, '--c-data-4')}</svg>
    <div class="plate-mid"><span class="kcal">${r0(t.kcal).toLocaleString()}</span><span class="a-label">of ${p.kcal.toLocaleString()}</span></div>
    <div class="plate-name"><span class="dot"></span>${esc(p.name)} <span class="tag ${word === 'on target' ? '' : 'off'}">${word}</span></div>
    <div class="plate-macros muted small">${r0(t.p)}g protein · ${r0(t.c)}g carbs · ${r0(t.f)}g fat</div>
  </div>`;
}

$('#st-pass').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.day !== undefined) { dayIdx = +b.dataset.day; return renderPass(); }
  if (b.dataset.menu) { const [d, meal] = b.dataset.menu.split(':'); return openMenu(+d, meal); }
  if (b.dataset.remix) { const [d, meal] = b.dataset.remix.split(':'); return openRemix(+d, meal); }
  if (b.dataset.recipe) return openRecipe(b.dataset.recipe, b.dataset.meal);
  if (b.dataset.go) return go(b.dataset.go);
  if (b.id === 'refire' || b.dataset.buildWeek !== undefined) return openWeek();
});

function setSlot(d, meal, recipeId, { newGroceries = true } = {}) {
  const slot = state.plan.days[d].meals[meal];
  const prev = slot.recipeId;
  slot.recipeId = recipeId;
  slot.options = [prev, ...(slot.options || []).filter((id) => id !== prev && id !== recipeId)].slice(0, 5);
  state.changed[`${d}:${meal}`] = true;
  if (newGroceries) state.list = null;
  save();
  renderPass();
}

/** The menu: pick a different dish for one ticket. */
function openMenu(d, meal) {
  const slot = state.plan.days[d].meals[meal];
  const fits = (slot.options || []).filter((id) => id !== slot.recipeId && recipesById.has(id));
  const all = recipes.filter((x) => x.meals.includes(meal) && (!state.vegetarian || x.tags?.includes('vegetarian')) && x.id !== slot.recipeId && !fits.includes(x.id));
  const row = (r, note) => `<button class="menu-row" data-id="${esc(r.id)}"><span><b>${esc(r.name)}</b><span class="muted small">${r0(r.nutrition.kcal)} kcal · ${r0(r.nutrition.p)}g protein${r.prepMin ? ` · ${r.prepMin} min` : ''}</span></span><span class="leader"></span><span class="price">${note || money(r.nutrition.cost)}</span></button>`;
  const body = sheet(`
    ${sheetHead(`Menu · ${esc(state.plan.days[d].name)} ${meal}`, 'Change this ticket')}
    <label class="tape"><span class="sr">Search the menu</span><input id="menu-q" placeholder="SEARCH THE MENU" autocomplete="off"></label>
    <div id="menu-list">
      ${fits.length ? `<h3 class="menu-h">Good fits for this week</h3>${fits.map((id) => row(recipesById.get(id))).join('')}` : ''}
      <h3 class="menu-h">Every ${meal}</h3>${all.map((r) => row(r)).join('')}
    </div>`);
  $('#menu-q').addEventListener('input', (e) => {
    const q = e.target.value.toLowerCase().trim();
    $$('#menu-list .menu-row').forEach((b) => { b.hidden = q && !b.textContent.toLowerCase().includes(q); });
  });
  body.onclick = (e) => {
    const b = e.target.closest('[data-id]');
    if (!b) return;
    setSlot(d, meal, b.dataset.id);
    closeSheet();
    toast('Ticket changed. It stays when you re-fire the week.');
  };
}

function openRemix(d, meal) {
  const ppl = people();
  const sp = state.plan.split || split();
  const day = state.plan.days[d];
  const cur = recipesById.get(day.meals[meal].recipeId);
  const rx = remixOptions(state.plan, recipesById, ppl, { day: d, meal, have: state.have, list: state.list, prefs: { vegetarian: state.vegetarian } });
  const name = (id) => esc(recipesById.get(id)?.name || '?');
  const kcal = (id) => { const r = recipesById.get(id); return r ? r0(mealDetail(r, ppl, meal, sp).reduce((s, m) => s + m.kcal, 0) / ppl.length) : 0; };
  const left = rx.leftovers.slice(0, 14).map((l) => esc(l.name.split(',')[0].toLowerCase())).join(', ');
  const body = sheet(`
    ${sheetHead(`Remix · ${esc(day.name)} ${meal}`, 'Something else instead', `Instead of <b>${esc(cur?.name || 'this meal')}</b>`)}
    <h3 class="menu-h">Swap tickets with another day</h3>
    ${rx.swaps.map((s) => `<button class="menu-row" data-swap="${s.day}"><span><b>${name(s.recipeId)}</b><span class="muted small">from ${esc(s.name)} · about ${kcal(s.recipeId)} kcal each</span></span><span class="leader"></span><span class="price">swap</span></button>`).join('') || '<p class="muted small">No other days to swap with.</p>'}
    <h3 class="menu-h">Cook from what's in the kitchen</h3>
    ${rx.fromKitchen.map((f) => `<button class="menu-row" data-pick="${esc(f.recipeId)}" data-extra="${f.extraCost > 0 ? 1 : 0}"><span><b>${name(f.recipeId)}</b><span class="muted small">${f.missing.length ? `buy ${esc(f.missing.map((m) => m.split(',')[0].toLowerCase()).join(', '))}` : 'everything is in your kitchen'}${f.usesUp.length ? ` · uses your ${esc(f.usesUp.slice(0, 3).map((m) => m.split(',')[0].toLowerCase()).join(', '))}` : ''}</span></span><span class="leader"></span><span class="price">${f.extraCost ? '+' + money(f.extraCost) : 'nothing new'}</span></button>`).join('')}
    <h3 class="menu-h">Ask the chef for something new</h3>
    <p class="muted small">The local AI chef cooks a ${meal} from the recipe book using what's left this week${left ? `: ${left}${rx.leftovers.length > 14 ? '…' : ''}` : ''}. About half a minute.</p>
    <button class="btn primary wide" id="chef-go" ${rx.leftovers.length < 2 ? 'disabled' : ''}>${icon('spark')}Ask the chef</button>
    <div id="chef-feed"></div>`);
  body.onclick = async (e) => {
    const sw = e.target.closest('[data-swap]');
    if (sw) {
      const d2 = +sw.dataset.swap;
      const a = day.meals[meal], b = state.plan.days[d2].meals[meal];
      [a.recipeId, b.recipeId] = [b.recipeId, a.recipeId];
      state.changed[`${d}:${meal}`] = true;
      state.changed[`${d2}:${meal}`] = true;
      save(); closeSheet(); renderPass();
      return toast(`Swapped with ${state.plan.days[d2].name}`);
    }
    const pk = e.target.closest('[data-pick]');
    if (pk) {
      setSlot(d, meal, pk.dataset.pick, { newGroceries: pk.dataset.extra === '1' });
      closeSheet();
      return toast(pk.dataset.extra === '1' ? 'Swapped. The receipt will add the extra items.' : 'Swapped. Nothing new to buy.');
    }
    if (!e.target.closest('#chef-go')) return;
    const btn = $('#chef-go');
    btn.disabled = true;
    const feed = $('#chef-feed');
    feed.innerHTML = '<ul class="feed-lines"><li class="running">Starting…</li></ul>';
    try {
      const { id } = await api('/api/remix/create', { method: 'POST', body: JSON.stringify({
        meal, items: rx.leftovers, pantry: rx.pantry, people: ppl.length, vegetarian: state.vegetarian,
        mealKcal: Math.round(ppl.reduce((s, p) => s + p.kcal * (sp[meal] || 0.3), 0) / ppl.length),
      }) });
      for (;;) {
        await wait(1500);
        const job = await api(`/api/tiktok/${id}`);
        feed.innerHTML = `<ul class="feed-lines">${job.steps.map((s) => `<li class="${s.state}">${esc(s.text)}</li>`).join('')}</ul>${job.error ? `<p class="error">${esc(job.error)}</p>` : ''}`;
        if (job.status === 'error') { btn.disabled = false; return; }
        if (job.status === 'done') {
          await api('/api/recipes', { method: 'POST', body: JSON.stringify({ recipe: job.recipe }) });
          await loadRecipes();
          setSlot(d, meal, job.recipe.id);
          toast(`New ${meal}: ${job.recipe.name}`);
          return openRecipe(job.recipe.id, meal);
        }
      }
    } catch (err) { feed.innerHTML = `<p class="error">${esc(err.message)}</p>`; btn.disabled = false; }
  };
}

/** A recipe, laid out as a full index card. */
function openRecipe(id, meal) {
  const r = recipesById.get(id);
  if (!r) return;
  const ppl = people();
  const n = r.nutrition;
  const detail = meal && state.plan ? mealDetail(r, ppl, meal, state.plan.split || split()) : null;
  const total = detail ? detail.reduce((s, m) => s + m.mult, 0) : 1;
  const body = sheet(`
    <div class="card-sheet">
      ${sheetHead(`${r.meals.map(esc).join(' · ')}${r.prepMin ? ` · ${r.prepMin} min` : ''}`, esc(r.name), r.description ? esc(r.description) : '')}
      <div class="card-stats">
        <div><span class="a-label">Kcal</span><b>${r0(n.kcal)}</b></div><div><span class="a-label">Protein</span><b>${r0(n.p)}<small>g</small></b></div>
        <div><span class="a-label">Carbs</span><b>${r0(n.c)}<small>g</small></b></div><div><span class="a-label">Fat</span><b>${r0(n.f)}<small>g</small></b></div>
        <div><span class="a-label">Cost</span><b>${money(n.cost)}</b></div>
      </div>
      <p class="muted small">Per base serving.${detail ? ` Cook ${total} servings' worth, then split: ${ppl.map((p, i) => `${esc(p.name)} ${detail[i].mult}×`).join(', ')}.` : ''}</p>
      <h3 class="menu-h">Ingredients</h3>
      <ul class="ing">${r.ingredients.map((line) => `<li><span>${esc(ingredientName(line))}</span><span class="leader"></span>
        ${detail ? detail.map((m, i) => `<span class="num small muted" title="${esc(ppl[i].name)}">${lineAmount(line, m.mult)}</span>`).join('') : ''}<b class="num">${lineAmount(line, total)}</b></li>`).join('')}</ul>
      ${detail ? `<p class="muted small">Columns: ${ppl.map((p) => esc(p.name)).join(', ')}, then the total to cook.</p>` : ''}
      ${difficultyHtml(r)}${chefTipHtml(r)}
      <h3 class="menu-h">Method</h3>
      <ol class="method">${r.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
      ${r.notes ? `<p class="note"><b>Chef's note.</b> ${esc(r.notes)}</p>` : ''}
      ${r.uncertainties?.length ? `<p class="note"><b>Estimated.</b> ${r.uncertainties.map(esc).join(' · ')}</p>` : ''}
      <div class="row-btns">
        ${r.source?.url ? `<a class="btn" href="${esc(r.source.url)}" target="_blank" rel="noopener">Original TikTok ${icon('out')}</a>` : ''}
        ${/^(tt|rx)-/.test(r.id) ? `<button class="btn danger" id="del-recipe">${icon('trash')}Delete this card</button>` : ''}
      </div>
    </div>`, { wide: true });
  body.onclick = async (e) => {
    if (!e.target.closest('#del-recipe')) return;
    if (!confirm(`Delete "${r.name}"?`)) return;
    await api(`/api/recipes/${encodeURIComponent(r.id)}`, { method: 'DELETE' });
    closeSheet();
    await loadRecipes();
    render();
    toast('Card removed from the box');
  };
}

// ================================================================== DESK

const MAX_PEOPLE = 8;
const TIERS = [[45, 'Tight'], [85, 'Moderate'], [130, 'Comfortable'], [Infinity, 'Premium']];
const budgetRange = () => { const n = state.people.length; return { min: Math.max(30, 30 * n), max: 200 * n, step: n > 3 ? 10 : 5 }; };
const tier = () => TIERS.find(([t]) => state.budget / state.people.length <= t)[1];
const newPerson = (i) => ({ name: `Person ${i + 1}`, kcal: 2000, ...macrosFromSplit(2000, 30, 40, 30), preset: 'balanced' });
let deskTimer = null;
function deskChanged() {
  clearTimeout(deskTimer);
  deskTimer = setTimeout(() => { state.list = null; save(); }, 400);
}

function setHeadcount(n) {
  n = Math.max(1, Math.min(MAX_PEOPLE, n));
  const old = state.people.length;
  if (n === old) return;
  state.peopleStash ||= [];
  if (n < old) state.peopleStash = [...state.people.slice(n), ...state.peopleStash].slice(0, MAX_PEOPLE);
  else while (state.people.length < n) state.people.push(state.peopleStash.shift() || newPerson(state.people.length));
  state.people = state.people.slice(0, n);
  const { min, max } = budgetRange();
  state.budget = Math.max(min, Math.min(max, Math.round((state.budget * n) / old / 5) * 5));
  state.list = null;
  save(); renderDesk();
}

function macroCheck(p) {
  const fromMacros = p.p * 4 + p.c * 4 + p.f * 9;
  const diff = fromMacros - p.kcal;
  return Math.abs(diff) > 75 ? `<span class="off">Macros make ${r0(fromMacros)} kcal (${diff > 0 ? '+' : ''}${r0(diff)})</span>` : `${icon('check')} Macros make ${r0(fromMacros)} kcal`;
}

function renderDesk() {
  const el = $('#st-desk');
  const { min, max, step } = budgetRange();
  state.budget = Math.max(min, Math.min(max, state.budget));
  el.innerHTML = `
    <div class="desk">
      <div class="channels">
        ${state.people.map((p, i) => `
        <div class="channel" data-i="${i}" ${pc(i)}>
          <div class="ch-top"><span class="ch-no">CH ${i + 1}</span><span class="led" aria-hidden="true"></span></div>
          <input class="ch-name" value="${esc(p.name)}" data-k="name" aria-label="Name for channel ${i + 1}">
          <div class="ch-read"><b class="num" data-read="kcal">${p.kcal}</b><span class="a-unit">kcal/day</span></div>
          <div class="fader-box"><input type="range" class="fader" min="1200" max="4500" step="50" value="${p.kcal}" data-k="kcal" aria-label="${esc(p.name)}: calories a day"></div>
          <div class="knobs">
            ${[['p', 'Protein', 400], ['c', 'Carbs', 700], ['f', 'Fat', 250]].map(([k, label, mx]) => `
            <div class="kn"><div class="a-knob kn-dial" data-knob="${k}" data-max="${mx}" aria-label="${esc(p.name)}: ${label} grams" style="--size:64px"></div>
              <span class="a-label">${label}</span><b class="num" data-read="${k}">${p[k]}g</b></div>`).join('')}
          </div>
          <div class="ch-presets" role="group" aria-label="Macro split">${Object.entries(PRESETS).map(([k, v]) => `<button data-preset="${k}" aria-pressed="${p.preset === k}">${v.label}</button>`).join('')}</div>
          <div class="ch-check small" data-check>${macroCheck(p)}</div>
          ${state.people.length > 1 ? `<button class="ch-remove" data-remove="${i}">Remove channel</button>` : ''}
        </div>`).join('')}
        ${state.people.length < MAX_PEOPLE ? `<button class="channel add" id="add-ch">${icon('plus')}<span>Add a person</span></button>` : ''}
      </div>

      <div class="master">
        <div class="ch-top"><span class="ch-no">MASTER</span><span class="led on" aria-hidden="true"></span></div>
        <span class="a-label">Weekly grocery budget</span>
        <div class="budget-knob"><div class="a-knob a-knob--mesh" id="budget-knob" aria-label="Weekly grocery budget" style="--size:168px"></div></div>
        <div class="master-read"><span class="a-hero">$<span id="budget-read">${state.budget}</span></span><span class="tier" id="tier-read">${tier()}</span></div>
        <div class="scale"><span>$${min}</span><span>$${max}</span></div>

        <span class="a-label">Meals each day</span>
        <div class="leds" role="group" aria-label="Meals each day">${MEALS.map((m) => `<button data-meal="${m}" aria-pressed="${state.meals.includes(m)}"><span class="led"></span>${cap(m)}</button>`).join('')}</div>
        <span class="a-label">Days to plan</span>
        <div class="leds days" role="group" aria-label="Days to plan">${[3, 4, 5, 7].map((n) => `<button data-days="${n}" aria-pressed="${state.days === n}"><span class="led"></span>${n}</button>`).join('')}</div>
        <div class="leds"><button id="veg" aria-pressed="${state.vegetarian}"><span class="led"></span>Vegetarian only</button></div>
        <span class="a-label">Diet</span>
        <select id="desk-diet" aria-label="Diet"><option value="">No diet</option>${DIET_LIST.map((x) => `<option value="${x.id}" ${state.weekPrefs?.diet === x.id ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select>

        <button class="btn primary fire" id="fire">${state.plan ? 'Re-fire the week' : 'Fire the week'}</button>
        <p class="muted small">Meals you picked by hand stay on the rail.</p>
      </div>
    </div>`;

  // Knobs: drag, or arrow keys. They report every change; saving waits until you stop.
  $$('.channel[data-i]', el).forEach((ch) => {
    const i = +ch.dataset.i;
    $$('[data-knob]', ch).forEach((kEl) => {
      const k = kEl.dataset.knob;
      let ready = false;
      ui()?.knob(kEl, { value: state.people[i][k], min: 0, max: +kEl.dataset.max, step: 5, onChange: (v) => {
        if (!ready) return;
        const p = state.people[i];
        p[k] = v; p.preset = null;
        $(`[data-read="${k}"]`, ch).textContent = `${v}g`;
        $('[data-check]', ch).innerHTML = macroCheck(p);
        $$('[data-preset]', ch).forEach((b) => b.setAttribute('aria-pressed', 'false'));
        deskChanged();
      } });
      ready = true;
    });
  });
  let ready = false;
  ui()?.knob($('#budget-knob'), { value: state.budget, min, max, step, sweep: 270, onChange: (v) => {
    if (!ready) return;
    state.budget = v;
    $('#budget-read').textContent = v;
    $('#tier-read').textContent = tier();
    deskChanged();
  } });
  ready = true;
}

$('#st-desk').addEventListener('input', (e) => {
  const ch = e.target.closest('.channel[data-i]');
  if (!ch || e.target.dataset.k !== 'kcal') return;
  const p = state.people[+ch.dataset.i];
  const newK = +e.target.value;
  const fromMacros = p.p * 4 + p.c * 4 + p.f * 9 || newK;
  Object.assign(p, macrosFromSplit(newK, (p.p * 400) / fromMacros, (p.c * 400) / fromMacros, (p.f * 900) / fromMacros));
  $('[data-read="kcal"]', ch).textContent = newK;
  for (const k of ['p', 'c', 'f']) $(`[data-read="${k}"]`, ch).textContent = `${p[k]}g`;
  $('[data-check]', ch).innerHTML = macroCheck(p);
  deskChanged();
});
$('#st-desk').addEventListener('change', (e) => {
  if (e.target.id === 'desk-diet') { weekPrefs(state).diet = e.target.value || null; save(); return toast(e.target.value ? 'Saved. Fire the week to plan around it.' : 'Saved: no diet.'); }
  const ch = e.target.closest('.channel[data-i]');
  if (!ch) return;
  if (e.target.dataset.k === 'name') { state.people[+ch.dataset.i].name = e.target.value.trim() || state.people[+ch.dataset.i].name; save(); }
  if (e.target.dataset.k === 'kcal') renderDesk(); // re-seat the knobs on the new macros
});
$('#st-desk').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const ch = b.closest('.channel[data-i]');
  if (b.dataset.preset && ch) {
    const p = state.people[+ch.dataset.i];
    const pre = PRESETS[b.dataset.preset];
    Object.assign(p, macrosFromSplit(p.kcal, pre.p, pre.c, pre.f), { preset: b.dataset.preset });
    deskChanged(); return renderDesk();
  }
  if (b.dataset.remove !== undefined) {
    const i = +b.dataset.remove;
    state.peopleStash = [state.people[i], ...(state.peopleStash || [])].slice(0, MAX_PEOPLE);
    state.people.splice(i, 1);
    state.list = null; save(); return renderDesk();
  }
  if (b.id === 'add-ch') return setHeadcount(state.people.length + 1);
  if (b.dataset.meal) {
    const m = b.dataset.meal;
    state.meals = state.meals.includes(m) ? state.meals.filter((x) => x !== m) : MEALS.filter((x) => x === m || state.meals.includes(x));
    if (!state.meals.length) state.meals = ['dinner'];
    save(); return renderDesk();
  }
  if (b.dataset.days) { state.days = +b.dataset.days; save(); return renderDesk(); }
  if (b.id === 'veg') { state.vegetarian = !state.vegetarian; save(); return renderDesk(); }
  if (b.id === 'fire') return openWeek();
});

async function buildPlan() {
  const btns = $$('#fire, #refire');
  btns.forEach((b) => { b.disabled = true; b.dataset.label = b.textContent; b.textContent = 'Firing…'; });
  try {
    const locks = {};
    if (state.plan) state.plan.days.forEach((d, i) => {
      for (const [meal, slot] of Object.entries(d.meals)) if (state.changed[`${i}:${meal}`]) locks[`${i}:${meal}`] = slot.recipeId;
    });
    state.plan = await api('/api/plan', { method: 'POST', body: JSON.stringify({
      people: people(), budget: state.budget, days: state.days, meals: state.meals,
      prefs: planPrefs(state), locks, seed: Math.floor(Math.random() * 1e9),
    }) });
    state.list = null;
    dayIdx = null;
    save();
    toast(state.plan.overBudget ? 'The week is on the rail, a little over budget' : `The week is on the rail · ${fitLine(state.plan)}`);
    go('pass');
  } catch (e) {
    toast(e.message);
    btns.forEach((b) => { b.disabled = false; b.textContent = b.dataset.label; });
  }
}

// ================================================================== RECEIPT

const CHAIN_HINTS = {
  kroger: 'Official Kroger API: exact shelf and sale prices at the store you pick.',
  target: 'Reads target.com product search for the Target you pick. Unofficial, so it can break.',
  walmart: 'Reads walmart.com pickup prices for your ZIP. Walmart sometimes blocks this; scan a receipt instead.',
  harristeeter: 'Kroger family: exact shelf prices once Kroger keys are added; until then your receipts plus estimates.',
  costco: 'No public price feed: your Costco receipts plus estimates. Order it from the receipt.',
  aldi: 'Aldi’s site moved onto Instacart: your Aldi receipts plus estimates.',
  foodlion: 'No public price feed: your Food Lion receipts plus estimates. Order it from the receipt.',
  custom: 'Only your own prices (receipts and prices you type), plus estimates for anything missing.',
};

function currentStore() {
  if (state.provider === 'custom') {
    const name = state.customStore?.trim();
    return name ? { provider: 'custom', id: null, name } : null;
  }
  return state.stores.find((x) => x.id === state.store && x.provider === state.provider) || null;
}
const listTotal = () => state.list.items.reduce((s, i) => s + (state.have[i.key] ? 0 : i.price), 0);

async function buildList() {
  if (!state.plan) return renderReceipt();
  const store = currentStore();
  renderReceipt({ printing: true });
  try {
    state.list = await api('/api/shopping-list', { method: 'POST', body: JSON.stringify({ plan: state.plan, store, mode: state.priceMode }) });
    state.listStore = store;
    for (const it of state.list.items) if (it.pantry && !(it.key in state.have)) state.have[it.key] = true;
    save();
    if (state.list.error) toast(state.list.error);
  } catch (e) { toast(e.message); }
  if (station === 'receipt') renderReceipt();
}

function renderReceipt({ printing = false } = {}) {
  const el = $('#st-receipt');
  const list = state.list;
  const store = currentStore();
  const total = list ? listTotal() : 0;
  const pct = list ? (total / state.budget) * 100 : 0;
  const display = !state.plan ? 'NO ORDER' : printing || !list ? 'PRINTING' : money(total);
  const groups = new Map();
  for (const it of list?.items || []) { if (!groups.has(it.aisle)) groups.set(it.aisle, []); groups.get(it.aisle).push(it); }
  const have = list ? list.items.filter((i) => state.have[i.key]) : [];
  const haveTotal = have.reduce((s, i) => s + i.price, 0);
  const sub = list ? list.items.reduce((s, i) => s + i.price, 0) : 0;
  el.innerHTML = `
    <div class="register">
      <div class="vfd" role="status" aria-label="Grocery total">
        <span class="vfd-label">${list && pct > 100 ? 'OVER BUDGET' : 'TOTAL'}</span>
        <span class="vfd-num">${display}</span>
        <span class="vfd-sub">${list ? `${r0(pct)}% OF $${state.budget} · ${list.items.length - have.length} TO BUY` : '&nbsp;'}</span>
      </div>
      <div class="keys">
        <button class="key wide" id="k-store">${icon('pin')}<span>${esc(store?.name || 'Estimated prices')}</span></button>
        <div class="key-seg" role="group" aria-label="Which product to price">
          <button data-mode="value" aria-pressed="${state.priceMode === 'value'}">Cheapest</button><button data-mode="match" aria-pressed="${state.priceMode === 'match'}">Best match</button>
        </div>
        <button class="key" id="k-reprint">Reprint</button>
        <button class="key" id="k-compare">Compare</button>
        <button class="key" id="k-scan">${icon('receipt')}Scan</button>
        <button class="key" id="k-copy" aria-label="Copy the list">${icon('copy')}</button>
        <button class="key" id="k-print" aria-label="Print the list">${icon('print')}</button>
      </div>
    </div>

    <div id="pass-order"></div>
    <div class="paper ${printing ? 'printing' : ''}">
      <div class="paper-head">
        <b>${esc(list?.storeName || store?.name || 'MEAL PLANNER')}</b>
        <span>${state.plan ? `${state.plan.days.length}-DAY WEEK · ${state.people.length} ${state.people.length === 1 ? 'PERSON' : 'PEOPLE'}` : ''}</span>
        <span>${new Date().toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase()}</span>
      </div>
      ${!state.plan ? '<p class="paper-empty">Nothing to buy yet.<br>Fire the week at the desk first.</p>'
        : !list ? '<p class="paper-empty">Printing your list…</p>'
        : [...groups].map(([aisle, items]) => `
        <div class="aisle"><h3>** ${esc(aisle.toUpperCase())} **</h3>
          ${items.map((it) => lineHtml(it)).join('')}</div>`).join('')}
      ${list ? `
      <div class="totals">
        <div><span>SUBTOTAL</span><span class="leader"></span><span>${money(sub)}</span></div>
        ${have.length ? `<div><span>ALREADY HAVE (${have.length})</span><span class="leader"></span><span>-${money(haveTotal)}</span></div>` : ''}
        <div class="grand"><span>TOTAL</span><span class="leader"></span><span>${money(total)}</span></div>
        <div><span>BUDGET</span><span class="leader"></span><span>$${state.budget.toFixed(2)}</span></div>
        <div><span>${total > state.budget ? 'OVER' : 'LEFT'}</span><span class="leader"></span><span>${money(Math.abs(state.budget - total))}</span></div>
        <p class="src-note">${list.storeName ? `${list.liveCount || 0} STORE PRICES · ${list.mineCount || 0} YOURS · REST ESTIMATED` : 'ESTIMATED PRICES · PICK A STORE FOR REAL ONES'}</p>
      </div>
      <div class="barcode" aria-hidden="true"></div>
      <p class="thanks">TAP A LINE WHEN IT'S IN THE BASKET</p>` : ''}
    </div>`;
  if (list) mountOrder($('#pass-order'), { state: () => state, api, toast, icon, isOwner: !!me?.isAdmin });
}

function lineHtml(it) {
  const have = !!state.have[it.key];
  const p = it.product;
  const qty = p?.soldBy === 'WEIGHT' ? '' : `${it.packages}×`;
  const what = p ? `${p.brand ? p.brand + ' ' : ''}${p.description}` : `${it.packageLabel || ''}`;
  const src = { live: 'S', mine: 'Y' }[it.priceSource] || 'E';
  return `
  <label class="line ${have ? 'have' : ''}">
    <input type="checkbox" data-have="${esc(it.key)}" ${have ? 'checked' : ''} aria-label="${esc(it.name)} is in the basket">
    <span class="qty">${qty}</span>
    <span class="what"><b>${esc(it.name.toUpperCase())}</b>${what ? `<small>${p?.url ? `<a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(what)}</a>` : esc(what)}</small>` : ''}<small>for ${esc(it.usedIn.slice(0, 3).join(', ').toLowerCase())}${it.usedIn.length > 3 ? ` +${it.usedIn.length - 3}` : ''}${p?.onSale ? ` · SALE, WAS ${money(p.regularPrice)}` : ''}</small></span>
    <span class="leader"></span>
    <button class="amt" data-edit="${esc(it.key)}" aria-label="${esc(it.name)}: ${money(it.price)}, ${{ S: 'store price', Y: 'your price', E: 'estimate' }[src]}. Change the price">${it.price.toFixed(2)}<sup>${src}</sup></button>
  </label>`;
}

$('#st-receipt').addEventListener('change', (e) => {
  const k = e.target.dataset.have;
  if (k === undefined) return;
  state.have[k] = e.target.checked;
  save();
  renderReceipt();
});
$('#st-receipt').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.edit) { e.preventDefault(); return editPrice(b.dataset.edit); }
  if (b.dataset.mode) { state.priceMode = b.dataset.mode; state.list = null; save(); return buildList(); }
  if (b.id === 'k-store') return openStores();
  if (b.id === 'k-reprint') return buildList();
  if (b.id === 'k-compare') return openCompare();
  if (b.id === 'k-scan') return openScan();
  if (b.id === 'k-copy') return copyList();
  if (b.id === 'k-print') return window.print();
});

function openStores() {
  const providers = config.providers || [];
  const draw = () => {
    const custom = state.provider === 'custom';
    const stores = state.stores.filter((s) => s.provider === state.provider);
    sheet(`
      ${sheetHead('Store', 'Where are you shopping?', 'Pick a store for real shelf prices. Without one, the receipt uses estimates.')}
      <label class="field"><span class="a-label">Chain</span><select id="s-chain">
        <option value="">Estimated prices only</option>
        ${providers.map((p) => `<option value="${p.id}" ${p.id === state.provider ? 'selected' : ''} ${p.available ? '' : 'disabled'}>${esc(p.label)}${p.available ? '' : ' (needs setup)'}</option>`).join('')}
        <option value="custom" ${custom ? 'selected' : ''}>Another store (my prices)</option></select></label>
      ${custom ? `<label class="field"><span class="a-label">Store name</span><input id="s-custom" value="${esc(state.customStore || '')}" placeholder="e.g. Costco Eastgate" list="s-custom-list"><datalist id="s-custom-list">${Object.entries(book.stores || {}).filter(([k]) => k.startsWith('custom:')).map(([, s]) => `<option value="${esc(s.name)}">`).join('')}</datalist></label>`
        : state.provider && providers.find((x) => x.id === state.provider)?.live !== false ? `
      <div class="field"><span class="a-label">Find stores</span><div class="row-btns"><input id="s-zip" inputmode="numeric" maxlength="5" placeholder="ZIP code" value="${esc(state.zip)}"><button class="btn" id="s-find">Find</button><button class="btn" id="s-geo">${icon('pin')}Near me</button></div></div>
      <label class="field"><span class="a-label">Store</span><select id="s-store">${stores.length ? stores.map((s) => `<option value="${esc(s.id)}" ${s.id === state.store ? 'selected' : ''}>${esc(s.name)}${s.address ? ` (${esc(s.address)})` : ''}</option>`).join('') : '<option value="">Find stores first</option>'}</select></label>` : ''}
      <p class="muted small">${esc(CHAIN_HINTS[state.provider] || 'Pick a chain to get real prices, or compare every chain near your ZIP from the receipt.')}</p>
      <button class="btn primary wide" id="s-done">Print with this store</button>`);
  };
  draw();
  const body = $('#sheet-body');
  body.onchange = (e) => {
    if (e.target.id === 's-chain') {
      state.provider = e.target.value;
      state.store = state.stores.find((s) => s.provider === state.provider)?.id ?? '';
      state.list = null; save(); draw();
      // Receipt-priced chains (Costco, Food Lion…) have one "store": fetch it straight away.
      if (providers.find((x) => x.id === state.provider)?.live === false && !state.stores.some((s) => s.provider === state.provider)) find({ zip: state.zip });
    }
    if (e.target.id === 's-store') { state.store = e.target.value; state.list = null; save(); }
    if (e.target.id === 's-custom') { state.customStore = e.target.value.trim(); state.list = null; save(); }
  };
  const find = async (params) => {
    try {
      const found = await api('/api/stores?' + new URLSearchParams({ provider: state.provider, ...params }));
      state.stores = [...state.stores.filter((s) => s.provider !== state.provider), ...found.map((s) => ({ ...s, provider: state.provider, zip: s.zip || params.zip }))];
      state.store = found[0]?.id ?? '';
      if (!found.length) toast('No stores found nearby');
      state.list = null; save(); draw();
    } catch (err) { toast(err.message); }
  };
  body.onclick = (e) => {
    if (e.target.closest('#s-find')) { state.zip = $('#s-zip').value.trim(); return find({ zip: state.zip }); }
    if (e.target.closest('#s-geo')) {
      if (!navigator.geolocation) return toast('Location is not available here');
      return navigator.geolocation.getCurrentPosition((pos) => find({ lat: pos.coords.latitude.toFixed(4), lon: pos.coords.longitude.toFixed(4) }), () => toast('Could not get your location; enter a ZIP'));
    }
    if (e.target.closest('#s-done')) { if ($('#s-custom')) state.customStore = $('#s-custom').value.trim(); state.list = null; save(); closeSheet(); buildList(); }
  };
}

async function openCompare() {
  if (!state.plan) return toast('Fire the week first');
  if (!/^\d{5}$/.test(state.zip) && !Object.keys(book.stores || {}).length) {
    const zip = prompt('Your ZIP code, to find stores near you:');
    if (!zip || !/^\d{5}$/.test(zip.trim())) return;
    state.zip = zip.trim(); save();
  }
  sheet(`${sheetHead('Compare', 'Your list at every store', `Pricing ${state.list?.items.length || ''} items near ${esc(state.zip || 'your saved stores')}. Up to a minute.`)}<ul class="feed-lines"><li class="running">Checking prices…</li></ul>`);
  try {
    const r = await api('/api/compare', { method: 'POST', body: JSON.stringify({ plan: state.plan, zip: state.zip, mode: state.priceMode }) });
    const ok = r.stores.filter((x) => !x.error || x.mine).sort((a, b) => a.total - b.total);
    const bad = r.stores.filter((x) => x.error && !x.mine);
    const body = sheet(`
      ${sheetHead('Compare', 'Your list at every store', `Near ${esc(state.zip)}. Missing items count at the estimate.`)}
      ${ok.map((x, i) => `<button class="menu-row" data-use="${i}"><span><b>${esc(x.label)}${i === 0 ? ' · cheapest' : ''}</b><span class="muted small">${esc(x.store?.name || '')} · ${x.live + x.mine} of ${x.count} real prices</span></span><span class="leader"></span><span class="price">${money(x.total)}</span></button>`).join('')}
      <div class="menu-row static"><span class="muted">App estimate</span><span class="leader"></span><span class="price">${money(r.estimate)}</span></div>
      ${bad.length ? `<p class="muted small">No prices from ${bad.map((x) => esc(x.label)).join(', ')}.</p>` : ''}`);
    body.onclick = (e) => {
      const b = e.target.closest('[data-use]');
      if (!b) return;
      const x = ok[+b.dataset.use];
      state.provider = x.provider;
      if (x.provider === 'custom') state.customStore = x.store.name;
      else { state.stores = [...state.stores.filter((s) => !(s.provider === x.provider && s.id === x.store.id)), { ...x.store, provider: x.provider }]; state.store = x.store.id; }
      state.list = null; save(); closeSheet(); buildList();
    };
  } catch (e) { sheet(`${sheetHead('Compare', 'Could not compare')}<p class="error">${esc(e.message)}</p>`); }
}

function editPrice(key) {
  const it = state.list.items.find((x) => x.key === key);
  const store = state.listStore || currentStore() || { provider: 'custom', name: 'My prices' };
  const body = sheet(`
    ${sheetHead('Your price', esc(it.name), `What one package costs at ${esc(store.name)}. Saved to your price book and used from now on.`)}
    <div class="row-btns"><label class="field grow"><span class="a-label">Price</span><input id="p-price" type="number" step="0.01" min="0" inputmode="decimal" value="${it.unitPrice ? it.unitPrice.toFixed(2) : ''}"></label>
    <label class="field grow"><span class="a-label">Package</span><input id="p-label" value="${esc(it.packageLabel || INGREDIENTS[key]?.pkg.label || '')}" placeholder="16 oz, 2 lb, each"></label></div>
    <button class="btn primary wide" id="p-save">Save price</button>`);
  body.onclick = async (e) => {
    if (!e.target.closest('#p-save')) return;
    const price = +$('#p-price').value;
    if (!(price > 0)) return toast('Enter a price');
    await api('/api/pricebook', { method: 'POST', body: JSON.stringify({ store, entries: [{ key, price, label: $('#p-label').value.trim(), source: 'manual' }] }) });
    await loadBook();
    closeSheet();
    toast(`Saved. ${it.name} is ${money(price)} at ${store.name}.`);
    buildList();
  };
}

const ING_OPTIONS = () => Object.entries(INGREDIENTS).sort((a, b) => a[1].name.localeCompare(b[1].name));
const sizeLabel = (g) => { const oz = g / 28.35; return oz >= 16 ? `${+(oz / 16).toFixed(2)} lb` : `${+oz.toFixed(1)} oz`; };

function openScan() {
  let lines = [];
  const store = currentStore();
  const entries = Object.entries(book.stores || {});
  const draw = (inner = '') => sheet(`
    ${sheetHead('Your prices', 'Scan a receipt', store ? `Prices will be saved for ${esc(store.name)}.` : 'Pick a store on the receipt first, or choose "Another store" and type its name.')}
    <label class="btn wide file">${icon('upload')}Take or pick a receipt photo<input type="file" id="scan-file" accept="image/*" ${store ? '' : 'disabled'}></label>
    <div id="scan-out">${inner}</div>
    <h3 class="menu-h">Your price book</h3>
    ${entries.length ? entries.map(([k, s]) => `<div class="menu-row static"><span>${esc(s.name)}</span><span class="leader"></span><span class="price">${Object.keys(s.items).length} prices</span><button class="round sm" data-del-store="${esc(k)}" aria-label="Delete saved prices for ${esc(s.name)}">${icon('x')}</button></div>`).join('') : '<p class="muted small">No saved prices yet.</p>'}`);
  const table = () => {
    const opts = ING_OPTIONS();
    return `<div class="table-wrap"><table><thead><tr><th>On receipt</th><th>Is this…</th><th>Size</th><th>Price</th></tr></thead><tbody>
      ${lines.map((l, i) => `<tr><td class="small">${esc(l.text)}</td>
        <td><select data-r="${i}" data-f="suggestion"><option value="">skip</option>${opts.map(([id, ing]) => `<option value="${id}" ${id === l.suggestion ? 'selected' : ''}>${esc(ing.name)}</option>`).join('')}</select></td>
        <td><input data-r="${i}" data-f="label" value="${esc(l.label || (l.grams ? sizeLabel(l.grams) : ''))}" size="6"></td>
        <td><input data-r="${i}" data-f="price" type="number" step="0.01" value="${l.price}" size="5"></td></tr>`).join('')}</tbody></table></div>
      <button class="btn primary wide" id="scan-save">Save ${lines.filter((l) => l.suggestion).length} prices</button>`;
  };
  draw();
  const body = $('#sheet-body');
  body.onchange = async (e) => {
    if (e.target.id === 'scan-file') {
      const f = e.target.files[0];
      if (!f) return;
      $('#scan-out').innerHTML = '<ul class="feed-lines"><li class="running">Reading the receipt…</li></ul>';
      try {
        lines = (await api('/api/receipt', { method: 'POST', body: f, headers: { 'Content-Type': f.type || 'image/jpeg' } })).lines;
        $('#scan-out').innerHTML = lines.length ? table() : '<p class="muted">No priced items found. Try a flatter, brighter photo.</p>';
      } catch (err) { $('#scan-out').innerHTML = `<p class="error">${esc(err.message)}</p>`; }
      return;
    }
    const i = e.target.dataset.r;
    if (i === undefined) return;
    lines[+i][e.target.dataset.f] = e.target.dataset.f === 'price' ? +e.target.value : e.target.value || null;
    if (e.target.dataset.f === 'label') lines[+i].grams = null;
    if (e.target.dataset.f === 'suggestion') $('#scan-out').innerHTML = table();
  };
  body.onclick = async (e) => {
    const del = e.target.closest('[data-del-store]');
    if (del) {
      if (!confirm(`Delete all saved prices for ${book.stores[del.dataset.delStore]?.name}?`)) return;
      await api(`/api/pricebook?store=${encodeURIComponent(del.dataset.delStore)}`, { method: 'DELETE' });
      await loadBook();
      return openScan();
    }
    if (!e.target.closest('#scan-save')) return;
    const entries2 = lines.filter((l) => l.suggestion && l.price > 0).map((l) => ({ key: l.suggestion, price: l.price, grams: l.grams, label: l.label || (l.grams ? sizeLabel(l.grams) : ''), source: 'receipt' }));
    if (!entries2.length) return toast('Nothing to save');
    await api('/api/pricebook', { method: 'POST', body: JSON.stringify({ store, entries: entries2 }) });
    await loadBook();
    closeSheet();
    toast(`Saved ${entries2.length} prices for ${store.name}`);
    if (state.plan) buildList();
  };
}

function copyList() {
  if (!state.list) return;
  const lines = [];
  let aisle = '';
  for (const it of state.list.items) {
    if (state.have[it.key]) continue;
    if (it.aisle !== aisle) { aisle = it.aisle; lines.push('', aisle.toUpperCase()); }
    const what = it.product ? `${it.product.brand ? it.product.brand + ' ' : ''}${it.product.description} (${it.product.size})` : it.name;
    lines.push(`☐ ${it.packages > 1 && !it.product?.soldBy?.includes('WEIGHT') ? it.packages + ' × ' : ''}${what} ${money(it.price)}`);
  }
  lines.push('', `TOTAL ≈ ${money(listTotal())}`);
  navigator.clipboard.writeText(lines.join('\n').trim()).then(() => toast('List copied'), () => toast('Copy failed'));
}

// ================================================================== CARD BOX

let boxMeal = '';
let boxQ = '';

function renderBox() {
  const el = $('#st-box');
  const list = recipes.filter((r) => (!boxMeal || r.meals.includes(boxMeal)) &&
    (!boxQ || r.name.toLowerCase().includes(boxQ) || r.ingredients.some((i) => ingredientName(i).toLowerCase().includes(boxQ)) || r.tags?.some((t) => t.includes(boxQ))));
  if (!el.querySelector('.box-head')) {
    el.innerHTML = `
      <div class="box-head">
        <div><span class="a-label">Card box</span><span class="a-hero" id="box-count">0</span><span class="a-unit">cards</span></div>
        <label class="tape"><span class="sr">Search the cards</span><input id="box-q" placeholder="SEARCH A DISH OR INGREDIENT" autocomplete="off"></label>
      </div>
      <div class="dividers" role="group" aria-label="Divider"></div>
      <div class="box"><div class="cards" id="cards"></div></div>`;
    $('#box-q').addEventListener('input', (e) => { boxQ = e.target.value.toLowerCase().trim(); renderBox(); });
  }
  $('.dividers', el).innerHTML = ['', ...MEALS].map((m) => `<button data-divider="${m}" aria-pressed="${m === boxMeal}">${m ? cap(m) : 'All'}</button>`).join('');
  $('#box-count').textContent = list.length;
  $('#cards').innerHTML = list.map((r) => `
    <button class="icard" data-recipe="${esc(r.id)}">
      <span class="a-label">${r.meals.map(esc).join(' · ')}${r.prepMin ? ` · ${r.prepMin} min` : ''}</span>
      <span class="icard-title">${esc(r.name)}</span>
      <span class="icard-line">${r0(r.nutrition.kcal)} kcal · ${r0(r.nutrition.p)}g protein · ${money(r.nutrition.cost)}</span>
      <span class="icard-tags">${(r.tags || []).filter((t) => t !== 'book').slice(0, 3).map((t) => `<span>${t === 'tiktok' ? 'TikTok' : esc(t)}</span>`).join('')}</span>
    </button>`).join('') || '<p class="paper-empty">No cards match. Print one at the printer.</p>';
}
$('#st-box').addEventListener('click', (e) => {
  const d = e.target.closest('[data-divider]');
  if (d) { boxMeal = d.dataset.divider; return renderBox(); }
  const c = e.target.closest('[data-recipe]');
  if (c) openRecipe(c.dataset.recipe);
});

async function loadRecipes() {
  recipes = prepareRecipes(await api('/api/recipes'));
  recipesById = new Map(recipes.map((r) => [r.id, r]));
}
async function loadBook() { try { book = await api('/api/pricebook'); } catch { /* ignore */ } }

// ================================================================== PRINTER

let printed = null;

function renderPrinter() {
  const el = $('#st-printer');
  if (el.querySelector('.printer')) return;
  el.innerHTML = `
    <div class="printer">
      <div class="pr-top"><span class="led on" aria-hidden="true"></span><span class="a-label">TikTok · recipe printer</span><span class="a-label" id="pr-left"></span></div>
      <h1 class="pr-title">Feed it a video, get a recipe card.</h1>
      <p class="pr-sub">Paste a TikTok link. It reads the caption, listens to the voiceover and reads any on-screen text, then prints a recipe with amounts and macros. All on your own computer.</p>
      <div class="pr-input"><input id="pr-url" type="url" inputmode="url" placeholder="https://www.tiktok.com/@creator/video/…" aria-label="TikTok link">
        ${navigator.clipboard?.readText ? `<button class="round" id="pr-paste" aria-label="Paste from clipboard">${icon('paste')}</button>` : ''}</div>
      <button class="btn primary wide big" id="pr-go">Print the recipe</button>
      <div class="slot" aria-hidden="true"></div>
    </div>
    <div class="feed" id="pr-feed"></div>
    <details class="more-ways">
      <summary>Link not working? Feed it a saved video or the caption</summary>
      <label class="btn wide file">${icon('upload')}Upload a saved video<input type="file" id="pr-file" accept="video/*"></label>
      <textarea id="pr-text" rows="4" placeholder="Paste the caption, the recipe from the comments, or your own notes."></textarea>
      <button class="btn wide" id="pr-text-go">Print from text only</button>
    </details>
    <p class="engine small" id="pr-engine"></p>`;
  const tips = { parser: 'Built-in parser: works offline, best when the caption lists amounts.', ollama: 'Free local AI on your computer. Nothing leaves your machine.', claude: 'Claude, which also looks at the video frames.' };
  $('#pr-engine').innerHTML = `<span class="a-label">Engine</span> ${esc(config.engine || 'Built-in parser')} · on-screen text ${config.ocr ? 'on' : 'off'}. ${tips[config.engineName] || ''} <a href="#" id="pr-phone">Send TikToks from your phone</a>`;
  $('#pr-left').textContent = me ? `${me.importsLeft} left today` : '';
}

$('#st-printer').addEventListener('click', async (e) => {
  if (e.target.closest('#pr-go')) {
    const url = $('#pr-url').value.trim();
    if (!url) return toast('Paste a TikTok link first');
    return startImport(api('/api/tiktok', { method: 'POST', body: JSON.stringify({ url, text: $('#pr-text').value.trim() || undefined }) }));
  }
  if (e.target.closest('#pr-text-go')) {
    const text = $('#pr-text').value.trim();
    if (!text) return toast('Paste some text first');
    return startImport(api('/api/tiktok', { method: 'POST', body: JSON.stringify({ text }) }));
  }
  if (e.target.closest('#pr-paste')) {
    try {
      const link = (await navigator.clipboard.readText()).match(/https?:\/\/\S+/)?.[0];
      if (!link) return toast('No link on the clipboard');
      $('#pr-url').value = link;
      $('#pr-go').click();
    } catch { toast('Paste the link into the box instead'); }
  }
  if (e.target.closest('#pr-phone')) { e.preventDefault(); openPhone(); }
  if (e.target.closest('#pr-save')) saveImport();
});
$('#st-printer').addEventListener('keydown', (e) => { if (e.target.id === 'pr-url' && e.key === 'Enter') $('#pr-go').click(); });
$('#st-printer').addEventListener('change', (e) => {
  if (e.target.id === 'pr-file') {
    const f = e.target.files[0];
    if (!f) return;
    const text = $('#pr-text').value.trim();
    startImport(api('/api/tiktok/upload' + (text ? `?text=${encodeURIComponent(text.slice(0, 1500))}` : ''), { method: 'POST', body: f, headers: { 'Content-Type': f.type || 'video/mp4' } }));
    e.target.value = '';
    return;
  }
  if (e.target.classList.contains('g') && printed) {
    const line = printed.ingredients[+e.target.dataset.i];
    const newG = Math.max(0, +e.target.value || 0);
    if (!line.id && line.g > 0) { const k = newG / line.g; for (const f of ['kcal', 'p', 'c', 'f', 'estPrice']) line[f] = (line[f] || 0) * k; }
    line.g = newG;
    drawPrinted();
  }
});

async function startImport(promise) {
  printed = null;
  const feed = $('#pr-feed');
  feed.innerHTML = '<div class="ticket-out"><ul class="feed-lines"><li class="running">Warming up…</li></ul></div>';
  $$('#pr-go, #pr-text-go').forEach((b) => (b.disabled = true));
  try {
    const { id } = await promise;
    for (;;) {
      await wait(1200);
      const job = await api(`/api/tiktok/${id}`);
      feed.innerHTML = `<div class="ticket-out"><ul class="feed-lines">${job.steps.map((s) => `<li class="${s.state}">${esc(s.text)}</li>`).join('')}</ul>${job.error ? `<p class="error">${esc(job.error)}</p>` : ''}</div>`;
      if (job.status === 'done') { printed = job.recipe; drawPrinted(); break; }
      if (job.status === 'error') break;
    }
  } catch (err) { feed.innerHTML = `<div class="ticket-out"><p class="error">${esc(err.message)}</p></div>`; }
  $$('#pr-go, #pr-text-go').forEach((b) => (b.disabled = false));
}

function drawPrinted() {
  const r = printed;
  r.nutrition = recipeNutrition(r);
  const n = r.nutrition;
  $('#pr-feed').innerHTML = `
    <div class="ticket-out done">
      <span class="a-label">Printed · check it, then file it in the box</span>
      <input id="pr-name" class="pr-name" value="${esc(r.name)}" aria-label="Recipe name">
      ${r.description ? `<p class="muted">${esc(r.description)}</p>` : ''}
      <div class="leds" role="group" aria-label="Meals it suits">${MEALS.map((m) => `<button data-pmeal="${m}" aria-pressed="${r.meals.includes(m)}"><span class="led"></span>${cap(m)}</button>`).join('')}</div>
      <p class="mono small">PER SERVING (VIDEO MAKES ${r.servingsInVideo}): ${r0(n.kcal)} KCAL · ${r0(n.p)}G P · ${r0(n.c)}G C · ${r0(n.f)}G F · ${money(n.cost)}</p>
      <ul class="ing">${r.ingredients.map((l, i) => `<li><span>${esc(ingredientName(l))}${l.quantity ? ` <small class="muted">(${esc(l.quantity)})</small>` : ''}</span><span class="leader"></span>
        <label class="g-wrap"><input class="g" type="number" min="0" step="1" value="${r0(l.g)}" data-i="${i}" aria-label="${esc(ingredientName(l))} grams per serving">g</label></li>`).join('')}</ul>
      <ol class="method">${r.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
      ${r.uncertainties?.length ? `<p class="note"><b>Had to estimate.</b> ${r.uncertainties.map(esc).join(' · ')}</p>` : ''}
      <button class="btn primary wide" id="pr-save">File it in the card box</button>
    </div>`;
  $$('[data-pmeal]').forEach((b) => b.addEventListener('click', () => b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'))));
}

async function saveImport() {
  const r = printed;
  r.name = $('#pr-name').value.trim() || r.name;
  r.meals = $$('[data-pmeal][aria-pressed="true"]').map((b) => b.dataset.pmeal);
  if (!r.meals.length) return toast('Pick at least one meal');
  const { nutrition, ...clean } = r;
  try {
    await api('/api/recipes', { method: 'POST', body: JSON.stringify({ recipe: clean }) });
    await loadRecipes();
    printed = null;
    $('#pr-feed').innerHTML = '';
    $('#pr-url').value = '';
    toast(`Filed "${r.name}" in the card box`);
  } catch (e) { toast(e.message); }
}

// ================================================================== account, look, phone

async function shareOrCopy(url, title) {
  if (navigator.share) { try { await navigator.share({ title, url }); return; } catch { /* fall back */ } }
  try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch { toast('Copy the link from the box'); }
}

async function openAccount() {
  const body = sheet(`
    ${sheetHead(`${me.isAdmin ? 'Owner' : 'Member'}${me.email ? ' · ' + esc(me.email) : ''}`, esc(me.name))}
    ${tableHtml(me, state.people.map((p) => p.name)) ? `<div id="a-table">${tableHtml(me, state.people.map((p) => p.name))}</div>` : ''}
    <h3 class="menu-h">Invite a friend</h3>
    <p class="muted small">A link for one person to make their own account, with their own plan and recipes. Works for 14 days.</p>
    <button class="btn primary wide" id="a-invite">Create invite link</button><div id="a-invite-out"></div>
    <div class="si-wrap" id="a-signin-opts">${signInHtml(me)}</div>
    ${me.isAdmin ? ownerLinksHtml(me) : ''}
    <h3 class="menu-h">Use on another device</h3>
    <p class="muted small">A one-time sign-in link, good for 30 minutes.</p>
    <div class="row-btns"><button class="btn" id="a-signin">Create sign-in link</button><button class="btn" id="a-phone">${icon('phone')}Phone setup</button><button class="btn" id="a-tour">${icon('video')}Watch the tour</button></div><div id="a-signin-out"></div>
    <h3 class="menu-h">Your name</h3>
    <div class="row-btns"><input id="a-name" value="${esc(me.name)}" maxlength="60" aria-label="Your name"><button class="btn" id="a-name-save">Save</button></div>
    <h3 class="menu-h">Privacy</h3>
    <div class="leds"><button id="a-ads" aria-pressed="${!!me.adsConsent}"><span class="led"></span>Personalized offers</button></div>
    <p class="muted small">Uses what you do in the app, never your calorie or health targets. Turning it off deletes what was recorded. <a href="/privacy" target="_blank">Privacy details</a></p>
    <div class="row-btns"><a class="btn" href="/api/me/export" download>Download my data</a>${me.isAdmin ? '' : '<button class="btn danger" id="a-delete">Delete my account</button>'}</div>
    ${me.isAdmin ? '<h3 class="menu-h">Members</h3><div id="a-members" class="muted small">Loading…</div>' : ''}
    <form method="post" action="/logout"><button class="btn danger wide">Sign out</button></form>`);
  const linkBox = (url, note) => `<div class="row-btns"><input readonly value="${esc(url)}" onclick="this.select()" aria-label="Link"><button class="btn primary" data-share="${esc(url)}">Share</button></div><p class="muted small">${note}</p>`;
  bindSignIn($('#a-signin-opts'), { api, toast });
  bindTable($('#a-table'), { api, toast, me, people: () => state.people.map((p) => p.name), share: shareOrCopy });
  body.onclick = async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    try {
      if (t.dataset.share) return shareOrCopy(t.dataset.share, 'Meal Planner');
      if (t.id === 'a-invite') { const r = await api('/api/invites', { method: 'POST', body: '{}' }); $('#a-invite-out').innerHTML = linkBox(r.url, `Works once, for ${r.days} days.`); }
      if (t.id === 'a-signin') { const r = await api('/api/signin-link', { method: 'POST', body: '{}' }); $('#a-signin-out').innerHTML = linkBox(r.url, `Works once, for ${r.minutes} minutes. Don't send it to anyone else.`); }
      if (t.id === 'a-phone') openPhone();
      if (t.id === 'a-tour') { closeSheet(); if (!(await offerTour({ me, toast }))) toast('The tour video is not on this server yet.'); }
      if (t.id === 'a-name-save') { const name = $('#a-name').value.trim(); if (!name) return; await api('/api/me', { method: 'PATCH', body: JSON.stringify({ name }) }); me.name = name; drawMe(); toast('Saved'); }
      if (t.id === 'a-ads') { const on = t.getAttribute('aria-pressed') !== 'true'; await setConsent(on); t.setAttribute('aria-pressed', String(on)); }
      if (t.id === 'a-delete') {
        if (prompt('This deletes your account, plan, recipes and prices for good. Type DELETE to confirm.') !== 'DELETE') return;
        await api('/api/me', { method: 'DELETE', body: JSON.stringify({ confirm: 'DELETE' }) });
        try { localStorage.removeItem(localKey()); } catch { /* ignore */ }
        location.href = '/login';
      }
      if (t.dataset.remove) {
        if (!confirm('Remove this member and all their data? This cannot be undone.')) return;
        await api(`/api/users/${t.dataset.remove}`, { method: 'DELETE' });
        t.closest('.menu-row').remove();
        toast('Member removed');
      }
    } catch (err) { toast(err.message); }
  };
  if (me.isAdmin) {
    try {
      const list = await api('/api/users');
      $('#a-members').innerHTML = list.map((u) => `<div class="menu-row static"><span><b>${esc(u.name)}</b><span class="muted small">${u.email ? esc(u.email) + ' · ' : ''}joined ${new Date(u.created_at).toLocaleDateString()}${u.is_admin ? ' · owner' : ''}</span></span><span class="leader"></span>${u.is_admin ? '' : `<button class="btn danger" data-remove="${u.id}">Remove</button>`}</div>`).join('');
    } catch (err) { $('#a-members').textContent = err.message; }
  }
}
$('#me-btn').addEventListener('click', openAccount);

async function setConsent(ads) {
  await api('/api/consent', { method: 'POST', body: JSON.stringify({ ads }) });
  me.adsConsent = ads;
  toast(ads ? 'Personalized ads on. Thanks!' : 'Personalized ads off');
}
function askTerms() {
  const d = $('#sheet');
  $('#sheet-body').innerHTML = termsHtml(me);
  $('#sheet-body').onclick = null;
  const unlock = lockDialog(d);
  d.classList.add('locked');
  d.showModal();
  bindTerms($('#sheet-body'), { api, toast, onDone: (ads) => {
    me.termsAccepted = true; me.adsConsent = ads;
    unlock(); d.classList.remove('locked'); closeSheet();
    welcomeOrTour();
  } });
}
let pendingWelcome = null;
let isNewMember = false;
async function welcomeOrTour() {
  const msg = pendingWelcome; pendingWelcome = null;
  if (isNewMember && await offerTour({ me, toast, auto: true })) return;
  if (!isNewMember && await offerUpdate({ me, api, toast })) { if (msg) toast(msg); return; }
  if (msg) toast(msg);
}

async function openPhone() {
  let info;
  try { info = await api('/api/phone'); } catch (e) { return toast(e.message); }
  sheet(`
    ${sheetHead('Phone', 'Use it on your phone')}
    <div class="phone-box"><div class="qr">${info.qr}</div><div>
      <p><b>1. Open it.</b> Scan the code with your phone's camera, or type:</p>
      <p>${info.urls.map((u) => `<code>${esc(u)}</code>`).join('<br>')}</p></div></div>
    <p><b>2. Add it to your home screen.</b> iPhone: Share → Add to Home Screen. Android: ⋮ → Add to Home screen.</p>
    ${me?.features?.shortcut ? '<p><b>3. Send TikToks to it.</b> iPhone: <button type="button" class="btn" id="sc-open">Set up the one-tap shortcut</button>, then in TikTok tap Share → Save video, and in the pop-up More → Meal Planner. Android: once installed, the app shows up in TikTok\'s Share menu.</p>' : ''}
    <p${me?.features?.shortcut ? ' hidden' : ''}><b>3. Send TikToks to it.</b> iPhone: make a Shortcut that opens <code>${esc(info.url)}/share?url=</code> followed by the Shortcut Input, and turn on Show in Share Sheet. Android: once installed, the app shows up in TikTok's Share menu.</p>`, { wide: true });
  document.getElementById('sc-open')?.addEventListener('click', () => { document.getElementById('sc-open').closest('dialog')?.close(); openShortcut({ api, toast }); });
}

const LAYOUTS = [
  ['pass', 'Kitchen Pass', 'This one. The whole app as a working kitchen.'],
  ['tracker', 'Tracker', 'Big light number, segmented gauge, rounded cards.'],
  ['signal', 'Signal', 'Numbered tiles and dot-matrix numbers.'],
  ['panel', 'Panel', 'A grainy sky over flat panels, serif headings.'],
  ['poster', 'Poster', 'Giant day names, meals that scroll sideways.'],
  ['console', 'Console', 'A control card with a dial, one day at a time.'],
];
const SCHEMES = [['almanac', 'Almanac'], ['lichen', 'Lichen'], ['stroll', 'Stroll'], ['cinnabar', 'Cinnabar']];

function openLook() {
  const root = document.documentElement;
  const draw = () => sheet(`
    ${sheetHead('Look', 'Pick a look', 'Your choice is saved to your account, so it follows you to every device.')}
    <h3 class="menu-h">Colours</h3>
    <div class="swatches">${SCHEMES.map(([id, name]) => `<button data-colors="${id}" aria-pressed="${root.dataset.colors === id}"><span class="sw" data-palette="${window.MP_LOOK.COLORS[id][0]}"><i></i><i></i><i></i></span><span class="sw" data-palette="${window.MP_LOOK.COLORS[id][1]}"><i></i><i></i><i></i></span>${name}</button>`).join('')}</div>
    <h3 class="menu-h">Layout</h3>
    ${LAYOUTS.map(([id, name, about]) => `<button class="menu-row" data-layout="${id}"><span><b>${name}</b><span class="muted small">${about}</span></span><span class="leader"></span><span class="price">${id === 'pass' ? 'in use' : 'open'}</span></button>`).join('')}`);
  draw();
  $('#sheet-body').onclick = (e) => {
    const c = e.target.closest('[data-colors]');
    if (c) {
      root.dataset.colors = c.dataset.colors;
      try { localStorage.setItem('mp-colors', c.dataset.colors); } catch { /* ignore */ }
      window.MP_LOOK.setPalette();
      saveLook(api, { layout: 'pass', colors: c.dataset.colors });
      return draw();
    }
    const l = e.target.closest('[data-layout]');
    if (l && l.dataset.layout !== 'pass') location.href = `/?layout=${l.dataset.layout}&colors=${root.dataset.colors}`;
  };
}
$('#look-btn').addEventListener('click', openLook);
// Camera: barcodes, meal photos, menus (camera.js), behind the "camera" switch.
$('#cam-btn').addEventListener('click', () => openCamera({ api, toast, me, state: () => state, save, people, onLogged: () => { if (station === 'log') render(); } }));

let sphere = null; // the mascot in the account button (sphere.js)
function drawMe() {
  const letter = (me.name || '?').trim()[0].toUpperCase();
  if (me.features?.sphere === false) $('#me-btn').textContent = letter; // switched off on the dashboard
  else { sphere ||= mountSphere($('#me-btn'), letter); sphere.setLetter(letter); }
  markChannel(me);
  const h = new Date().getHours();
  $('#service-line').textContent = `${h < 11 ? 'Breakfast' : h < 15 ? 'Lunch' : h < 17 ? 'Afternoon' : 'Dinner'} service · ${me.name.split(' ')[0]}`;
  $('#service-line').insertAdjacentHTML('beforeend', tableTag(me));
}

// ================================================================== shared Table: pick up the others' changes
// Coming back to the app fetches the Table's plan; the newer copy wins (the same rule as start-up).
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || !sharedTable(me) || !state) return;
  let remote = null;
  try { remote = (await api('/api/state')).state; } catch { return; }
  if (!remote || (remote._savedAt || 0) <= (state._savedAt || 0)) return;
  state = withDefaults(remote);
  try { localStorage.setItem(localKey(), JSON.stringify(state)); } catch { /* private mode */ }
  await loadRecipes().catch(() => {});
  render();
  toast('Updated with the latest from your Table');
});

// ================================================================== boot

if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('/sw.js').catch(() => {});

(async function init() {
  try { me = await api('/api/me'); } catch (e) { toast('Could not reach the kitchen: ' + e.message); return; }
  // The account's look wins over this device's (a new phone, the home-screen app, another browser).
  const look = syncLook(me, api);
  if (look && look.layout !== 'pass') { location.replace('/' + carrySearch() + location.hash); return; }
  if (look) { document.documentElement.dataset.colors = look.colors; window.MP_LOOK.setPalette(); }
  applyTable(me);
  $('#cam-btn').hidden = !me.features?.camera;
  drawMe();
  await loadState();
  try { [config] = await Promise.all([api('/api/config'), loadRecipes(), loadBook()]); } catch (e) { toast('Could not reach the kitchen: ' + e.message); return; }
  const params = new URLSearchParams(location.search);
  if (params.get('welcome')) { pendingWelcome = `Welcome to the kitchen, ${me.name}! Set your targets at the desk, then fire the week.`; isNewMember = true; }
  const back = returnMessage() || tableWelcome(me);
  if (back) pendingWelcome = pendingWelcome || back;
  if (!me.termsAccepted) askTerms();
  else welcomeOrTour();
  // TikToks shared from the phone arrive as ?import=…
  const shared = params.get('import');
  const job = params.get('job'); // an import already started (the iPhone shortcut's pickup page)
  const start = (location.hash || '').slice(1);
  history.replaceState(null, '', '/pass' + location.hash);
  const note = shortcutNote(params.get('shortcut')); // the iPhone shortcut opened the planner to explain something
  if (note) { go('printer'); $('#pr-feed').innerHTML = `<div class="ticket-out"><p class="error">${esc(note)}</p></div>`; return; }
  if (job) { go('printer'); startImport(Promise.resolve({ id: job })); return; }
  if (shared !== null) {
    go('printer');
    const link = shared.match(/https?:\/\/\S+/)?.[0];
    if (link) { $('#pr-url').value = link; $('#pr-go').click(); }
    else if (shared.trim()) { $('#pr-text').value = shared; $('.more-ways').open = true; }
    return;
  }
  go(STATIONS.includes(start) ? start : 'pass'); // no week yet: the pass shows the big Fire the week
})();

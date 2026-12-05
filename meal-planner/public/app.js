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

// ------------------------------------------------------------------ state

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
  budget: 75,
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
const localKey = () => tableKey(me); // per Table, so joining one never mixes in your own plan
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
  if (!canDo(me, 'plan')) return; // view-only at a shared Table: changes stay on screen, never saved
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
  const newest = !canDo(me, 'plan') && remote ? remote : [local, remote].filter(Boolean).sort((a, b) => (b._savedAt || 0) - (a._savedAt || 0))[0];
  state = withDefaults(newest);
  if (!newest && me?.name) state.people[0].name = me.name;
  if (newest !== remote && canDo(me, 'plan')) pushState();
  if (state.plan && !state.plan.builtAt) { state.plan.builtAt = Date.now(); if (canDo(me, 'plan')) save(); } // weeks built before this was kept: start the clock now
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

$$('.tabbar .a-tab').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
function showTab(name) {
  $$('.tabbar .a-tab').forEach((b) => (b.dataset.tab === name ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  scrollTo({ top: 0 });
  $$('.tab').forEach((t) => t.classList.toggle('active', t.id === `tab-${name}`));
  if (name === 'recipes') renderRecipes();
  if (name === 'progress') {
    if (!progressView) progressView = mountProgress($('#progress-root'), { state: () => state, people, recipesById: () => recipesById, api, toast, mealDetail, split, icon });
    else progressView.refresh();
  }
  if (name === 'groceries' && !state.list) buildList();
}

let progressView = null;
let orderPanel = null;

// ------------------------------------------------------------------ people

const MAX_PEOPLE = 8;
const NUM_WORDS = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'];
/** Each person's colour (CSS --pc0 … --pc7), used on their card, dots and chips. */
const pc = (i) => `style="--pc:var(--pc${i % MAX_PEOPLE})"`;
const newPerson = (i) => ({ name: `Person ${i + 1}`, kcal: 2000, ...macrosFromSplit(2000, 30, 40, 30), preset: 'balanced' });

function renderHeadcount() {
  const n = state.people.length;
  $('#headcount-out').textContent = n;
  $('#headcount-word').textContent = n === 1 ? 'person' : 'people';
  $('#headcount [data-step="-1"]').disabled = n <= 1;
  $('#headcount [data-step="1"]').disabled = n >= MAX_PEOPLE;
  $('#brand-for').textContent = `Meal planner · for ${(NUM_WORDS[n - 1] || String(n)).toLowerCase()}`;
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
let headcountTimer = null;
$('#headcount').addEventListener('click', (e) => {
  const b = e.target.closest('[data-step]');
  if (!b) return;
  setHeadcount(state.people.length + +b.dataset.step);
  clearTimeout(headcountTimer);
  if (state.plan) headcountTimer = setTimeout(() => buildPlan(), 700); // wait for a run of taps
});

function renderPeople() {
  $('#people').innerHTML = state.people.map((p, i) => {
    const fromMacros = p.p * 4 + p.c * 4 + p.f * 9;
    const diff = fromMacros - p.kcal;
    return `
    <div class="person" data-i="${i}" ${pc(i)}>
      <div class="person-head"><span class="dot"></span><input class="name" value="${esc(p.name)}" data-k="name" aria-label="Name"></div>
      <label class="field"><span class="a-label">Calories a day</span>
        <span class="kcal-field"><input type="number" min="1000" max="6000" step="50" value="${p.kcal}" data-k="kcal" aria-label="Calories a day"><span class="a-muted">kcal</span></span></label>
      <div class="presets" role="group" aria-label="Macro split">${Object.entries(PRESETS).map(([k, v]) =>
        `<button type="button" class="a-chip" data-preset="${k}" aria-pressed="${p.preset === k}">${v.label} <small>${v.p}/${v.c}/${v.f}</small></button>`).join('')}</div>
      <div class="macros">
        <label><span class="a-label">Protein g</span><input type="number" min="0" value="${p.p}" data-k="p"></label>
        <label><span class="a-label">Carbs g</span><input type="number" min="0" value="${p.c}" data-k="c"></label>
        <label><span class="a-label">Fat g</span><input type="number" min="0" value="${p.f}" data-k="f"></label>
      </div>
      <div class="macro-check ${Math.abs(diff) > 75 ? 'off' : ''}">
        ${Math.abs(diff) > 75 ? `Macros add up to ${r0(fromMacros)} kcal, ${diff > 0 ? '+' : ''}${r0(diff)} vs. the target` : `${icon('check')} Macros add up to ${r0(fromMacros)} kcal`}
        <span>· ${r0((p.p * 400) / Math.max(fromMacros, 1))}% P / ${r0((p.c * 400) / Math.max(fromMacros, 1))}% C / ${r0((p.f * 900) / Math.max(fromMacros, 1))}% F</span>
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
  $('#setup-summary').textContent = state.people.map((p) => `${p.name} ${p.kcal.toLocaleString()} kcal`).join(' · ') + ` · $${state.budget} a week`;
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
  $('#budget-min').textContent = `$${min}`;
  $('#budget-max').textContent = `$${max}`;
  $('#budget-out').innerHTML = `$${state.budget}<small> /wk</small>`;
  window.AtlasUI?.dial($('#budget-dial'), { value: state.budget, min, max, ticks: 41 });
  $('#budget-tier').textContent = TIERS.find(([t]) => state.budget / state.people.length <= t)[1];
  updateSetupSummary();
}
$('#budget').addEventListener('input', (e) => { state.budget = +e.target.value; renderBudget(); save(); });
$('#budget').addEventListener('change', () => { if (state.plan) buildPlan(); });

// Panel layout: touch and drag the budget dial itself (the slider still works too). A drag only starts on
// the ring, not the number in the middle, so the page still scrolls from there. Geometry matches
// AtlasUI.dial: centre (100,100) in a 200×172 box, a 240° sweep with 0° straight up.
(function dragBudgetDial() {
  const dial = $('#budget-dial');
  const on = () => document.documentElement.dataset.layout === 'panel';
  const angleAt = (x, y) => {
    const box = dial.querySelector('svg')?.getBoundingClientRect();
    if (!box) return null;
    const k = box.width / 200, dx = (x - box.left) / k - 100, dy = (y - box.top) / k - 100;
    return { deg: Math.atan2(dx, -dy) * 180 / Math.PI, r: Math.hypot(dx, dy) };
  };
  const onRing = (x, y) => { const a = angleAt(x, y); return a && a.r > 58 && a.r < 112 && Math.abs(a.deg) <= 132; };
  const setFrom = (x, y) => {
    const a = angleAt(x, y);
    if (!a) return;
    const { min, max, step } = budgetRange();
    const t = (Math.max(-120, Math.min(120, a.deg)) + 120) / 240;
    const v = Math.min(max, Math.max(min, Math.round((min + t * (max - min)) / step) * step));
    if (v !== state.budget) { state.budget = v; renderBudget(); save(); }
  };
  let dragging = false;
  const start = (x, y) => { if (!on() || !onRing(x, y)) return false; dragging = true; dial.classList.add('dragging'); setFrom(x, y); return true; };
  const end = () => { if (!dragging) return; dragging = false; dial.classList.remove('dragging'); if (state.plan) buildPlan(); };
  // Touch: cancel the page scroll only when the finger lands on the ring.
  dial.addEventListener('touchstart', (e) => { const t = e.touches[0]; if (e.touches.length === 1 && start(t.clientX, t.clientY)) e.preventDefault(); }, { passive: false });
  dial.addEventListener('touchmove', (e) => { if (dragging) { e.preventDefault(); setFrom(e.touches[0].clientX, e.touches[0].clientY); } }, { passive: false });
  dial.addEventListener('touchend', end);
  dial.addEventListener('touchcancel', end);
  // Mouse and pen.
  dial.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch' && start(e.clientX, e.clientY)) { dial.setPointerCapture(e.pointerId); e.preventDefault(); } });
  dial.addEventListener('pointermove', (e) => { if (dragging && e.pointerType !== 'touch') setFrom(e.clientX, e.clientY); });
  dial.addEventListener('pointerup', (e) => { if (e.pointerType !== 'touch') end(); });
  dial.addEventListener('pointercancel', (e) => { if (e.pointerType !== 'touch') end(); });
})();

function renderOptions() {
  $('#meal-checks').innerHTML = MEALS.map((m) =>
    `<button type="button" class="a-chip" data-meal="${m}" aria-pressed="${state.meals.includes(m)}">${cap(m)}</button>`).join('');
  $('#vegetarian').checked = state.vegetarian;
  $('#diet').innerHTML = `<option value="">No diet</option>${DIET_LIST.map((x) => `<option value="${x.id}">${esc(x.label)}</option>`).join('')}`;
  $('#diet').value = state.weekPrefs?.diet || '';
  $$('#days button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.days === state.days)));
}
$('#meal-checks').addEventListener('click', (e) => {
  const b = e.target.closest('[data-meal]');
  if (!b) return;
  const m = b.dataset.meal;
  state.meals = state.meals.includes(m) ? state.meals.filter((x) => x !== m) : MEALS.filter((x) => x === m || state.meals.includes(x));
  if (!state.meals.length) state.meals = ['dinner'];
  renderOptions(); save();
});
$('#vegetarian').addEventListener('change', (e) => { state.vegetarian = e.target.checked; save(); });
$('#diet').addEventListener('change', (e) => { weekPrefs(state).diet = e.target.value || null; save(); toast(e.target.value ? 'Saved. Build my week to plan around it, and use its macros there if you like.' : 'Saved: no diet.'); });
$('#days').addEventListener('click', (e) => {
  const b = e.target.closest('[data-days]');
  if (!b) return;
  state.days = +b.dataset.days; renderOptions(); save();
});

// ------------------------------------------------------------------ plan

$('#build').addEventListener('click', () => openWeek());
$('#week-cta').addEventListener('click', (e) => { if (e.target.closest('[data-build-week]')) openWeek(); });

/** Build my week: the pop-up with this week's choices, then the build. */
function openWeek() {
  const { min, max, step } = budgetRange();
  openBuildWeek({
    state, recipes, people, save, verb: 'Build my week', budget: { min, max, step: step * 2 },
    onBuild: () => { renderBudget(); renderOptions(); buildPlan(); },
    onTargets: () => { $('#setup').open = true; $('#setup').scrollIntoView({ behavior: 'smooth', block: 'start' }); },
  });
}

/** The big Build my week card: first visit, and again once the week has run its course. */
function renderCta() {
  const due = canDo(me, 'plan') ? weekDue(state.plan) : null;
  const el = $('#week-cta');
  el.innerHTML = ctaHtml(due, { verb: 'Build my week' });
  el.hidden = !due;
}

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
        prefs: planPrefs(state), locks, seed: Math.floor(Math.random() * 1e9),
      }),
    });
    state.list = null;
    save();
    renderPlan();
    toast(state.plan.overBudget ? 'Your week is ready, a little over budget' : `Your week is ready · ${fitLine(state.plan)}`);
    $('#setup').open = false;
    dayFilter = document.documentElement.dataset.layout === 'console' ? 0 : 'all';
    scrollTo({ top: 0, behavior: 'smooth' });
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

let dayFilter = document.documentElement.dataset.layout === 'console' ? 0 : 'all'; // 'all' or a day index; Console shows one day at a time

function renderDayChips() {
  const plan = state.plan;
  const el = $('#day-chips');
  el.classList.toggle('hidden', !plan);
  if (!plan) return;
  const chip = (v, label) => `<button type="button" class="a-chip" data-day="${v}" aria-pressed="${String(dayFilter) === String(v)}">${label}</button>`;
  el.innerHTML = chip('all', 'Whole week') + plan.days.map((d, i) => chip(i, esc(d.name.slice(0, 3)))).join('');
}
$('#day-chips').addEventListener('click', (e) => {
  const b = e.target.closest('[data-day]');
  if (!b) return;
  dayFilter = b.dataset.day === 'all' ? 'all' : +b.dataset.day;
  renderPlan();
});

function renderPlan() {
  const plan = state.plan;
  renderDayChips();
  renderCta();
  if (!plan) { $('#plan').innerHTML = ''; $('#week-summary').classList.add('hidden'); return; }
  const ppl = people();
  const sp = plan.split || split();
  if (dayFilter !== 'all' && !plan.days[dayFilter]) dayFilter = 'all';

  $('#plan').innerHTML = plan.days.map((day, d) => {
    if (dayFilter !== 'all' && d !== dayFilter) return '';
    const totals = dayTotals(day, recipesById, ppl, sp);
    return `
    <article class="day">
      <div class="day-head">
        <h2>${esc(day.name)}</h2>
        <div class="totals">${ppl.map((p, i) => dayTotalHtml(p, totals[i], i)).join('')}</div>
      </div>
      <div class="day-meals">
        ${Object.entries(day.meals).map(([meal, slot]) => slotHtml(d, meal, slot, ppl, sp)).join('')}
      </div>
      ${dayNotesHtml(day, recipesById, ppl, sp, state.weekPrefs?.diet)}
    </article>`;
  }).join('');
  renderSummary();
}

/** One person's day: calories and protein, with a word (not just colour) when it's well off target. */
function dayTotalHtml(p, t, i) {
  const off = (got, want) => (want ? (got - want) / want : 0);
  const k = off(t.kcal, p.kcal), pr = off(t.p, p.p);
  const flag = Math.abs(k) > 0.12 ? `<span class="off">${k > 0 ? 'high' : 'low'}</span>` : '';
  return `<span class="pt" ${pc(i)} title="${esc(p.name)}: ${r0(t.kcal)} of ${r0(p.kcal)} kcal, ${r0(t.p)}g of ${r0(p.p)}g protein, ${r0(t.c)}g carbs, ${r0(t.f)}g fat">
    <span class="dot"></span>${esc(p.name)} <b>${r0(t.kcal).toLocaleString()}</b> kcal ${flag} · <b>${r0(t.p)}</b>g P${Math.abs(pr) > 0.15 ? ` <span class="off">${pr > 0 ? 'high' : 'low'}</span>` : ''}</span>`;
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
  <div class="slot a-card ${state.changed[key] ? 'changed' : ''}" data-key="${key}">
    <div class="slot-top"><span class="a-label">${meal}${r?.prepMin ? ` · ${r.prepMin} min` : ''}</span>${state.changed[key] ? `<span class="mine" title="Your pick: kept when you rebuild">${icon('lock')}Your pick</span>` : ''}</div>
    <select data-key="${key}" aria-label="${meal} on ${esc(state.plan.days[d].name)}">
      <optgroup label="Picked for you">${opt(slot.recipeId)}</optgroup>
      <optgroup label="Other good fits">${recommended.filter((id) => id !== slot.recipeId).map((id) => opt(id)).join('')}</optgroup>
      <optgroup label="All ${meal} recipes">${all.filter((x) => x.id !== slot.recipeId && !recommended.includes(x.id)).map((x) => opt(x.id)).join('')}</optgroup>
    </select>
    ${r ? `<div class="portions">${detail.map((m, i) => `<div class="portion" ${pc(i)}><span class="dot"></span><span class="n">${esc(ppl[i].name)} · ${m.mult}×</span><span class="v"><b>${r0(m.kcal)}</b> kcal · <b>${r0(m.p)}</b>g P</span></div>`).join('')}</div>
    <div class="slot-actions"><button class="a-btn a-btn--ghost" data-recipe="${esc(r.id)}" data-meal="${meal}">Recipe</button>
    <button class="a-btn a-btn--soft" data-remix="${key}" title="Swap this meal for something else">${icon('shuffle')}Remix</button></div>` : '<span class="a-small a-muted">No recipe fits. Add one from TikTok.</span>'}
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
    <div class="modal-head"><div class="titles"><span class="a-label">Remix · ${esc(day.name)} ${meal}</span><h2>Something else instead</h2>
      <p class="a-small a-muted">Instead of <strong>${esc(cur?.name || 'this meal')}</strong></p></div>${closeBtn()}</div>

    <div class="modal-section">
      <div><span class="a-title3">Shuffle with another day</span><p class="a-small a-muted">Trade places with that day's ${meal}. Nothing new to buy.</p></div>
      <div class="opt-list">${rx.swaps.length ? rx.swaps.map((s) => `
        <button class="opt" data-swap="${s.day}"><span><strong>${name(s.recipeId)}</strong><span class="sub">from ${esc(s.name)} · about ${kcal(s.recipeId)} kcal each</span></span><span class="pill">swap</span></button>`).join('')
        : '<p class="a-small a-muted">No other days to swap with.</p>'}</div>
    </div>

    <div class="modal-section">
      <div><span class="a-title3">Use what you have</span><p class="a-small a-muted">Ranked by how little you'd need to buy, then by how well it fits everyone's targets.</p></div>
      <div class="opt-list">${rx.fromKitchen.map((f) => `
        <button class="opt" data-pick="${esc(f.recipeId)}" data-extra="${f.extraCost > 0 ? 1 : 0}"><span><strong>${name(f.recipeId)}</strong>
          <span class="sub">${f.missing.length ? `Buy ${esc(f.missing.map((m) => m.split(',')[0].toLowerCase()).join(', '))}` : 'Everything is in your kitchen'}${f.usesUp.length ? ` · uses your ${esc(f.usesUp.slice(0, 3).map((m) => m.split(',')[0].toLowerCase()).join(', '))}` : ''}</span></span>
          <span class="pill ${f.extraCost ? 'cost' : 'ok'}">${f.extraCost ? '+' + money(f.extraCost) : 'nothing new'}</span></button>`).join('')}</div>
    </div>

    <div class="modal-section">
      <div><span class="a-title3">Create something new</span><p class="a-small a-muted">The local AI chef cooks a ${meal} from the recipe book using what's left this week${leftoverText ? `: ${leftoverText}${rx.leftovers.length > 14 ? '…' : ''}` : ''}. Takes about half a minute.</p></div>
      <button class="a-btn a-btn--primary a-btn--big" id="remix-create" ${rx.leftovers.length < 2 ? 'disabled' : ''}>${icon('spark')}Create a new ${meal}</button>
      <div id="remix-progress"></div>
    </div>`;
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
  const pct = r0((cost / state.budget) * 100);
  const live = state.list && (state.list.liveCount || state.list.mineCount);
  el.className = 'a-card a-card--raised week-hero';
  el.innerHTML = `
    <div class="lead">
      <span class="a-label">This week's groceries · ${live ? 'store prices' : 'estimate'}</span>
      <span class="a-hero">$<span id="hero-cost">${r0(cost)}</span></span>
      <div class="of"><span class="a-muted">of your $${state.budget} budget</span>
        <span class="delta ${over ? 'over' : 'ok'}">${over ? `${money(cost - state.budget)} over` : `${money(state.budget - cost)} left`}</span></div>
    </div>
    <div class="gauge" id="week-gauge" role="img" aria-label="${pct}% of budget"><span class="a-label">${pct}% of budget</span></div>
    <div class="people-stats">${ppl.map((p, i) => `
      <div class="pstat" ${pc(i)}>
        <span class="who"><span class="dot"></span> ${esc(p.name)} <span class="a-muted a-small">· daily average</span></span>
        <div class="triplet">
          <div class="a-stat"><span class="a-label">Kcal</span><span class="a-stat__value">${r0(avg[i].kcal).toLocaleString()}</span></div>
          <div class="a-stat"><span class="a-label">Protein</span><span class="a-stat__value">${r0(avg[i].p)}<span class="a-unit">g</span></span></div>
          <div class="a-stat"><span class="a-label">Carbs</span><span class="a-stat__value">${r0(avg[i].c)}<span class="a-unit">g</span></span></div>
          <div class="a-stat"><span class="a-label">Fat</span><span class="a-stat__value">${r0(avg[i].f)}<span class="a-unit">g</span></span></div>
        </div>
      </div>`).join('')}</div>
    ${over && !state.list && plan.overBudget ? `<p class="warn-line">This is the cheapest plan that still hits everyone's calories. Raise the budget or drop a meal.</p>` : ''}
    <div class="hero-actions">
      <button class="a-btn a-btn--primary" id="to-groceries">Grocery list ${icon('arrow')}</button>
      <button class="a-btn a-btn--ghost" id="edit-targets">${icon('sliders')}Targets and budget</button>
    </div>`;
  weekGauge($('#week-gauge'), Math.min(cost, state.budget), state.budget);
  if (!renderSummary.counted) { renderSummary.counted = true; window.AtlasUI?.countUp($('#hero-cost'), r0(cost)); }
  $('#to-groceries').onclick = () => showTab('groceries');
  $('#edit-targets').onclick = () => { $('#setup').open = true; $('#setup').scrollIntoView({ behavior: 'smooth', block: 'start' }); };
}

const closeBtn = () => `<button class="icon-btn" onclick="this.closest('dialog').close()" aria-label="Close">${icon('x')}</button>`;

// ------------------------------------------------------------------ recipe modal

function openRecipe(id, meal) {
  const r = recipesById.get(id);
  if (!r) return;
  const ppl = people();
  const n = r.nutrition;
  const detail = meal ? mealDetail(r, ppl, meal, state.plan?.split || split()) : null;
  const totalMult = detail ? detail.reduce((s, m) => s + m.mult, 0) : 1;
  const tags = (r.tags || []).map((t) => `<span class="tag ${t === 'tiktok' ? 'dark' : ''}">${t === 'tiktok' ? 'TikTok' : esc(t)}</span>`).join('');
  $('#modal-body').innerHTML = `
    <div class="modal-head">
      <div class="titles">
        <span class="a-label">${r.meals.map(esc).join(' · ')}${r.prepMin ? ` · ${r.prepMin} min` : ''}</span>
        <h2>${esc(r.name)}</h2>
        ${r.description ? `<p class="a-muted">${esc(r.description)}</p>` : ''}
        ${tags ? `<div class="tags">${tags}</div>` : ''}
      </div>
      ${closeBtn()}
    </div>
    <div class="stat-row" aria-label="Per base serving">
      <div class="a-stat"><span class="a-label">Kcal</span><span class="a-stat__value">${r0(n.kcal)}</span></div>
      <div class="a-stat"><span class="a-label">Protein</span><span class="a-stat__value">${r0(n.p)}<span class="a-unit">g</span></span></div>
      <div class="a-stat"><span class="a-label">Carbs</span><span class="a-stat__value">${r0(n.c)}<span class="a-unit">g</span></span></div>
      <div class="a-stat"><span class="a-label">Fat</span><span class="a-stat__value">${r0(n.f)}<span class="a-unit">g</span></span></div>
      <div class="a-stat"><span class="a-label">Cost</span><span class="a-stat__value">${money(n.cost)}</span></div>
    </div>
    ${detail ? `<p class="a-small a-muted">Per base serving above. Cook ${totalMult} servings' worth, then split: ${ppl.map((p, i) => `${esc(p.name)} gets ${detail[i].mult}× (${r0(detail[i].kcal)} kcal, ${r0(detail[i].p)}g protein)`).join(', ')}.</p>` : '<p class="a-small a-muted">Per base serving.</p>'}
    <div class="modal-section">
      <span class="a-title3">Ingredients</span>
      <div class="table-wrap"><table>
        <thead><tr><th>Ingredient</th>${detail ? ppl.map((p) => `<th class="num">${esc(p.name)}</th>`).join('') + '<th class="num">Cook total</th>' : '<th class="num">1 serving</th>'}</tr></thead>
        <tbody>${r.ingredients.map((line) => `<tr>
          <td>${esc(ingredientName(line))}${line.quantity ? ` <span class="a-muted a-small">(video: ${esc(line.quantity)})</span>` : ''}</td>
          ${detail ? detail.map((m) => `<td class="num">${lineAmount(line, m.mult)}</td>`).join('') + `<td class="num"><strong>${lineAmount(line, totalMult)}</strong></td>` : `<td class="num">${lineAmount(line, 1)}</td>`}
        </tr>`).join('')}</tbody>
      </table></div>
    </div>
    ${difficultyHtml(r)}${chefTipHtml(r)}
    <div class="modal-section">
      <span class="a-title3">Method</span>
      <ol class="steps">${r.steps.map((s) => `<li><span>${esc(s)}</span></li>`).join('')}</ol>
      ${r.notes ? `<p class="note"><b>Chef's note.</b> ${esc(r.notes)}</p>` : ''}
      ${r.uncertainties?.length ? `<p class="note"><b>Estimated.</b> ${r.uncertainties.map(esc).join(' · ')}</p>` : ''}
    </div>
    ${r.source?.url || /^(tt|rx)-/.test(r.id) ? `<div class="fields">
      ${r.source?.url ? `<a class="a-btn a-btn--ghost" href="${esc(r.source.url)}" target="_blank" rel="noopener">Original TikTok${r.source.author ? ` by @${esc(r.source.author)}` : ''} ${icon('out')}</a>` : ''}
      ${/^(tt|rx)-/.test(r.id) ? `<button class="a-btn a-btn--ghost a-btn--danger" id="delete-recipe">${icon('trash')}Delete this recipe</button>` : ''}</div>` : ''}`;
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
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal' && !e.target.classList.contains('locked')) e.target.close(); });

// ------------------------------------------------------------------ recipes tab

let recipeMeal = '';

function renderRecipes() {
  const q = $('#recipe-search').value.toLowerCase().trim();
  const meal = recipeMeal;
  $('#recipe-meal').innerHTML = ['', ...MEALS].map((m) =>
    `<button type="button" class="a-chip" data-meal="${m}" aria-pressed="${m === meal}">${m ? cap(m) : 'All'}</button>`).join('');
  const list = recipes.filter((r) => (!meal || r.meals.includes(meal)) &&
    (!q || r.name.toLowerCase().includes(q) || r.ingredients.some((i) => ingredientName(i).toLowerCase().includes(q)) || r.tags?.some((t) => t.includes(q))));
  $('#recipe-count').textContent = list.length;
  $('#recipe-grid').innerHTML = list.map((r) => `
    <button class="rcard a-card" data-recipe="${esc(r.id)}">
      <span class="a-label">${r.meals.map(esc).join(' · ')}${r.prepMin ? ` · ${r.prepMin} min` : ''}</span>
      <span class="a-title3">${esc(r.name)}</span>
      <span class="tags">${(r.tags || []).filter((t) => t !== 'book').slice(0, 3).map((t) => `<span class="tag ${t === 'tiktok' ? 'dark' : ''}">${t === 'tiktok' ? 'TikTok' : esc(t)}</span>`).join('')}</span>
      <span class="stats">
        <span class="a-stat"><span class="a-label">Kcal</span><span class="a-stat__value">${r0(r.nutrition.kcal)}</span></span>
        <span class="a-stat"><span class="a-label">Protein</span><span class="a-stat__value">${r0(r.nutrition.p)}<span class="a-unit">g</span></span></span>
        <span class="a-stat"><span class="a-label">Serving</span><span class="a-stat__value">${money(r.nutrition.cost)}</span></span>
      </span>
    </button>`).join('') || '<p class="empty">No recipes match. Try another word, or import one from TikTok.</p>';
}
$('#recipe-search').addEventListener('input', renderRecipes);
$('#recipe-meal').addEventListener('click', (e) => {
  const b = e.target.closest('[data-meal]');
  if (!b) return;
  recipeMeal = b.dataset.meal;
  renderRecipes();
});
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
  harristeeter: 'Harris Teeter is in the Kroger family: with Kroger keys you get exact shelf and sale prices for the store you pick. Until then, prices come from your Harris Teeter receipts plus estimates.',
  costco: 'Costco has no public price feed, so prices come from your Costco receipts (scan one below) plus estimates. Order below through Costco Same-Day, Instacart, DoorDash, Uber Eats or Costco.com.',
  aldi: 'Aldi’s site moved onto Instacart and no longer has a public price feed, so prices come from your Aldi receipts (scan one below) plus estimates.',
  foodlion: 'Food Lion has no public price feed, so prices come from your Food Lion receipts (scan one below) plus estimates. Order below through Food Lion To Go, Instacart, DoorDash or Uber Eats.',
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
  const receiptOnly = providers.find((x) => x.id === state.provider)?.live === false; // no locations to pick
  $$('#find-stores, #geo, #store').forEach((el) => el.classList.toggle('hidden', custom || !state.provider || receiptOnly));
  $('#custom-store').classList.toggle('hidden', !custom);
  $('#custom-store').value = state.customStore || '';
  $('#custom-stores').innerHTML = Object.entries(book.stores || {}).filter(([k]) => k.startsWith('custom:')).map(([, s]) => `<option value="${esc(s.name)}">`).join('');
  const stores = state.stores.filter((s) => s.provider === state.provider);
  $('#store').innerHTML = stores.length
    ? stores.map((s) => `<option value="${esc(s.id)}" ${s.id === state.store ? 'selected' : ''}>${esc(s.name)}${s.address ? ` (${esc(s.address)})` : ''}</option>`).join('')
    : '<option value="">Find stores first</option>';
  $$('#price-mode button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === state.priceMode)));
  const p = providers.find((x) => x.id === state.provider);
  $('#store-hint').innerHTML = !state.provider
    ? 'Pick a store to get real prices. <b>Compare stores</b> prices your list at every chain near your ZIP, plus your saved stores.'
    : `${esc(CHAIN_HINTS[state.provider] || p?.note || '')} <b>Cheapest</b> picks the lowest-cost matching product (often the store brand). <b>Best match</b> takes the store’s top result.`;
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
  const receiptOnly = (config.providers || []).find((x) => x.id === state.provider)?.live === false;
  if (state.provider && state.provider !== 'custom' && !first && (receiptOnly || /^\d{5}$/.test(state.zip))) findStores({ zip: state.zip });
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
  if (!state.plan) { $('#grocery-hero').innerHTML = '<div class="a-card empty">Build a week plan first, and your grocery list shows up here.</div>'; return; }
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
      <div class="a-card stack">
        <span class="a-label">Your list at stores near ${esc(zip)}</span>
        <div>
          ${ok.map((x, i) => `<div class="cmp-row">
            <span><strong>${esc(x.label)}</strong>${i === 0 ? ' <span class="pill ok">cheapest</span>' : ''}<span class="a-small a-muted" style="display:block">${esc(x.store?.name || '')}${x.store?.address ? ` · ${esc(x.store.address)}` : ''} · ${x.live + x.mine} of ${x.count} real prices${x.mine ? ` (${x.mine} yours)` : ''}</span></span>
            <span class="tot">${money(x.total)}</span>
            <button class="a-btn a-btn--soft" data-use="${i}">Use</button></div>`).join('')}
          <div class="cmp-row"><span class="a-muted">App estimate (national averages)</span><span class="tot a-muted">${money(r.estimate)}</span><span></span></div>
        </div>
        ${bad.length ? `<p class="a-small a-muted">No prices from: ${bad.map((x) => `<b>${esc(x.label)}</b> (${esc(x.error)})`).join('; ')}</p>` : ''}
        <p class="a-small a-muted">Items a store didn't have are counted at the estimate, so check how many real prices each store had too.</p>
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
    ? `<span class="a-label">Your price book</span><div class="book-tags">${entries.map(([k, s]) => `<span class="book-tag">${esc(s.name)} · ${Object.keys(s.items).length} prices <button class="icon-btn icon-btn--sm icon-btn--clear" data-del-store="${esc(k)}" aria-label="Delete saved prices for ${esc(s.name)}">${icon('x')}</button></span>`).join('')}</div>`
    : '<span class="a-muted">No saved prices yet.</span>';
}
$('#book-summary').addEventListener('click', async (e) => {
  const k = e.target.closest('[data-del-store]')?.dataset.delStore;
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
  $('#receipt-lines').innerHTML = '<p class="a-small a-muted">Reading receipt…</p>';
  try {
    const r = await api('/api/receipt', { method: 'POST', body: f, headers: { 'Content-Type': f.type || 'image/jpeg' } });
    receiptLines = r.lines;
    renderReceipt();
  } catch (err) { $('#receipt-lines').innerHTML = `<p class="error">${esc(err.message)}</p>`; }
});

function renderReceipt() {
  if (!receiptLines.length) { $('#receipt-lines').innerHTML = '<p class="a-small a-muted">No priced items found. Try a flatter, brighter photo.</p>'; return; }
  const opts = ING_OPTIONS();
  $('#receipt-lines').innerHTML = `
    <div class="table-wrap"><table class="edit-table">
      <thead><tr><th>On receipt</th><th>Is this…</th><th>Package</th><th class="num">Price</th></tr></thead>
      <tbody>${receiptLines.map((l, i) => `<tr>
        <td class="a-small">${esc(l.text)}</td>
        <td><select data-r="${i}" data-f="suggestion"><option value="">— skip —</option>${opts.map(([id, ing]) => `<option value="${id}" ${id === l.suggestion ? 'selected' : ''}>${esc(ing.name)}</option>`).join('')}</select></td>
        <td><input data-r="${i}" data-f="label" placeholder="${esc(l.suggestion ? INGREDIENTS[l.suggestion].pkg.label : 'e.g. 16 oz')}" value="${esc(l.label || (l.grams ? sizeLabel(l.grams) : ''))}" style="width:90px"></td>
        <td class="num"><input data-r="${i}" data-f="price" type="number" step="0.01" min="0" value="${l.price}" class="g"></td></tr>`).join('')}</tbody>
    </table></div>
    <div class="actions"><button class="a-btn a-btn--primary" id="save-receipt">Save ${receiptLines.filter((l) => l.suggestion).length} prices</button>
      <span class="a-small a-muted">Check each match. Unmatched lines are skipped.</span></div>`;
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
  $('#receipt-lines').innerHTML = `<p class="a-small">Saved ${entries.length} prices for ${esc(store.name)}.</p>`;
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
  const toBuy = list.items.filter((i) => !state.have[i.key]).length;
  const pct = Math.min(100, (total / state.budget) * 100);
  const over = total > state.budget;
  const [dollars, cents] = total.toFixed(2).split('.');
  $('#grocery-hero').innerHTML = `
    <div class="a-card a-card--raised grocery-hero">
      <div class="top">
        <div class="a-stat">
          <span class="a-label">${list.storeName ? esc(list.storeName) : 'Estimated total'}</span>
          <span class="a-hero">$${Number(dollars).toLocaleString()}<span class="a-unit">.${cents}</span></span>
        </div>
        <div class="tools">
          <button class="icon-btn" id="copy-list" aria-label="Copy list">${icon('copy')}</button>
          <button class="icon-btn" id="print-list" aria-label="Print list">${icon('print')}</button>
        </div>
      </div>
      <div class="a-meter ${over ? 'over' : ''}" style="--v:${pct.toFixed(1)}" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${r0(pct)}" aria-label="Share of budget">
        <div class="a-meter__fill"></div>
        <div class="meter-text"><b>${r0((total / state.budget) * 100)}%</b>of your $${state.budget} budget${over ? `, ${money(total - state.budget)} over` : ''}</div>
      </div>
      <p class="a-small a-muted">${toBuy} items to buy · ${list.storeName ? `${list.liveCount || 0} store prices and ${list.mineCount || 0} of yours, out of ${list.items.length}` : 'Pick a store below for real prices'}${list.error ? ` · <span class="error">${esc(list.error)}</span>` : ''}</p>
    </div>`;
  $('#groceries').innerHTML = [...groups].map(([aisle, items]) => `
    <section class="aisle"><span class="a-label">${esc(aisle)}</span>
      ${items.map((it) => itemHtml(it)).join('')}
    </section>`).join('');
  $('#copy-list').onclick = copyList;
  $('#print-list').onclick = () => window.print();
  if (!orderPanel) orderPanel = mountOrder($('#order-root'), { state: () => state, api, toast, icon, isOwner: !!me?.isAdmin });
  else orderPanel.refresh();
}

function itemHtml(it) {
  const have = !!state.have[it.key];
  const p = it.product;
  return `
  <label class="item ${have ? 'have' : ''}">
    <input type="checkbox" data-have="${esc(it.key)}" ${have ? 'checked' : ''} aria-label="Already have ${esc(it.name)}">
    <div class="iname">${esc(it.name)} <small>need ${esc(it.amount)}</small></div>
    <div class="price"><span class="amt">${money(it.price)}<button class="edit" data-edit="${esc(it.key)}" aria-label="Enter the price you pay for ${esc(it.name)}">${icon('pencil')}</button></span></div>
    <div class="sub">
      <span class="src ${it.priceSource === 'live' ? 'live' : it.priceSource === 'mine' ? 'mine' : ''}">${{ live: 'store price', mine: 'your price' }[it.priceSource] || 'estimate'}</span>${p?.onSale ? ` <span class="src sale">sale, was ${money(p.regularPrice)}</span>` : ''} ·
      ${p ? `Buy ${p.soldBy === 'WEIGHT' ? esc(p.size) : `${it.packages} × ${esc(p.size || '')}`}: <a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.brand ? `${p.brand} · ` : '')}${esc(p.description)}</a>`
        : `Buy ${it.packages}${it.packageLabel ? ` × ${esc(it.packageLabel)}` : ''}`}
      ${it.pantry ? ' · pantry staple' : ''}
      ${it.note ? ` · <span title="${esc(it.note)}">${esc(it.priceSource === 'estimate' && it.note.length > 60 ? 'price is an estimate' : it.note)}</span>` : ''}
    </div>
    <div class="sub">For: ${esc(it.usedIn.slice(0, 4).join(', '))}${it.usedIn.length > 4 ? ` +${it.usedIn.length - 4} more` : ''}</div>
  </label>`;
}

$('#groceries').addEventListener('click', (e) => {
  const k = e.target.closest('[data-edit]')?.dataset.edit;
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
  $('#tt-progress').innerHTML = '<div class="a-card"><ul class="steps-live"><li class="running">Starting…</li></ul></div>';
  $$('#tt-go, #tt-text-go').forEach((b) => (b.disabled = true));
  try {
    const { id } = await promise;
    for (;;) {
      await new Promise((r) => setTimeout(r, 1200));
      const job = await api(`/api/tiktok/${id}`);
      $('#tt-progress').innerHTML = `<div class="a-card stack"><ul class="steps-live">${job.steps.map((s) => `<li class="${s.state}">${esc(s.text)}</li>`).join('')}</ul>
        ${job.error ? `<p class="error">${esc(job.error)}</p>` : ''}</div>`;
      if (job.status === 'done') { importedRecipe = job.recipe; renderImported(); break; }
      if (job.status === 'error') break;
    }
  } catch (e) {
    $('#tt-progress').innerHTML = `<div class="a-card"><p class="error">${esc(e.message)}</p></div>`;
  } finally {
    $$('#tt-go, #tt-text-go').forEach((b) => (b.disabled = false));
  }
}

function renderImported() {
  const r = importedRecipe;
  r.nutrition = recipeNutrition(r);
  const n = r.nutrition;
  $('#tt-result').innerHTML = `
    <div class="a-card a-card--raised stack">
      <span class="a-label">Your new recipe · check it, then save</span>
      <input id="tt-name" class="name-input" value="${esc(r.name)}" aria-label="Recipe name">
      ${r.description ? `<p class="a-muted">${esc(r.description)}</p>` : ''}
      <div class="a-chips wrap" id="tt-meals" role="group" aria-label="Meals it suits">${MEALS.map((m) => `<button type="button" class="a-chip" data-meal="${m}" aria-pressed="${r.meals.includes(m)}">${cap(m)}</button>`).join('')}</div>
      <span class="a-label">Per serving · the video makes ${r.servingsInVideo}</span>
      <div class="stat-row">
        <div class="a-stat"><span class="a-label">Kcal</span><span class="a-stat__value">${r0(n.kcal)}</span></div>
        <div class="a-stat"><span class="a-label">Protein</span><span class="a-stat__value">${r0(n.p)}<span class="a-unit">g</span></span></div>
        <div class="a-stat"><span class="a-label">Carbs</span><span class="a-stat__value">${r0(n.c)}<span class="a-unit">g</span></span></div>
        <div class="a-stat"><span class="a-label">Fat</span><span class="a-stat__value">${r0(n.f)}<span class="a-unit">g</span></span></div>
        <div class="a-stat"><span class="a-label">Cost</span><span class="a-stat__value">${money(n.cost)}</span></div>
      </div>
      <p class="a-small a-muted">Made with ${esc(r.engine || 'n/a')}, read from ${(r.sourcesUsed || []).join(', ') || 'n/a'}. Check the amounts and edit any grams before saving. Ingredients with a tick use the app's own nutrition and price data.</p>
      <div class="table-wrap"><table class="edit-table">
        <thead><tr><th>Ingredient</th><th>In video</th><th class="num">g / serving</th></tr></thead>
        <tbody>${r.ingredients.map((l, i) => `<tr>
          <td>${l.id ? `<span class="a-muted" title="Uses the app's nutrition and price data">${icon('check', 'tick')}</span> ` : ''}${esc(ingredientName(l))}</td>
          <td class="a-muted">${esc(l.quantity || '')}</td>
          <td class="num"><input class="g" type="number" min="0" step="1" value="${r0(l.g)}" data-i="${i}"></td></tr>`).join('')}</tbody>
      </table></div>
      <span class="a-title3">Method</span>
      <ol class="steps">${r.steps.map((s) => `<li><span>${esc(s)}</span></li>`).join('')}</ol>
      ${r.notes ? `<p class="note"><b>Notes.</b> ${esc(r.notes)}</p>` : ''}
      ${r.uncertainties?.length ? `<p class="note"><b>Had to estimate.</b> ${r.uncertainties.map(esc).join(' · ')}</p>` : ''}
      <div class="actions"><button class="a-btn a-btn--primary a-btn--big" id="tt-save">Save to my recipes</button>
        <span class="a-small a-muted">Saved recipes are used when you build your week, and you can pick them in any matching meal slot.</span></div>
    </div>`;
  $('#tt-meals').onclick = (e) => {
    const b = e.target.closest('[data-meal]');
    if (b) b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
  };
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
    r.meals = $$('#tt-meals [aria-pressed="true"]').map((b) => b.dataset.meal);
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
    <div class="modal-head"><div class="titles"><span class="a-label">Phone setup</span><h2>Use it on your phone</h2></div>${closeBtn()}</div>
    <div class="phone-box">
      <div>${info.qr}</div>
      <div>
        <p><strong>1. Open it.</strong> With your phone on the same Wi-Fi as this computer, scan the code with the camera, or type:</p>
        <p>${info.urls.map((u) => `<code>${esc(u)}</code>`).join('<br>')}</p>
        <p class="a-small a-muted">If one address doesn't load, try the next. On a Mac, click <b>Allow</b> if macOS asks whether “node” may accept incoming connections.${info.password ? '' : ' Set <code>APP_PASSWORD</code> in <code>.env</code> to keep others on your Wi-Fi out.'}</p>
      </div>
    </div>
    <span class="a-title3">2. Add it to your home screen</span>
    <ul class="steps-plain">
      <li><b>iPhone (Safari):</b> tap Share <span aria-hidden="true">⎙</span> → <b>Add to Home Screen</b>. It then opens full-screen like an app.</li>
      <li><b>Android (Chrome):</b> tap ⋮ → <b>Add to Home screen</b> (or <b>Install app</b>).</li>
    </ul>
    <span class="a-title3">3. Send TikToks straight to it</span>
    <ul class="steps-plain">
      <li><b>Android:</b> once it's installed over HTTPS (see “Away from home”), “Meals” appears in TikTok's <b>Share → More</b> menu.</li>
      ${me?.features?.shortcut ? '<li><b>iPhone:</b> <button type="button" class="a-btn a-btn--soft" id="sc-open">Set up the one-tap shortcut</button> Then in TikTok: <b>Share → Save video</b>, and in the pop-up <b>More → Meal Planner</b>.</li>' : ''}
      <li${me?.features?.shortcut ? ' hidden' : ''}><b>iPhone:</b> make a one-time Shortcut. In the Shortcuts app: <b>+</b> → <b>Add Action</b> → <b>URL</b> and enter <code>${esc(shareUrl)}</code>. Then add <b>Shortcut Input</b> right after it (tap the end of the URL → <b>Select Variable</b> → Shortcut Input). Add the action <b>Open URLs</b>. In the shortcut's settings (ⓘ) turn on <b>Show in Share Sheet</b> and name it “Add to Meals”. In TikTok: <b>Share → More → Add to Meals</b>.</li>
    </ul>
    <span class="a-title3">Away from home</span>
    <p class="a-small">The app runs on this computer, so your phone needs to reach it. On your home Wi-Fi it just works. To reach it from anywhere, privately and for free, install <a href="https://tailscale.com/download" target="_blank" rel="noopener">Tailscale</a> on this computer and your phone (same account). Then run <code>tailscale serve --bg ${location.port || 3000}</code> on this computer and open the <code>https://…ts.net</code> address it prints. Over HTTPS, the app also keeps working offline in the store and can use your location to find stores.</p>
    <p class="a-small a-muted">Keep this computer awake while you use it from your phone (for example, run <code>caffeinate -s npm start</code> on a Mac).</p>`;
  $('#sc-open')?.addEventListener('click', () => { $('#modal').close(); openShortcut({ api, toast }); });
  $('#modal').showModal();
}
$('#share-help').addEventListener('click', (e) => { e.preventDefault(); openPhone(); });

// ------------------------------------------------------------------ account

let sphere = null; // the mascot in the account button (sphere.js)
function renderAccountButton() {
  if (!me) return;
  const letter = (me.name || '?').trim()[0].toUpperCase();
  if (me.features?.sphere === false) { const a = $('#account .avatar'); if (a) a.textContent = letter; } // switched off on the dashboard
  else { sphere ||= mountSphere($('#account'), letter); sphere.setLetter(letter); }
  markChannel(me);
  const h = new Date().getHours();
  $('#greeting').textContent = `${h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'}, ${me.name.split(' ')[0]}`;
  $('#greeting').insertAdjacentHTML('beforeend', tableTag(me));
}

async function shareOrCopy(url, title) {
  if (navigator.share) { try { await navigator.share({ title, url }); return; } catch { /* cancelled: fall back to copy */ } }
  try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch { toast('Copy the link from the box'); }
}

async function openAccount() {
  $('#modal-body').innerHTML = `
    <div class="modal-head"><div class="titles"><span class="a-label">${me.isAdmin ? 'Owner' : 'Member'}${me.email ? ' · ' + esc(me.email) : ''}</span><h2>${esc(me.name)}</h2></div>${closeBtn()}</div>
    <div class="stat-row">
      <div class="a-stat"><span class="a-label">Imports left today</span><span class="a-stat__value">${me.importsLeft}</span></div>
      <div class="a-stat"><span class="a-label">Saved recipes</span><span class="a-stat__value">${recipes.filter((r) => /^(tt|rx)-/.test(r.id)).length}</span></div>
    </div>

    <div class="modal-section">
      <div><span class="a-title3">Invite a friend</span><p class="a-small a-muted">A link that lets one person make their own account, with their own plan, recipes and prices. It works for 14 days.</p></div>
      <div class="fields"><button class="a-btn a-btn--primary" id="mk-invite">Create invite link</button></div>
      <div id="invite-out"></div>
    </div>

    ${tableHtml(me, state.people.map((p) => p.name)) ? `<div class="modal-section" id="table-opts">${tableHtml(me, state.people.map((p) => p.name))}</div>` : ''}
    <div class="modal-section" id="signin-opts">${signInHtml(me)}</div>
    ${me.isAdmin ? `<div class="modal-section">${ownerLinksHtml(me)}</div>` : ''}

    <div class="modal-section">
      <div><span class="a-title3">Use on another device</span><p class="a-small a-muted">A one-time link that signs this account in on another phone or computer, good for 30 minutes.</p></div>
      <div class="fields"><button class="a-btn a-btn--soft" id="mk-signin">Create sign-in link</button> <button class="a-btn a-btn--ghost" id="phone-setup">${icon('phone')}Phone setup and TikTok sharing</button> <button class="a-btn a-btn--ghost" id="watch-tour">${icon('video')}Watch the tour</button></div>
      <div id="signin-out"></div>
    </div>

    <div class="modal-section">
      <span class="a-label">Your name</span>
      <div class="link-box"><input id="my-name" value="${esc(me.name)}" maxlength="60" aria-label="Your name"> <button class="a-btn a-btn--soft" id="save-name">Save</button></div>
    </div>

    <div class="modal-section">
      <label class="toggle-row"><span><span class="a-title3">Personalized offers</span><br><span class="a-small a-muted">Uses what you do in the app (budgets, stores, kinds of recipes), never your calorie or health targets. Turning it off deletes what was recorded.</span></span>
        <input type="checkbox" class="a-toggle" id="ads-consent" ${me.adsConsent ? 'checked' : ''}></label>
      <div class="fields"><a class="a-btn a-btn--ghost" href="/api/me/export" download>Download my data</a>
        <a class="a-btn a-btn--ghost" href="/privacy" target="_blank">Privacy details</a>
        ${me.isAdmin ? '' : '<button class="a-btn a-btn--ghost a-btn--danger" id="delete-me">Delete my account</button>'}</div>
    </div>

    ${me.isAdmin ? '<div class="modal-section"><span class="a-title3">Members</span><div id="members" class="a-small a-muted">Loading…</div></div>' : ''}

    <form method="post" action="/logout" class="modal-section"><button class="a-btn a-btn--ghost a-btn--danger">Sign out</button></form>`;
  $('#modal').showModal();

  const linkBox = (url, note) => `<div class="link-box"><input readonly value="${esc(url)}" onclick="this.select()" aria-label="Link"> <button class="a-btn a-btn--primary" data-share="${esc(url)}">Share</button></div><p class="a-small a-muted">${note}</p>`;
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
  $('#watch-tour').onclick = async () => { $('#modal').close(); if (!(await offerTour({ me, toast }))) toast('The tour video is not on this server yet.'); };
  bindSignIn($('#signin-opts'), { api, toast });
  bindTable($('#table-opts'), { api, toast, me, people: () => state.people.map((p) => p.name), share: shareOrCopy });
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
      $('#members').innerHTML = list.map((u) => `<div class="member">
        <span><strong style="color:var(--c-text)">${esc(u.name)}</strong>${u.email ? ' · ' + esc(u.email) : ''}${u.is_admin ? ' · owner' : ''}<br>joined ${new Date(u.created_at).toLocaleDateString()}${u.last_seen ? ' · last seen ' + new Date(u.last_seen).toLocaleDateString() : ''}</span>
        ${u.is_admin ? '' : `<button class="a-btn a-btn--ghost a-btn--danger" data-remove="${u.id}">Remove</button>`}</div>`).join('');
      $('#members').onclick = async (e) => {
        const b = e.target.closest('[data-remove]');
        if (!b || !confirm('Remove this member and all their data? This cannot be undone.')) return;
        await api(`/api/users/${b.dataset.remove}`, { method: 'DELETE' });
        b.closest('.member').remove();
        toast('Member removed');
      };
    } catch (e) { $('#members').textContent = e.message; }
  }
}
$('#account').addEventListener('click', openAccount);

// ------------------------------------------------------------------ layouts and colours
// Two separate choices from the Atlas bible, remembered on this device and applied instantly.
// Links: /?layout=<id>&colors=<id>

const LAYOUTS = [
  { id: 'pass', name: 'Kitchen Pass', from: 'Complete redesign',
    about: 'The whole app as a working kitchen: tickets on a rail, a mixing desk for targets, a till receipt for groceries, an index-card box and a recipe printer.' },
  { id: 'tracker', name: 'Tracker', from: 'Tracker home',
    about: 'One big light number with a segmented gauge, then rounded meal cards.' },
  { id: 'signal', name: 'Signal', from: 'Signal grid',
    about: 'Dense numbered tiles, dot-matrix numbers, a ring of dots and an LED budget bar.' },
  { id: 'panel', name: 'Panel', from: 'Instrument panel',
    about: 'A grainy sky with a low sun over flat panels. Serif headings and meals as a quiet list.' },
  { id: 'poster', name: 'Poster', from: 'Gallery list',
    about: 'Each day is a tall colour card with its name in giant poster type. Meals scroll sideways like a gallery.' },
  { id: 'console', name: 'Console', from: 'Control screen',
    about: 'A dark control card with a tick dial for the budget. Pick a day with the chips like rooms, and meals sit on raised tiles.' },
];
const COLOR_SCHEMES = [
  { id: 'almanac', name: 'Almanac', about: 'Paper and copper, or deep green and mustard in dark mode' },
  { id: 'lichen', name: 'Lichen', about: 'Graphite and acid lime, always dark' },
  { id: 'stroll', name: 'Stroll', about: 'Sand, teal and a coral sun, always light' },
  { id: 'cinnabar', name: 'Cinnabar', about: 'Red on clay paper, or ember red on oxblood in dark mode' },
];
const root = document.documentElement;
const layout = () => root.dataset.layout || 'tracker';
const colors = () => root.dataset.colors || 'almanac';

/** The week's budget gauge, drawn the way each layout's source screens do it. */
function weekGauge(el, value, max) {
  const ui = window.AtlasUI;
  if (!ui || !el) return;
  const l = layout();
  if (l === 'signal') ui.dotRing(el, { value, max, dots: 56, rings: 2 });
  else if (l === 'panel' || l === 'console') ui.dial(el, { value, min: 0, max, ticks: l === 'console' ? 61 : 49 });
  else ui.petals(el, { value, max, count: 11 });
}

const lookLink = (l = layout(), c = colors()) => `${location.origin}/?layout=${l}&colors=${c}`;

function applyLook(l, c) {
  if (l) root.dataset.layout = l;
  if (c) root.dataset.colors = c;
  try { localStorage.setItem('mp-layout', layout()); localStorage.setItem('mp-colors', colors()); } catch { /* private mode */ }
  if ((l || c) && me) saveLook(api, { layout: layout(), colors: colors() });
  window.MP_LOOK?.setPalette();
  let link = $('#layout-css');
  if (layout() === 'tracker') link?.remove();
  else {
    if (!link) { link = document.createElement('link'); link.rel = 'stylesheet'; link.id = 'layout-css'; document.head.append(link); }
    link.href = `/designs/${layout()}.css`;
  }
  if (l) dayFilter = layout() === 'console' ? 0 : 'all';
  renderBudget();
  renderPlan();
  if (state.list) renderList();
}

function openDesigns() {
  const draw = () => {
    $('#modal-body').innerHTML = `
    <div class="modal-head"><div class="titles"><span class="a-label">Design</span><h2>Pick a look</h2>
      <p class="a-small a-muted">Five layouts and four colour schemes from the Atlas bible. Any layout works with any colours. Your choice is saved to your account, so it follows you to every device.</p></div>${closeBtn()}</div>
    <div class="modal-section">
      <span class="a-title3">Colours</span>
      <div class="scheme-grid">${COLOR_SCHEMES.map((c) => `
        <button class="scheme" data-colors="${c.id}" aria-pressed="${c.id === colors()}">
          <span class="scheme-sw" data-palette="${window.MP_LOOK?.COLORS[c.id][0] || c.id}"><i class="b1"></i><i class="b2"></i><i class="b3"></i></span>
          ${window.MP_LOOK?.COLORS[c.id][1] !== window.MP_LOOK?.COLORS[c.id][0] ? `<span class="scheme-sw night" data-palette="${window.MP_LOOK.COLORS[c.id][1]}"><i class="b1"></i><i class="b2"></i><i class="b3"></i></span>` : ''}
          <span class="scheme-name">${esc(c.name)}</span><span class="sub">${esc(c.about)}</span>
        </button>`).join('')}</div>
    </div>
    <div class="modal-section">
      <span class="a-title3">Layout</span>
      <div class="opt-list">${LAYOUTS.map((l) => `
        <button class="opt" data-layout="${l.id}" aria-pressed="${l.id === layout()}"><span><strong>${esc(l.name)}</strong> <span class="a-label">· ${esc(l.from)}</span><span class="sub">${esc(l.about)}</span></span>
          <span class="pill ${l.id === layout() ? 'ok' : ''}">${l.id === layout() ? 'in use' : 'use'}</span></button>`).join('')}</div>
    </div>
    <div class="modal-section">
      <div class="link-box"><input readonly value="${esc(lookLink())}" onclick="this.select()" aria-label="Link to this look"> <button class="a-btn a-btn--primary" data-share="${esc(lookLink())}">${icon('copy')}Share</button></div>
      <p class="a-small a-muted">This link opens the app with this layout and these colours.</p>
    </div>`;
  };
  draw();
  $('#modal').showModal();
  $('#modal-body').onclick = (e) => {
    const l = e.target.closest('[data-layout]');
    const c = e.target.closest('[data-colors]');
    if (l?.dataset.layout === 'pass') { location.href = `/pass?colors=${colors()}`; return; }
    if (l || c) {
      const keep = $('#modal-body').scrollTop;
      applyLook(l?.dataset.layout, c?.dataset.colors);
      draw();
      $('#modal-body').scrollTop = keep;
      return;
    }
    const sh = e.target.closest('[data-share]');
    if (sh) shareOrCopy(sh.dataset.share, 'Meal Planner look');
  };
}
$('#design-btn').addEventListener('click', openDesigns);
// Camera: barcodes, meal photos, menus (camera.js), behind the "camera" switch.
$('#cam-btn').addEventListener('click', () => openCamera({ api, toast, me, state: () => state, save, people, onLogged: () => progressView?.refresh() }));

async function setConsent(ads) {
  try {
    await api('/api/consent', { method: 'POST', body: JSON.stringify({ ads }) });
    me.adsConsent = ads;
    toast(ads ? 'Personalized ads on. Thanks!' : 'Personalized ads off');
  } catch (e) { toast(e.message); }
}

// Terms (with the health disclaimer) once per version; the optional offers switch sits quietly underneath.
function askTerms() {
  $('#modal-body').innerHTML = termsHtml(me);
  const unlock = lockDialog($('#modal'));
  $('#modal').classList.add('locked');
  $('#modal').showModal();
  bindTerms($('#modal-body'), { api, toast, onDone: (ads) => {
    me.termsAccepted = true; me.adsConsent = ads;
    unlock(); $('#modal').classList.remove('locked'); $('#modal').close();
    welcomeOrTour();
  } });
}

let pendingWelcome = null;
let isNewMember = false;
/** New members get the tour (once); everyone else just gets any pending message. */
async function welcomeOrTour() {
  const msg = pendingWelcome; pendingWelcome = null;
  if (isNewMember && await offerTour({ me, toast, auto: true })) return;
  if (!isNewMember && await offerUpdate({ me, api, toast })) { if (msg) toast(msg); return; }
  if (msg) toast(msg);
}

// Links shared from TikTok (Android share sheet / iPhone Shortcut) arrive as /?import=…
function handleSharedLink() {
  const params = new URLSearchParams(location.search);
  if ((params.has('design') || params.has('layout') || params.has('colors')) && !params.has('import')) history.replaceState(null, '', '/' + location.hash);
  const shared = params.get('import');
  const job = params.get('job'); // an import already started (the iPhone shortcut's pickup page)
  const note = shortcutNote(params.get('shortcut')); // the iPhone shortcut opened the planner to explain something
  if (location.hash === '#import' || shared !== null || job || note) showTab('import');
  if (note) {
    history.replaceState(null, '', '/#import');
    $('#tt-progress').innerHTML = `<div class="a-card"><p class="error">${esc(note)}</p></div>`;
  } else if (job) {
    history.replaceState(null, '', '/#import');
    startImport(Promise.resolve({ id: job }));
  } else if (shared !== null) {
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
  $('#engine-status').innerHTML = `<span class="a-label">Engine</span><br><b>${esc(config.engine || 'Built-in parser')}</b> · on-screen text ${config.ocr ? 'on' : 'off (install Tesseract)'}. ${tips[config.engineName] || ''}`;
}

// ------------------------------------------------------------------ shared Table: pick up the others' changes
// Coming back to the app fetches the Table's plan; the newer copy wins (the same rule as start-up).
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || !sharedTable(me) || !state) return;
  let remote = null;
  try { remote = (await api('/api/state')).state; } catch { return; }
  if (!remote || (remote._savedAt || 0) <= (state._savedAt || 0)) return;
  state = withDefaults(remote);
  try { localStorage.setItem(localKey(), JSON.stringify(state)); } catch { /* private mode */ }
  await loadRecipes().then(renderRecipes).catch(() => {});
  renderHeadcount(); renderPeople(); renderBudget(); renderOptions(); renderStores();
  if (state.plan) { renderPlan(); if (state.list) renderList(); }
  toast('Updated with the latest from your Table');
});

// ------------------------------------------------------------------ boot

(async function init() {
  try {
    me = await api('/api/me');
  } catch (e) {
    toast('Could not reach the server: ' + e.message);
    return;
  }
  // The account's look wins over this device's (a new phone, the home-screen app, another browser).
  const look = syncLook(me, api);
  if (look?.layout === 'pass') { location.replace('/pass' + carrySearch() + location.hash); return; }
  if (look) applyLook(look.layout, look.colors);
  applyTable(me);
  $('#cam-btn').hidden = !me.features?.camera;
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
  if (new URLSearchParams(location.search).get('welcome')) {
    history.replaceState(null, '', '/');
    pendingWelcome = `Welcome, ${me.name}! Set your targets, then tap Build my week.`;
    isNewMember = true;
  }
  const back = returnMessage() || tableWelcome(me);
  if (back) { history.replaceState(null, '', '/'); pendingWelcome = pendingWelcome || back; }
  if (!me.termsAccepted) askTerms();
  else welcomeOrTour();
  if (location.hash === '#progress') showTab('progress');
  renderStores();
  renderEngine();
  handleSharedLink();
  if (state.plan) {
    $('#setup').open = false;
    $('#build').textContent = 'Rebuild my week';
    renderPlan();
    if (state.list) renderList();
  } else renderCta();
})();

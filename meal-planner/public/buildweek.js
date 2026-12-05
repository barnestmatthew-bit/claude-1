// "Build my week": the pop-up that opens from every build button (both layouts), the big call to build
// when there's no week yet or the week has run out, and the line that says how the new week came out.
//
//   weekDue(plan)                        'first' (no week yet) | 'next' (the week has run its course) | null
//   ctaHtml(due, { verb })               the big prompt card; its button has data-build-week
//   openBuildWeek({ ... })               the pop-up; calls onBuild() after saving the choices to state
//   fitLine(plan)                        "24 different meals · protein within 4%"
//
// Choices live in state.weekPrefs: { strict, variety, cooking, diet, include: [food], exclude: [food], recipes: [id] }.
//   difficultyHtml(recipe)               "Easy · 10 min hands-on · 25 min total"
// A food is an ingredient id or a plain word ("chicken"); lib/planner.js matches it (lineIs).
import { MEALS, recipeUses, dietAllows, macrosFromSplit, dayNutrition, COOKING, recipeSkill, recipeActive, recipeTotal } from '/lib/planner.js';
import { DIETS, DIET_LIST } from '/lib/diets/index.js';
import { CHEFS } from '/lib/chefs/index.js';
import { INGREDIENTS } from '/lib/ingredients.js';
import { proteinTopUps } from '/lib/protein.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const DAY = 86400e3;

export const DEFAULT_WEEK_PREFS = { strict: false, variety: 'balanced', include: [], exclude: [], recipes: [], diet: null, cooking: 'any' };
export const weekPrefs = (state) => (state.weekPrefs = { ...DEFAULT_WEEK_PREFS, ...(state.weekPrefs || {}) });

/** 'first' when there's no week yet; 'next' once the planned days have (nearly) all gone by. */
export function weekDue(plan, now = Date.now()) {
  if (!plan) return 'first';
  if (!plan.builtAt) return null;
  return now - plan.builtAt >= Math.max(3, plan.days.length - 1) * DAY ? 'next' : null;
}

export function fitLine(plan) {
  const f = plan?.fit;
  if (!f) return '';
  const p = Math.max(...f.people.map((x) => x.p));
  const meals = `${f.different} different meal${f.different === 1 ? '' : 's'}`;
  const line = p <= 15 ? `${meals} · protein within ${Math.max(1, Math.round(p))}%` : meals;
  return f.harder ? `${line} · ${f.harder} a bit beyond ${COOKING[plan.options?.cooking]?.label || 'your level'}` : line;
}

const SKILL = { 1: 'Easy', 2: 'Moderate', 3: 'Involved' };
/** A recipe's skill and time, for recipe cards. */
export function difficultyHtml(r) {
  if (!r) return '';
  const a = recipeActive(r), t = recipeTotal(r);
  return `<p class="bw-diff"><b>${SKILL[recipeSkill(r)]}</b> · ${a} min hands-on${t > a ? ` · ${t} min total` : ''}</p>`;
}

// Common foods offered as one-tap chips (only those some recipe actually uses are shown).
const QUICK = [
  ['Chicken', 'chicken'], ['Beef', 'beef'], ['Turkey', 'turkey'], ['Pork', 'pork'], ['Salmon', 'salmon'], ['Shrimp', 'shrimp'],
  ['White fish', 'tilapia'], ['Tuna', 'tuna'], ['Eggs', 'egg'], ['Tofu', 'tofu'], ['Beans', 'bean'], ['Lentils', 'lentil'],
  ['Greek yogurt', 'yogurt'], ['Cottage cheese', 'cottage cheese'], ['Rice', 'rice'], ['Pasta', 'pasta'], ['Potatoes', 'potato'],
  ['Oats', 'oat'], ['Avocado', 'avocado'], ['Spinach', 'spinach'], ['Broccoli', 'broccoli'], ['Peppers', 'pepper'], ['Mushrooms', 'mushroom'],
];
const foodLabel = (f) => QUICK.find(([, w]) => w === f)?.[0] || (INGREDIENTS[f]?.name.split(',')[0]) || cap(f);

const CSS = `
.bw-cta { display: grid; gap: 14px; padding: 22px; margin: 0 0 16px; border-radius: 28px; background: var(--c-surface, #FBFAF7); color: var(--c-text, #1C1A17);
  box-shadow: 0 1px 0 rgba(255,255,255,.6) inset, 0 18px 40px -18px rgba(0,0,0,.35); border: 1px solid var(--c-border, rgba(0,0,0,.08)); }
.bw-cta .bw-k { font: 600 11px/1 var(--font-mono, ui-monospace, monospace); letter-spacing: .12em; text-transform: uppercase; color: var(--c-muted, #655E55); }
.bw-cta h2 { margin: 0; font: 300 clamp(30px, 8vw, 44px)/1.05 var(--font-sans, -apple-system, system-ui, sans-serif); letter-spacing: -.02em; }
.bw-cta p { margin: 0; color: var(--c-muted, #655E55); font-size: 15px; line-height: 1.45; }
.bw-big { display: flex; align-items: center; justify-content: center; gap: 10px; width: 100%; min-height: 62px; border: 0; border-radius: 99px; cursor: pointer;
  background: var(--c-accent, #E8743B); color: var(--c-on-accent, #fff); font: 600 19px/1 var(--font-sans, -apple-system, system-ui, sans-serif);
  box-shadow: 0 10px 26px -10px var(--c-accent, #E8743B); transition: transform .12s ease; }
.bw-big:active { transform: scale(.98); }
.bw-big:disabled { opacity: .6; }
.bw-sheet { border: 0; padding: 0; border-radius: 28px; width: min(520px, calc(100vw - 20px)); max-height: calc(100dvh - 20px);
  background: var(--c-surface, #FBFAF7); color: var(--c-text, #1C1A17); box-shadow: 0 24px 60px rgba(0,0,0,.3); }
.bw-diff { margin: 4px 0 10px; font-size: 14px; color: var(--c-muted, #655E55); }
.bw-diff b { color: var(--c-text, #1C1A17); font-weight: 600; }
.bw-sheet::backdrop { background: rgba(0,0,0,.45); }
.bw-in { display: grid; grid-template-rows: auto 1fr auto; max-height: calc(100dvh - 20px); font: 15px/1.45 var(--font-sans, -apple-system, system-ui, sans-serif); }
.bw-head { display: flex; align-items: start; gap: 12px; padding: 20px 20px 10px; }
.bw-head div { flex: 1; } .bw-head b { display: block; font-size: 22px; margin-top: 6px; }
.bw-k { font: 600 11px/1 var(--font-mono, ui-monospace, monospace); letter-spacing: .12em; text-transform: uppercase; color: var(--c-muted, #655E55); }
.bw-x { border: 0; width: 36px; height: 36px; border-radius: 50%; background: var(--c-bg, #ECE7DF); color: inherit; font-size: 15px; cursor: pointer; }
.bw-body { overflow: auto; padding: 4px 20px 16px; display: grid; gap: 18px; overscroll-behavior: contain; }
.bw-sec { display: grid; gap: 8px; }
.bw-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.bw-seg { display: flex; padding: 4px; gap: 4px; border-radius: 99px; background: var(--c-bg, #ECE7DF); }
.bw-seg button { flex: 1; min-height: 40px; border: 0; border-radius: 99px; background: transparent; color: inherit; font: 500 14px/1.1 inherit; cursor: pointer; padding: 0 10px; }
.bw-seg button[aria-pressed="true"] { background: var(--c-surface, #fff); box-shadow: 0 1px 4px rgba(0,0,0,.15); font-weight: 650; }
.bw-chip { min-height: 38px; padding: 0 14px; border-radius: 99px; border: 1px solid var(--c-border, rgba(0,0,0,.12)); background: var(--c-surface, #fff);
  color: inherit; font: 500 14px/1 inherit; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; }
.bw-chip[aria-pressed="true"], .bw-chip[data-st="want"] { background: var(--c-inverse, #1E1C1A); color: var(--c-on-inverse, #fff); border-color: transparent; }
.bw-chip[data-st="skip"] { background: transparent; color: var(--c-muted, #655E55); text-decoration: line-through; border-style: dashed; }
.bw-hint { margin: 0; font-size: 13px; color: var(--c-muted, #655E55); }
.bw-who { display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-radius: 18px; background: var(--c-bg, #ECE7DF); font-size: 14px; }
.bw-who span { flex: 1; } .bw-link { border: 0; background: none; color: inherit; text-decoration: underline; font: inherit; cursor: pointer; padding: 0; }
.bw-step { display: inline-flex; align-items: center; gap: 4px; }
.bw-step button { width: 40px; height: 40px; border-radius: 50%; border: 1px solid var(--c-border, rgba(0,0,0,.12)); background: var(--c-surface, #fff); color: inherit; font-size: 18px; cursor: pointer; }
.bw-step output { min-width: 72px; text-align: center; font: 600 20px/1 var(--font-sans, inherit); font-variant-numeric: tabular-nums; }
.bw-search { width: 100%; min-height: 44px; border-radius: 14px; border: 1px solid var(--c-border, rgba(0,0,0,.15)); padding: 0 14px; font: inherit; background: var(--c-surface, #fff); color: inherit; box-sizing: border-box; }
.bw-results { display: grid; gap: 6px; }
.bw-res { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-radius: 14px; background: var(--c-bg, #ECE7DF); font-size: 14px; }
.bw-res span { flex: 1; } .bw-res small { color: var(--c-muted, #655E55); }
.bw-sug { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 8px; }
.bw-card { text-align: left; padding: 12px; border-radius: 16px; border: 1px solid var(--c-border, rgba(0,0,0,.1)); background: var(--c-surface, #fff); color: inherit; font: inherit; cursor: pointer; display: grid; gap: 4px; }
.bw-card b { font-size: 14px; line-height: 1.25; } .bw-card small { color: var(--c-muted, #655E55); font-size: 12px; }
.bw-card[aria-pressed="true"] { border-color: var(--c-accent, #E8743B); box-shadow: inset 0 0 0 1px var(--c-accent, #E8743B); }
.bw-more { font-size: 14px; } .bw-more summary { cursor: pointer; font-weight: 600; padding: 6px 0; } .bw-more ul { margin: 4px 0 8px; padding-left: 20px; display: grid; gap: 4px; }
.bw-tip { margin: 14px 0; padding: 14px 16px; border-radius: 18px; background: var(--c-bg, #ECE7DF); display: grid; gap: 6px; } .bw-tip p { margin: 0; }
.bw-notes { margin: 8px 0 0; padding: 10px 14px 10px 30px; border-radius: 14px; background: color-mix(in srgb, var(--c-warning, #E0A040) 14%, transparent); font-size: 13px; display: grid; gap: 4px; }
.bw-foot { padding: 12px 20px calc(16px + env(safe-area-inset-bottom)); border-top: 1px solid var(--c-border, rgba(0,0,0,.08)); display: grid; gap: 6px; }
.bw-foot .bw-hint { text-align: center; }
`;
const injectCss = () => { if (!document.getElementById('bw-css')) document.head.insertAdjacentHTML('beforeend', `<style id="bw-css">${CSS}</style>`); };

/** The big prompt: shown when there's no week yet, and again when it's time for the next one. */
export function ctaHtml(due, { verb = 'Build my week', icon = '' } = {}) {
  injectCss();
  if (!due) return '';
  const next = due === 'next';
  return `<section class="bw-cta" aria-label="${esc(verb)}">
    <span class="bw-k">${next ? 'New week' : 'Start here'}</span>
    <h2>${next ? 'Time to plan next week' : 'Let’s plan your week'}</h2>
    <p>${next ? 'This week’s meals have run their course. Build the next one: fresh meals, new groceries, same targets.' : 'Meals for everyone, sized to your targets and priced to your budget. Pick what you feel like, then build.'}</p>
    <button class="bw-big" data-build-week>${icon}${esc(next ? verb.replace(/my week|the week/i, 'next week') : verb)}</button>
  </section>`;
}

/**
 * The pop-up. Everything it changes is written to `state` (days, meals, vegetarian, budget, weekPrefs) and saved
 * before onBuild() runs.
 */
export function openBuildWeek({ state, recipes, people, save, onBuild, onTargets, budget = { min: 60, max: 400, step: 10 }, verb = 'Build my week', due = weekDue(state.plan) }) {
  injectCss();
  document.querySelector('.bw-sheet')?.remove();
  const wp = weekPrefs(state);
  if (due === 'next') { wp.recipes = []; wp.include = []; } // last week's picks were for last week
  const lastWeek = new Set(state.plan ? state.plan.days.flatMap((d) => Object.values(d.meals).map((s) => s.recipeId)) : []);
  const allowed = (r) => (!state.vegetarian || r.tags?.includes('vegetarian')) && dietAllows(DIETS[wp.diet], r) && !wp.exclude.some((f) => recipeUses(r, f)) && r.meals.some((m) => state.meals.includes(m));
  const quick = QUICK.filter(([, w]) => recipes.some((r) => recipeUses(r, w)));
  let query = '';

  // Suggestions: the member's own recipes first (they imported them for a reason), then meals they didn't have last week.
  const seed = Math.floor(Date.now() / (7 * DAY));
  const shuffle = (a) => a.map((r, i) => [r, Math.sin(seed * 9301 + i * 49297) % 1]).sort((x, y) => x[1] - y[1]).map(([r]) => r);
  const suggestions = () => {
    const mine = recipes.filter((r) => r.source && allowed(r) && !lastWeek.has(r.id));
    const fresh = shuffle(recipes.filter((r) => !r.source && allowed(r) && !lastWeek.has(r.id)));
    return [...mine.slice(0, 3), ...fresh].slice(0, 6);
  };

  const d = document.createElement('dialog');
  d.className = 'bw-sheet';
  d.setAttribute('aria-label', verb);
  const foodState = (f) => (wp.include.includes(f) ? 'want' : wp.exclude.includes(f) ? 'skip' : '');
  const chip = (f, label) => { const st = foodState(f); return `<button class="bw-chip" data-food="${esc(f)}" data-st="${st}" aria-label="${esc(label)}: ${st === 'want' ? 'wanted' : st === 'skip' ? 'skipped' : 'no preference'}">${st === 'want' ? '✓ ' : st === 'skip' ? '✕ ' : ''}${esc(label)}</button>`; };
  const extraFoods = () => [...wp.include, ...wp.exclude].filter((f) => !quick.some(([, w]) => w === f));

  const results = () => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return '';
    const rs = recipes.filter((r) => r.name.toLowerCase().includes(q) && allowed(r)).slice(0, 5);
    const fs = Object.entries(INGREDIENTS).filter(([, v]) => v.name.toLowerCase().includes(q)).slice(0, 4);
    if (!rs.length && !fs.length) return '<p class="bw-hint">Nothing matches. Try one word, like “salmon” or “rice”.</p>';
    return `<div class="bw-results">
      ${rs.map((r) => `<div class="bw-res"><span>${esc(r.name)} <small>· ${esc(r.meals.join(', '))}</small></span>
        <button class="bw-chip" data-pick="${esc(r.id)}" aria-pressed="${wp.recipes.includes(r.id)}">${wp.recipes.includes(r.id) ? '✓ Added' : '＋ Make it'}</button></div>`).join('')}
      ${fs.map(([id, v]) => `<div class="bw-res"><span>${esc(v.name.split(',')[0])} <small>· food</small></span>
        <button class="bw-chip" data-want="${esc(id)}" data-st="${wp.include.includes(id) ? 'want' : ''}">Want</button>
        <button class="bw-chip" data-skip="${esc(id)}" data-st="${wp.exclude.includes(id) ? 'skip' : ''}">Skip</button></div>`).join('')}
    </div>`;
  };

  const render = () => {
    const scroll = d.querySelector('.bw-body')?.scrollTop || 0;
    const picked = wp.recipes.map((id) => recipes.find((r) => r.id === id)).filter(Boolean);
    const ppl = people(); // fresh: the diet button can change everyone's macros
    d.innerHTML = `<div class="bw-in">
      <div class="bw-head"><div><span class="bw-k">${due === 'next' ? 'Next week' : state.plan ? 'This week' : 'Your first week'}</span><b>${esc(verb)}</b></div><button class="bw-x" aria-label="Close">✕</button></div>
      <div class="bw-body">
        <div class="bw-who"><span>${ppl.map((p) => `<b>${esc(p.name)}</b> ${Math.round(p.kcal).toLocaleString()} kcal · ${Math.round(p.p)} g protein`).join('<br>')}</span>
          ${onTargets ? '<button class="bw-link" data-targets>Change</button>' : ''}</div>

        <div class="bw-sec"><span class="bw-k">Budget for the week</span>
          <div class="bw-row"><div class="bw-step"><button data-budget="-1" aria-label="Lower the budget">−</button><output>$${state.budget}</output><button data-budget="1" aria-label="Raise the budget">+</button></div></div></div>

        <div class="bw-sec"><span class="bw-k">Days</span>
          <div class="bw-seg" role="group" aria-label="Days to plan">${[3, 4, 5, 7].map((n) => `<button data-days="${n}" aria-pressed="${state.days === n}">${n} days</button>`).join('')}</div></div>

        <div class="bw-sec"><span class="bw-k">Meals each day</span>
          <div class="bw-row">${MEALS.map((m) => `<button class="bw-chip" data-meal="${m}" aria-pressed="${state.meals.includes(m)}">${cap(m)}</button>`).join('')}
            <button class="bw-chip" data-veg aria-pressed="${!!state.vegetarian}">Vegetarian</button></div></div>

        <div class="bw-sec"><span class="bw-k">Diet</span>
          <div class="bw-row"><button class="bw-chip" data-diet="" aria-pressed="${!wp.diet}">No diet</button>${DIET_LIST.map((x) => `<button class="bw-chip" data-diet="${x.id}" aria-pressed="${wp.diet === x.id}">${esc(x.label)}</button>`).join('')}</div>
          ${dietHtml(DIETS[wp.diet], ppl)}</div>

        <div class="bw-sec"><span class="bw-k">Macros</span>
          <div class="bw-seg" role="group" aria-label="Macros">
            <button data-strict="0" aria-pressed="${!wp.strict}">Flexible</button><button data-strict="1" aria-pressed="${wp.strict}">Strict · fitness</button></div>
          <p class="bw-hint">${wp.strict ? 'Every day lands within a few percent of each person’s protein and calories. Can cost a little more and repeat a little more.' : 'Close to everyone’s targets across the week, with more room for variety and budget.'}</p></div>

        <div class="bw-sec"><span class="bw-k">Cooking</span>
          <div class="bw-seg" role="group" aria-label="Cooking difficulty">
            ${Object.entries(COOKING).map(([k, c]) => `<button data-cooking="${k}" aria-pressed="${wp.cooking === k}">${c.label}</button>`).join('')}</div>
          <p class="bw-hint">${{ easy: 'Simple recipes with about 15 minutes hands-on and done in half an hour. Make-ahead batches count as easy.', moderate: 'Some knife work or technique, up to 30 minutes hands-on.', any: 'Any skill and any time, slow roasts and weekend projects included.' }[wp.cooking]}</p></div>

        <div class="bw-sec"><span class="bw-k">Variety</span>
          <div class="bw-seg" role="group" aria-label="Variety">
            <button data-variety="budget" aria-pressed="${wp.variety === 'budget'}">Save money</button><button data-variety="balanced" aria-pressed="${wp.variety === 'balanced'}">Balanced</button><button data-variety="max" aria-pressed="${wp.variety === 'max'}">Mix it up</button></div>
          <p class="bw-hint">${{ budget: 'Reuses ingredients across meals to stretch the budget.', balanced: 'Different meals most days, sharing a few ingredients to save money.', max: 'As many different meals and proteins as the budget allows.' }[wp.variety]}</p></div>

        <div class="bw-sec"><span class="bw-k">Foods this week</span>
          <p class="bw-hint">Tap once to work it in, twice to skip it.</p>
          <div class="bw-row">${quick.map(([label, w]) => chip(w, label)).join('')}${extraFoods().map((f) => chip(f, foodLabel(f))).join('')}</div></div>

        <div class="bw-sec"><span class="bw-k">Make these this week</span>
          ${picked.length ? `<div class="bw-row">${picked.map((r) => `<button class="bw-chip" data-pick="${esc(r.id)}" aria-pressed="true">✓ ${esc(r.name)} ✕</button>`).join('')}</div>` : ''}
          <input class="bw-search" type="search" placeholder="Find a recipe or food" value="${esc(query)}" aria-label="Find a recipe or food">
          <div data-results>${results()}</div>
          <span class="bw-k" style="margin-top:6px">Suggested for you</span>
          <div class="bw-sug">${suggestions().map((r) => `<button class="bw-card" data-pick="${esc(r.id)}" aria-pressed="${wp.recipes.includes(r.id)}">
            <b>${esc(r.name)}</b><small>${r.source ? 'Yours · ' : ''}${esc(r.meals.join(', '))}</small></button>`).join('')}</div>
        </div>
      </div>
      <div class="bw-foot">
        <button class="bw-big" data-go>${esc(verb)}</button>
        ${state.plan && due !== 'next' ? '<p class="bw-hint">Meals you changed by hand stay put.</p>' : ''}
      </div>
    </div>`;
    d.querySelector('.bw-body').scrollTop = scroll;
  };

  let toastMsg = '';
  const toggle = (arr, v) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const close = () => { d.close(); d.remove(); };
  d.addEventListener('click', (e) => {
    if (e.target === d) return close();
    const b = e.target.closest('button');
    if (!b) return;
    if (b.classList.contains('bw-x')) return close();
    if (b.dataset.targets !== undefined) { close(); return onTargets(); }
    if (b.dataset.budget) state.budget = Math.min(budget.max, Math.max(budget.min, Math.round((state.budget + +b.dataset.budget * budget.step) / budget.step) * budget.step));
    else if (b.dataset.days) state.days = +b.dataset.days;
    else if (b.dataset.meal) { state.meals = MEALS.filter((m) => (m === b.dataset.meal) !== state.meals.includes(m)); if (!state.meals.length) state.meals = ['dinner']; }
    else if (b.dataset.veg !== undefined) state.vegetarian = !state.vegetarian;
    else if (b.dataset.strict) wp.strict = b.dataset.strict === '1';
    else if (b.dataset.diet !== undefined) wp.diet = b.dataset.diet || null;
    else if (b.dataset.dietMacros !== undefined) { applyDietMacros(state, DIETS[wp.diet]); toastMsg = `Everyone’s macros now follow ${DIETS[wp.diet].label}.`; }
    else if (b.dataset.variety) wp.variety = b.dataset.variety;
    else if (b.dataset.cooking) wp.cooking = b.dataset.cooking;
    else if (b.dataset.food) { // nothing → want → skip → nothing
      const f = b.dataset.food, st = foodState(f);
      wp.include = wp.include.filter((x) => x !== f); wp.exclude = wp.exclude.filter((x) => x !== f);
      if (st === '') wp.include.push(f); else if (st === 'want') wp.exclude.push(f);
    } else if (b.dataset.want) { wp.include = toggle(wp.include, b.dataset.want); wp.exclude = wp.exclude.filter((x) => x !== b.dataset.want); }
    else if (b.dataset.skip) { wp.exclude = toggle(wp.exclude, b.dataset.skip); wp.include = wp.include.filter((x) => x !== b.dataset.skip); }
    else if (b.dataset.pick) wp.recipes = toggle(wp.recipes, b.dataset.pick);
    else if (b.dataset.go !== undefined) {
      // A skipped food wins over a picked recipe that uses it.
      wp.recipes = wp.recipes.filter((id) => { const r = recipes.find((x) => x.id === id); return r && !wp.exclude.some((f) => recipeUses(r, f)); });
      save(); close(); return onBuild();
    } else return;
    save(); render();
    if (toastMsg) { d.querySelector('[data-diet-note]')?.replaceChildren(toastMsg); toastMsg = ''; }
  });
  d.addEventListener('input', (e) => {
    if (!e.target.matches('.bw-search')) return;
    query = e.target.value;
    d.querySelector('[data-results]').innerHTML = results();
  });
  render();
  document.body.append(d);
  d.showModal();
  d.querySelector('.bw-big[data-go]').focus();
}

/** What the planner gets from the member's choices. `plan` is the week being replaced (used less next time). */
export function planPrefs(state) {
  const wp = weekPrefs(state);
  const recent = state.plan ? state.plan.days.flatMap((d) => Object.values(d.meals).map((s) => s.recipeId)).filter(Boolean) : [];
  return { vegetarian: !!state.vegetarian, diet: wp.diet || null, strict: wp.strict, variety: wp.variety, cooking: wp.cooking, include: wp.include, exclude: wp.exclude, recipes: wp.recipes, recent };
}

/** The chosen diet in the pop-up: what it is, its macros (one tap to use them), and what to know. */
function dietHtml(D, ppl) {
  if (!D) return '<p class="bw-hint">Pick one to plan only meals that fit it.</p>';
  const m = D.macros.default;
  const using = ppl.every((p) => Math.abs((p.p * 400) / p.kcal - m.p) < 3 && Math.abs((p.f * 900) / p.kcal - m.f) < 3);
  return `<p class="bw-hint">${esc(D.blurb)}</p>
    <div class="bw-row">${using ? `<span class="bw-hint">Your macros follow ${esc(D.label)}: protein ${m.p}% · carbs ${m.c}% · fat ${m.f}%.</span>`
      : `<button class="bw-chip" data-diet-macros>Use ${esc(D.label)} macros: P ${m.p}% · C ${m.c}% · F ${m.f}%</button>`}<span class="bw-hint" data-diet-note></span></div>
    <details class="bw-more"><summary>What to know</summary>
      <ul>${D.guidance.map((g) => `<li>${esc(g)}</li>`).join('')}</ul>
      ${D.cautions?.length ? `<p class="bw-hint"><b>Check with a doctor first if:</b></p><ul>${D.cautions.map((g) => `<li>${esc(g)}</li>`).join('')}</ul>` : ''}
      <p class="bw-hint">Written by the planner’s ${esc(D.name || D.label + ' specialist')} (AI), from ${D.sources.length} sources.</p>
    </details>`;
}

/** Set everyone's macro split to the diet's default, keeping their calories. */
export function applyDietMacros(state, D) {
  if (!D) return;
  const m = D.macros.default;
  for (const p of state.people) Object.assign(p, macrosFromSplit(p.kcal, m.p, m.c, m.f), { preset: null });
}

/** The chef's tip (and who they are) for a recipe card; '' for recipes without a chef. */
export function chefTipHtml(r) {
  const C = r?.chef && CHEFS[r.chef];
  if (!C) return '';
  injectCss();
  const tip = C.tips?.[r.id];
  return `<div class="bw-tip"><span class="bw-k">${esc(C.name)} (AI)</span>${tip ? `<p><b>Tip.</b> ${esc(tip)}</p>` : ''}<p class="bw-hint">${esc(C.blurb)}</p></div>`;
}

/** Nutrition notes for one planned day ("Low on fiber…"), merged across people; '' when the day is fine. */
export function dayNotesHtml(day, recipesById, ppl, split, dietId) {
  injectCss();
  const per = dayNutrition(day, recipesById, ppl, split, dietId);
  const notes = [];
  per.forEach((x, i) => x.notes.forEach((n) => { const e = notes.find((o) => o.text === n); if (e) e.who.push(ppl[i].name); else notes.push({ text: n, who: [ppl[i].name] }); }));
  const D = DIETS[dietId];
  // Short on protein (by 12 g or more): name a few quick, diet-friendly top-ups.
  const gaps = per.map((x, i) => ({ who: ppl[i].name, gap: (ppl[i].p || 0) - x.stats.p })).filter((g) => g.gap >= 12);
  if (gaps.length) {
    const ups = proteinTopUps(Math.max(...gaps.map((g) => g.gap)), D || null);
    const who = ppl.length > 1 && gaps.length < ppl.length ? `<b>${gaps.map((g) => esc(g.who)).join(', ')}:</b> ` : '';
    if (ups.length) notes.push({ html: `${who}Protein top-up ideas: ${ups.map((u) => `${esc(u.label)} (+${Math.round(u.proteinG)} g)`).join(', ')}.` });
  }
  if (!notes.length) return '';
  const carbs = D?.perDay?.netCarbsMaxG ? `<li>Net carbs: ${per.map((x, i) => `${esc(ppl[i].name)} ${Math.round(x.netCarbs)} g`).join(', ')} (${esc(D.label)} aims for ${D.perDay.netCarbsMaxG} g or less).</li>` : '';
  return `<ul class="bw-notes">${notes.slice(0, 4).map((n) => n.html ? `<li>${n.html}</li>` : `<li>${ppl.length > 1 && n.who.length < ppl.length ? `<b>${n.who.map(esc).join(', ')}:</b> ` : ''}${esc(n.text)}</li>`).join('')}${carbs}</ul>`;
}

export const dietLabel = (id) => DIETS[id]?.label || '';
export { DIET_LIST };

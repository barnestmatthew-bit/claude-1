// Owner dashboard: app usage, ad data (opted-in members only) and groceries.
// Aggregates only; nobody's meals, weight or spending is shown on its own.
// The Experimental tab switches new features Off, on for the owner only ("Just me"), or on for Everyone (server/features.js).

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => '$' + Math.round(n ?? 0).toLocaleString();
const shortWeek = (w) => { const [y, m, d] = w.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); };
const ago = (t) => {
  if (!t) return 'never';
  const m = (Date.now() - t) / 60e3;
  return m < 60 ? 'just now' : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};
const KIND = {
  update_approved: 'Approved a what\'s new video', update_withdrawn: 'Stopped a what\'s new video',
  sign_in: 'Signed in', signup: 'Joined', plan_built: 'Built a plan', list_built: 'Built a grocery list', list_priced: 'Priced a list at a store',
  stores_compared: 'Compared stores', tiktok_import: 'Imported a TikTok', remix_create: 'Asked the AI chef', recipe_saved: 'Saved a recipe',
  receipt_saved: 'Scanned a receipt', price_saved: 'Typed a price', meal_logged: 'Logged a meal', weight_logged: 'Logged weight',
  spend_logged: 'Logged spending', table_invite: 'Invited someone to their Table', barcode_scanned: 'Scanned a barcode', meal_photo: 'Logged a meal from a photo', menu_scanned: 'Got menu picks', table_joined: 'Joined a Table', table_left: 'Left a Table', table_removed: 'Removed someone from their Table',
  feature_off: 'Turned a feature off', feature_owner: 'Turned a feature on for themselves', feature_all: 'Turned a feature on for everyone', terms_accepted: 'Accepted terms', order_terms_accepted: 'Accepted ordering terms', fill_foodlion: 'Filled a Food Lion cart', fill_aldi: 'Filled an Aldi cart', 'fill_costco-sameday': 'Filled a Costco cart', email_added: 'Added an email', google_linked: 'Connected Google', setup_saved: 'Changed setup',
};
const EVENT = { plan_built: 'Plans built', store_used: 'Stores used', recipe_saved: 'Recipes saved', tiktok_import: 'TikTok imports', remix_create: 'AI chef requests' };

let weeks = 12;

async function load() {
  const res = await fetch(`/api/admin/stats?weeks=${weeks}`);
  if (res.status === 401) { location.href = '/login'; return; }
  if (res.status === 403) { $('#db').innerHTML = '<p class="db-loading">Only the app owner can see this page.</p>'; return; }
  const data = await res.json();
  if (tab === 'overview') draw(data); // the tab may have changed while this loaded
}

function draw(s) {
  const u = s.usage, a = s.ads, g = s.groceries, e = s.eating;
  const kinds = Object.entries(u.byKind).filter(([k]) => k !== 'sign_in').sort((x, y) => y[1] - x[1]);
  const thisWeek = u.weeklyActive[u.weeklyActive.length - 1]?.n || 0;
  const tracked = g.weeks.filter((w) => w.members);
  $('#db').innerHTML = `
    <section class="db-hero pg-card">
      <div class="a-stat"><span class="a-label">Active this week</span><span class="a-hero">${thisWeek}<span class="a-unit">of ${u.members} members</span></span></div>
      <div class="db-tiles">
        ${tile('Active, last 7 days', u.active7)}${tile('Active, last 30 days', u.active30)}
        ${tile('Plans built', u.byKind.plan_built || 0)}${tile('TikTok imports', u.byKind.tiktok_import || 0)}
      </div>
    </section>

    <h2 class="db-h">App usage</h2>
    <div class="db-grid">
      ${card('People active each week', 'Members who did anything that week', columns(u.weeklyActive.map((w) => ({ label: shortWeek(w.week), value: w.n, title: `Week of ${shortWeek(w.week)}: ${w.n} active` }))), u.weeklyActive.map((w) => [shortWeek(w.week), w.n]))}
      ${card('New members each week', `${u.signups.reduce((t, w) => t + w.n, 0)} in ${weeks} weeks`, columns(u.signups.map((w) => ({ label: shortWeek(w.week), value: w.n, title: `Week of ${shortWeek(w.week)}: ${w.n} joined` }))), u.signups.map((w) => [shortWeek(w.week), w.n]))}
      ${card('What people do', `Last ${weeks} weeks, not counting sign-ins`, kinds.length ? hbars(kinds.map(([k, n]) => ({ label: KIND[k] || k, n }))) : empty('No activity yet.'), kinds.map(([k, n]) => [KIND[k] || k, n]))}
    </div>
    <div class="pg-card db-table">
      <div class="pg-title"><span class="a-title3">Members</span><span class="a-label">${u.members} total</span></div>
      <div class="db-scroll"><table><thead><tr><th>Name</th><th>Joined</th><th>Last active</th><th>Actions</th><th>Signs in with</th><th>Terms</th></tr></thead>
        <tbody>${u.people.map((p) => `<tr><td>${esc(p.name)}${p.owner ? ' <span class="db-tag">owner</span>' : ''}</td><td>${new Date(p.joined).toLocaleDateString()}</td><td>${ago(p.lastSeen)}</td><td class="num">${p.actions}</td><td>${esc(p.signIn)}</td><td>${p.terms ? 'Accepted' : 'Not yet'}</td></tr>`).join('')}</tbody></table></div>
    </div>

    <h2 class="db-h">Ad data <span class="db-sub">only from members who turned on personalized offers</span></h2>
    <div class="db-tiles wide">${tile('Turned on', a.optedIn)}${tile('Said no', a.declined)}${tile('Not asked yet', a.notAsked)}${tile('Events recorded', a.events)}</div>
    <div class="db-grid">
      ${card('What was recorded', 'Events by type', a.byType.length ? hbars(a.byType.map((x) => ({ label: EVENT[x.k] || x.k, n: x.n }))) : empty('Nothing yet. Events only come from members who turn on offers.'), a.byType.map((x) => [EVENT[x.k] || x.k, x.n]))}
      ${card('Store chains', 'Where opted-in members price their lists', a.chains.length ? hbars(a.chains.map((x) => ({ label: cap(x.k), n: x.n }))) : empty('No store data yet.'), a.chains.map((x) => [x.k, x.n]))}
      ${card('Budgets', 'Weekly budget per person', a.budgets.length ? hbars(a.budgets.map((x) => ({ label: x.k, n: x.n }))) : empty('No plans from opted-in members yet.'), a.budgets.map((x) => [x.k, x.n]))}
      ${card('Recipes saved', 'By meal and by tag', a.mealsSaved.length || a.tags.length ? hbars([...a.mealsSaved.map((x) => ({ label: cap(x.k), n: x.n })), ...a.tags.slice(0, 5).map((x) => ({ label: '#' + x.k, n: x.n }))]) : empty('No saved recipes yet.'), [...a.mealsSaved, ...a.tags].map((x) => [x.k, x.n]))}
      ${a.creators.length ? card('Creators imported from', 'TikTok accounts', hbars(a.creators.map((x) => ({ label: x.k, n: x.n }))), a.creators.map((x) => [x.k, x.n])) : ''}
    </div>

    <h2 class="db-h">Groceries and spending</h2>
    <div class="db-tiles wide">${tile('Members tracking spending', g.membersTracking)}${tile('Price changes seen', g.priceChanges)}${tile('Spent, all members', money(tracked.reduce((t, w) => t + w.spent, 0)))}${tile('Avg per member-week', tracked.length ? money(tracked.reduce((t, w) => t + w.spent, 0) / tracked.reduce((t, w) => t + w.members, 0)) : '—')}</div>
    <div class="db-grid">
      ${card('Spent per member each week', 'Average of members who logged it · line is their average budget', tracked.length ? columns(g.weeks.map((w) => ({ label: shortWeek(w.week), value: w.members ? w.spent / w.members : null, title: w.members ? `Week of ${shortWeek(w.week)}: ${money(w.spent / w.members)} avg, ${w.members} members` : `Week of ${shortWeek(w.week)}: none logged` })), tracked.reduce((t, w) => t + w.budget, 0) / tracked.reduce((t, w) => t + w.members, 0), '$') : empty('No one has logged spending yet.'), g.weeks.map((w) => [shortWeek(w.week), w.members ? money(w.spent / w.members) : '—', w.members]))}
      ${card('Stores people shop at', 'From logged spending', g.stores.length ? hbars(g.stores.map((x) => ({ label: x.k, n: x.n }))) : empty('No stores logged yet.'), g.stores.map((x) => [x.k, x.n]))}
    </div>

    <h2 class="db-h">Tracking what people eat <span class="db-sub">counts only; meals and weights stay private to each member</span></h2>
    <div class="db-tiles wide">${tile('Members logging meals', e.membersLogging)}${tile('Meals logged', e.mealsLogged)}${tile('Members logging weight', e.membersWeighing)}</div>
    <p class="db-foot">Updated ${new Date(s.generatedAt).toLocaleString()}.</p>`;
}

const cap = (s) => String(s || '').replace(/^./, (c) => c.toUpperCase());
const tile = (label, value) => `<div class="a-stat db-tile"><span class="a-label">${esc(label)}</span><span class="a-stat__value">${esc(value)}</span></div>`;
const empty = (msg) => `<p class="pg-empty">${esc(msg)}</p>`;
function card(title, sub, chart, rows) {
  return `<figure class="pg-card db-card"><figcaption class="pg-title"><span class="a-title3">${esc(title)}</span></figcaption><p class="pg-note">${esc(sub)}</p>${chart}
    ${rows && rows.length ? `<details class="pg-table"><summary>Show as a table</summary><table><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></details>` : ''}</figure>`;
}

/** Columns from a baseline, 4px rounded tops, ≤24px wide; optional reference line. */
function columns(points, ref, kind) {
  const W = 360, H = 150, padL = 34, padB = 22, padT = 12;
  const max = Math.max(ref || 0, ...points.map((p) => p.value || 0), 1) * 1.1;
  const p10 = 10 ** Math.floor(Math.log10(max)); let nice = Math.ceil(max / p10 / 0.5) * 0.5 * p10;
  if (kind !== '$') nice = Math.max(2, Math.ceil(nice / 2) * 2); // counts: whole-number ticks
  const y = (v) => padT + (H - padT - padB) * (1 - v / nice);
  const band = (W - padL) / points.length; const bw = Math.min(24, band * 0.62);
  const fmt = (v) => (kind === '$' ? '$' + Math.round(v) : Number.isInteger(v) ? v : v.toFixed(1));
  const every = Math.ceil(points.length / 6);
  return `<svg class="pg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(points.map((p) => p.title).join('; '))}">
    ${[0, nice / 2, nice].map((t) => `<line x1="${padL}" x2="${W}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${padL - 6}" y="${y(t) + 3.5}" class="tick" text-anchor="end">${fmt(t)}</text>`).join('')}
    ${points.map((p, i) => {
      const x = padL + band * i + (band - bw) / 2;
      const lab = (points.length - 1 - i) % every === 0 ? `<text x="${x + bw / 2}" y="${H - 6}" class="tick" text-anchor="middle">${esc(p.label)}</text>` : '';
      if (!p.value) return `<g><title>${esc(p.title)}</title>${lab}</g>`;
      const top = y(p.value), h = Math.max(1, y(0) - top), r = Math.min(4, h, bw / 2);
      return `<g class="bar"><title>${esc(p.title)}</title><rect x="${x - 4}" y="${padT}" width="${bw + 8}" height="${H - padT - padB}" class="hit"/>
        <path d="M${x},${y(0)} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${y(0)} Z" class="col"/>${lab}</g>`;
    }).join('')}
    ${ref ? `<line x1="${padL}" x2="${W}" y1="${y(ref)}" y2="${y(ref)}" class="ref"/><text x="${W}" y="${y(ref) - 4}" class="tick ref-t" text-anchor="end">budget ${fmt(ref)}</text>` : ''}
  </svg>`;
}

/** Horizontal bars with the value at the tip; labels in text colour, the bar carries the colour. */
function hbars(items) {
  const max = Math.max(...items.map((i) => i.n), 1);
  return `<ul class="db-hbars">${items.map((i) => `<li title="${esc(i.label)}: ${i.n}"><span class="db-hl">${esc(i.label)}</span>
    <span class="db-track"><span class="db-fill" style="width:${Math.max(2, (i.n / max) * 100).toFixed(1)}%"></span><b class="num">${i.n}</b></span></li>`).join('')}</ul>`;
}

// ---- Experimental: feature switches and the staging copy
const MODE_LABEL = { off: 'Off', owner: 'Just me', all: 'Everyone' };
const MODE_NOTE = { off: 'Hidden from everyone.', owner: 'Only you see it. Try it in the app.', all: 'Every member sees it.' };
let tab = location.hash === '#experimental' ? 'experimental' : 'overview';

async function loadExperimental() {
  const res = await fetch('/api/admin/features');
  if (res.status === 401) { location.href = '/login'; return; }
  if (res.status === 403) { $('#db').innerHTML = '<p class="db-loading">Only the app owner can see this page.</p>'; return; }
  const x = await res.json();
  x.updates = (await (await fetch('/api/admin/updates')).json().catch(() => ({}))).updates || [];
  drawExperimental(x);
}

function drawExperimental(x) {
  const staging = x.channel === 'staging';
  $('#db').innerHTML = `
    <section class="pg-card db-stage">
      <div><span class="a-label">${staging ? 'You are on the staging copy' : 'You are on the live app'}</span>
        <h2 class="a-title3">${staging ? 'Test here before it goes live' : 'Test new pages before you push'}</h2>
        <p class="pg-note">${staging
          ? 'This copy has the newest work and its own accounts and data, so nothing here touches members. When it looks right, ask Claude to ship it to the live app.'
          : 'New work lands on the staging copy first: same app, separate data. Open it to try what is coming, then ask Claude to ship it. Below, switch features that are already live on for just you before everyone sees them.'}</p></div>
      <div class="db-actions">
        <a class="db-btn db-btn--go" href="${esc(staging ? x.liveUrl : x.stagingUrl)}" target="_blank" rel="noopener">${staging ? 'Open the live app' : 'Open the staging copy'}</a>
      </div>
    </section>
    <h2 class="db-h">Features <span class="db-sub">Just me: only your account sees it, so you can try it in the real app first</span></h2>
    <div class="db-grid">${x.features.map((f) => `
      <article class="pg-card db-card db-flag" data-id="${esc(f.id)}">
        <div class="pg-title"><span class="a-title3">${esc(f.label)}</span><span class="db-tag${f.mode === 'off' ? '' : ' on'}">${esc(MODE_LABEL[f.mode])}</span></div>
        <p class="pg-note">${esc(f.about)}</p>
        <div class="db-range db-modes" role="group" aria-label="Who sees ${esc(f.label)}">${x.modes.map((m) => `<button data-mode="${m}" aria-pressed="${m === f.mode}">${MODE_LABEL[m]}</button>`).join('')}</div>
        <div class="db-flag-foot"><small>${esc(MODE_NOTE[f.mode])}</small>${f.mode !== 'off' ? `<a class="db-btn" href="${esc(f.try)}" target="_blank" rel="noopener">Try it</a>` : ''}</div>
      </article>`).join('')}</div>
    <p class="db-foot">New features start as Just me. Members see a feature only when it is set to Everyone.</p>
    ${x.updates.length ? `<h2 class="db-h">What's new videos <span class="db-sub">Shown once, at their next visit, to members who joined before you approve it. Newer members get it in the tour.</span></h2>
    <div class="db-grid">${x.updates.map((u) => `
      <article class="pg-card db-card db-update" data-id="${esc(u.id)}">
        <div class="pg-title"><span class="a-title3">${esc(u.title)}</span><span class="db-tag${u.approvedAt ? ' on' : ''}">${u.approvedAt ? 'Showing' : 'Waiting for you'}</span></div>
        <p class="pg-note">${esc(u.about)}</p>
        ${u.ready ? `<video class="db-video" src="${esc(u.src)}" controls playsinline preload="metadata"></video>` : '<p class="pg-note"><b>The video file is not on this server yet.</b></p>'}
        <div class="db-flag-foot"><small>${u.approvedAt
          ? `Approved ${new Date(u.approvedAt).toLocaleDateString()}. Seen by ${u.seen} of ${u.members} earlier members.${u.introReady ? ' New members get the updated tour.' : ''}`
          : `${u.members} members would see it.${u.introReady ? ' Approving also switches new members to the updated tour.' : ''}`}</small>
          ${u.ready ? `<button class="db-btn${u.approvedAt ? '' : ' db-btn--go'}" data-approve="${u.approvedAt ? '0' : '1'}">${u.approvedAt ? 'Stop showing' : 'Approve and show'}</button>` : ''}</div>
      </article>`).join('')}</div>` : ''}`;
}

$('#db').addEventListener('click', async (e) => {
  const a = e.target.closest('.db-update [data-approve]');
  if (a) {
    const on = a.dataset.approve === '1';
    if (on && !confirm('Show this video to earlier members the next time they open the app?')) return;
    a.disabled = true;
    const res = await fetch('/api/admin/updates', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: a.closest('.db-update').dataset.id, approved: on }) });
    if (!res.ok) alert((await res.json().catch(() => ({}))).error || 'Could not save that.');
    return loadExperimental();
  }
  const b = e.target.closest('.db-flag [data-mode]');
  if (!b || b.getAttribute('aria-pressed') === 'true') return;
  const id = b.closest('.db-flag').dataset.id;
  b.closest('.db-modes').querySelectorAll('button').forEach((x) => { x.disabled = true; });
  const res = await fetch('/api/admin/features', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, mode: b.dataset.mode }) });
  if (!res.ok) { alert((await res.json().catch(() => ({}))).error || 'Could not save that.'); }
  loadExperimental();
});

function showTab() {
  document.querySelectorAll('.db-tabs button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.tab === tab)));
  $('#db-weeks').hidden = tab !== 'overview';
  $('#db-title').textContent = tab === 'overview' ? 'How the app is doing' : 'Experimental';
  $('#db').innerHTML = '<p class="db-loading">Loading…</p>';
  if (tab === 'overview') load(); else loadExperimental();
}
document.querySelector('.db-tabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab]');
  if (!b || b.dataset.tab === tab) return;
  tab = b.dataset.tab;
  history.replaceState(null, '', tab === 'overview' ? location.pathname : '#experimental');
  showTab();
});

document.querySelector('#db-weeks').addEventListener('click', (e) => {
  const b = e.target.closest('[data-weeks]');
  if (!b) return;
  weeks = +b.dataset.weeks;
  document.querySelectorAll('#db-weeks button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  load();
});
showTab();

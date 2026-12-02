// Shared "Tables" in the browser (classic layouts and Kitchen Pass). The server decides what each member may do
// (server/tables.js); this module shows it:
//   applyTable(me)          body classes that hide what a member can't change, plus the "X's Table" tag
//   canDo(me, perm)         plan | recipes | order | logAll
//   tableHtml / bindTable   the Table section of the account menu: members, what each may do, invite links
//   tableKey(me)            the local storage key for this Table's plan, so a member never mixes in their own

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const PERMS = [
  ['plan', 'Change the week', 'Targets, budget, the plan and the grocery list'],
  ['recipes', 'Add recipes', 'Import, create and delete recipes'],
  ['order', 'Order groceries', 'Send the list to a store or fill a cart'],
  ['logAll', 'Log for everyone', 'Off: they log only their own meals and weight'],
];
const ROLE = { partner: 'Partner', kid: 'View only' };

export const canDo = (me, perm) => !me?.table || me.table.perms?.[perm] !== false;
export const sharedTable = (me) => !!me?.table && (!me.table.isHead || (me.table.members || []).length > 0);
export const tableKey = (me) => `mealplanner:${me?.table?.id || me?.id || 'anon'}`;

const CSS = `
body.mp-noplan #setup, body.mp-noplan #build, body.mp-noplan [data-swap], body.mp-noplan [data-remix], body.mp-noplan [data-station="desk"],
body.mp-noplan [data-del-store], body.mp-noplan #custom-store,
body.mp-norecipes [data-tab="import"], body.mp-norecipes [data-station="printer"], body.mp-norecipes [data-remix],
body.mp-norecipes #delete-recipe, body.mp-norecipes #del-recipe { display: none !important; }
.tb-tag { display: inline-block; margin-left: 6px; padding: 1px 8px; border-radius: 999px; background: var(--c-surface-2); color: var(--c-muted); font: 600 10.5px/1.6 var(--font-mono, ui-monospace, monospace); letter-spacing: .06em; text-transform: uppercase; vertical-align: middle; }
.tb { display: grid; gap: 10px; }
.tb-title { font: 600 var(--fs-title3, 18px)/1.25 var(--font-sans); }
.tb-note { margin: 0; color: var(--c-muted); font-size: var(--fs-caption, 13px); line-height: 1.45; }
.tb-m { display: grid; gap: 10px; padding: 12px; border-radius: 16px; background: var(--c-surface-2); }
.tb-mh { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
.tb-mh b { font-size: var(--fs-body, 15px); }
.tb-mh small { color: var(--c-muted); font-size: var(--fs-caption, 12px); }
.tb-seg { display: inline-flex; padding: 3px; gap: 3px; border-radius: 999px; background: var(--c-surface); }
.tb-seg button { min-height: 34px; padding: 0 12px; border: 0; border-radius: 999px; background: transparent; color: var(--c-muted); font: 600 12.5px var(--font-sans); cursor: pointer; }
.tb-seg button[aria-pressed="true"] { background: var(--c-inverse); color: var(--c-on-inverse); }
.tb-perms { display: grid; gap: 2px; }
.tb-perm { display: flex; align-items: center; gap: 10px; min-height: 40px; cursor: pointer; }
.tb-perm input { width: 20px; height: 20px; accent-color: var(--c-accent); flex: none; }
.tb-perm span { display: grid; font-size: var(--fs-bodySm, 14px); }
.tb-perm small { color: var(--c-muted); font-size: var(--fs-caption, 12px); }
.tb-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.tb-row select, .tb-row input { min-height: 40px; padding: 0 12px; border-radius: 12px; border: 1px solid var(--c-border); background: var(--c-surface); color: var(--c-text); font: 500 14px var(--font-sans); flex: 1 1 160px; min-width: 0; }
.tb-btn { min-height: 40px; padding: 0 16px; border-radius: 999px; border: 0; background: var(--c-surface); color: var(--c-text); font: 600 13.5px var(--font-sans); cursor: pointer; }
.tb-btn.go { background: var(--c-inverse); color: var(--c-on-inverse); }
.tb-btn.danger { color: var(--c-danger, #c0392b); }
.tb-can { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0; list-style: none; }
.tb-can li { padding: 3px 10px; border-radius: 999px; background: var(--c-surface-2); font-size: 12.5px; }
.tb-can li.no { color: var(--c-muted); text-decoration: line-through; }`;

/** Body classes and the tag in the greeting; call once /api/me has loaded. */
export function applyTable(me) {
  if (!document.getElementById('table-css')) {
    const s = document.createElement('style');
    s.id = 'table-css';
    s.textContent = CSS;
    document.head.append(s);
  }
  document.body.classList.toggle('mp-noplan', !canDo(me, 'plan'));
  document.body.classList.toggle('mp-norecipes', !canDo(me, 'recipes'));
}

/** "Sam's Table · View only" for a member, else ''. */
export function tableTag(me) {
  const t = me?.table;
  if (!t || t.isHead) return '';
  return `<span class="tb-tag">${esc(t.headName)}'s Table${t.role === 'kid' ? ' · view only' : ''}</span>`;
}

/** A one-time message after joining (?table=joined), else null. */
export function tableWelcome(me) {
  const q = new URLSearchParams(location.search);
  if (q.get('table') !== 'joined' || !me?.table || me.table.isHead) return null;
  return `You joined ${me.table.headName}'s Table. You're sharing their week and recipes now.`;
}

export function tableHtml(me, people = []) {
  const t = me?.table;
  if (!t) return '';
  if (!t.isHead) {
    return `<div class="tb">
      <span class="tb-title">${esc(t.headName)}'s Table</span>
      <p class="tb-note">You share ${esc(t.headName)}'s week and recipe book as <b>${esc(ROLE[t.role] || t.role)}</b>${t.person ? `, and you're <b>${esc(t.person)}</b> in the plan` : `. ${esc(t.headName)} hasn't picked who you are in the plan yet`}. ${esc(t.headName)} decides what you can do:</p>
      <ul class="tb-can">${PERMS.map(([k, label]) => `<li class="${t.perms[k] ? '' : 'no'}">${esc(label)}</li>`).join('')}</ul>
      <div class="tb-row"><button class="tb-btn danger" data-tb-leave>Leave the Table</button></div>
      <p class="tb-note">If you leave, your own plan and recipes from before come back.</p>
    </div>`;
  }
  const members = t.members || [];
  if (!me.features?.tables && !members.length) return '';
  const names = [...new Set(people.filter(Boolean))];
  return `<div class="tb">
    <span class="tb-title">Your Table</span>
    <p class="tb-note">Share this week and your recipe book with family or friends. Partners can change everything with you; view-only members (good for kids) see the week and log what they eat. You choose what each person can do.</p>
    ${members.map((m) => `
      <div class="tb-m" data-tb-id="${esc(m.id)}">
        <div class="tb-mh"><span><b>${esc(m.name)}</b> <small>joined ${new Date(m.joinedAt).toLocaleDateString()}</small></span>
          <span class="tb-seg" role="group" aria-label="${esc(m.name)}'s role">${Object.entries(ROLE).map(([r, l]) => `<button data-tb-role="${r}" aria-pressed="${m.role === r}">${l}</button>`).join('')}</span></div>
        <div class="tb-perms">${PERMS.map(([k, label, sub]) => `<label class="tb-perm"><input type="checkbox" data-tb-perm="${k}" ${m.perms[k] ? 'checked' : ''}><span>${esc(label)}<small>${esc(sub)}</small></span></label>`).join('')}</div>
        <div class="tb-row"><select data-tb-person aria-label="Who ${esc(m.name)} is in the plan">
            <option value="">Not in the plan</option>${[...new Set([...names, m.person].filter(Boolean))].map((n) => `<option ${n === m.person ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
          <button class="tb-btn danger" data-tb-remove>Remove</button></div>
      </div>`).join('')}
    ${me.features?.tables ? `<div class="tb-row"><button class="tb-btn go" data-tb-invite="partner">Invite a partner</button><button class="tb-btn" data-tb-invite="kid">Invite view only</button></div>
    <div data-tb-out></div>` : ''}
    ${members.length && names.length ? '<p class="tb-note">Add someone to the plan under people or targets first, then pick them here so their meals and logs line up.</p>' : ''}
  </div>`;
}

/** Wires the Table section. people(): names in the plan. onLeave(): after leaving (reload). */
export function bindTable(root, { api, toast, me, people = () => [], share }) {
  if (!root) return;
  const redraw = () => { root.innerHTML = tableHtml(me, people()); };
  const patch = async (id, body) => {
    try { me.table = await api(`/api/table/members/${id}`, { method: 'PATCH', body: JSON.stringify(body) }); toast('Saved'); } catch (e) { toast(e.message); }
    redraw();
  };
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    e.stopPropagation(); // the account sheet has its own click handler
    const card = b.closest('[data-tb-id]');
    try {
      if (b.dataset.tbInvite) {
        const r = await api('/api/table/invite', { method: 'POST', body: JSON.stringify({ role: b.dataset.tbInvite }) });
        root.querySelector('[data-tb-out]').innerHTML = `<div class="tb-row"><input readonly value="${esc(r.url)}" onclick="this.select()" aria-label="Invite link"><button class="tb-btn go" data-tb-share="${esc(r.url)}">Share</button></div>
          <p class="tb-note">One person can use it, for ${r.days} days. They join as ${r.role === 'kid' ? 'view only' : 'a partner'}; you can change that after.</p>`;
      } else if (b.dataset.tbShare) {
        await share(b.dataset.tbShare, 'Join my Table');
      } else if (b.dataset.tbRole && card && b.getAttribute('aria-pressed') !== 'true') {
        await patch(card.dataset.tbId, { role: b.dataset.tbRole });
      } else if (b.hasAttribute('data-tb-remove') && card) {
        const m = me.table.members.find((x) => x.id === card.dataset.tbId);
        if (!confirm(`Remove ${m?.name || 'them'} from your Table? Their own account stays; they just stop seeing your week.`)) return;
        await api(`/api/table/members/${card.dataset.tbId}`, { method: 'DELETE' });
        me.table.members = me.table.members.filter((x) => x.id !== card.dataset.tbId);
        redraw();
        toast('Removed from your Table');
      } else if (b.hasAttribute('data-tb-leave')) {
        if (!confirm(`Leave ${me.table.headName}'s Table? You'll go back to your own plan and recipes.`)) return;
        await api(`/api/table/members/${me.id}`, { method: 'DELETE' });
        location.reload();
      }
    } catch (err) { toast(err.message); }
  });
  root.addEventListener('change', (e) => {
    const card = e.target.closest('[data-tb-id]');
    if (!card) return;
    if (e.target.dataset.tbPerm) patch(card.dataset.tbId, { perms: { [e.target.dataset.tbPerm]: e.target.checked } });
    else if (e.target.hasAttribute('data-tb-person')) patch(card.dataset.tbId, { person: e.target.value || null });
  });
}

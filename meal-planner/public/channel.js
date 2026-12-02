// Marks the staging copy so it's never mistaken for the live app: a small "Staging" tag in the corner and a
// "· staging" tab title. The server says which copy it is (CHANNEL in .env, sent in /api/me).
export function markChannel(me) {
  if (!me?.channel || me.channel === 'live' || document.getElementById('channel-tag')) return;
  const t = document.createElement('div');
  t.id = 'channel-tag';
  t.textContent = me.channel;
  t.style.cssText = 'position:fixed;left:50%;top:max(4px,env(safe-area-inset-top));transform:translateX(-50%);z-index:9999;pointer-events:none;'
    + 'font:600 10px/1 ui-monospace,Menlo,monospace;letter-spacing:.14em;text-transform:uppercase;padding:4px 9px;border-radius:99px;'
    + 'background:#7A3FF2;color:#fff;box-shadow:0 2px 8px rgba(0,0,0,.25)';
  document.body.append(t);
  if (!document.title.includes(me.channel)) document.title += ` · ${me.channel}`;
}

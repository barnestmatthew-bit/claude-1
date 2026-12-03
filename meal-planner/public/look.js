// The look (layout + colours) follows the account, not just the device: it's saved on the server and applied after
// any sign-in. The page's head script still applies this device's last look first, so there's no flash.
//   syncLook(me, api)   after /api/me: returns the account's look if this device shows something else, else null
//   saveLook(api)       after the member picks a new look

const read = () => {
  try { return { layout: localStorage.getItem('mp-layout') || 'tracker', colors: localStorage.getItem('mp-colors') || 'almanac' }; } catch { return { layout: 'tracker', colors: 'almanac' }; }
};

export function saveLook(api, look = read()) {
  return api('/api/me', { method: 'PATCH', body: JSON.stringify({ look }) }).catch(() => {});
}

export function syncLook(me, api) {
  const here = read();
  const q = new URLSearchParams(location.search);
  // A look opened by link (?layout=, ?colors=, or switching to/from Kitchen Pass) or a first choice: keep it on the account.
  if (q.has('layout') || q.has('colors') || q.has('design') || !me?.look) { saveLook(api, here); return null; }
  if (me.look.layout === here.layout && me.look.colors === here.colors) return null;
  try { localStorage.setItem('mp-layout', me.look.layout); localStorage.setItem('mp-colors', me.look.colors); } catch { /* private mode */ }
  return me.look;
}

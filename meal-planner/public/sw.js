// Service worker: lets the app open instantly and show your last plan and
// grocery list even when your phone can't reach the computer (e.g. in the store).
// Only runs over HTTPS (e.g. through Tailscale) or on localhost.
const CACHE = 'meal-planner-v39';
const SHELL = ['/', '/app.js', '/styles.css', '/icons.js', '/atlas/tokens.css', '/atlas/atlas-ui.css', '/atlas/atlas-ui.js', '/designs/signal.css', '/designs/panel.css', '/designs/poster.css', '/designs/console.css', '/pass', '/pass.js', '/pass.css', '/progress.js', '/progress.css', '/members.js', '/order.js', '/intro.js', '/sphere.js', '/table.js', '/look.js', '/shortcut.js', '/buildweek.js', '/updates.js', '/camera.js', '/channel.js', '/manifest.webmanifest', '/lib/planner.js', '/lib/recipes.js', '/lib/nutrition.js', '/lib/protein.js', '/lib/diets/index.js', '/lib/diets/carnivore.js', '/lib/diets/keto.js', '/lib/diets/paleo.js', '/lib/diets/mediterranean.js', '/lib/diets/vegan.js', '/lib/diets/high-protein.js', '/lib/chefs/index.js', '/lib/chefs/grill.js', '/lib/chefs/mediterranean.js', '/lib/chefs/latin.js', '/lib/chefs/asian.js', '/lib/chefs/plant.js', '/lib/chefs/prep.js', '/lib/ingredients.js', '/lib/shop-links.js', '/icons/icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/media/') || url.pathname === '/share') return;
  // Network first so updates show up; fall back to the cached copy when offline.
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('/'))),
  );
});

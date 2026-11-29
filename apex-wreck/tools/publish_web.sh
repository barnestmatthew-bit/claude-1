#!/usr/bin/env bash
# Exports the web build and publishes it to apex-wreck/web/ (served by GitHub Pages).
# Stamps a build id that the phone menu shows, and installs a service worker that
# removes the old offline cache so phones always get the newest build.
set -euo pipefail
cd "$(dirname "$0")/.."
stamp="$(date -u +%Y%m%d-%H%M)"
printf 'class_name BuildInfo\n## Written by tools/publish_web.sh.\nconst BUILD := "%s"\n' "$stamp" > scripts/game/build_info.gd
godot --headless --path . --import >/dev/null 2>&1 || true
mkdir -p build/web
rm -f build/web/*
godot --headless --path . --export-release "Web" build/web/index.html
rm -f web/index.* web/*.import
cp build/web/index.* web/
# Kill switch for the old offline cache: takes over from the old worker, clears
# its caches, unregisters itself and reloads open pages onto the network copy.
cat > web/index.service.worker.js <<'JS'
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
	event.waitUntil((async () => {
		for (const key of await caches.keys()) await caches.delete(key);
		await self.registration.unregister();
		for (const client of await self.clients.matchAll({ type: 'window' })) client.navigate(client.url);
	})());
});
JS
touch web/.gdignore
echo "published web build $stamp"

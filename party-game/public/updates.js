// Spotting a newer version of the game. Browsers may keep an old copy of the
// page for a while, so every minute we re-read the version straight from the
// server (bypassing the cache) and, if it's newer, offer a fresh reload.
import { VERSION } from './net.js?v=v11';

export function watchForUpdates(onNewVersion) {
  let told = false;
  const check = async () => {
    if (told) return;
    try {
      const res = await fetch(`./net.js?check=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return;
      const latest = (await res.text()).match(/export const VERSION = '([^']+)'/)?.[1];
      if (latest && latest !== VERSION) { told = true; onNewVersion(latest); }
    } catch { /* offline: try again later */ }
  };
  setTimeout(check, 8000);
  setInterval(check, 60000);
}

// Reload with the new version in the address, so the browser fetches fresh files.
export function reloadFresh(version) {
  const url = new URL(location.href);
  url.searchParams.set('v', version);
  location.replace(url.href);
}

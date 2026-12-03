// "What's new" videos (server/updates.js): after the owner approves one, members who joined before see a card once,
// next time they open the app. A video for one kind of device (the iPhone home screen) waits until they're on it,
// and is skipped quietly if they already use the app from the home screen.
//   offerUpdate({ me, api, toast })   true if a card was shown

const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isHomeScreen = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export async function offerUpdate({ me, api, toast = () => {} }) {
  const seen = (id) => api('/api/updates/seen', { method: 'POST', body: JSON.stringify({ id }) }).catch(() => {});
  for (const u of me?.updates || []) {
    if (u.device === 'ios' && !isIOS()) continue; // not on an iPhone right now: keep it for when they are
    if (u.device === 'ios' && isHomeScreen()) { seen(u.id); continue; } // already done
    if (sessionStorage.getItem('mp-update-later:' + u.id)) continue;
    show(u, seen, toast);
    return true;
  }
  return false;
}

function show(u, seen, toast) {
  document.querySelector('.tour')?.remove();
  const el = document.createElement('div');
  el.className = 'tour';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', u.title);
  el.innerHTML = `
    <div class="tour-card">
      <div class="tour-poster"${u.poster ? ` style="background-image:url('${esc(u.poster)}')"` : ''}><button class="tour-play" aria-label="Play"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg></button></div>
      <div class="tour-text"><span class="tour-k">What's new</span><b>${esc(u.title)}</b><span>A short video, under 30 seconds.</span></div>
      <div class="tour-actions"><button class="tour-btn primary" data-play>Watch</button><button class="tour-btn" data-later>Later</button><button class="tour-btn" data-skip>Don't show again</button></div>
    </div>`;
  document.body.append(el);
  const finish = (msg) => { seen(u.id); el.remove(); if (msg) toast(msg); };
  const play = () => {
    el.classList.add('playing');
    el.innerHTML = `<video class="tour-video" src="${esc(u.src)}"${u.poster ? ` poster="${esc(u.poster)}"` : ''} playsinline controls autoplay preload="auto"></video>
      <button class="tour-close" aria-label="Close">✕ <span>Close</span></button>`;
    const v = el.querySelector('video');
    v.play().catch(() => {});
    v.addEventListener('ended', () => finish(''));
    el.querySelector('.tour-close').onclick = () => { v.pause(); finish(''); };
  };
  el.querySelector('.tour-play').onclick = play;
  el.querySelector('[data-play]').onclick = play;
  el.querySelector('[data-later]').onclick = () => { sessionStorage.setItem('mp-update-later:' + u.id, '1'); el.remove(); };
  el.querySelector('[data-skip]').onclick = () => finish('');
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { el.querySelector('video')?.pause(); el.remove(); } });
  el.querySelector('[data-play]').focus();
}

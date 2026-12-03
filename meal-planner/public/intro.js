// The tour: a 100-second vertical intro video, offered once to new members right after they join
// (after the Terms screen), and any time from the account menu. Shared by the classic layouts and Kitchen Pass.
// The video lives at /media/intro.mp4 (not in git; see README). If it's missing, nothing is shown.
//
//   offerTour({ me, toast, auto })   auto: only if this member hasn't seen it on this device

let SRC = '/media/intro.mp4'; // the server says which version is current (me.intro)
const POSTER = '/media/intro-poster.jpg';
const seenKey = (me) => `mp-tour-seen:${me?.id || 'anon'}`;

async function available() {
  try { return (await fetch(SRC, { method: 'HEAD' })).ok; } catch { return false; }
}

export async function offerTour({ me, toast = () => {}, auto = false } = {}) {
  if (me?.intro) SRC = me.intro;
  if (auto && localStorage.getItem(seenKey(me))) return false;
  if (!(await available())) return false;
  document.querySelector('.tour')?.remove();
  const el = document.createElement('div');
  el.className = 'tour';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Meal Planner tour');
  el.innerHTML = `
    <div class="tour-card">
      <div class="tour-poster" style="background-image:url('${POSTER}')"><button class="tour-play" aria-label="Play the tour"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg></button></div>
      <div class="tour-text">
        <span class="tour-k">${auto ? `Welcome${me?.name ? ', ' + escapeHtml(me.name.split(' ')[0]) : ''}` : 'Tour'}</span>
        <b>See how it all works</b>
        <span>A two-minute tour of planning, groceries, recipes and making it yours.</span>
      </div>
      <div class="tour-actions"><button class="tour-btn primary" data-play>Play the tour</button><button class="tour-btn" data-skip>${auto ? 'Skip for now' : 'Close'}</button></div>
    </div>`;
  document.body.append(el);
  const done = (msg) => {
    localStorage.setItem(seenKey(me), String(Date.now()));
    el.remove();
    if (msg) toast(msg);
  };
  const play = () => {
    el.classList.add('playing');
    el.innerHTML = `<video class="tour-video" src="${SRC}" poster="${POSTER}" playsinline controls autoplay preload="auto"></video>
      <button class="tour-close" aria-label="Close the tour">✕ <span>${auto ? 'Skip' : 'Close'}</span></button>`;
    const v = el.querySelector('video');
    v.play().catch(() => { /* the controls are there if autoplay is refused */ });
    v.addEventListener('ended', () => done(auto ? "You're all set. Start with Targets and budget, then tap Build my week." : ''));
    el.querySelector('.tour-close').onclick = () => { v.pause(); done(auto ? 'You can watch the tour any time from your account menu.' : ''); };
  };
  el.querySelector('.tour-play').onclick = play;
  el.querySelector('[data-play]').onclick = play;
  el.querySelector('[data-skip]').onclick = () => done(auto ? 'You can watch the tour any time from your account menu.' : '');
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { el.querySelector('video')?.pause(); done(''); } });
  el.querySelector('[data-play]').focus();
  return true;
}

/** Plays a how-to video full screen with the tour's player. Resolves false if the file isn't on the server. */
export async function playHowTo(src, label = 'How-to video') {
  try { if (!(await fetch(src, { method: 'HEAD' })).ok) return false; } catch { return false; }
  document.querySelector('.tour')?.remove();
  const el = document.createElement('div');
  el.className = 'tour playing';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', label);
  el.innerHTML = `<video class="tour-video" src="${escapeHtml(src)}" playsinline controls autoplay preload="auto"></video>
    <button class="tour-close" aria-label="Close the video">✕ <span>Close</span></button>`;
  document.body.append(el);
  const v = el.querySelector('video');
  const close = () => { v.pause(); el.remove(); };
  v.play().catch(() => {});
  v.addEventListener('ended', close);
  el.querySelector('.tour-close').onclick = close;
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  el.querySelector('.tour-close').focus();
  return true;
}

function escapeHtml(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

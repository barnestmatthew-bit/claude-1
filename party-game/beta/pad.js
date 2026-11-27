// Touch controls shared by the phone controller and the TV screen's own on-screen pad.

// Floating joystick: touch anywhere in `zone`, drag to steer. Returns {x, y} in -1..1.
export function setupStick(zone, base, knob, { max = 60, onRelease } = {}) {
  const s = { x: 0, y: 0, active: false };
  let id = null, cx = 0, cy = 0;
  const move = (e) => {
    let dx = e.clientX - cx, dy = e.clientY - cy;
    const d = Math.hypot(dx, dy);
    if (d > max) { dx = (dx / d) * max; dy = (dy / d) * max; }
    knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    if (d < 8) { s.x = 0; s.y = 0; } else { s.x = dx / max; s.y = dy / max; }
  };
  zone.addEventListener('pointerdown', (e) => {
    if (id !== null) return;
    id = e.pointerId;
    s.active = true;
    zone.setPointerCapture(e.pointerId);
    const r = zone.getBoundingClientRect();
    cx = e.clientX; cy = e.clientY;
    base.style.left = `${cx - r.left}px`; base.style.top = `${cy - r.top}px`;
    base.classList.add('on');
    move(e);
  });
  zone.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
  const end = (e) => {
    if (e.pointerId !== id) return;
    id = null; s.x = 0; s.y = 0; s.active = false;
    base.classList.remove('on');
    knob.style.transform = 'translate(-50%, -50%)';
    onRelease?.();
  };
  zone.addEventListener('pointerup', end);
  zone.addEventListener('pointercancel', end);
  return s;
}

// Dash button with a cooldown ring. Returns cooldown(ms) to start the ring.
export function setupDash(btn, ring, onPress) {
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    btn.classList.add('pressed');
    onPress();
  });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) btn.addEventListener(ev, () => btn.classList.remove('pressed'));
  const CIRC = 2 * Math.PI * 46;
  ring.style.strokeDasharray = CIRC;
  ring.style.strokeDashoffset = 0;
  let end = 0, len = 1;
  const tick = () => {
    const left = end - performance.now();
    if (left <= 0) { ring.style.strokeDashoffset = 0; btn.classList.remove('cooling'); return; }
    ring.style.strokeDashoffset = CIRC * (left / len);
    requestAnimationFrame(tick);
  };
  return (ms) => { len = ms; end = performance.now() + ms; btn.classList.add('cooling'); requestAnimationFrame(tick); };
}

// Keep the screen from sleeping (needs https, which GitHub Pages has).
let lock = null;
export async function keepAwake() {
  try {
    if ('wakeLock' in navigator && !lock) {
      lock = await navigator.wakeLock.request('screen');
      lock.onrelease = () => { lock = null; };
    }
  } catch { /* not allowed here */ }
}

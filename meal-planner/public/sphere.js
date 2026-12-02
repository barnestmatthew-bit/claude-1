// The sphere: the app's mascot, living in the account button (classic layouts and Kitchen Pass).
// It's a glossy ball lit from the top-left that rolls on the spot to face your finger or pointer, the way a
// pet turns its head. Your initial is printed on its front, so you see it swing round toward you. The light
// stays put, so the shine never moves: only the ball turns. When you stop touching, it holds the look for a
// moment, drifts back, and now and then glances around on its own.
//
//   const s = mountSphere(button, 'M');   s.setLetter('J');   s.hop();

const MAX_TURN = 52;        // degrees the face can swing away from straight ahead
const REACH = 70;           // px: closer than this, the turn eases off (so it doesn't spin under your finger)
const HOLD_MS = 1400;       // keep looking where you last touched for this long
const STIFF = 0.09, DAMP = 0.72; // spring: a little overshoot so it feels alive, not mechanical

const CSS = `
.has-sphere { background: transparent !important; padding: 0; overflow: visible; -webkit-tap-highlight-color: transparent; }
.sphere { position: relative; display: block; width: 100%; height: 100%; border-radius: 50%; }
.sphere-ball { position: absolute; inset: 0; border-radius: 50%; overflow: hidden; perspective: 160px;
  background: radial-gradient(circle at 34% 30%, color-mix(in srgb, white 52%, var(--c-accent)) 0%, var(--c-accent) 46%, color-mix(in srgb, black 38%, var(--c-accent)) 100%);
  box-shadow: 0 6px 12px -6px color-mix(in srgb, black 55%, var(--c-accent)), 0 0 18px -4px color-mix(in srgb, var(--c-accent) 70%, transparent);
  transform: translate(var(--lean-x, 0), var(--lean-y, 0)) scale(var(--sx, 1), var(--sy, 1)); will-change: transform; }
.sphere-face { position: absolute; inset: 0; display: grid; place-items: center; backface-visibility: hidden;
  font: 650 18px/1 var(--font-sans, system-ui); letter-spacing: -0.01em; color: color-mix(in srgb, white 88%, var(--c-accent));
  text-shadow: 0 1px 0 color-mix(in srgb, black 25%, var(--c-accent));
  transform: translateZ(-22px) rotateX(var(--pitch, 0deg)) rotateY(var(--yaw, 0deg)) translateZ(22px); will-change: transform; }
.sphere-shade { position: absolute; inset: 0; border-radius: 50%; pointer-events: none;
  background: radial-gradient(circle at 33% 27%, rgba(255,255,255,.75) 0, rgba(255,255,255,.18) 13%, rgba(255,255,255,0) 26%),
              radial-gradient(circle at 50% 50%, rgba(0,0,0,0) 52%, rgba(0,0,0,.22) 88%, rgba(0,0,0,.34) 100%); }
.sphere.pressed .sphere-ball { --sx: 1.08; --sy: 0.9; transition: transform .12s ease; }
.sphere.hop .sphere-ball { animation: sphere-hop .52s cubic-bezier(.3,.7,.4,1); }
@keyframes sphere-hop { 0% { transform: scale(1.1, .88); } 35% { transform: translateY(-7px) scale(.93, 1.08); } 70% { transform: translateY(0) scale(1.06, .94); } 100% { transform: none; } }
@media (prefers-reduced-motion: reduce) { .sphere.hop .sphere-ball { animation: none; } }
`;

function addCss() {
  if (document.getElementById('sphere-css')) return;
  const s = document.createElement('style');
  s.id = 'sphere-css';
  s.textContent = CSS;
  document.head.append(s);
}

export function mountSphere(btn, letter = '·') {
  addCss();
  btn.classList.add('has-sphere');
  btn.innerHTML = `<span class="sphere" aria-hidden="true"><span class="sphere-ball"><span class="sphere-face"></span><span class="sphere-shade"></span></span></span>`;
  const root = btn.querySelector('.sphere'), ball = root.querySelector('.sphere-ball'), face = root.querySelector('.sphere-face');
  face.textContent = letter;

  const still = matchMedia('(prefers-reduced-motion: reduce)');
  // State: current angles (yaw, pitch) and their velocities, plus where we want to be.
  let yaw = 0, pitch = 0, vy = 0, vp = 0, tYaw = 0, tPitch = 0;
  let raf = 0, lastInput = 0, glanceTimer = 0;

  function aimAt(x, y) {
    const r = btn.getBoundingClientRect();
    if (!r.width) return;
    const dx = x - (r.left + r.width / 2), dy = y - (r.top + r.height / 2);
    // Turn toward the point; the further away it is, the closer to the full turn (it never quite gets there).
    const d = Math.hypot(dx, dy, REACH);
    tYaw = MAX_TURN * dx / d;
    tPitch = -MAX_TURN * dy / d;
    lastInput = performance.now();
    wake();
  }

  function frame() {
    raf = 0;
    const now = performance.now();
    if (lastInput && now - lastInput > HOLD_MS) { tYaw = 0; tPitch = 0; lastInput = 0; scheduleGlance(); }
    vy = (vy + (tYaw - yaw) * STIFF) * DAMP;
    vp = (vp + (tPitch - pitch) * STIFF) * DAMP;
    yaw += vy; pitch += vp;
    // Lean the whole ball a hair toward the look, and squash it a touch when it swings fast.
    const speed = Math.min(1, Math.hypot(vy, vp) / 9);
    const s = ball.style;
    face.style.setProperty('--yaw', `${yaw.toFixed(2)}deg`);
    face.style.setProperty('--pitch', `${pitch.toFixed(2)}deg`);
    s.setProperty('--lean-x', `${(yaw / MAX_TURN * 1.6).toFixed(2)}px`);
    s.setProperty('--lean-y', `${(-pitch / MAX_TURN * 1.6).toFixed(2)}px`);
    s.setProperty('--sx', (1 + speed * 0.05).toFixed(3));
    s.setProperty('--sy', (1 - speed * 0.05).toFixed(3));
    const settled = Math.abs(tYaw - yaw) < 0.05 && Math.abs(tPitch - pitch) < 0.05 && Math.abs(vy) + Math.abs(vp) < 0.02;
    if (!settled || lastInput) raf = requestAnimationFrame(frame);
  }
  function wake() { if (!raf && !document.hidden) raf = requestAnimationFrame(frame); }

  // Idle life: every so often, glance somewhere nearby, then come back.
  function scheduleGlance() {
    clearTimeout(glanceTimer);
    glanceTimer = setTimeout(() => {
      if (lastInput || document.hidden || still.matches) return scheduleGlance();
      const a = Math.random() * Math.PI * 2, m = 12 + Math.random() * 18;
      tYaw = Math.cos(a) * m; tPitch = Math.sin(a) * m * 0.6;
      wake();
      glanceTimer = setTimeout(() => { if (!lastInput) { tYaw = 0; tPitch = 0; wake(); } scheduleGlance(); }, 900 + Math.random() * 900);
    }, 5000 + Math.random() * 6000);
  }

  // Follow the finger (touch) and the pointer (mouse, pen). Passive listeners: it only watches, never blocks scrolling.
  const onTouch = (e) => { if (!still.matches && e.touches[0]) aimAt(e.touches[0].clientX, e.touches[0].clientY); };
  const onPointer = (e) => { if (!still.matches && e.pointerType !== 'touch') aimAt(e.clientX, e.clientY); };
  addEventListener('touchstart', onTouch, { passive: true });
  addEventListener('touchmove', onTouch, { passive: true });
  addEventListener('pointermove', onPointer, { passive: true });
  addEventListener('pointerdown', onPointer, { passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });

  // Press: it squishes under your finger, and hops when let go.
  btn.addEventListener('pointerdown', () => root.classList.add('pressed'));
  const release = () => root.classList.remove('pressed');
  btn.addEventListener('pointerup', release);
  btn.addEventListener('pointercancel', release);
  btn.addEventListener('pointerleave', release);
  btn.addEventListener('click', () => api.hop());

  const api = {
    setLetter(l) { face.textContent = l; },
    hop() {
      root.classList.remove('hop');
      void root.offsetWidth; // restart the animation
      root.classList.add('hop');
    },
  };
  root.addEventListener('animationend', () => root.classList.remove('hop'));
  scheduleGlance();
  return api;
}

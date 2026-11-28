// The driving controller (Apex GT), laid out the way good mobile racing games do it:
//  - the LEFT half of the screen steers. Three ways, picked in ⚙:
//      Slide   – put your thumb down anywhere and slide it left/right
//                (relative to where it landed, so you never have to find a widget);
//      Buttons – press and hold the ◀ or ▶ half (steering eases in smoothly);
//      Tilt    – turn the phone like a wheel (centred when you switch it on).
//  - the RIGHT half has the pedals where your thumb rests: a tall GAS in the
//    corner, BRAKE beside it, DRIFT (handbrake) above them. Or turn on Auto gas
//    and only brake.
//  - big touch areas, see-through over the 3D view, a little buzz on presses,
//    and the rarely used things (camera, aids, steering mode…) tucked into ⚙.
// Returns read() -> {steer, th, br, hb} each frame.

const store = {
  get() { try { return JSON.parse(localStorage.getItem('bb-drive') || '{}'); } catch { return {}; } },
  set(v) { try { localStorage.setItem('bb-drive', JSON.stringify(v)); } catch { /* private mode */ } },
};
const SENS = { low: 0.32, normal: 0.24, high: 0.17 };      // share of the screen width for full lock (slide)
const RAMP = { low: 2.6, normal: 4.2, high: 6.5 };         // buttons: how fast steering builds (per second)
const TILT = { low: 38, normal: 28, high: 20 };            // tilt: degrees for full lock

export function createDrivePad(root, cb) {
  const opts = { steer: 'slide', sens: 'normal', autoGas: false, ...store.get() };
  const el = document.createElement('div');
  el.className = 'drive hidden';
  el.innerHTML = `
    <div class="d-steer" data-zone="steer">
      <div class="d-left"><span>◀</span></div><div class="d-right"><span>▶</span></div>
      <div class="d-track"><div class="d-knob"></div></div>
      <div class="d-hint"></div>
    </div>
    <div class="d-pedals">
      <button class="d-reset" type="button">RESET</button>
      <div class="d-paddles hidden"><button class="d-dn" type="button">−</button><button class="d-up" type="button">+</button></div>
      <button class="d-drift" type="button">DRIFT</button>
      <button class="d-brake" type="button">BRAKE</button>
      <button class="d-gas" type="button"><span>GAS</span></button>
    </div>
    <div class="d-settings hidden">
      <div class="d-panel">
        <h3>Controls</h3>
        <div class="d-row"><span>Steering</span><div class="d-seg" data-k="steer"><button data-v="slide">Slide</button><button data-v="buttons">Buttons</button><button data-v="tilt">Tilt</button></div></div>
        <div class="d-row"><span>Sensitivity</span><div class="d-seg" data-k="sens"><button data-v="low">Low</button><button data-v="normal">Normal</button><button data-v="high">High</button></div></div>
        <div class="d-row"><span>Gas</span><div class="d-seg" data-k="autoGas"><button data-v="false">Pedal</button><button data-v="true">Automatic</button></div></div>
        <div class="d-row"><span>Driving aids</span><div class="d-seg" data-k="aids"><button data-v="2">On</button><button data-v="1">Off</button><button data-v="0">Off + manual gears</button></div></div>
        <div class="d-row"><span>View</span><div class="d-seg" data-k="view"><button data-v="cam">🎥 Change camera</button><button data-v="pov">👁 My view on/off</button><button data-v="tiltzero">📱 Re-centre tilt</button></div></div>
        <p class="d-pad-note"></p>
        <button class="big-btn small d-close" type="button">Done</button>
      </div>
    </div>`;
  root.appendChild(el);
  // The settings sheet sits above everything (not inside the pad's layer).
  const sheet = el.querySelector('.d-settings');
  document.body.appendChild(sheet);
  const $ = (s) => (s === '.d-settings' ? sheet : el.querySelector(s) || sheet.querySelector(s));
  const state = { steer: 0, th: 0, br: 0, hb: false };
  let slide = null;               // {id, x0}
  const btn = { left: false, right: false };
  let gas = false, brake = false, drift = false;
  const tilt = { x: 0, zero: null, on: false };

  // ---------- steering ----------
  const zone = $('.d-steer');
  zone.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try { zone.setPointerCapture(e.pointerId); } catch { /* fine */ }
    if (opts.steer === 'buttons') {
      const r = zone.getBoundingClientRect();
      (e.clientX - r.left < r.width / 2 ? (btn.left = e.pointerId) : (btn.right = e.pointerId));
      buzz(6);
    } else if (opts.steer === 'slide' && !slide) {
      slide = { id: e.pointerId, x0: e.clientX, x: e.clientX };
      const r = zone.getBoundingClientRect();
      $('.d-track').style.left = `${e.clientX - r.left}px`;
      $('.d-track').style.top = `${e.clientY - r.top}px`;
      zone.classList.add('sliding');
    }
  });
  zone.addEventListener('pointermove', (e) => { if (slide && e.pointerId === slide.id) slide.x = e.clientX; });
  const endSteer = (e) => {
    if (slide && e.pointerId === slide.id) { slide = null; zone.classList.remove('sliding'); }
    if (btn.left === e.pointerId) btn.left = false;
    if (btn.right === e.pointerId) btn.right = false;
  };
  zone.addEventListener('pointerup', endSteer);
  zone.addEventListener('pointercancel', endSteer);

  // ---------- pedals ----------
  const hold = (sel, set) => {
    const b = $(sel);
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { /* fine */ } set(true); b.classList.add('pressed'); buzz(8); cb.onChange?.(); });
    for (const ev of ['pointerup', 'pointercancel']) b.addEventListener(ev, () => { set(false); b.classList.remove('pressed'); cb.onChange?.(); });
  };
  hold('.d-gas', (v) => { gas = v; });
  hold('.d-brake', (v) => { brake = v; });
  hold('.d-drift', (v) => { drift = v; });
  $('.d-reset').addEventListener('click', () => { buzz(15); cb.onReset?.(); });
  $('.d-up').addEventListener('pointerdown', (e) => { e.preventDefault(); buzz(12); cb.onShift?.(1); });
  $('.d-dn').addEventListener('pointerdown', (e) => { e.preventDefault(); buzz(12); cb.onShift?.(-1); });

  // ---------- tilt ----------
  const tiltOk = typeof window !== 'undefined' && window.isSecureContext && typeof DeviceMotionEvent !== 'undefined';
  addEventListener('devicemotion', (e) => {
    if (!tilt.on) return;
    const a = e.accelerationIncludingGravity;
    if (!a || a.x == null) return;
    // Rotation of the phone in its own plane, whichever way up it's held.
    const ang = Math.atan2(a.x, a.y);
    if (tilt.zero == null) tilt.zero = ang;
    const d = Math.atan2(Math.sin(ang - tilt.zero), Math.cos(ang - tilt.zero)) * 180 / Math.PI;
    const dead = 2.5, full = TILT[opts.sens];
    const v = Math.abs(d) < dead ? 0 : Math.sign(d) * Math.min(1, (Math.abs(d) - dead) / (full - dead));
    tilt.x += (-v - tilt.x) * 0.4;
  });
  async function startTilt() {
    if (!tiltOk) { cb.onMessage?.('Tilt needs a secure (https) page on a phone with motion sensors.'); return false; }
    try { if (typeof DeviceMotionEvent.requestPermission === 'function' && (await DeviceMotionEvent.requestPermission()) !== 'granted') throw 0; }
    catch { cb.onMessage?.('Allow motion access for this site to steer by tilting.'); return false; }
    tilt.on = true; tilt.zero = null; tilt.x = 0;
    return true;
  }

  // ---------- settings ----------
  $('.d-close').addEventListener('click', () => $('.d-settings').classList.add('hidden'));
  $('.d-settings').addEventListener('pointerdown', (e) => { if (e.target === $('.d-settings')) $('.d-settings').classList.add('hidden'); });
  for (const seg of sheet.querySelectorAll('.d-seg')) {
    seg.addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const k = seg.dataset.k, v = b.dataset.v;
      buzz(8);
      if (k === 'view') {
        if (v === 'cam') cb.onCam?.();
        if (v === 'pov') cb.onPov?.();
        if (v === 'tiltzero') tilt.zero = null;
        return;
      }
      if (k === 'aids') { cb.setAids?.(Number(v)); paint(); return; }
      if (k === 'steer' && v === 'tilt' && !(await startTilt())) return;
      if (k === 'steer' && v !== 'tilt') tilt.on = false;
      opts[k] = k === 'autoGas' ? v === 'true' : v;
      store.set({ steer: opts.steer, sens: opts.sens, autoGas: opts.autoGas });
      paint();
    });
  }
  function paint() {
    for (const seg of sheet.querySelectorAll('.d-seg')) {
      const k = seg.dataset.k;
      const cur = k === 'aids' ? String(cb.getAids?.() ?? 2) : String(opts[k]);
      for (const b of seg.querySelectorAll('button')) b.classList.toggle('on', k !== 'view' && b.dataset.v === cur);
    }
    el.dataset.steer = opts.steer;
    el.classList.toggle('auto-gas', !!opts.autoGas);
    $('.d-hint').textContent = opts.steer === 'slide' ? 'slide ◀ ▶ anywhere here' : opts.steer === 'tilt' ? 'tilt the phone to steer' : '';
    $('.d-gas span').textContent = opts.autoGas ? 'AUTO' : 'GAS';
    $('.d-paddles').classList.toggle('hidden', (cb.getAids?.() ?? 2) !== 0);
  }
  paint();
  if (opts.steer === 'tilt') opts.steer = 'slide'; // tilt needs a tap to be allowed again after a reload

  let last = performance.now();
  function buzz(ms) { navigator.vibrate?.(ms); }

  return {
    el,
    show(on) { el.classList.toggle('hidden', !on); if (on) paint(); },
    openSettings(note = '') { $('.d-pad-note').textContent = note; paint(); $('.d-settings').classList.remove('hidden'); },
    refresh: paint,
    // Current controls; call every frame.
    read() {
      const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      let target = 0;
      if (opts.steer === 'slide' && slide) {
        const full = innerWidth * SENS[opts.sens];
        const d = (slide.x - slide.x0) / full;
        // A gentle curve: fine control near the middle, full lock at the end.
        target = Math.sign(d) * Math.min(1, Math.abs(d) ** 1.25);
        $('.d-knob').style.transform = `translateX(${Math.max(-1, Math.min(1, d)) * 60}px)`;
      } else if (opts.steer === 'buttons') {
        target = (btn.right !== false ? 1 : 0) - (btn.left !== false ? 1 : 0);
      } else if (opts.steer === 'tilt' && tilt.on) target = tilt.x;
      if (opts.steer === 'buttons') {
        // Ease in, snap back faster (like a real wheel self-centring).
        const rate = target === 0 || Math.sign(target) !== Math.sign(state.steer) ? RAMP[opts.sens] * 1.8 : RAMP[opts.sens];
        state.steer += Math.max(-rate * dt, Math.min(rate * dt, target - state.steer));
      } else state.steer = target;
      zone.classList.toggle('left-on', btn.left !== false);
      zone.classList.toggle('right-on', btn.right !== false);
      state.br = brake ? 1 : 0;
      state.th = (opts.autoGas ? !brake : gas) ? 1 : 0;
      state.hb = drift;
      return state;
    },
    get autoGas() { return !!opts.autoGas; },
  };
}

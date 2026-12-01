/* Atlas UI helpers: tactile dials, segmented arcs and dot-matrix graphics.
   Plain JS, no dependencies. Colours come from CSS variables, so palettes apply.
   AtlasUI.dial(el, {value, min, max, ticks})       tick-mark arc gauge (S7, S8)
   AtlasUI.petals(el, {value, max, count})          chunky segmented arc (S4 calorie gauge)
   AtlasUI.dotRing(el, {value, max, dots})          ring of dots, lit up to value (S10)
   AtlasUI.dotSpark(el, data)                       dotted sparkline with an end marker (S10)
   AtlasUI.dotBars(el, data)                        bar chart drawn from stacked dots (S10)
   AtlasUI.countUp(el, to, {decimals, ms})          number rolls up once on load        */
(function (g) {
  const NS = 'http://www.w3.org/2000/svg';
  const reduce = () => g.matchMedia && g.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const polar = (cx, cy, r, deg) => { const a = (deg - 90) * Math.PI / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
  const svg = (w, h, inner) => `<svg viewBox="0 0 ${w} ${h}" xmlns="${NS}" aria-hidden="true">${inner}</svg>`;

  function dial(el, o = {}) {
    const { value = 50, min = 0, max = 100, ticks = 48, sweep = 240, inner = 0.78 } = o;
    const t = (value - min) / (max - min), start = -sweep / 2, W = 200, c = 100, R = 92;
    let s = '';
    for (let i = 0; i < ticks; i++) {
      const f = i / (ticks - 1), deg = start + f * sweep, on = f <= t + 1e-6;
      const long = i % 6 === 0;
      const [x1, y1] = polar(c, c, R, deg), [x2, y2] = polar(c, c, R * (long ? inner - 0.06 : inner), deg);
      s += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="var(${on ? '--c-accent' : '--c-surface-2'})" stroke-width="${long ? 3 : 2.2}" stroke-linecap="round" opacity="${on ? (0.45 + 0.55 * f / Math.max(t, 0.01)).toFixed(2) : 1}"/>`;
    }
    const [kx, ky] = polar(c, c, R + 7, start + t * sweep);
    s += `<circle cx="${kx.toFixed(1)}" cy="${ky.toFixed(1)}" r="6" fill="var(--c-accent)" stroke="var(--c-bg)" stroke-width="3"/>`;
    el.querySelector('svg')?.remove();
    el.insertAdjacentHTML('afterbegin', svg(W, 172, s));
  }

  function petals(el, o = {}) {
    const { value = 60, max = 100, count = 11, sweep = 200 } = o;
    const lit = Math.round(value / max * count), W = 220, c = 110, R = 100, r0 = 58, gap = 3.2;
    const step = sweep / count, start = -sweep / 2; let s = '';
    for (let i = 0; i < count; i++) {
      const a0 = start + i * step + gap / 2, a1 = start + (i + 1) * step - gap / 2;
      const [x0, y0] = polar(c, c, R, a0), [x1, y1] = polar(c, c, R, a1), [x2, y2] = polar(c, c, r0, a1), [x3, y3] = polar(c, c, r0, a0);
      const fill = i < lit ? `color-mix(in srgb, var(--c-accent) ${100 - (i / count) * 45}%, var(--c-data-2))` : 'var(--c-surface-2)';
      s += `<path d="M${x0} ${y0}A${R} ${R} 0 0 1 ${x1} ${y1}L${x2} ${y2}A${r0} ${r0} 0 0 0 ${x3} ${y3}Z" fill="${fill}" stroke="var(--c-surface)" stroke-width="2.5" stroke-linejoin="round"/>`;
    }
    el.querySelector('svg')?.remove();
    el.insertAdjacentHTML('afterbegin', svg(W, 150, `<g transform="translate(0,18)">${s}</g>`));
  }

  function dotRing(el, o = {}) {
    const { value = 70, max = 100, dots = 60, rings = 2 } = o; const W = 200, c = 100; let s = '';
    for (let k = 0; k < rings; k++) {
      const R = 88 - k * 10, n = dots - k * 8;
      for (let i = 0; i < n; i++) {
        const f = i / n, [x, y] = polar(c, c, R, f * 360), on = f < value / max;
        s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${k ? 1.6 : 2.2}" fill="var(${on ? (k ? '--c-muted' : '--c-text') : '--c-surface-2'})"/>`;
      }
    }
    const [mx, my] = polar(c, c, 88, value / max * 360);
    s += `<circle cx="${mx}" cy="${my}" r="4" fill="var(--c-accent)"/>`;
    el.querySelector('svg')?.remove();
    el.insertAdjacentHTML('afterbegin', svg(W, W, s));
  }

  function dotSpark(el, data, o = {}) {
    const W = 240, H = 70, n = data.length, mx = Math.max(...data), mn = Math.min(...data); let s = '';
    const pts = data.map((v, i) => [8 + i * (W - 16) / (n - 1), H - 8 - (v - mn) / (mx - mn || 1) * (H - 16)]);
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < 4; j++) {
      const f = j / 4, x = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, y = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f;
      s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.6" fill="var(--c-text)"/>`;
    }
    const [lx, ly] = pts[n - 1];
    s += `<circle cx="${lx}" cy="${ly}" r="7" fill="none" stroke="var(--c-accent)" stroke-width="1.5"/><circle cx="${lx}" cy="${ly}" r="3" fill="var(--c-accent)"/>`;
    el.innerHTML = svg(W, H, s);
  }

  function dotBars(el, data, o = {}) {
    const { rows = 10, accentFrom = data.length - 3 } = o, W = data.length * 12, H = rows * 7; let s = '';
    data.forEach((v, i) => { const h = Math.round(v * rows);
      for (let r = 0; r < rows; r++) s += `<circle cx="${i * 12 + 6}" cy="${H - r * 7 - 3.5}" r="2" fill="var(${r < h ? (i >= accentFrom ? '--c-accent' : '--c-text') : '--c-surface-2'})"/>`; });
    el.innerHTML = svg(W, H, s);
  }

  function countUp(el, to, o = {}) {
    const { decimals = 0, ms = 900 } = o, fmt = v => v.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    if (reduce()) { el.textContent = fmt(to); return; }
    const t0 = performance.now();
    const tick = now => { const p = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - p, 3); el.textContent = fmt(to * e); if (p < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }

  /* tilt(el, {max}): pointer tilt up to --tilt-max degrees with a sheen that follows. Off under reduced motion.
     Returns a function that removes the listeners. BIBLE 13.6: hero cards and photos only, never live controls. */
  function tilt(el, o = {}) {
    if (reduce()) return () => {};
    const max = o.max ?? (parseFloat(getComputedStyle(el).getPropertyValue('--tilt-max')) || 6);
    const move = e => { const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      el.classList.add('is-moving');
      el.style.setProperty('--rx', ((x - .5) * 2 * max).toFixed(2) + 'deg');
      el.style.setProperty('--ry', ((.5 - y) * 2 * max).toFixed(2) + 'deg');
      el.style.setProperty('--sx', (x * 100).toFixed(1) + '%'); el.style.setProperty('--sy', (y * 100).toFixed(1) + '%'); };
    const leave = () => { el.classList.remove('is-moving'); ['--rx', '--ry'].forEach(p => el.style.setProperty(p, '0deg'));
      el.style.setProperty('--sx', '30%'); el.style.setProperty('--sy', '20%'); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerleave', leave);
    return () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave); };
  }

  /* knob(el, {value, min, max, sweep, step, onChange}): turns a .a-knob into a slider you can drag or use with arrow keys. */
  function knob(el, o = {}) {
    let { value = 0, min = 0, max = 100, sweep = 270, step = 1, onChange } = o;
    el.setAttribute('role', 'slider'); el.tabIndex = 0;
    el.setAttribute('aria-valuemin', min); el.setAttribute('aria-valuemax', max);
    const set = v => { value = Math.min(max, Math.max(min, Math.round(v / step) * step));
      el.style.setProperty('--angle', (-sweep / 2 + (value - min) / (max - min) * sweep).toFixed(1) + 'deg');
      el.setAttribute('aria-valuenow', value); onChange && onChange(value); };
    const fromPointer = e => { const r = el.getBoundingClientRect();
      let a = Math.atan2(e.clientX - (r.left + r.width / 2), (r.top + r.height / 2) - e.clientY) * 180 / Math.PI;
      a = Math.max(-sweep / 2, Math.min(sweep / 2, a)); set(min + (a + sweep / 2) / sweep * (max - min)); };
    el.addEventListener('pointerdown', e => { el.setPointerCapture && el.setPointerCapture(e.pointerId); fromPointer(e);
      const mv = ev => fromPointer(ev), up = () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); };
      el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); });
    el.addEventListener('keydown', e => { const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
      if (d) { e.preventDefault(); set(value + d * step); } });
    set(value); return { set, get: () => value };
  }

  g.AtlasUI = { dial, petals, dotRing, dotSpark, dotBars, countUp, tilt, knob };
})(typeof window !== 'undefined' ? window : globalThis);

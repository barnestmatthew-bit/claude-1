// Apex GT "My view" on a phone: your own driver view, with your car predicted
// on the phone so it answers your controls instantly (see games/gt-mirror.js),
// plus your own car's sound and vibration.
import { gtView } from './games/gt3d.js';
import { createPredictor } from './games/gt-mirror.js';
import { speedOf } from './games/gt-physics.js';

export function createPov(canvas2d, { top = 0, input = () => ({}), lag = () => 0, brakingLine = () => true } = {}) {
  const ctx = canvas2d.getContext('2d');
  let view = null, pred = null, viewer = null, last = 0;
  const audio = carAudio();
  const buzz = haptics();
  return {
    kind: 'gt',
    apply(snap) { pred?.apply(snap, performance.now(), Math.min(0.15, (lag() || 0) / 2000)); },
    sent(msg) { pred?.sent(msg); },
    start(id) {
      if (view && viewer === id) return;
      view?.dispose();
      viewer = id;
      pred = createPredictor(id);
      view = gtView(pred.mirror, { viewer: id, before: canvas2d, top, minimap: true, brakingLine });
    },
    stop() { view?.dispose(); view = null; pred = null; viewer = null; audio.update(null); },
    cycleCam() { if (view) view.setCam((view.camMode + 1) % 4); return view?.camMode ?? 0; },
    frame(t) {
      if (!view) return;
      const dt = Math.min(0.1, Math.max(0, t - last));
      last = t;
      pred.advance(dt, input);
      const dpr = Math.min(2, window.devicePixelRatio || 1), W = innerWidth, H = innerHeight;
      if (canvas2d.width !== Math.round(W * dpr) || canvas2d.height !== Math.round(H * dpr)) {
        canvas2d.width = Math.round(W * dpr); canvas2d.height = Math.round(H * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      view.draw(ctx, W, H, t);
      const m = pred.mirror, me = m.players.get(viewer);
      const live = me && me.inRace && ['play', 'countdown', 'roundover'].includes(m.phase);
      const state = live ? { car: me.car, throttle: input().throttle || 0, speed: Math.abs(speedOf(me.car)) } : null;
      audio.update(state);
      buzz.update(state, dt);
    },
  };
}

// Your car, synthesised: an engine whose note follows the revs (several
// harmonics of the firing rate, growling more under load), tyre squeal when
// sliding, rumble over curbs and gravel, and wind at speed. Starts on the
// first touch (browsers only allow sound after one).
function carAudio() {
  let ctx = null, n = null, lastGear = 1;
  const unlock = () => {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return; }
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const out = ctx.createGain(); out.gain.value = 0.9; out.connect(ctx.destination);
      // Engine: fundamental + octave + fifth through a soft clipper and a filter that opens with throttle.
      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(256);
      for (let i = 0; i < 256; i++) { const x = (i / 128) - 1; curve[i] = Math.tanh(x * 2.2); }
      shaper.curve = curve;
      const eng = ctx.createGain(); eng.gain.value = 0;
      const filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.Q.value = 3;
      const oscs = [['sawtooth', 1, 0.5], ['square', 0.5, 0.35], ['sawtooth', 2, 0.18], ['triangle', 1.5, 0.2]].map(([type, mul, vol]) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = type; g.gain.value = vol;
        o.connect(g).connect(shaper);
        o.start();
        return { o, mul };
      });
      shaper.connect(filt).connect(eng).connect(out);
      // A shared noise source for tyres, rumble and wind.
      const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource(); noise.buffer = buf; noise.loop = true; noise.start();
      const band = (type, f, q) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const g = ctx.createGain(); g.gain.value = 0; noise.connect(b).connect(g).connect(out); return g; };
      const squeal = band('bandpass', 1500, 6), rumble = band('lowpass', 90, 1), wind = band('bandpass', 700, 0.5);
      n = { oscs, filt, eng, squeal, rumble, wind };
    } catch { ctx = null; }
  };
  addEventListener('pointerdown', unlock, { passive: true });
  return {
    update(st) {
      if (!n || ctx.state !== 'running') return;
      const t = ctx.currentTime, set = (p, v, tc = 0.05) => p.setTargetAtTime(v, t, tc);
      if (!st) { set(n.eng.gain, 0, 0.1); set(n.squeal.gain, 0); set(n.rumble.gain, 0); set(n.wind.gain, 0); return; }
      const c = st.car, rpm = c.rpm || 1000;
      // The note: twice the crank speed (about 33 Hz at idle, 250 Hz at the redline) plus harmonics.
      const f = rpm / 30;
      for (const o of n.oscs) set(o.o.frequency, f * o.mul, 0.02);
      set(n.filt.frequency, 300 + st.throttle * 2200 + (rpm / 7600) * 1200, 0.04);
      let vol = 0.05 + st.throttle * 0.09 + (rpm / 7600) * 0.04;
      if (c.gear !== lastGear) { n.eng.gain.setValueAtTime(vol * 0.3, t); lastGear = c.gear; } // the gap of a gear change
      set(n.eng.gain, vol, 0.06);
      const slide = Math.max(0, Math.max(c.slip || 0, c.spin || 0, c.lock ? 0.3 : 0) - 0.1);
      set(n.squeal.gain, c.surf === 'road' || c.surf === 'curb' ? Math.min(0.12, slide * 0.5) * Math.min(1, st.speed / 8) : 0);
      const rough = c.surf === 'curb' ? 0.35 : c.surf === 'gravel' ? 0.5 : c.surf === 'grass' ? 0.25 : 0.03;
      set(n.rumble.gain, rough * Math.min(1, st.speed / 15));
      set(n.wind.gain, Math.min(0.06, (st.speed / 80) ** 2 * 0.06));
    },
  };
}

// Vibration you can feel: curbs buzz in quick pulses, gravel and grass judder,
// locked brakes chatter, and walls thump (the TV also buzzes on hits).
function haptics() {
  let next = 0;
  return {
    update(st, dt) {
      if (!st || !navigator.vibrate) return;
      next -= dt;
      if (next > 0) return;
      const c = st.car;
      if (st.speed > 6 && c.surf === 'curb') { navigator.vibrate([12, 30, 12]); next = 0.12; }
      else if (st.speed > 5 && (c.surf === 'gravel' || c.surf === 'grass')) { navigator.vibrate(18); next = 0.08; }
      else if (c.lock && st.speed > 5) { navigator.vibrate(8); next = 0.06; }
    },
  };
}

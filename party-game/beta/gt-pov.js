// Apex GT "My view" on a phone: your own driver view, with your car predicted
// on the phone so it answers your controls instantly (see games/gt-mirror.js),
// and your own engine sound.
import { gtView } from './games/gt3d.js';
import { createPredictor } from './games/gt-mirror.js';

export function createPov(canvas2d, { top = 0, input = () => ({}), lag = () => 0 } = {}) {
  const ctx = canvas2d.getContext('2d');
  let view = null, pred = null, viewer = null, last = 0;
  const engine = engineSound();
  return {
    kind: 'gt',
    apply(snap) { pred?.apply(snap, performance.now(), Math.min(0.15, (lag() || 0) / 2000)); },
    sent(msg) { pred?.sent(msg); },
    start(id) {
      if (view && viewer === id) return;
      view?.dispose();
      viewer = id;
      pred = createPredictor(id);
      view = gtView(pred.mirror, { viewer: id, before: canvas2d, top, minimap: true });
    },
    stop() { view?.dispose(); view = null; pred = null; viewer = null; engine.set(0, 0); },
    cycleCam() { if (view) view.setCam((view.camMode + 1) % 3); return view?.camMode ?? 0; },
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
      const me = pred.mirror.players.get(viewer);
      const live = me && me.inRace && (pred.mirror.phase === 'play' || pred.mirror.phase === 'countdown' || pred.mirror.phase === 'roundover');
      engine.set(live ? me.car.rpm : 0, live ? input().throttle || 0 : 0);
    },
  };
}

// A simple engine: two detuned oscillators through a filter, pitch from rpm.
// Starts on the first touch (browsers only allow sound after one).
function engineSound() {
  let ctx = null, nodes = null;
  const unlock = () => {
    if (ctx) return;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      o1.type = 'sawtooth'; o2.type = 'square';
      f.type = 'lowpass'; f.Q.value = 4;
      g.gain.value = 0;
      o1.connect(f); o2.connect(f); f.connect(g).connect(ctx.destination);
      o1.start(); o2.start();
      nodes = { o1, o2, f, g };
    } catch { ctx = null; }
  };
  addEventListener('pointerdown', unlock, { once: false, passive: true });
  return {
    set(rpm, throttle) {
      if (!nodes || ctx.state !== 'running') { if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {}); return; }
      const t = ctx.currentTime;
      const hz = 28 + (rpm / 7600) * 190;
      nodes.o1.frequency.setTargetAtTime(hz, t, 0.03);
      nodes.o2.frequency.setTargetAtTime(hz * 0.5 + 1.5, t, 0.03);
      nodes.f.frequency.setTargetAtTime(400 + throttle * 1600 + (rpm / 7600) * 900, t, 0.05);
      nodes.g.gain.setTargetAtTime(rpm > 0 ? 0.035 + throttle * 0.045 : 0, t, 0.08);
    },
  };
}

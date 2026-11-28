// "My view" on a phone: draws your own 3D driver view from race snapshots the TV streams.
import { driverView } from './games/race3d.js';
import { createMirror, applySnapshot, smooth } from './games/race-mirror.js';

export function createPov(canvas2d, { top = 0 } = {}) {
  const mirror = createMirror();
  const ctx = canvas2d.getContext('2d');
  let view = null, last = 0, viewer = null;
  return {
    kind: 'race',
    apply(snap) { applySnapshot(mirror, snap); },
    start(id) {
      if (view && viewer === id) return;
      view?.dispose();
      viewer = id;
      view = driverView(mirror, null, { viewer: id, before: canvas2d, top, minimap: false, lite: true });
    },
    stop() { view?.dispose(); view = null; viewer = null; },
    frame(t) {
      if (!view) return;
      const dt = Math.min(0.05, Math.max(0, t - last));
      last = t;
      smooth(mirror, dt);
      const dpr = Math.min(2, window.devicePixelRatio || 1), W = innerWidth, H = innerHeight;
      if (canvas2d.width !== Math.round(W * dpr) || canvas2d.height !== Math.round(H * dpr)) {
        canvas2d.width = Math.round(W * dpr); canvas2d.height = Math.round(H * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      view.draw(ctx, W, H, t);
    },
  };
}

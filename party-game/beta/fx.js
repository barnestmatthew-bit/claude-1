// Small drawing helpers shared by the games.

export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c) => Math.round(Math.max(0, Math.min(255, c + c * amt)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

export function star(ctx, x, y, r, rot, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = rot + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

// Particles in world units; draw() takes the world->pixel transform.
export class Particles {
  constructor() { this.list = []; }
  burst(x, y, color, n, speed, life = 0.6, size = 3.5) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.3 + Math.random());
      this.list.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: life * (0.7 + Math.random() * 0.6), color, size });
    }
  }
  puff(x, y, vx, vy, color, life = 0.4, size = 3) {
    this.list.push({ x, y, vx, vy, life, color, size });
  }
  update(dt) {
    for (const q of this.list) { q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.92; q.vy *= 0.92; q.life -= dt; }
    this.list = this.list.filter((q) => q.life > 0);
  }
  draw(ctx, toX, toY) {
    for (const q of this.list) {
      ctx.globalAlpha = Math.max(0, Math.min(1, q.life * 1.6));
      ctx.fillStyle = q.color;
      ctx.beginPath(); ctx.arc(toX(q.x), toY(q.y), q.size, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

// Starry night background used by the TV between games.
const dots = Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), r: Math.random() * 1.6 + 0.3, p: Math.random() * 6 }));
export function spaceBackground(ctx, W, H, t) {
  const bg = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.7);
  bg.addColorStop(0, '#1d1b3a'); bg.addColorStop(1, '#07060f');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#9ab';
  for (const d of dots) {
    ctx.globalAlpha = 0.25 + 0.25 * Math.sin(t + d.p);
    ctx.beginPath(); ctx.arc(d.x * W, d.y * H, d.r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

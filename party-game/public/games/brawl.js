// Blob Brawl on the TV: wraps the rules in brawl-rules.js with drawing, sound and phone feedback.
import * as R from './brawl-rules.js?v=v11';
import { Particles, shade, star, esc, spaceBackground } from '../fx.js?v=v11';

export const meta = {
  id: 'brawl',
  name: 'Blob Brawl',
  emoji: '💥',
  tagline: 'Knock everyone off the shrinking floor',
  howto: 'Steer with the joystick · <b>DASH</b> to slam people · Last blob standing wins the round · First to 3 round wins',
  button: 'DASH',
  stick: 'move',
  stickLabel: 'MOVE',
  stickHint: 'drag anywhere here',
};

export function create(api) {
  const g = R.createGame();
  const fx = new Particles();
  const P = (id) => g.players.get(id);

  function handle(events) {
    let sync = false;
    for (const e of events) {
      switch (e.type) {
        case 'tick': api.sfx.tick(); api.banner(`<div class="count">${e.n}</div>`, 900); break;
        case 'go': api.sfx.go(); api.banner('<div class="count go">GO!</div>', 700); sync = true; break;
        case 'round': api.banner(`<div class="big">Round ${e.n}</div>`, 1000); sync = true; break;
        case 'hit': {
          const s = Math.min(1, e.strength / 18);
          if (s > 0.15) {
            api.sfx.hit(s);
            api.shake(s * 10);
            fx.burst(e.x, e.y, '#fff', Math.round(6 + s * 14), 4 + s * 8);
            const ms = Math.round(20 + s * 80);
            api.toPhone(e.a, { t: 'buzz', ms }); api.toPhone(e.b, { t: 'buzz', ms });
          }
          break;
        }
        case 'out': {
          const p = P(e.id), by = e.by != null ? P(e.by) : null;
          api.sfx.fall();
          fx.burst(p.x, p.y, p.color, 24, 6);
          api.popup(by ? `${by.name} KO'd ${p.name}!` : `${p.name} fell off!`, by ? by.color : p.color);
          api.toPhone(e.id, { t: 'buzz', ms: 400 });
          if (by) api.toPhone(by.id, { t: 'buzz', ms: [40, 60, 40] });
          sync = true;
          break;
        }
        case 'power': api.sfx.spawn(); break;
        case 'powerup': { const p = P(e.id); api.sfx.power(); fx.burst(p.x, p.y, '#fff27a', 20, 7); api.toPhone(e.id, { t: 'buzz', ms: 120 }); break; }
        case 'roundover': {
          const w = e.id != null ? P(e.id) : null;
          if (w && g.matchWinner == null) { api.sfx.win(); api.banner(`<div class="big" style="color:${w.color}">${esc(w.name)} wins the round!</div>`, 3500); }
          else if (w) { api.sfx.fanfare(); api.banner(`<div class="big" style="color:${w.color}">${esc(w.name)} WINS!</div><div class="sub">Champion of the floor</div>`, 0, 'final'); }
          else api.banner(`<div class="big">${g.players.size === 1 ? 'Practice round — invite friends!' : 'Nobody survived!'}</div>`, 3500);
          sync = true;
          break;
        }
        case 'matchover': {
          const w = P(e.id);
          const rows = [...g.players.values()].sort((a, b) => b.wins - a.wins || b.kos - a.kos)
            .map((p) => `<tr><td><span class="dot" style="background:${p.color}"></span>${esc(p.name)}</td><td>${p.wins} wins</td><td>${p.kos} KOs</td></tr>`).join('');
          api.banner(`<div class="big" style="color:${w.color}">${esc(w.name)} WINS!</div><table class="scores">${rows}</table><div class="sub">Tap PLAY AGAIN · new players can join now</div>`, 0, 'final');
          sync = true;
          break;
        }
      }
    }
    if (sync) api.sync();
  }

  function drawBlob(ctx, p, S, t, crown) {
    const fall = p.alive ? 0 : p.fall;
    if (fall >= 1) return;
    const r = R.radiusOf(p) * S * (1 - fall * 0.8);
    const x = p.x * S, y = p.y * S + fall * fall * 60;
    ctx.save();
    ctx.globalAlpha = 1 - fall;
    if (p.dashT > 0) {
      ctx.strokeStyle = p.color; ctx.globalAlpha = 0.35; ctx.lineWidth = r * 1.4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - p.vx * S * 0.06, y - p.vy * S * 0.06); ctx.stroke();
      ctx.globalAlpha = 1 - fall;
    }
    if (p.bigT > 0) {
      ctx.strokeStyle = `rgba(255,242,122,${0.5 + 0.5 * Math.sin(t * 10)})`; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(x, y, r + 7, 0, 7); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(x, y + r * 0.75, r * 0.9, r * 0.35, 0, 0, 7); ctx.fill();
    const speed = Math.hypot(p.vx, p.vy), ang = Math.atan2(p.vy, p.vx);
    const squish = Math.min(0.22, speed * 0.015);
    ctx.translate(x, y);
    ctx.rotate(ang); ctx.scale(1 + squish, 1 - squish); ctx.rotate(-ang);
    const body = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
    body.addColorStop(0, '#fff'); body.addColorStop(0.18, p.color); body.addColorStop(1, shade(p.color, -0.35));
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
    ctx.strokeStyle = shade(p.color, -0.5); ctx.lineWidth = 3; ctx.stroke();
    const ex = p.fx * r * 0.28, ey = p.fy * r * 0.28;
    for (const side of [-1, 1]) {
      const ox = -p.fy * side * r * 0.3 + ex, oy = p.fx * side * r * 0.3 + ey - r * 0.1;
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ox, oy, r * 0.22, 0, 7); ctx.fill();
      ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(ox + p.fx * r * 0.08, oy + p.fy * r * 0.08, r * (p.alive ? 0.11 : 0.05), 0, 7); ctx.fill();
    }
    ctx.restore();
    if (p.alive) {
      ctx.font = `700 ${Math.max(12, Math.round(r * 0.55))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,0.7)';
      ctx.strokeText(p.name, x, y - r - 10);
      ctx.fillStyle = '#fff'; ctx.fillText(p.name, x, y - r - 10);
      if (crown) { ctx.font = `${Math.round(r * 0.8)}px serif`; ctx.fillText('👑', x, y - r - 10 - r * 0.6); }
    }
  }

  function drawHud(ctx, W, H) {
    const fs = Math.round(H * 0.028);
    ctx.font = `800 ${fs}px system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText(`ROUND ${g.round}`, 24, 24 + fs);
    ctx.font = `600 ${Math.round(fs * 0.7)}px system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fillText(`Room ${api.roomCode()} · first to ${R.WINS_TO_WIN}`, 24, 30 + fs * 1.8);
    ctx.textAlign = 'right';
    [...g.players.values()].forEach((p, i) => {
      const y = 24 + fs + i * fs * 1.5;
      ctx.globalAlpha = p.inRound && !p.alive ? 0.4 : p.connected ? 1 : 0.3;
      ctx.font = `700 ${fs}px system-ui, sans-serif`;
      ctx.fillStyle = p.color;
      ctx.fillText(p.name, W - 24 - R.WINS_TO_WIN * fs * 0.9 - 8, y);
      for (let k = 0; k < R.WINS_TO_WIN; k++) {
        ctx.beginPath();
        ctx.arc(W - 24 - fs * 0.35 - (R.WINS_TO_WIN - 1 - k) * fs * 0.9, y - fs * 0.35, fs * 0.32, 0, 7);
        if (k < p.wins) { ctx.fillStyle = p.color; ctx.fill(); } else { ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2; ctx.stroke(); }
      }
    });
    ctx.globalAlpha = 1;
  }

  return {
    meta,
    debugState: g, // used by automated tests (tv.html?debug)
    get phase() { return g.phase; },
    get matchWinner() { return g.matchWinner; },
    addPlayer: (id, name, color) => R.addPlayer(g, id, name, color),
    removePlayer: (id) => R.removePlayer(g, id),
    setConnected: (id, c) => R.setConnected(g, id, c),
    input: (id, x, y) => R.setInput(g, id, x, y),
    press(id) {
      if (!R.dash(g, id)) return null;
      api.sfx.dash();
      return { cooldown: 1400 };
    },
    canStart: () => R.canStart(g),
    start: () => R.startMatch(g),
    toLobby: () => R.backToLobby(g),
    update(dt) { handle(R.step(g, dt)); fx.update(dt); },

    status(id) {
      const p = P(id);
      if (!p) return {};
      const score = `${'●'.repeat(p.wins)}${'○'.repeat(Math.max(0, R.WINS_TO_WIN - p.wins))}`;
      if (!p.inRound) return { score, badge: 'NEXT ROUND', overlay: { title: 'Next round', sub: "You'll jump in when this round ends." } };
      const badge = p.alive ? 'IN' : 'OUT', badgeClass = p.alive ? 'good' : 'bad';
      if (g.phase === 'play' && !p.alive) return { score, badge, badgeClass, overlay: { title: "💥 You're out!", sub: 'Watch the TV — next round soon.' } };
      if (g.phase === 'roundover') {
        const w = g.roundWinner != null ? P(g.roundWinner) : null;
        if (w === p) return { score, badge, badgeClass, overlay: { title: '🏆 You won the round!', sub: `${p.wins} of ${R.WINS_TO_WIN}` } };
        return { score, badge, badgeClass, overlay: { title: w ? `${w.name} won the round` : 'Round over', sub: 'Get ready…' } };
      }
      return { score, badge, badgeClass, overlay: null };
    },

    draw(ctx, W, H, t) {
      spaceBackground(ctx, W, H, t);
      const S = (Math.min(W, H) * 0.44) / R.ARENA_START;
      ctx.save();
      ctx.translate(W / 2, H / 2);
      const Rr = g.arena * S;
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath(); ctx.ellipse(0, Rr * 0.08 + 18, Rr * 1.02, Rr * 1.02, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#2a2550';
      ctx.beginPath(); ctx.arc(0, 14, Rr, 0, 7); ctx.fill();
      const top = ctx.createRadialGradient(0, -Rr * 0.3, Rr * 0.1, 0, 0, Rr);
      top.addColorStop(0, '#6b62c9'); top.addColorStop(1, '#3d3585');
      ctx.fillStyle = top;
      ctx.beginPath(); ctx.arc(0, 0, Rr, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 2;
      for (let r = 2; r < g.arena; r += 2) { ctx.beginPath(); ctx.arc(0, 0, r * S, 0, 7); ctx.stroke(); }
      const shrinking = g.phase === 'play' && g.arena < R.ARENA_START - 0.01;
      ctx.strokeStyle = shrinking ? `rgba(255,80,110,${0.6 + 0.4 * Math.sin(t * 8)})` : 'rgba(170,160,255,0.7)';
      ctx.lineWidth = shrinking ? 6 : 4;
      ctx.beginPath(); ctx.arc(0, 0, Rr, 0, 7); ctx.stroke();

      if (g.power) {
        const px = g.power.x * S, py = g.power.y * S, pr = (0.45 + 0.07 * Math.sin(t * 6)) * S;
        const glow = ctx.createRadialGradient(px, py, 0, px, py, pr * 2.2);
        glow.addColorStop(0, 'rgba(255,240,120,0.9)'); glow.addColorStop(1, 'rgba(255,240,120,0)');
        ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(px, py, pr * 2.2, 0, 7); ctx.fill();
        star(ctx, px, py, pr, t * 2, '#fff27a');
      }

      const leader = Math.max(0, ...[...g.players.values()].map((p) => p.wins));
      const blobs = [...g.players.values()].filter((p) => p.inRound).sort((a, b) => (a.alive - b.alive) || (a.y - b.y));
      for (const p of blobs) drawBlob(ctx, p, S, t, leader > 0 && p.wins === leader);
      fx.draw(ctx, (x) => x * S, (y) => y * S);
      ctx.restore();
      if (g.phase !== 'lobby') drawHud(ctx, W, H);
    },
  };
}

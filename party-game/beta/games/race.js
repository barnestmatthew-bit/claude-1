// Turbo Tumble on the TV: drawing, sound and phone feedback around race-rules.js.
import * as R from './race-rules.js';
import { WORLD_W, WORLD_H, edgeLine } from './race-tracks.js';
import { snapshot } from './race-mirror.js';
import { Particles, shade, esc, ordinal } from '../fx.js';

export const meta = {
  id: 'race',
  name: 'Turbo Tumble',
  emoji: '🏎️',
  tagline: 'Kart racing with rockets, oil and bombs',
  howto: 'Karts drive themselves · drag the wheel to steer (or tilt your phone), hold <b>BRAKE</b> · grab <b>✦ crystals</b> and press <b>ITEM</b> · 3 races, most points wins',
  button: 'ITEM',
  stick: 'steer',
  stickLabel: 'STEER',
  stickHint: 'drag ◀ ▶ to steer',
  syncEvery: 1000,
  pov: true, // phones can show their own 3D driver view
};

// Scenery comes with the track (race-tracks.js); kept as a function for the views.
export const scenery = (track) => track.scenery;

// The race itself: rules, sounds, phone feedback. `makeView(g, api)` supplies the
// picture: {fx: {burst, puff}, update(dt), draw(ctx, W, H, t), dispose?()}.
export function createRaceGame(api, gameMeta, makeView) {
  const g = R.createRace();
  const P = (id) => g.players.get(id);
  const view = makeView(g, api);
  let lastPadSound = 0;
  let engineT = 0;

  function resultsTable(rows) {
    return `<table class="scores">${rows.map((r) => {
      const p = P(r.id);
      const time = r.time != null ? `${r.time.toFixed(1)}s` : 'DNF';
      const best = r.bestLap ? `best lap ${r.bestLap.toFixed(1)}s` : '';
      return `<tr><td>${ordinal(r.place)}</td><td><span class="dot" style="background:${p.color}"></span>${esc(p.name)}</td><td>${time}</td><td class="muted">${best}</td><td>+${r.points}</td><td>${p.points} pts</td></tr>`;
    }).join('')}</table>`;
  }

  function handle(events) {
    let sync = false;
    for (const e of events) {
      switch (e.type) {
        case 'tick': api.sfx.tick(); api.banner(`<div class="count">${e.n}</div>`, 900); break;
        case 'go': api.sfx.go(); api.banner('<div class="count go">GO!</div>', 700); sync = true; break;
        case 'race': api.banner(`<div class="big">Race ${e.n} of ${R.RACES}</div><div class="sub">${esc(g.track.name)}</div>`, 1800); sync = true; break;
        case 'lap': {
          const p = P(e.id);
          if (e.lap === R.LAPS) { api.popup(`${p.name}: FINAL LAP!`, p.color); api.sfx.lap(); }
          api.toPhone(e.id, { t: 'buzz', ms: 60 });
          sync = true;
          break;
        }
        case 'finish': {
          const p = P(e.id);
          e.place === 1 ? api.sfx.fanfare() : api.sfx.win();
          api.popup(`${p.name} finishes ${ordinal(e.place)}!`, p.color);
          view.fx.burst(p.x, p.y, '#fff', 30, 14);
          api.toPhone(e.id, { t: 'buzz', ms: [80, 50, 80] });
          sync = true;
          break;
        }
        case 'item': api.sfx.roulette(); view.fx.burst(e.x, e.y, '#9ff', 14, 10); api.toPhone(e.id, { t: 'buzz', ms: 40 }); sync = true; break;
        case 'itemready': api.sfx.power(); api.toPhone(e.id, { t: 'buzz', ms: [30, 40, 30] }); sync = true; break;
        case 'wall': {
          const s = Math.min(1, e.strength / 25);
          api.sfx.thud(s);
          view.fx.burst(e.x, e.y, '#ffd9a0', Math.round(4 + s * 10), 6);
          api.toPhone(e.id, { t: 'buzz', ms: Math.round(30 + s * 90) });
          break;
        }
        case 'bounce': api.sfx.tick(); break;
        case 'blocked': {
          const p = P(e.id);
          api.sfx.shieldHit();
          view.fx.burst(e.x, e.y, '#8fd3ff', 20, 10);
          api.popup(`${p.name}'s shield blocked it!`, p.color);
          api.toPhone(e.id, { t: 'buzz', ms: 80 });
          sync = true;
          break;
        }
        case 'box': view.fx.burst(e.x, e.y, '#9ff', 8, 8); break;
        case 'pad': {
          const now = performance.now();
          if (now - lastPadSound > 150) { api.sfx.boost(); lastPadSound = now; }
          api.toPhone(e.id, { t: 'buzz', ms: 30 });
          break;
        }
        case 'spin': {
          const p = P(e.id), by = e.by != null && e.by !== e.id ? P(e.by) : null;
          api.sfx.skid();
          const verb = { oil: 'oiled', bomb: 'bombed', missile: 'sniped', shock: 'shocked' }[e.cause] || 'hit';
          if (by) api.popup(`${by.name} ${verb} ${p.name}!`, by.color);
          api.toPhone(e.id, { t: 'buzz', ms: 300 });
          break;
        }
        case 'boom':
          api.sfx.boom(e.small ? 0.5 : 1);
          api.shake(e.small ? 4 : 9);
          view.fx.burst(e.x, e.y, '#ffb347', e.small ? 14 : 30, 18, 0.7, 5);
          view.fx.burst(e.x, e.y, '#ffffff', e.small ? 6 : 16, 8, 0.9, 7);
          break;
        case 'bump': {
          const s = Math.min(1, e.strength / 25);
          api.sfx.hit(s * 0.6);
          view.fx.burst(e.x, e.y, '#fff', 6, 6);
          api.toPhone(e.a, { t: 'buzz', ms: 30 }); api.toPhone(e.b, { t: 'buzz', ms: 30 });
          break;
        }
        case 'raceover':
          api.sfx.win();
          api.banner(`<div class="big">Race ${g.race} results</div>${resultsTable(e.results)}`, 5600);
          sync = true;
          break;
        case 'matchover': {
          const w = P(e.id);
          const rows = [...g.players.values()].filter((p) => p.lastPlace).sort((a, b) => b.points - a.points || a.lastPlace - b.lastPlace)
            .map((p, i) => `<tr><td>${ordinal(i + 1)}</td><td><span class="dot" style="background:${p.color}"></span>${esc(p.name)}</td><td>${p.points} pts</td></tr>`).join('');
          api.sfx.fanfare();
          api.banner(`<div class="big" style="color:${w ? w.color : '#fff'}">🏆 ${w ? esc(w.name) : 'Nobody'} wins the Grand Prix!</div><table class="scores">${rows}</table><div class="sub">Tap PLAY AGAIN · new players can join now</div>`, 0, 'final');
          sync = true;
          break;
        }
        case 'use': {
          const p = P(e.id);
          if (e.item === 'rocket') api.sfx.rocket();
          if (e.item === 'turbo') api.sfx.boost();
          if (e.item === 'oil') api.sfx.splat();
          if (e.item === 'bomb') api.sfx.throw();
          if (e.item === 'missile') { api.sfx.missile(); if (e.target != null) api.toPhone(e.target, { t: 'buzz', ms: [60, 60, 60, 60, 60] }); }
          if (e.item === 'shield') api.sfx.shield();
          if (e.item === 'shock') { api.sfx.shock(); api.shake(7); view.fx.burst(p.x, p.y, '#b388ff', 40, 30, 0.6, 5); }
          sync = true;
          break;
        }
      }
    }
    if (sync) api.sync();
  }


  return {
    meta: gameMeta,
    debugState: g, // used by automated tests (tv.html?debug)
    debugView: view,
    snapshot: (withNames) => snapshot(g, withNames),
    get phase() { return g.phase; },
    get matchWinner() { return g.matchWinner; },
    addPlayer: (id, name, color) => R.addPlayer(g, id, name, color),
    removePlayer: (id) => R.removePlayer(g, id),
    setConnected: (id, c) => R.setConnected(g, id, c),
    input: (id, x, y) => R.setInput(g, id, x, y),
    press(id) {
      const e = R.useItem(g, id);
      if (e) handle([e, ...(e.hits || [])]);
      return null;
    },
    canStart: () => R.canStart(g),
    start() {
      if (!R.startMatch(g)) return false;
      api.banner(`<div class="big">Race 1 of ${R.RACES}</div><div class="sub">${esc(g.track.name)}</div>`, 1800);
      return true;
    },
    toLobby: () => R.backToLobby(g),
    update(dt) {
      handle(R.step(g, dt));
      view.update(dt);
      // Engine sound follows the pack's average speed.
      engineT -= dt;
      if (engineT <= 0) {
        engineT = 0.1;
        const racing = [...g.players.values()].filter((p) => p.inRace);
        const avg = racing.length ? racing.reduce((s2, p) => s2 + Math.abs(p.speed), 0) / racing.length : 0;
        api.sfx.engine?.(g.phase === 'play' ? Math.min(1, avg / 32) : g.phase === 'countdown' ? 0.08 : 0);
      }
    },
    draw: (ctx, W, H, t) => view.draw(ctx, W, H, t),
    dispose: () => { api.sfx.engine?.(0); view.dispose?.(); },

    status(id) {
      const p = P(id);
      if (!p) return {};
      const score = `${p.points} pts`;
      const shown = R.itemShown(p);
      const button = shown === 'rolling' ? '🎰' : shown ? R.ITEMS[shown].icon + (p.item === 'turbo' && p.uses > 1 ? `×${p.uses}` : '') : 'ITEM';
      if (!p.inRace) return { score, badge: 'NEXT RACE', overlay: { title: 'Next race', sub: "You'll be on the grid for the next race." } };
      const order = R.standings(g);
      const pos = order.indexOf(p) + 1;
      if (g.phase === 'roundover') {
        const r = g.results?.find((x) => x.id === id);
        return { score, badge: ordinal(pos), overlay: { title: `${r?.place === 1 ? '🏆 ' : ''}${ordinal(r?.place || pos)} place`, sub: `+${r?.points ?? 0} pts · ${p.points} total` } };
      }
      if (p.finished) return { score, badge: `🏁 ${ordinal(p.place)}`, badgeClass: 'good', button, overlay: { title: `🏁 You finished ${ordinal(p.place)}!`, sub: 'Waiting for the others…' } };
      if (g.phase === 'countdown') return { score, badge: 'READY', button, overlay: null };
      return { score, badge: `${ordinal(pos)} · Lap ${R.lapOf(p)}/${R.LAPS}`, badgeClass: pos === 1 ? 'good' : '', button, buttonOff: !p.item || p.roll > 0, overlay: null };
    },
  };
}

export const create = (api) => createRaceGame(api, meta, overheadView);

// ---------- the overhead (whole track on one screen) view ----------
function overheadView(g, api) {
  const fx = new Particles();
  const L = { S: 1, ox: 0, oy: 0, panel: 0 };
  const X = (x) => L.ox + x * L.S, Y = (y) => L.oy + y * L.S;

  function drawTrack(ctx, t) {
    const tr = g.track, S = L.S;
    // Grass with mowing stripes.
    ctx.fillStyle = tr.grass;
    ctx.fillRect(X(0), Y(0), WORLD_W * S, WORLD_H * S);
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    for (let x = 0; x < WORLD_W; x += 16) ctx.fillRect(X(x), Y(0), 8 * S, WORLD_H * S);
    const desert = tr.name.startsWith('Desert');
    for (const s of scenery(tr)) {
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath(); ctx.ellipse(X(s.x + 0.4), Y(s.y + 0.6), s.r * S, s.r * S * 0.7, 0, 0, 7); ctx.fill();
      ctx.fillStyle = desert ? (s.k > 0.5 ? '#a8834a' : '#5f9a4a') : (s.k > 0.3 ? shade(tr.grass, -0.35) : '#7d7f86');
      ctx.beginPath(); ctx.arc(X(s.x), Y(s.y), s.r * S, 0, 7); ctx.fill();
    }
    const path = new Path2D();
    tr.pts.forEach((p, i) => (i ? path.lineTo(X(p.x), Y(p.y)) : path.moveTo(X(p.x), Y(p.y))));
    path.closePath();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.lineWidth = (tr.width + 1.6) * S; ctx.strokeStyle = '#e63946'; ctx.stroke(path);
    ctx.setLineDash([1.6 * S, 1.6 * S]); ctx.strokeStyle = '#fff'; ctx.stroke(path); ctx.setLineDash([]);
    ctx.lineWidth = tr.width * S; ctx.strokeStyle = '#4a4d57'; ctx.stroke(path);
    // Barriers along both edges.
    for (const side of [-1, 1]) {
      const wall = new Path2D();
      edgeLine(tr, side * tr.wall).forEach((q, i) => (i ? wall.lineTo(X(q.x), Y(q.y)) : wall.moveTo(X(q.x), Y(q.y))));
      wall.closePath();
      ctx.lineWidth = Math.max(3, 0.9 * S); ctx.strokeStyle = '#2b2d36'; ctx.stroke(wall);
      ctx.lineWidth = Math.max(1.5, 0.45 * S); ctx.strokeStyle = '#e8ebf2'; ctx.stroke(wall);
    }
    ctx.lineWidth = 0.35 * S; ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.setLineDash([2.5 * S, 2.5 * S]); ctx.stroke(path); ctx.setLineDash([]);

    // Start / finish line: checkers across the road.
    const s0 = tr.pts[0], sq = tr.width / 8;
    ctx.save();
    ctx.translate(X(s0.x), Y(s0.y)); ctx.rotate(Math.atan2(s0.ty, s0.tx));
    for (let r = 0; r < 2; r++) for (let c = 0; c < 8; c++) {
      ctx.fillStyle = (r + c) % 2 ? '#111' : '#fff';
      ctx.fillRect((r - 1) * sq * S, (c * sq - tr.width / 2) * S, sq * S, sq * S);
    }
    ctx.restore();

    // Boost pads.
    for (const pad of tr.pads) {
      ctx.save();
      ctx.translate(X(pad.x), Y(pad.y)); ctx.rotate(pad.a);
      ctx.fillStyle = '#ff9f1c';
      ctx.beginPath(); ctx.roundRect(-3 * S, -2.2 * S, 6 * S, 4.4 * S, 0.8 * S); ctx.fill();
      for (let k = 0; k < 3; k++) {
        ctx.globalAlpha = 0.45 + 0.55 * Math.max(0, Math.sin(t * 8 - k * 1.2));
        ctx.fillStyle = '#fff6c2';
        ctx.beginPath();
        const x0 = (-2 + k * 1.6) * S;
        ctx.moveTo(x0, -1.4 * S); ctx.lineTo(x0 + 1.1 * S, 0); ctx.lineTo(x0, 1.4 * S); ctx.lineTo(x0 - 0.5 * S, 1.4 * S); ctx.lineTo(x0 + 0.6 * S, 0); ctx.lineTo(x0 - 0.5 * S, -1.4 * S);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    // Item crystals.
    tr.boxes.forEach((b, i) => {
      if (!b.active) return;
      const r = 1.25 * S, bob = Math.sin(t * 3 + i) * 0.2 * S;
      ctx.save();
      ctx.translate(X(b.x), Y(b.y) + bob);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath(); ctx.ellipse(0, r * 1.1 - bob, r * 0.8, r * 0.3, 0, 0, 7); ctx.fill();
      ctx.rotate(Math.sin(t * 2 + i) * 0.3);
      const hue = (t * 90 + i * 40) % 360;
      const grad = ctx.createLinearGradient(-r, -r, r, r);
      grad.addColorStop(0, `hsl(${hue},90%,80%)`); grad.addColorStop(1, `hsl(${(hue + 80) % 360},90%,55%)`);
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.moveTo(0, -r * 1.2); ctx.lineTo(r * 0.8, 0); ctx.lineTo(0, r * 1.2); ctx.lineTo(-r * 0.8, 0); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.restore();
    });
  }

  function drawKart(ctx, p, t, place) {
    const S = L.S;
    const x = X(p.x), y = Y(p.y);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(p.a);
    ctx.scale(1.3, 1.3); // drawn a bit larger than the hitbox, to read well from the couch
    // Boost flame.
    if (p.boostT > 0) {
      const f = 1 + Math.random() * 0.6;
      ctx.fillStyle = '#ffd23f';
      ctx.beginPath(); ctx.moveTo(-1.7 * S, -0.7 * S); ctx.lineTo(-(2.6 + f * 1.4) * S, 0); ctx.lineTo(-1.7 * S, 0.7 * S); ctx.fill();
      ctx.fillStyle = '#ff6b35';
      ctx.beginPath(); ctx.moveTo(-1.7 * S, -0.4 * S); ctx.lineTo(-(2.2 + f * 0.8) * S, 0); ctx.lineTo(-1.7 * S, 0.4 * S); ctx.fill();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.roundRect(-1.6 * S, -1.0 * S + 0.35 * S, 3.4 * S, 2.2 * S, 0.6 * S); ctx.fill();
    // Wheels.
    ctx.fillStyle = '#1b1b22';
    for (const [wx, wy] of [[-1.1, -1.15], [-1.1, 0.75], [0.8, -1.15], [0.8, 0.75]]) ctx.fillRect(wx * S, wy * S, 0.8 * S, 0.4 * S);
    // Body.
    const body = ctx.createLinearGradient(0, -1 * S, 0, 1 * S);
    body.addColorStop(0, shade(p.color, 0.25)); body.addColorStop(1, shade(p.color, -0.25));
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.roundRect(-1.6 * S, -0.95 * S, 3.3 * S, 1.9 * S, 0.7 * S); ctx.fill();
    ctx.strokeStyle = shade(p.color, -0.5); ctx.lineWidth = Math.max(1, 0.12 * S); ctx.stroke();
    ctx.fillStyle = shade(p.color, -0.45);
    ctx.fillRect(1.45 * S, -0.75 * S, 0.3 * S, 1.5 * S); // front bumper
    // Driver: a little blob with eyes looking ahead.
    ctx.fillStyle = shade(p.color, 0.45);
    ctx.beginPath(); ctx.arc(-0.25 * S, 0, 0.75 * S, 0, 7); ctx.fill();
    for (const s of [-1, 1]) {
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0.15 * S, s * 0.3 * S, 0.24 * S, 0, 7); ctx.fill();
      ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(0.25 * S, s * 0.3 * S, 0.12 * S, 0, 7); ctx.fill();
    }
    ctx.restore();

    // Name + place tag (not rotated).
    const fs = Math.max(12, Math.round(1.6 * S));
    ctx.font = `800 ${fs}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    const label = p.finished ? `🏁 ${p.name}` : `${place} ${p.name}`;
    ctx.strokeText(label, x, y - 2.6 * S);
    ctx.fillStyle = '#fff'; ctx.fillText(label, x, y - 2.6 * S);
    if (!p.connected) { ctx.fillStyle = '#ffb4b4'; ctx.fillText('reconnecting…', x, y + 3.2 * S); }
  }

  function drawPanel(ctx, W, H) {
    const pw = L.panel, x0 = W - pw, fs = Math.max(12, Math.round(H * 0.026));
    ctx.fillStyle = 'rgba(10,9,24,0.82)';
    ctx.fillRect(x0, 0, pw, H);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fff';
    ctx.font = `900 ${Math.round(fs * 1.15)}px system-ui, sans-serif`;
    ctx.fillText(g.phase === 'lobby' ? 'TURBO TUMBLE' : `RACE ${g.race}/${R.RACES}`, x0 + 14, 14 + fs * 1.2);
    ctx.font = `600 ${Math.round(fs * 0.8)}px system-ui, sans-serif`;
    ctx.fillStyle = '#a39fc7';
    ctx.fillText(`${g.track.name} · ${R.LAPS} laps`, x0 + 14, 18 + fs * 2.2);
    ctx.fillText(`Room ${api.roomCode()}`, x0 + 14, 20 + fs * 3.1);
    let y = 30 + fs * 4.5;
    const list = g.phase === 'lobby' ? [] : R.standings(g);
    list.forEach((p, i) => {
      ctx.globalAlpha = p.connected ? 1 : 0.45;
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.roundRect(x0 + 10, y - fs, pw - 20, fs * 1.55, 8); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath(); ctx.roundRect(x0 + 10, y - fs, pw - 20, fs * 1.55, 8); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = `900 ${fs}px system-ui, sans-serif`;
      ctx.fillText(String(i + 1), x0 + 18, y + fs * 0.1);
      ctx.font = `700 ${fs}px system-ui, sans-serif`;
      ctx.fillText(p.name, x0 + 18 + fs * 1.3, y + fs * 0.1);
      ctx.textAlign = 'right';
      ctx.font = `700 ${Math.round(fs * 0.8)}px system-ui, sans-serif`;
      const shown = R.itemShown(p);
      const right = p.finished ? '🏁' : `${shown === 'rolling' ? '🎰 ' : shown ? R.ITEMS[shown].icon + ' ' : ''}L${R.lapOf(p)}`;
      ctx.fillText(right, x0 + pw - 18, y + fs * 0.1);
      ctx.textAlign = 'left';
      y += fs * 1.85;
    });
    ctx.globalAlpha = 1;
    if (g.phase === 'play' && g.endIn != null) {
      ctx.fillStyle = '#ffd23f';
      ctx.font = `800 ${fs}px system-ui, sans-serif`;
      ctx.fillText(`Race ends in ${Math.ceil(g.endIn)}s`, x0 + 14, y + fs * 0.6);
      y += fs * 2;
    }
    if (g.phase !== 'lobby') {
      ctx.fillStyle = '#a39fc7';
      ctx.font = `700 ${Math.round(fs * 0.8)}px system-ui, sans-serif`;
      ctx.fillText('POINTS', x0 + 14, y + fs);
      y += fs * 1.8;
      [...g.players.values()].filter((p) => p.lastPlace || p.inRace).sort((a, b) => b.points - a.points).forEach((p) => {
        ctx.fillStyle = p.color;
        ctx.fillText(p.name, x0 + 14, y);
        ctx.textAlign = 'right'; ctx.fillStyle = '#fff';
        ctx.fillText(`${p.points}`, x0 + pw - 18, y);
        ctx.textAlign = 'left';
        y += fs * 1.2;
      });
    }
  }

  return {
    fx,
    update(dt) {
      for (const p of g.players.values()) {
        if (!p.inRace || Math.abs(p.speed) < 4) continue;
        if (!p.onTrack && Math.random() < 0.5) fx.puff(p.x - Math.cos(p.a) * 1.6, p.y - Math.sin(p.a) * 1.6, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, g.track.name.startsWith('Desert') ? '#e8cf96' : '#c9b48a', 0.5, 3);
        if (p.spinT > 0 && Math.random() < 0.6) fx.puff(p.x, p.y, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4, '#ddd', 0.6, 4);
      }
      fx.update(dt);
    },
    draw(ctx, W, H, t) {
      L.panel = Math.max(170, Math.round(W * 0.2));
      const pad = Math.round(Math.min(W, H) * 0.02);
      const aw = W - L.panel - pad * 2, ah = H - pad * 2;
      L.S = Math.min(aw / WORLD_W, ah / WORLD_H);
      L.ox = pad + (aw - WORLD_W * L.S) / 2;
      L.oy = pad + (ah - WORLD_H * L.S) / 2;
      ctx.fillStyle = shade(g.track.grass, -0.55);
      ctx.fillRect(0, 0, W, H);
      drawTrack(ctx, t);
      for (const h of g.hazards) {
        ctx.fillStyle = '#121218';
        ctx.beginPath(); ctx.ellipse(X(h.x), Y(h.y), 2.2 * L.S, 1.6 * L.S, h.x, 0, 7); ctx.fill();
        ctx.fillStyle = 'rgba(140,120,255,0.25)';
        ctx.beginPath(); ctx.ellipse(X(h.x) - 0.5 * L.S, Y(h.y) - 0.4 * L.S, 1 * L.S, 0.5 * L.S, h.x, 0, 7); ctx.fill();
      }
      const order = g.phase === 'lobby' ? [] : R.standings(g);
      const karts = [...order].sort((a, b) => a.y - b.y);
      for (const p of karts) drawKart(ctx, p, t, order.indexOf(p) + 1);
      for (const m of g.missiles) {
        ctx.save();
        ctx.translate(X(m.x), Y(m.y)); ctx.rotate(m.a);
        ctx.fillStyle = 'rgba(255,200,120,0.5)'; ctx.fillRect(-3 * L.S, -0.25 * L.S, 2.4 * L.S, 0.5 * L.S);
        ctx.fillStyle = '#ff4d6d';
        ctx.beginPath(); ctx.moveTo(1.2 * L.S, 0); ctx.lineTo(-0.8 * L.S, -0.6 * L.S); ctx.lineTo(-0.8 * L.S, 0.6 * L.S); ctx.fill();
        ctx.restore();
      }
      for (const b of g.blasts) {
        ctx.strokeStyle = b.kind === 'shock' ? `rgba(179,136,255,${b.t * 1.6})` : `rgba(255,179,71,${b.t * 1.8})`;
        ctx.lineWidth = 4;
        const grow = b.kind === 'shock' ? 1 - b.t / 0.6 : 1 - b.t / 0.5;
        ctx.beginPath(); ctx.arc(X(b.x), Y(b.y), b.r * L.S * (0.3 + 0.7 * grow), 0, 7); ctx.stroke();
      }
      for (const p of g.players.values()) {
        if (!p.inRace || p.shieldT <= 0) continue;
        ctx.strokeStyle = `rgba(143,211,255,${0.5 + 0.4 * Math.sin(t * 8)})`;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(X(p.x), Y(p.y), 2.6 * L.S, 0, 7); ctx.stroke();
      }
      for (const b of g.bombs) {
        ctx.fillStyle = '#111';
        ctx.beginPath(); ctx.arc(X(b.x), Y(b.y), 1 * L.S, 0, 7); ctx.fill();
        ctx.fillStyle = Math.sin(t * 40) > 0 ? '#ffd23f' : '#ff4d6d';
        ctx.beginPath(); ctx.arc(X(b.x) + 0.6 * L.S, Y(b.y) - 0.7 * L.S, 0.35 * L.S, 0, 7); ctx.fill();
      }
      fx.draw(ctx, X, Y);
      drawPanel(ctx, W, H);
    },
  };
}

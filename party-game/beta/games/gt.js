// Apex GT on the TV: race rules + sound + phone feedback around gt-rules.js,
// drawn by gt3d.js. Each phone draws its own driver's view (My view); the TV
// shows a TV-style broadcast, plus a split screen for anyone not using My view.
import * as R from './gt-rules.js';
import { snapshot, withAck } from './gt-mirror.js';
import { gtView } from './gt3d.js';
import { esc, ordinal } from '../fx.js';

export const meta = {
  id: 'gt',
  name: 'Apex GT',
  emoji: '🏁',
  tagline: 'Real racing: grip, braking points, slipstream',
  howto: 'Your phone shows <b>your own car</b> · steer with the wheel (or tilt), hold <b>GAS</b> and <b>BRAKE</b> · brake before corners, follow close to slipstream · stuck? press <b>RESET</b> · AI drivers fill the grid · 3 races, most points wins',
  button: 'RESET',
  stick: 'steer',
  stickLabel: 'STEER',
  stickHint: 'drag ◀ ▶ to steer',
  syncEvery: 1000,
  pedals: true,
  pov: 'gt',        // phones draw their own view with gt-pov.js
  povDefault: true, // …and do so unless switched off
};

const fmt = (s) => { const m = Math.floor(s / 60), r = s - m * 60; return `${m}:${r < 10 ? '0' : ''}${r.toFixed(2)}`; };

export function create(api) {
  const g = R.createGt();
  const P = (id) => g.players.get(id);
  // Players watching their own phone don't need a slice of the TV.
  const view = gtView(g, { splitIds: () => new Set([...g.players.values()].filter((p) => !p.ai && !api.povIds?.().has(p.id)).map((p) => p.id)) });
  let engineT = 0, fastest = 0;

  function results(rows) {
    return `<table class="scores">${rows.map((r) => {
      const p = P(r.id);
      return `<tr><td>${ordinal(r.place)}</td><td><span class="dot" style="background:${p.color}"></span>${esc(p.name)}</td><td>${r.time != null ? fmt(r.time) : 'DNF'}</td><td class="muted">${r.bestLap ? `best ${fmt(r.bestLap)}` : ''}</td><td>+${r.points}</td><td>${p.points} pts</td></tr>`;
    }).join('')}</table>`;
  }

  function handle(events) {
    let sync = false;
    for (const e of events) {
      switch (e.type) {
        case 'tick': api.sfx.tick(); break;
        case 'go': api.sfx.go(); sync = true; break;
        case 'race': api.banner(`<div class="big">Race ${e.n} of ${R.RACES}</div><div class="sub">${esc(g.track.name)}</div>`, 2200); fastest = 0; sync = true; break;
        case 'lap': {
          const p = P(e.id);
          if (!fastest || e.time < fastest) { fastest = e.time; api.popup(`⏱ Fastest lap: ${p.name} ${fmt(e.time)}`, p.color); }
          if (e.lap === g.track.laps) { api.popup(`${p.name}: FINAL LAP`, p.color); api.sfx.lap(); }
          api.toPhone(e.id, { t: 'buzz', ms: 50 });
          sync = true;
          break;
        }
        case 'finish': {
          const p = P(e.id);
          e.place === 1 ? api.sfx.fanfare() : api.sfx.win();
          api.popup(`🏁 ${p.name} finishes ${ordinal(e.place)}`, p.color);
          api.toPhone(e.id, { t: 'buzz', ms: [80, 50, 80] });
          sync = true;
          break;
        }
        case 'wall': {
          const s = Math.min(1, e.strength / 20);
          if (s > 0.25) api.sfx.thud(s);
          view.fx.burst(e.x, e.y, '#ffe0a0', Math.round(3 + s * 12), 8);
          api.toPhone(e.id, { t: 'buzz', ms: Math.round(25 + s * 120) });
          break;
        }
        case 'bump': {
          const s = Math.min(1, e.strength / 12);
          api.sfx.hit(0.2 + s * 0.5);
          api.toPhone(e.a, { t: 'buzz', ms: 40 }); api.toPhone(e.b, { t: 'buzz', ms: 40 });
          break;
        }
        case 'reset': api.sfx.respawn(); sync = true; break;
        case 'drift': {
          const p = P(e.id);
          if (e.pts >= 600) api.popup(`${p.name}: ${e.pts.toLocaleString()} pt drift!`, p.color);
          api.toPhone(e.id, { t: 'buzz', ms: 30 });
          break;
        }
        case 'raceover':
          api.sfx.win();
          api.banner(`<div class="big">${esc(g.track.name)}: results</div>${results(e.results)}`, 6600);
          sync = true;
          break;
        case 'matchover': {
          const w = P(e.id);
          const rows = [...g.players.values()].filter((p) => p.lastPlace).sort((a, b) => b.points - a.points || a.lastPlace - b.lastPlace)
            .map((p, i) => `<tr><td>${ordinal(i + 1)}</td><td><span class="dot" style="background:${p.color}"></span>${esc(p.name)}</td><td>${p.points} pts</td></tr>`).join('');
          api.sfx.fanfare();
          api.banner(`<div class="big" style="color:${w ? w.color : '#fff'}">🏆 ${w ? esc(w.name) : 'Nobody'} is champion!</div><table class="scores">${rows}</table><div class="sub">Tap PLAY AGAIN · new players can join now</div>`, 0, 'final');
          sync = true;
          break;
        }
      }
    }
    if (sync) api.sync();
  }

  return {
    meta,
    debugState: g,
    debugView: view,
    snapshot: (withNames) => snapshot(g, withNames),
    snapshotFor: (snap, id) => withAck(snap, P(id)),
    get phase() { return g.phase; },
    get matchWinner() { return g.matchWinner; },
    get matchWinnerName() { return g.matchWinner != null ? P(g.matchWinner)?.name : null; }, // may be an AI driver
    addPlayer: (id, name, color) => R.addPlayer(g, id, name, color),
    removePlayer: (id) => R.removePlayer(g, id),
    setConnected: (id, c) => R.setConnected(g, id, c),
    input: (id, x, y, m) => R.setInput(g, id, x, y, m || {}),
    press(id) {
      const e = R.resetCar(g, id);
      if (e) { handle([e]); return { cooldown: e.cooldown }; }
      return null;
    },
    canStart: () => R.canStart(g),
    start() {
      if (!R.startMatch(g)) return false;
      api.banner(`<div class="big">Race 1 of ${R.RACES}</div><div class="sub">${esc(g.track.name)}</div>`, 2200);
      return true;
    },
    toLobby: () => R.backToLobby(g),
    update(dt) {
      handle(R.step(g, dt));
      // Engine sound on the TV follows the pack (each phone plays its own car).
      engineT -= dt;
      if (engineT <= 0) {
        engineT = 0.1;
        const racing = [...g.players.values()].filter((p) => p.inRace);
        const avg = racing.length ? racing.reduce((s, p) => s + p.car.rpm, 0) / racing.length : 0;
        api.sfx.engine?.(g.phase === 'play' || g.phase === 'countdown' ? Math.min(1, avg / 7600) : 0);
      }
    },
    draw: (ctx, W, H, t) => view.draw(ctx, W, H, t),
    dispose: () => { api.sfx.engine?.(0); view.dispose(); },
    status(id) {
      const p = P(id);
      if (!p) return {};
      const score = `${p.points} pts`;
      if (!p.inRace) return { score, badge: 'NEXT RACE', overlay: { title: 'Next race', sub: "You'll be on the grid for the next race." } };
      const order = R.standings(g), pos = order.indexOf(p) + 1;
      if (g.phase === 'roundover') {
        const r = g.results?.find((x) => x.id === id);
        return { score, badge: ordinal(pos), overlay: { title: `${r?.place === 1 ? '🏆 ' : ''}${ordinal(r?.place || pos)} place`, sub: `+${r?.points ?? 0} pts · ${p.points} total` } };
      }
      if (p.finished) return { score, badge: `🏁 ${ordinal(p.place)}`, badgeClass: 'good', button: 'RESET', buttonOff: true, overlay: null };
      if (g.phase === 'countdown') return { score, badge: 'GRID', button: 'RESET', buttonOff: true, overlay: null };
      return { score, badge: `P${pos} · Lap ${R.lapOf(g, p)}/${g.track.laps}`, badgeClass: pos === 1 ? 'good' : '', button: 'RESET', overlay: null };
    },
  };
}

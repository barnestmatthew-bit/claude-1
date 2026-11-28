// Tiny synthesized sound effects (no audio files needed).
export class Sfx {
  constructor() { this.ctx = null; }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  tone(freq, dur, { type = 'sine', vol = 0.3, slide = 0, delay = 0 } = {}) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  noise(dur, vol = 0.3, freq = 800) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(this.master);
    src.start();
  }

  join() { this.tone(520, 0.12, { type: 'triangle' }); this.tone(780, 0.18, { type: 'triangle', delay: 0.1 }); }
  tick() { this.tone(440, 0.15, { type: 'square', vol: 0.15 }); }
  go() { this.tone(880, 0.35, { type: 'square', vol: 0.18 }); }
  dash() { this.noise(0.15, 0.25, 2500); }
  hit(s) { this.tone(160 + s * 80, 0.18, { type: 'sine', vol: 0.3 + s * 0.4, slide: 0.4 }); this.noise(0.08, 0.2 * s, 1500); }
  fall() { this.tone(600, 0.7, { type: 'triangle', vol: 0.25, slide: 0.15 }); }
  spawn() { this.tone(1200, 0.25, { type: 'sine', vol: 0.12 }); }
  power() { [660, 880, 1320].forEach((f, i) => this.tone(f, 0.18, { type: 'triangle', vol: 0.2, delay: i * 0.07 })); }
  win() { [523, 659, 784].forEach((f, i) => this.tone(f, 0.3, { type: 'triangle', vol: 0.22, delay: i * 0.12 })); }
  lap() { [880, 1175].forEach((f, i) => this.tone(f, 0.15, { type: 'square', vol: 0.12, delay: i * 0.1 })); }
  boost() { this.tone(300, 0.35, { type: 'sawtooth', vol: 0.12, slide: 3 }); }
  rocket() { this.noise(0.6, 0.3, 1200); this.tone(200, 0.6, { type: 'sawtooth', vol: 0.12, slide: 4 }); }
  skid() { this.noise(0.4, 0.25, 3000); this.tone(500, 0.5, { type: 'triangle', vol: 0.15, slide: 0.3 }); }
  splat() { this.noise(0.2, 0.3, 400); }
  throw() { this.tone(700, 0.2, { type: 'triangle', vol: 0.15, slide: 0.6 }); }
  boom(s = 1) { this.noise(0.8 * s, 0.6 * s, 300); this.tone(90, 0.6, { type: 'sine', vol: 0.5 * s, slide: 0.3 }); }
  thud(s = 1) { this.tone(110, 0.15, { type: 'sine', vol: 0.25 + s * 0.35, slide: 0.5 }); this.noise(0.06, 0.15 * s, 900); }
  roulette() { for (let i = 0; i < 6; i++) this.tone(900 + (i % 2) * 300, 0.06, { type: 'square', vol: 0.06, delay: i * 0.13 }); }
  missile() { this.tone(1400, 0.5, { type: 'sawtooth', vol: 0.1, slide: 0.5 }); this.noise(0.4, 0.15, 2000); }
  shield() { [520, 780, 1040].forEach((f, i) => this.tone(f, 0.25, { type: 'sine', vol: 0.15, delay: i * 0.05 })); }
  shieldHit() { this.tone(1500, 0.3, { type: 'triangle', vol: 0.25, slide: 0.6 }); }
  shock() { this.tone(60, 0.8, { type: 'sawtooth', vol: 0.3, slide: 3 }); this.noise(0.5, 0.35, 600); }
  // A low engine drone whose pitch follows how fast the pack is going (0..1); 0 = silent.
  engine(level) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (!this.eng) {
      const c = this.ctx;
      const o1 = c.createOscillator(), o2 = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
      o1.type = 'sawtooth'; o2.type = 'square';
      f.type = 'lowpass'; f.frequency.value = 500;
      g.gain.value = 0;
      o1.connect(f); o2.connect(f); f.connect(g).connect(this.master);
      o1.start(); o2.start();
      this.eng = { o1, o2, f, g };
    }
    const t = this.ctx.currentTime, e = this.eng;
    e.g.gain.setTargetAtTime(level > 0 ? 0.03 + level * 0.035 : 0, t, 0.2);
    const hz = 52 + level * 95;
    e.o1.frequency.setTargetAtTime(hz, t, 0.1);
    e.o2.frequency.setTargetAtTime(hz * 1.5 + 3, t, 0.1);
    e.f.frequency.setTargetAtTime(350 + level * 900, t, 0.1);
  }
  jump() { this.tone(300, 0.4, { type: 'triangle', vol: 0.2, slide: 2.5 }); }
  wipeout(cause) {
    if (cause === 'water') { this.noise(0.6, 0.4, 900); this.tone(400, 0.6, { type: 'sine', vol: 0.2, slide: 0.3 }); }
    else if (cause === 'gap') this.tone(700, 1.0, { type: 'triangle', vol: 0.25, slide: 0.1 });
    else { this.noise(0.7, 0.5, 400); this.tone(120, 0.6, { type: 'sawtooth', vol: 0.25, slide: 0.4 }); }
  }
  respawn() { [400, 600, 900].forEach((f, i) => this.tone(f, 0.12, { type: 'sine', vol: 0.15, delay: i * 0.06 })); }
  pew(triple) { this.tone(triple ? 900 : 1200, 0.09, { type: 'square', vol: 0.08, slide: 0.35 }); this.noise(0.05, 0.12, 3000); }
  splatHit() { this.noise(0.12, 0.3, 1200); this.tone(260, 0.1, { type: 'sine', vol: 0.2, slide: 0.6 }); }
  splatKO() { this.noise(0.4, 0.45, 700); [500, 380, 260].forEach((f, i) => this.tone(f, 0.15, { type: 'triangle', vol: 0.2, delay: i * 0.07 })); }
  fanfare() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone(f, 0.35, { type: 'square', vol: 0.12, delay: i * 0.14 })); }
}

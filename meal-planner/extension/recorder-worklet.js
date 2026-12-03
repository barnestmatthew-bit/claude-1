// Runs on the audio thread: mixes each block of the tab's sound to mono and hands it to the offscreen page.
class EarsRecorder extends AudioWorkletProcessor {
  constructor() {
    super(); this.buf = []; this.n = 0;
    this.port.onmessage = () => { this.port.postMessage({ last: this.buf }); this.buf = []; this.n = 0; }; // stop: send the rest
  }
  process(inputs) {
    const chans = inputs[0];
    if (chans && chans.length) {
      const len = chans[0].length, m = new Float32Array(len);
      for (const d of chans) for (let k = 0; k < len; k++) m[k] += d[k] / chans.length;
      this.buf.push(m); this.n += len;
      if (this.n >= 16384) { this.port.postMessage(this.buf); this.buf = []; this.n = 0; } // ~0.35 s at 48 kHz
    }
    return true;
  }
}
registerProcessor('ears-recorder', EarsRecorder);

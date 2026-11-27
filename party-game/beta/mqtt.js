// A tiny MQTT 3.1.1 client over WebSockets (QoS 0 only): just enough to pass
// game messages through a public message relay when a direct connection
// between devices isn't possible.

const enc = new TextEncoder();
const dec = new TextDecoder();

function varint(n) {
  const out = [];
  do {
    let b = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) b |= 128;
    out.push(b);
  } while (n > 0);
  return out;
}
const str = (s) => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
const packet = (type, body) => new Uint8Array([type, ...varint(body.length), ...body]);

export class Mqtt {
  constructor(url) {
    this.url = url;
    this.handlers = new Map(); // topic -> fn(payloadString)
    this.buf = new Uint8Array(0);
    this.nextId = 1;
    this.onclose = null;
    this.open = false;
  }

  // Resolves once the broker accepts us; rejects on failure or after `timeout` ms.
  connect(timeout = 6000) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const done = (err) => { if (settled) return; settled = true; clearTimeout(timer); err ? reject(err) : resolve(this); };
      const timer = setTimeout(() => { done(new Error('timeout')); this.close(); }, timeout);
      let ws;
      try { ws = new WebSocket(this.url, 'mqtt'); } catch (e) { done(e); return; }
      ws.binaryType = 'arraybuffer';
      this.ws = ws;
      ws.onopen = () => {
        const id = 'cc' + Math.random().toString(36).slice(2, 14);
        // Protocol "MQTT" level 4, clean session, keepalive 30s.
        ws.send(packet(0x10, [...str('MQTT'), 4, 0x02, 0, 30, ...str(id)]));
      };
      ws.onmessage = (e) => {
        const chunk = new Uint8Array(e.data);
        const merged = new Uint8Array(this.buf.length + chunk.length);
        merged.set(this.buf); merged.set(chunk, this.buf.length);
        this.buf = merged;
        this.parse((type, body) => {
          if (type === 0x20) { // CONNACK
            if (body[1] === 0) {
              this.open = true;
              this.ping = setInterval(() => this.raw(new Uint8Array([0xc0, 0])), 20000);
              done();
            } else done(new Error('refused'));
          } else if ((type & 0xf0) === 0x30) { // PUBLISH
            const tl = (body[0] << 8) | body[1];
            const topic = dec.decode(body.subarray(2, 2 + tl));
            let off = 2 + tl;
            if ((type & 0x06) !== 0) off += 2; // packet id for QoS > 0
            const fn = this.handlers.get(topic);
            if (fn) fn(dec.decode(body.subarray(off)));
          }
        });
      };
      ws.onerror = () => done(new Error('error'));
      ws.onclose = () => {
        const was = this.open;
        this.open = false;
        clearInterval(this.ping);
        done(new Error('closed'));
        if (was && this.onclose) this.onclose();
      };
    });
  }

  parse(onPacket) {
    for (;;) {
      if (this.buf.length < 2) return;
      let len = 0, mult = 1, i = 1, b;
      do {
        if (i >= this.buf.length) return;
        b = this.buf[i++];
        len += (b & 127) * mult;
        mult *= 128;
      } while (b & 128);
      if (this.buf.length < i + len) return;
      const type = this.buf[0];
      const body = this.buf.slice(i, i + len);
      this.buf = this.buf.slice(i + len);
      onPacket(type, body);
    }
  }

  raw(bytes) { if (this.ws && this.ws.readyState === 1) this.ws.send(bytes); }

  subscribe(topic, fn) {
    this.handlers.set(topic, fn);
    const id = this.nextId++ & 0xffff || 1;
    this.raw(packet(0x82, [id >> 8, id & 255, ...str(topic), 0]));
  }

  publish(topic, message) {
    this.raw(packet(0x30, [...str(topic), ...enc.encode(message)]));
  }

  close() {
    this.open = false;
    clearInterval(this.ping);
    try { this.raw(new Uint8Array([0xe0, 0])); this.ws?.close(); } catch { /* already closed */ }
  }
}

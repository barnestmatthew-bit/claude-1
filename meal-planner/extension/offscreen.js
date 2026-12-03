// The offscreen page: hears the clicked tab's sound (quietly, in Silent mode), keeps the whole clip, and on stop
// sends it as one 16 kHz mono WAV to the meal planner, which reads the words with Whisper on the Mac.
const QUIET_RMS = 0.002;
let rec = null;

function send(m) { return chrome.runtime.sendMessage({ target: 'background', ...m }).catch(() => {}); }

async function start({ id, streamId, maxMs, silent, planner, credit }) {
  if (rec) await stop(false);
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: streamId } }, video: false });
  const ctx = new AudioContext();
  await ctx.audioWorklet.addModule('recorder-worklet.js');
  const src = ctx.createMediaStreamSource(stream);
  if (!silent) src.connect(ctx.destination); // capturing a tab mutes it; Silent off plays it through as well
  const node = new AudioWorkletNode(ctx, 'ears-recorder', { numberOfOutputs: 0 });
  rec = { id, planner, credit, stream, ctx, src, node, chunks: [], rate: ctx.sampleRate };
  node.port.onmessage = (e) => {
    if (!rec) return;
    if (Array.isArray(e.data)) rec.chunks.push(...e.data);
    else if (e.data && e.data.last) { rec.chunks.push(...e.data.last); rec.flushed?.(); }
  };
  src.connect(node);
  rec.timer = setTimeout(() => stop(true), maxMs);
}

async function stop(auto) {
  if (!rec) return;
  const r = rec;
  clearTimeout(r.timer);
  await new Promise((done) => { r.flushed = done; r.node.port.postMessage('flush'); setTimeout(done, 500); });
  rec = null;
  try { r.src.disconnect(); r.node.disconnect(); } catch {}
  r.stream.getTracks().forEach((t) => t.stop());
  try { await r.ctx.close(); } catch {}
  const pcm = RE.downsample(RE.join(r.chunks), r.rate);
  const seconds = pcm.length / 16000;
  if (seconds < 1.5) return send({ type: 'done', id: r.id, auto, error: 'That was too short to hear anything. Let the video play for a few seconds before stopping.' });
  if (RE.rms(pcm) < QUIET_RMS) return send({ type: 'done', id: r.id, auto, error: "Recipe Ears didn't hear any sound. Is the video playing, and not muted in TikTok?" });
  await send({ type: 'sending', id: r.id, seconds: Math.round(seconds) });
  await send({ type: 'done', id: r.id, auto, seconds: Math.round(seconds), ...(await upload(r, RE.wav(pcm))) });
}

// One POST to the planner. The extension has permission for the planner's address, so the planner's own
// sign-in cookie goes with it: no keys or passwords live in the extension.
async function upload(r, wav) {
  const q = new URLSearchParams({ url: r.credit.url || '' });
  if (r.credit.caption) q.set('text', r.credit.caption.slice(0, 3000));
  if (r.credit.author) q.set('author', r.credit.author);
  try {
    const res = await fetch(r.planner + '/api/tiktok/audio?' + q, { method: 'POST', credentials: 'include', headers: { 'content-type': 'audio/wav' }, body: wav });
    const j = await res.json().catch(() => ({}));
    if (res.status === 202 && j.id) return { job: j.id };
    if (res.status === 401) return { signIn: true, error: 'Sign in to Meal Planner in this browser, then click Recipe Ears again.' };
    return { error: j.error || `Meal Planner answered ${res.status}.` };
  } catch (e) {
    return { error: `Couldn't reach Meal Planner at ${r.planner} (${(e && e.message) || e}). Is the Mac awake and Tailscale on?` };
  }
}

chrome.runtime.onMessage.addListener((msg, _s, reply) => {
  if (!msg || msg.target !== 'offscreen') return;
  (async () => {
    if (msg.type === 'start') { await start(msg); return { ok: true }; }
    if (msg.type === 'stop') { await stop(false); return { ok: true }; }
    return { ok: false };
  })().then(reply, (e) => reply({ ok: false, error: String((e && e.message) || e) }));
  return true;
});

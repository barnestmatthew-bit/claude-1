// TikTok → recipe.
//
// 1. yt-dlp downloads the video, its caption/description and any subtitles.
// 2. The speech is transcribed: TikTok's own captions if present, otherwise a
//    local Whisper model (faster-whisper or openai-whisper, if installed).
// 3. ffmpeg samples frames; Tesseract OCR reads on-screen text from them (many
//    recipe videos show the ingredient list as overlays and never say it).
// 4. A recipe engine turns caption + transcript + on-screen text into a
//    structured recipe with gram amounts and macros. The best available one is used:
//      - Claude (if ANTHROPIC_API_KEY is set), which also looks at the frames
//      - a local AI model through Ollama (free, offline)
//      - the built-in parser (no setup at all)

import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { RecipeSchema, SYSTEM, sourcesText, finalize } from './recipe/schema.js';
import { parseRecipe } from './recipe/parser.js';
import { ocrFrames, ocrAvailable } from './recipe/ocr.js';
import { ollamaModel, ollamaRecipe, chat as ollamaChat } from './recipe/ollama.js';
import { createMeal } from './recipe/chef.js';
import { INGREDIENTS } from '../lib/ingredients.js';
import { db as sql, DATA_DIR } from './db.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MODEL = process.env.CLAUDE_MODEL || 'claude-opus-5-5';
const CLAUDE_FRAMES = 10;
const OCR_FRAMES = 24; // overlays can be brief, so OCR looks at more frames

// ------------------------------------------------------------------ jobs
// Imports take 20–90 s and use a lot of memory (Whisper, OCR, the local AI), so they
// wait in a queue stored in the database and run IMPORT_CONCURRENCY at a time.
// The browser polls GET /api/tiktok/<id>. Each user can run IMPORTS_PER_DAY a day.
const CONCURRENCY = Math.max(1, +process.env.IMPORT_CONCURRENCY || 1);
export const IMPORTS_PER_DAY = Math.max(1, +process.env.IMPORTS_PER_DAY || 15);
const UPLOADS = path.join(DATA_DIR, 'uploads');
mkdirSync(UPLOADS, { recursive: true });
const live = new Map(); // running jobs, with their steps as they happen

function save(job) {
  sql.prepare('UPDATE jobs SET status = ?, steps = ?, recipe = ?, error = ?, updated_at = ? WHERE id = ?')
    .run(job.status, JSON.stringify(job.steps), job.recipe ? JSON.stringify(job.recipe) : null, job.error, Date.now(), job.id);
}

export function getJob(id, userId) {
  const row = sql.prepare('SELECT * FROM jobs WHERE id = ? AND user_id = ?').get(id, userId);
  if (!row) return null;
  const j = live.get(id);
  const job = j ? { ...j } : { id, status: row.status, steps: JSON.parse(row.steps), recipe: row.recipe ? JSON.parse(row.recipe) : null, error: row.error };
  if (row.status === 'queued') {
    const ahead = sql.prepare("SELECT COUNT(*) AS n FROM jobs WHERE status IN ('queued','running') AND created_at < ?").get(row.created_at).n;
    job.steps = [{ text: ahead ? `In line: ${ahead} import${ahead > 1 ? 's' : ''} ahead of yours` : 'Starting…', state: 'running' }];
  }
  return job;
}

export function importsToday(userId) {
  return sql.prepare('SELECT COUNT(*) AS n FROM jobs WHERE user_id = ? AND created_at > ?').get(userId, Date.now() - 864e5).n;
}

export async function startImport({ userId, url, videoBuffer, audioBuffer, creditUrl, creditAuthor, extraText }) {
  const id = randomUUID();
  let upload = null, audio = null;
  if (videoBuffer) { upload = path.join(UPLOADS, `${id}.mp4`); await writeFile(upload, videoBuffer); }
  // Recipe Ears (the Chrome extension) sends the sound it heard: nothing is downloaded, the link is only the credit.
  if (audioBuffer) { audio = path.join(UPLOADS, `${id}.wav`); await writeFile(audio, audioBuffer); }
  sql.prepare('INSERT INTO jobs (id, user_id, status, input, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, userId, 'queued', JSON.stringify({ url: url || null, extraText: extraText || null, upload, audio, creditUrl: creditUrl || null, creditAuthor: creditAuthor || null }), Date.now(), Date.now());
  pump();
  return { id };
}

/** Queue a brand-new recipe made from what's in the kitchen (remix). Same queue and limits as imports. */
export function startInvent({ userId, meal, items, pantry, people, vegetarian, mealKcal, avoid = [] }) {
  const id = randomUUID();
  const input = { kind: 'invent', meal, items, pantry, people, vegetarian, mealKcal, avoid };
  sql.prepare('INSERT INTO jobs (id, user_id, status, input, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, userId, 'queued', JSON.stringify(input), Date.now(), Date.now());
  pump();
  return { id };
}

async function runInvent(job, { meal, items, pantry, people, vegetarian, mealKcal, avoid = [] }) {
  step(job, `Looking at ${items.length} things in your kitchen`);
  // The chef works from the recipe book; the local AI (if running) picks, names and writes it up.
  const model = await ollamaModel();
  const ask = model ? (system, user, schema) => ollamaChat(model, system, user, 0.6, schema) : null;
  const { recipe: raw, used, rejected, dish } = await createMeal({
    meal, items, pantry, people, vegetarian, avoid, ask,
    onStep: (text) => step(job, text),
  });
  step(job, model ? `The AI chef (${model}) wrote it up${used.length ? `: kept its ${used.join(', ')}` : ''}${rejected.length ? `; used the book for the rest (${rejected.join('; ')})` : ''}` : 'Cooked straight from the recipe book (local AI not running)');
  raw.engine = model ? `Recipe book + ${model}` : 'Recipe book';
  finalize(raw);
  // One serving ≈ an average person's share of this meal, so the planner portions it sensibly.
  const total = raw.ingredients.reduce((s, i) => s + (i.kcal || 0), 0);
  if (mealKcal > 0 && total > 0) raw.servings = Math.max(1, Math.round(total / mealKcal));
  const r = toLibraryRecipe(raw, {});
  r.id = r.id.replace(/^tt-/, 'rx-');
  r.tags = [...new Set(['remix', ...r.tags.filter((t) => t !== 'tiktok'), ...(vegetarian ? ['vegetarian'] : [])])];
  r.meals = [...new Set([meal, ...r.meals])];
  r.source = { type: 'remix', bookDish: dish, createdFrom: items.map((i) => i.name).slice(0, 20) };
  job.recipe = r;
  step(job, `Created: ${r.name}`);
  job.status = 'done';
}

let running = 0;
function pump() {
  while (running < CONCURRENCY) {
    const row = sql.prepare("SELECT * FROM jobs WHERE status = 'queued' ORDER BY created_at LIMIT 1").get();
    if (!row) return;
    const input = JSON.parse(row.input);
    const job = { id: row.id, status: 'running', steps: [], recipe: null, error: null };
    live.set(job.id, job);
    save(job);
    running++;
    (input.kind === 'invent' ? runInvent(job, input) : runImport(job, { url: input.url, videoPath: input.upload, audioPath: input.audio, creditUrl: input.creditUrl, creditAuthor: input.creditAuthor, extraText: input.extraText }))
      .catch((e) => { job.status = 'error'; job.error = e.message; })
      .finally(() => {
        save(job);
        live.delete(job.id);
        if (input.upload) rm(input.upload, { force: true }).catch(() => {});
        if (input.audio) rm(input.audio, { force: true }).catch(() => {});
        running--;
        pump();
      });
  }
}

// On start: imports cut off by a restart go back in line; old finished ones are cleared.
sql.prepare("UPDATE jobs SET status = 'queued', steps = '[]' WHERE status = 'running'").run();
sql.prepare("DELETE FROM jobs WHERE status IN ('done','error') AND updated_at < ?").run(Date.now() - 7 * 864e5);
setTimeout(pump, 2000);

function step(job, text, state = 'done') {
  const last = job.steps[job.steps.length - 1];
  if (last && last.state === 'running') last.state = 'done';
  job.steps.push({ text, state });
  save(job);
}

export function isTikTokUrl(u) {
  try {
    const h = new URL(u).hostname.toLowerCase();
    return h === 'tiktok.com' || h.endsWith('.tiktok.com');
  } catch { return false; }
}

// ------------------------------------------------------------------ pipeline

/** The creator's @name from a saved TikTok's watermark, as read off its frames: the handle seen most often. */
export function watermarkHandle(ocrText = '') {
  const counts = new Map();
  for (const m of String(ocrText).matchAll(/@([A-Za-z0-9._]{2,24})/g)) {
    const h = m[1].replace(/[._]+$/, '');
    if (h.length >= 2 && !/^(gmail|yahoo|icloud|outlook|hotmail)$/i.test(h)) counts.set(h, (counts.get(h) || 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
}

async function runImport(job, { url, videoPath, audioPath, creditUrl, creditAuthor, extraText }) {
  const dir = await mkdtemp(path.join(tmpdir(), 'mealplan-tt-'));
  try {
    let info = {};
    let video = null;

    if (audioPath) {
      step(job, 'Got the sound Recipe Ears heard (nothing downloaded)');
    } else if (url) {
      if (!isTikTokUrl(url)) throw new Error('That does not look like a TikTok link.');
      step(job, 'Downloading video and caption', 'running');
      await ytdlp(url, dir);
      const files = await readdir(dir);
      const infoFile = files.find((f) => f.endsWith('.info.json'));
      if (infoFile) info = JSON.parse(await readFile(path.join(dir, infoFile), 'utf8'));
      const vid = files.find((f) => /^video\.(mp4|webm|mkv|mov)$/.test(f));
      video = vid ? path.join(dir, vid) : null;
      if (!video && !info.description) throw new Error('Could not download that video (it may be private, a photo slideshow, or TikTok blocked the request). Try uploading the saved video file instead.');
    } else if (videoPath) {
      step(job, 'Reading uploaded video', 'running');
      video = videoPath;
    }

    const caption = [info.title, info.description].filter(Boolean)
      .filter((v, i, a) => a.indexOf(v) === i).join('\n').trim();
    if (caption) step(job, `Caption: ${caption.length} characters`);

    // ---- transcript
    let transcript = '';
    let transcriptSource = null;
    const subs = (await readdir(dir)).filter((f) => f.endsWith('.vtt') || f.endsWith('.srt'));
    if (subs.length) {
      transcript = vttToText(await readFile(path.join(dir, subs[0]), 'utf8'));
      transcriptSource = 'TikTok captions';
    }
    if (!transcript && (video || audioPath)) {
      step(job, audioPath ? 'Transcribing the sound Recipe Ears heard' : 'Transcribing audio', 'running');
      const r = await transcribe(video || audioPath, dir);
      transcript = r.text;
      transcriptSource = r.engine;
    }
    if (transcript) step(job, `Transcript from ${transcriptSource}: ${transcript.split(/\s+/).length} words`);
    else if (audioPath) step(job, 'No speech heard in that clip');
    else if (video) step(job, 'No speech transcript. Install faster-whisper to transcribe voiceovers (see README).');

    // ---- engine
    const engine = await pickEngine();
    step(job, `Recipe engine: ${engine.label}`);

    // ---- frames
    let frames = [];
    let ocrText = '';
    if (video) {
      step(job, 'Sampling frames for on-screen text', 'running');
      const wantOcr = engine.name !== 'claude' && (await ocrAvailable());
      const files = await extractFrames(video, dir, info.duration, wantOcr ? OCR_FRAMES : CLAUDE_FRAMES);
      if (engine.name === 'claude') {
        frames = await Promise.all(files.map(async (f) => (await readFile(f)).toString('base64')));
        step(job, `Captured ${frames.length} frames for Claude to read`);
      } else if (wantOcr) {
        step(job, `Reading on-screen text from ${files.length} frames (OCR)`, 'running');
        ocrText = await ocrFrames(files);
        step(job, ocrText ? `On-screen text: ${ocrText.split('\n').length} lines` : 'No readable on-screen text');
      } else {
        step(job, 'Skipped on-screen text: install Tesseract OCR to read it (see README)');
      }
    }

    if (!caption && !transcript && !frames.length && !ocrText && !extraText) throw new Error('Nothing to read: no caption, speech or on-screen text.');

    // A video shared from the phone has no link, but TikTok's Save video stamps the creator's @name on it: credit that.
    if (!url && !creditUrl && !creditAuthor) {
      const h = watermarkHandle(ocrText);
      if (h) { creditAuthor = h; creditUrl = `https://www.tiktok.com/@${h}`; step(job, `Credit: @${h}, from the video's TikTok watermark`); }
    }

    const sources = { caption, transcript, ocrText, frames, extraText, author: info.uploader || info.creator || creditAuthor };
    const draft = parseRecipe(sources);
    let raw;
    if (engine.name === 'claude') {
      step(job, 'Writing the recipe with Claude', 'running');
      raw = await extractRecipe(sources);
    } else if (engine.name === 'ollama') {
      step(job, `Writing the recipe with ${engine.model} (local AI, can take a minute or two)`, 'running');
      try {
        raw = await ollamaRecipe(engine.model, { ...sources, draft: draft.ingredients.map((i) => i.quantity) });
      } catch (e) {
        step(job, `Local AI failed (${e.message}); using the built-in parser instead`);
        raw = draft;
      }
    } else {
      step(job, 'Parsing the recipe (built-in parser)', 'running');
      raw = draft;
    }
    raw = finalize(raw);
    if (!raw.isRecipe) throw new Error(`Couldn't find a recipe in that video. ${raw.notes || ''} You can paste the recipe text under "Link not working?" and try again.`.trim());
    raw.engine = engine.label;
    job.recipe = toLibraryRecipe(raw, { url: info.webpage_url || url || creditUrl, author: info.uploader || info.creator || creditAuthor, thumbnail: info.thumbnail });
    step(job, 'Done');
    job.status = 'done';
  } finally {
    rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

function run(cmd, args, { timeout = 180_000 } = {}) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout, maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) { err.stderr = stderr; reject(err); } else resolve(stdout);
    });
  });
}

// TikTok changes its site every so often and yt-dlp catches up within days. When a download fails, update yt-dlp
// (at most once a day) and try once more, so a TikTok change fixes itself instead of breaking every import.
let lastUpdate = 0;
async function updateYtdlp() {
  if (Date.now() - lastUpdate < 864e5) return false;
  lastUpdate = Date.now();
  const bin = process.env.YTDLP_PATH || (await run('/bin/sh', ['-c', 'command -v yt-dlp']).catch(() => '')).trim();
  try {
    if (/homebrew|Cellar|\/usr\/local\//.test(bin)) await run(existsSync('/opt/homebrew/bin/brew') ? '/opt/homebrew/bin/brew' : 'brew', ['upgrade', 'yt-dlp'], { timeout: 300_000 });
    else if (bin) await run(bin, ['-U'], { timeout: 300_000 });
    else await run('python3', ['-m', 'pip', 'install', '-U', 'yt-dlp'], { timeout: 300_000 });
    console.log('[yt-dlp] updated after a failed download');
    return true;
  } catch (e) {
    // "already up-to-date" also lands here on some installs; either way, retry once
    console.warn('[yt-dlp] update:', (e.stderr || e.message).split('\n').filter(Boolean).pop());
    return true;
  }
}

async function ytdlp(url, dir) {
  try { await ytdlpOnce(url, dir); } catch (e) {
    if (/not installed/.test(e.message) || !(await updateYtdlp())) throw e;
    await ytdlpOnce(url, dir);
  }
}

async function ytdlpOnce(url, dir) {
  const args = [
    '--no-playlist', '--no-warnings', '--no-progress',
    '-f', 'b[ext=mp4]/b',
    '--write-info-json',
    '--write-subs', '--write-auto-subs', '--sub-langs', 'en.*,eng.*', '--sub-format', 'vtt/srt/best',
    '-o', path.join(dir, 'video.%(ext)s'),
    url,
  ];
  try {
    await run(process.env.YTDLP_PATH || 'yt-dlp', args);
  } catch (e) {
    if (e.code === 'ENOENT') {
      try { await run('python3', ['-m', 'yt_dlp', ...args]); return; } catch (e2) {
        if (/No module named/.test(e2.stderr || '')) throw new Error('yt-dlp is not installed. Run: pip install -U yt-dlp');
        throw new Error(`yt-dlp failed: ${(e2.stderr || e2.message).split('\n').filter(Boolean).pop()}`);
      }
    }
    // A failed subtitle download shouldn't sink the import if the video arrived.
    const files = await readdir(dir).catch(() => []);
    if (files.some((f) => f.startsWith('video.') && !f.endsWith('.json') && !f.endsWith('.part'))) return;
    throw new Error(`yt-dlp failed: ${(e.stderr || e.message).split('\n').filter(Boolean).pop()}`);
  }
}

function vttToText(vtt) {
  const lines = vtt.split(/\r?\n/)
    .filter((l) => l && !/^WEBVTT|^NOTE|^\d+$|-->|^Kind:|^Language:/.test(l))
    .map((l) => l.replace(/<[^>]+>/g, '').trim())
    .filter(Boolean);
  // Auto-captions repeat each line as it scrolls; drop consecutive duplicates.
  return lines.filter((l, i) => l !== lines[i - 1]).join(' ');
}

async function transcribe(video, dir) {
  const wav = path.join(dir, 'audio.wav');
  try {
    await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', video, '-vn', '-ac', '1', '-ar', '16000', wav]);
  } catch {
    return { text: '', engine: null }; // video has no audio track
  }
  // faster-whisper (preferred: fast on CPU)
  try {
    const out = await run('python3', [path.join(HERE, 'transcribe.py'), wav, process.env.WHISPER_MODEL || 'base'], { timeout: 600_000 });
    const text = out.trim();
    if (text) return { text, engine: 'Whisper (local)' };
  } catch (e) {
    if (!/faster_whisper|No module named/.test(e.stderr || '')) console.warn('[transcribe]', (e.stderr || e.message).slice(0, 300));
  }
  // openai-whisper CLI
  try {
    await run('whisper', [wav, '--model', process.env.WHISPER_MODEL || 'base', '--output_format', 'txt', '--output_dir', dir, '--fp16', 'False'], { timeout: 900_000 });
    const txt = path.join(dir, 'audio.txt');
    if (existsSync(txt)) return { text: (await readFile(txt, 'utf8')).trim(), engine: 'Whisper (local)' };
  } catch { /* not installed */ }
  return { text: '', engine: null };
}

async function extractFrames(video, dir, duration, count) {
  let dur = +duration;
  if (!dur) {
    try {
      dur = +(await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', video])).trim();
    } catch { dur = 60; }
  }
  const fps = Math.max(count / Math.max(dur, 1), 0.05);
  try {
    await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', video, '-vf', `fps=${fps.toFixed(4)},scale=720:-2`, '-frames:v', String(count), '-q:v', '3', path.join(dir, 'frame_%02d.jpg')]);
  } catch (e) {
    console.warn('[frames]', e.stderr || e.message);
    return [];
  }
  return (await readdir(dir)).filter((f) => /^frame_\d+\.jpg$/.test(f)).sort().map((f) => path.join(dir, f));
}

// ------------------------------------------------------------------ engines

function hasClaudeKey() {
  return !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE);
}

/** Best available recipe engine. RECIPE_ENGINE=claude|ollama|parser forces one. */
export async function pickEngine() {
  const forced = (process.env.RECIPE_ENGINE || 'auto').toLowerCase();
  if ((forced === 'auto' || forced === 'claude') && hasClaudeKey()) return { name: 'claude', label: 'Claude' };
  if (forced === 'auto' || forced === 'ollama') {
    const model = await ollamaModel();
    if (model) return { name: 'ollama', model, label: `Local AI (${model})` };
  }
  return { name: 'parser', label: 'Built-in parser' };
}

// ------------------------------------------------------------------ Claude

let defaultClient = null;

export async function extractRecipe(sources, client) {
  const { frames = [] } = sources;
  if (!client) {
    if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN && !process.env.ANTHROPIC_PROFILE) {
      throw new Error('ANTHROPIC_API_KEY is not set. Add it to meal-planner/.env and restart the server.');
    }
    client = defaultClient ??= new Anthropic(); // reads ANTHROPIC_API_KEY
  }
  const content = [];
  frames.forEach((data, i) => {
    content.push({ type: 'text', text: `Frame ${i + 1} of ${frames.length}` });
    content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } });
  });
  content.push({ type: 'text', text: sourcesText(sources) });

  let response;
  try {
    response = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM,
      output_config: { effort: 'medium', format: betaZodOutputFormat(RecipeSchema) },
      messages: [{ role: 'user', content }],
      });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error('Claude rejected the API key. Check ANTHROPIC_API_KEY in .env.');
    if (e instanceof Anthropic.RateLimitError) throw new Error('Claude is rate-limiting requests. Wait a minute and try again.');
    if (e instanceof Anthropic.APIError) throw new Error(`Claude API error (${e.status}): ${e.message}`);
    throw e;
  }

  if (response.stop_reason === 'refusal') throw new Error('Claude declined to process this video.');
  if (response.stop_reason === 'max_tokens') throw new Error('The recipe was too long to finish; try again.');
  if (!response.parsed_output) throw new Error('Claude did not return a readable recipe; try again.');
  return response.parsed_output;
}

/** Convert Claude's whole-recipe output into a one-serving library recipe. */
export function toLibraryRecipe(raw, source = {}) {
  const servings = Math.max(1, Math.round(raw.servings) || 1);
  const slug = raw.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  return {
    id: `tt-${slug}-${Date.now().toString(36)}`,
    name: raw.name,
    description: raw.description,
    meals: raw.meals.length ? raw.meals : ['dinner'],
    prepMin: raw.prepMinutes,
    tags: [...new Set(['tiktok', ...raw.tags.map((t) => t.toLowerCase())])],
    servingsInVideo: servings,
    ingredients: raw.ingredients.map((i) => {
      const line = { name: i.name, quantity: i.quantity, g: i.grams / servings };
      if (i.matchId !== 'none' && INGREDIENTS[i.matchId]) line.id = i.matchId;
      else Object.assign(line, {
        kcal: i.kcal / servings, p: i.protein / servings, c: i.carbs / servings, f: i.fat / servings,
        estPrice: i.estimatedPriceUSD / servings, aisle: i.aisle, search: i.name,
      });
      return line;
    }),
    steps: raw.steps,
    notes: raw.notes,
    uncertainties: raw.uncertainties,
    sourcesUsed: raw.sourcesUsed,
    source: { type: 'tiktok', ...source },
    engine: raw.engine || null,
  };
}

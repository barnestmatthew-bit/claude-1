// TikTok → recipe.
//
// 1. yt-dlp downloads the video, its caption/description and any subtitles.
// 2. The speech is transcribed: TikTok's own captions if present, otherwise a
//    local Whisper model (faster-whisper or openai-whisper, if installed).
// 3. ffmpeg samples frames so Claude can read on-screen text (many recipe videos
//    show the ingredient list as overlays and never say it out loud).
// 4. Claude combines caption + transcript + frames into a structured recipe,
//    with gram amounts and macros so it slots straight into the meal planner.

import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { INGREDIENTS, AISLE_ORDER } from '../lib/ingredients.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MODEL = process.env.CLAUDE_MODEL || 'claude-opus-5-5';
const FRAME_COUNT = 10;

// ------------------------------------------------------------------ jobs
// Imports take 20–90 s, so they run as background jobs the browser polls.
const jobs = new Map();

export function getJob(id) {
  return jobs.get(id);
}

export function startImport({ url, videoBuffer, extraText }) {
  const id = randomUUID();
  const job = { id, status: 'running', steps: [], recipe: null, error: null, startedAt: Date.now() };
  jobs.set(id, job);
  runImport(job, { url, videoBuffer, extraText })
    .catch((e) => { job.status = 'error'; job.error = e.message; })
    .finally(() => setTimeout(() => jobs.delete(id), 60 * 60 * 1000));
  return job;
}

function step(job, text, state = 'done') {
  const last = job.steps[job.steps.length - 1];
  if (last && last.state === 'running') last.state = 'done';
  job.steps.push({ text, state });
}

export function isTikTokUrl(u) {
  try {
    const h = new URL(u).hostname.toLowerCase();
    return h === 'tiktok.com' || h.endsWith('.tiktok.com');
  } catch { return false; }
}

// ------------------------------------------------------------------ pipeline

async function runImport(job, { url, videoBuffer, extraText }) {
  const dir = await mkdtemp(path.join(tmpdir(), 'mealplan-tt-'));
  try {
    let info = {};
    let video = null;

    if (url) {
      if (!isTikTokUrl(url)) throw new Error('That does not look like a TikTok link.');
      step(job, 'Downloading video and caption', 'running');
      await ytdlp(url, dir);
      const files = await readdir(dir);
      const infoFile = files.find((f) => f.endsWith('.info.json'));
      if (infoFile) info = JSON.parse(await readFile(path.join(dir, infoFile), 'utf8'));
      const vid = files.find((f) => /^video\.(mp4|webm|mkv|mov)$/.test(f));
      video = vid ? path.join(dir, vid) : null;
      if (!video && !info.description) throw new Error('Could not download that video (it may be private, a photo slideshow, or TikTok blocked the request). Try uploading the saved video file instead.');
    } else if (videoBuffer) {
      step(job, 'Reading uploaded video', 'running');
      video = path.join(dir, 'video.mp4');
      await writeFile(video, videoBuffer);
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
    if (!transcript && video) {
      step(job, 'Transcribing audio', 'running');
      const r = await transcribe(video, dir);
      transcript = r.text;
      transcriptSource = r.engine;
    }
    step(job, transcript
      ? `Transcript from ${transcriptSource}: ${transcript.split(/\s+/).length} words`
      : 'No speech transcript. Install faster-whisper to transcribe voiceovers (see README).');

    // ---- frames
    let frames = [];
    if (video) {
      step(job, 'Sampling frames for on-screen text', 'running');
      frames = await extractFrames(video, dir, info.duration);
      step(job, `Captured ${frames.length} frames`);
    }

    if (!caption && !transcript && !frames.length && !extraText) throw new Error('Nothing to read: no caption, speech or video frames.');

    // ---- Claude
    step(job, 'Writing the recipe with Claude', 'running');
    const raw = await extractRecipe({ caption, transcript, frames, extraText, author: info.uploader || info.creator });
    if (!raw.isRecipe) throw new Error(`That video doesn't seem to contain a recipe. ${raw.notes || ''}`.trim());
    job.recipe = toLibraryRecipe(raw, { url: info.webpage_url || url, author: info.uploader || info.creator, thumbnail: info.thumbnail });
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

async function ytdlp(url, dir) {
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

async function extractFrames(video, dir, duration) {
  let dur = +duration;
  if (!dur) {
    try {
      dur = +(await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', video])).trim();
    } catch { dur = 60; }
  }
  const fps = Math.max(FRAME_COUNT / Math.max(dur, 1), 0.05);
  try {
    await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', video, '-vf', `fps=${fps.toFixed(4)},scale=720:-2`, '-frames:v', String(FRAME_COUNT), '-q:v', '4', path.join(dir, 'frame_%02d.jpg')]);
  } catch (e) {
    console.warn('[frames]', e.stderr || e.message);
    return [];
  }
  const names = (await readdir(dir)).filter((f) => /^frame_\d+\.jpg$/.test(f)).sort();
  return Promise.all(names.map(async (n) => (await readFile(path.join(dir, n))).toString('base64')));
}

// ------------------------------------------------------------------ Claude

const ING_IDS = Object.keys(INGREDIENTS);
const MEAL_ENUM = z.enum(['breakfast', 'lunch', 'dinner', 'snack']);

const RecipeSchema = z.object({
  isRecipe: z.boolean().describe('false if the video does not actually show a recipe'),
  name: z.string(),
  description: z.string().describe('One sentence describing the dish'),
  servings: z.number().describe('How many servings the recipe as shown makes'),
  prepMinutes: z.number(),
  meals: z.array(MEAL_ENUM).describe('Which meals this suits'),
  tags: z.array(z.string()).describe('Short lowercase tags, e.g. vegetarian, high-protein, meal-prep, air-fryer'),
  ingredients: z.array(z.object({
    name: z.string().describe('Plain grocery name, e.g. "boneless skinless chicken thighs"'),
    quantity: z.string().describe('Amount as stated or shown, e.g. "2 tbsp", "1 lb"'),
    grams: z.number().describe('Your best estimate of that amount in grams, for the WHOLE recipe'),
    matchId: z.enum([...ING_IDS, 'none']).describe('Matching id from the ingredient database, or "none"'),
    kcal: z.number().describe('Calories for this ingredient amount (whole recipe)'),
    protein: z.number(),
    carbs: z.number(),
    fat: z.number(),
    estimatedPriceUSD: z.number().describe('Typical US grocery cost of the amount used'),
    aisle: z.enum(AISLE_ORDER),
  })),
  steps: z.array(z.string()),
  notes: z.string().describe('Tips from the creator, substitutions, or anything ambiguous'),
  sourcesUsed: z.array(z.enum(['caption', 'transcript', 'on-screen text', 'extra text'])),
  uncertainties: z.array(z.string()).describe('Amounts or steps you had to estimate'),
});

const SYSTEM = `You turn short-form cooking videos into precise, cookable recipes for a macro-tracking meal planner.

You get some or all of: the creator's caption, a transcript of the voiceover, and frames sampled across the video. Creators often show the ingredient list and amounts as on-screen text rather than saying them, so read the frames carefully. When sources disagree, prefer explicit amounts on screen or in the caption over the voiceover.

Rules:
- If an amount is never given, estimate a realistic one for the dish and list it under uncertainties.
- Give grams for every ingredient for the whole recipe. Convert volumes with real densities (1 tbsp olive oil ≈ 13.5 g, 1 cup cooked rice ≈ 158 g, 1 large egg ≈ 50 g).
- Macros per ingredient should follow USDA reference values for the amount used. For dry grains and pasta, use the dry weight.
- Set matchId to a database id only when it is genuinely the same grocery item (e.g. "boneless chicken breast" → chicken_breast). Use "none" for anything else, including spices and salt.
- Leave out water. Salt, pepper and spices can appear with grams ≈ 1–5 and 0 macros.
- Steps should be short, imperative and in order, with temperatures and times when given.
- If the video isn't a recipe, set isRecipe to false and explain in notes.

Ingredient database ids:
${ING_IDS.map((id) => `${id}: ${INGREDIENTS[id].name}`).join('\n')}`;

let defaultClient = null;

export async function extractRecipe({ caption, transcript, frames = [], extraText, author }, client) {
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
  content.push({
    type: 'text',
    text: [
      author && `Creator: @${author}`,
      `<caption>\n${caption || '(none)'}\n</caption>`,
      `<transcript>\n${transcript || '(none)'}\n</transcript>`,
      extraText && `<extra_text>\n${extraText}\n</extra_text>`,
      'Write the recipe.',
    ].filter(Boolean).join('\n\n'),
  });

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
  };
}

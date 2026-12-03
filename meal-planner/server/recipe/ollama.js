// Local AI via Ollama (https://ollama.com): free, private, runs on your computer.
//
//   1. Install Ollama, then:  ollama pull qwen2.5:7b
//   2. Leave it running; the app finds it at http://127.0.0.1:11434
//
// Any chat model works (set OLLAMA_MODEL). 7–8B models need ~8 GB of RAM;
// use qwen2.5:3b or llama3.2:3b on smaller machines.

import { z } from 'zod';
import { RecipeSchema, SYSTEM, sourcesText } from './schema.js';

const HOST = () => (process.env.OLLAMA_HOST || 'http://127.0.0.1:11434').replace(/\/$/, '');
const PREFERRED = ['qwen2.5:7b', 'qwen2.5', 'qwen3', 'llama3.1:8b', 'llama3.1', 'gemma3', 'gemma2', 'mistral', 'llama3.2', 'qwen2.5:3b', 'phi4'];

/** Which local model to use, or null if Ollama isn't running / has no models. */
export async function ollamaModel() {
  try {
    const res = await fetch(`${HOST()}/api/tags`, { signal: AbortSignal.timeout(1500) });
    if (!res.ok) return null;
    // Vision models (for photos, server/camera.js) are skipped: they're bigger and slower at plain text.
    const names = ((await res.json()).models || []).map((m) => m.name).filter((n) => !/vl\b|vl:|vision|llava|moondream|minicpm-v/i.test(n));
    if (!names.length) return null;
    if (process.env.OLLAMA_MODEL) return names.find((n) => n === process.env.OLLAMA_MODEL || n.startsWith(process.env.OLLAMA_MODEL + ':')) || null;
    for (const p of PREFERRED) {
      const hit = names.find((n) => n === p || n.startsWith(p + ':') || n.startsWith(p));
      if (hit) return hit;
    }
    return names.find((n) => !/embed/i.test(n)) || null;
  } catch {
    return null;
  }
}

const JSON_SCHEMA = z.toJSONSchema(RecipeSchema);

/** Ask the local model for a recipe. Returns the raw recipe or throws. */
export async function ollamaRecipe(model, sources) {
  return chat(model, SYSTEM, sourcesText(sources), 0.1);
}

export async function chat(model, system, user, temperature, schema = RecipeSchema) {
  const body = {
    model,
    stream: false,
    format: schema === RecipeSchema ? JSON_SCHEMA : z.toJSONSchema(schema), // Ollama constrains the output to this JSON schema
    options: { temperature, num_ctx: 8192 },
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
  };
  let lastError;
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(`${HOST()}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10 * 60_000), // big models on a laptop CPU can be slow
    });
    if (!res.ok) throw new Error(`Ollama error ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const text = (await res.json()).message?.content || '';
    try {
      const parsed = schema.safeParse(JSON.parse(text));
      if (parsed.success) return parsed.data;
      lastError = new Error('The local model returned an incomplete answer.');
    } catch {
      lastError = new Error('The local model returned invalid JSON.');
    }
  }
  throw lastError;
}

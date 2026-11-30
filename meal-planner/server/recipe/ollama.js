// Local AI via Ollama (https://ollama.com): free, private, runs on your computer.
//
//   1. Install Ollama, then:  ollama pull qwen2.5:7b
//   2. Leave it running; the app finds it at http://127.0.0.1:11434
//
// Any chat model works (set OLLAMA_MODEL). 7–8B models need ~8 GB of RAM;
// use qwen2.5:3b or llama3.2:3b on smaller machines.

import { z } from 'zod';
import { RecipeSchema, SYSTEM, sourcesText, ING_IDS } from './schema.js';

const HOST = () => (process.env.OLLAMA_HOST || 'http://127.0.0.1:11434').replace(/\/$/, '');
const PREFERRED = ['qwen2.5:7b', 'qwen2.5', 'qwen3', 'llama3.1:8b', 'llama3.1', 'gemma3', 'gemma2', 'mistral', 'llama3.2', 'qwen2.5:3b', 'phi4'];

/** Which local model to use, or null if Ollama isn't running / has no models. */
export async function ollamaModel() {
  try {
    const res = await fetch(`${HOST()}/api/tags`, { signal: AbortSignal.timeout(1500) });
    if (!res.ok) return null;
    const names = ((await res.json()).models || []).map((m) => m.name);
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

const INVENT_SYSTEM = `You are a practical home cook. Create ONE realistic, tasty recipe from food someone already has in their kitchen this week, for a macro-tracking meal planner.

Rules:
- Use ONLY ingredients from the list, plus salt, pepper, dried spices and water. Never add anything else.
- You don't need to use everything. Pick 3–8 ingredients that genuinely go together for the requested meal, the way a well-known dish would.
- For lunch and dinner, make a savoury dish: no fruit, berries, yogurt, peanut butter, sweets or sweet sauces unless the dish is a classic that really uses them. For breakfast and snacks, sweet is fine.
- Think of a real dish first (e.g. fried rice, tacos, frittata, sheet-pan chicken, grain bowl), then choose ingredients for it.
- Never use more of an ingredient than the amount listed (amounts are for the whole recipe).
- Set isRecipe to true. Set matchId to the id shown in [brackets] for each listed ingredient; use "none" for salt, pepper and spices.
- Give grams for every ingredient for the whole recipe, and realistic macros per ingredient (USDA values; dry weight for grains).
- servings = the number of people given. Steps: short, imperative, in order, with times and temperatures.
- Give it an appetizing, specific name (not "Leftover bowl").`;

/** Ask the local model to invent a recipe from what's in the kitchen. */
export async function ollamaInvent(model, { meal, items, pantry = [], people = 2, vegetarian = false }) {
  const list = items.map((i) => `- ${i.name}${i.id ? ` [${i.id}]` : ''}: ${i.grams == null ? 'plenty' : `${i.grams} g available`}`).join('\n');
  const user = `Meal: ${meal}. People: ${people}.${vegetarian ? ' It must be vegetarian.' : ''}

In the kitchen:
${list}
${pantry.length ? `\nPantry staples also available: ${pantry.join(', ')}.` : ''}

Ingredient database ids, for matchId: ${ING_IDS.join(', ')}`;
  return chat(model, INVENT_SYSTEM, user, 0.7);
}

async function chat(model, system, user, temperature) {
  const body = {
    model,
    stream: false,
    format: JSON_SCHEMA, // Ollama constrains the output to this JSON schema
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
      const parsed = RecipeSchema.safeParse(JSON.parse(text));
      if (parsed.success) return parsed.data;
      lastError = new Error('The local model returned an incomplete recipe.');
    } catch {
      lastError = new Error('The local model returned invalid JSON.');
    }
  }
  throw lastError;
}

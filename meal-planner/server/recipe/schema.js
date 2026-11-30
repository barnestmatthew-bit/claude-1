// The recipe format every engine (Claude, local Ollama model, built-in parser)
// must produce, plus the instructions given to the AI engines.

import { z } from 'zod';
import { INGREDIENTS, AISLE_ORDER, macrosFor, costFor } from '../../lib/ingredients.js';
import { matchIngredient, EXTRAS } from '../../lib/units.js';

export const ING_IDS = Object.keys(INGREDIENTS);
const MEAL_ENUM = z.enum(['breakfast', 'lunch', 'dinner', 'snack']);

export const RecipeSchema = z.object({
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

export const SYSTEM = `You turn short-form cooking videos into precise, cookable recipes for a macro-tracking meal planner.

You get some or all of: the creator's caption, a transcript of the voiceover, and text shown on screen (as images or as OCR text read from frames). Creators often show the ingredient list and amounts as on-screen text rather than saying them, so read it carefully. When sources disagree, prefer explicit amounts on screen or in the caption over the voiceover.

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

/** The text half of the prompt, shared by every engine. */
export function sourcesText({ caption, transcript, ocrText, extraText, author, draft }) {
  return [
    author && `Creator: @${author}`,
    `<caption>\n${caption || '(none)'}\n</caption>`,
    `<transcript>\n${transcript || '(none)'}\n</transcript>`,
    ocrText && `<on_screen_text>\n${ocrText}\n</on_screen_text>`,
    extraText && `<extra_text>\n${extraText}\n</extra_text>`,
    draft?.length && `<parser_hints>\nA simple rule-based parser found these ingredient amounts (may be incomplete or wrong):\n${draft.join('\n')}\n</parser_hints>`,
    'Write the recipe as JSON.',
  ].filter(Boolean).join('\n\n');
}

/**
 * Clean up any engine's output: fill in database matches the model missed, and
 * replace model-guessed macros with reference values wherever we have them.
 */
export function finalize(raw) {
  for (const ing of raw.ingredients) {
    if (ing.matchId === 'none' || !INGREDIENTS[ing.matchId]) {
      const m = matchIngredient(ing.name);
      if (m?.id && m.len >= (ing.name.split(/\s+/).length > 3 ? 2 : 1)) ing.matchId = m.id;
      else ing.matchId = 'none';
      if (ing.matchId === 'none' && m?.extra) {
        const e = EXTRAS[m.extra];
        const k = ing.grams / 100;
        Object.assign(ing, { kcal: e.kcal * k, protein: e.p * k, carbs: e.c * k, fat: e.f * k, aisle: e.aisle === 'Baking' ? 'Other' : e.aisle });
      }
    }
    if (ing.matchId !== 'none') {
      const m = macrosFor(ing.matchId, ing.grams);
      Object.assign(ing, { kcal: m.kcal, protein: m.p, carbs: m.c, fat: m.f, estimatedPriceUSD: costFor(ing.matchId, ing.grams), aisle: INGREDIENTS[ing.matchId].aisle });
    }
    for (const k of ['grams', 'kcal', 'protein', 'carbs', 'fat', 'estimatedPriceUSD']) ing[k] = Math.max(0, +ing[k] || 0);
  }
  raw.servings = Math.max(1, Math.round(+raw.servings || 1));
  return raw;
}

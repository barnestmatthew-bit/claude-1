import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRecipe } from '../server/recipe/parser.js';
import { finalize } from '../server/recipe/schema.js';
import { parseIngredientPhrase, toGrams } from '../lib/units.js';

const grams = (s) => Math.round(toGrams(parseIngredientPhrase(s)).grams);
const idOf = (s) => { const p = parseIngredientPhrase(s); return p?.id || p?.extra || null; };

test('ingredient phrases convert to grams', () => {
  assert.equal(grams('2 chicken breasts'), 450);
  assert.equal(grams('1 ½ cups rolled oats'), 120);
  assert.equal(grams('2 tbsp honey'), 43);
  assert.equal(grams('1 lb ground beef'), 454);
  assert.equal(grams('1 can black beans, drained'), 425);
  assert.equal(grams('3 eggs'), 150);
  assert.equal(grams('1 cup cooked jasmine rice'), 55); // stored as dry weight
  assert.equal(grams('half a cup of heavy cream'), 120);
  assert.equal(grams('a quarter cup of parmesan'), 25);
  assert.equal(grams('a handful of spinach'), 30);
});

test('ingredient matching picks the specific item', () => {
  assert.equal(idOf('2 sweet potatoes'), 'sweet_potato');
  assert.equal(idOf('1 cup brown rice'), 'brown_rice');
  assert.equal(idOf('salt and pepper to taste'), 'salt and pepper');
  assert.equal(idOf('1 red pepper'), 'bell_pepper');
  assert.equal(idOf('2 tbsp peanut butter'), 'peanut_butter');
  assert.equal(idOf('1 tbsp sesame oil'), 'sesame oil');
  assert.equal(idOf('4 oz cream cheese'), 'cream cheese');
  assert.equal(idOf('Preheat the oven to 400'), null);
});

test('parses a structured caption', () => {
  const r = parseRecipe({ caption: `Honey garlic chicken bowls 🍯 meal prep!
Ingredients:
• 2 lbs chicken breast, cubed
• 1/4 cup honey
• 4 cloves garlic, minced
• 2 cups jasmine rice (uncooked)
Makes 5 servings
Instructions:
1. Cook rice according to package.
2. Sear chicken 6-7 minutes.
3. Add honey and garlic, simmer until sticky.` });
  assert.equal(r.isRecipe, true);
  assert.equal(r.name, 'Honey garlic chicken bowls');
  assert.equal(r.servings, 5);
  assert.deepEqual(r.ingredients.map((i) => i.matchId), ['chicken_breast', 'honey', 'garlic', 'white_rice']);
  assert.equal(r.steps.length, 3);
  assert.ok(r.tags.includes('meal-prep'));
});

test('parses spoken amounts and ignores chatter', () => {
  const r = parseRecipe({
    caption: '🍝 the easiest pasta ever #pasta #dinner',
    transcript: 'Boil 8 ounces of penne. Add a tablespoon of olive oil to a pan with three cloves of garlic. Then add one can of crushed tomatoes. Top with a quarter cup of parmesan. This is one of my favorite chicken recipes ever.',
  });
  const ids = r.ingredients.map((i) => i.matchId);
  assert.ok(ids.includes('pasta') && ids.includes('diced_tomatoes') && ids.includes('parmesan'));
  assert.ok(!ids.includes('chicken_breast'), 'chatter about chicken is not an ingredient');
  assert.equal(r.name, 'The Easiest Pasta Ever');
  assert.ok(r.steps.length >= 3);
});

test('reads on-screen text with OCR quirks', () => {
  const r = parseRecipe({ caption: 'protein oats 🔥', ocrText: '1/2 cup oats\n1 scoop protein powder\nl banana' });
  assert.deepEqual(r.ingredients.map((i) => i.matchId), ['oats', 'protein_powder', 'banana']);
});

test('a non-recipe video is rejected', () => {
  assert.equal(parseRecipe({ caption: 'POV: you finally clean your fridge 😂' }).isRecipe, false);
});

test('finalize fixes AI output: missed matches and spice macros', () => {
  const raw = finalize({
    isRecipe: true, name: 'x', description: '', servings: 2.4, prepMinutes: 10, meals: ['dinner'], tags: [], steps: [], notes: '', sourcesUsed: [], uncertainties: [],
    ingredients: [
      { name: 'boneless chicken thighs', quantity: '1 lb', grams: 454, matchId: 'none', kcal: 999, protein: 1, carbs: 0, fat: 0, estimatedPriceUSD: 0, aisle: 'Other' },
      { name: 'smoked paprika', quantity: '1 tsp', grams: 3, matchId: 'none', kcal: 50, protein: 0, carbs: 0, fat: 0, estimatedPriceUSD: 0.1, aisle: 'Other' },
    ],
  });
  assert.equal(raw.servings, 2);
  assert.equal(raw.ingredients[0].matchId, 'chicken_thigh');
  assert.equal(Math.round(raw.ingredients[0].protein), 89);
  assert.equal(raw.ingredients[1].kcal, 0);
});

test('local AI (Ollama) request and fallback model choice', async () => {
  const { ollamaModel, ollamaRecipe } = await import('../server/recipe/ollama.js');
  const realFetch = globalThis.fetch;
  let body;
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith('/api/tags')) return Response.json({ models: [{ name: 'nomic-embed-text:latest' }, { name: 'llama3.1:8b' }] });
    body = JSON.parse(init.body);
    return Response.json({ message: { content: JSON.stringify({
      isRecipe: true, name: 'Test', description: 'd', servings: 1, prepMinutes: 5, meals: ['snack'], tags: [], steps: ['Eat.'], notes: '', sourcesUsed: ['caption'], uncertainties: [],
      ingredients: [{ name: 'banana', quantity: '1', grams: 118, matchId: 'banana', kcal: 105, protein: 1, carbs: 27, fat: 0, estimatedPriceUSD: 0.3, aisle: 'Produce' }],
    }) } });
  };
  try {
    const model = await ollamaModel();
    assert.equal(model, 'llama3.1:8b');
    const r = await ollamaRecipe(model, { caption: 'banana snack' });
    assert.equal(r.name, 'Test');
    assert.equal(body.model, 'llama3.1:8b');
    assert.equal(body.stream, false);
    assert.equal(body.format.type, 'object'); // JSON schema constrains the output
  } finally {
    globalThis.fetch = realFetch;
  }
});

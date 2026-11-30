import { test } from 'node:test';
import assert from 'node:assert/strict';
import Anthropic from '@anthropic-ai/sdk';
import { extractRecipe, toLibraryRecipe, isTikTokUrl } from '../server/tiktok.js';
import { recipeNutrition } from '../lib/planner.js';
import { parseSize } from '../server/kroger.js';

const sample = {
  isRecipe: true, name: 'Honey Garlic Chicken Bowl', description: 'Sticky chicken over rice.', servings: 2, prepMinutes: 25,
  meals: ['dinner', 'lunch'], tags: ['High-Protein'],
  ingredients: [
    { name: 'chicken breast', quantity: '1 lb', grams: 454, matchId: 'chicken_breast', kcal: 545, protein: 102, carbs: 0, fat: 12, estimatedPriceUSD: 3, aisle: 'Meat & Seafood' },
    { name: 'sriracha', quantity: '1 tbsp', grams: 15, matchId: 'none', kcal: 14, protein: 0.3, carbs: 3, fat: 0.1, estimatedPriceUSD: 0.2, aisle: 'International' },
  ],
  steps: ['Cook.', 'Eat.'], notes: '', sourcesUsed: ['on-screen text'], uncertainties: [],
};

test('recognises TikTok links only', () => {
  assert.ok(isTikTokUrl('https://www.tiktok.com/@a/video/123'));
  assert.ok(isTikTokUrl('https://vm.tiktok.com/ZMabc/'));
  assert.ok(!isTikTokUrl('https://tiktok.com.evil.io/x'));
  assert.ok(!isTikTokUrl('not a url'));
});

test('sends a structured-output request with frames and parses the reply', async () => {
  let body;
  const client = new Anthropic({
    apiKey: 'test',
    fetch: async (url, init) => {
      body = JSON.parse(init.body);
      return new Response(JSON.stringify({
        id: 'msg_1', type: 'message', role: 'assistant', model: body.model, stop_reason: 'end_turn', stop_sequence: null,
        content: [{ type: 'text', text: JSON.stringify(sample) }],
        usage: { input_tokens: 1, output_tokens: 1 },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    },
  });
  const out = await extractRecipe({ caption: 'cap', transcript: 'talk', frames: ['AAAA', 'BBBB'] }, client);
  assert.equal(out.name, sample.name);
  assert.equal(body.model, 'claude-opus-5-5');
  assert.equal(body.fallbacks, 'default');
  assert.equal(body.output_config.format.type, 'json_schema');
  assert.equal(body.messages[0].content.filter((b) => b.type === 'image').length, 2);
});

test('converts to a one-serving library recipe', () => {
  const r = toLibraryRecipe(sample, { url: 'https://www.tiktok.com/@a/video/1' });
  assert.ok(r.id.startsWith('tt-honey-garlic-chicken-bowl'));
  assert.deepEqual(r.tags, ['tiktok', 'high-protein']);
  assert.equal(r.ingredients[0].id, 'chicken_breast');
  assert.equal(r.ingredients[0].g, 227);
  assert.equal(r.ingredients[1].id, undefined);
  assert.equal(r.ingredients[1].kcal, 7);
  const n = recipeNutrition(r);
  assert.ok(n.p > 50 && n.p < 52);
});

test('parses Kroger package sizes', () => {
  assert.equal(Math.round(parseSize('16 oz')), 454);
  assert.equal(Math.round(parseSize('1/2 gal')), 1893);
  assert.equal(Math.round(parseSize('2 lb')), 907);
  assert.equal(parseSize('12 ct', 50), 600);
  assert.equal(Math.round(parseSize('32 fl oz')), 946);
  assert.equal(parseSize('each', 118), 118);
  assert.equal(parseSize('mystery'), null);
});

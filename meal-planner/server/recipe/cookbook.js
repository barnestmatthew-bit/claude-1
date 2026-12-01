// The chef's recipe book: proven dish blueprints the local AI cooks from.
//
// A small local model left alone invents odd things (berries in a stir-fry, a whole
// pot as one serving). So when it creates a meal from what's in the kitchen, the
// book does the culinary thinking first:
//   1. find the dishes the kitchen can actually make (every required part filled);
//   2. fill each one with real ingredients, in proportions a cook would use;
//   3. hand the best few pages to the AI, which only picks one, names it and
//      writes the method in its own words (see chef.js).
// Anything the AI gets wrong falls back to the book's own page, so the worst case
// is still a sensible, well-proportioned recipe.
//
// Amounts (g) are for ONE serving. Steps use {role} placeholders; a step that
// mentions a part the kitchen couldn't fill is left out.

import { INGREDIENTS, macrosFor, costFor } from '../../lib/ingredients.js';
import { MORE } from './book-more.js';

// ------------------------------------------------------------------ ingredient groups

const MEAT = ['chicken_breast', 'chicken_thigh', 'ground_turkey', 'ground_beef', 'sirloin', 'pork_tenderloin', 'turkey_deli'];
const FISH = ['salmon', 'shrimp', 'tilapia', 'tuna_can'];
export const NOT_VEGETARIAN = new Set([...MEAT, ...FISH, 'chicken_broth']);

const STIR_VEG = ['broccoli', 'bell_pepper', 'frozen_veg', 'green_beans', 'mushrooms', 'zucchini', 'carrot', 'asparagus', 'onion', 'spinach'];
const ROAST_VEG = ['broccoli', 'green_beans', 'asparagus', 'bell_pepper', 'zucchini', 'carrot', 'red_onion', 'mushrooms', 'cherry_tomato'];
const SOFT_VEG = ['spinach', 'mushrooms', 'zucchini', 'bell_pepper', 'onion', 'cherry_tomato', 'tomato', 'asparagus'];
const FRESH_VEG = ['romaine', 'cucumber', 'tomato', 'cherry_tomato', 'red_onion', 'bell_pepper', 'spinach', 'carrot'];
const FRUIT = ['banana', 'berries', 'blueberries', 'apple'];

/** Grams of one serving of a protein, where it differs from the slot's default. */
const PROTEIN_G = { eggs: 100, egg_whites: 150, tofu: 150, black_beans: 130, chickpeas: 130, lentils: 60, tuna_can: 142, shrimp: 150, ground_beef: 120, turkey_deli: 85 };

/** Short names for steps, and title words for dish names. */
const SHORT = {
  chicken_breast: 'chicken breast', chicken_thigh: 'chicken thighs', sirloin: 'steak', tuna_can: 'tuna', turkey_deli: 'deli turkey',
  white_rice: 'rice', onion: 'onion', red_onion: 'red onion', bell_pepper: 'bell pepper', frozen_veg: 'stir-fry vegetables',
  corn_frozen: 'corn', potato: 'potatoes', sweet_potato: 'sweet potatoes', tomato: 'tomatoes', diced_tomatoes: 'canned tomatoes',
  chicken_broth: 'broth', whole_wheat_bread: 'bread', tortillas: 'tortillas', corn_tortillas: 'corn tortillas', greek_yogurt: 'Greek yogurt',
  curry_paste: 'red curry paste', soy_sauce: 'soy sauce', olive_oil: 'olive oil', cheddar: 'cheddar', mozzarella: 'mozzarella',
  parmesan: 'parmesan', feta: 'feta', english_muffin: 'English muffin', protein_powder: 'protein powder', almond_milk: 'almond milk',
  berries: 'berries', blueberries: 'blueberries', spinach: 'spinach', broccoli: 'broccoli', romaine: 'romaine', avocado: 'avocado', cherry_tomato: 'cherry tomatoes', mushrooms: 'mushrooms', egg_whites: 'egg whites', apple: 'apple', banana: 'banana', cottage_cheese: 'cottage cheese', egg_whites: 'egg whites',
};
const TITLE = {
  chicken_breast: 'Chicken', chicken_thigh: 'Chicken', ground_turkey: 'Turkey', ground_beef: 'Beef', sirloin: 'Steak',
  pork_tenderloin: 'Pork', tuna_can: 'Tuna', black_beans: 'Black Bean', chickpeas: 'Chickpea', lentils: 'Lentil', eggs: 'Egg',
  tilapia: 'Fish', frozen_veg: 'Veggie', marinara: 'Marinara', teriyaki: 'Teriyaki', pesto: 'Pesto', diced_tomatoes: 'Tomato', soy_sauce: 'Soy', hummus: 'Hummus', coconut_milk: 'Coconut', berries: 'Berry', blueberries: 'Blueberry', greek_yogurt: 'Yogurt', cottage_cheese: 'Cottage Cheese', white_rice: 'Rice', sweet_potato: 'Sweet Potato', potato: 'Potato', turkey_deli: 'Turkey',
};
export const short = (id) => SHORT[id] || INGREDIENTS[id]?.name.split(',')[0].toLowerCase() || id;
const title = (id) => TITLE[id] || short(id).replace(/\b\w/g, (c) => c.toUpperCase()).replace(/oes$/, 'o').replace(/(?<![su])s$/, '');

/** How each protein is cooked in a pan, and in the oven. */
const PAN = {
  chicken_breast: 'cut into bite-size pieces and cook 6–7 minutes until no longer pink inside (165°F)',
  chicken_thigh: 'cut into bite-size pieces and cook 7–8 minutes until browned and cooked through (165°F)',
  ground_turkey: 'brown 6–8 minutes, breaking it up, until no pink remains',
  ground_beef: 'brown 6–8 minutes, breaking it up; spoon off extra fat',
  sirloin: 'slice thinly against the grain and sear 2–3 minutes over high heat',
  pork_tenderloin: 'slice into thin medallions and cook 2–3 minutes a side (145°F)',
  shrimp: 'cook 2–3 minutes until just pink and curled',
  salmon: 'cook skin-side down 4 minutes, flip and cook 2–3 more until it flakes',
  tilapia: 'cook 3 minutes a side until it flakes',
  tuna_can: 'drain well and fold in at the end just to warm through',
  tofu: 'press dry, cube and fry 8–10 minutes until golden on all sides',
  eggs: 'scramble softly 1–2 minutes, then set aside',
  black_beans: 'drain, rinse and warm 2–3 minutes',
  chickpeas: 'drain, rinse, pat dry and fry 5 minutes until lightly crisp',
  lentils: 'simmer in plenty of water 20 minutes until tender, then drain',
  turkey_deli: 'slice into ribbons',
};
const OVEN = { // minutes at 425°F, and how to tell it's done
  chicken_breast: [20, 'the chicken reaches 165°F'], chicken_thigh: [25, 'the chicken is browned and 165°F'],
  salmon: [12, 'the salmon flakes easily'], tilapia: [10, 'the fish flakes easily'], shrimp: [8, 'the shrimp are pink'],
  pork_tenderloin: [22, 'the pork reaches 145°F; rest it 5 minutes before slicing'], sirloin: [12, 'the steak reaches 135°F for medium; rest 5 minutes'],
  tofu: [25, 'the tofu is golden'], chickpeas: [25, 'the chickpeas are crisp'], ground_turkey: [15, 'no pink remains'],
};
const STARCH = {
  white_rice: 'Rinse the rice, then simmer 1 part rice to 2 parts water, covered, for 15 minutes; rest 5 minutes and fluff',
  brown_rice: 'Simmer 1 part brown rice to 2½ parts water, covered, for 40 minutes; rest 5 minutes',
  quinoa: 'Rinse the quinoa and simmer with twice its volume of water for 15 minutes; fluff with a fork',
  pasta: 'Boil the pasta in well-salted water until al dente, about 10 minutes; save a cup of the water before draining',
  potato: 'Cut the potatoes into 2 cm cubes, toss with a little oil and salt and roast at 425°F for 30 minutes until crisp',
  sweet_potato: 'Cut the sweet potatoes into 2 cm cubes, toss with a little oil and salt and roast at 425°F for 25 minutes',
  whole_wheat_bread: 'Toast the bread',
  tortillas: 'Warm the tortillas in a dry pan for 30 seconds a side',
  corn_tortillas: 'Warm the corn tortillas in a dry pan until soft and lightly charred',
  english_muffin: 'Split and toast the English muffin',
  bagel: 'Split and toast the bagel',
};

// ------------------------------------------------------------------ the book

const P = (ids, g = 140) => ({ role: 'protein', from: ids, g, need: true });
const MAIN = [...MEAT.filter((m) => m !== 'turkey_deli'), 'shrimp', 'salmon', 'tilapia', 'tofu', 'eggs', 'chickpeas', 'black_beans'];

const CORE = [
  // ================= Lunch & dinner =================
  {
    id: 'fried-rice', meals: ['lunch', 'dinner'], cuisine: 'Chinese-American',
    names: ['{protein_t} Fried Rice', 'Vegetable Fried Rice'],
    parts: [P(['chicken_thigh', 'chicken_breast', 'shrimp', 'pork_tenderloin', 'ground_turkey', 'tofu', 'eggs']),
      { role: 'starch', from: ['white_rice', 'brown_rice'], g: 75, need: true },
      { role: 'veg', from: ['frozen_veg', 'carrot', 'bell_pepper', 'corn_frozen', 'broccoli', 'green_beans', 'mushrooms', 'onion'], g: 130, max: 3, need: true },
      { role: 'egg', from: ['eggs'], g: 50 },
      { role: 'sauce', from: ['soy_sauce'], g: 18, need: true },
      { role: 'aromatic', from: ['garlic'], g: 6 }, { role: 'fat', from: ['olive_oil'], g: 8, need: true }],
    steps: ['{starch_cook}. Spread it on a tray to cool and dry (day-old rice is best).',
      'Heat half the oil in a large pan over high heat; {protein_pan}. Move to a plate.',
      'Push to the side and scramble the {egg} until just set.',
      'Add the rest of the oil and stir-fry the {veg} for 3–4 minutes until crisp-tender[, adding the {aromatic} for the last 30 seconds].',
      'Add the rice and press it flat; let it sizzle without stirring for 1 minute, then toss. Return the {protein}, add the {sauce}, toss and taste for salt.'],
    tip: 'High heat and cold, dry rice are what make fried rice taste like a takeaway; a wet pan steams it into mush.',
  },
  {
    id: 'stir-fry', meals: ['lunch', 'dinner'], cuisine: 'Asian-inspired',
    names: ['{sauce_t} {protein_t} Stir-Fry', '{protein_t} & {veg_t} Stir-Fry'],
    parts: [P(['chicken_breast', 'chicken_thigh', 'sirloin', 'shrimp', 'pork_tenderloin', 'tofu']),
      { role: 'starch', from: ['white_rice', 'brown_rice', 'quinoa'], g: 70, need: true },
      { role: 'veg', from: STIR_VEG, g: 160, max: 3, need: true },
      { role: 'sauce', from: ['teriyaki', 'soy_sauce'], g: 30, need: true },
      { role: 'aromatic', from: ['garlic'], g: 6 }, { role: 'fat', from: ['olive_oil'], g: 8, need: true }],
    steps: ['{starch_cook}.', 'Heat the oil in a wok or large pan over high heat; {protein_pan}. Move to a plate.',
      'Stir-fry the {veg} for 3–4 minutes, keeping them crisp[; add the {aromatic} for the last 30 seconds].',
      'Return the {protein}, pour in the {sauce} with 2 tbsp water and toss for 1 minute until glossy.', 'Serve over the {starch}.'],
    tip: "Cook the protein and vegetables separately so the pan stays hot; crowding it steams instead of sears.",
  },
  {
    id: 'tacos', meals: ['lunch', 'dinner'], cuisine: 'Mexican',
    names: ['{protein_t} Tacos'],
    parts: [P(['ground_beef', 'ground_turkey', 'chicken_thigh', 'chicken_breast', 'shrimp', 'tilapia', 'sirloin', 'black_beans'], 130),
      { role: 'starch', from: ['corn_tortillas', 'tortillas'], g: 78, need: true },
      { role: 'season', from: ['taco_seasoning'], g: 7, need: true },
      { role: 'salsa', from: ['salsa'], g: 45 },
      { role: 'topping', from: ['red_onion', 'onion', 'cilantro', 'romaine', 'tomato', 'avocado', 'corn_frozen'], g: 60, max: 3, need: true },
      { role: 'cheese', from: ['cheddar', 'feta'], g: 15 }, { role: 'acid', from: ['lime'], g: 20 },
      { role: 'fat', from: ['olive_oil'], g: 5, need: true }],
    steps: ['Heat the oil in a skillet; {protein_pan}. Stir in the {season} with a splash of water and simmer 2 minutes.',
      '{starch_cook}.', 'Chop the {topping}.',
      'Fill the tortillas with the {protein}, then the {topping}[, {salsa}][ and {cheese}].[ Squeeze {acid} over the top.]'],
    tip: 'Finish with acid (lime or salsa) and something fresh and crunchy; it lifts the whole taco.',
  },
  {
    id: 'burrito-bowl', meals: ['lunch', 'dinner'], cuisine: 'Mexican',
    names: ['{protein_t} Burrito Bowl'],
    parts: [P(['chicken_thigh', 'chicken_breast', 'ground_turkey', 'ground_beef', 'sirloin', 'shrimp', 'tofu', 'black_beans'], 120),
      { role: 'starch', from: ['white_rice', 'brown_rice', 'quinoa'], g: 60, need: true },
      { role: 'beans', from: ['black_beans'], g: 80 },
      { role: 'season', from: ['taco_seasoning'], g: 6, need: true },
      { role: 'topping', from: ['corn_frozen', 'bell_pepper', 'tomato', 'romaine', 'red_onion', 'avocado', 'cilantro'], g: 90, max: 3, need: true },
      { role: 'salsa', from: ['salsa'], g: 50 }, { role: 'cheese', from: ['cheddar'], g: 15 }, { role: 'cream', from: ['greek_yogurt'], g: 40 },
      { role: 'acid', from: ['lime'], g: 20 }, { role: 'fat', from: ['olive_oil'], g: 6, need: true }],
    steps: ['{starch_cook}[; stir in a squeeze of {acid}].', 'Heat the oil in a skillet; {protein_pan}. Add the {season} and a splash of water and cook 2 minutes.',
      'Warm the {beans} in a small pan.', 'Chop the {topping}.',
      'Build bowls: {starch}, {protein}[, {beans}], then the {topping}.[ Spoon over {salsa}.][ Scatter with {cheese}.][ Add a spoon of {cream}.]'],
    tip: 'Season every layer a little (salted rice, seasoned protein, salsa) rather than one big hit at the end.',
  },
  {
    id: 'fajitas', meals: ['dinner'], cuisine: 'Tex-Mex',
    names: ['{protein_t} Fajitas'],
    parts: [P(['chicken_breast', 'chicken_thigh', 'sirloin', 'shrimp', 'tofu'], 130),
      { role: 'veg', from: ['bell_pepper', 'onion', 'red_onion', 'mushrooms', 'zucchini'], g: 170, max: 2, need: true },
      { role: 'starch', from: ['tortillas', 'corn_tortillas'], g: 98, need: true },
      { role: 'season', from: ['taco_seasoning'], g: 7, need: true },
      { role: 'cream', from: ['greek_yogurt'], g: 40 }, { role: 'salsa', from: ['salsa'], g: 40 }, { role: 'extra', from: ['avocado'], g: 50 },
      { role: 'acid', from: ['lime'], g: 20 }, { role: 'fat', from: ['olive_oil'], g: 8, need: true }],
    steps: ['Slice the {veg} into strips. Toss the {protein} with the {season} and half the oil.',
      'Heat a large skillet until smoking; {protein_pan}. Move to a plate.',
      'Add the rest of the oil and the {veg}; cook 5–6 minutes until charred at the edges but still crisp.',
      'Return the {protein}[ and squeeze over the {acid}].', '{starch_cook}.[ Serve with {cream}.][ Spoon over {salsa}.][ Add sliced {extra}.]'],
    tip: 'A very hot pan gives the charred edges that make fajitas; cook in batches if the pan is small.',
  },
  {
    id: 'quesadilla', meals: ['lunch', 'dinner'], cuisine: 'Mexican',
    names: ['{protein_t} & {veg_t} Quesadillas', '{protein_t} Quesadillas'],
    parts: [P(['chicken_breast', 'chicken_thigh', 'black_beans', 'ground_turkey', 'shrimp', 'turkey_deli'], 100),
      { role: 'starch', from: ['tortillas'], g: 98, need: true },
      { role: 'cheese', from: ['cheddar', 'mozzarella'], g: 40, need: true },
      { role: 'veg', from: ['bell_pepper', 'onion', 'spinach', 'mushrooms', 'corn_frozen', 'zucchini'], g: 80, max: 2 },
      { role: 'season', from: ['taco_seasoning'], g: 4 }, { role: 'salsa', from: ['salsa'], g: 50 }, { role: 'cream', from: ['greek_yogurt'], g: 30 },
      { role: 'fat', from: ['olive_oil'], g: 4, need: true }],
    steps: ['Heat the oil in a skillet; {protein_pan}[, then stir in the {season}].', 'Add the {veg} and cook 3–4 minutes until soft; move everything to a bowl.',
      'Lay a tortilla in the dry pan, cover half with {cheese}, the filling and a little more cheese, and fold.',
      'Cook 2–3 minutes a side over medium heat until golden and melted. Cut into wedges.', '[Serve with {salsa}.][ Add a spoon of {cream}.]'],
    tip: 'Medium heat, not high: the outside should crisp in the time it takes the cheese to melt.',
  },
  {
    id: 'sheet-pan', meals: ['dinner'], cuisine: 'American',
    names: ['Sheet-Pan {protein_t} with {starch_t} & {veg_t}', 'Sheet-Pan {protein_t} & {veg_t}'],
    parts: [P(['chicken_thigh', 'chicken_breast', 'salmon', 'pork_tenderloin', 'sirloin', 'tilapia', 'shrimp', 'tofu', 'chickpeas'], 150),
      { role: 'starch', from: ['potato', 'sweet_potato'], g: 220, need: true },
      { role: 'veg', from: ROAST_VEG, g: 170, max: 2, need: true },
      { role: 'acid', from: ['lemon', 'lime'], g: 25 }, { role: 'aromatic', from: ['garlic'], g: 6 },
      { role: 'fat', from: ['olive_oil'], g: 12, need: true }],
    steps: ['Heat the oven to 425°F. Cut the {starch} into 2 cm cubes, toss with a third of the oil, salt and pepper and roast 15 minutes.',
      'Toss the {veg} and {protein} with the rest of the oil[, the {aromatic}], salt, pepper and a pinch of paprika.',
      'Add them to the tray in a single layer (use two trays if crowded) and roast {protein_oven_min} more minutes, until {protein_oven_done}.',
      'Squeeze the {acid} over everything before serving.'],
    tip: 'Give everything space on the tray; crowded vegetables steam instead of browning.',
  },
  {
    id: 'seared-plate', meals: ['dinner'], cuisine: 'Bistro',
    names: ['{acid_t}-Garlic {protein_t} with {veg_t} and {starch_t}', 'Pan-Seared {protein_t} with {veg_t}'],
    parts: [P(['salmon', 'tilapia', 'chicken_breast', 'pork_tenderloin', 'sirloin', 'shrimp'], 150),
      { role: 'starch', from: ['white_rice', 'quinoa', 'brown_rice', 'potato', 'sweet_potato'], g: 65, need: true },
      { role: 'veg', from: ['asparagus', 'green_beans', 'broccoli', 'spinach', 'zucchini'], g: 150, need: true },
      { role: 'acid', from: ['lemon', 'lime'], g: 30 }, { role: 'aromatic', from: ['garlic'], g: 6 },
      { role: 'butter', from: ['butter'], g: 8 }, { role: 'fat', from: ['olive_oil'], g: 8, need: true }],
    steps: ['{starch_cook}.', 'Pat the {protein} very dry and season with salt and pepper.',
      'Heat the oil in a skillet over medium-high; {protein_pan}. Rest on a plate.',
      'In the same pan cook the {veg} 4–5 minutes with a splash of water until bright and tender.',
      'Turn the heat down[, add the {butter}][ and the {aromatic}] for 1 minute[, squeeze in the {acid}] and spoon the pan juices over the {protein}.'],
    tip: 'Dry the surface and leave it alone in the hot pan; moving it too soon tears the crust.',
  },
  {
    id: 'tomato-pasta', meals: ['lunch', 'dinner'], cuisine: 'Italian-American',
    names: ['{protein_t} {sauce_t} Pasta', 'Pasta with {veg_t} and {sauce_t}'],
    parts: [{ role: 'protein', from: ['ground_turkey', 'ground_beef', 'chicken_breast', 'chicken_thigh', 'shrimp', 'chickpeas', 'lentils'], g: 110 },
      { role: 'starch', from: ['pasta'], g: 85, need: true },
      { role: 'sauce', from: ['marinara', 'diced_tomatoes'], g: 140, need: true },
      { role: 'veg', from: SOFT_VEG, g: 100, max: 2 },
      { role: 'cheese', from: ['parmesan', 'mozzarella', 'feta'], g: 12 },
      { role: 'aromatic', from: ['garlic'], g: 6 }, { role: 'fat', from: ['olive_oil'], g: 8, need: true }],
    steps: ['{starch_cook}.', 'Heat the oil in a large pan[; {protein_pan}].', 'Add the {veg}[ and {aromatic}] and cook 3–4 minutes until soft.',
      'Pour in the {sauce}, season and simmer 8–10 minutes until thick.', 'Toss the pasta into the sauce with a splash of pasta water until glossy.[ Top with {cheese}.]'],
    tip: 'Finish the pasta in the sauce with a little starchy pasta water so the sauce clings instead of pooling.',
  },
  {
    id: 'pesto-pasta', meals: ['lunch', 'dinner'], cuisine: 'Italian',
    names: ['{protein_t} Pesto Pasta with {veg_t}', 'Pesto Pasta with {veg_t}'],
    parts: [{ role: 'protein', from: ['chicken_breast', 'shrimp', 'chicken_thigh', 'chickpeas', 'salmon'], g: 120 },
      { role: 'starch', from: ['pasta'], g: 80, need: true }, { role: 'sauce', from: ['pesto'], g: 30, need: true },
      { role: 'veg', from: ['cherry_tomato', 'spinach', 'zucchini', 'asparagus', 'broccoli', 'green_beans', 'mushrooms'], g: 110, max: 2, need: true },
      { role: 'cheese', from: ['parmesan'], g: 10 }, { role: 'acid', from: ['lemon'], g: 15 }, { role: 'fat', from: ['olive_oil'], g: 5, need: true }],
    steps: ['{starch_cook}.', 'Heat the oil in a large pan[; {protein_pan}].', 'Add the {veg} and cook 3 minutes until just tender.',
      'Off the heat, toss in the pasta, the {sauce} and a splash of pasta water.[ Add a squeeze of {acid}.]', '[Top with {cheese}.]'],
    tip: 'Never cook pesto over heat; toss it in at the end so the basil stays green and fresh.',
  },
  {
    id: 'curry', meals: ['dinner'], cuisine: 'Thai-inspired',
    names: ['{protein_t} Red Curry with {veg_t}', '{protein_t} Coconut Curry'],
    parts: [P(['chicken_thigh', 'chicken_breast', 'shrimp', 'tofu', 'chickpeas'], 130),
      { role: 'sauce', from: ['coconut_milk'], g: 130, need: true }, { role: 'paste', from: ['curry_paste'], g: 15, need: true },
      { role: 'veg', from: ['bell_pepper', 'green_beans', 'broccoli', 'zucchini', 'spinach', 'carrot', 'onion', 'mushrooms'], g: 140, max: 3, need: true },
      { role: 'starch', from: ['white_rice', 'brown_rice', 'quinoa'], g: 65, need: true },
      { role: 'acid', from: ['lime'], g: 20 }, { role: 'herb', from: ['cilantro'], g: 5 }, { role: 'aromatic', from: ['garlic'], g: 6 },
      { role: 'fat', from: ['olive_oil'], g: 6, need: true }],
    steps: ['{starch_cook}.', 'Heat the oil in a deep pan and fry the {paste}[ and {aromatic}] for 1 minute until fragrant.',
      'Add the {protein} and stir to coat; for raw meat cook 3 minutes.', 'Pour in the {sauce} with ½ cup water and simmer 8 minutes.',
      'Add the {veg} and simmer 4–5 minutes until just tender and the {protein} is cooked through.',
      'Finish with[ {acid} juice and] a pinch of salt[; scatter {herb} on top] and serve over the {starch}.'],
    tip: 'Frying the curry paste in oil first wakes up the spices; a squeeze of lime at the end balances the richness.',
  },
  {
    id: 'chili', meals: ['lunch', 'dinner'], cuisine: 'Tex-Mex',
    names: ['{protein_t} Chili', 'Three-Bean Veggie Chili'],
    parts: [P(['ground_turkey', 'ground_beef', 'lentils', 'black_beans', 'chickpeas'], 120),
      { role: 'tomato', from: ['diced_tomatoes', 'marinara'], g: 200, need: true },
      { role: 'beans', from: ['black_beans', 'chickpeas'], g: 100 },
      { role: 'veg', from: ['onion', 'bell_pepper', 'corn_frozen', 'carrot', 'zucchini'], g: 110, max: 3, need: true },
      { role: 'season', from: ['taco_seasoning'], g: 8, need: true },
      { role: 'cheese', from: ['cheddar'], g: 15 }, { role: 'cream', from: ['greek_yogurt'], g: 40 },
      { role: 'aromatic', from: ['garlic'], g: 6 }, { role: 'fat', from: ['olive_oil'], g: 6, need: true }],
    steps: ['Heat the oil in a pot and cook the {veg} 5 minutes until soft[; add the {aromatic} for the last minute].',
      '{protein_pan}.', 'Stir in the {season}, then the {tomato}[, {beans}] and ½ cup water.',
      'Simmer 20–25 minutes, stirring now and then, until thick. Taste for salt.', '[Serve topped with {cheese}.][ Add a spoon of {cream}.]'],
    tip: 'Chili is better after a long simmer and even better the next day, so it is a great one to make ahead.',
  },
  {
    id: 'soup', meals: ['lunch', 'dinner'], cuisine: 'Home-style',
    names: ['{protein_t} & {veg_t} Soup', '{protein_t} Soup'],
    parts: [P(['chicken_breast', 'chicken_thigh', 'lentils', 'chickpeas', 'ground_turkey', 'black_beans'], 110),
      { role: 'broth', from: ['chicken_broth'], g: 350, need: true },
      { role: 'veg', from: ['carrot', 'onion', 'zucchini', 'green_beans', 'spinach', 'mushrooms', 'potato', 'diced_tomatoes', 'corn_frozen'], g: 160, max: 3, need: true },
      { role: 'starch', from: ['pasta', 'white_rice', 'potato', 'whole_wheat_bread'], g: 35 },
      { role: 'acid', from: ['lemon'], g: 15 }, { role: 'aromatic', from: ['garlic'], g: 6 }, { role: 'fat', from: ['olive_oil'], g: 6, need: true }],
    steps: ['Heat the oil in a pot and cook the {veg} 5–6 minutes until starting to soften[; add the {aromatic} for the last minute].',
      'Add the {broth} and the {protein}; simmer 15–20 minutes until everything is tender (shred chicken with two forks).',
      'Add the {starch} for its cooking time if using.', 'Season well[ and finish with a squeeze of {acid}].'],
    tip: 'Soups taste flat without enough salt and a little acid at the end; taste and adjust before serving.',
  },
  {
    id: 'grain-bowl', meals: ['lunch', 'dinner'], cuisine: 'Mediterranean',
    names: ['{protein_t} {starch_t} Bowl with {veg_t}', 'Mediterranean {protein_t} Bowl'],
    parts: [P(['chicken_breast', 'chicken_thigh', 'chickpeas', 'salmon', 'shrimp', 'tofu', 'eggs', 'lentils'], 130),
      { role: 'starch', from: ['quinoa', 'brown_rice', 'white_rice'], g: 60, need: true },
      { role: 'veg', from: ['cucumber', 'cherry_tomato', 'tomato', 'red_onion', 'bell_pepper', 'spinach', 'romaine', 'carrot'], g: 120, max: 3, need: true },
      { role: 'dressing', from: ['hummus', 'greek_yogurt', 'feta', 'pesto'], g: 35, max: 2 },
      { role: 'acid', from: ['lemon', 'lime'], g: 25 }, { role: 'fat', from: ['olive_oil'], g: 10, need: true }],
    steps: ['{starch_cook}.', 'Season the {protein} with salt, pepper and a pinch of cumin; heat a third of the oil in a pan and {protein_pan}.',
      'Chop the {veg}.', 'Whisk the rest of the oil with[ the {acid} juice,] salt and pepper.',
      'Build bowls: {starch}, {veg} and {protein}[, with a spoon of {dressing}]; drizzle with the dressing.'],
    tip: 'A grain bowl needs contrast: something warm, something crunchy and fresh, and something creamy.',
  },
  {
    id: 'big-salad', meals: ['lunch'], cuisine: 'Greek-style',
    names: ['Greek {protein_t} Salad', '{protein_t} Chopped Salad'],
    parts: [P(['chicken_breast', 'chickpeas', 'tuna_can', 'shrimp', 'salmon', 'eggs', 'turkey_deli'], 130),
      { role: 'greens', from: ['romaine', 'spinach'], g: 90, need: true },
      { role: 'veg', from: ['cucumber', 'cherry_tomato', 'tomato', 'red_onion', 'bell_pepper', 'carrot'], g: 140, max: 3, need: true },
      { role: 'cheese', from: ['feta', 'parmesan', 'cheddar'], g: 25 },
      { role: 'starch', from: ['whole_wheat_bread', 'tortillas', 'quinoa'], g: 50 },
      { role: 'acid', from: ['lemon', 'lime'], g: 25 }, { role: 'fat', from: ['olive_oil'], g: 12, need: true }],
    steps: ['{protein_prep}.',
      'Chop the {greens} and the {veg} into bite-size pieces.', 'Whisk the oil with[ the {acid} juice,] salt, pepper and a pinch of dried oregano.',
      'Toss the salad with the dressing, then top with the {protein}[ and {cheese}].', 'Serve with {starch} on the side.'],
    tip: 'Dress the salad right before eating and season the dressing well; most salads are under-seasoned.',
  },
  {
    id: 'sandwich', meals: ['lunch'], cuisine: 'Deli',
    names: ['{protein_t} Salad Sandwich', '{protein_t} Wrap'],
    parts: [P(['tuna_can', 'chicken_breast', 'turkey_deli', 'chickpeas'], 110),
      { role: 'starch', from: ['whole_wheat_bread', 'tortillas', 'english_muffin'], g: 64, need: true },
      { role: 'binder', from: ['greek_yogurt', 'hummus', 'avocado'], g: 40, need: true },
      { role: 'veg', from: ['romaine', 'spinach', 'tomato', 'cucumber', 'red_onion', 'bell_pepper', 'carrot'], g: 70, max: 2, need: true },
      { role: 'acid', from: ['lemon'], g: 10 }, { role: 'cheese', from: ['cheddar', 'feta'], g: 15 }],
    steps: ['{protein_prep}, then chop.',
      'Mix the {protein} with the {binder},[ a squeeze of {acid},] salt and pepper.',
      '{starch_cook}.', 'Layer the {veg}, the filling[ and {cheese}] on the {starch} and close it up.'],
    tip: 'Greek yogurt with lemon is a lighter, tangy swap for mayo in tuna or chicken salad.',
  },
  {
    id: 'stuffed-sweet-potato', meals: ['lunch', 'dinner'], cuisine: 'American',
    names: ['{protein_t}-Stuffed Sweet Potatoes'],
    parts: [P(['black_beans', 'ground_turkey', 'chicken_breast', 'chickpeas', 'ground_beef'], 120),
      { role: 'starch', from: ['sweet_potato', 'potato'], g: 250, need: true },
      { role: 'topping', from: ['salsa', 'corn_frozen', 'spinach', 'red_onion', 'cilantro', 'avocado'], g: 70, max: 2, need: true },
      { role: 'cream', from: ['greek_yogurt'], g: 40 }, { role: 'cheese', from: ['cheddar', 'feta'], g: 15 },
      { role: 'season', from: ['taco_seasoning'], g: 5 }, { role: 'fat', from: ['olive_oil'], g: 5, need: true }],
    steps: ['Prick the {starch} and microwave 8–10 minutes (or bake at 425°F for 45 minutes) until soft.',
      'Heat the oil in a skillet; {protein_pan}.[ Stir in the {season} and a splash of water.]',
      'Split the potatoes, fluff the insides with a fork and season with salt.', 'Pile in the {protein}, then the {topping}[, {cheese}][ and {cream}].'],
    tip: 'Salt the inside of the potato before filling; it makes the whole thing taste seasoned.',
  },
  {
    id: 'shakshuka', meals: ['breakfast', 'lunch', 'dinner'], cuisine: 'North African',
    names: ['Shakshuka with {cheese_t}', 'Shakshuka'],
    parts: [{ role: 'protein', from: ['eggs'], g: 150, need: true },
      { role: 'tomato', from: ['diced_tomatoes', 'marinara'], g: 200, need: true },
      { role: 'veg', from: ['onion', 'bell_pepper', 'spinach', 'red_onion'], g: 100, max: 2, need: true },
      { role: 'cheese', from: ['feta'], g: 20 }, { role: 'starch', from: ['whole_wheat_bread'], g: 64 },
      { role: 'aromatic', from: ['garlic'], g: 6 }, { role: 'fat', from: ['olive_oil'], g: 8, need: true }],
    steps: ['Heat the oil in a skillet and cook the {veg} 5–6 minutes until soft; add[ the {aromatic},] 1 tsp cumin and 1 tsp paprika for 1 minute.',
      'Add the {tomato}, season and simmer 8–10 minutes until thick.', 'Make small wells and crack in the eggs. Cover and cook 5–7 minutes until the whites set but yolks are runny.',
      '[Crumble over the {cheese}.][ {starch_cook} for dipping.]'],
    tip: 'Cover the pan so the tops of the eggs steam and set while the yolks stay soft.',
  },
  {
    id: 'frittata', meals: ['breakfast', 'lunch', 'dinner'], cuisine: 'Italian',
    names: ['{veg_t} & {cheese_t} Frittata', '{veg_t} Frittata'],
    parts: [{ role: 'protein', from: ['eggs'], g: 150, need: true },
      { role: 'whites', from: ['egg_whites'], g: 60 },
      { role: 'veg', from: ['spinach', 'bell_pepper', 'mushrooms', 'onion', 'zucchini', 'cherry_tomato', 'asparagus', 'broccoli'], g: 110, max: 3, need: true },
      { role: 'potato', from: ['potato', 'sweet_potato'], g: 100 },
      { role: 'cheese', from: ['feta', 'cheddar', 'parmesan', 'mozzarella'], g: 25 },
      { role: 'starch', from: ['whole_wheat_bread', 'english_muffin'], g: 50 },
      { role: 'fat', from: ['olive_oil'], g: 6, need: true }],
    steps: ['Heat the oven to 400°F and warm the oil in an oven-safe skillet.[ Dice the {potato} small and cook it 8 minutes until tender.]',
      'Add the {veg} and cook 4 minutes until soft; season with salt and pepper.',
      'Whisk the eggs[ with the {whites}] and a pinch of salt, pour over the vegetables[ and scatter the {cheese} on top].',
      'Cook 2 minutes on the stove until the edges set, then bake 10–12 minutes until just firm in the middle.', 'Slice into wedges.[ {starch_cook} to serve.]'],
    tip: 'Take it out while the centre still has a slight wobble; it keeps cooking and stays tender.',
  },
  {
    id: 'hash', meals: ['breakfast', 'lunch', 'dinner'], cuisine: 'Diner',
    names: ['{protein_t} & {starch_t} Hash', '{starch_t} Hash with Eggs'],
    parts: [{ role: 'starch', from: ['potato', 'sweet_potato'], g: 200, need: true },
      { role: 'protein', from: ['ground_turkey', 'chicken_thigh', 'black_beans', 'ground_beef', 'turkey_deli'], g: 90 },
      { role: 'egg', from: ['eggs'], g: 100 },
      { role: 'veg', from: ['onion', 'bell_pepper', 'spinach', 'mushrooms', 'zucchini'], g: 100, max: 2, need: true },
      { role: 'cheese', from: ['cheddar'], g: 15 }, { role: 'salsa', from: ['salsa'], g: 40 }, { role: 'fat', from: ['olive_oil'], g: 10, need: true }],
    steps: ['Dice the {starch} into 1.5 cm cubes and microwave 4 minutes to par-cook.',
      'Heat the oil in a large skillet; cook the potatoes undisturbed 5 minutes, then stir and cook 5 more until crisp.',
      '[Push the potatoes aside and {protein_pan}. ]Add the {veg} and cook 4 minutes. Season with salt, pepper and paprika.',
      'Make wells and crack in the {egg}; cover and cook 4–5 minutes until set.', '[Top with {cheese}.][ Serve with {salsa}.]'],
    tip: 'Par-cooking the potatoes first means they crisp outside without burning before the middle is soft.',
  },

  // ================= Breakfast =================
  {
    id: 'egg-toast', meals: ['breakfast'], cuisine: 'Café',
    names: ['{extra_t} Toast with Eggs', 'Eggs on Toast with {veg_t}'],
    parts: [{ role: 'protein', from: ['eggs'], g: 100, need: true },
      { role: 'starch', from: ['whole_wheat_bread', 'english_muffin', 'bagel'], g: 64, need: true },
      { role: 'extra', from: ['avocado', 'cottage_cheese', 'hummus'], g: 60 },
      { role: 'veg', from: ['spinach', 'tomato', 'cherry_tomato', 'mushrooms'], g: 60, max: 2 },
      { role: 'cheese', from: ['feta', 'cheddar'], g: 15 }, { role: 'fat', from: ['olive_oil', 'butter'], g: 4, need: true }],
    steps: ['{starch_cook}.', 'Heat the {fat} in a small pan[, cook the {veg} 2 minutes and set aside].',
      'Fry or softly scramble the eggs over medium-low heat.', '[Spread the toast with {extra}. ]Top with[ the {veg} and] the eggs[ and {cheese}]; finish with salt, pepper and chilli flakes.'],
    tip: 'Low heat makes soft, creamy eggs; high heat makes them rubbery.',
  },
  {
    id: 'breakfast-burrito', meals: ['breakfast'], cuisine: 'Tex-Mex',
    names: ['{protein_t} Breakfast Burritos', 'Egg & {veg_t} Breakfast Burritos'],
    parts: [{ role: 'egg', from: ['eggs'], g: 100, need: true },
      { role: 'protein', from: ['ground_turkey', 'black_beans', 'turkey_deli', 'ground_beef'], g: 60 },
      { role: 'starch', from: ['tortillas'], g: 49, need: true },
      { role: 'veg', from: ['bell_pepper', 'onion', 'spinach', 'potato'], g: 60, max: 2 },
      { role: 'cheese', from: ['cheddar'], g: 15 }, { role: 'salsa', from: ['salsa'], g: 30 }, { role: 'fat', from: ['olive_oil'], g: 4, need: true }],
    steps: ['Heat the oil in a skillet[ and cook the {veg} 4 minutes].', '[{protein_pan}.]', 'Add the beaten eggs and scramble softly.',
      'Warm the tortillas, fill with the eggs[, {cheese}][ and {salsa}], and roll up tightly.', 'Toast seam-side down in the pan for 1 minute to seal. Wrap extras in foil to freeze.'],
    tip: 'Toasting the rolled burrito seam-side down seals it so it holds together.',
  },
  {
    id: 'oats', meals: ['breakfast'], cuisine: 'Breakfast',
    names: ['{fruit_t} Overnight Oats', 'Protein Overnight Oats'],
    parts: [{ role: 'starch', from: ['oats'], g: 50, need: true },
      { role: 'liquid', from: ['milk', 'almond_milk'], g: 120, need: true },
      { role: 'protein', from: ['greek_yogurt', 'protein_powder', 'cottage_cheese'], g: 120 },
      { role: 'fruit', from: FRUIT, g: 80 }, { role: 'extra', from: ['chia_seeds', 'peanut_butter', 'almonds'], g: 12 },
      { role: 'sweet', from: ['honey', 'maple_syrup'], g: 8 }],
    steps: ['Stir the oats and {liquid}[ with the {protein}][, {extra}][ and {sweet}] in a jar with a pinch of salt.', 'Cover and refrigerate overnight.', 'Eat cold or warmed[, topped with the {fruit}].'],
    tip: 'A pinch of salt makes oats taste sweeter and rounder.',
  },
  {
    id: 'yogurt-bowl', meals: ['breakfast', 'snack'], cuisine: 'Breakfast',
    names: ['{fruit_t} Yogurt Bowl'],
    parts: [{ role: 'protein', from: ['greek_yogurt', 'cottage_cheese'], g: 200, need: true },
      { role: 'fruit', from: FRUIT, g: 80, need: true }, { role: 'crunch', from: ['granola', 'almonds', 'oats', 'chia_seeds'], g: 30 },
      { role: 'sweet', from: ['honey', 'maple_syrup', 'peanut_butter'], g: 8 }],
    steps: ['Spoon the {protein} into a bowl.', 'Top with the {fruit}[ and {crunch}].', '[Drizzle with {sweet}.]'],
    tip: 'Add the crunchy topping just before eating so it stays crisp.',
  },
  {
    id: 'smoothie', meals: ['breakfast', 'snack'], cuisine: 'Breakfast',
    names: ['{fruit_t} Protein Smoothie'],
    parts: [{ role: 'fruit', from: FRUIT, g: 120, max: 2, need: true },
      { role: 'liquid', from: ['milk', 'almond_milk'], g: 240, need: true },
      { role: 'protein', from: ['protein_powder', 'greek_yogurt'], g: 30, need: true },
      { role: 'extra', from: ['peanut_butter', 'oats', 'spinach', 'chia_seeds'], g: 15, max: 2 }],
    steps: ['Add the {liquid} to the blender first, then the {protein}[, {extra}] and {fruit}.', 'Blend 45–60 seconds until smooth; add ice or a splash more liquid to adjust thickness.'],
    tip: 'Frozen fruit makes it thick and cold without watering it down with ice.',
  },

  // ================= Snacks =================
  {
    id: 'snack-plate', meals: ['snack'], cuisine: 'Snack',
    names: ['{dip_t} & Veggie Snack Plate'],
    parts: [{ role: 'dip', from: ['hummus', 'cottage_cheese', 'greek_yogurt'], g: 70, need: true },
      { role: 'veg', from: ['carrot', 'cucumber', 'bell_pepper', 'cherry_tomato'], g: 120, max: 2, need: true },
      { role: 'crunch', from: ['rice_cakes', 'whole_wheat_bread', 'almonds'], g: 20 }],
    steps: ['Cut the {veg} into sticks.', 'Serve with the {dip}[ and {crunch}].'],
    tip: 'Season a yogurt or cottage cheese dip with salt, pepper and lemon to make it taste like a real dip.',
  },
  {
    id: 'pb-fruit', meals: ['snack'], cuisine: 'Snack',
    names: ['{fruit_t} with Peanut Butter'],
    parts: [{ role: 'fruit', from: ['apple', 'banana'], g: 150, need: true }, { role: 'spread', from: ['peanut_butter'], g: 25, need: true },
      { role: 'crunch', from: ['rice_cakes', 'granola', 'chia_seeds'], g: 15 }],
    steps: ['Slice the {fruit}.', 'Serve with the {spread} for dipping[ and sprinkle with {crunch}].'],
    tip: 'A sprinkle of salt on peanut butter and fruit is a small trick that makes it taste like dessert.',
  },
];

/** The whole book: the core pages plus the extra pages in book-more.js. */
export const BOOK = [...CORE, ...MORE];

// ------------------------------------------------------------------ matching

const fill = (s, vars) => s.replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);
const unfilled = (s) => /\{\w+\}/.test(s);
/** Fill a step. [Bracketed] parts vanish if they mention a part the kitchen lacks; otherwise the whole step goes. */
export function render(s, vars) {
  const out = fill(s.replace(/\[([^\]]*)\]/g, (m, inner) => (unfilled(fill(inner, vars)) ? '' : inner)), vars);
  if (unfilled(out)) return null;
  let t = out.replace(/\s+([,.;])/g, '$1').replace(/,([.;])/g, '$1').replace(/\s{2,}/g, ' ').trim();
  // A sentence left hanging by a missing part ("Serve with." / "…and top with.") is trimmed or dropped.
  t = t.split(/(?<=[.;])\s+/).map((x) => x.replace(/\s+and\s+(?:top|serve|finish|drizzle)\w*(?:\s+\w+)?\s+with([.;])$/i, '$1'))
    .filter((x) => !/\b(with|and|of|the)[.;]$/i.test(x)).join(' ');
  return t && /\w/.test(t) ? t.charAt(0).toUpperCase() + t.slice(1) : null;
}
const list = (names) => (names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/**
 * Turn kitchen items into a stock lookup. `items` come from remixOptions().leftovers:
 * { id, name, grams } with grams null meaning "plenty". `pantry` are names or {id}s.
 */
export function stockFrom(items, pantry = []) {
  const stock = new Map();
  for (const i of items) if (i.id && INGREDIENTS[i.id]) stock.set(i.id, i.grams == null ? Infinity : i.grams);
  for (const p of pantry) {
    const id = typeof p === 'string' ? Object.keys(INGREDIENTS).find((k) => INGREDIENTS[k].name === p || k === p) : p?.id;
    if (id && INGREDIENTS[id]) stock.set(id, Infinity);
  }
  return stock;
}

/**
 * Fill one dish from the kitchen, or null if a required part is missing.
 * Prefers ingredients the book lists first, but only those with enough on hand.
 */
export function fillDish(dish, stock, { people = 2, vegetarian = false } = {}) {
  const chosen = {};
  const used = new Set();
  let leftoverUse = 0;
  for (const part of dish.parts) {
    const max = part.max || 1;
    const picks = [];
    for (const id of part.from) {
      if (picks.length >= max || used.has(id)) continue;
      if (vegetarian && NOT_VEGETARIAN.has(id)) continue;
      const have = stock.get(id);
      if (have == null) continue;
      // With several protein options, scale each to a sensible serving; a single option keeps the dish's own amount.
      const g = (part.role === 'protein' && part.from.length > 1 && PROTEIN_G[id]) || part.g;
      const share = max > 1 ? g / Math.min(max, 2) : g;
      if (have < share * people * 0.6) continue; // not enough left to matter
      picks.push({ id, g: share });
      used.add(id);
      if (Number.isFinite(have)) leftoverUse += 1;
    }
    if (!picks.length) {
      if (part.need) return null;
      continue;
    }
    // Split the part's weight across its picks (e.g. 160 g of veg = 80 g peppers + 80 g broccoli).
    if (picks.length > 1) for (const p of picks) p.g = (part.g / picks.length);
    chosen[part.role] = picks;
  }
  return { dish, chosen, leftoverUse };
}

/** Every dish the kitchen can make for this meal, best first. `avoid` = dish ids to skip. */
export function dishesFor(items, pantry, meal, { people = 2, vegetarian = false, avoid = [], random = Math.random } = {}) {
  const stock = stockFrom(items, pantry);
  return BOOK.filter((d) => d.meals.includes(meal) && !avoid.includes(d.id))
    .map((d) => fillDish(d, stock, { people, vegetarian }))
    .filter(Boolean)
    .map((f) => {
      // Judge each dish against itself, so big dishes with many parts don't always win:
      // how complete it is, how much of it is leftovers (not pantry), plus plenty of chance
      // so a big book actually gets used.
      const filled = f.dish.parts.filter((p) => f.chosen[p.role]).length;
      const complete = filled / f.dish.parts.length;
      const leftovers = f.leftoverUse / Math.max(1, Object.values(f.chosen).flat().length);
      return { ...f, score: complete * 0.6 + leftovers * 0.4 + random() * 0.8 };
    })
    .sort((a, b) => b.score - a.score);
}

/** The words a filled dish's steps and names are written with. */
function vocab({ chosen }) {
  const v = {};
  for (const [role, picks] of Object.entries(chosen)) {
    v[role] = list(picks.map((p) => short(p.id)));
    v[`${role}_t`] = title(picks[0].id);
    v[`${role}_n`] = short(picks[0].id).replace(/\b\w/g, (c) => c.toUpperCase()); // plural, for "with Cherry Tomatoes"
  }
  const prot = chosen.protein?.[0]?.id;
  if (prot && PAN[prot]) v.protein_pan = PAN[prot].replace(/^(\w+)/, `$1 the ${short(prot)}`);
  v.protein_prep = prot && (MEAT.includes(prot) || FISH.includes(prot)) && !['tuna_can', 'turkey_deli'].includes(prot)
    ? `Heat a little oil in a pan and ${v.protein_pan}; let it cool slightly`
    : `Get the ${short(prot)} ready${prot === 'tuna_can' || ['chickpeas', 'black_beans'].includes(prot) ? ' (drain it well)' : ''}`;
  if (prot && OVEN[prot]) [v.protein_oven_min, v.protein_oven_done] = OVEN[prot];
  else if (prot) [v.protein_oven_min, v.protein_oven_done] = [20, 'everything is browned and cooked through'];
  const st = chosen.starch?.[0]?.id;
  if (st && STARCH[st]) v.starch_cook = STARCH[st];
  return v;
}

/**
 * The book's own recipe for a filled dish: name, ingredients (grams for `people`
 * servings), steps and the chef's tip. Shaped like an AI engine's output so it
 * goes through the same finalize/toLibraryRecipe path.
 */
export function draftRecipe(filled, { people = 2, meal = 'dinner' } = {}) {
  const v = vocab(filled);
  const name = filled.dish.names.map((n) => fill(n.replace(/ with .*$/, (m) => m.replace(/_t\}/g, '_n}')), v)).find((n) => !unfilled(n)) || filled.dish.id.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
  const steps = filled.dish.steps.map((s) => render(s, v)).filter(Boolean);
  const ingredients = [];
  for (const picks of Object.values(filled.chosen)) {
    for (const { id, g } of picks) {
      const grams = Math.round(g * people);
      const ing = INGREDIENTS[id];
      const m = macrosFor(id, grams);
      const count = ing.each && ing.each >= 20 ? Math.max(1, Math.round(grams / ing.each)) : null;
      ingredients.push({
        name: short(id), quantity: count ? `${count} (${grams} g)` : `${grams} g`, grams, matchId: id,
        kcal: m.kcal, protein: m.p, carbs: m.c, fat: m.f, estimatedPriceUSD: costFor(id, grams), aisle: ing.aisle,
      });
    }
  }
  if (!['breakfast', 'snack'].includes(meal) || filled.dish.id === 'shakshuka' || filled.dish.id === 'hash') {
    ingredients.push({ name: 'salt and black pepper', quantity: 'to taste', grams: 3, matchId: 'none', kcal: 0, protein: 0, carbs: 0, fat: 0, estimatedPriceUSD: 0.02, aisle: 'Spices' });
  }
  return {
    isRecipe: true, name, description: describe(filled, v),
    servings: people, prepMinutes: filled.dish.minutes || 30, meals: [meal], tags: [filled.dish.cuisine.toLowerCase()], ingredients, steps,
    notes: `Chef's tip: ${filled.dish.tip}`, sourcesUsed: [], uncertainties: [], bookDish: filled.dish.id,
  };
}

/** A plain one-line description from the dish's main parts. */
function describe(filled, v) {
  const lead = ['protein', 'egg', 'veg', 'topping', 'starch', 'fruit', 'sauce', 'cheese'].flatMap((r) => (filled.chosen[r] || []).map((p) => short(p.id)));
  void v;
  return `${['Snack', 'Breakfast'].includes(filled.dish.cuisine) ? 'A' : `${filled.dish.cuisine}-style`} ${filled.dish.id === 'big-salad' ? 'salad' : filled.dish.id.replace(/-/g, ' ')} with ${list([...new Set(lead)].slice(0, 3))}, made from what's already in your kitchen.`;
}

/** A book page as text, for the AI to read. */
export function pageText(filled, n, { people = 2, meal = 'dinner' } = {}) {
  const d = draftRecipe(filled, { people, meal });
  return [`DISH ${n}: ${d.name} (${filled.dish.cuisine})`,
    `Ingredients for ${people}: ${d.ingredients.map((i) => (i.matchId === 'none' ? `${i.name}, ${i.quantity}` : `${i.quantity} ${i.name}`)).join('; ')}`,
    `Method:\n${d.steps.map((s, i) => `  ${i + 1}. ${s}`).join('\n')}`,
    `Chef's tip: ${filled.dish.tip}`].join('\n');
}

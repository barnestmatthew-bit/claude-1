// Mediterranean home-cooking chef: Greek, Italian, Levantine and Spanish weeknight food.
// One base serving per recipe, grams as bought. Macros and cost come from the ingredients.

export const CHEF = {
  id: 'mediterranean',
  name: 'Mediterranean home-cooking chef',
  style: 'Greek, Italian, Levantine and Spanish home cooking',
  blurb: 'Everyday food from around the Mediterranean: beans, fish, vegetables and good olive oil, cooked simply on a weeknight and kind to the budget.',
  principles: [
    'Olive oil is the main fat. Use it generously for cooking and finishing.',
    'Beans, lentils and fish carry the protein most nights, with meat as a smaller part of the week.',
    'Canned is fine: canned sardines, chickpeas, white beans and tomatoes make fast, cheap dinners.',
    'Lemon, garlic, oregano and parsley do most of the seasoning work.',
    'Pick whole grains like bulgur, whole wheat pita and brown rice over white.',
  ],
  weekNotes: 'Buy one jar each of oregano, cumin and smoked paprika and they last for months. A can of chickpeas splits between the shakshuka and the spinach stew; a can of white beans covers two or three servings of the bean dip. Make the mujadara and the chickpea stew on Sunday: both keep 4 days and taste better on day two. Bake a tray of egg muffins for grab-and-go breakfasts and snacks. Lemons, parsley, feta and olives turn up all week, so nothing goes to waste.',
  tips: {
    'shakshuka-chickpeas': 'Make the sauce thick before adding the eggs, or the whites run everywhere.',
    'spinach-feta-egg-muffins': 'Grease the tin well or use silicone cups; they keep 4 days in the fridge and reheat in 30 seconds.',
    'tuscan-white-bean-dip': 'A splash of the bean liquid makes the dip silky without extra oil.',
    'mujadara-bulgur-lentils': 'Take the onions past golden to deep brown. That is where all the flavour comes from.',
    'spanish-chickpea-spinach-stew': 'Mash a few chickpeas into the pan to thicken the stew in seconds.',
    'greek-sheet-pan-chicken': 'Leave space between pieces on the tray so the zucchini roasts instead of steaming.',
    'garlic-shrimp-zucchini': 'Start the garlic in cool oil and warm it slowly so it turns sweet, not bitter.',
    'sardine-pan-con-tomate': 'Grate the tomato on a box grater and toss the skin; you get pure pulp in a minute.',
    'greek-fish-plaki': 'Slice the potatoes thin so they cook in the same time as the fish.',
    'salmon-cauliflower-tahini': 'Thin the tahini with lemon and cold water a spoon at a time; it seizes first, then turns creamy.',
    'lemon-chicken-broccoli-almonds': 'Toast the almonds in the dry pan first, then cook everything else in the same pan.',
    'paprika-almonds-olives-orange': 'Warm the almonds with the paprika for a minute; the smell alone makes this feel like a tapas bar.',
    'sardine-avocado-cucumber-bites': 'Use thick cucumber rounds so they hold the topping without bending.',
    'pork-souvlaki-pita': 'Marinate the pork in the morning; even 20 minutes in lemon and oregano helps.',
  },
  swaps: {
    tilapia: 'cod or pollock: any mild white fish works, buy whatever frozen fillet is cheapest',
    sardines_can: 'canned salmon or tuna if sardines are not your thing yet',
    bulgur: 'brown rice: takes longer to cook but does the same job',
    pork_tenderloin: 'chicken thighs: just as cheap and harder to overcook',
    cannellini_beans: 'chickpeas or any canned white bean',
    kalamata_olives: 'any pitted black or green olives',
    feta: 'leave it out for dairy-free; add a few more olives for the salty bite',
  },
};

// This chef's new ingredients now live in lib/ingredients.js (search "addedBy: 'mediterranean'").

export const NEW_INGREDIENTS = {}; // round two merged into lib/ingredients.js

const C = { chef: 'mediterranean' };

export const RECIPES = [
  {
    id: 'shakshuka-chickpeas', name: 'Chickpea Shakshuka with Feta', meals: ['breakfast', 'lunch'], prepMin: 25, skill: 2, activeMin: 15, totalMin: 25,
    tags: ['vegetarian', 'one-pot', 'budget'], cuisine: 'levantine', ...C,
    ingredients: [
      { id: 'eggs', g: 100 }, { id: 'chickpeas', g: 80 }, { id: 'diced_tomatoes', g: 200 }, { id: 'onion', g: 50 },
      { id: 'bell_pepper', g: 60 }, { id: 'garlic', g: 6 }, { id: 'olive_oil', g: 8 }, { id: 'cumin', g: 1.5 },
      { id: 'smoked_paprika', g: 1 }, { id: 'feta', g: 20 }, { id: 'whole_wheat_pita', g: 32 },
    ],
    steps: [
      'Soften the sliced onion and pepper in olive oil over medium heat, about 6 minutes.',
      'Stir in garlic, cumin and paprika for 30 seconds, then add the tomatoes and chickpeas. Simmer 8 minutes until thick.',
      'Make two wells, crack in the eggs, cover and cook 5–7 minutes until the whites set.',
      'Scatter feta on top and serve with warm pita for dipping.',
    ],
  },
  {
    id: 'spinach-feta-egg-muffins', name: 'Spinach, Feta & Olive Egg Muffins', meals: ['breakfast', 'snack'], prepMin: 30, skill: 1, activeMin: 10, totalMin: 30,
    tags: ['keto', 'vegetarian', 'gluten-free', 'make-ahead', 'meal-prep', 'low-carb'], cuisine: 'greek', ...C,
    ingredients: [
      { id: 'eggs', g: 150 }, { id: 'spinach', g: 40 }, { id: 'feta', g: 30 }, { id: 'kalamata_olives', g: 15 },
      { id: 'red_onion', g: 15 }, { id: 'dried_oregano', g: 0.5 },
    ],
    steps: [
      'Heat the oven to 375°F and grease a muffin tin.',
      'Chop the spinach, olives and onion and divide among 3 cups. Add the feta.',
      'Whisk the eggs with oregano and black pepper, pour over, and bake 18–20 minutes until set.',
    ],
  },
  {
    id: 'tuscan-white-bean-dip', name: 'Tuscan White Bean & Red Pepper Dip with Veg', meals: ['snack'], prepMin: 10, skill: 1, activeMin: 10, totalMin: 10,
    tags: ['vegan', 'dairy-free', 'gluten-free', 'no-cook', 'quick', 'make-ahead', 'budget'], cuisine: 'italian', ...C,
    ingredients: [
      { id: 'cannellini_beans', g: 80 }, { id: 'roasted_red_peppers', g: 30 }, { id: 'olive_oil', g: 5 }, { id: 'lemon', g: 10 },
      { id: 'garlic', g: 3 }, { id: 'carrot', g: 60 }, { id: 'cucumber', g: 60 },
    ],
    steps: [
      'Blend the drained beans, peppers, garlic, lemon juice and olive oil until smooth. Season with salt and pepper.',
      'Cut the carrot and cucumber into sticks and dip away. The dip keeps 4 days in the fridge.',
    ],
  },
  {
    id: 'mujadara-bulgur-lentils', name: 'Mujadara: Lentils & Bulgur with Crispy Onions', meals: ['lunch', 'dinner'], prepMin: 40, skill: 2, activeMin: 25, totalMin: 40,
    tags: ['vegan', 'dairy-free', 'meal-prep', 'budget', 'one-pot'], cuisine: 'levantine', ...C,
    ingredients: [
      { id: 'lentils', g: 70 }, { id: 'bulgur', g: 35 }, { id: 'onion', g: 120 }, { id: 'olive_oil', g: 15 },
      { id: 'cumin', g: 2 }, { id: 'cucumber', g: 80 }, { id: 'tomato', g: 80 }, { id: 'parsley', g: 10 }, { id: 'lemon', g: 10 },
    ],
    steps: [
      'Simmer the lentils in plenty of salted water for 15 minutes, until just tender.',
      'Meanwhile cook the thinly sliced onion in olive oil over medium-high heat, stirring, until deep brown, 15–20 minutes.',
      'Stir the bulgur and cumin into the lentils with enough water to cover, put on a lid and cook 10 minutes, then rest 5.',
      'Top with the onions. Serve with a chopped salad of cucumber, tomato, parsley and lemon.',
    ],
  },
  {
    id: 'spanish-chickpea-spinach-stew', name: 'Spanish Chickpea & Spinach Stew', meals: ['lunch', 'dinner'], prepMin: 25, skill: 1, activeMin: 15, totalMin: 25,
    tags: ['vegan', 'dairy-free', 'one-pot', 'budget', 'meal-prep', 'freezer'], cuisine: 'spanish', ...C,
    ingredients: [
      { id: 'chickpeas', g: 200 }, { id: 'spinach', g: 80 }, { id: 'diced_tomatoes', g: 150 }, { id: 'onion', g: 60 },
      { id: 'garlic', g: 6 }, { id: 'olive_oil', g: 12 }, { id: 'smoked_paprika', g: 2 }, { id: 'cumin', g: 2 },
      { id: 'whole_wheat_bread', g: 64 },
    ],
    steps: [
      'Cook the chopped onion in olive oil for 5 minutes, then add garlic, smoked paprika and cumin for 30 seconds.',
      'Add the tomatoes and drained chickpeas with a splash of water and simmer 10 minutes.',
      'Stir in the spinach until it wilts. Season with salt and a squeeze of lemon if you have one.',
      'Serve with toasted bread for mopping up.',
    ],
  },
  {
    id: 'greek-sheet-pan-chicken', name: 'Greek Sheet-Pan Chicken with Zucchini & Olives', meals: ['dinner', 'lunch'], prepMin: 35, skill: 1, activeMin: 10, totalMin: 35,
    tags: ['keto', 'gluten-free', 'sheet-pan', 'high-protein', 'low-carb'], cuisine: 'greek', ...C,
    ingredients: [
      { id: 'chicken_thigh', g: 180 }, { id: 'zucchini', g: 150 }, { id: 'cherry_tomato', g: 40 }, { id: 'kalamata_olives', g: 20 },
      { id: 'feta', g: 20 }, { id: 'olive_oil', g: 12 }, { id: 'lemon', g: 10 }, { id: 'dried_oregano', g: 1 }, { id: 'garlic', g: 3 },
    ],
    steps: [
      'Heat the oven to 425°F. Toss the chicken, zucchini chunks and tomatoes with olive oil, garlic, oregano, salt and pepper.',
      'Spread on a sheet pan and roast 22–25 minutes, until the chicken reaches 165°F.',
      'Scatter olives and feta over, squeeze on the lemon, and serve straight from the pan.',
    ],
  },
  {
    id: 'garlic-shrimp-zucchini', name: 'Gambas al Ajillo over Zucchini', meals: ['dinner', 'lunch'], prepMin: 20, skill: 2, activeMin: 15, totalMin: 20,
    tags: ['keto', 'paleo', 'gluten-free', 'dairy-free', 'quick', 'high-protein', 'low-carb'], cuisine: 'spanish', ...C,
    ingredients: [
      { id: 'shrimp', g: 170 }, { id: 'olive_oil', g: 25 }, { id: 'garlic', g: 6 }, { id: 'smoked_paprika', g: 1.5 },
      { id: 'zucchini', g: 180 }, { id: 'lemon', g: 10 }, { id: 'parsley', g: 8 },
    ],
    steps: [
      'Thaw the shrimp in a bowl of cold water (about 5 minutes) and pat dry. Cut the zucchini into thin ribbons or half-moons.',
      'Warm the sliced garlic in olive oil over low heat for 2 minutes, then add paprika and the shrimp. Cook 2 minutes a side until pink.',
      'Lift out the shrimp, toss the zucchini in the garlicky oil for 2 minutes, then pile the shrimp back on.',
      'Finish with lemon juice and chopped parsley.',
    ],
  },
  {
    id: 'sardine-pan-con-tomate', name: 'Sardine Pan con Tomate', meals: ['breakfast', 'lunch'], prepMin: 10, skill: 1, activeMin: 10, totalMin: 10,
    tags: ['quick', 'budget', 'dairy-free', 'high-protein'], cuisine: 'spanish', ...C,
    ingredients: [
      { id: 'whole_wheat_bread', g: 45 }, { id: 'tomato', g: 150 }, { id: 'garlic', g: 3 }, { id: 'olive_oil', g: 8 },
      { id: 'sardines_can', g: 106 }, { id: 'parsley', g: 5 }, { id: 'lemon', g: 10 },
    ],
    steps: [
      'Toast the bread and rub it with a cut garlic clove.',
      'Grate the tomato, season with salt, and spoon the pulp over the toast. Drizzle with olive oil.',
      'Lay the drained sardines on top and finish with parsley and lemon.',
    ],
  },
  {
    id: 'greek-fish-plaki', name: 'Greek Fish Plaki with Potatoes', meals: ['dinner'], prepMin: 40, skill: 1, activeMin: 15, totalMin: 40,
    tags: ['paleo', 'gluten-free', 'dairy-free', 'one-pot', 'high-protein', 'budget'], cuisine: 'greek', ...C,
    ingredients: [
      { id: 'tilapia', g: 180 }, { id: 'potato', g: 200 }, { id: 'diced_tomatoes', g: 150 }, { id: 'onion', g: 60 },
      { id: 'garlic', g: 6 }, { id: 'olive_oil', g: 15 }, { id: 'dried_oregano', g: 1 }, { id: 'parsley', g: 8 }, { id: 'lemon', g: 10 },
    ],
    steps: [
      'Heat the oven to 400°F. Toss thinly sliced potatoes and onion with half the oil, salt and pepper in a baking dish. Bake 15 minutes.',
      'Stir the garlic and oregano into the tomatoes and spoon over the potatoes. Lay the fish on top and drizzle with the rest of the oil.',
      'Bake 15–18 minutes until the fish flakes. Finish with parsley and lemon.',
    ],
  },
  {
    id: 'pork-souvlaki-pita', name: 'Pork Souvlaki Pitas with Tzatziki', meals: ['dinner', 'lunch'], prepMin: 40, skill: 2, activeMin: 25, totalMin: 40,
    tags: ['high-protein'], cuisine: 'greek', ...C,
    ingredients: [
      { id: 'pork_tenderloin', g: 150 }, { id: 'lemon', g: 15 }, { id: 'dried_oregano', g: 1 }, { id: 'garlic', g: 4 },
      { id: 'olive_oil', g: 10 }, { id: 'whole_wheat_pita', g: 64 }, { id: 'greek_yogurt', g: 80 }, { id: 'cucumber', g: 60 },
      { id: 'tomato', g: 60 }, { id: 'red_onion', g: 20 },
    ],
    steps: [
      'Cube the pork and toss with lemon juice, oregano, half the garlic, olive oil and salt. Rest at least 20 minutes, or marinate in the morning.',
      'For tzatziki, grate half the cucumber, squeeze it dry, and stir into the yogurt with the rest of the garlic.',
      'Sear the pork in a hot skillet or under the broiler, 8–10 minutes, until browned and 145°F inside.',
      'Warm the pita and fill with pork, tzatziki, sliced tomato, onion and the remaining cucumber.',
    ],
  },

  // ---- Round two: vegetable-forward keto meals and paleo snacks ----
  {
    id: 'salmon-cauliflower-tahini', name: 'Salmon with Roasted Cauliflower, Greens & Lemon Tahini', meals: ['dinner', 'lunch'], prepMin: 30, skill: 2, activeMin: 15, totalMin: 30,
    tags: ['keto', 'paleo', 'gluten-free', 'dairy-free', 'sheet-pan', 'high-protein', 'low-carb'], cuisine: 'levantine', ...C,
    ingredients: [
      { id: 'salmon', g: 150 }, { id: 'cauliflower', g: 200 }, { id: 'spinach', g: 60 }, { id: 'tahini', g: 15 },
      { id: 'olive_oil', g: 10 }, { id: 'lemon', g: 10 }, { id: 'garlic', g: 3 }, { id: 'parsley', g: 8 }, { id: 'cumin', g: 1 },
    ],
    steps: [
      'Heat the oven to 425°F. Toss small cauliflower florets with olive oil, cumin and salt and roast 15 minutes.',
      'Push the cauliflower aside, add the salmon, season, and roast 10–12 minutes more until it flakes.',
      'Whisk tahini with lemon juice, grated garlic, salt and 1–2 spoons of cold water until pourable.',
      'Serve on a bed of spinach, drizzle with tahini and scatter parsley.',
    ],
  },
  {
    id: 'lemon-chicken-broccoli-almonds', name: 'Lemon Chicken with Broccoli, Olives & Almonds', meals: ['dinner', 'lunch'], prepMin: 25, skill: 2, activeMin: 20, totalMin: 25,
    tags: ['keto', 'paleo', 'gluten-free', 'dairy-free', 'one-pot', 'high-protein', 'low-carb'], cuisine: 'greek', ...C,
    ingredients: [
      { id: 'chicken_thigh', g: 150 }, { id: 'broccoli', g: 150 }, { id: 'spinach', g: 50 }, { id: 'almonds', g: 20 },
      { id: 'kalamata_olives', g: 20 }, { id: 'olive_oil', g: 12 }, { id: 'lemon', g: 10 }, { id: 'garlic', g: 4 }, { id: 'dried_oregano', g: 1 },
    ],
    steps: [
      'Toast the chopped almonds in a dry skillet for 2 minutes and set aside.',
      'Season the chicken with oregano, salt and pepper and brown in olive oil, 5 minutes a side, until 165°F. Move to a plate.',
      'Add broccoli, garlic and a splash of water to the pan, cover 3 minutes, then stir in the spinach until it wilts.',
      'Return the chicken, add olives and lemon juice, and top with the almonds.',
    ],
  },
  {
    id: 'paprika-almonds-olives-orange', name: 'Smoked Paprika Almonds, Olives & Orange', meals: ['snack'], prepMin: 5, skill: 1, activeMin: 5, totalMin: 5,
    tags: ['paleo', 'vegan', 'gluten-free', 'dairy-free', 'quick', 'no-cook'], cuisine: 'spanish', ...C,
    ingredients: [
      { id: 'almonds', g: 25 }, { id: 'kalamata_olives', g: 20 }, { id: 'orange', g: 80 }, { id: 'smoked_paprika', g: 0.5 },
    ],
    steps: [
      'Warm the almonds in a dry pan with the smoked paprika and a pinch of salt for a minute (or just toss them cold).',
      'Serve with the olives and orange segments.',
    ],
  },
  {
    id: 'sardine-avocado-cucumber-bites', name: 'Sardine & Avocado Cucumber Bites', meals: ['snack'], prepMin: 5, skill: 1, activeMin: 5, totalMin: 5,
    tags: ['paleo', 'gluten-free', 'dairy-free', 'quick', 'no-cook'], cuisine: 'spanish', ...C,
    ingredients: [
      { id: 'sardines_can', g: 53 }, { id: 'avocado', g: 40 }, { id: 'cucumber', g: 100 }, { id: 'lemon', g: 5 }, { id: 'parsley', g: 3 },
    ],
    steps: [
      'Slice the cucumber into thick rounds. Mash the avocado with lemon juice and a pinch of salt.',
      'Spread avocado on each round, top with a piece of sardine and a little parsley.',
    ],
  },
];

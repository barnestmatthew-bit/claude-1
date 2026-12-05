// East and Southeast Asian home cooking: Japanese, Korean, Chinese, Thai, Vietnamese, Filipino.
// One base serving per recipe, grams as bought. Macros and cost come from the ingredient table.

export const CHEF = {
  id: 'asian',
  name: 'East & Southeast Asian home-cooking chef',
  style: 'Japanese, Korean, Chinese, Thai, Vietnamese and Filipino weeknight cooking',
  blurb: 'Bright, savory dishes built on ginger, garlic, scallions and a few good sauces. Big flavor, short shopping list.',
  principles: [
    'A handful of pantry sauces (soy, fish sauce, rice vinegar, sesame oil, gochujang) cover a whole week of meals.',
    'Balance every plate: salty, sour, a little sweet, a little heat, and something crunchy and fresh.',
    'Get the pan hot and have everything chopped before you start. Most of these cook in minutes.',
    'Rice and noodles are a side, not the main event. Load up on vegetables and protein.',
    'Use sesame oil to finish, not to fry. A teaspoon at the end goes a long way.',
  ],
  weekNotes:
    'Buy one knob of ginger, one bunch of scallions and one head of garlic and they carry the whole week. ' +
    'Cook a pot of rice early in the week: it feeds the adobo and the beef bowl, and day-old rice is perfect for congee. ' +
    'Adobo and congee both get better the next day, so make a double batch for lunches. ' +
    'Frozen edamame works twice: in the soba bowl and as an afternoon snack. ' +
    'Leftover romaine and cucumber from the noodle salad become the wraps and bibimbap toppings later in the week.',
  tips: {
    'rolled-omelet-sesame-spinach': 'Keep the heat low and roll while the top is still a little wet. That is what makes the layers stick.',
    'ginger-chicken-congee': 'Leftover cooked rice turns into congee in 15 minutes. Add extra broth when you reheat, it thickens overnight.',
    'gochujang-tofu-bibimbap': 'Press the tofu for 10 minutes and pat it dry so it browns instead of steaming.',
    'thai-basil-chicken-lettuce-cups': 'Chop the thighs small by hand. The edges crisp up far better than ground meat.',
    'ginger-scallion-salmon-bok-choy': 'Pour the hot oil over the ginger and scallions at the end. The sizzle is the sauce.',
    'korean-beef-rice-bowl': 'Let the beef sit in the hot pan without stirring for a minute so it browns well.',
    'sesame-soba-edamame': 'Rinse soba in cold water right after draining so the noodles stay springy, not gummy.',
    'garlic-sesame-edamame': 'Toss the edamame in the pan while it is still steaming hot so the garlic clings.',
    'vietnamese-pork-noodle-salad': 'Make a double batch of the lime and fish sauce dressing. It keeps a week in the fridge.',
    'chicken-adobo-green-beans': 'Do not stir for the first few minutes after the vinegar goes in. Letting it simmer softens the sharp edge.',
    'dry-fried-green-beans-beef': 'Dry the beans well and let them blister in the pan before you stir. Wrinkled skins mean flavor.',
    'shaking-beef-avocado-salad': 'Sear the beef in one layer over the highest heat and shake the pan, do not stir. Two minutes is plenty.',
    'ginger-chicken-broccoli-mushrooms': 'Cook the mushrooms until they squeak and brown before adding anything else. They soak up the sauce later.',
    'smashed-cucumber-egg-salad': 'Smash the cucumber with the flat of a knife so the dressing gets into the cracks. Make the eggs ahead for a grab-and-go snack.',
  },
  swaps: {
    soy_sauce: 'tamari: the same flavor and gluten-free; coconut aminos if you avoid soy',
    fish_sauce: 'extra soy sauce plus a squeeze of lime for a vegetarian version',
    gochujang: 'sriracha mixed with a little miso or soy sauce if your store is out',
    bok_choy: 'napa cabbage or broccoli: both cook in about the same time',
    soba_noodles: 'whole wheat spaghetti: cheaper and easy to find',
    rice_noodles: 'any thin rice noodle, or cooked white rice for a bowl version',
    chicken_thigh: 'ground pork for the basil cups: classic in Thailand and often cheaper',
    rice_vinegar: 'white or apple cider vinegar: a little sharper, use a touch less',
  },
};

// This chef's round-one ingredients now live in lib/ingredients.js (search "addedBy: 'asian'").
// Round two needs no new ingredients.
export const NEW_INGREDIENTS = {};

export const RECIPES = [
  {
    id: 'rolled-omelet-sesame-spinach', name: 'Japanese Rolled Omelet with Sesame Spinach', meals: ['breakfast'], prepMin: 15, skill: 3, activeMin: 15, totalMin: 15,
    tags: ['keto', 'vegetarian', 'dairy-free', 'quick', 'low-carb'], cuisine: 'japanese', chef: 'asian',
    ingredients: [{ id: 'eggs', g: 150 }, { id: 'spinach', g: 60 }, { id: 'scallions', g: 15 }, { id: 'soy_sauce', g: 6 }, { id: 'sesame_oil', g: 6 }],
    steps: [
      'Whisk the eggs with half the soy sauce and the sliced scallions.',
      'Heat a nonstick pan on medium-low with a few drops of sesame oil. Pour in a thin layer of egg, let it almost set, then roll it to one side.',
      'Pour in another thin layer, lifting the roll so egg runs under it, and roll again. Repeat until the egg is used up.',
      'Wilt the spinach in the same pan for 1 minute, then toss with the rest of the soy sauce and sesame oil. Slice the omelet and serve together.',
    ],
  },
  {
    id: 'ginger-chicken-congee', name: 'Ginger Chicken Congee', meals: ['breakfast', 'lunch'], prepMin: 40, skill: 1, activeMin: 10, totalMin: 40,
    tags: ['make-ahead', 'freezer', 'one-pot', 'dairy-free', 'budget'], cuisine: 'chinese', chef: 'asian',
    ingredients: [{ id: 'white_rice', g: 50 }, { id: 'chicken_thigh', g: 120 }, { id: 'chicken_broth', g: 400 }, { id: 'ginger', g: 10 }, { id: 'scallions', g: 15 }, { id: 'soy_sauce', g: 6 }, { id: 'sesame_oil', g: 3 }],
    steps: [
      'Rinse the rice. Add it to a pot with the broth, 1 cup of water and the ginger cut into thin matchsticks.',
      'Bring to a boil, add the whole chicken thighs, then lower to a gentle simmer for 30 minutes, stirring now and then.',
      'Lift out the chicken, shred it with two forks and stir it back in. Add water if it is thicker than you like.',
      'Serve topped with sliced scallions, soy sauce and a drizzle of sesame oil.',
    ],
  },
  {
    id: 'gochujang-tofu-bibimbap', name: 'Gochujang Tofu Bibimbap Bowl', meals: ['lunch', 'dinner'], prepMin: 45, skill: 2, activeMin: 25, totalMin: 45,
    tags: ['vegan', 'vegetarian', 'dairy-free', 'high-protein'], cuisine: 'korean', chef: 'asian',
    ingredients: [{ id: 'tofu', g: 170 }, { id: 'brown_rice', g: 55 }, { id: 'spinach', g: 60 }, { id: 'carrot', g: 50 }, { id: 'cucumber', g: 60 }, { id: 'gochujang', g: 20 }, { id: 'sesame_oil', g: 6 }, { id: 'rice_vinegar', g: 10 }, { id: 'garlic', g: 3 }, { id: 'soy_sauce', g: 6 }],
    steps: [
      'Cook the brown rice. Press the tofu dry and cut it into cubes.',
      'Brown the tofu in half the sesame oil over medium-high heat, about 8 minutes. Stir in the gochujang, soy sauce and a splash of water until glossy.',
      'Wilt the spinach with the garlic for 1 minute. Cut the carrot and cucumber into thin sticks and toss with the rice vinegar.',
      'Pile rice in a bowl, arrange the vegetables and tofu on top, and finish with the rest of the sesame oil. Mix it all up before eating.',
    ],
  },
  {
    id: 'thai-basil-chicken-lettuce-cups', name: 'Thai Basil Chicken Lettuce Cups', meals: ['lunch', 'dinner'], prepMin: 20, skill: 2, activeMin: 20, totalMin: 20,
    tags: ['keto', 'paleo', 'gluten-free', 'dairy-free', 'quick', 'low-carb', 'high-protein'], cuisine: 'thai', chef: 'asian',
    ingredients: [{ id: 'chicken_thigh', g: 180 }, { id: 'bell_pepper', g: 50 }, { id: 'garlic', g: 5 }, { id: 'basil', g: 10 }, { id: 'fish_sauce', g: 10 }, { id: 'lime', g: 5 }, { id: 'romaine', g: 60 }, { id: 'olive_oil', g: 10 }],
    steps: [
      'Finely chop the chicken thighs, garlic and bell pepper.',
      'Heat the oil in a skillet until very hot. Fry the garlic for 20 seconds, then add the chicken and cook, stirring, until browned, about 6 minutes.',
      'Add the pepper and fish sauce and cook 2 more minutes. Turn off the heat and stir in the basil leaves until they wilt.',
      'Squeeze over the lime and spoon into romaine leaves.',
    ],
  },
  {
    id: 'ginger-scallion-salmon-bok-choy', name: 'Ginger-Scallion Salmon with Bok Choy', meals: ['dinner', 'lunch'], prepMin: 20, skill: 2, activeMin: 10, totalMin: 20,
    tags: ['keto', 'dairy-free', 'quick', 'low-carb', 'high-protein'], cuisine: 'chinese', chef: 'asian',
    ingredients: [{ id: 'salmon', g: 150 }, { id: 'bok_choy', g: 200 }, { id: 'ginger', g: 8 }, { id: 'scallions', g: 20 }, { id: 'soy_sauce', g: 8 }, { id: 'sesame_oil', g: 6 }, { id: 'garlic', g: 4 }],
    steps: [
      'Season the salmon lightly and steam it, or bake at 400°F, for 10–12 minutes until it flakes.',
      'Halve the bok choy and steam or stir-fry it with the garlic for 3–4 minutes until the stems are just tender.',
      'Put the salmon and bok choy on a plate. Pile thin strips of ginger and scallion on the fish and drizzle with soy sauce.',
      'Heat the sesame oil in a small pan until shimmering and pour it over the ginger and scallions so they sizzle.',
    ],
  },
  {
    id: 'korean-beef-rice-bowl', name: 'Korean Ground Beef Bowl with Kimchi', meals: ['lunch', 'dinner'], prepMin: 25, skill: 1, activeMin: 12, totalMin: 25,
    tags: ['quick', 'dairy-free', 'high-protein'], cuisine: 'korean', chef: 'asian',
    ingredients: [{ id: 'ground_beef', g: 140 }, { id: 'white_rice', g: 60 }, { id: 'garlic', g: 6 }, { id: 'ginger', g: 6 }, { id: 'soy_sauce', g: 15 }, { id: 'honey', g: 8 }, { id: 'sesame_oil', g: 4 }, { id: 'scallions', g: 15 }, { id: 'kimchi', g: 50 }, { id: 'cucumber', g: 60 }],
    steps: [
      'Cook the rice. Stir the soy sauce, honey, grated ginger and minced garlic together.',
      'Brown the beef in a hot skillet, breaking it up, about 6 minutes. Pour in the sauce and simmer 2 minutes until it coats the meat.',
      'Spoon the beef over the rice. Add sliced cucumber, kimchi and scallions, and finish with the sesame oil.',
    ],
  },
  {
    id: 'sesame-soba-edamame', name: 'Sesame Peanut Soba with Edamame', meals: ['lunch', 'dinner'], prepMin: 15, skill: 1, activeMin: 15, totalMin: 15,
    tags: ['vegan', 'vegetarian', 'dairy-free', 'quick', 'make-ahead'], cuisine: 'japanese', chef: 'asian',
    ingredients: [{ id: 'soba_noodles', g: 70 }, { id: 'edamame', g: 80 }, { id: 'peanut_butter', g: 20 }, { id: 'soy_sauce', g: 12 }, { id: 'rice_vinegar', g: 10 }, { id: 'maple_syrup', g: 6 }, { id: 'carrot', g: 50 }, { id: 'cucumber', g: 60 }, { id: 'scallions', g: 10 }, { id: 'sesame_oil', g: 3 }, { id: 'ginger', g: 4 }],
    steps: [
      'Boil the soba for 4–5 minutes, adding the frozen edamame for the last 2 minutes. Drain and rinse under cold water.',
      'Whisk the peanut butter, soy sauce, rice vinegar, maple syrup, sesame oil and grated ginger with a splash of warm water until smooth.',
      'Toss the noodles and edamame with the sauce, shredded carrot and cucumber. Top with scallions. Good cold or at room temperature.',
    ],
  },
  {
    id: 'garlic-sesame-edamame', name: 'Garlic-Sesame Edamame', meals: ['snack'], prepMin: 8, skill: 1, activeMin: 8, totalMin: 8,
    tags: ['vegan', 'vegetarian', 'dairy-free', 'quick', 'budget'], cuisine: 'japanese', chef: 'asian',
    ingredients: [{ id: 'edamame', g: 120 }, { id: 'sesame_oil', g: 3 }, { id: 'garlic', g: 3 }, { id: 'soy_sauce', g: 5 }],
    steps: [
      'Microwave or boil the frozen edamame for 3–4 minutes until hot. Drain well.',
      'Warm the sesame oil with the minced garlic in a pan for 30 seconds, then toss in the edamame and soy sauce. Add red pepper flakes if you like heat.',
    ],
  },
  {
    id: 'vietnamese-pork-noodle-salad', name: 'Vietnamese Pork Noodle Salad', meals: ['lunch', 'dinner'], prepMin: 30, skill: 2, activeMin: 20, totalMin: 30,
    tags: ['gluten-free', 'dairy-free', 'high-protein'], cuisine: 'vietnamese', chef: 'asian',
    ingredients: [{ id: 'pork_tenderloin', g: 130 }, { id: 'rice_noodles', g: 60 }, { id: 'romaine', g: 50 }, { id: 'cucumber', g: 60 }, { id: 'carrot', g: 40 }, { id: 'cilantro', g: 5 }, { id: 'fish_sauce', g: 12 }, { id: 'lime', g: 20 }, { id: 'honey', g: 8 }, { id: 'garlic', g: 4 }, { id: 'olive_oil', g: 5 }],
    steps: [
      'Mix the fish sauce, lime juice, honey, minced garlic and 2 tablespoons of water. Spoon a little over the sliced pork and let it sit 10 minutes.',
      'Soak or boil the rice noodles as the package says, then rinse in cold water and drain.',
      'Sear the pork in the oil over high heat, 2–3 minutes a side, until browned and just cooked through.',
      'Fill a bowl with shredded romaine, noodles, cucumber, carrot and cilantro. Top with the pork and pour over the rest of the dressing.',
    ],
  },
  {
    id: 'chicken-adobo-green-beans', name: 'Filipino Chicken Adobo with Rice & Green Beans', meals: ['dinner', 'lunch'], prepMin: 40, skill: 1, activeMin: 15, totalMin: 40,
    tags: ['meal-prep', 'one-pot', 'dairy-free', 'budget', 'high-protein'], cuisine: 'filipino', chef: 'asian',
    ingredients: [{ id: 'chicken_thigh', g: 170 }, { id: 'soy_sauce', g: 15 }, { id: 'rice_vinegar', g: 25 }, { id: 'garlic', g: 10 }, { id: 'onion', g: 40 }, { id: 'white_rice', g: 60 }, { id: 'green_beans', g: 100 }],
    steps: [
      'Cook the rice. Smash and peel the garlic and slice the onion.',
      'Brown the chicken thighs in a pot over medium-high heat, 3 minutes a side. Add the garlic and onion and cook 2 minutes.',
      'Pour in the vinegar, soy sauce, half a cup of water and plenty of black pepper. Simmer uncovered 20 minutes, turning the chicken once, until the sauce is reduced and glossy.',
      'Add the green beans for the last 5 minutes. Serve over rice with the sauce spooned on top.',
    ],
  },
  // ---- Round two: vegetable-forward keto meals and a paleo snack ----
  {
    id: 'dry-fried-green-beans-beef', name: 'Sichuan-Style Dry-Fried Green Beans & Beef', meals: ['dinner', 'lunch'], prepMin: 20, skill: 2, activeMin: 20, totalMin: 20,
    tags: ['keto', 'dairy-free', 'quick', 'low-carb', 'high-protein'], cuisine: 'chinese', chef: 'asian',
    ingredients: [{ id: 'green_beans', g: 140 }, { id: 'spinach', g: 80 }, { id: 'ground_beef', g: 130 }, { id: 'garlic', g: 4 }, { id: 'ginger', g: 6 }, { id: 'soy_sauce', g: 10 }, { id: 'scallions', g: 15 }, { id: 'olive_oil', g: 10 }, { id: 'sesame_oil', g: 4 }],
    steps: [
      'Trim the green beans and dry them well. Mince the garlic and ginger and slice the scallions.',
      'Heat the olive oil in a large skillet over high heat. Add the beans in one layer and cook, turning now and then, until blistered and wrinkled, 6–8 minutes. Move them to a plate.',
      'Brown the beef in the same pan, breaking it up, about 5 minutes. Add the garlic and ginger for 30 seconds.',
      'Return the beans, add the spinach and soy sauce and toss 1 minute until the spinach wilts. Finish with scallions, sesame oil and red pepper flakes if you like heat.',
    ],
  },
  {
    id: 'shaking-beef-avocado-salad', name: 'Vietnamese Shaking Beef Salad with Avocado', meals: ['dinner', 'lunch'], prepMin: 20, skill: 2, activeMin: 15, totalMin: 20,
    tags: ['keto', 'gluten-free', 'dairy-free', 'quick', 'low-carb', 'high-protein'], cuisine: 'vietnamese', chef: 'asian',
    ingredients: [{ id: 'sirloin', g: 140 }, { id: 'spinach', g: 80 }, { id: 'avocado', g: 75 }, { id: 'cherry_tomato', g: 60 }, { id: 'red_onion', g: 20 }, { id: 'fish_sauce', g: 8 }, { id: 'lime', g: 15 }, { id: 'garlic', g: 4 }, { id: 'olive_oil', g: 10 }],
    steps: [
      'Cut the sirloin into 1-inch cubes and toss with half the fish sauce and the minced garlic.',
      'Whisk the lime juice, the rest of the fish sauce and half the oil for the dressing. Toss with the spinach, sliced red onion and halved tomatoes.',
      'Heat the rest of the oil in a skillet until smoking. Add the beef in one layer, sear 1 minute, then shake the pan for another minute until browned outside and pink inside.',
      'Pile the beef over the salad and top with sliced avocado. Add black pepper to taste.',
    ],
  },
  {
    id: 'ginger-chicken-broccoli-mushrooms', name: 'Ginger Chicken with Broccoli, Mushrooms & Spinach', meals: ['dinner', 'lunch'], prepMin: 25, skill: 2, activeMin: 20, totalMin: 25,
    tags: ['keto', 'dairy-free', 'low-carb', 'high-protein', 'meal-prep'], cuisine: 'chinese', chef: 'asian',
    ingredients: [{ id: 'chicken_thigh', g: 150 }, { id: 'broccoli', g: 150 }, { id: 'mushrooms', g: 100 }, { id: 'spinach', g: 60 }, { id: 'ginger', g: 5 }, { id: 'garlic', g: 3 }, { id: 'soy_sauce', g: 10 }, { id: 'olive_oil', g: 12 }, { id: 'sesame_oil', g: 6 }],
    steps: [
      'Cut the chicken into bite-size pieces. Slice the ginger into thin matchsticks and mince the garlic.',
      'Heat the olive oil in a large skillet over medium-high heat. Brown the mushrooms first, about 5 minutes, then push them aside and add the chicken. Cook 6–7 minutes until browned and cooked through.',
      'Add the broccoli, ginger, garlic and 3 tablespoons of water. Cover and steam 3 minutes until the broccoli is bright green and just tender, then stir in the spinach until it wilts.',
      'Stir in the soy sauce and finish with the sesame oil.',
    ],
  },
  {
    id: 'smashed-cucumber-egg-salad', name: 'Smashed Cucumber Salad with Soft-Boiled Egg', meals: ['snack'], prepMin: 15, skill: 1, activeMin: 8, totalMin: 15,
    tags: ['paleo', 'gluten-free', 'dairy-free', 'quick'], cuisine: 'vietnamese', chef: 'asian',
    ingredients: [{ id: 'cucumber', g: 150 }, { id: 'eggs', g: 100 }, { id: 'fish_sauce', g: 5 }, { id: 'lime', g: 10 }, { id: 'garlic', g: 2 }, { id: 'sesame_oil', g: 3 }, { id: 'cilantro', g: 3 }],
    steps: [
      'Boil the eggs for 7 minutes, then cool them in cold water and peel.',
      'Smash the cucumber with the flat of a knife and break it into bite-size chunks.',
      'Toss the cucumber with the fish sauce, lime juice, minced garlic, sesame oil and cilantro. Serve with the halved eggs.',
    ],
  },
];

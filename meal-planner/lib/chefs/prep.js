// Budget meal-prep and high-protein fitness chef. See docs/team/BRIEF.md.

export const CHEF = {
  id: 'prep',
  name: 'Budget meal-prep chef',
  style: 'Budget meal-prep and high-protein fitness cooking',
  blurb: 'Big protein, small grocery bill. Cook once on Sunday, eat well all week, and freeze the rest.',
  principles: [
    'Build every plate on a cheap protein: chicken thighs, ground turkey, eggs, cottage cheese, Greek yogurt, canned tuna or lentils.',
    'Cook in batches of four to six and portion into containers the same day.',
    'Freezer-friendly first: patties, egg bake squares, dal and cakes all reheat well.',
    'Frozen vegetables and bagged slaw are just as good as fresh here, and cheaper.',
    'One spice drawer for the week: cumin, garlic powder, salt and a little taco seasoning.',
    'Spread protein out: 25 to 40 g at each meal and a 20 g snack keeps you full and is easier to stick with than one huge dinner.',
    'High protein should still taste good: lemon, salsa, garlic, scallions and a crunchy vegetable on every plate stop it feeling like diet food.',
    'Rotate the protein through the week (fish, eggs, dairy, beans and lentils, poultry, lean beef) and pair it with fiber so you stay full on fewer calories.',
  ],
  weekNotes:
    'Sunday plan, about 90 minutes. Start the rice and the dal first since they cook on their own. ' +
    'While they simmer, bake the egg squares in one pan and form the turkey patties on a second sheet pan. ' +
    'Buy a family pack of chicken thighs: half goes into the yogurt-cumin marinade for rice bowls, ' +
    'the rest is diced for the breakfast hash and the cheesy broccoli bake. ' +
    'Mix the cottage cheese dip and the yogurt pudding in jars for grab-and-go snacks. ' +
    'Freeze half the patties, egg squares and dal for next week. Make the tuna cakes and the egg roll bowl fresh midweek; each takes under 20 minutes. ' +
    'One tub of Greek yogurt, one tub of cottage cheese and a dozen eggs cover breakfasts, sauces and snacks.',
  tips: {
    'turkey-egg-bake-squares': 'Cool the pan fully before cutting, then freeze squares on a tray before bagging so they don’t stick.',
    'chicken-sweet-potato-breakfast-hash': 'Dice the sweet potato small (1 cm) so it cooks as fast as the chicken in one skillet.',
    'turkey-spinach-breakfast-patties': 'Wet your hands before shaping and the patties won’t stick. Reheat from frozen in 90 seconds.',
    'yogurt-cumin-chicken-rice-bowls': 'Let the thighs sit in the yogurt overnight; the acid makes cheap meat extra tender.',
    'red-lentil-chicken-dal': 'Dal thickens in the fridge. Loosen it with a splash of water when you reheat.',
    'lemon-tuna-potato-cakes': 'Squeeze the tuna very dry so the cakes hold together without breadcrumbs.',
    'turkey-egg-roll-bowl': 'Keep the cabbage a little crunchy; it softens more when you reheat it.',
    'cheesy-chicken-broccoli-rice-bake': 'Blend the cottage cheese smooth for a creamy sauce with no flour or cream.',
    'chocolate-pb-yogurt-pudding': 'Stir the melted chocolate in fast so it streaks through like fudge ripple.',
    'garlic-cottage-cheese-dip': 'Blend it for a smooth dip, or just stir it if you like it chunky. Keeps 4 days.',
    'salmon-scallion-egg-scramble': 'Canned salmon is the cheapest oily fish there is; leave the soft bones in for extra calcium.',
    'baked-cottage-cheese-blueberry-oats': 'Bake a full pan on Sunday, cut 6 squares, and warm one for 40 seconds. Frozen blueberries work fine.',
    'smoky-tuna-white-bean-cucumber-bites': 'Mash half the beans and leave half whole so the smash holds on the cucumber.',
    'cottage-cheese-jammy-egg-bowl': 'Boil eggs for 7 minutes, then ice water: jammy yolks, and they peel easily.',
    'lemon-chicken-salad-lettuce-cups': 'Poach a whole tray of chicken breast at once; it shreds best still warm.',
    'beef-lentil-sloppy-joe-sweet-potatoes': 'Lentils stretch a pound of beef to twice the servings and soak up all the sauce.',
    'tilapia-white-beans-tomato-skillet': 'Don\u2019t flip the fish: cover the pan and let it steam on the beans for 8 minutes.',
    'chicken-black-bean-enchilada-skillet': 'Tear the tortillas into the sauce like a casserole. No rolling, freezer-friendly.',
  },
  swaps: {
    chicken_breast: 'Chicken thighs: juicier when reheated and usually cheaper per pound.',
    ground_beef: 'Ground turkey: leaner and often a dollar less per pound; add a pinch of cumin for depth.',
    spinach: 'Frozen chopped spinach: a third of the price, already washed, and it never wilts in the fridge.',
    greek_yogurt: 'Cottage cheese, blended: same protein, often cheaper, great in savory sauces.',
    white_rice: 'Buy the 10 lb bag; per serving it costs pennies and keeps for months.',
    salmon: 'Canned pink salmon: same omega-3 fats for about a third of the price.',
    tilapia: 'Any frozen white fish (pollock, swai, cod): buy whatever is cheapest per pound.',
    egg_whites: 'Whole eggs: cheaper per carton when on sale; one whole egg replaces about 2 whites.',
  },
};

// This chef's new ingredients now live in lib/ingredients.js (search "addedBy: 'prep'").

export const RECIPES = [
  {
    id: 'turkey-egg-bake-squares', name: 'Turkey & Spinach Egg Bake Squares', meals: ['breakfast'], prepMin: 40, skill: 1, activeMin: 15, totalMin: 40,
    tags: ['keto', 'freezer', 'meal-prep', 'make-ahead', 'high-protein', 'budget', 'gluten-free', 'low-carb'], cuisine: 'american', chef: 'prep',
    ingredients: [{ id: 'eggs', g: 100 }, { id: 'egg_whites', g: 100 }, { id: 'ground_turkey', g: 60 }, { id: 'frozen_spinach', g: 60 },
      { id: 'cheddar', g: 15 }, { id: 'garlic_powder', g: 1 }, { id: 'salt', g: 1 }],
    steps: ['Heat the oven to 375°F and grease a 9x13 pan (for 6 servings).', 'Brown the turkey with garlic powder and salt. Thaw the spinach and squeeze it dry.',
      'Whisk the eggs and whites, stir in turkey and spinach, pour into the pan and top with cheddar.', 'Bake 25 minutes until set in the middle. Cool, cut into squares, and chill or freeze.'],
  },
  {
    id: 'chicken-sweet-potato-breakfast-hash', name: 'Chicken & Sweet Potato Breakfast Hash', meals: ['breakfast', 'lunch'], prepMin: 25, skill: 2, activeMin: 20, totalMin: 25,
    tags: ['paleo', 'dairy-free', 'gluten-free', 'meal-prep', 'high-protein', 'budget'], cuisine: 'american', chef: 'prep',
    ingredients: [{ id: 'chicken_thigh', g: 120 }, { id: 'eggs', g: 50 }, { id: 'sweet_potato', g: 120 }, { id: 'bell_pepper', g: 50 },
      { id: 'onion', g: 40 }, { id: 'olive_oil', g: 5 }, { id: 'cumin', g: 1 }, { id: 'salt', g: 1 }],
    steps: ['Dice the chicken, sweet potato, pepper and onion small.', 'Cook the sweet potato in oil, covered, 6 minutes. Add chicken, onion, pepper, cumin and salt; cook 8 minutes until the chicken is done.',
      'Fry or scramble an egg on top. For prep, store the hash in containers and cook the egg fresh.'],
  },
  {
    id: 'turkey-spinach-breakfast-patties', name: 'Freezer Turkey Breakfast Patties with Garlicky Spinach', meals: ['breakfast', 'lunch'], prepMin: 20, skill: 2, activeMin: 15, totalMin: 20,
    tags: ['keto', 'paleo', 'freezer', 'make-ahead', 'high-protein', 'dairy-free', 'gluten-free', 'low-carb', 'quick'], cuisine: 'american', chef: 'prep',
    ingredients: [{ id: 'ground_turkey', g: 170 }, { id: 'onion', g: 20 }, { id: 'frozen_spinach', g: 80 }, { id: 'olive_oil', g: 5 },
      { id: 'garlic_powder', g: 1 }, { id: 'cumin', g: 1 }, { id: 'salt', g: 1 }],
    steps: ['Grate the onion into the turkey with garlic powder, cumin and salt. Shape into small patties.', 'Brown the patties in oil, 3 to 4 minutes a side.',
      'In the same pan, warm the spinach until hot. Serve together, or freeze patties on a tray and bag them.'],
  },
  {
    id: 'yogurt-cumin-chicken-rice-bowls', name: 'Lemon-Cumin Yogurt Chicken Rice Bowls', meals: ['lunch', 'dinner'], prepMin: 90, skill: 1, activeMin: 15, totalMin: 90,
    tags: ['meal-prep', 'make-ahead', 'high-protein', 'budget', 'gluten-free'], cuisine: 'middle-eastern', chef: 'prep',
    ingredients: [{ id: 'chicken_thigh', g: 170 }, { id: 'greek_yogurt', g: 40 }, { id: 'white_rice', g: 60 }, { id: 'frozen_veg', g: 100 },
      { id: 'lemon', g: 10 }, { id: 'cumin', g: 2 }, { id: 'garlic_powder', g: 1 }, { id: 'salt', g: 1 }],
    steps: ['Mix yogurt, lemon juice, cumin, garlic powder and salt. Coat the thighs and chill 1 hour or overnight.', 'Cook the rice. Roast the thighs at 425°F for 20 minutes.',
      'Steam the frozen vegetables. Slice the chicken and pack over rice and vegetables.'],
  },
  {
    id: 'red-lentil-chicken-dal', name: 'Red Lentil & Chicken Dal', meals: ['lunch', 'dinner'], prepMin: 35, skill: 2, activeMin: 15, totalMin: 35,
    tags: ['one-pot', 'freezer', 'meal-prep', 'high-protein', 'budget', 'dairy-free', 'gluten-free'], cuisine: 'indian', chef: 'prep',
    ingredients: [{ id: 'chicken_thigh', g: 120 }, { id: 'lentils', g: 60 }, { id: 'diced_tomatoes', g: 100 }, { id: 'onion', g: 50 },
      { id: 'garlic', g: 5 }, { id: 'curry_paste', g: 15 }, { id: 'frozen_spinach', g: 50 }, { id: 'cumin', g: 1 }, { id: 'salt', g: 1 }],
    steps: ['Soften the onion and garlic in a pot. Add diced chicken, curry paste and cumin; stir 2 minutes.', 'Add rinsed lentils, tomatoes and about 1 cup water per serving. Simmer 20 minutes, stirring now and then.',
      'Stir in the spinach for the last 3 minutes and salt to taste. Cool and portion; freezes for 3 months.'],
  },
  {
    id: 'lemon-tuna-potato-cakes', name: 'Lemon Tuna Potato Cakes', meals: ['lunch', 'dinner'], prepMin: 30, skill: 2, activeMin: 20, totalMin: 30,
    tags: ['paleo', 'dairy-free', 'gluten-free', 'freezer', 'high-protein', 'budget'], cuisine: 'american', chef: 'prep',
    ingredients: [{ id: 'tuna_can', g: 140 }, { id: 'potato', g: 120 }, { id: 'eggs', g: 50 }, { id: 'onion', g: 20 },
      { id: 'olive_oil', g: 10 }, { id: 'lemon', g: 10 }, { id: 'salt', g: 1 }],
    steps: ['Boil or microwave the potato until soft, then mash.', 'Mix in drained tuna, egg, minced onion, lemon zest and juice, and salt. Shape into 3 cakes.',
      'Pan-fry in oil, 4 minutes a side, until golden. Freeze extras between parchment.'],
  },
  {
    id: 'turkey-egg-roll-bowl', name: 'Turkey Egg Roll in a Bowl', meals: ['lunch', 'dinner'], prepMin: 15, skill: 1, activeMin: 12, totalMin: 15,
    tags: ['keto', 'quick', 'one-pot', 'high-protein', 'low-carb', 'dairy-free', 'meal-prep'], cuisine: 'asian', chef: 'prep',
    ingredients: [{ id: 'ground_turkey', g: 170 }, { id: 'coleslaw_mix', g: 150 }, { id: 'soy_sauce', g: 15 }, { id: 'garlic', g: 5 }, { id: 'olive_oil', g: 5 }],
    steps: ['Brown the turkey in oil in a large skillet, breaking it up.', 'Add garlic, then the coleslaw mix and soy sauce. Toss 3 to 4 minutes until just wilted.',
      'Eat now or pack into containers; keeps 4 days.'],
  },
  {
    id: 'cheesy-chicken-broccoli-rice-bake', name: 'Cheesy Chicken Broccoli Rice Bake', meals: ['lunch', 'dinner'], prepMin: 50, skill: 1, activeMin: 15, totalMin: 50,
    tags: ['freezer', 'meal-prep', 'make-ahead', 'high-protein', 'budget', 'gluten-free'], cuisine: 'american', chef: 'prep',
    ingredients: [{ id: 'chicken_thigh', g: 140 }, { id: 'white_rice', g: 50 }, { id: 'broccoli', g: 100 }, { id: 'cottage_cheese', g: 60 },
      { id: 'cheddar', g: 20 }, { id: 'chicken_broth', g: 100 }, { id: 'garlic_powder', g: 1 }, { id: 'salt', g: 1 }],
    steps: ['Heat the oven to 375°F. Blend the cottage cheese with broth, garlic powder and salt until smooth.', 'In a baking dish, stir raw rice, diced chicken, broccoli and the sauce. Cover tightly with foil.',
      'Bake 35 minutes, uncover, top with cheddar and bake 5 more. Portion and freeze.'],
  },
  {
    id: 'chocolate-pb-yogurt-pudding', name: 'Chocolate Peanut Butter Yogurt Pudding', meals: ['snack'], prepMin: 5, skill: 1, activeMin: 5, totalMin: 5,
    tags: ['no-cook', 'quick', 'make-ahead', 'high-protein', 'vegetarian', 'gluten-free'], cuisine: 'american', chef: 'prep',
    ingredients: [{ id: 'greek_yogurt', g: 170 }, { id: 'peanut_butter', g: 10 }, { id: 'dark_chocolate', g: 8 }, { id: 'honey', g: 5 }],
    steps: ['Melt the chopped chocolate in the microwave, then stir it with honey and peanut butter into the yogurt until smooth and thick.', 'Spoon into jars; keeps 5 days in the fridge.'],
  },
  {
    id: 'garlic-cottage-cheese-dip', name: 'Garlic-Herb Cottage Cheese Dip & Veg Sticks', meals: ['snack'], prepMin: 10, skill: 1, activeMin: 10, totalMin: 10,
    tags: ['no-cook', 'quick', 'make-ahead', 'high-protein', 'vegetarian', 'gluten-free', 'budget'], cuisine: 'american', chef: 'prep',
    ingredients: [{ id: 'cottage_cheese', g: 160 }, { id: 'carrot', g: 50 }, { id: 'cucumber', g: 60 }, { id: 'garlic_powder', g: 1 }, { id: 'lemon', g: 5 }],
    steps: ['Blend or mash cottage cheese with garlic powder and a squeeze of lemon.', 'Cut carrot and cucumber into sticks and pack with the dip.'],
  },
  {
    id: 'salmon-scallion-egg-scramble', name: 'Salmon & Scallion Egg Scramble on Toast', meals: ['breakfast'], prepMin: 10, skill: 1, activeMin: 10, totalMin: 10,
    tags: ['quick', 'high-protein', 'budget'], cuisine: 'american', chef: 'prep',
    ingredients: [{ id: 'eggs', g: 150 }, { id: 'canned_salmon', g: 75 }, { id: 'scallions', g: 15 }, { id: 'frozen_spinach', g: 50 },
      { id: 'whole_wheat_bread', g: 32 }, { id: 'olive_oil', g: 3 }, { id: 'salt', g: 1 }],
    steps: ['Warm the spinach in oil in a nonstick pan. Whisk the eggs with salt.', 'Pour in the eggs and stir gently over low heat. When almost set, fold in flaked salmon and sliced scallions.',
      'Serve over a slice of toasted whole wheat bread.'],
  },
  {
    id: 'baked-cottage-cheese-blueberry-oats', name: 'Baked Cottage Cheese Blueberry Oat Squares', meals: ['breakfast'], prepMin: 45, skill: 1, activeMin: 10, totalMin: 45,
    tags: ['make-ahead', 'meal-prep', 'freezer', 'high-protein', 'vegetarian', 'budget'], cuisine: 'american', chef: 'prep',
    ingredients: [{ id: 'oats', g: 40 }, { id: 'cottage_cheese', g: 150 }, { id: 'eggs', g: 50 }, { id: 'egg_whites', g: 100 },
      { id: 'blueberries', g: 60 }, { id: 'honey', g: 5 }],
    steps: ['Heat the oven to 350°F and grease an 8x8 pan (for 4 servings).', 'Blend cottage cheese, eggs, egg whites and honey until smooth, then stir in the oats and blueberries.',
      'Bake 30 minutes until set and golden. Cool, cut and chill or freeze.'],
  },
  {
    id: 'smoky-tuna-white-bean-cucumber-bites', name: 'Smoky Tuna & White Bean Smash on Cucumber', meals: ['snack'], prepMin: 10, skill: 1, activeMin: 10, totalMin: 10,
    tags: ['no-cook', 'quick', 'high-protein', 'dairy-free', 'gluten-free', 'budget'], cuisine: 'mediterranean', chef: 'prep',
    ingredients: [{ id: 'tuna_can', g: 85 }, { id: 'cannellini_beans', g: 40 }, { id: 'olive_oil', g: 3 }, { id: 'lemon', g: 8 },
      { id: 'cucumber', g: 100 }, { id: 'smoked_paprika', g: 1 }, { id: 'salt', g: 0.5 }],
    steps: ['Mash the drained tuna and beans with olive oil, lemon juice, smoked paprika and salt.', 'Slice the cucumber into thick rounds and pile the smash on top.'],
  },
  {
    id: 'cottage-cheese-jammy-egg-bowl', name: 'Cottage Cheese & Jammy Egg Snack Bowl', meals: ['snack'], prepMin: 15, skill: 1, activeMin: 5, totalMin: 15,
    tags: ['quick', 'make-ahead', 'high-protein', 'vegetarian', 'gluten-free', 'low-carb'], cuisine: 'american', chef: 'prep',
    ingredients: [{ id: 'cottage_cheese', g: 150 }, { id: 'eggs', g: 50 }, { id: 'cucumber', g: 60 }, { id: 'scallions', g: 5 }, { id: 'salt', g: 0.5 }],
    steps: ['Boil an egg for 7 minutes, cool it in ice water and peel.', 'Spoon cottage cheese into a bowl, add diced cucumber, the halved egg, scallions and a pinch of salt.'],
  },
  {
    id: 'lemon-chicken-salad-lettuce-cups', name: 'Lemon Yogurt Chicken Salad Lettuce Cups', meals: ['snack'], prepMin: 25, skill: 1, activeMin: 10, totalMin: 25,
    tags: ['make-ahead', 'meal-prep', 'high-protein', 'gluten-free', 'low-carb', 'budget'], cuisine: 'american', chef: 'prep',
    ingredients: [{ id: 'chicken_breast', g: 90 }, { id: 'greek_yogurt', g: 30 }, { id: 'red_onion', g: 10 }, { id: 'lemon', g: 8 },
      { id: 'romaine', g: 40 }, { id: 'salt', g: 0.5 }],
    steps: ['Poach the chicken in simmering salted water 12 to 15 minutes, then shred.', 'Mix with yogurt, minced red onion, lemon juice and salt.',
      'Spoon into romaine leaves. The chicken salad keeps 4 days.'],
  },
  {
    id: 'beef-lentil-sloppy-joe-sweet-potatoes', name: 'Beef & Lentil Sloppy Joe Stuffed Sweet Potatoes', meals: ['lunch', 'dinner'], prepMin: 50, skill: 2, activeMin: 20, totalMin: 50,
    tags: ['freezer', 'meal-prep', 'high-protein', 'gluten-free', 'dairy-free', 'budget'], cuisine: 'american', chef: 'prep',
    ingredients: [{ id: 'ground_beef', g: 130 }, { id: 'lentils', g: 40 }, { id: 'diced_tomatoes', g: 100 }, { id: 'onion', g: 40 },
      { id: 'bell_pepper', g: 40 }, { id: 'sweet_potato', g: 150 }, { id: 'smoked_paprika', g: 1 }, { id: 'cumin', g: 1 }, { id: 'salt', g: 1 }],
    steps: ['Bake or microwave the sweet potatoes until soft.', 'Brown the beef with onion and pepper. Add lentils, tomatoes, spices and about 1/2 cup water per serving.',
      'Simmer 25 minutes until the lentils are tender and the sauce is thick. Split the potatoes and pile it on. Freeze the filling in portions.'],
  },
  {
    id: 'tilapia-white-beans-tomato-skillet', name: 'Garlic Tilapia over Tomato White Beans', meals: ['lunch', 'dinner'], prepMin: 20, skill: 1, activeMin: 10, totalMin: 20,
    tags: ['one-pot', 'quick', 'high-protein', 'gluten-free', 'dairy-free'], cuisine: 'mediterranean', chef: 'prep',
    ingredients: [{ id: 'tilapia', g: 170 }, { id: 'cannellini_beans', g: 120 }, { id: 'diced_tomatoes', g: 120 }, { id: 'frozen_spinach', g: 60 },
      { id: 'garlic', g: 6 }, { id: 'olive_oil', g: 8 }, { id: 'lemon', g: 10 }, { id: 'salt', g: 1 }],
    steps: ['Soften the garlic in oil, add beans, tomatoes and spinach and simmer 5 minutes.', 'Salt the fish and lay it on top. Cover and cook 8 minutes until it flakes.',
      'Finish with lemon juice. The bean base can be made ahead; cook the fish fresh.'],
  },
  {
    id: 'chicken-black-bean-enchilada-skillet', name: 'Salsa Verde Chicken & Black Bean Enchilada Skillet', meals: ['lunch', 'dinner'], prepMin: 30, skill: 2, activeMin: 15, totalMin: 30,
    tags: ['one-pot', 'freezer', 'meal-prep', 'high-protein', 'gluten-free', 'budget'], cuisine: 'mexican', chef: 'prep',
    ingredients: [{ id: 'chicken_breast', g: 150 }, { id: 'black_beans', g: 100 }, { id: 'corn_tortillas', g: 52 }, { id: 'salsa_verde', g: 80 },
      { id: 'mozzarella', g: 20 }, { id: 'onion', g: 40 }, { id: 'cumin', g: 1 }, { id: 'salt', g: 1 }],
    steps: ['Dice the chicken and brown it with onion and cumin in an oven-safe skillet.', 'Stir in beans, salsa verde and torn tortillas; simmer 5 minutes.',
      'Top with mozzarella and broil 3 minutes until bubbly. Portion and freeze.'],
  },
];

// Round two: no new ingredients needed (everything reuses lib/ingredients.js).
export const NEW_INGREDIENTS = {};

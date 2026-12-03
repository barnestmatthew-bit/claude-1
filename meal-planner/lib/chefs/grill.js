// Grill & steakhouse chef: American grill, steakhouse and smokehouse.
// Every recipe is carnivore (animal foods + salt only). One base serving each; grams as bought.

export const CHEF = {
  id: 'grill',
  name: 'Grill & steakhouse chef',
  style: 'American grill, steakhouse and smokehouse',
  blurb: 'Simple meat-and-fire cooking: a hot pan, plenty of salt, and cheap cuts cooked low and slow until they eat like a treat.',
  principles: [
    'Salt early. Salting meat an hour ahead (or overnight) seasons it all the way through.',
    'Cheap cuts plus time beat pricey cuts in a hurry. Chuck and pork shoulder want low heat and patience.',
    'Get the pan really hot and leave the meat alone. The crust is the flavor.',
    'Rest meat before cutting so the juices stay inside.',
    'Cook once, eat twice. A big roast on Sunday is lunch and breakfast all week.',
  ],
  weekNotes:
    'Start the week with one big low-and-slow cook: a chuck roast or a pork shoulder on Sunday covers two or three dinners and lunches. ' +
    'Leftover chuck becomes Monday\'s breakfast hash with fried eggs; leftover pulled pork fills lunch boxes. ' +
    'Cook a pound of bacon at once and keep the bits in the fridge for egg bites, deviled eggs and cheddar crisps. ' +
    'A dozen eggs and a block of cheddar run through almost every day, so buy them in bulk. ' +
    'Save the ribeye for one night when the budget has room; the rest of the week leans on chuck, thighs, ground beef and canned salmon.',
  tips: {
    'sunday-chuck-roast': 'Don\'t rush it: if a fork meets resistance, give it another 30 minutes.',
    'chuck-hash-fried-eggs': 'Press the beef flat and don\'t stir for 4 minutes so it gets crispy edges.',
    'cast-iron-ribeye': 'Pat the steak bone-dry before it hits the pan, or it steams instead of searing.',
    'oven-pulled-pork': 'Keep the cooking juices and toss them back into the shredded pork so it stays moist all week.',
    'bacon-cheddar-egg-bites': 'Bake them in a water bath (a pan of hot water on the rack below) for a silky, custard-like bite.',
    'butter-basted-chicken-thighs': 'Start skin-side or smooth-side down in a cold-ish pan and let the fat render before flipping.',
    'burger-steak-fried-egg': 'Smash the patty once, hard, in the first 30 seconds, then never press again.',
    'skillet-salmon-cakes': 'Chill the formed cakes for 10 minutes so they hold together in the pan.',
    'bacon-deviled-eggs': 'Start eggs in boiling water and shock them in ice; they peel far more easily.',
    'cheddar-bacon-crisps': 'Use parchment, not foil, and let them cool a full minute before lifting so they snap.',
    'diner-pork-patties-eggs': 'Make a dozen patties at once and freeze them between parchment; they cook from frozen in 8 minutes.',
    'chicken-cheddar-omelet': 'Keep the heat medium-low and pull the omelet while the top still looks a little wet.',
    'steakhouse-liver-burgers': 'Freeze the liver for 20 minutes first; it chops or grates far more cleanly.',
    'sardine-scrambled-egg-plate': 'Add the sardines at the very end so they warm through without breaking apart.',
    'brown-butter-shrimp-skewers': 'Thaw shrimp in cold water, then dry them well; wet shrimp won\'t brown.',
    'cottage-cheese-egg-muffins': 'Blend the cottage cheese smooth first for a fluffy, even texture.',
  },
  swaps: {
    ribeye: 'Sirloin or chuck eye steak: much cheaper and still great hot and fast.',
    chuck_roast: 'Pork shoulder: often half the price per pound and cooks the same way.',
    chicken_thigh: 'Bone-in thighs or drumsticks: cheaper still, just add 10 minutes.',
    canned_salmon: 'Canned tuna or sardines: same method, lower cost.',
    ground_beef: '80/20 ground beef: cheaper and juicier for burgers; pour off extra fat if you like.',
    heavy_cream: 'Whole milk: lighter and cheaper in egg bites, slightly less rich.',
    pork_shoulder: 'Ground pork from the case: same patties with no grinding.',
    beef_liver: 'Chicken livers: milder, softer and usually even cheaper.',
    bacon: 'Ends-and-pieces bacon: same flavor for far less when you\'re crumbling it anyway.',
  },
};

// This chef's new ingredients now live in lib/ingredients.js (search "addedBy: 'grill'").

const C = { cuisine: 'american', chef: 'grill' };

export const RECIPES = [
  {
    id: 'sunday-chuck-roast', name: 'Low-and-Slow Sunday Chuck Roast', meals: ['lunch', 'dinner'], prepMin: 225, skill: 2, activeMin: 25, totalMin: 225,
    tags: ['carnivore', 'keto', 'paleo', 'low-carb', 'high-protein', 'budget', 'make-ahead', 'meal-prep', 'one-pot', 'gluten-free', 'dairy-free'], ...C,
    ingredients: [{ id: 'chuck_roast', g: 220 }, { id: 'salt', g: 2 }],
    steps: [
      'Salt the whole roast well, ideally the night before, and leave it uncovered in the fridge.',
      'Sear it on all sides in a hot Dutch oven until deep brown, about 10 minutes.',
      'Add a cup of water, cover, and cook at 300°F for 3 to 3½ hours until it pulls apart with a fork.',
      'Rest 15 minutes, slice or pull, and spoon the pan juices over. Chill the leftovers for hash and lunches.',
    ],
  },
  {
    id: 'chuck-hash-fried-eggs', name: 'Crispy Chuck Hash with Fried Eggs', meals: ['breakfast', 'lunch'], prepMin: 15, skill: 1, activeMin: 15, totalMin: 15,
    tags: ['carnivore', 'keto', 'low-carb', 'high-protein', 'quick', 'budget', 'gluten-free'], ...C,
    ingredients: [{ id: 'chuck_roast', g: 120 }, { id: 'eggs', g: 100 }, { id: 'butter', g: 6 }, { id: 'salt', g: 1 }],
    steps: [
      'Chop cooked chuck roast (leftovers from Sunday) into small pieces.',
      'Melt half the butter in a hot skillet, press the beef flat and leave it 4 minutes until crisp underneath. Flip and crisp the other side.',
      'Push the hash aside, add the rest of the butter and fry the eggs to your liking. Salt and serve on top.',
    ],
  },
  {
    id: 'cast-iron-ribeye', name: 'Cast-Iron Ribeye with Butter Baste', meals: ['dinner'], prepMin: 60, skill: 2, activeMin: 15, totalMin: 60,
    tags: ['carnivore', 'keto', 'low-carb', 'high-protein', 'gluten-free'], ...C,
    ingredients: [{ id: 'ribeye', g: 220 }, { id: 'butter', g: 10 }, { id: 'salt', g: 2 }],
    steps: [
      'Salt the steak at least 40 minutes ahead and let it sit at room temperature for the last 20.',
      'Heat a cast-iron pan until it just smokes. Sear the steak 3 minutes a side without moving it.',
      'Drop in the butter and spoon it over the steak for a minute until it reads 130°F for medium-rare.',
      'Rest 5 minutes, then slice against the grain and pour the pan butter over.',
    ],
  },
  {
    id: 'oven-pulled-pork', name: 'Oven Smokehouse Pulled Pork', meals: ['lunch', 'dinner'], prepMin: 320, skill: 1, activeMin: 20, totalMin: 320,
    tags: ['carnivore', 'keto', 'paleo', 'low-carb', 'high-protein', 'budget', 'make-ahead', 'meal-prep', 'freezer', 'gluten-free', 'dairy-free'], ...C,
    ingredients: [{ id: 'pork_shoulder', g: 200 }, { id: 'salt', g: 2 }],
    steps: [
      'Rub the pork shoulder all over with salt and leave it overnight if you can.',
      'Roast uncovered at 450°F for 30 minutes to build a bark, then cover tightly with foil.',
      'Drop the oven to 275°F and cook 4 to 5 hours until a fork twists easily in the meat.',
      'Shred with two forks and stir the juices back in. Portion and freeze what you won\'t eat in 4 days.',
    ],
  },
  {
    id: 'bacon-cheddar-egg-bites', name: 'Bacon & Cheddar Egg Bites', meals: ['breakfast', 'snack'], prepMin: 35, skill: 1, activeMin: 10, totalMin: 35,
    tags: ['carnivore', 'keto', 'low-carb', 'make-ahead', 'meal-prep', 'freezer', 'gluten-free'], ...C,
    ingredients: [{ id: 'eggs', g: 100 }, { id: 'bacon', g: 15 }, { id: 'cheddar', g: 15 }, { id: 'heavy_cream', g: 15 }],
    steps: [
      'Cook the bacon until crisp and crumble it.',
      'Whisk eggs and cream, then stir in the bacon and cheddar.',
      'Pour into a greased muffin tin and bake at 325°F for 20 to 25 minutes, until just set.',
      'Cool and refrigerate. Reheat 30 seconds in the microwave.',
    ],
  },
  {
    id: 'butter-basted-chicken-thighs', name: 'Butter-Basted Skillet Chicken Thighs', meals: ['lunch', 'dinner'], prepMin: 25, skill: 2, activeMin: 20, totalMin: 25,
    tags: ['carnivore', 'keto', 'paleo', 'low-carb', 'high-protein', 'budget', 'meal-prep', 'gluten-free'], ...C,
    ingredients: [{ id: 'chicken_thigh', g: 220 }, { id: 'butter', g: 10 }, { id: 'salt', g: 2 }],
    steps: [
      'Pat the thighs dry and salt them on both sides.',
      'Lay them flat in a medium-hot skillet and cook 6 to 7 minutes without moving until golden.',
      'Flip, add the butter, and spoon it over the chicken for 5 to 6 minutes until it reaches 175°F.',
      'Rest a few minutes. Extras slice cold for lunches.',
    ],
  },
  {
    id: 'burger-steak-fried-egg', name: 'Cheddar Burger Steak with a Fried Egg', meals: ['lunch', 'dinner'], prepMin: 15, skill: 2, activeMin: 15, totalMin: 15,
    tags: ['carnivore', 'keto', 'low-carb', 'high-protein', 'quick', 'budget', 'gluten-free'], ...C,
    ingredients: [{ id: 'ground_beef', g: 170 }, { id: 'cheddar', g: 20 }, { id: 'eggs', g: 50 }, { id: 'butter', g: 5 }, { id: 'salt', g: 1 }],
    steps: [
      'Roll the beef into a loose ball and heat a skillet until very hot.',
      'Smash the ball flat, salt it, and cook 3 minutes until a dark crust forms. Flip and top with cheddar.',
      'Cover for a minute to melt the cheese, then move the patty to a plate.',
      'Fry the egg in the butter in the same pan and slide it on top.',
    ],
  },
  {
    id: 'skillet-salmon-cakes', name: 'Southern Skillet Salmon Cakes', meals: ['breakfast', 'lunch'], prepMin: 25, skill: 2, activeMin: 15, totalMin: 25,
    tags: ['carnivore', 'keto', 'low-carb', 'high-protein', 'budget', 'gluten-free'], ...C,
    ingredients: [{ id: 'canned_salmon', g: 150 }, { id: 'eggs', g: 50 }, { id: 'parmesan', g: 10 }, { id: 'butter', g: 8 }, { id: 'salt', g: 1 }],
    steps: [
      'Drain the salmon and flake it in a bowl, mashing the soft bones in for extra calcium.',
      'Mix in the egg, parmesan and a pinch of salt. Shape into two patties and chill 10 minutes.',
      'Fry in butter over medium heat, 3 to 4 minutes a side, until golden and crisp.',
    ],
  },
  {
    id: 'bacon-deviled-eggs', name: 'Bacon Deviled Eggs', meals: ['snack'], prepMin: 30, skill: 1, activeMin: 15, totalMin: 30,
    tags: ['carnivore', 'keto', 'low-carb', 'make-ahead', 'budget', 'gluten-free'], ...C,
    ingredients: [{ id: 'eggs', g: 100 }, { id: 'bacon', g: 10 }, { id: 'heavy_cream', g: 10 }, { id: 'salt', g: 1 }],
    steps: [
      'Boil the eggs 11 minutes, then cool them in ice water and peel.',
      'Halve them, pop out the yolks and mash with the cream and a pinch of salt until smooth.',
      'Spoon the filling back in and top with crumbled crisp bacon. Keeps 2 days in the fridge.',
    ],
  },
  {
    id: 'cheddar-bacon-crisps', name: 'Cheddar Bacon Crisps', meals: ['snack'], prepMin: 15, skill: 1, activeMin: 5, totalMin: 15,
    tags: ['carnivore', 'keto', 'low-carb', 'quick', 'make-ahead', 'gluten-free'], ...C,
    ingredients: [{ id: 'cheddar', g: 35 }, { id: 'parmesan', g: 5 }, { id: 'bacon', g: 6 }],
    steps: [
      'Heat the oven to 400°F and line a sheet with parchment.',
      'Toss the cheddar and parmesan together and make small mounds. Sprinkle a few crumbs of cooked bacon on each.',
      'Bake 6 to 8 minutes until lacy and golden. Cool a minute so they crisp, then store airtight.',
    ],
  },  {
    id: 'diner-pork-patties-eggs', name: 'Diner Pork Breakfast Patties & Eggs', meals: ['breakfast'], prepMin: 20, skill: 2, activeMin: 15, totalMin: 20,
    tags: ['carnivore', 'keto', 'paleo', 'low-carb', 'high-protein', 'quick', 'budget', 'freezer', 'gluten-free', 'dairy-free'], ...C,
    ingredients: [{ id: 'pork_shoulder', g: 110 }, { id: 'eggs', g: 100 }, { id: 'salt', g: 1 }],
    steps: [
      'Ask the meat counter to grind a piece of pork shoulder (or pulse cubes in a food processor). Mix with the salt and shape into two thin patties, pressing a dimple in the middle of each.',
      'Cook in a dry skillet over medium-high heat, 3 to 4 minutes a side, until browned and cooked through.',
      'Fry the eggs in the pork fat left in the pan and serve together.',
    ],
  },
  {
    id: 'chicken-cheddar-omelet', name: 'Chicken & Cheddar Diner Omelet', meals: ['breakfast'], prepMin: 12, skill: 3, activeMin: 12, totalMin: 12,
    tags: ['carnivore', 'keto', 'low-carb', 'high-protein', 'quick', 'budget', 'gluten-free'], ...C,
    ingredients: [{ id: 'eggs', g: 150 }, { id: 'chicken_thigh', g: 80 }, { id: 'cheddar', g: 15 }, { id: 'butter', g: 5 }, { id: 'salt', g: 1 }],
    steps: [
      'Use leftover cooked chicken thighs, or brown chopped raw thigh in the pan first. Chop small.',
      'Whisk the eggs with a pinch of salt. Melt the butter in a nonstick pan over medium-low heat and pour them in.',
      'Stir gently until mostly set, scatter the chicken and cheddar over one half, fold and slide onto a plate.',
    ],
  },
  {
    id: 'steakhouse-liver-burgers', name: 'Steakhouse Burgers with Hidden Liver', meals: ['lunch', 'dinner'], prepMin: 30, skill: 2, activeMin: 15, totalMin: 30,
    tags: ['carnivore', 'keto', 'paleo', 'low-carb', 'high-protein', 'budget', 'freezer', 'gluten-free'], ...C,
    ingredients: [{ id: 'ground_beef', g: 150 }, { id: 'beef_liver', g: 40 }, { id: 'butter', g: 5 }, { id: 'salt', g: 2 }],
    steps: [
      'Chop the liver very finely (or pulse it in a food processor) and mix it into the ground beef with the salt.',
      'Shape into a thick patty and chill 10 minutes so it holds together.',
      'Sear in butter in a hot skillet, 4 minutes a side, until it reaches 160°F inside. Rest 3 minutes.',
      'Make a full batch and freeze the extra patties raw; it\'s the easiest way to eat liver once a week.',
    ],
  },
  {
    id: 'sardine-scrambled-egg-plate', name: 'Sardines & Soft-Scrambled Eggs', meals: ['lunch'], prepMin: 10, skill: 1, activeMin: 10, totalMin: 10,
    tags: ['carnivore', 'keto', 'paleo', 'low-carb', 'high-protein', 'quick', 'budget', 'gluten-free', 'dairy-free'], ...C,
    ingredients: [{ id: 'sardines_can', g: 106 }, { id: 'eggs', g: 100 }, { id: 'butter', g: 5 }, { id: 'salt', g: 1 }],
    steps: [
      'Drain the sardines, saving a spoonful of their oil.',
      'Melt the butter over low heat, add the beaten eggs with a pinch of salt, and stir slowly until soft and creamy.',
      'Lay the sardines on the eggs, cover the pan for a minute to warm them, and drizzle with the saved oil.',
    ],
  },
  {
    id: 'brown-butter-shrimp-skewers', name: 'Brown-Butter Grilled Shrimp Skewers', meals: ['dinner', 'lunch'], prepMin: 20, skill: 2, activeMin: 15, totalMin: 20,
    tags: ['carnivore', 'keto', 'paleo', 'low-carb', 'high-protein', 'quick', 'gluten-free'], ...C,
    ingredients: [{ id: 'shrimp', g: 220 }, { id: 'butter', g: 20 }, { id: 'salt', g: 2 }],
    steps: [
      'Thaw the shrimp, pat them very dry, salt them and thread onto skewers.',
      'Cook the butter in a small pan over medium heat, swirling, until it smells nutty and turns golden brown.',
      'Grill or broil the skewers on high heat, 2 minutes a side, until pink and just curled. Brush with brown butter as they come off.',
    ],
  },
  {
    id: 'cottage-cheese-egg-muffins', name: 'Cottage Cheese Egg Muffins', meals: ['snack'], prepMin: 28, skill: 1, activeMin: 8, totalMin: 28,
    tags: ['carnivore', 'keto', 'low-carb', 'high-protein', 'make-ahead', 'meal-prep', 'freezer', 'budget', 'gluten-free'], ...C,
    ingredients: [{ id: 'eggs', g: 100 }, { id: 'cottage_cheese', g: 60 }, { id: 'cheddar', g: 10 }, { id: 'salt', g: 1 }],
    steps: [
      'Heat the oven to 350°F and grease a muffin tin well.',
      'Blend or whisk the eggs, cottage cheese and salt until smooth, then stir in the cheddar.',
      'Fill the cups three-quarters full and bake 18 to 20 minutes until puffed and set. Keep in the fridge up to 4 days.',
    ],
  },
];

export const NEW_INGREDIENTS = {}; // round two merged into lib/ingredients.js

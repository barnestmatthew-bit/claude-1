// Ingredient database shared by the browser and the server.
//
// Nutrition is per 100 g, from USDA FoodData Central reference values (rounded).
// `pkg` is a typical retail package and an estimated US price, used when no live
// store price is available. Live prices from the Kroger API replace these.
// `each` is the weight in grams of one piece, for items counted rather than weighed.
// `search` is the term sent to the store's product search.

export const INGREDIENTS = {
  // ---- Protein ----
  chicken_breast:   { name: 'Chicken breast, boneless skinless', aisle: 'Meat & Seafood', kcal: 120, p: 22.5, c: 0, f: 2.6, pkg: { g: 1360, price: 8.99, label: '3 lb' }, search: 'boneless skinless chicken breast' },
  chicken_thigh:    { name: 'Chicken thighs, boneless skinless', aisle: 'Meat & Seafood', kcal: 144, p: 19.7, c: 0, f: 7.0, pkg: { g: 907, price: 5.49, label: '2 lb' }, search: 'boneless skinless chicken thighs' },
  ground_turkey:    { name: 'Ground turkey, 93% lean', aisle: 'Meat & Seafood', kcal: 150, p: 18.7, c: 0, f: 8.3, pkg: { g: 454, price: 4.99, label: '1 lb' }, search: 'ground turkey 93% lean' },
  ground_beef:      { name: 'Ground beef, 90% lean', aisle: 'Meat & Seafood', kcal: 176, p: 20.0, c: 0, f: 10.0, pkg: { g: 454, price: 6.49, label: '1 lb' }, search: 'ground beef 90% lean' },
  sirloin:          { name: 'Sirloin steak', aisle: 'Meat & Seafood', kcal: 160, p: 23.0, c: 0, f: 7.0, pkg: { g: 454, price: 9.99, label: '1 lb' }, search: 'top sirloin steak' },
  salmon:           { name: 'Salmon fillet', aisle: 'Meat & Seafood', kcal: 208, p: 20.4, c: 0, f: 13.4, pkg: { g: 454, price: 10.99, label: '1 lb' }, search: 'atlantic salmon fillet' },
  shrimp:           { name: 'Shrimp, peeled, frozen', aisle: 'Frozen', kcal: 85, p: 20.1, c: 0, f: 0.5, pkg: { g: 907, price: 12.99, label: '2 lb' }, search: 'frozen peeled shrimp' },
  tilapia:          { name: 'Tilapia fillets, frozen', aisle: 'Frozen', kcal: 96, p: 20.1, c: 0, f: 1.7, pkg: { g: 907, price: 9.49, label: '2 lb' }, search: 'frozen tilapia fillets' },
  tuna_can:         { name: 'Tuna in water, canned', aisle: 'Canned Goods', kcal: 116, p: 25.5, c: 0, f: 0.8, pkg: { g: 142, price: 1.29, label: '5 oz can' }, search: 'chunk light tuna in water' },
  pork_tenderloin:  { name: 'Pork tenderloin', aisle: 'Meat & Seafood', kcal: 143, p: 26.2, c: 0, f: 3.5, pkg: { g: 680, price: 6.99, label: '1.5 lb' }, search: 'pork tenderloin' },
  turkey_deli:      { name: 'Deli turkey, sliced', aisle: 'Deli', kcal: 104, p: 17.1, c: 4.2, f: 1.7, pkg: { g: 255, price: 4.99, label: '9 oz' }, search: 'oven roasted turkey breast deli' },
  eggs:             { name: 'Eggs, large', aisle: 'Dairy & Eggs', kcal: 143, p: 12.6, c: 0.7, f: 9.5, each: 50, pkg: { g: 600, price: 3.49, label: '12 ct' }, search: 'large eggs 12 count' },
  egg_whites:       { name: 'Liquid egg whites', aisle: 'Dairy & Eggs', kcal: 48, p: 10.0, c: 0.7, f: 0.2, pkg: { g: 907, price: 4.29, label: '32 oz' }, search: 'liquid egg whites' },
  tofu:             { name: 'Tofu, extra firm', aisle: 'Produce', kcal: 144, p: 15.6, c: 2.8, f: 8.7, pkg: { g: 397, price: 2.49, label: '14 oz' }, search: 'extra firm tofu' },
  black_beans:      { name: 'Black beans, canned', aisle: 'Canned Goods', kcal: 91, p: 6.0, c: 16.0, f: 0.3, pkg: { g: 425, price: 1.09, label: '15 oz can' }, search: 'black beans canned' },
  chickpeas:        { name: 'Chickpeas, canned', aisle: 'Canned Goods', kcal: 139, p: 7.0, c: 22.5, f: 2.6, pkg: { g: 425, price: 1.09, label: '15 oz can' }, search: 'chickpeas garbanzo beans canned' },
  lentils:          { name: 'Lentils, dry', aisle: 'Pasta & Grains', kcal: 352, p: 24.6, c: 63.4, f: 1.1, pkg: { g: 454, price: 1.79, label: '1 lb' }, search: 'dry lentils' },
  protein_powder:   { name: 'Whey protein powder', aisle: 'Health & Nutrition', kcal: 400, p: 80.0, c: 10.0, f: 5.0, pkg: { g: 907, price: 29.99, label: '2 lb' }, search: 'whey protein powder' },

  // ---- Dairy ----
  greek_yogurt:     { name: 'Greek yogurt, nonfat plain', aisle: 'Dairy & Eggs', kcal: 59, p: 10.3, c: 3.6, f: 0.4, pkg: { g: 907, price: 5.49, label: '32 oz' }, search: 'nonfat plain greek yogurt 32 oz' },
  cottage_cheese:   { name: 'Cottage cheese, low fat', aisle: 'Dairy & Eggs', kcal: 81, p: 10.5, c: 4.3, f: 2.3, pkg: { g: 680, price: 3.99, label: '24 oz' }, search: 'low fat cottage cheese' },
  milk:             { name: 'Milk, 2%', aisle: 'Dairy & Eggs', kcal: 50, p: 3.3, c: 4.8, f: 2.0, pkg: { g: 1890, price: 2.99, label: '1/2 gal' }, search: '2% milk half gallon' },
  almond_milk:      { name: 'Almond milk, unsweetened', aisle: 'Dairy & Eggs', kcal: 15, p: 0.6, c: 0.3, f: 1.2, pkg: { g: 1890, price: 3.29, label: '1/2 gal' }, search: 'unsweetened almond milk' },
  cheddar:          { name: 'Cheddar cheese, shredded', aisle: 'Dairy & Eggs', kcal: 403, p: 22.9, c: 3.1, f: 33.1, pkg: { g: 227, price: 2.99, label: '8 oz' }, search: 'shredded cheddar cheese' },
  mozzarella:       { name: 'Mozzarella, part-skim shredded', aisle: 'Dairy & Eggs', kcal: 254, p: 24.3, c: 2.8, f: 15.9, pkg: { g: 227, price: 2.99, label: '8 oz' }, search: 'part skim mozzarella shredded' },
  feta:             { name: 'Feta cheese, crumbled', aisle: 'Dairy & Eggs', kcal: 264, p: 14.2, c: 4.1, f: 21.3, pkg: { g: 113, price: 3.49, label: '4 oz' }, search: 'crumbled feta cheese' },
  parmesan:         { name: 'Parmesan, grated', aisle: 'Dairy & Eggs', kcal: 420, p: 29.6, c: 13.9, f: 27.8, pkg: { g: 227, price: 4.49, label: '8 oz' }, search: 'grated parmesan cheese' },
  butter:           { name: 'Butter', aisle: 'Dairy & Eggs', kcal: 717, p: 0.9, c: 0.1, f: 81.1, pkg: { g: 454, price: 4.49, label: '1 lb' }, search: 'butter salted' },

  // ---- Grains & starches ----
  oats:             { name: 'Rolled oats', aisle: 'Breakfast & Cereal', kcal: 379, p: 13.2, c: 67.7, f: 6.5, pkg: { g: 1190, price: 4.29, label: '42 oz' }, search: 'old fashioned rolled oats' },
  white_rice:       { name: 'White rice, dry', aisle: 'Pasta & Grains', kcal: 365, p: 7.1, c: 80.0, f: 0.7, pkg: { g: 907, price: 2.29, label: '2 lb' }, search: 'long grain white rice' },
  brown_rice:       { name: 'Brown rice, dry', aisle: 'Pasta & Grains', kcal: 367, p: 7.5, c: 76.2, f: 3.2, pkg: { g: 907, price: 2.49, label: '2 lb' }, search: 'brown rice' },
  quinoa:           { name: 'Quinoa, dry', aisle: 'Pasta & Grains', kcal: 368, p: 14.1, c: 64.2, f: 6.1, pkg: { g: 340, price: 4.49, label: '12 oz' }, search: 'quinoa' },
  pasta:            { name: 'Pasta, dry', aisle: 'Pasta & Grains', kcal: 371, p: 13.0, c: 74.7, f: 1.5, pkg: { g: 454, price: 1.49, label: '1 lb' }, search: 'penne pasta' },
  whole_wheat_bread:{ name: 'Whole wheat bread', aisle: 'Bakery', kcal: 252, p: 12.4, c: 42.7, f: 3.5, each: 32, pkg: { g: 567, price: 3.49, label: '20 oz loaf' }, search: 'whole wheat bread' },
  tortillas:        { name: 'Flour tortillas, 8"', aisle: 'Bakery', kcal: 304, p: 8.2, c: 50.0, f: 7.8, each: 49, pkg: { g: 490, price: 2.99, label: '10 ct' }, search: 'flour tortillas' },
  corn_tortillas:   { name: 'Corn tortillas', aisle: 'Bakery', kcal: 218, p: 5.7, c: 44.6, f: 2.9, each: 26, pkg: { g: 780, price: 2.49, label: '30 ct' }, search: 'corn tortillas' },
  english_muffin:   { name: 'English muffins, whole wheat', aisle: 'Bakery', kcal: 203, p: 8.8, c: 40.4, f: 2.1, each: 66, pkg: { g: 396, price: 2.99, label: '6 ct' }, search: 'whole wheat english muffins' },
  bagel:            { name: 'Bagels, plain', aisle: 'Bakery', kcal: 257, p: 10.0, c: 50.5, f: 1.6, each: 95, pkg: { g: 570, price: 3.29, label: '6 ct' }, search: 'plain bagels' },
  potato:           { name: 'Russet potatoes', aisle: 'Produce', kcal: 79, p: 2.1, c: 18.1, f: 0.1, each: 213, pkg: { g: 2268, price: 3.99, label: '5 lb bag' }, search: 'russet potatoes 5 lb' },
  sweet_potato:     { name: 'Sweet potatoes', aisle: 'Produce', kcal: 86, p: 1.6, c: 20.1, f: 0.1, each: 130, pkg: { g: 1360, price: 3.99, label: '3 lb bag' }, search: 'sweet potatoes' },
  granola:          { name: 'Granola', aisle: 'Breakfast & Cereal', kcal: 471, p: 10.0, c: 64.0, f: 20.0, pkg: { g: 340, price: 3.99, label: '12 oz' }, search: 'granola' },
  rice_cakes:       { name: 'Rice cakes', aisle: 'Snacks', kcal: 387, p: 8.2, c: 81.5, f: 2.8, each: 9, pkg: { g: 126, price: 2.49, label: '14 ct' }, search: 'plain rice cakes' },

  // ---- Produce ----
  banana:           { name: 'Bananas', aisle: 'Produce', kcal: 89, p: 1.1, c: 22.8, f: 0.3, each: 118, pkg: { g: 118, price: 0.27, label: 'each' }, search: 'banana' },
  apple:            { name: 'Apples', aisle: 'Produce', kcal: 52, p: 0.3, c: 13.8, f: 0.2, each: 182, pkg: { g: 1360, price: 4.99, label: '3 lb bag' }, search: 'apples 3 lb bag' },
  berries:          { name: 'Mixed berries, frozen', aisle: 'Frozen', kcal: 50, p: 0.7, c: 12.0, f: 0.3, pkg: { g: 454, price: 3.99, label: '16 oz' }, search: 'frozen mixed berries' },
  blueberries:      { name: 'Blueberries, fresh', aisle: 'Produce', kcal: 57, p: 0.7, c: 14.5, f: 0.3, pkg: { g: 170, price: 2.99, label: '6 oz' }, search: 'fresh blueberries' },
  spinach:          { name: 'Baby spinach', aisle: 'Produce', kcal: 23, p: 2.9, c: 3.6, f: 0.4, pkg: { g: 142, price: 2.99, label: '5 oz' }, search: 'baby spinach' },
  romaine:          { name: 'Romaine hearts', aisle: 'Produce', kcal: 17, p: 1.2, c: 3.3, f: 0.3, pkg: { g: 510, price: 3.49, label: '3 ct' }, search: 'romaine hearts' },
  broccoli:         { name: 'Broccoli florets', aisle: 'Produce', kcal: 34, p: 2.8, c: 6.6, f: 0.4, pkg: { g: 340, price: 2.99, label: '12 oz' }, search: 'broccoli florets' },
  bell_pepper:      { name: 'Bell peppers', aisle: 'Produce', kcal: 26, p: 1.0, c: 6.0, f: 0.3, each: 120, pkg: { g: 120, price: 1.19, label: 'each' }, search: 'red bell pepper' },
  onion:            { name: 'Yellow onions', aisle: 'Produce', kcal: 40, p: 1.1, c: 9.3, f: 0.1, each: 110, pkg: { g: 1360, price: 3.49, label: '3 lb bag' }, search: 'yellow onions 3 lb' },
  red_onion:        { name: 'Red onion', aisle: 'Produce', kcal: 40, p: 1.1, c: 9.3, f: 0.1, each: 150, pkg: { g: 150, price: 1.09, label: 'each' }, search: 'red onion' },
  garlic:           { name: 'Garlic', aisle: 'Produce', kcal: 149, p: 6.4, c: 33.1, f: 0.5, each: 3, pkg: { g: 85, price: 0.79, label: '1 head' }, search: 'garlic' },
  tomato:           { name: 'Tomatoes', aisle: 'Produce', kcal: 18, p: 0.9, c: 3.9, f: 0.2, each: 123, pkg: { g: 454, price: 1.99, label: '1 lb' }, search: 'roma tomatoes' },
  cherry_tomato:    { name: 'Cherry tomatoes', aisle: 'Produce', kcal: 18, p: 0.9, c: 3.9, f: 0.2, pkg: { g: 283, price: 2.99, label: '10 oz' }, search: 'cherry tomatoes' },
  cucumber:         { name: 'Cucumber', aisle: 'Produce', kcal: 15, p: 0.7, c: 3.6, f: 0.1, each: 300, pkg: { g: 300, price: 0.79, label: 'each' }, search: 'cucumber' },
  carrot:           { name: 'Carrots', aisle: 'Produce', kcal: 41, p: 0.9, c: 9.6, f: 0.2, pkg: { g: 907, price: 1.49, label: '2 lb bag' }, search: 'carrots 2 lb' },
  zucchini:         { name: 'Zucchini', aisle: 'Produce', kcal: 17, p: 1.2, c: 3.1, f: 0.3, each: 200, pkg: { g: 200, price: 0.99, label: 'each' }, search: 'zucchini' },
  green_beans:      { name: 'Green beans', aisle: 'Produce', kcal: 31, p: 1.8, c: 7.0, f: 0.2, pkg: { g: 340, price: 2.49, label: '12 oz' }, search: 'fresh green beans' },
  asparagus:        { name: 'Asparagus', aisle: 'Produce', kcal: 20, p: 2.2, c: 3.9, f: 0.1, pkg: { g: 454, price: 3.99, label: '1 lb' }, search: 'asparagus' },
  mushrooms:        { name: 'White mushrooms, sliced', aisle: 'Produce', kcal: 22, p: 3.1, c: 3.3, f: 0.3, pkg: { g: 227, price: 2.49, label: '8 oz' }, search: 'sliced white mushrooms' },
  avocado:          { name: 'Avocados', aisle: 'Produce', kcal: 160, p: 2.0, c: 8.5, f: 14.7, each: 150, pkg: { g: 150, price: 1.25, label: 'each' }, search: 'hass avocado' },
  lime:             { name: 'Limes', aisle: 'Produce', kcal: 30, p: 0.7, c: 10.5, f: 0.2, each: 67, pkg: { g: 67, price: 0.39, label: 'each' }, search: 'limes' },
  lemon:            { name: 'Lemons', aisle: 'Produce', kcal: 29, p: 1.1, c: 9.3, f: 0.3, each: 84, pkg: { g: 84, price: 0.69, label: 'each' }, search: 'lemons' },
  cilantro:         { name: 'Cilantro', aisle: 'Produce', kcal: 23, p: 2.1, c: 3.7, f: 0.5, pkg: { g: 50, price: 0.99, label: '1 bunch' }, search: 'cilantro' },
  frozen_veg:       { name: 'Stir-fry vegetables, frozen', aisle: 'Frozen', kcal: 35, p: 2.0, c: 6.5, f: 0.2, pkg: { g: 454, price: 2.49, label: '16 oz' }, search: 'frozen stir fry vegetables' },
  corn_frozen:      { name: 'Sweet corn, frozen', aisle: 'Frozen', kcal: 88, p: 3.0, c: 19.0, f: 1.4, pkg: { g: 340, price: 1.49, label: '12 oz' }, search: 'frozen sweet corn' },

  // ---- Pantry ----
  olive_oil:        { name: 'Olive oil, extra virgin', aisle: 'Oils & Condiments', kcal: 884, p: 0, c: 0, f: 100, pkg: { g: 500, price: 7.99, label: '16.9 oz' }, search: 'extra virgin olive oil' },
  peanut_butter:    { name: 'Peanut butter', aisle: 'Oils & Condiments', kcal: 588, p: 25.1, c: 20.0, f: 50.4, pkg: { g: 454, price: 2.99, label: '16 oz' }, search: 'creamy peanut butter' },
  almonds:          { name: 'Almonds', aisle: 'Snacks', kcal: 579, p: 21.2, c: 21.6, f: 49.9, pkg: { g: 454, price: 6.99, label: '16 oz' }, search: 'whole almonds' },
  chia_seeds:       { name: 'Chia seeds', aisle: 'Health & Nutrition', kcal: 486, p: 16.5, c: 42.1, f: 30.7, pkg: { g: 340, price: 4.99, label: '12 oz' }, search: 'chia seeds' },
  honey:            { name: 'Honey', aisle: 'Oils & Condiments', kcal: 304, p: 0.3, c: 82.4, f: 0, pkg: { g: 340, price: 4.49, label: '12 oz' }, search: 'honey' },
  maple_syrup:      { name: 'Maple syrup', aisle: 'Oils & Condiments', kcal: 260, p: 0, c: 67.0, f: 0.1, pkg: { g: 355, price: 6.99, label: '12 oz' }, search: 'pure maple syrup' },
  soy_sauce:        { name: 'Soy sauce, low sodium', aisle: 'International', kcal: 53, p: 8.1, c: 4.9, f: 0.6, pkg: { g: 444, price: 2.79, label: '15 oz' }, search: 'low sodium soy sauce' },
  salsa:            { name: 'Salsa', aisle: 'International', kcal: 36, p: 1.5, c: 7.0, f: 0.2, pkg: { g: 454, price: 2.99, label: '16 oz' }, search: 'chunky salsa' },
  marinara:         { name: 'Marinara sauce', aisle: 'Pasta & Grains', kcal: 50, p: 1.5, c: 8.0, f: 1.5, pkg: { g: 680, price: 2.49, label: '24 oz' }, search: 'marinara sauce' },
  pesto:            { name: 'Basil pesto', aisle: 'Pasta & Grains', kcal: 418, p: 5.0, c: 6.0, f: 42.0, pkg: { g: 190, price: 3.99, label: '6.7 oz' }, search: 'basil pesto' },
  teriyaki:         { name: 'Teriyaki sauce', aisle: 'International', kcal: 89, p: 5.9, c: 15.6, f: 0, pkg: { g: 295, price: 2.99, label: '10 oz' }, search: 'teriyaki sauce' },
  hummus:           { name: 'Hummus', aisle: 'Deli', kcal: 166, p: 7.9, c: 14.3, f: 9.6, pkg: { g: 283, price: 3.49, label: '10 oz' }, search: 'classic hummus' },
  coconut_milk:     { name: 'Coconut milk, light, canned', aisle: 'International', kcal: 73, p: 0.7, c: 2.6, f: 7.0, pkg: { g: 400, price: 1.99, label: '13.5 oz can' }, search: 'light coconut milk' },
  curry_paste:      { name: 'Red curry paste', aisle: 'International', kcal: 120, p: 2.0, c: 14.0, f: 6.0, pkg: { g: 113, price: 3.49, label: '4 oz' }, search: 'red curry paste' },
  diced_tomatoes:   { name: 'Diced tomatoes, canned', aisle: 'Canned Goods', kcal: 21, p: 1.0, c: 4.0, f: 0.2, pkg: { g: 411, price: 1.09, label: '14.5 oz can' }, search: 'diced tomatoes canned' },
  chicken_broth:    { name: 'Chicken broth, low sodium', aisle: 'Canned Goods', kcal: 6, p: 0.6, c: 0.4, f: 0.2, pkg: { g: 907, price: 2.29, label: '32 oz' }, search: 'low sodium chicken broth' },
  taco_seasoning:   { name: 'Taco seasoning', aisle: 'Spices', kcal: 300, p: 6.0, c: 55.0, f: 6.0, pkg: { g: 28, price: 0.99, label: '1 oz packet' }, search: 'taco seasoning' },
  dark_chocolate:   { name: 'Dark chocolate, 70%', aisle: 'Snacks', kcal: 598, p: 7.8, c: 45.9, f: 42.6, pkg: { g: 100, price: 2.99, label: '3.5 oz bar' }, search: 'dark chocolate bar 70%' },
};

export const AISLE_ORDER = [
  'Produce', 'Meat & Seafood', 'Deli', 'Dairy & Eggs', 'Bakery', 'Breakfast & Cereal',
  'Pasta & Grains', 'Canned Goods', 'International', 'Oils & Condiments', 'Spices',
  'Snacks', 'Health & Nutrition', 'Frozen', 'Other',
];

/** Macros for `grams` of an ingredient. */
export function macrosFor(id, grams) {
  const ing = INGREDIENTS[id];
  if (!ing) return { kcal: 0, p: 0, c: 0, f: 0 };
  const k = grams / 100;
  return { kcal: ing.kcal * k, p: ing.p * k, c: ing.c * k, f: ing.f * k };
}

/** Estimated cost of `grams` of an ingredient, pro-rated from its package price. */
export function costFor(id, grams) {
  const ing = INGREDIENTS[id];
  if (!ing) return 0;
  return (ing.pkg.price / ing.pkg.g) * grams;
}

// Built-in recipe library. Every recipe is written as ONE base serving; the
// planner scales it to each person's calorie target. Ingredient amounts are grams.
// Macros and cost are computed from lib/ingredients.js, never typed by hand.

import { INGREDIENTS } from './ingredients.js';
import { RECIPES as GRILL } from './chefs/grill.js';
import { RECIPES as MEDITERRANEAN } from './chefs/mediterranean.js';
import { RECIPES as LATIN } from './chefs/latin.js';
import { RECIPES as ASIAN } from './chefs/asian.js';
import { RECIPES as PLANT } from './chefs/plant.js';
import { RECIPES as PREP } from './chefs/prep.js';

const BASE = [
  // ================= Breakfast =================
  {
    id: 'overnight-oats', name: 'Protein Overnight Oats', meals: ['breakfast'], skill: 1, activeMin: 5, totalMin: 5, prepMin: 5, tags: ['make-ahead', 'vegetarian'],
    ingredients: [{ id: 'oats', g: 50 }, { id: 'greek_yogurt', g: 120 }, { id: 'milk', g: 120 }, { id: 'chia_seeds', g: 10 }, { id: 'berries', g: 75 }, { id: 'honey', g: 8 }],
    steps: ['Stir oats, yogurt, milk, chia and honey together in a jar.', 'Top with berries, cover and refrigerate overnight.', 'Eat cold, or microwave 1–2 minutes.'],
  },
  {
    id: 'veggie-egg-scramble', name: 'Spinach & Pepper Egg Scramble with Toast', meals: ['breakfast'], skill: 1, activeMin: 12, totalMin: 15, prepMin: 15, tags: ['vegetarian'],
    ingredients: [{ id: 'eggs', g: 100 }, { id: 'egg_whites', g: 120 }, { id: 'spinach', g: 30 }, { id: 'bell_pepper', g: 60 }, { id: 'cheddar', g: 15 }, { id: 'whole_wheat_bread', g: 64 }, { id: 'olive_oil', g: 3 }],
    steps: ['Sauté diced pepper in oil for 3 minutes, add spinach until wilted.', 'Whisk eggs and egg whites, pour in and scramble gently.', 'Top with cheddar; serve with toast.'],
  },
  {
    id: 'yogurt-parfait', name: 'Greek Yogurt Berry Parfait', meals: ['breakfast', 'snack'], skill: 1, activeMin: 3, totalMin: 3, prepMin: 3, tags: ['vegetarian', 'no-cook'],
    ingredients: [{ id: 'greek_yogurt', g: 225 }, { id: 'granola', g: 35 }, { id: 'blueberries', g: 75 }, { id: 'honey', g: 7 }],
    steps: ['Layer yogurt, berries and granola in a glass.', 'Drizzle with honey.'],
  },
  {
    id: 'breakfast-burrito', name: 'Turkey Breakfast Burritos', meals: ['breakfast'], skill: 2, activeMin: 15, totalMin: 20, prepMin: 20, tags: ['make-ahead', 'freezer'],
    ingredients: [{ id: 'tortillas', g: 49 }, { id: 'eggs', g: 100 }, { id: 'ground_turkey', g: 60 }, { id: 'black_beans', g: 50 }, { id: 'cheddar', g: 15 }, { id: 'salsa', g: 30 }],
    steps: ['Brown the turkey, add beans to warm through.', 'Scramble eggs and fold in the turkey mix.', 'Fill tortilla, top with cheese and salsa, roll up. Wrap extras in foil and freeze.'],
  },
  {
    id: 'pb-banana-toast', name: 'Peanut Butter Banana Toast', meals: ['breakfast'], skill: 1, activeMin: 5, totalMin: 5, prepMin: 5, tags: ['vegetarian', 'budget'],
    ingredients: [{ id: 'whole_wheat_bread', g: 64 }, { id: 'peanut_butter', g: 32 }, { id: 'banana', g: 118 }, { id: 'milk', g: 240 }],
    steps: ['Toast bread, spread with peanut butter.', 'Top with sliced banana. Serve with a glass of milk.'],
  },
  {
    id: 'protein-pancakes', name: 'Banana Oat Protein Pancakes', meals: ['breakfast'], skill: 2, activeMin: 15, totalMin: 20, prepMin: 20, tags: ['vegetarian'],
    ingredients: [{ id: 'oats', g: 40 }, { id: 'banana', g: 100 }, { id: 'eggs', g: 50 }, { id: 'egg_whites', g: 90 }, { id: 'protein_powder', g: 15 }, { id: 'maple_syrup', g: 15 }],
    steps: ['Blend oats, banana, egg, egg whites and protein powder until smooth.', 'Cook ¼-cup pours on a hot nonstick pan, 2 minutes per side.', 'Serve with maple syrup.'],
  },
  {
    id: 'avocado-egg-toast', name: 'Avocado Toast with Eggs', meals: ['breakfast'], skill: 1, activeMin: 10, totalMin: 12, prepMin: 12, tags: ['vegetarian'],
    ingredients: [{ id: 'whole_wheat_bread', g: 64 }, { id: 'avocado', g: 75 }, { id: 'eggs', g: 100 }, { id: 'cherry_tomato', g: 60 }, { id: 'lemon', g: 10 }],
    steps: ['Toast bread; mash avocado with lemon juice, salt and pepper.', 'Fry or poach the eggs.', 'Top toast with avocado, eggs and halved tomatoes.'],
  },
  {
    id: 'egg-muffin-sandwich', name: 'Egg & Turkey English Muffin', meals: ['breakfast'], skill: 1, activeMin: 8, totalMin: 10, prepMin: 10, tags: ['quick'],
    ingredients: [{ id: 'english_muffin', g: 66 }, { id: 'eggs', g: 50 }, { id: 'egg_whites', g: 60 }, { id: 'turkey_deli', g: 40 }, { id: 'cheddar', g: 14 }],
    steps: ['Toast the muffin.', 'Cook egg and whites in a greased mug or ring.', 'Stack egg, turkey and cheese in the muffin.'],
  },

  {
    id: 'cottage-egg-scramble', name: 'Cottage Cheese Egg Scramble & Toast', meals: ['breakfast'], skill: 1, activeMin: 8, totalMin: 10, prepMin: 10, tags: ['vegetarian', 'budget', 'high-protein'],
    ingredients: [{ id: 'eggs', g: 150 }, { id: 'cottage_cheese', g: 100 }, { id: 'spinach', g: 20 }, { id: 'whole_wheat_bread', g: 32 }, { id: 'butter', g: 4 }],
    steps: ['Whisk eggs with cottage cheese, salt and pepper.', 'Melt butter, add spinach, then eggs; stir gently over low heat until just set.', 'Serve with toast.'],
  },
  {
    id: 'protein-oats', name: 'Warm Protein Oatmeal', meals: ['breakfast'], skill: 1, activeMin: 5, totalMin: 8, prepMin: 8, tags: ['vegetarian', 'budget', 'high-protein'],
    ingredients: [{ id: 'oats', g: 60 }, { id: 'milk', g: 240 }, { id: 'protein_powder', g: 25 }, { id: 'banana', g: 60 }, { id: 'peanut_butter', g: 8 }],
    steps: ['Simmer oats in milk 3–4 minutes (or microwave 2 minutes).', 'Off the heat, stir in protein powder.', 'Top with sliced banana and peanut butter.'],
  },

  // ================= Lunch =================
  {
    id: 'chicken-burrito-bowl', name: 'Chicken Burrito Bowl', meals: ['lunch', 'dinner'], skill: 2, activeMin: 20, totalMin: 30, prepMin: 30, tags: ['meal-prep'],
    ingredients: [{ id: 'chicken_breast', g: 140 }, { id: 'white_rice', g: 55 }, { id: 'black_beans', g: 80 }, { id: 'corn_frozen', g: 50 }, { id: 'salsa', g: 50 }, { id: 'avocado', g: 40 }, { id: 'lime', g: 15 }, { id: 'taco_seasoning', g: 4 }],
    steps: ['Cook rice. Season chicken with taco seasoning and cook 6–7 minutes per side; slice.', 'Warm beans and corn.', 'Build bowls: rice, beans, corn, chicken, salsa, avocado, lime.'],
  },
  {
    id: 'turkey-wrap', name: 'Turkey Hummus Wrap', meals: ['lunch'], skill: 1, activeMin: 5, totalMin: 5, prepMin: 5, tags: ['no-cook', 'quick'],
    ingredients: [{ id: 'tortillas', g: 49 }, { id: 'turkey_deli', g: 100 }, { id: 'hummus', g: 30 }, { id: 'spinach', g: 20 }, { id: 'tomato', g: 50 }, { id: 'cucumber', g: 50 }, { id: 'apple', g: 182 }],
    steps: ['Spread hummus on tortilla.', 'Layer turkey, spinach, tomato and cucumber; roll tightly and halve.', 'Serve with an apple.'],
  },
  {
    id: 'greek-chicken-salad', name: 'Greek Chicken Salad', meals: ['lunch', 'dinner'], skill: 1, activeMin: 20, totalMin: 25, prepMin: 25, tags: ['low-carb'],
    ingredients: [{ id: 'chicken_breast', g: 140 }, { id: 'romaine', g: 100 }, { id: 'cucumber', g: 80 }, { id: 'cherry_tomato', g: 80 }, { id: 'red_onion', g: 20 }, { id: 'feta', g: 25 }, { id: 'olive_oil', g: 10 }, { id: 'lemon', g: 20 }, { id: 'whole_wheat_bread', g: 32 }],
    steps: ['Grill or pan-sear seasoned chicken; slice.', 'Chop romaine, cucumber, tomatoes and onion.', 'Toss with olive oil and lemon, top with chicken and feta. Serve with toast or pita.'],
  },
  {
    id: 'tuna-salad-sandwich', name: 'Greek-Yogurt Tuna Sandwich', meals: ['lunch'], skill: 1, activeMin: 8, totalMin: 8, prepMin: 8, tags: ['budget', 'quick'],
    ingredients: [{ id: 'tuna_can', g: 142 }, { id: 'greek_yogurt', g: 40 }, { id: 'whole_wheat_bread', g: 64 }, { id: 'romaine', g: 20 }, { id: 'tomato', g: 40 }, { id: 'carrot', g: 80 }],
    steps: ['Mix drained tuna with yogurt, salt, pepper and a squeeze of lemon if you have it.', 'Build sandwich with lettuce and tomato.', 'Serve with carrot sticks.'],
  },
  {
    id: 'lentil-soup', name: 'Hearty Lentil Vegetable Soup', meals: ['lunch', 'dinner'], skill: 1, activeMin: 15, totalMin: 45, prepMin: 45, tags: ['vegetarian', 'budget', 'meal-prep'],
    ingredients: [{ id: 'lentils', g: 60 }, { id: 'carrot', g: 60 }, { id: 'onion', g: 50 }, { id: 'diced_tomatoes', g: 100 }, { id: 'spinach', g: 30 }, { id: 'chicken_broth', g: 300 }, { id: 'olive_oil', g: 5 }, { id: 'garlic', g: 6 }, { id: 'whole_wheat_bread', g: 32 }],
    steps: ['Sauté onion, carrot and garlic in oil 5 minutes.', 'Add rinsed lentils, tomatoes and broth; simmer 25–30 minutes.', 'Stir in spinach until wilted. Serve with bread.'],
  },
  {
    id: 'chicken-quinoa-bowl', name: 'Mediterranean Quinoa Chicken Bowl', meals: ['lunch', 'dinner'], skill: 1, activeMin: 20, totalMin: 30, prepMin: 30, tags: ['meal-prep'],
    ingredients: [{ id: 'chicken_breast', g: 130 }, { id: 'quinoa', g: 50 }, { id: 'cucumber', g: 60 }, { id: 'cherry_tomato', g: 60 }, { id: 'chickpeas', g: 50 }, { id: 'hummus', g: 30 }, { id: 'feta', g: 15 }, { id: 'lemon', g: 15 }],
    steps: ['Cook quinoa. Season and cook chicken; slice.', 'Chop cucumber and tomatoes.', 'Assemble with chickpeas, hummus and feta; squeeze lemon over.'],
  },
  {
    id: 'chickpea-salad', name: 'Smashed Chickpea Salad Sandwich', meals: ['lunch'], skill: 1, activeMin: 10, totalMin: 10, prepMin: 10, tags: ['vegetarian', 'budget', 'no-cook'],
    ingredients: [{ id: 'chickpeas', g: 130 }, { id: 'greek_yogurt', g: 40 }, { id: 'red_onion', g: 15 }, { id: 'lemon', g: 10 }, { id: 'whole_wheat_bread', g: 64 }, { id: 'spinach', g: 15 }, { id: 'cucumber', g: 80 }],
    steps: ['Mash chickpeas with yogurt, minced onion, lemon, salt and pepper.', 'Pile onto bread with spinach.', 'Serve with cucumber slices.'],
  },
  {
    id: 'turkey-taco-lettuce', name: 'Turkey Taco Plate', meals: ['lunch', 'dinner'], skill: 1, activeMin: 15, totalMin: 20, prepMin: 20, tags: ['quick'],
    ingredients: [{ id: 'ground_turkey', g: 130 }, { id: 'taco_seasoning', g: 6 }, { id: 'corn_tortillas', g: 78 }, { id: 'romaine', g: 40 }, { id: 'tomato', g: 50 }, { id: 'cheddar', g: 15 }, { id: 'salsa', g: 30 }, { id: 'black_beans', g: 60 }],
    steps: ['Brown turkey, add taco seasoning and a splash of water; simmer 3 minutes.', 'Warm tortillas and beans.', 'Fill tortillas with turkey, lettuce, tomato, cheese and salsa; beans on the side.'],
  },
  {
    id: 'pesto-chicken-pasta', name: 'Pesto Chicken Pasta', meals: ['lunch', 'dinner'], skill: 1, activeMin: 15, totalMin: 25, prepMin: 25, tags: [],
    ingredients: [{ id: 'pasta', g: 70 }, { id: 'chicken_breast', g: 110 }, { id: 'pesto', g: 20 }, { id: 'cherry_tomato', g: 70 }, { id: 'spinach', g: 30 }, { id: 'parmesan', g: 8 }],
    steps: ['Boil pasta; reserve a splash of pasta water.', 'Cook diced chicken until done, add tomatoes and spinach.', 'Toss everything with pesto and pasta water; top with parmesan.'],
  },

  {
    id: 'tuna-rice-bowl', name: 'Spicy Tuna Rice Bowl', meals: ['lunch'], skill: 1, activeMin: 10, totalMin: 25, prepMin: 25, tags: ['budget', 'high-protein'],
    ingredients: [{ id: 'tuna_can', g: 142 }, { id: 'white_rice', g: 55 }, { id: 'greek_yogurt', g: 30 }, { id: 'cucumber', g: 80 }, { id: 'carrot', g: 40 }, { id: 'soy_sauce', g: 8 }, { id: 'avocado', g: 30 }],
    steps: ['Cook rice.', 'Mix tuna with yogurt, soy and hot sauce to taste.', 'Top rice with tuna, sliced cucumber, shredded carrot and avocado.'],
  },
  {
    id: 'chicken-thigh-rice', name: 'Garlic Chicken Thighs, Rice & Green Beans', meals: ['lunch', 'dinner'], skill: 2, activeMin: 20, totalMin: 30, prepMin: 30, tags: ['budget', 'meal-prep', 'high-protein'],
    ingredients: [{ id: 'chicken_thigh', g: 160 }, { id: 'white_rice', g: 60 }, { id: 'green_beans', g: 120 }, { id: 'garlic', g: 6 }, { id: 'soy_sauce', g: 8 }],
    steps: ['Cook rice.', 'Season thighs and sear 5–6 minutes per side; add garlic and soy for the last minute.', 'Steam or sauté green beans. Slice chicken over rice.'],
  },
  {
    id: 'egg-fried-rice', name: 'Chicken & Egg Fried Rice', meals: ['lunch', 'dinner'], skill: 2, activeMin: 15, totalMin: 25, prepMin: 25, tags: ['budget', 'quick'],
    ingredients: [{ id: 'white_rice', g: 60 }, { id: 'eggs', g: 100 }, { id: 'chicken_breast', g: 90 }, { id: 'frozen_veg', g: 120 }, { id: 'soy_sauce', g: 12 }, { id: 'olive_oil', g: 6 }],
    steps: ['Use day-old rice if you can (or cook and chill it).', 'Stir-fry diced chicken in oil 5 minutes, push aside and scramble the eggs.', 'Add vegetables and rice, fry 4 minutes, season with soy.'],
  },

  // ================= Dinner =================
  {
    id: 'salmon-sweet-potato', name: 'Lemon Garlic Salmon, Sweet Potato & Asparagus', meals: ['dinner'], skill: 1, activeMin: 10, totalMin: 35, prepMin: 35, tags: ['sheet-pan'],
    ingredients: [{ id: 'salmon', g: 140 }, { id: 'sweet_potato', g: 200 }, { id: 'asparagus', g: 120 }, { id: 'olive_oil', g: 7 }, { id: 'lemon', g: 20 }, { id: 'garlic', g: 6 }],
    steps: ['Heat oven to 425°F. Cube sweet potato, toss with half the oil; roast 15 minutes.', 'Add salmon and asparagus to the pan, drizzle with remaining oil, garlic and lemon.', 'Roast 12 minutes more until salmon flakes.'],
  },
  {
    id: 'chicken-stir-fry', name: 'Teriyaki Chicken Stir-Fry', meals: ['dinner', 'lunch'], skill: 2, activeMin: 15, totalMin: 25, prepMin: 25, tags: ['quick'],
    ingredients: [{ id: 'chicken_breast', g: 140 }, { id: 'frozen_veg', g: 150 }, { id: 'white_rice', g: 60 }, { id: 'teriyaki', g: 30 }, { id: 'olive_oil', g: 5 }, { id: 'garlic', g: 6 }],
    steps: ['Cook rice.', 'Stir-fry sliced chicken in oil 5 minutes; add garlic and vegetables, cook 4 minutes.', 'Add teriyaki, toss and serve over rice.'],
  },
  {
    id: 'turkey-meatballs-marinara', name: 'Turkey Meatballs & Marinara Pasta', meals: ['dinner'], skill: 2, activeMin: 20, totalMin: 40, prepMin: 40, tags: ['meal-prep'],
    ingredients: [{ id: 'ground_turkey', g: 140 }, { id: 'pasta', g: 65 }, { id: 'marinara', g: 120 }, { id: 'eggs', g: 15 }, { id: 'parmesan', g: 10 }, { id: 'garlic', g: 3 }, { id: 'broccoli', g: 100 }],
    steps: ['Mix turkey, egg, parmesan, garlic, salt and pepper; roll into 1½" balls.', 'Bake at 400°F for 18 minutes, then simmer in marinara 5 minutes.', 'Serve over pasta with steamed broccoli.'],
  },
  {
    id: 'steak-potatoes', name: 'Sirloin, Roasted Potatoes & Green Beans', meals: ['dinner'], skill: 2, activeMin: 15, totalMin: 40, prepMin: 40, tags: [],
    ingredients: [{ id: 'sirloin', g: 150 }, { id: 'potato', g: 220 }, { id: 'green_beans', g: 120 }, { id: 'olive_oil', g: 8 }, { id: 'butter', g: 5 }, { id: 'garlic', g: 6 }],
    steps: ['Roast cubed potatoes with oil at 425°F for 30 minutes.', 'Sear steak 4 minutes per side, baste with butter and garlic; rest 5 minutes.', 'Sauté or steam green beans. Slice steak and serve.'],
  },
  {
    id: 'shrimp-tacos', name: 'Chili-Lime Shrimp Tacos', meals: ['dinner'], skill: 1, activeMin: 15, totalMin: 20, prepMin: 20, tags: ['quick'],
    ingredients: [{ id: 'shrimp', g: 150 }, { id: 'corn_tortillas', g: 78 }, { id: 'avocado', g: 50 }, { id: 'romaine', g: 40 }, { id: 'lime', g: 20 }, { id: 'cilantro', g: 5 }, { id: 'taco_seasoning', g: 4 }, { id: 'olive_oil', g: 5 }, { id: 'black_beans', g: 60 }],
    steps: ['Toss shrimp with seasoning and oil; cook 2 minutes per side.', 'Warm tortillas.', 'Fill with shredded lettuce, shrimp, avocado, cilantro and lime. Beans on the side.'],
  },
  {
    id: 'pork-tenderloin', name: 'Honey-Garlic Pork Tenderloin with Rice & Broccoli', meals: ['dinner'], skill: 2, activeMin: 20, totalMin: 45, prepMin: 45, tags: [],
    ingredients: [{ id: 'pork_tenderloin', g: 150 }, { id: 'brown_rice', g: 55 }, { id: 'broccoli', g: 130 }, { id: 'honey', g: 10 }, { id: 'soy_sauce', g: 10 }, { id: 'garlic', g: 6 }, { id: 'olive_oil', g: 5 }],
    steps: ['Cook rice. Whisk honey, soy and garlic.', 'Sear pork on all sides, brush with glaze, roast at 400°F to 145°F inside (~18 min). Rest 5 minutes.', 'Steam broccoli; slice pork and serve.'],
  },
  {
    id: 'chicken-curry', name: 'Coconut Red Curry Chicken', meals: ['dinner'], skill: 2, activeMin: 15, totalMin: 30, prepMin: 30, tags: [],
    ingredients: [{ id: 'chicken_thigh', g: 130 }, { id: 'coconut_milk', g: 100 }, { id: 'curry_paste', g: 15 }, { id: 'bell_pepper', g: 80 }, { id: 'onion', g: 50 }, { id: 'spinach', g: 30 }, { id: 'white_rice', g: 55 }, { id: 'lime', g: 10 }],
    steps: ['Cook rice. Sauté onion and pepper 4 minutes, stir in curry paste 1 minute.', 'Add chicken pieces and coconut milk; simmer 12 minutes.', 'Stir in spinach and lime juice. Serve over rice.'],
  },
  {
    id: 'beef-chili', name: 'Lean Beef & Bean Chili', meals: ['dinner', 'lunch'], skill: 1, activeMin: 15, totalMin: 40, prepMin: 40, tags: ['meal-prep', 'freezer'],
    ingredients: [{ id: 'ground_beef', g: 110 }, { id: 'black_beans', g: 90 }, { id: 'diced_tomatoes', g: 150 }, { id: 'onion', g: 50 }, { id: 'bell_pepper', g: 50 }, { id: 'taco_seasoning', g: 6 }, { id: 'cheddar', g: 15 }, { id: 'garlic', g: 3 }],
    steps: ['Brown beef with onion, pepper and garlic.', 'Add beans, tomatoes, seasoning and ½ cup water; simmer 25 minutes.', 'Top with cheddar.'],
  },
  {
    id: 'tofu-stir-fry', name: 'Crispy Tofu & Veggie Stir-Fry', meals: ['dinner', 'lunch'], skill: 2, activeMin: 20, totalMin: 45, prepMin: 45, tags: ['vegetarian'],
    ingredients: [{ id: 'tofu', g: 180 }, { id: 'frozen_veg', g: 150 }, { id: 'brown_rice', g: 55 }, { id: 'soy_sauce', g: 15 }, { id: 'honey', g: 6 }, { id: 'olive_oil', g: 8 }, { id: 'garlic', g: 6 }],
    steps: ['Press and cube tofu; pan-fry in oil until golden, 8 minutes.', 'Add vegetables and garlic, cook 4 minutes.', 'Toss with soy and honey; serve over rice.'],
  },
  {
    id: 'tilapia-rice', name: 'Cajun Tilapia, Rice & Zucchini', meals: ['dinner'], skill: 2, activeMin: 15, totalMin: 25, prepMin: 25, tags: ['budget'],
    ingredients: [{ id: 'tilapia', g: 170 }, { id: 'white_rice', g: 60 }, { id: 'zucchini', g: 150 }, { id: 'olive_oil', g: 8 }, { id: 'lemon', g: 15 }, { id: 'butter', g: 5 }],
    steps: ['Cook rice. Season tilapia with Cajun spice (or paprika, garlic, salt).', 'Pan-sear fish in oil 3 minutes per side; finish with butter and lemon.', 'Sauté sliced zucchini 4 minutes.'],
  },
  {
    id: 'sheet-pan-chicken', name: 'Sheet-Pan Chicken Thighs & Veggies', meals: ['dinner'], skill: 1, activeMin: 10, totalMin: 45, prepMin: 45, tags: ['sheet-pan', 'budget'],
    ingredients: [{ id: 'chicken_thigh', g: 150 }, { id: 'potato', g: 180 }, { id: 'broccoli', g: 100 }, { id: 'carrot', g: 60 }, { id: 'olive_oil', g: 8 }, { id: 'garlic', g: 6 }],
    steps: ['Heat oven to 425°F. Toss potatoes and carrots with half the oil; roast 15 minutes.', 'Add seasoned thighs and broccoli with remaining oil and garlic.', 'Roast 20 minutes more until chicken reaches 175°F.'],
  },
  {
    id: 'stuffed-peppers', name: 'Turkey & Rice Stuffed Peppers', meals: ['dinner'], skill: 2, activeMin: 25, totalMin: 60, prepMin: 60, tags: ['meal-prep'],
    ingredients: [{ id: 'bell_pepper', g: 240 }, { id: 'ground_turkey', g: 120 }, { id: 'white_rice', g: 35 }, { id: 'marinara', g: 80 }, { id: 'mozzarella', g: 25 }, { id: 'onion', g: 40 }],
    steps: ['Cook rice. Brown turkey and onion; stir in rice and half the marinara.', 'Halve and seed peppers, fill, top with remaining sauce and cheese.', 'Bake covered at 375°F for 25 minutes, uncovered 10 more.'],
  },
  {
    id: 'shrimp-pasta', name: 'Garlic Shrimp & Mushroom Pasta', meals: ['dinner'], skill: 1, activeMin: 15, totalMin: 20, prepMin: 20, tags: ['quick'],
    ingredients: [{ id: 'shrimp', g: 130 }, { id: 'pasta', g: 70 }, { id: 'mushrooms', g: 80 }, { id: 'spinach', g: 30 }, { id: 'olive_oil', g: 8 }, { id: 'garlic', g: 9 }, { id: 'parmesan', g: 10 }, { id: 'lemon', g: 10 }],
    steps: ['Boil pasta.', 'Sauté mushrooms in oil 4 minutes; add garlic and shrimp, cook 3 minutes.', 'Toss with pasta, spinach, lemon and parmesan.'],
  },

  // ================= Snacks =================
  {
    id: 'cottage-cheese-fruit', name: 'Cottage Cheese & Berries', meals: ['snack'], skill: 1, activeMin: 2, totalMin: 2, prepMin: 2, tags: ['no-cook', 'vegetarian'],
    ingredients: [{ id: 'cottage_cheese', g: 170 }, { id: 'berries', g: 75 }],
    steps: ['Top cottage cheese with berries.'],
  },
  {
    id: 'apple-pb', name: 'Apple & Peanut Butter', meals: ['snack'], skill: 1, activeMin: 2, totalMin: 2, prepMin: 2, tags: ['no-cook', 'vegetarian', 'budget'],
    ingredients: [{ id: 'apple', g: 182 }, { id: 'peanut_butter', g: 24 }],
    steps: ['Slice apple and dip in peanut butter.'],
  },
  {
    id: 'protein-shake', name: 'Berry Protein Shake', meals: ['snack'], skill: 1, activeMin: 3, totalMin: 3, prepMin: 3, tags: ['quick'],
    ingredients: [{ id: 'protein_powder', g: 30 }, { id: 'almond_milk', g: 240 }, { id: 'banana', g: 60 }, { id: 'berries', g: 50 }],
    steps: ['Blend everything with a handful of ice.'],
  },
  {
    id: 'hummus-veggies', name: 'Hummus & Veggie Sticks', meals: ['snack'], skill: 1, activeMin: 5, totalMin: 5, prepMin: 5, tags: ['no-cook', 'vegetarian'],
    ingredients: [{ id: 'hummus', g: 60 }, { id: 'carrot', g: 80 }, { id: 'cucumber', g: 80 }, { id: 'bell_pepper', g: 60 }],
    steps: ['Cut vegetables into sticks and serve with hummus.'],
  },
  {
    id: 'hard-boiled-eggs', name: 'Hard-Boiled Eggs & Almonds', meals: ['snack'], skill: 1, activeMin: 3, totalMin: 20, prepMin: 20, tags: ['make-ahead', 'low-carb'],
    ingredients: [{ id: 'eggs', g: 100 }, { id: 'almonds', g: 15 }],
    steps: ['Boil eggs 10 minutes, cool in ice water. Keep a batch in the fridge.', 'Serve with almonds.'],
  },
  {
    id: 'rice-cake-pb', name: 'Rice Cakes, Yogurt & Dark Chocolate', meals: ['snack'], skill: 1, activeMin: 3, totalMin: 3, prepMin: 3, tags: ['vegetarian'],
    ingredients: [{ id: 'rice_cakes', g: 18 }, { id: 'greek_yogurt', g: 150 }, { id: 'dark_chocolate', g: 10 }, { id: 'honey', g: 5 }],
    steps: ['Mix honey into yogurt and spread on rice cakes.', 'Shave chocolate over the top.'],
  },
];

/** The whole library: the original 41, then the chef team's 60 (lib/chefs, each with a chef and cuisine). */
export const RECIPES = [...BASE, ...GRILL, ...MEDITERRANEAN, ...LATIN, ...ASIAN, ...PLANT, ...PREP];

// Vegetarian and vegan tags follow from the ingredients' food groups, so no recipe misses one by hand.
const MEAT = ['red_meat', 'poultry', 'pork', 'fish', 'shellfish'];
const ANIMAL = [...MEAT, 'eggs', 'dairy', 'animal_fat'];
for (const r of RECIPES) {
  const groups = r.ingredients.flatMap((l) => INGREDIENTS[l.id]?.groups || []);
  const add = (t) => { if (!r.tags.includes(t)) r.tags.push(t); };
  if (!groups.some((g) => MEAT.includes(g))) add('vegetarian');
  if (!groups.some((g) => ANIMAL.includes(g)) && !r.ingredients.some((l) => l.id === 'honey')) add('vegan');
}

// The chef team: each chef's style module (principles, how their dishes fit a week, a tip per recipe, swaps).
// Their recipes are in lib/recipes.js (each recipe carries `chef` and `cuisine`).
import { CHEF as grill } from './grill.js';
import { CHEF as mediterranean } from './mediterranean.js';
import { CHEF as latin } from './latin.js';
import { CHEF as asian } from './asian.js';
import { CHEF as plant } from './plant.js';
import { CHEF as prep } from './prep.js';

export const CHEF_LIST = [grill, mediterranean, latin, asian, plant, prep];
export const CHEFS = Object.fromEntries(CHEF_LIST.map((c) => [c.id, c]));

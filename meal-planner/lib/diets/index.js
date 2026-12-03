// The diets a member can pick (settings and the Build my week pop-up). Each file was researched and written by a
// specialist on the nutrition team: see docs/team/BRIEF.md for the shape and lib/planner.js (dietAllows) for how
// the planner reads it.
import { DIET as carnivore } from './carnivore.js';
import { DIET as keto } from './keto.js';
import { DIET as paleo } from './paleo.js';
import { DIET as mediterranean } from './mediterranean.js';
import { DIET as vegan } from './vegan.js';
import { DIET as highProtein } from './high-protein.js';

export const DIET_LIST = [mediterranean, highProtein, keto, paleo, vegan, carnivore];
export const DIETS = Object.fromEntries(DIET_LIST.map((d) => [d.id, d]));

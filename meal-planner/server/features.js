// Feature switches for the owner dashboard's Experimental tab. Each new feature can be Off, on for the owner only
// ("Just me", to try it in the real app before anyone else sees it), or on for Everyone. Saved in the settings table.
import { flags } from './db.js';

export const FEATURES = {
  sphere: { label: 'Sphere mascot', about: 'The bouncing sphere in the account button. Off shows the plain letter button.', try: '/' },
  chains: { label: 'More stores', about: 'Costco, Harris Teeter, Aldi and Food Lion: pricing, and the "Shop at" routes for pickup and delivery.', try: '/#groceries' },
  fill: { label: 'Fill my cart', about: 'The bookmark that adds the whole list to a Food Lion, Aldi or Costco Same-Day cart. Needs More stores.', try: '/#groceries' },
  camera: { label: 'Camera', about: 'Scan a barcode to add an ingredient with its price and store, log a meal from a photo, and get menu picks when eating out. Photos are read by the local AI on this Mac.', try: '/pass' },
  ears: { label: 'Recipe Ears', about: 'One click in Chrome on a playing TikTok: the sound is heard quietly and the words are read by Whisper on this Mac, then made into a recipe credited to the TikTok. Nothing is downloaded. Personal use only.', try: '/#import' },
  shortcut: { label: 'iPhone shortcut', about: 'Share a TikTok to the Meal Planner shortcut after tapping TikTok’s Save video: the saved video comes here and the recipe is read from it. Nothing is downloaded from TikTok.', try: '/#account' },
  tables: { label: 'Shared Tables', about: 'Link family or friends to one plan and recipe book, with view-only accounts for kids.', try: '/#account' },
};
export const MODES = ['off', 'owner', 'all'];
const DEFAULT = 'owner'; // new features start with the owner only

export const mode = (name) => { const v = flags.get(name); return MODES.includes(v) ? v : DEFAULT; };
export const on = (name, user) => { const m = mode(name); return m === 'all' || (m === 'owner' && !!user?.is_admin); };
export const forUser = (user) => Object.fromEntries(Object.keys(FEATURES).map((k) => [k, on(k, user)]));
export const list = () => Object.entries(FEATURES).map(([id, f]) => ({ id, ...f, mode: mode(id) }));
export function set(name, m) {
  if (!Object.hasOwn(FEATURES, name) || !MODES.includes(m)) return false;
  flags.set(name, m);
  return true;
}

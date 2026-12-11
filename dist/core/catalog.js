// The stratagem catalogue: every entry from the data files, in category order,
// with the few fields the data leaves implicit filled in.
import { support } from '../data/data-support.js';
import { orbitals, eagles, buzzards } from '../data/data-offense.js';
import { backpacks, defense, vehicles } from '../data/data-equipment.js';
import { missions } from '../data/data-mission.js';
export { categories, categoryOf } from './stratagem-categories.js';
export { apBands, apBandOf } from './ap-bands.js';

export const CHECKED_AT = '2026-09-16';

// A stratagem one carries and fires or sets off: a support weapon or a utility item.
export const isCarried = item => item?.category === 'support' || item?.category === 'belt';

const wiki = title => `https://helldivers.wiki.gg/wiki/${title.replaceAll(' ', '_')}`;
const groups = { support, orbital: orbitals, eagle: eagles, buzzard: buzzards, defense, backpack: backpacks, vehicle: vehicles, mission: missions };

export const stratagems = Object.entries(groups).flatMap(([category, items]) => items.map(item => ({
  category: item.belt ? 'belt' : category,
  direct: null, splash: null, ap: null, range: null, radius: null,
  // A stratagem with no wiki page yet (gameOnly) links to none.
  source: item.gameOnly ? null : wiki(item.en),
  ...item,
})));
export const stratagemById = new Map(stratagems.map(item => [item.id, item]));

// Weapons with switchable ammunition or armaments list each mode's numbers in
// `variants`; a variant replaces every per-shot stat so nothing leaks between modes.
const VARIANT_STATS = ['direct', 'directText', 'directNoteShort', 'durable', 'durableText', 'splash', 'splashText', 'splashNoteShort', 'ap', 'apNoteShort', 'splashAp', 'radius', 'innerRadius', 'unit', 'extraStats'];
export const withVariant = (item, variant) => variant
  ? { ...item, ...Object.fromEntries(VARIANT_STATS.map(key => [key, variant[key] ?? (key === 'radius' || key === 'innerRadius' ? null : undefined)])) }
  : item;
export const variantOf = (item, id) => item.variants?.find(variant => variant.id === id) || item.variants?.[0] || null;

// Per-view English dictionary loader for the English edition (lang === 'en').
// Loads only the dictionary slices and data names needed for the active screen,
// avoiding downloading every tab's data files before the first screen renders.
// Every dynamic import uses a literal relative path so scripts/version-assets.mjs
// assigns content-hash cache keys to every slice.
import { addEnglish } from '../core/i18n.js';
import {
  pairsOf, fromWarbonds, fromArmor, fromBoosters, fromObjectives, fromPlanets,
  fromEnemyPages, fromSuperstore, fromAttachments, fromShipModules, fromEnemyWeapons, fromVehicles,
} from './en-extract.js';

// Rank = the slice's place in en.js's override order (a higher rank wins, the later pair wins within a rank).
// Official names come first in en.js, in the order listed here; the editorial area files override all of them.
// addEnglish keeps the highest rank per Korean text, so the English is the same whichever screens were opened first.
const NAME_ORDER = ['warbond-tiles', 'attachments', 'stratagems', 'personal', 'factions', 'warbonds', 'armor', 'ship-modules',
  'boosters', 'objectives', 'planets', 'enemy-pages', 'superstore', 'ship-upgrades', 'enemy-weapons', 'vehicles'];
const AREA_ORDER = ['stratagems', 'enemies', 'gear', 'demolition', 'factions', 'warbonds', 'armor'];
const nameRank = name => NAME_ORDER.indexOf(name);
const areaRank = name => NAME_ORDER.length + AREA_ORDER.indexOf(name);

const done = new Map();
const loadSlice = (key, loader) => {
  if (!done.has(key)) done.set(key, loader().catch(err => { done.delete(key); throw err; }));
  return done.get(key);
};

const addArea = async (mod, name) => addEnglish(Object.entries((await mod).default), areaRank(name));
const addPairs = (pairs, name) => addEnglish(pairs, nameRank(name));

const SLICES = {
  // Static dictionary files (higher ranks than official names).
  'area:warbonds': () => addArea(import('./en/warbonds.js'), 'warbonds'),
  'area:stratagems': () => addArea(import('./en/stratagems.js'), 'stratagems'),
  'area:enemies': () => addArea(import('./en/enemies.js'), 'enemies'),
  'area:gear': () => addArea(import('./en/gear.js'), 'gear'),
  'area:demolition': () => addArea(import('./en/demolition.js'), 'demolition'),
  'area:factions': () => addArea(import('./en/factions.js'), 'factions'),
  'area:armor': () => addArea(import('./en/armor.js'), 'armor'),
  // Data-derived official names (only loaded alongside views that already need those files).
  'names:warbonds': async () => addPairs(pairsOf((await import('../data/warbond-list.js')).warbonds), 'warbonds'),
  'names:warbond-tiles': async () => {
    // Tile names are listed before every other official name in en.js, so a shared name keeps the warbond's meaning.
    const { warbonds } = await import('../data/warbonds.js');
    const pairs = fromWarbonds(warbonds);
    const tiles = pairs.length - pairsOf(warbonds).length;
    addPairs(pairs.slice(0, tiles), 'warbond-tiles');
  },
  'names:superstore': async () => addPairs(fromSuperstore((await import('../data/superstore.js')).superstorePages), 'superstore'),
  'names:stratagems': async () => addPairs(pairsOf((await import('../core/catalog.js')).stratagems), 'stratagems'),
  'names:weapon-list': async () => addPairs(pairsOf((await import('../data/weapon-list.js')).weaponList), 'personal'),
  // Keep the original dictionary priorities without fetching both large catalogs.
  'names:armory': async () => {
    const { stratagemNames, storeNames } = await import('../data/armory-names.js');
    addPairs(stratagemNames, 'stratagems');
    addPairs(storeNames, 'superstore');
  },
  'names:personal': async () => addPairs(pairsOf((await import('../data/personal-weapons.js')).personalWeapons), 'personal'),
  'names:armor': async () => { const m = await import('../data/armor.js'); addPairs(fromArmor(m.armors, m.armorPassives), 'armor'); },
  'names:attachments': async () => addPairs(fromAttachments((await import('../data/weapon-attachments.js')).attachmentParts), 'attachments'),
  'names:ship-modules': async () => addPairs(pairsOf((await import('../data/ship-modules.js')).shipModules), 'ship-modules'),
  'names:ship-upgrades': async () => addPairs(fromShipModules((await import('../data/ship-module-upgrades.js')).shipModuleSections), 'ship-upgrades'),
  'names:boosters': async () => addPairs(fromBoosters((await import('../data/boosters.js')).boosters), 'boosters'),
  'names:objectives': async () => addPairs(fromObjectives((await import('../data/structure-objectives.js')).structureObjectives), 'objectives'),
  'names:planets': async () => addPairs(fromPlanets(await import('../data/planets.js')), 'planets'),
  'names:factions': async () => addPairs(pairsOf((await import('../data/faction-data.js')).factionGuides), 'factions'),
  'names:enemy-pages': async () => { const m = await import('../data/enemy-pages.js'); addPairs(fromEnemyPages(m.enemyPages, m.difficultyNames), 'enemy-pages'); },
  'names:enemy-weapons': async () => addPairs(fromEnemyWeapons((await import('../data/enemy-weapons.js')).enemyWeapons), 'enemy-weapons'),
  'names:vehicles': async () => addPairs(fromVehicles((await import('../data/vehicle-durability.js')).vehicleDurability), 'vehicles'),
};

const VIEW_SLICES = {
  warbonds: { areas: ['area:warbonds'], names: ['names:warbonds'] },
  // Linked rewards show their own bilingual names. Opening one loads its view's dictionary.
  'warbond-sheet': { areas: ['area:warbonds'], names: ['names:warbonds', 'names:warbond-tiles'] },
  superstore: { areas: ['area:warbonds'], names: ['names:superstore', 'names:warbonds', 'names:weapon-list'] },
  // Arsenal shows each stratagem's variant names (area:enemies) and the planet effects on it (names:planets).
  arsenal: { areas: ['area:stratagems', 'area:warbonds', 'area:demolition', 'area:enemies', 'area:gear', 'area:factions'], names: ['names:armory', 'names:ship-modules', 'names:ship-upgrades', 'names:vehicles', 'names:warbonds', 'names:planets'] },
  // Weapon firing-mode names such as 'Standard Fire' live in area:enemies.
  gear: { areas: ['area:gear', 'area:warbonds', 'area:stratagems', 'area:enemies'], names: ['names:personal', 'names:attachments', 'names:warbonds', 'names:armory'] },
  'gear-armor': { areas: ['area:armor', 'area:warbonds'], names: ['names:armor', 'names:warbonds'] },
  'gear-boosters': { areas: ['area:warbonds'], names: ['names:boosters', 'names:warbonds'] },
  // area:demolition: structure names for the demolition block.
  'gear-loadout': { areas: ['area:enemies', 'area:gear', 'area:stratagems', 'area:factions', 'area:demolition'], names: ['names:stratagems', 'names:personal', 'names:factions'] },
  enemy: { areas: ['area:enemies', 'area:gear', 'area:stratagems', 'area:factions'], names: ['names:stratagems', 'names:personal', 'names:factions', 'names:enemy-pages'] },
  'enemy-extra': { areas: ['area:enemies'], names: ['names:enemy-weapons'] },
  demolition: { areas: ['area:demolition', 'area:stratagems', 'area:gear', 'area:enemies'], names: ['names:stratagems', 'names:personal', 'names:objectives'] },
  // The legend carries both languages for the objectives on the maps.
  outposts: { areas: [], names: [] },
  factions: { areas: ['area:factions', 'area:enemies', 'area:stratagems', 'area:gear'], names: ['names:stratagems', 'names:weapon-list', 'names:factions'] },
  planets: { areas: [], names: ['names:planets'] },
};

export async function loadEnglishFor(view) {
  const plan = VIEW_SLICES[view];
  if (!plan) return loadAllEnglish();
  // Ranks (not load order) decide which translation wins, so these can load in any order.
  await Promise.all([...plan.areas, ...plan.names].map(key => loadSlice(key, SLICES[key])));
}

export async function loadAllEnglish() {
  await Promise.all(Object.keys(SLICES).map(key => loadSlice(key, SLICES[key])));
}

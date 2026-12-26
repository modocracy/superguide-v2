// Only fields used by dist/ui/palette.js, including display translations and resolved image paths.
// Opening search on a phone should not load the full data or dictionaries from other tabs.
// Written by scripts/build-search-data.mjs; scripts/test-search-data.mjs checks it is up to date.
import { personalWeapons } from '../dist/data/personal-weapons.js';
import { weaponImages } from '../dist/data/weapon-images.js';
import { warbonds, warbondTiers } from '../dist/data/warbonds.js';
import { warbondItemImages } from '../dist/data/warbond-item-images.js';
import { warbondSources } from '../dist/data/warbond-sources.js';
import { outposts } from '../dist/data/outposts.js';
import { armors, armorPassives, armorWeights } from '../dist/data/armor.js';
import { armorImages } from '../dist/data/armor-images.js';
import { superstorePages } from '../dist/data/superstore.js';
import { enemies } from '../dist/data/combat-data.js';
import { structures } from '../dist/data/structures.js';
import { factionGuides, factionSides } from '../dist/data/faction-data.js';
import { pickerEnemyImages, pickerStructureImages } from '../dist/data/selector-images.js';
import { enemyPages } from '../dist/data/enemy-pages.js';
import { stratagems } from '../dist/core/catalog.js';
import { stratagemIcons } from '../dist/data/stratagem-icons.js';
import { boosters } from '../dist/data/boosters.js';
import { shipModuleSections } from '../dist/data/ship-module-upgrades.js';
import * as planets from '../dist/data/planets.js';
import { biomeImages } from '../dist/data/biome-images.js';
import { hazardImages } from '../dist/data/hazard-images.js';
import { english } from '../dist/i18n/en.js';

// Each warbond or superstore tile with its board cell (<page>-<n>, the n-th tile of that page), as the boards mark it.
const tiles = (pages, keep) => pages.flatMap(page => page.items.map((item, i) => [item, `${page.number}-${i + 1}`]).filter(([item]) => keep(item)));

export function searchDataSource() {
  // Keep both the searchable English name and any dictionary override used for display (e.g. 증원).
  const named = ({ name, en }) => ({ name, en: en ?? english[name], labelEn: en && en !== english[name] ? english[name] : undefined });
  const planetLists = ['conditions', 'gloomLevels', 'specialEffects', 'operationModifiers', 'eventEffects', 'eventKinds', 'hazards', 'statusEffects', 'biomes'];
  const sectors = new Map(planets.biomes.flatMap(b => b.planets.map(p => [p.sectorEn, p.sector])));
  const data = {
    stratagems: stratagems.map(s => ({ id: s.id, ...named(s), bond: warbondSources[`arsenal/${s.id}`]?.id, category: s.category, aliases: s.aliases, code: s.code, summary: s.summary,
      tags: s.tags, variants: s.variants?.map(({ name }) => ({ name })), image: stratagemIcons[s.id]?.src })),
    boosters: boosters.map(b => ({ id: b.id, ...named(b), bond: b.warbondId, description: b.description, descriptionEn: b.descriptionEn, detail: b.detail, image: b.icon.src })),
    shipModuleSections: shipModuleSections.map(s => ({ name: s.name, en: s.en, image: s.icon?.src,
      modules: s.modules.map(({ id, name, en, tier, effect, effectEn }) => ({ id, name, en, tier, effect, effectEn })) })),
    outposts: outposts.map(({ id, tier, n, side, thumb }) => ({ id, tier, n, side, image: thumb[0] })),
    sectors: [...sectors].map(([en, name]) => ({ name, en })),
    planetData: Object.fromEntries(planetLists.map(key => [key, planets[key].map(p => ({
      id: p.id, ...named(p), description: p.description, descriptionEn: p.descriptionEn, detail: p.detail,
      image: p.icon?.src ?? hazardImages[p.id]?.src ?? biomeImages[p.id]?.src, planets: p.planets?.map(({ name, en }) => ({ name, en })),
    }))])),
    enemies: enemies.map(e => ({ id: e.id, ...named(e), faction: e.faction, factionEn: english[e.faction], image: pickerEnemyImages[e.id]?.src })),
    structures: structures.map(s => ({ id: s.id, ...named(s), faction: s.faction, factionEn: english[s.faction], tip: s.tip, tipEn: english[s.tip], image: pickerStructureImages[s.id]?.src })),
    factionGuides: factionGuides.map(g => ({ id: g.id, side: g.side, name: g.name, en: g.en || english[g.name], intro: g.intro, introEn: english[g.intro] })),
    factionSides: factionSides.map(s => ({ id: s.id, ...named(s), icon: s.icon })),
    gear: personalWeapons.map(w => ({ id: w.id, name: w.name, en: w.en, code: w.code, aliases: w.aliases, bond: warbondSources[`gear/${w.id}`]?.id, category: w.category, image: weaponImages[w.id]?.src })),
    passives: armorPassives.map(p => ({ id: p.id, ...named(p), effects: p.effects.map(e => ({ name: e.name, en: e.en })), image: armorImages[p.icon]?.src })),
    armor: armors.map(a => ({ id: a.id, ...named(a), code: a.code, bond: a.source.warbondId, passive: a.passive, weight: a.weight, image: armorImages[a.image]?.src })),
    weights: armorWeights.map(w => ({ id: w.id, ...named(w) })),
    tiers: warbondTiers.map(t => ({ id: t.id, ...named(t) })),
    warbonds: warbonds.map(b => ({ id: b.id, ...named(b), tier: b.tier, date: b.date })),
    warbondItems: warbonds.flatMap(bond => tiles(bond.pages, item => !item.ref && item.kind !== 'super-credits')
      .map(([item, cell]) => ({ bond: bond.id, cell, ko: item.ko, name: item.name, kind: item.kind, image: warbondItemImages[item.image]?.src }))),
    storeItems: tiles(superstorePages, item => !item.ref && item.kind !== 'weapon')
      .map(([item, cell]) => ({ cell, ko: item.ko, base: item.base, name: item.name, kind: item.kind, cost: item.cost, image: warbondItemImages[item.image]?.src })),
  };
  return '// Generated by scripts/build-search-data.mjs. Do not edit.\n'
    + '// The global search\'s fields only (dist/ui/palette.js), picture paths resolved.\n'
    + `export const searchData = ${JSON.stringify(data)};\n`;
}

// The text the search looks through only when the names find nothing (user request 2026-12-08: '즉사' found nothing):
// a stratagem's usage and warnings, an enemy's notes, part tips and behavior, structure tactics and weapon tips.
// Each language loads one file only on the first miss.
export function searchMoreSource(lang = 'ko') {
  // English searches include the original text too, interleaved in the same order as the full dictionary.
  const lines = list => lang === 'en' ? list.filter(Boolean).flatMap(text => [text, english[text] ?? text]) : list.filter(Boolean);
  const page = id => ['spawning', 'behavior', 'tactics', 'tips'].flatMap(key => enemyPages[id]?.[key] ?? []);
  const data = {
    stratagems: Object.fromEntries(stratagems.map(s => [s.id, lines([s.usage, s.warning, s.notes])])),
    enemies: Object.fromEntries(enemies.map(e => [e.id, lines([e.note, ...(e.parts || []).flatMap(p => [p.tip, p.note]), ...page(e.id)])])),
    structures: Object.fromEntries(structures.map(s => [s.id, lines([s.note, ...(s.tactics || []), ...(s.tips || [])])])),
    gear: Object.fromEntries(personalWeapons.filter(w => w.playerNotes?.length).map(w => [w.id, lines(w.playerNotes)])),
  };
  return '// Generated by scripts/build-search-data.mjs. Do not edit.' + '\n'
    + '// The text the global search looks through when no name matches (dist/ui/palette.js).' + '\n'
    + `export const searchMore = ${JSON.stringify(data)};\n`;
}

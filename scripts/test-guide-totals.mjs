// Count what is available to readers, including preview warbonds and excluding
// any hidden stratagems. Keep the seven README rows in sync with the guide.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stratagems } from '../dist/core/catalog.js';
import { shipModuleSections } from '../dist/data/ship-module-upgrades.js';
import { warbonds } from '../dist/data/warbonds.js';
import { superstorePages } from '../dist/data/superstore.js';
import { personalWeapons } from '../dist/data/personal-weapons.js';
import { armors, armorPassives } from '../dist/data/armor.js';
import { boosters } from '../dist/data/boosters.js';
import { enemies } from '../dist/data/combat-data.js';
import { structures } from '../dist/data/demolition-data.js';
import { outposts } from '../dist/data/outposts.js';
import { factionGuides } from '../dist/data/faction-data.js';
import { biomes, hazards, playablePlanetCount, statusEffects } from '../dist/data/planets.js';

const lines = (await readFile(new URL('../README.md', import.meta.url), 'utf8')).split('\n');
const pages = warbonds.flatMap(bond => bond.pages);
const items = list => list.reduce((sum, page) => sum + page.items.length, 0);
const totals = {
  '스토어': [warbonds.length, items(pages), superstorePages.length, items(superstorePages)],
  '스트라타젬': [stratagems.length, shipModuleSections.length, shipModuleSections.flatMap(section => section.modules).length],
  '장비': [personalWeapons.length, armors.length, armorPassives.length, boosters.length],
  '적 대응': [enemies.length],
  '철거': [structures.length, outposts.length],
  '팩션 추천': [factionGuides.length],
  '행성': [hazards.length, biomes.length, playablePlanetCount, statusEffects.length],
};
for (const [title, expected] of Object.entries(totals)) {
  const row = lines.find(line => line.startsWith(`| ${title} |`));
  assert.ok(row, `README.md: missing ${title} row`);
  // Only catalogue totals. A comparison limit or a date is not a catalogue size.
  const actual = [...row.matchAll(/(\d+)(?:종|칸|쪽|곳|개(?!까지))/g)].map(match => Number(match[1]));
  assert.deepEqual(actual, expected, `README.md: update the totals for ${title}`);
}
console.log(`PASS guide totals: ${Object.values(totals).flat().length} counts in ${Object.keys(totals).length} README rows.`);

// The compact indexes must match the canonical catalog on every deployment.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { viewDataSources } from './view-data.mjs';
import { readSources, viewModules } from './version-assets.mjs';
import { enemies } from '../dist/data/combat-data.js';
import { pickerEnemyImages } from '../dist/data/enemy-portraits.js';
import { renderGallery } from '../dist/data/enemy-render-images.js';
import { personalWeapons } from '../dist/data/personal-weapons.js';
import { weaponList } from '../dist/data/weapon-list.js';
import { stratagemIcons } from '../dist/data/stratagem-icons.js';
import { stratagemIcons as iconPaths } from '../dist/data/stratagem-icon-paths.js';
import { superstorePages } from '../dist/data/superstore.js';
import { storeImages } from '../dist/data/superstore-images.js';
import { superstoreItems } from '../dist/data/superstore-links.js';
import { warbondItemImages } from '../dist/data/warbond-item-images.js';
import { personalNames } from '../dist/core/search.js';
import { pairsOf } from '../dist/i18n/en-extract.js';
import { canPrefetch } from '../dist/ui/dom.js';

assert.equal(canPrefetch(null), true);
assert.equal(canPrefetch({ effectiveType: '4g' }), true);
for (const connection of [{ saveData: true }, { effectiveType: '2g' }, { effectiveType: 'slow-2g' }]) {
  assert.equal(canPrefetch(connection), false);
}

const files = viewDataSources();
for (const [file, text] of files) {
  const saved = await readFile(new URL('../dist/data/' + file, import.meta.url), 'utf8');
  assert.ok(saved === text, file + ' is out of date (run node scripts/build-search-data.mjs)');
}
assert.deepEqual(weaponList.map(personalNames), personalWeapons.map(personalNames));
assert.deepEqual(pairsOf(weaponList), pairsOf(personalWeapons));
for (const [id, { src, source }] of Object.entries(stratagemIcons)) {
  assert.equal(iconPaths[id].src, src, id + ': icon path');
  assert.equal(iconPaths[id].source, source, id + ': icon credit');
}
for (const { id } of enemies) {
  assert.equal(Boolean(pickerEnemyImages[id]?.gallery), Boolean(renderGallery[id]?.length), id + ': gallery control');
}
for (const page of superstorePages) for (const { image, ref, cost } of page.items) {
  if (warbondItemImages[image]) {
    const { src, width, height } = warbondItemImages[image];
    assert.deepEqual(storeImages[image], { src, width, height }, image);
  } else assert.equal(storeImages[image], undefined);
  if (ref && ref.view !== 'armor') assert.deepEqual(superstoreItems[ref.view + '/' + ref.id], { page: page.number, cost });
}

// Include the English preload graph: a translation import can pull the entire
// catalog back into an otherwise lightweight screen.
const views = viewModules(await readSources());
function excludes(view, ...files) {
  const imports = new Set([...views[view].all, ...views[view].en]);
  for (const file of files) assert.ok(!imports.has(file), view + ' unexpectedly loads ' + file);
}
for (const view of ['gear', 'arsenal', 'outposts']) excludes(view, 'core/combat.js', 'data/superstore.js');
for (const view of ['enemy', 'arsenal', 'demolition', 'factions', 'outposts']) {
  excludes(view, 'data/selector-images.js', 'data/enemy-render-images.js', 'data/stratagem-icons.js', 'data/wiki-icons.js');
}
excludes('gear', 'ui/strike-sim.js', 'core/catalog.js');
excludes('outposts', 'data/demolition-data.js', 'data/structures.js');
excludes('factions', 'data/personal-weapons.js');
excludes('superstore', 'data/personal-weapons.js', 'data/warbond-item-images.js');
excludes('warbonds', 'data/warbond-images.js', 'data/warbond-banner-images.js', 'data/warbond-rewards.js', 'ui/views/warbond-sheet.js');
excludes('planets', 'data/biome-images.js', 'data/hazard-images.js');
console.log(`PASS view data: ${files.length} generated lists, gallery flags, store links and first-load imports.`);

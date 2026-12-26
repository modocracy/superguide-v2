// Data integrity, search, routing, rendering helpers and deploy versioning.
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { stratagems, categories, apBands, apBandOf } from '../dist/core/catalog.js';
import { indexedFields, search, scorer, stratagemFields, personalNames, initials, normalize, collabKeywords } from '../dist/core/search.js';
import { personalWeapons } from '../dist/data/personal-weapons.js';
import { parseRoute, formatRoute } from '../dist/core/route.js';
import { josa, countText, outcomeOf, reasonText, aimText, countsByStage } from '../dist/core/explain.js';
import { enemies, weaponProfiles, unsupportedWeapons } from '../dist/data/combat-data.js';
import { demolitionProfiles } from '../dist/data/demolition-data.js';
import { factionGuides, factionSides } from '../dist/data/faction-data.js';
import { factionLoadouts } from '../dist/data/faction-loadouts.js';
import { wikiIcons } from '../dist/data/wiki-icons.js';
import { stratagemIcons } from '../dist/data/stratagem-icons.js';
import { validateSvg } from './svg-safety.mjs';
import { combatImages } from '../dist/data/combat-images.js';
import { pickerEnemyImages, pickerStructureImages } from '../dist/data/selector-images.js';
import { enemyListThumbs } from '../dist/data/enemy-list-thumbs.js';
import { solveMatchup, hitDamage, blastFalloff } from '../dist/core/combat.js';
import { ignitionThresholds, ignitionOf, IGNITION_DEFAULT } from '../dist/data/enemy-ignition.js';
import { enemyGameStats } from '../dist/data/game-catalog.js';
import { recommend } from '../dist/core/factions.js';
import { stratagemStats } from '../dist/data/stratagem-stats.js';
import { versionFiles, viewModules, readSources, localReferences } from './version-assets.mjs';

const dist = new URL('../dist/', import.meta.url);
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
let checks = 0;
const ok = (value, message) => { assert(value, message); checks++; };

// --- Catalogue -------------------------------------------------------------------
// All 122 in the data: none is hidden now (the Buzzard strikes and their rearm came back, user request 2026-12-23).
ok(stratagems.length === 122 && !stratagems.some(item => item.hidden) && stratagems.filter(item => item.category === 'buzzard').length === 5 && stratagems.some(item => item.id === 'buzzard-rearm'), 'catalogue keeps all 122 stratagems, none of them hidden');
ok(new Set(stratagems.map(item => item.id)).size === stratagems.length, 'stratagem ids are unique');
for (const item of stratagems) {
  ok(categories.some(cat => cat.id === item.category), `${item.id}: category`);
  for (const key of ['name', 'en', 'summary', 'usage']) ok(typeof item[key] === 'string' && item[key].trim(), `${item.id}: ${key}`);
  // A stratagem with no wiki page yet (gameOnly, the game 8.0.0 Buzzard) links to none.
  if (item.gameOnly) ok(item.source === null, `${item.id}: no wiki link`);
  else ok(typeof item.source === 'string' && new URL(item.source).hostname === 'helldivers.wiki.gg', `${item.id}: source host`);
  ok(stratagemIcons[item.id]?.src, `${item.id}: icon`);
  ok(apBandOf(item), `${item.id}: every stratagem falls in one AP band`);
  ok(apBands.filter(band => band.test(item)).length === 1, `${item.id}: AP bands do not overlap`);
  if (item.input) ok(/^[↑↓←→]+$/.test(item.input), `${item.id}: call code`);
}

// --- Assets exist and match their recorded hashes ------------------------------------
const exists = path => access(new URL(path.replace(/^\.\//, ''), dist)).then(() => true, () => false);
for (const [id, icon] of Object.entries(wikiIcons)) {
  const bytes = await readFile(new URL(icon.src.replace(/^\.\//, ''), dist));
  ok(sha256(bytes) === icon.sha256, `${id}: icon bytes match the Wiki original`);
}
// The game's own stratagem icons (scripts/tools/import-stratagem-icons.mjs) in place of the wiki's.
for (const [id, icon] of Object.entries(stratagemIcons).filter(([, icon]) => icon.kind === 'game')) {
  const bytes = await readFile(new URL(icon.src.replace(/^\.\//, ''), dist));
  ok(icon.src === `./assets/stratagems-game/${id}.svg` && sha256(bytes) === icon.sha256 && validateSvg(bytes), `${id}: game icon bytes match their record and the SVG is safe`);
}
const anatomy = JSON.parse(await readFile(new URL('./anatomy-webp.json', import.meta.url), 'utf8'));
const photos = Object.values(combatImages).flatMap(parts => Object.values(parts).flat());
for (const photo of photos) for (const src of [photo.src, photo.thumbnail].filter(Boolean)) {
  ok(await exists(src), `missing anatomy image ${src}`);
  if (anatomy[src]) ok(sha256(await readFile(new URL(src.replace(/^\.\//, ''), dist))) === anatomy[src].sha256, `${src}: WebP matches manifest`);
}
for (const image of [...Object.values(pickerEnemyImages), ...Object.values(pickerStructureImages)]) if (image?.src) ok(await exists(image.src), `missing portrait ${image.src}`);
// The small list portraits (enemy-list-thumbs.js): one for every enemy portrait, made from its current file
// (run scripts/tools/enemy-list-thumbs.py again when a portrait changes).
for (const [id, image] of Object.entries(pickerEnemyImages).filter(([, image]) => image?.src)) {
  const thumb = enemyListThumbs[id];
  ok(thumb && await exists(thumb.src) && thumb.width <= 120 && thumb.height <= 96, `${id}: no small list portrait (run scripts/tools/enemy-list-thumbs.py)`);
  ok(thumb.sourceSha256 === sha256(await readFile(new URL(image.src.replace(/^\.\//, ''), dist))), `${id}: the small list portrait is older than its portrait (run scripts/tools/enemy-list-thumbs.py)`);
}
ok(Object.keys(enemyListThumbs).every(id => pickerEnemyImages[id]?.src), 'every small list portrait belongs to an enemy portrait');
// The enemy page's large view of the 2D renders (enemy-render-images.js renderGallery).
{
  const { renderGallery } = await import('../dist/data/enemy-render-images.js');
  for (const [id, shots] of Object.entries(renderGallery)) for (const [view, src] of shots) ok(await exists(src), `${id} ${view}: missing render ${src}`);
}
for (const side of factionSides) ok(await exists(side.icon), `missing faction icon ${side.icon}`);

// --- Cross references ----------------------------------------------------------------
const byId = new Map(stratagems.map(item => [item.id, item]));
// The Portable Hellbomb (a backpack) is listed among the weapons not calculated, as the Stone Burner (2026-12-09).
for (const id of [...Object.keys(weaponProfiles), ...Object.keys(unsupportedWeapons)]) ok(['support', 'belt'].includes(byId.get(id)?.category) || id === 'portable-hellbomb', `${id}: combat weapon is a support weapon or utility item stratagem`);
for (const id of Object.keys(demolitionProfiles)) ok(byId.has(id), `${id}: demolition profile has a stratagem`);
for (const guide of factionGuides) for (const unit of guide.units) for (const choice of unit.weapons) {
  // A pick's words match the facts (2026-12-16): its 'one shot' or 'N shots' is the calculated count, and only a weapon
  // with the Stationary Reload trait is said to stop for its reload.
  {
    const { route, pick: said, weaponId } = recommend(unit, choice);
    const claim = /한 발|(\d+)발/.exec(said?.label ?? '');
    if (claim && route) ok(route.hits === Number(claim[1] ?? 1), `${unit.enemy}/${choice}: '${said.label}' but ${route.hits} calculated`);
    if (/정지 재장전|재장전(할 때|할 때는| 시| 중에는) 멈/.test(`${said?.label} ${said?.note}`)) ok(stratagemStats[weaponId]?.reload?.stationary, `${unit.enemy}/${choice}: no Stationary Reload trait`);
  }
  const pick = factionLoadouts[unit.enemy].find(item => item.weapon === choice);
  ok(pick?.label && pick.note, `${unit.enemy}/${choice}: editorial label and note`);
  // Calculated picks are support weapons; other stratagems come only as advice (Dragonroach and Hive Lord guide).
  ok(['support', 'belt'].includes(byId.get(choice.split(':')[0])?.category) || pick?.adviceOnly && byId.has(choice), `${choice}: faction picks are support weapons, or stratagems as advice`);
  const result = recommend(unit, choice);
  // A pick with no aim point takes the quickest route, and one on an enemy with no fatal part the cumulative one.
  const anyAim = !pick.targets.some(Boolean) || result.route?.accumulated;
  if (result.route) ok(anyAim || pick.targets.includes(result.route.target.id), `${unit.enemy}/${choice}: never swaps the editor's aim point`);
}

// --- Engine sanity (independent of the legacy fixture) -----------------------------------
const charger = enemies.find(enemy => enemy.id === 'charger');
const aphet = weaponProfiles.autocannon.modes[0];
const { rows, best } = solveMatchup(charger, aphet);
ok(best.target.id === 'butt' && best.hits === 3 && best.outcome === 'bleed', 'autocannon vs charger: 3 shots to the rear bleeds it out');
ok(rows.find(row => row.target.id === 'head').hits === 7, 'autocannon vs charger head: 7 shots');
ok(countText({ hits: 3, lowerBound: true }, aphet) === '3발 이상', 'lower bounds read as "이상"');
// Counts by layer stand only where they add up to the total: a blast route (one Grenade Launcher round on the Agitator's
// helmet) shows none and names no next shot.
for (const enemy of enemies) for (const profile of Object.values(weaponProfiles)) for (const mode of profile.modes) {
  if (mode.hitCondition || mode.beam || mode.stream) continue;
  for (const row of solveMatchup(enemy, mode, { shieldCleared: true }).rows) if (row.hits != null && row.stages.length > 1) {
    if (countsByStage(row)) ok(row.stages.reduce((sum, stage) => sum + stage.hits, 0) === row.hits, `${enemy.id}/${row.target.id}: layers add up`);
    else ok(!aimText(row, mode).some(line => /다음 \S+부터/.test(line)), `${enemy.id}/${row.target.id}: no next shot in a blast route`);
  }
}
ok(outcomeOf({ outcome: 'break', target: { resultLabel: '담즙낭 파괴' } }).label === '담즙낭 파괴', 'custom break labels');
ok(reasonText({ reason: 'shield', detail: 'X' }) === 'X', 'data-provided reasons pass through');

const testPart = { id: 'test', name: 'test', hp: 100, armor: 0, durability: 0, exdr: 0, toMain: 0, overflowCap: true, effect: 'kill' };
const testEnemy = { main: { hp: 1000, armor: 0, exdr: 0 }, parts: [testPart] };
const shot = { standard: 40, durable: 40, ap: 1, explosion: 0 };
const routeFor = (part, attack = shot, mainHp = 1000) => solveMatchup({ ...testEnemy, main: { ...testEnemy.main, hp: mainHp }, parts: [part] }, attack).rows[0];
const single = routeFor(testPart);
const pair = routeFor({ ...testPart, copies: 2 });
ok(single.hits === 3 && pair.hits === 6 && pair.stages.map(stage => stage.hits).join(',') === '3,3', 'two copies each require a full pool');
const pellets = { ...shot, events: [{ attack: shot, times: 4, directHit: true }] };
ok(routeFor({ ...testPart, copies: 2 }, pellets).hits === 2, 'leftover pellets do not hit the next copy');
const transferPair = routeFor({ ...testPart, copies: 2, toMain: 100 }, shot, 150);
ok(transferPair.hits === 5 && transferPair.via === 'main', 'main damage accumulates across copies with a fresh cap');
const beam = { ...shot, standard: 60, durable: 60, beam: { duration: 1, standardPerSecond: 60, durablePerSecond: 60 } };
const beamPair = routeFor({ ...testPart, copies: 2 }, beam);
ok(beamPair.hits === 4 && beamPair.stages.length === 2 && beamPair.stages.every(stage => stage.hits === 2), 'beam starts a new whole shot for each copy');
const implicit = routeFor(testPart), explicit = routeFor({ ...testPart, copies: 1 });
ok(JSON.stringify([implicit.hits, implicit.outcome, implicit.via, implicit.stages.map(s => [s.hits, s.damage])]) === JSON.stringify([explicit.hits, explicit.outcome, explicit.via, explicit.stages.map(s => [s.hits, s.damage])]), 'default copy count preserves results');

// Partial ExDR (user decision 2026-11-30): a part with 0 < ExDR < 100 only takes the reduced blast; the blocked share
// does not go on to Main (it did under the hd2armorinspector model, 2026-11-23); ExDR 100 still redirects the whole
// blast to Main.
const blastShot = { standard: 0, durable: 0, ap: 0, explosion: 400, explosionDurable: 400, explosionAp: 4, innerRadius: 1, radius: 2 };
const resist = { ...testPart, exdr: 25 };
const shareTo = (main, options) => hitDamage(blastShot, resist, main, options);
const open = shareTo({ hp: 1000, armor: 2, exdr: 50 });
ok(open.explosion === 300 && open.mainExplosion === 0, 'a 25% resistant part takes 75% and passes nothing on as explosion');
ok(shareTo({ hp: 1000, armor: 0, exdr: 0 }).mainExplosion === 0, 'no blocked share reaches an open main either');
ok(hitDamage(blastShot, { ...testPart, exdr: 100 }, { hp: 1000, armor: 0, exdr: 0 }).mainExplosion === 400, 'ExDR 100 still redirects the whole blast');
// Blast falloff (helldiversotl.com explosion-falloff tables): Leveller 12.5 m of 10-25 m = 59.2%, Eagle 500kg 20 m = 55.6%.
ok(Math.round(blastFalloff(2.5 / 15) * 1000) === 592 && Math.round(blastFalloff(10 / 15, true) * 1000) === 556, 'standard and wide blast falloff curves');
const quarterOut = hitDamage(blastShot, testPart, { hp: 1000, armor: 0, exdr: 0 }, { directHit: false, blastDistance: 1.25 });
ok(quarterOut.explosion === 200, 'a quarter of the way through the falloff band deals half (standard curve)');
// A held beam or flame stream counts seconds (user request 2026-11-26). Main 1000 at armor 4; a body part passing
// all damage on. Burning starts at ignition threshold / build-up: 5 / 5 per second = 1 s.
// Beam 100/s plus burning 100 x 0.65 (AP 4 = armor 4) from 1 s: 100t + 65(t - 1) = 1000, t = 6.45.
// A flame stream at fire multiplier 2: 200t + 130(t - 1) = 1000, t = 3.42. Results round up to tenths.
// Threshold 20 (4 s): 100t + 65(t - 4) = 1000, t = 7.64.
const streamEnemy = { id: 'stream-test', main: { hp: 1000, armor: 4, durability: 0, exdr: 0 },
  parts: [{ id: 'body', name: 'body', hp: 5000, armor: 0, durability: 0, exdr: 0, toMain: 100, overflowCap: false, effect: 'kill' }] };
const streamMode = (fire, extra = {}) => ({ id: 'standard', standard: 100, durable: 100, ap: 4, explosion: 0, explosionAp: 0, unit: '초',
  stream: { ...(fire ? { fire: true } : {}), burn: { perSecond: 100, ap: 4 }, ignite: 5 }, ...extra });
const lit = (fireMult, value = 5) => ({ fireMult, ignition: { value, estimated: false } });
ok(solveMatchup(streamEnemy, streamMode(false), lit(1)).best.hits === 6.5, 'beam plus burning from 1 s');
ok(solveMatchup(streamEnemy, streamMode(true), lit(2)).best.hits === 3.5, 'flames and burning both take the fire multiplier');
ok(solveMatchup(streamEnemy, streamMode(false), lit(1, 20)).best.hits === 7.7, 'a higher ignition threshold lights later');
ok(solveMatchup(streamEnemy, streamMode(false), { fireMult: 1 }).best.hits === 10, 'no ignition threshold, no burning');
// Main armor 5 stops burning (AP 4) and says so; a kill before the fire catches says no burning was added.
const armored = solveMatchup({ ...streamEnemy, main: { ...streamEnemy.main, armor: 5 } }, streamMode(false), lit(1)).best;
ok(armored.hits === 10 && armored.notes.some(note => note.includes('본체 장갑이 5')), 'main armor above AP 4 stops burning');
const quick = solveMatchup({ ...streamEnemy, main: { ...streamEnemy.main, hp: 50 } }, streamMode(false), lit(1)).best;
ok(quick.hits === 0.5 && quick.ignitedAt === 1 && quick.notes.some(note => note.includes('그 전에 끝나므로')), 'over before the fire catches');
ok(solveMatchup(streamEnemy, streamMode(true), {}).rows[0].reason === 'fire-mult-missing', 'no fire multiplier, no flame count');
const beamNoFire = solveMatchup(streamEnemy, streamMode(false), {}).best;
ok(beamNoFire.hits === 10 && beamNoFire.notes.length === 1, 'a beam with no fire multiplier leaves burning out and says so');
ok(solveMatchup({ ...streamEnemy, parts: [{ ...streamEnemy.parts[0], armor: 5 }] }, streamMode(false), lit(1)).rows[0].outcome === 'blocked', 'AP 4 cannot reach armor 5');
// Ignition thresholds: each names a real enemy and uses its range's maximum (or the only value given).
for (const [id, item] of Object.entries(ignitionThresholds)) {
  ok(enemies.some(enemy => enemy.id === id), `${id}: ignition threshold for an unknown enemy`);
  ok(item.value === (item.max ?? item.min) && item.revision > 0 && item.source.startsWith('https://helldivers.wiki.gg/wiki/'), `${id}: ignition threshold value and source`);
}
// The game's value comes first (game-catalog.js: surely alight), then the wiki's, then the estimate. Where the wiki
// names a threshold the game data does not match, the check only prints CHECK (user decision 2026-11-26 on wiki checks).
const gameIgnition = id => enemyGameStats[id]?.ignition;
ok(ignitionOf('charger').value === 10 && !ignitionOf('charger').estimated && ignitionOf('bile-titan').value === 13 && !ignitionOf('bile-titan').estimated
  && ignitionOf('test-enemy').value === IGNITION_DEFAULT && ignitionOf('test-enemy').estimated, 'game thresholds first, unknown ones estimated');
for (const [id, item] of Object.entries(ignitionThresholds)) {
  const g = gameIgnition(id);
  if (g && (g[0] !== item.min || (item.max != null && g[1] !== item.max))) console.warn(`CHECK ignition ${id}: wiki ${item.min}${item.max != null ? `~${item.max}` : ''}, game ${g[0]}~${g[1]}`);
}

// --- Search ------------------------------------------------------------------------
const names = query => search(stratagems, query, stratagemFields).map(item => item.name);
ok(names('ㄱㄷㅈㅁ')[0] === '궤도 정밀 타격', 'initial-consonant search');
ok(names('도밀타')[0] === '궤도 정밀 타격', 'any-order syllables');
ok(names('반톤')[0] === '이글 500kg 폭탄', 'alias search');
ok(search(personalWeapons, '석궁', item => ({ names: personalNames(item), text: [] }))[0]?.id === 'exploding-crossbow', 'weapon alias: 석궁 finds the Exploding Crossbow');
ok(names('500').length === 1, 'digits do not match in any order');
ok(names('AC-8')[0] === '오토캐넌', 'code search');
const reversed = [...stratagems].reverse();
ok(search(reversed, 'B1', stratagemFields)[0].id === 'supply-pack', 'exact B-1 beats B-100 regardless of order');
ok(search(reversed, 'Machine Gun', stratagemFields)[0].id === 'machine-gun', 'title without code beats Heavy Machine Gun');
ok(initials('궤도 정밀') === 'ㄱㄷㅈㅁ', 'initials');
ok(normalize('ＡＢ ㄱ') === 'abㄱ', 'NFKC folding keeps typed consonants');
ok(normalize('AR‑23 “LiBerator”') === 'ar23liberator', 'pasted names can have book quotes and non-breaking hyphens');
ok(search(['타격', '타타격'], '격타타', name => ({ names: [name] })).join() === '타타격', 'reordered syllables must occur as many times as typed');
ok(search(['리버레이터 카빈', '리버레이터'], '리버레이터', name => ({ names: [name] }))[0] === '리버레이터', 'exact match beats a prefix');
ok(names('').length === stratagems.length, 'empty query keeps everything');
// A collab game named outright (word or full initials) lists that collab's items first, keeping the rest.
const collabItems = [{ name: '위험물 전문가' }, { name: '충격 방지 패드, 위험물' }, { name: '머시너리 갑옷', keywords: ['워해머', 'Warhammer'] }];
const collabFind = query => search(collabItems, query, item => ({ names: [item.name], keywords: item.keywords })).map(item => item.name);
ok(collabFind('ㅇㅎㅁ').join() === '머시너리 갑옷,위험물 전문가,충격 방지 패드, 위험물', 'ㅇㅎㅁ lists the Warhammer item first, then 위험물');
ok(collabFind('워해머').join() === '머시너리 갑옷' && collabFind('warhammer').join() === '머시너리 갑옷', 'collab name finds its items');
ok(collabFind('해머').join() === '머시너리 갑옷', 'part of a collab name still finds it');
ok(collabFind('위험물').length === 2 && collabFind('ㅇㅎ').length === 2, 'other queries match as before');
// A one-syllable collab name (듄): the word and the English name list its items first, its single consonant does not.
const duneItems = [{ name: '디에스컬레이터' }, { name: '크리스나이프', keywords: collabKeywords('desert-legionnaires') }];
const duneFind = query => search(duneItems, query, item => ({ names: [item.name], keywords: item.keywords })).map(item => item.name);
ok(duneFind('듄').join() === '크리스나이프' && duneFind('dune').join() === '크리스나이프', '듄 and Dune find the Desert Legionnaires items');
ok(duneFind('ㄷ').join() === '디에스컬레이터', 'one consonant does not name a collab');

// The palette and catalogs reuse indexed fields. Keep the exact same score
// for reordered names, code variants, optional fields and joined descriptions.
const searchCases = [
  ...stratagems.map(item => stratagemFields(item)),
  ...personalWeapons.map(w => ({ names: personalNames(w) })),
  ...[...collabItems, ...duneItems].map(item => ({ names: [item.name], keywords: item.keywords })),
  { names: [null, '타타격'], text: ['긴 설명'.repeat(120), null, '마지막 구절'] },
];
let indexed = 0;
const entryOf = indexedFields(item => { indexed++; return item; });
for (const query of ['', 'ＡＲ‑２３', '일', 'B1', 'Machine Gun', '워해', 'ㅇㅎㅁ', 'ㄷ', 'ㄱㄷㅈㅁ', 'ㅇㄾ', '격타타', '해머', 'Dune', '설명 마지막', '---']) {
  const score = scorer(query);
  assert.deepEqual(searchCases.map(entryOf).map(score), searchCases.map(score), 'indexed search: ' + query);
}
assert.equal(indexed, searchCases.length);
assert.notEqual(search(searchCases, '', entryOf), searchCases, 'sorting an empty search cannot reorder source data');

// --- Routing -----------------------------------------------------------------------
const route = parseRoute('#/enemy/charger?w=autocannon&m=aphet');
ok(route.view === 'enemy' && route.id === 'charger' && route.query.w === 'autocannon' && route.query.m === 'aphet', 'parse route');
ok(formatRoute(route) === '#/enemy/charger?w=autocannon&m=aphet', 'format round-trips');
ok(parseRoute('#combat').view === 'enemy' && parseRoute('#catalog').view === 'arsenal', 'old-site hashes still work');
ok(['#constructor', '#toString', '#__proto__'].every(hash => parseRoute(hash).view === 'warbonds'), 'unknown hashes cannot resolve to inherited names');
ok(parseRoute('#/gear?q=what?&cat=secondary').query.cat === 'secondary' && parseRoute('#/gear?q=what?').query.q === 'what?', 'only the first question mark separates the hash query');
ok(parseRoute('').view === 'warbonds' && parseRoute('#/nowhere').view === 'warbonds' && formatRoute(parseRoute('')) === '#/warbonds', 'empty and unknown routes open the warbond main page');
for (const hash of ['#/arsenal', '#/arsenal/eagle-500kg?c=eagle', '#/gear/liberator?cat=primary', '#/gear?tab=loadout&p=liberator', '#/enemy/charger?w=autocannon', '#/demolition?s=spore-spewer', '#/factions/predator-strain', '#/warbonds/cutting-edge?t=premium']) {
  ok(formatRoute(parseRoute(hash)) === hash, `existing link keeps its screen: ${hash}`);
}
ok(parseRoute('#/arsenal?q=%EB%8F%84%EB%B0%80%ED%83%80%26x').query.q === '도밀타&x', 'queries decode once');
ok(formatRoute({ view: 'arsenal', query: { q: '', c: null } }) === '#/arsenal', 'empty params are dropped');

// --- Rendering helpers ----------------------------------------------------------------
const { html, raw } = await import('../dist/ui/dom.js');
ok(String(html`<p>${'<img onerror=x>'}</p>`) === '<p>&lt;img onerror=x&gt;</p>', 'data text is escaped');
ok(String(html`<p>${raw('<b>')}${['a', html`<i>${'&'}</i>`]}</p>`) === '<p><b>a<i>&amp;</i></p>', 'nested templates stay markup');
ok(String(html`<button aria-pressed="${false}" aria-expanded="${true}">${false}</button>`) === '<button aria-pressed="false" aria-expanded="true"></button>', 'ARIA keeps a false state, while conditional content stays hidden');
ok(String(html`<option aria-selected="${false}" ${false && 'selected'}>x</option>`) === '<option aria-selected="false" >x</option>', 'false does not add a boolean HTML attribute');
ok(josa('헐크', ['과', '와']) === '헐크와' && josa('살점', ['을', '를']) === '살점을', 'Korean particles');

// --- Analytics: only the published sites, each to its own GA4 property ---------------
const { initAnalytics } = await import('../dist/ui/analytics.js');
const gaRun = url => {
  const win = { location: new URL(url), requestIdleCallback: run => run() }; const loaded = [];
  const track = initAnalytics(win, { createElement: () => ({}), head: { appendChild: script => loaded.push(script) } });
  ok(!loaded.length, 'the analytics script waits for the first view');
  track('enemy'); track('planets');
  ok(loaded.length <= 1, 'the analytics script loads once');
  const layer = win.dataLayer || [];
  return { src: loaded[0]?.src, config: layer.find(args => args[0] === 'config')?.[1], events: layer.filter(args => args[0] === 'event').map(args => [args[2].feature, args[2].send_to]) };
};
const v2 = gaRun('https://modocracy.github.io/superguide-v2/#/enemy');
ok(v2.config === 'G-XKLV3JPDC0' && v2.src.endsWith('id=G-XKLV3JPDC0'), 'v2 site reports to its own property');
ok(JSON.stringify(v2.events) === JSON.stringify([['combat', 'G-XKLV3JPDC0']]), 'feature events go to the v2 property with the old names');
ok(gaRun('https://modocracy.github.io/superguide/').config === 'G-5XFT3VQ054', 'original site keeps its property');
for (const url of ['http://localhost:4173/', 'https://modocracy.github.io/superguide-v3/', 'https://example.com/superguide-v2/', 'https://jj-dot-eng.github.io/superguide-v2/']) ok(!gaRun(url).src, `no analytics on ${url}`);

// --- Deploy versioning ----------------------------------------------------------------
const sources = await readSources();
const { files, versions } = versionFiles(sources);
ok(localReferences('index.html', sources.get('index.html')).includes('ui/main.js'), 'index loads ui/main.js');
const searchTrigger = sources.get('index.html').match(/<button[^>]*data-action="palette"[^>]*>/)?.[0] || '';
ok(searchTrigger.includes('aria-label="통합 검색"') && searchTrigger.includes('data-en-label="Search everything"'), 'search keeps an accessible name when narrow layouts hide its text');
const urls = new Map();
for (const [file, text] of files) for (const match of text.matchAll(/(['"])(\.{1,2}\/[\w./-]+\.(?:js|css))(\?v=[0-9a-f]{12})?\1/g)) {
  ok(match[3], `${file}: unversioned ${match[2]}`);
  const target = new URL(match[2], new URL(file, 'https://x/')).pathname.slice(1);
  ok(match[3] === `?v=${versions.get(target)}`, `${file}: stale version for ${target}`);
  urls.set(target, (urls.get(target) || new Set()).add(match[3]));
}
for (const [file, seen] of urls) ok(seen.size === 1, `${file} is requested under one URL`);
// The list index.html preloads from: every view, with the modules it and its English need, each a real file.
{
  const modules = viewModules(sources), list = JSON.parse(files.get('index.html').match(/\/\*preload\*\/([\s\S]*?)\/\*end\*\//)[1]);
  const { VIEWS } = await import('../dist/core/route.js');
  assert.deepEqual(Object.keys(modules).sort(), [...VIEWS].sort(), 'every view has its modules listed'); checks++;
  for (const view of VIEWS) {
    const { all, en } = modules[view];
    ok(all.includes('ui/main.js') && all.includes(`ui/views/${view}.js`) && en.includes('i18n/en-loader.js'), `${view}: its own module and the English loader are listed`);
    if (view === 'outposts') ok(all.includes('data/outpost-targets.js') && !en.some(file => file.startsWith('i18n/en/')), 'outpost labels are bilingual');
    else ok(en.some(file => file.startsWith('i18n/en/')) || view === 'planets', `${view}: its English is listed`);
    assert.deepEqual(list.views[view].map(part => part.map(i => list.files[i].slice(2).split('?')[0])), [all, en], `${view}: index.html has the same list`); checks++;
  }
  ok(modules.enemy.all.includes('data/blast-pieces.js') && !modules.gear.all.includes('data/blast-pieces.js'), 'blast data only where the view waits for it');
  ok(/\/\*preload\*\/null\/\*end\*\//.test(sources.get('index.html')), 'the source index.html carries no list');
}
const edited = new Map(sources);
edited.set('core/search.js', `${sources.get('core/search.js')}\n// changed`);
const next = versionFiles(edited).versions;
ok(next.get('ui/views/arsenal.js') !== versions.get('ui/views/arsenal.js'), 'importers refresh when a dependency changes');
ok(next.get('core/combat.js') === versions.get('core/combat.js'), 'unrelated modules keep their key');
assert.deepEqual(versionFiles(files).files, files, 'versioning is idempotent'); checks++;

// A broken part that stays (staysWhenBroken, user decision 2026-11-30): shots into the Harvester's broken carapace
// weakspot go on passing damage to main until it dies; a leg that comes off (the Rupture Warrior's) still stops at the
// break, and so does the Harvester's eye, which passes nothing once broken (HD2 in-game test 2026-12-03).
{
  const { personalProfiles } = await import('../dist/core/personal-combat.js');
  const liberator = personalProfiles.liberator.modes[0];
  const harvester = enemies.find(enemy => enemy.id === 'harvester'), rupture = enemies.find(enemy => enemy.id === 'rupture-warrior');
  const spot = solveMatchup(harvester, liberator, { shieldCleared: true }).rows.find(row => row.target.id === 'carapace-weakspot');
  ok(spot.outcome === 'kill' && spot.via === 'main' && spot.keptOn, `Liberator kills a Harvester through its broken carapace weakspot (${spot.hits} shots)`);
  const eye = solveMatchup(harvester, liberator, { shieldCleared: true }).rows.find(row => row.target.id === 'eye');
  ok(eye.outcome === 'break' && !eye.keptOn, 'the Harvester eye stops at the break');
  const leg = solveMatchup(rupture, liberator, { shieldCleared: true }).rows.find(row => row.target.id === 'leg');
  ok(leg && leg.outcome === 'break' && !leg.keptOn, 'a Rupture Warrior leg still stops at the break');
  // Beams too (user request 2026-11-30), not flame streams.
  const scythe = solveMatchup(harvester, personalProfiles.scythe.modes[0], { shieldCleared: true, fireMult: 1 }).rows.find(row => row.target.id === 'carapace-weakspot');
  ok(scythe.outcome === 'kill' && scythe.keptOn, `Scythe kills a Harvester through its broken carapace weakspot (${scythe.hits} s)`);
  const flame = solveMatchup(harvester, weaponProfiles.flamethrower.modes[0], { shieldCleared: true, fireMult: 1 }).rows.find(row => row.target.id === 'carapace-weakspot');
  ok(flame.outcome === 'break' && !flame.keptOn, 'a flame stream still stops at the broken carapace weakspot');
}
console.log(`PASS units: ${checks} checks (catalogue, assets, references, search, routes, rendering, analytics, versioning).`);

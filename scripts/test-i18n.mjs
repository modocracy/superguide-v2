// English edition: every Korean string in dist/data has English, the
// dictionary holds nothing stale, and the language helpers behave.
// When a Korean data string changes, add or update its English in
// dist/i18n/en/<area>.js (the failure message lists what is missing).
import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { english, areas, officialNames } from '../dist/i18n/en.js';
import { L, T, setLang, addEnglish, clearEnglish, plural } from '../dist/core/i18n.js';

const HANGUL = /[가-힣ㄱ-ㆎ]/;
// Korean kept as data keys, never shown on their own: search nicknames and the
// count units that code turns into words ('발' shot, '개' item, '회' hit).
const SKIP_KEYS = new Set(['aliases']);
const LOGIC_WORDS = new Set(['발', '개', '회']);
// Data files of identifiers never shown: the 3D models' material names (the Scout Strider's rider is named in Korean
// in the model, 'cha_conscript_탑승자:head').
const SKIP_FILES = new Set(['enemy-model-parts.js']);
let checks = 0;
const ok = (value, message) => { assert(value, message); checks++; };

// --- Collect every Korean string the data modules export -----------------------------
const data = new URL('../dist/data/', import.meta.url);
const strings = new Map(); // text -> first place it was seen
const kept = new Set(); // text of a hidden record: shown nowhere, its English is kept for when it comes back
const seen = new WeakSet();
function walk(value, key, where, hidden = false) {
  if (typeof value === 'string') {
    if (hidden) kept.add(value);
    else if (HANGUL.test(value) && !SKIP_KEYS.has(key) && !LOGIC_WORDS.has(value) && !strings.has(value)) strings.set(value, where);
    return;
  }
  if (!value || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  // A record the catalogue leaves out (hidden: a stratagem not usable in the game yet, as the Buzzard was) is shown nowhere:
  // its strings need no English, and the English they have is not stale.
  for (const [k, item] of Object.entries(value)) walk(item, Array.isArray(value) ? key : k, `${where}.${value.id ? `${value.id}.` : ''}${k}`, hidden || value.hidden === true);
}
for (const file of (await readdir(data)).filter(name => name.endsWith('.js') && !SKIP_FILES.has(name)).sort()) {
  const module = await import(new URL(file, data));
  for (const [name, value] of Object.entries(module)) walk(value, name, `${file}:${name}`);
}

// --- Coverage ------------------------------------------------------------------------
const missing = [...strings].filter(([text]) => !Object.hasOwn(english, text));
ok(!missing.length, `${missing.length} Korean data strings have no English in dist/i18n/en/*.js:\n${missing.slice(0, 15).map(([text, where]) => `  ${where}\n    ${JSON.stringify(text)}`).join('\n')}`);
for (const [text, en] of Object.entries(english)) {
  ok(typeof en === 'string' && en.trim() && !HANGUL.test(en), `English for ${JSON.stringify(text)} is empty or still Korean: ${JSON.stringify(en)}`);
}

// --- No stale or duplicated entries -----------------------------------------------------
const official = new Set(officialNames.map(([ko]) => ko));
const owner = new Map();
for (const [area, entries] of Object.entries(areas)) for (const text of Object.keys(entries)) {
  ok(!owner.has(text), `${JSON.stringify(text)} is in both en/${owner.get(text)}.js and en/${area}.js`);
  owner.set(text, area);
  ok(strings.has(text) || official.has(text) || kept.has(text), `en/${area}.js: ${JSON.stringify(text)} no longer appears in dist/data — remove or update it`);
}

// --- Helpers ---------------------------------------------------------------------------
ok(L('가', 'a') === '가' && T('차저') === '차저', 'Korean is the default and T leaves text alone');
// The per-view English loader must give exactly en.js's dictionary, whichever screens are opened in whatever order.
setLang('en');
const VIEWS = ['warbonds', 'warbond-sheet', 'superstore', 'arsenal', 'gear', 'gear-armor', 'gear-boosters', 'gear-loadout', 'enemy', 'enemy-extra', 'demolition', 'outposts', 'factions', 'planets'];
let freshLoaders = 0;
// A new copy of the loader has its own memory of loaded slices but fills the same dictionary.
const freshLoader = () => import(`../dist/i18n/en-loader.js?fresh=${++freshLoaders}`);
let seed = 20261129;
const shuffled = () => {
  const list = [...VIEWS];
  for (let i = list.length - 1; i > 0; i--) { seed = (seed * 1103515245 + 12345) % 2147483648; const j = seed % (i + 1); [list[i], list[j]] = [list[j], list[i]]; }
  return list;
};
const orders = [VIEWS, [...VIEWS].reverse(), ['gear', 'enemy'], ['enemy', 'gear'], ...Array.from({ length: 6 }, shuffled)];
for (const order of orders) {
  clearEnglish();
  const loader = await freshLoader();
  for (const view of order) await loader.loadEnglishFor(view);
  if (order.length === VIEWS.length) {
    for (const [text, expected] of Object.entries(english)) {
      ok(T(text) === expected, `en-loader (order ${order.join(' > ')}) missing or mismatched English for ${JSON.stringify(text)}: got ${JSON.stringify(T(text))}, expected ${JSON.stringify(expected)}`);
    }
  }
  // 스토커 names both an enemy and a weapon; the editorial enemy English wins however the screens were visited.
  if (order.includes('gear') && order.includes('enemy')) ok(T('스토커') === 'Stalker', `스토커 stays Stalker (order ${order.join(' > ')})`);
}
// A screen opened first already shows its text in English (no Korean left from slices another screen would have loaded).
const firstScreens = {
  arsenal: ['이온 폭풍', '철갑고폭예광탄(APHET)', '대전차 고폭탄(HEAT)', '물량 처리', '연막'],
  gear: ['기본 사격', '충전 사격'],
  enemy: ['기본 사격', '스토커', '스트라타젬 교란기'],
  demolition: ['기본 사격', '스트라타젬 교란기'],
  planets: ['이온 폭풍'],
};
for (const [view, texts] of Object.entries(firstScreens)) {
  clearEnglish();
  await (await freshLoader()).loadEnglishFor(view);
  for (const text of texts) ok(T(text) === english[text] && T(text) !== text, `${view} opened first still shows ${JSON.stringify(text)} in Korean`);
}
// Smoke is a stratagem effect and shell type; the G-3/G-89 grenades show their own English name, not this dictionary entry.
ok(english['연막'] === 'Smoke', 'the word 연막 reads Smoke wherever it labels a smoke effect');
clearEnglish();
await (await freshLoader()).loadAllEnglish();
for (const [text, expected] of Object.entries(english)) ok(T(text) === expected, `loadAllEnglish mismatch for ${JSON.stringify(text)}`);
addEnglish(Object.entries(english));
ok(L('가', 'a') === 'a' && T('차저') === 'Charger' && T('사전에 없는 글') === '사전에 없는 글', 'English picks English and keeps unknown text');
ok(T(3) === 3 && T(null) === null, 'T ignores non-strings');
ok(plural(1, 'shot') === 'shot' && plural(2, 'shot') === 'shots', 'plural');
const { countText, unitOf } = await import('../dist/core/explain.js');
ok(countText({ hits: 3 }, { unit: '발' }) === '3 shots' && countText({ hits: 1, lowerBound: true }, { unit: '개', unitLabel: '수류탄' }) === '1+ grenade', 'English counts');
ok(unitOf({ unit: '회' }, 1).unit === ' hit', 'English units');
const { html } = await import('../dist/ui/dom.js');
ok(String(html`<p title="${'차저'}" data-f="${'테르미니드'}">${'차저'}</p>`) === '<p title="Charger" data-f="테르미니드">Charger</p>', 'shown text is translated; data attributes keep their Korean key');
// Shared Korean names must retain their entity-specific English meaning.
const { enemies } = await import('../dist/data/combat-data.js');
const { personalWeapons } = await import('../dist/data/personal-weapons.js');
const { displayName } = await import('../dist/ui/gear-shared.js');
const { compareAttacks } = await import('../dist/core/compare.js');
const stalker = enemies.find(enemy => enemy.id === 'stalker');
const stoker = personalWeapons.find(weapon => weapon.id === 'stoker');
ok(stalker.name === stoker.name, 'Stalker and Stoker exercise the same Korean name');
for (const language of ['ko', 'en', 'ko', 'en']) {
  setLang(language);
  const enemyName = language === 'en' ? 'Stalker' : '스토커';
  const weaponName = language === 'en' ? 'SMG/FLAM-34 Stoker' : '스토커';
  ok(T(stalker.name) === enemyName, `${language}: enemy name`);
  ok(String(html`<button data-enemy="${stalker.id}">${stalker.name}</button><h1>${stalker.name}</h1>`) === `<button data-enemy="stalker">${enemyName}</button><h1>${enemyName}</h1>`, `${language}: enemy list/title translation`);
  ok(displayName(stoker) === weaponName && String(html`<h2>${displayName(stoker)}</h2>`) === `<h2>${weaponName}</h2>`, `${language}: weapon name survives DOM translation`);
  const compared = compareAttacks(stalker, [{ weaponId: 'stoker' }]).entries[0];
  ok(String(html`<div>${compared.weaponLabel}</div>`) === `<div>${weaponName}</div>`, `${language}: compare table weapon name`);
}
setLang('ko');

console.log(`PASS i18n: ${checks} checks (${strings.size} Korean data strings with English, dictionary clean, helpers).`);

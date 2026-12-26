// The global search's slim data matches the data it is made from (run scripts/build-search-data.mjs when it does not).
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { searchDataSource, searchMoreSource } from './search-data.mjs';
import { clearEnglish, setLang } from '../dist/core/i18n.js';
import { createPalette } from '../dist/ui/palette.js';
import { registerCatalogTool } from '../dist/ui/agent-tool.js';
import { stratagemById } from '../dist/core/catalog.js';
import { openMethod } from '../dist/ui/views/method.js';

const saved = await readFile(new URL('../dist/data/search-data.js', import.meta.url), 'utf8');
assert.ok(saved === searchDataSource(), 'dist/data/search-data.js is out of date (run node scripts/build-search-data.mjs)');
const savedMore = await readFile(new URL('../dist/data/search-more.js', import.meta.url), 'utf8');
assert.ok(savedMore === searchMoreSource(), 'dist/data/search-more.js is out of date (run node scripts/build-search-data.mjs)');
const savedEnglish = await readFile(new URL('../dist/data/search-more-en.js', import.meta.url), 'utf8');
assert.ok(savedEnglish === searchMoreSource('en'), 'dist/data/search-more-en.js is out of date (run node scripts/build-search-data.mjs)');
const { searchData } = await import('../dist/data/search-data.js');

// Exercise a cold palette without a dictionary from another view. Keep typing during the import.
const savedDocument = globalThis.document;
try {
  clearEnglish();
  for (const language of ['ko', 'en']) {
    setLang(language);
    const elements = {};
    globalThis.document = { querySelector: id => elements[id] ??= {
      addEventListener(type, listener) { this[type] = listener; },
      setAttribute(key, value) { this[key] = value; }, removeAttribute(key) { delete this[key]; },
      focus() {}, showModal() { this.open = true; }, close() { this.open = false; },
    } };
    let route;
    const palette = createPalette({ go(target) { route = target; } });
    const input = elements['#palette-input'], results = elements['#palette-results'];
    const type = value => { input.value = value; input.input(); return results.innerHTML; };
    const first = (query, expected) => {
      route = undefined;
      palette.open();
      results.scrollTop = 320;
      const markup = type(query);
      assert.equal(results.scrollTop, 0);
      assert.equal(input['aria-activedescendant'], 'pal-0');
      input.keydown({ key: 'Enter', preventDefault() {} });
      assert.deepEqual(route, expected, `${language}: first result for ${query}`);
      return markup;
    };
    first('리버레이터', { view: 'gear', id: 'liberator' });
    first('AR‑23', { view: 'gear', id: 'liberator' });
    first('B-1', { view: 'arsenal', id: 'supply-pack' });
    first('Machine Gun', { view: 'arsenal', id: 'machine-gun' });
    for (const query of ['결연한 베테랑', 'Steeled Veterans']) {
      const gear = first(query, { view: 'warbonds', id: 'steeled-veterans' });
      assert.match(gear, language === 'ko' ? />장비</ : />Gear</);
      assert.match(gear, language === 'ko' ? />방어구</ : />Armor</);
    }
    first('Illegal Broadcast Tower', { view: 'demolition', query: { s: 'broadcast' } });
    first('요새 3', { view: 'outposts', id: 'cy_nature_outpost_stronghold_03' });
    first('나비 VII', { view: 'planets', query: { tab: 'biomes', b: 'volcanic-jungle', planet: 'NAVI VII' } });
    first('L’estrade', { view: 'planets', query: { tab: 'time', sector: "L'estrade" } });
    first('Clock speed', { view: 'planets', query: { tab: 'time' } });
    first('로드아웃', { view: 'gear', query: { tab: 'loadout' } });
    const collab = first('듄', { view: 'warbonds', id: 'desert-legionnaires' });
    assert.match(collab, language === 'ko' ? />장비</ : />Gear</);
    route = undefined;
    palette.open();
    assert.match(type('ㄱㄷㅈㅁ'), language === 'ko' ? /궤도 정밀 타격/ : /Orbital Precision Strike/);
    const names = type('스토커');
    if (language === 'en') {
      assert.match(names, /Stoker/);
      assert.match(names, /Stalker/);
    }
    assert.doesNotMatch(names, /본문에서 찾음|found in the text/);
    type('zzz-not-a-name');
    type(language === 'ko' ? '즉사' : 'instantly');
    await (language === 'ko' ? import('../dist/data/search-more.js') : import('../dist/data/search-more-en.js'));
    assert.match(results.innerHTML, language === 'ko' ? /본문에서 찾음/ : /found in the text/);
    assert.match(type('즉사'), language === 'ko' ? /본문에서 찾음/ : /found in the text/);
    assert.match(type('zzznomatchxyz'), /검색 결과가 없습니다|No results/);
    type('차저');
    input.keydown({ key: 'Enter', isComposing: true });
    input.keydown({ key: 'Enter', keyCode: 229 });
    assert.equal(route, undefined, 'finishing an IME syllable must not select a result');
    input.keydown({ key: 'Enter', preventDefault() {} });
    assert.deepEqual(route, { view: 'enemy', id: 'charger' });
    const offline = new Error('offline test');
    let attempts = 0, reject;
    const retry = createPalette({}, () => {
      attempts++;
      return attempts < 3 ? new Promise((_, fail) => { reject = fail; }) : Promise.resolve({ searchMore: {} });
    });
    const log = console.error;
    const failures = [];
    try {
      console.error = error => failures.push(error);
      retry.open();
      type('zzz-not-a-name');
      reject(offline);
      await new Promise(resolve => setImmediate(resolve));
      assert.match(results.innerHTML, /본문을 불러오지 못했습니다|Could not load descriptions/);
      type('zzz-not-a-name-2');
      const current = type('차저');
      reject(offline);
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(results.innerHTML, current, 'a late failure cannot replace new name results');
      type('zzz-not-a-name-3');
      await new Promise(resolve => setImmediate(resolve));
      assert.match(results.innerHTML, /검색 결과가 없습니다|No results/);
      assert.equal(attempts, 3);
      assert.deepEqual(failures, [offline, offline]);
    } finally { console.error = log; }
  }
  openMethod({ openSheet(content) { assert.doesNotMatch(String(content), /[가-힣]/, 'the English method sheet needs no dictionary'); } });
} finally {
  setLang('ko');
  if (savedDocument === undefined) delete globalThis.document;
  else globalThis.document = savedDocument;
}
// WebMCP returns the same support groups and charging convention as the on-screen filters.
const savedWindow = globalThis.window;
try {
  let tool, route;
  globalThis.window = { addEventListener() {} };
  globalThis.document = { modelContext: { registerTool(value) { tool = value; } } };
  await registerCatalogTool({ go(next) { route = next; } });
  const ids = request => tool.execute(request).items.map(item => item.id);
  const support = ids({ category: 'support' });
  assert.ok(support.includes('machine-gun') && !support.includes('autocannon') && !support.includes('expendable-at'));
  assert.ok(ids({ category: 'support-backpack' }).includes('autocannon'));
  assert.equal(route.query.c, 'support-backpack');
  assert.ok(ids({ category: 'expendable' }).includes('expendable-at'));
  assert.deepEqual(ids({ query: '듄' }), ids({ query: 'Dune' }));
  assert.ok(ids({ query: 'Dune' }).includes('stone-burner'));
  const epoch = tool.execute({ penetration: 'tank' }).items.find(item => item.id === 'epoch');
  assert.equal(route.query.ap, 'tank');
  assert.deepEqual(epoch.apRange, stratagemById.get('epoch').variants.map(mode => mode.ap));
  assert.equal(epoch.ap, epoch.apRange.at(-1));
  assert.ok(!ids({ penetration: 'heavy' }).includes('epoch'));
  assert.throws(() => ids({ penetration: 'constructor' }));
  assert.throws(() => ids({ penetration: ['tank'] }));
} finally {
  if (savedWindow === undefined) delete globalThis.window; else globalThis.window = savedWindow;
  if (savedDocument === undefined) delete globalThis.document; else globalThis.document = savedDocument;
}
console.log(`PASS search data: ${searchData.gear.length} weapons, ${searchData.armor.length} armor, ${searchData.warbondItems.length} warbond tiles, ${searchData.storeItems.length} superstore tiles.`);

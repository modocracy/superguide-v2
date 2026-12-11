// The global search's slim data matches the data it is made from (run scripts/build-search-data.mjs when it does not).
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { searchDataSource, searchMoreSource } from './search-data.mjs';
import { clearEnglish, setLang } from '../dist/core/i18n.js';
import { createPalette } from '../dist/ui/palette.js';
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
      setAttribute() {}, focus() {}, showModal() { this.open = true; }, close() { this.open = false; },
    } };
    let route;
    const palette = createPalette({ go(target) { route = target; } });
    const input = elements['#palette-input'], results = elements['#palette-results'];
    const type = value => { input.value = value; input.input(); return results.innerHTML; };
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
    input.keydown({ key: 'Enter', preventDefault() {} });
    assert.deepEqual(route, { view: 'enemy', id: 'charger' });
  }
  openMethod({ openSheet(content) { assert.doesNotMatch(String(content), /[가-힣]/, 'the English method sheet needs no dictionary'); } });
} finally {
  setLang('ko');
  if (savedDocument === undefined) delete globalThis.document;
  else globalThis.document = savedDocument;
}
console.log(`PASS search data: ${searchData.gear.length} weapons, ${searchData.armor.length} armor, ${searchData.warbondItems.length} warbond tiles, ${searchData.storeItems.length} superstore tiles.`);

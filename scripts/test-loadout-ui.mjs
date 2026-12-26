// Exercise the actual delegated button/submit handlers without a browser or persistent storage.
import assert from 'node:assert/strict';
import { armors } from '../dist/data/armor.js';
import { warbondSources } from '../dist/data/warbond-sources.js';
import { missionHellbombSites, structures } from '../dist/data/demolition-data.js';
import { renderLoadout } from '../dist/ui/views/gear-loadout.js';

const handlers = {};
const panel = { dataset: {}, addEventListener(event, fn) { handlers[event] = fn; } };
const loadout = { p: '', s: '', g: '', ar: armors[0].id, st: ['hellbomb', 'unknown', '', ''], f: 'terminid' };
const messages = [];
const options = { loadout, ctx: { toast: message => messages.push(message) }, onChange: () => renderLoadout(panel, options) };
const submit = name => handlers.submit({ preventDefault() {}, target: { matches: () => true, elements: { name: { value: name } } } });
const click = (dataset, attribute) => handlers.click({ target: { closest: () => ({ dataset, hasAttribute: key => key === attribute }) } });
const saved = new Map();
let blocked = true;
const mocks = {
  location: { href: 'http://localhost/#/gear?tab=loadout' },
  document: { addEventListener() {} },
  localStorage: {
    getItem: key => saved.get(key) ?? null,
    setItem(key, value) { if (blocked) throw Error('Storage denied'); saved.set(key, value); },
  },
  navigator: {},
};
const original = Object.getOwnPropertyDescriptors(globalThis);
try {
  for (const [key, value] of Object.entries(mocks)) Object.defineProperty(globalThis, key, { configurable: true, value });
  await renderLoadout(panel, options);
  assert.deepEqual(loadout.st, ['', '', '', '']);
  for (const button of ['data-lo-reset', 'data-lo-share', 'data-lo-image', 'type="submit"']) {
    assert.match(panel.innerHTML, new RegExp('<button[^>]*' + button + '[^>]*>'));
    assert.doesNotMatch(panel.innerHTML, new RegExp('<button[^>]*' + button + '[^>]*disabled'));
  }
  assert.doesNotMatch(panel.innerHTML, /class="lo-summary"/, 'armor alone does not create enemy coverage');
  submit('armor');
  assert.match(messages.at(-1), /저장하지 못했습니다/);
  assert.doesNotMatch(panel.innerHTML, /data-lo-load=/);
  blocked = false;
  submit('armor');
  assert.equal(JSON.parse(saved.get('hd2-loadouts'))[0].ar, armors[0].id);
  blocked = true;
  click({ loDelete: '0' });
  assert.match(messages.at(-1), /저장하지 못했습니다/);
  assert.match(panel.innerHTML, /data-lo-load="0"/);
  click({}, 'data-lo-share');
  assert.match(messages.at(-1), /주소창/);
  click({}, 'data-lo-reset');
  assert.equal(loadout.ar, '');
  click({ loLoad: '0' });
  assert.equal(loadout.ar, armors[0].id);

  // A blank name should never overwrite an existing entry, including after a deletion.
  blocked = false;
  const entries = () => JSON.parse(saved.get('hd2-loadouts'));
  const draft = { value: 'a"&<b>' };
  panel.querySelector = selector => selector === '#lo-save-name' ? draft : null;
  click({ loFaction: 'automaton' });
  assert.match(panel.innerHTML, /value="a&quot;&amp;&lt;b&gt;"/, 'preserve the unsaved name when rebuilding the panel');
  submit('로드아웃 2');
  assert.equal(draft.value, '');
  click({ loDelete: '0' });
  click({ loFaction: 'terminid' });
  submit('  ');
  assert.deepEqual(entries().map(x => [x.name, x.f]), [['로드아웃 2', 'automaton'], ['로드아웃 1', 'terminid']]);
  const originalList = entries();
  submit('로드아웃 2');
  assert.equal(entries()[0].f, 'terminid');
  assert.match(panel.innerHTML, /덮어쓰기 취소/);
  click({}, 'data-lo-restore');
  assert.deepEqual(entries(), originalList);
  click({ loDelete: '1' });
  assert.match(panel.innerHTML, /삭제 취소/);
  blocked = true;
  click({}, 'data-lo-restore');
  assert.equal(entries().length, 1, 'failed undo keeps the saved list and retry action');
  assert.match(panel.innerHTML, /삭제 취소/);
  blocked = false;
  click({}, 'data-lo-restore');
  assert.deepEqual(entries(), originalList);
  saved.set('hd2-loadouts', JSON.stringify([...originalList].reverse()));
  click({ loDelete: '0' });
  assert.match(messages.at(-1), /목록이 바뀌어/);
  assert.deepEqual(entries(), [...originalList].reverse(), 'a stale tab cannot delete another entry');
  saved.set('hd2-loadouts', '{broken');
  submit('새로 저장');
  assert.equal(saved.get('hd2-loadouts'), '{broken', 'leave unreadable stored data alone');
  saved.set('hd2-loadouts', JSON.stringify([...originalList].reverse()));
  delete panel.querySelector;
  // A checkbox toggled in one tab must not replace another tab's entire list.
  const ownedKey = 'hd2-owned-warbonds';
  const boxes = ['first', 'second', 'other'].map(owned => ({ dataset: { owned } }));
  const owned = { addEventListener(type, handler) { this[type] = handler; }, querySelectorAll: () => boxes };
  mocks.document.querySelector = () => ({ querySelector: () => owned });
  options.ctx.openSheet = () => {};
  click({}, 'data-lo-owned');
  const tick = (id, checked) => owned.change({ target: { dataset: { owned: id }, checked } });
  saved.set(ownedKey, '["other"]');
  tick('first', true);
  assert.deepEqual(JSON.parse(saved.get(ownedKey)), ['other', 'first']);
  assert.deepEqual(boxes.map(input => input.checked), [true, false, true]);
  blocked = true;
  tick('second', true);
  assert.equal(boxes[1].checked, true, 'a blocked write still works in this tab');
  assert.deepEqual(JSON.parse(saved.get(ownedKey)), ['other', 'first']);
  blocked = false;
  tick('first', false);
  assert.deepEqual(JSON.parse(saved.get(ownedKey)), ['other', 'second'], 'retry pending edits on the next change');
  saved.set(ownedKey, '{broken');
  tick('other', false);
  assert.equal(saved.get(ownedKey), '{broken', 'do not replace an unreadable preferences list');
  assert.ok([...missionHellbombSites].every(id => structures.some(s => s.id === id)));
  const upcoming = new Set(Object.entries(warbondSources).filter(([, source]) => source.unreleased).map(([key]) => key.split('/')[1]));
  const suggestions = new Set();
  let checkedOwnership = false;
  for (const f of ['terminid', 'automaton', 'illuminate']) {
    Object.assign(loadout, { f, p: 'liberator', st: ['quasar', 'quasar', 'reinforce', ''] });
    await renderLoadout(panel, options);
    assert.deepEqual(loadout.st, ['quasar', '', '', '']);
    assert.match(panel.innerHTML, /class="lo-summary"/);
    // Leave enough gaps for real swap suggestions. Quasar alone can cover every checked enemy.
    loadout.st = ['', '', '', ''];
    await renderLoadout(panel, options);
    for (const [, id] of panel.innerHTML.matchAll(/data-fix-id="([^"]+)"/g)) {
      suggestions.add(id);
      assert.ok(!upcoming.has(id), id + ' is not available for a swap');
      const bond = warbondSources['gear/' + id] ?? warbondSources['arsenal/' + id];
      if (checkedOwnership || !bond || bond.id === 'helldivers-mobilize') continue;
      // The store is still unreadable. An in-tab change must invalidate the
      // last shown suggestions even though none of the weapon IDs change.
      const restrict = checked => handlers.change({ target: { checked, matches: () => true } });
      const shown = () => panel.innerHTML.includes(`data-fix-id="${id}"`);
      restrict(true);
      assert.equal(shown(), false, 'hide a suggestion from an unowned warbond');
      tick(bond.id, true);
      assert.equal(shown(), true, 'include the newly owned suggestion');
      tick(bond.id, false);
      assert.equal(shown(), false, 'remove it again without changing loadout');
      restrict(false);
      assert.equal(shown(), true, 'all suggestions return when unrestricted');
      checkedOwnership = true;
    }
    for (const [, id, content] of panel.innerHTML.matchAll(/href="#\/demolition\?s=([^"]+)"([\s\S]*?)<\/article>/g)) {
      if (/임무에서 제공/.test(content)) assert.ok(missionHellbombSites.has(id), id + ': no mission call-in based on force alone');
    }
  }
  assert.ok(suggestions.size, 'a partial loadout should have swap suggestions');
  assert.ok(checkedOwnership, 'exercised a restricted suggestion');
  const pinned = { p: 'liberator', s: 'senator', g: 'hive', st: ['quasar', 'eagle-500kg', 'orbital-gas', 'orbital-precision'] };
  Object.assign(loadout, pinned, { ar: '' });
  await renderLoadout(panel, options);
  const beforePin = panel.innerHTML;
  for (const pin of ['p', 's', 'g', 'st0', 'st1', 'st2', 'st3']) {
    const caption = {}, attributes = {};
    const tile = { querySelector: () => caption, classList: { toggle(name, on) { attributes[name] = on; } } };
    const button = {
      dataset: { pin }, hasAttribute: () => false,
      closest: selector => selector === 'button' ? button : tile,
      setAttribute(name, value) { attributes[name] = value; },
    };
    for (const pinned of [true, false, true]) {
      handlers.click({ target: button });
      assert.equal(attributes.pinned, pinned);
      assert.equal(attributes['aria-pressed'], String(pinned));
      assert.equal(attributes['aria-label'], button.title);
      assert.equal(button.title.includes('풀기'), pinned);
      assert.equal(caption.innerHTML.includes('lo-pinned-tag'), pinned);
    }
  }
  assert.equal(panel.innerHTML, beforePin, 'pinning leaves the rest of the panel intact');
  const pending = click({}, 'data-lo-random');
  panel.hidden = true;
  await pending;
  assert.equal(loadout.ar, '', 'a late import cannot change a hidden tab');
  panel.hidden = false;
  await click({}, 'data-lo-random');
  const armor = armors.find(item => item.id === loadout.ar);
  assert.ok(armor, 'when only armor is unpinned it can still be drawn');
  assert.deepEqual(loadout, { ...pinned, f: 'illuminate', ar: armor.id });
  const sources = Object.values(warbondSources);
  assert.ok(!sources.some(item => item.unreleased && item.id === armor.source.warbondId));
  const entry = { name: 'old', p: 'senator', ar: 'missing', st: ['quasar', 'hellbomb', 'quasar', 'eagle-500kg'], f: 'missing' };
  const damaged = JSON.stringify([null, entry, 42]);
  saved.set('hd2-loadouts', damaged);
  const { renderLoadout: fromStorage } = await import('../dist/ui/views/gear-loadout.js?storage');
  let beforeUrlSync;
  await fromStorage({ ...panel, dataset: {} }, { ...options, onChange: () => { beforeUrlSync = structuredClone(loadout); } });
  click({ loLoad: '0' });
  submit('preserve existing data');
  assert.equal(saved.get('hd2-loadouts'), damaged, 'load usable entries without replacing a partially invalid list');
  assert.deepEqual(beforeUrlSync, { p: '', s: '', g: '', ar: '', st: ['quasar', '', '', 'eagle-500kg'], f: 'terminid' });
} finally {
  for (const key of Object.keys(mocks)) {
    if (original[key]) Object.defineProperty(globalThis, key, original[key]);
    else delete globalThis[key];
  }
}
console.log('PASS loadout UI: armor-only actions, storage conflicts, undo, naming, sharing, restored slots, pinned draws and three factions.');

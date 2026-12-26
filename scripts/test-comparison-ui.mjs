// Exercise both catalogues' shared comparison controller without a DOM dependency.
import assert from 'node:assert/strict';
import { comparisonIds, comparisonRoute, createComparison } from '../dist/ui/comparison.js';
import { formatRoute, parseRoute } from '../dist/core/route.js';

const byId = new Map(['a', 'b', 'c', 'd', 'e'].map(id => [id, { id, name: 'Test ' + id }]));
assert.deepEqual(comparisonIds('b,missing,a,b,c,d,e', byId), ['b', 'a', 'c', 'd']);
assert.deepEqual(comparisonIds('constructor,,unknown', byId), []);
for (const view of ['gear', 'arsenal']) {
  const base = { view, query: { q: '아크', sort: 'damage', ...(view === 'arsenal' ? { mod: 'off' } : {}) } };
  const shared = comparisonRoute({ ...base, id: 'a', query: { ...base.query, m: 'mode', full: '1' } }, ['b', 'a'], true);
  assert.deepEqual(parseRoute(formatRoute(shared)), { ...base, id: null, query: { ...base.query, compare: 'b,a', diff: '1' } });
  assert.deepEqual(comparisonRoute(shared, []), base);
}

const row = (...values) => ({ querySelectorAll: () => values.map(textContent => ({ textContent })) });
const rows = [row('1', '1'), row('2', '4')];
const tray = {}, box = { addEventListener(key, handler) { this[key] = handler; } };
const copy = { addEventListener(key, handler) { this[key] = handler; } };
const sheet = {
  querySelector: selector => selector === '[data-compare-diff]' ? box : copy,
  querySelectorAll: selector => selector === '.compare-table.side tbody tr' ? rows : [],
};
const root = { querySelector: selector => selector === '[data-compare-tray]' ? tray : null };
const messages = [], links = [];
let opened, close;
const state = { tab: 'browse', compare: new Set() };
const comparison = createComparison({ state, byId, name: item => item.name, content: items => items.map(item => item.id), label: 'Test' });
const ctx = {
  route: { view: 'arsenal', query: { mod: 'off' } },
  replace(route) {
    this.route = route;
    location.hash = formatRoute(route);
    location.href = 'http://localhost/' + location.hash;
  },
  go(route, options) { this.replace(route); history.state = options.entryState; comparison.update(route); },
  toast(message) { messages.push(message); },
  openSheet(items, { onClose }) { opened = items; close = onClose; },
  closeSheet() { opened = null; close(); },
};
let backs = 0;
const mocks = {
  document: { querySelector: selector => selector === '#sheet' ? sheet : null, querySelectorAll: () => [] },
  CSS: { escape: id => id },
  location: {},
  history: { state: null, back() { backs++; } },
  navigator: { clipboard: { writeText: async link => links.push(link) } },
};
const original = Object.getOwnPropertyDescriptors(globalThis);
try {
  for (const [key, value] of Object.entries(mocks)) Object.defineProperty(globalThis, key, { configurable: true, value });
  comparison.mount(root, ctx);
  assert.ok(tray.hidden);
  assert.equal(comparison.toggle('invalid'), false);
  for (const id of ['c', 'a', 'b', 'd']) assert.equal(comparison.toggle(id), true);
  assert.equal(comparison.toggle('e'), false);
  assert.match(messages.pop(), /4/);
  assert.match(String(comparison.button('c')), /aria-pressed="true"/);
  comparison.open();
  assert.deepEqual(opened, ['c', 'a', 'b', 'd']);
  box.checked = true;
  box.change();
  assert.deepEqual(rows.map(item => item.hidden), [true, false]);
  comparison.remove('c');
  assert.equal(box.checked, true, 'removing a column preserves the difference filter');
  assert.deepEqual(opened, ['a', 'b', 'd']);
  assert.deepEqual(ctx.route.query, { mod: 'off', compare: 'a,b,d', diff: '1' });
  await copy.click();
  assert.equal(links[0], location.href);
  delete navigator.clipboard;
  await copy.click();
  assert.match(messages.pop(), /주소창/);
  ctx.closeSheet();
  assert.equal(backs, 1, 'an in-app comparison closes via Back');
  comparison.clear();
  assert.ok(tray.hidden);
  history.state = null;
  ctx.replace(parseRoute(new URL(links[0]).hash));
  comparison.update(ctx.route);
  assert.deepEqual(opened, ['a', 'b', 'd']);
  assert.equal(box.checked, true);
  comparison.remove('d'); comparison.remove('a');
  assert.equal(opened, null);
  assert.deepEqual([...state.compare], ['b']);
  assert.deepEqual(ctx.route.query, { mod: 'off' });
  assert.equal(backs, 1, 'a link opened in a new tab closes without leaving the site');
  ctx.replace(parseRoute('#/arsenal?compare=a,missing,a'));
  comparison.update(ctx.route);
  assert.deepEqual(ctx.route.query, {});
  assert.deepEqual([...state.compare], ['b'], 'malformed links cannot erase the previous selection');
} finally {
  for (const key of Object.keys(mocks)) {
    if (original[key]) Object.defineProperty(globalThis, key, original[key]);
    else delete globalThis[key];
  }
}
console.log('PASS comparison UI: selection, share links, module settings, difference filter, history and invalid IDs.');

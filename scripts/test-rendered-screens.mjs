// Run this in a fresh Node process. Some labels are created when the view is imported,
// and each view should work on its first visit without a dictionary left by another one.
import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { clearEnglish, setLang } from '../dist/core/i18n.js';

const english = !process.argv.includes('--ko');
setLang(english ? 'en' : 'ko');
globalThis.location = { href: 'http://localhost/' };
const { personalWeapons } = await import('../dist/data/personal-weapons.js');
const { personalProfiles } = await import('../dist/data/personal-profiles.js');
const { stratagems } = await import('../dist/core/catalog.js');
const { stratagemIcons } = await import('../dist/data/stratagem-icons.js');
const { armors } = await import('../dist/data/armor.js');
const { warbonds } = await import('../dist/data/warbonds.js');
const { weaponDetail, gearComparison } = await import('../dist/ui/views/gear.js');
const { stratagemDetail, comparisonContent, loadDemolition } = await import('../dist/ui/views/arsenal.js');
const { armorDetail } = await import('../dist/ui/views/gear-armor.js');
const { renderBoosters } = await import('../dist/ui/views/gear-boosters.js');
const { listContent, latestBanner } = await import('../dist/ui/views/warbonds.js');
const { detailContent } = await import('../dist/ui/views/warbond-sheet.js');
const { mount: store } = await import('../dist/ui/views/superstore.js');
const { renderLoadout } = await import('../dist/ui/views/gear-loadout.js');
const { loadBlastData } = await import('../dist/core/blast-data.js');
await loadBlastData();
const profiles = await loadDemolition();

async function visit(...views) {
  if (!english) return;
  clearEnglish();
  // A fresh loader resets the loaded-slice cache without reloading the whole app.
  const loader = await import('../dist/i18n/en-loader.js?' + views.join(','));
  for (const view of views) await loader.loadEnglishFor(view);
}
const errors = [];
let count = 0;
function check(id, markup) {
  const html = String(markup);
  const labels = [...html.matchAll(/\s(?:aria-label|title|alt|placeholder)="([^"]+)"/g)].map(m => m[1]);
  const text = [html.replace(/<[^>]*>/g, ' '), ...labels].join(' ').replace(/\s+/g, ' ').trim();
  assert.ok(text.length > 20 && /<\w+/.test(html), id + ': empty render');
  assert.doesNotMatch(html, /\saria-(?:pressed|checked|selected|expanded|current|hidden|disabled|busy)=""/, id + ': empty ARIA state');
  const invalid = text.match(/.{0,28}(?:\b(?:undefined|NaN|null)\b|\[object Object\]).{0,28}/);
  const untranslated = english && text.match(/.{0,28}[가-힣ㄱ-ㆎ].{0,28}/);
  if (invalid || untranslated) errors.push(id + ' → ' + (invalid || untranslated)[0]);
  count++;
}

await visit('gear');
for (const w of personalWeapons) {
  check(w.id, weaponDetail(w));
  for (const mode of personalProfiles[w.id]?.modes || []) {
    check(w.id + '/' + mode.id, weaponDetail(w, { variant: mode.id, expandable: true, expanded: true }));
  }
}
// Mixed gear comparisons (four at a time, and each group's ends together).
for (let i = 0; i < personalWeapons.length; i += 4) check('gear-compare/' + i, gearComparison(personalWeapons.slice(i, i + 4)));
assert.match(String(gearComparison(['liberator', 'liberator-penetrator'].map(id => personalWeapons.find(w => w.id === id)))), /class="best"/, 'two rifles rank at least one row');
// The comparison carries its items' simulations side by side under one play button (user request 2026-12-23), each in
// its compact form; none when fewer than two items have one.
const simsOf = markup => [...String(markup).matchAll(/<(strike|recoil)-sim class="\1-sim" data-(?:id|key)="([^"]+)" data-compact>/g)].map(m => m[2]);
const gearSims = gearComparison(['liberator', 'liberator-penetrator', 'frag'].map(id => personalWeapons.find(w => w.id === id)));
assert.deepEqual(simsOf(gearSims), ['gear/liberator', 'gear/liberator-penetrator'], 'gear comparison: a recoil simulation per weapon that has one');
assert.equal(String(gearSims).match(/data-sims-play/g)?.length, 1, 'gear comparison: one button plays them all');
assert.doesNotMatch(String(gearComparison(['liberator', 'frag'].map(id => personalWeapons.find(w => w.id === id)))), /data-compare-sims/, 'gear comparison: one simulation alone is not shown');
await visit('arsenal');
for (const item of stratagems) {
  const options = { demolition: !!profiles[item.id], force: profiles[item.id] };
  const detail = String(stratagemDetail(item, options));
  check(item.id, detail);
  if (item.id === 'reinforcement-pods') {
    const credit = stratagemIcons[item.id].source;
    assert.ok(credit && detail.includes(`href="${credit}"`), 'reinforcement pods link to the original icon');
    assert.ok(detail.includes(english ? '>Icon source<' : '>아이콘 원본<'), 'icon credit label');
  }
  for (const mode of item.variants || []) {
    check(item.id + '/' + mode.id, stratagemDetail(item, { ...options, variant: mode.id, expandable: true, expanded: true }));
  }
}
// Cover all item types in mixed comparisons as well as individual detail sheets.
const compare = (...ids) => String(comparisonContent(ids.map(id => stratagems.find(s => s.id === id))));
const tableRows = markup => [...markup.matchAll(/<tr><th scope="row">([\s\S]*?)<\/tr>/g)].map(m => m[1]);
for (let i = 0; i < stratagems.length; i += 3) check('compare/' + i, comparisonContent(stratagems.slice(i, i + 3)));
assert.deepEqual(simsOf(compare('orbital-120', 'eagle-airstrike', 'buzzard-napalm-barrage', 'machine-gun')), ['orbital-120', 'eagle-airstrike', 'buzzard-napalm-barrage', 'arsenal/machine-gun'], 'stratagem comparison: strike and recoil simulations in column order');
assert.doesNotMatch(compare('reinforce', 'resupply', 'orbital-120'), /data-compare-sims/, 'stratagem comparison: one simulation alone is not shown');
for (const ids of [['machine-gun', 'flamethrower'], ['flamethrower', 'machine-gun']]) {
  const rows = tableRows(compare(...ids, 'grenade-launcher'));
  assert.doesNotMatch(rows[0], /class="best"/, 'do not rank damage per shot against damage per second');
  assert.doesNotMatch(rows[3], /class="best"/, 'range and radius are different quantities');
  assert.ok(rows[0].includes(english ? 'Fire damage' : '화염 피해'));
}
const charged = tableRows(compare('anti-materiel', 'machine-gun', 'epoch'));
assert.doesNotMatch(charged[0], /class="best"/, '450 does not beat the whole 400~800 range');
assert.doesNotMatch(tableRows(compare('machine-gun', 'epoch', 'flamethrower'))[2], /class="best"/, 'AP 4 does not beat AP 4~5');
assert.match(tableRows(compare('anti-materiel', 'machine-gun'))[0], /class="best">450/);
assert.doesNotMatch(tableRows(compare('machine-gun', 'anti-materiel', 'hellbomb'))[0], /class="best"/, 'a blank direct damage cell stops ranking the entire row');
assert.doesNotMatch(compare('machine-gun', 'autocannon'), /(?:범위|Area)<\/small>(?:미확인|Unverified)/, 'do not invent an area for a rifle with no listed range');
assert.match(charged[0], /400~800/);
assert.match(charged[2], /AP 4~5/);
assert.doesNotMatch(charged[3], /충전량|Varies with charge/);
const blasts = tableRows(compare('stone-burner', 'hellbomb', 'portable-hellbomb'));
assert.ok(blasts[0].startsWith(english ? 'Blast damage' : '폭발 피해'));
// Every blast item has an inner radius now (the Stone Burner's is 40 m, the same as its outer one), so its full-damage 40 m wins.
assert.match(blasts[2], /class="best">40m/, 'full-damage radii compare');
assert.doesNotMatch(tableRows(compare('laser-cannon', 'machine-gun'))[3], /1,?000m/);
{
  const { renderModules } = await import('../dist/ui/views/ship-modules.js');
  const panel = {};
  renderModules(panel, { state: {} });
  check('arsenal/modules', panel.innerHTML);
  assert.equal(panel.innerHTML.match(/data-plan-section/g).length, 6);
  renderModules(panel, { state: { plan: 'hangar:2-4', q: 'MG-43' } });
  check('arsenal/modules/plan', panel.innerHTML);
  assert.match(panel.innerHTML, /class="module-planner panel" open/);
  assert.match(panel.innerHTML, /id="module-donation-access-license"/, 'find modules by affected stratagem code');
  assert.doesNotMatch(panel.innerHTML, /id="module-nuclear-radar"/);
  assert.match(panel.innerHTML, english ? /2 upgrades/ : /업그레이드 2개/);
}
await visit('gear', 'gear-armor');
for (const armor of armors) check(armor.id, armorDetail(armor));
await visit('gear', 'gear-boosters');
const panel = {};
renderBoosters(panel, { state: {} });
check('boosters', panel.innerHTML);
renderBoosters(panel, { state: { q: english ? '생명력 증진' : 'Vitality Enhancement' } });
check('boosters/search', panel.innerHTML);
assert.match(panel.innerHTML, /id="booster-vitality-enhancement"/);
renderBoosters(panel, { state: { focus: 'stamina-enhancement', q: 'no_such_booster' } });
assert.match(panel.innerHTML, /id="booster-stamina-enhancement" data-focus/, 'a direct booster link takes priority over an old filter');
await visit('warbonds');
check('cards', listContent());
check('latest', latestBanner());
await visit('warbond-sheet');
for (const bond of warbonds) check(bond.id, detailContent(bond));
await visit('superstore');
const container = { addEventListener() {} };
store(container);
check('store', container.innerHTML);
// Run every tactical map through the same mount/update entry points as a shared link.
await visit('outposts');
const { outposts, outpostTiers } = await import('../dist/data/outposts.js');
const { enemies } = await import('../dist/data/combat-data.js');
const { structures } = await import('../dist/data/demolition-data.js');
const maps = await import('../dist/ui/views/outposts.js');
const list = {};
const sheet = { addEventListener() {} };
globalThis.document = { baseURI: location.href, getElementById: () => sheet };
let detail;
maps.mount({ addEventListener() {}, querySelector: () => list }, { openSheet(content) { detail = String(content); } });
check('outposts', list.innerHTML);
const asset = src => access(new URL('../dist/' + src, import.meta.url));
for (const tier of outpostTiers) await asset(tier.icon);
const order = outpostTiers.flatMap(tier => outposts.filter(o => o.tier === tier.id));
assert.equal(new Set(order.map(o => o.id)).size, outposts.length);
for (const [index, item] of order.entries()) {
  assert.ok(list.innerHTML.includes(`href="#/outposts/${item.id}"`));
  await asset(item.thumb[0]);
  maps.update({ id: item.id, query: { v: 'unknown' } });
  const views = item.views.map(([name]) => name);
  assert.equal(new Set(views).size, views.length);
  assert.ok(views.includes('plan'));
  assert.ok(detail.includes(`data-op-view="${views.includes('se') ? 'se' : 'plan'}" aria-pressed="true"`));
  const steps = [...detail.matchAll(/data-op-step="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(steps, [order[index - 1], order[index + 1]].filter(Boolean).map(o => o.id));
  for (const { key, to, count } of item.items) {
    assert.ok(Number.isInteger(count) && count > 0);
    const marker = `./assets/outposts/marker-${key}.png`;
    await asset(marker);
    assert.ok(detail.includes(`src="${marker}"`));
    if (!to) continue;
    const enemy = to.startsWith('enemy:');
    assert.ok((enemy ? enemies : structures).some(v => v.id === (enemy ? to.slice(6) : to)), to);
    const target = enemy ? '#/enemy/' + to.slice(6) : '#/demolition?s=' + to;
    assert.ok(detail.includes(`href="${target}"`), target);
  }
  for (const [v, src, width, height, zoomSrc] of item.views) {
    await asset(src);
    maps.update({ id: item.id, query: { v } });
    assert.ok(detail.includes(`data-op-view="${v}" aria-pressed="true"`));
    const picture = detail.match(/data-op-map[^>]*>\s*(<img\b[^>]+>)/)?.[1];
    assert.ok(picture?.includes(` src="${src}"`) && picture.includes(`width="${width}" height="${height}"`));
    assert.doesNotMatch(picture, /\bsrcset=/, 'the normal map also loads first on high-density displays');
    assert.equal(picture.match(/data-zoom-src="([^"]+)"/)?.[1], zoomSrc);
    if (zoomSrc) {
      assert.notEqual(zoomSrc, src);
      await asset(zoomSrc);
    }
    check(item.id + '/' + v, detail);
  }
}

// Opening the faction tab must give the first guide its own Back destination.
await visit('factions');
{
  const factions = await import('../dist/ui/views/factions.js');
  const { factionGuides } = await import('../dist/data/faction-data.js');
  const body = {};
  let first;
  const root = { addEventListener() {}, contains: () => false, querySelector: () => body };
  factions.mount(root, { replace: route => { first = route; } });
  factions.update({ id: null });
  assert.equal(first.id, factionGuides[0].id);
  for (const guide of factionGuides) {
    factions.update({ id: guide.id });
    assert.ok(body.innerHTML.includes(`data-guide="${guide.id}" aria-pressed="true"`));
    check('factions/' + guide.id, body.innerHTML);
  }
  factions.update(first);
  assert.ok(body.innerHTML.includes(`data-guide="${first.id}" aria-pressed="true"`));
}
await visit('enemy', 'enemy-extra');
{
  const enemyView = await import('../dist/ui/views/enemy.js');
  const nodes = {}, handlers = {};
  const el = key => nodes[key] ??= {
    addEventListener(type, handler) { handlers[key + type] = handler; },
    setAttribute(name, value) { this[name] = value; }, classList: { toggle() {} },
    getBoundingClientRect: () => ({ top: 0 }),
  };
  const root = { addEventListener() {}, querySelector: el, querySelectorAll: () => [] };
  const ctx = { route: { view: 'enemy' }, replace(route) { this.route = route; } };
  const saved = { addEventListener: globalThis.addEventListener, requestAnimationFrame: globalThis.requestAnimationFrame, document };
  try {
    globalThis.document = { ...document, addEventListener() {}, querySelector: el };
    globalThis.addEventListener = () => {};
    globalThis.requestAnimationFrame = () => {};
    enemyView.mount(root, ctx);
    check('enemy/picker', root.innerHTML);
    const open = (id, query = {}) => { ctx.route = { view: 'enemy', id, query }; enemyView.update(ctx.route); };
    open('charger', { f: 'terminid', q: '차저' });
    assert.equal(el('#enemy-q').value, '차저');
    assert.match(el('#enemy-list').innerHTML, /data-enemy="charger"/);
    el('#enemy-q').value = 'Charger';
    handlers['#enemy-qinput']();
    assert.equal(ctx.route.query.q, 'Charger');
    assert.equal(ctx.route.query.f, 'terminid');
    // Let the extra panels load before checking a different enemy.
    await import('../dist/ui/views/enemy-extra.js');
    await new Promise(resolve => setImmediate(resolve));
    const first = el('#enemy-ranking').innerHTML;
    for (const enemy of enemies) {
      for (const g of ['support', 'primary', 'secondary', 'throwable']) {
        open(enemy.id, { g });
        const ranking = el('#enemy-ranking').innerHTML;
        assert.ok(ranking.includes(`data-group-pick="${g}" aria-pressed="true"`));
        check(`enemy/rank/${enemy.id}/${g}`, ranking);
      }
      check('enemy/' + enemy.id, el('#enemy-top').innerHTML);
      check('enemy/extra/' + enemy.id, el('#enemy-extra-panels').innerHTML);
    }
    open('charger');
    assert.equal(el('#enemy-ranking').innerHTML, first, 'revisiting after cache eviction preserves the ranking');
    assert.equal(el('#enemy-q').value, '');
    assert.equal(el('#enemy-list').innerHTML.match(/data-enemy="/g).length, enemies.length);
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete globalThis[key]; else globalThis[key] = value;
    }
  }
}
// Demolition links, mission names and live filtering share one lookup view.
await visit('demolition');
{
  const demo = await import('../dist/ui/views/demolition.js');
  const fields = {};
  const input = id => fields[id] ??= { value: '', addEventListener(type, fn) { this[type] = fn; } };
  const root = { addEventListener(type, fn) { this[type] = fn; }, querySelector: input, querySelectorAll: () => [] };
  const click = dataset => root.click({ target: { closest: () => ({ dataset }) } });
  globalThis.document.addEventListener = () => {};
  const frame = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = () => {};
  let last;
  try {
    demo.mount(root, { replace: route => { last = route.query; } });
    check('demolition', root.innerHTML);
    demo.update({ query: {} });
    check('demolition/lookup', input('#demo-body').innerHTML);
    const list = input('#demo-structures'), result = input('#demo-result');
    assert.equal(list.innerHTML.match(/data-structure="/g).length, structures.length);
    for (const item of structures) {
      demo.update({ query: { s: item.id } });
      check('demolition/' + item.id, result.innerHTML);
    }
    const q = english ? 'Destroy Rogue Research Station' : '불법 연구소 파괴하기';
    demo.update({ query: { s: 'research', q } });
    assert.equal(input('#demo-structure-q').value, q);
    assert.match(list.innerHTML, /data-structure="research" aria-current="true"/);
    assert.equal(result.hidden, false);
    const type = value => input('#demo-structure-q').input({ target: { value } });
    type('no_such_structure');
    assert.equal(last.q, 'no_such_structure');
    assert.doesNotMatch(list.innerHTML, /data-structure=/);
    assert.equal(result.hidden, true, 'no stale verdict after a failed lookup');
    type('');
    assert.equal(result.hidden, false, 'clearing the query reveals the selection');
    for (const [by, query, selector, target] of [
      ['weapon', '500', '#demo-weapons', 'data-weapon='],
      ['gear', 'Thermite', '#demo-gear', 'data-gear='],
    ]) {
      demo.update({ query: { by, q: query } });
      assert.ok(input(selector).innerHTML.includes(target), by + ' query restores filtered tiles');
      check('demolition/' + by, input('#demo-body').innerHTML);
    }
    // Gear and stratagem modes can have unrelated IDs or share one like "charged".
    // Switching lookups must not silently change the verdict or the link to it.
    demo.update({ query: { w: 'epoch', m: 'charged', q: 'Epoch' } });
    click({ by: 'gear' });
    input('#demo-gear-q').input({ target: { value: 'Halt' } });
    click({ gear: 'halt' });
    click({ modePick: 'stun' });
    click({ by: 'weapon' });
    assert.equal(last.w, 'epoch');
    assert.equal(last.q, 'Epoch');
    assert.equal(last.m, 'charged');
    assert.match(input('#demo-body').innerHTML, /data-mode-pick="charged" aria-pressed="true"/);
    click({ by: 'structure' });
    assert.equal(last.m, undefined);
    click({ by: 'gear' });
    assert.equal(last.g, 'halt');
    assert.equal(last.q, 'Halt');
    assert.equal(last.m, 'stun');
    assert.match(input('#demo-body').innerHTML, /data-mode-pick="stun" aria-pressed="true"/);
    demo.update({ query: { g: 'halt', m: 'charged', q: 'Halt' } });
    assert.equal(last.g, 'halt');
    assert.equal(last.q, 'Halt');
    assert.ok(!last.m, 'strip an unsupported mode from a copied URL');
    assert.match(result.innerHTML, /data-mode-pick="flechette" aria-pressed="true"/);
    input('#demo-gear-q').input({ target: { value: '' } });
    click({ gear: 'purifier' });
    click({ by: 'weapon' });
    assert.equal(last.m, 'charged');
    click({ by: 'gear' });
    assert.ok(!last.m, 'changing the selected gear resets just that mode');
    assert.match(input('#demo-body').innerHTML, /data-mode-pick="uncharged" aria-pressed="true"/);
  } finally {
    if (frame) globalThis.requestAnimationFrame = frame; else delete globalThis.requestAnimationFrame;
  }
}
// A link from search must open the right tab and reveal its target. The clock
// filters update rows only, so a Korean IME keeps the same input element.
await visit('planets');
const planets = await import('../dist/ui/views/planets.js');
const { planetTabs } = await import('../dist/core/planet-tabs.js');
const { planetTimeScales } = await import('../dist/data/planet-time.js');
const { biomes } = await import('../dist/data/planets.js');
const nodes = {}, listeners = {};
let timeRoute;
const planetRoot = {
  querySelectorAll: () => [],
  querySelector: selector => {
    if (selector.startsWith('#biome-') || selector.startsWith('#planet-') && selector !== '#planet-body') return null;
    return nodes[selector] ??= {};
  },
  addEventListener(type, handler) { listeners[type] = handler; },
};
planets.mount(planetRoot, { replace(route) { timeRoute = route; } });
check('planet navigation', planetRoot.innerHTML);
const planetBody = () => nodes['#planet-body'].innerHTML;
const clockTable = () => nodes['.time-table tbody'].innerHTML;
const clockCount = () => clockTable().match(/<tr\b/g)?.length ?? 0;
for (const [tab] of planetTabs) {
  planets.update({ query: { tab } });
  check('planets/' + tab, planetBody());
}
planets.update({ query: { tab: 'time' } });
assert.equal(clockCount(), planetTimeScales.length);
check('planet clocks', clockTable());
planets.update({ query: { tab: 'time', reverse: '1', sort: 'desc', sector: 'not-a-sector' } });
assert.equal(clockCount(), planetTimeScales.filter(item => item.rate < 0).length);
assert.match(planetBody(), /aria-sort="descending"/);
assert.equal((clockTable().match(/data-reverse/g) ?? []).length, clockCount());
planets.update({ query: { tab: 'time', sector: "L'estrade" } });
const inSector = biomes.flatMap(b => b.planets).filter(p => p.sectorEn === "L'estrade");
assert.equal(clockCount(), inSector.length);
const controls = planetBody();
listeners.input({ target: { id: 'time-search', value: '나비 VII' } });
assert.equal(clockCount(), 1);
assert.equal(controls, planetBody());
assert.equal(timeRoute.query.sector, "L'estrade");
assert.equal(timeRoute.query.q, '나비 VII');
assert.match(clockTable(), /tab=biomes&amp;b=volcanic-jungle&amp;planet=NAVI\+VII/);
listeners.input({ target: { id: 'time-search', value: 'zzznotaplanet' } });
assert.equal(clockCount(), 0);
assert.equal(nodes['#time-empty'].hidden, false);
assert.equal(nodes['#time-list'].hidden, true);
planets.update({ query: { tab: 'biomes', b: 'volcanic-jungle', planet: 'NAVI VII' } });
assert.match(planetBody(), /class="biome-planets" open/);
assert.match(planetBody(), english ? /<mark>[^]*?NAVI VII/ : /<mark>[^]*?나비 VII/);
assert.match(planetBody(), /tab=time&amp;q=NAVI\+VII/);
planets.update({ query: { tab: 'biomes', b: 'invalid', planet: 'NAVI VII' } });
assert.doesNotMatch(planetBody(), /<mark>/);

await visit('gear', 'gear-loadout');
globalThis.document = { addEventListener() {} };
for (const f of ['terminid', 'automaton', 'illuminate']) {
  const node = { dataset: {}, addEventListener() {} };
  const loadout = { p: 'stoker', s: 'senator', ar: armors[0].id, g: 'hive', f, st: ['quasar', 'eagle-500kg', 'orbital-precision', 'orbital-gas'] };
  await renderLoadout(node, { loadout });
  check('loadout/' + f, node.innerHTML);
}
assert.equal(errors.length, 0, errors.slice(0, 15).join('\n'));
console.log('PASS rendered screens (' + (english ? 'en' : 'ko') + '): ' + count + ' details, modes and lists, including accessible labels.');

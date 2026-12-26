// Embedded warbond details: URL validation, shared renderers, list order and
// navigation/scroll preservation. No browser or third-party DOM is required.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { warbonds } from '../dist/data/warbonds.js';
import { armors } from '../dist/data/armor.js';
import { parseRoute, formatRoute } from '../dist/core/route.js';
import { setLang } from '../dist/core/i18n.js';
import { escape } from '../dist/ui/dom.js';
import { listContent, itemRoute, mount, update, preloadWarbondSheet } from '../dist/ui/views/warbonds.js';
import { resolveWarbondItem } from '../dist/ui/views/warbond-sheet.js';
import { itemDetailContent } from '../dist/ui/views/warbond-item.js';
import { weaponDetail, gearStats } from '../dist/ui/views/gear.js';
import { stratagemDetail } from '../dist/ui/views/arsenal.js';
import { personalProfiles } from '../dist/data/personal-profiles.js';
import { weaponById } from '../dist/ui/gear-shared.js';
import { stratagemById } from '../dist/core/catalog.js';
import { modeDetails, throwChoices, playerDetails } from './personal-display.mjs';

let checks = 0;
const ok = (value, message) => { assert(value, message); checks++; };
const eq = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks++; };
const hash = '#/warbonds/scope-of-authority?t=premium&item=gear%2Fsightliner';
const route = parseRoute(hash);
eq(route.query.item, 'gear/sightliner', 'item query decodes once');
eq(formatRoute(route), hash, 'shared item URL round trips');
eq(parseRoute(formatRoute(itemRoute(route, 'arsenal/nova'))).query.item, 'arsenal/nova', 'switch to stratagem keeps the warbond route');
eq(formatRoute(itemRoute(route, '')), '#/warbonds/scope-of-authority?t=premium', 'closing item retains the tier and warbond');
for (const value of ['', 'enemy/charger', 'gear/missing', 'gear/sightliner/extra', 'gear%2Fsightliner', 'gear/liberator', 'arsenal/', '<script>']) {
  eq(resolveWarbondItem('scope-of-authority', value), null, `invalid/unrelated item ignored: ${value}`);
}
eq(resolveWarbondItem('missing', 'gear/sightliner'), null, 'unknown warbond cannot embed items');

// Every actual link (primary, secondary, throwable, support weapon, stratagem)
// renders its existing data, uses a unique title and keeps a full-page escape.
for (const bond of warbonds) for (const item of bond.pages.flatMap(p => p.items).filter(i => i.ref)) {
  const value = `${item.ref.view}/${item.ref.id}`;
  const ref = resolveWarbondItem(bond.id, value);
  ok(ref, `${bond.id}/${value}: valid reference`);
  const actual = (item.ref.view === 'gear' ? weaponById : stratagemById).get(item.ref.id);
  eq([ref.view, ref.id, ref.name, ref.en], [item.ref.view, item.ref.id, actual.name, actual.en], `${value}: board link and labels match the catalog`);
  if (ref.view === 'arsenal') eq(ref.modes, actual.variants?.map(mode => mode.id), `${value}: available modes`);
  const content = String(await itemDetailContent(bond.id, value));
  ok(content.includes('id="wb-item-title"') && content.includes('class="detail-grid"'), `${value}: existing detail stats rendered`);
  ok(content.includes(`href="#/${value}"`) && content.includes('전체 페이지로 열기'), `${value}: full-page link`);
  ok(/<button class="button ghost wb-item-back" type="button" data-wb-item-close>[\s\S]*?뒤로<\/button>/.test(content), `${value}: narrow-screen Back button keeps its close action`);
  ok(/<button class="icon-button" type="button" data-wb-item-close aria-label="항목 상세 닫기">/.test(content), `${value}: accessible X button stays separate from responsive Back button`);
  ok(!content.includes('id="sheet-title"') && !content.includes('data-close') && !content.includes('data-compare'), `${value}: no duplicate title or unrelated sheet actions`);
  ok(content.includes(escape(actual.en || actual.name)), `${value}: expected weapon/stratagem is shown`);
}
// Armor tiles have no ref; they open the matching set from the armor list, and the
// full-page link goes to the armor tab marked at that set.
let armorLinks = 0;
for (const armor of armors.filter(a => a.source.kind === 'warbond')) {
  const value = `armor/${armor.id}`;
  const ref = resolveWarbondItem(armor.source.warbondId, value);
  eq([ref.view, ref.id, ref.name, ref.en, ref.nameStatus, ref.warbondId],
    ['armor', armor.id, armor.name, armor.en, armor.nameStatus, armor.source.warbondId], `${value}: matching armor set and label`);
  const content = String(await itemDetailContent(armor.source.warbondId, value));
  ok(content.includes('id="wb-item-title"') && content.includes('class="detail-grid"') && content.includes(escape(armor.name)), `${value}: armor detail rendered`);
  ok(content.includes(`href="#/gear?tab=armor&a=${armor.id}"`) && content.includes('전체 페이지로 열기'), `${value}: full page is the armor tab at that set`);
  ok(content.includes('data-wb-item-close') && !content.includes('id="sheet-title"'), `${value}: shares the item-pane toolbar`);
  armorLinks++;
}
eq(armorLinks, 68, 'every warbond armor set opens in the item pane');
eq(resolveWarbondItem('helldivers-mobilize', 'armor/ac-2-obedient'), null, 'armor from another warbond is ignored');
eq(resolveWarbondItem('castellans-creed', 'armor/tg-8-sharpshooter')?.id, 'tg-8-sharpshooter', 'tile names ending in " Armor" still match');
eq(parseRoute('#/gear?tab=armor&a=tg-8-sharpshooter').query.a, 'tg-8-sharpshooter', 'armor focus survives the route');

for (const [value, renderer] of [['gear/sightliner', weaponDetail], ['arsenal/nova', stratagemDetail]]) {
  const ref = resolveWarbondItem('scope-of-authority', value);
  const target = (ref.view === 'gear' ? weaponById : stratagemById).get(ref.id);
  const content = String(renderer(target));
  ok(content.includes('id="sheet-title"') && content.includes('data-close'), `${value}: ordinary full-page detail still has its original header`);
  ok(!content.includes('data-item-detail-toggle'), `${value}: embedded details do not expose the catalogue panel control`);
  for (const expanded of [false, true]) {
    const standalone = String(renderer(target, { expandable: true, expanded }));
    ok(standalone.includes(`data-item-detail-toggle aria-expanded="${expanded}"`), `${value}: initial button has an explicit ${expanded ? 'expanded' : 'collapsed'} state`);
  }
}
const css = await readFile(new URL('../dist/ui/app.css', import.meta.url), 'utf8');
// Browser-free layout contracts. Actual panel rectangles, scrollbar counts and
// window.scrollY across open/close still need browser measurements.
const rule = (source, selector) => [...source.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .find(([, selectors]) => selectors.trim() === selector)?.[2] || '';
// The side pane needs 360px left of the 980px sheet, so it starts at 1340px (user decision 2026-11-19).
const desktopCss = css.match(/@container page\s*\(min-width:\s*1340px\)\s*\{([\s\S]*?)\n\}/)?.[1] || '';
ok(/display:\s*none/.test(rule(desktopCss, '.wb-item-toolbar .wb-item-back')), 'wide-screen Back button uses two classes to outrank .button and hide from display and keyboard focus at 1340px');
ok(/overflow:\s*hidden/.test(rule(css, 'html:has(dialog:modal), html:has(dialog:modal) body')), 'all modal dialogs lock page scrolling, including the palette; closing the last modal releases the CSS lock');
ok(/overflow:\s*hidden/.test(rule(css, '.sheet')), 'the dialog itself never owns a scrollbar');
ok(/width:\s*min\(var\(--sheet-width\),\s*100%\)/.test(rule(css, '.sheet')) && /max-width:\s*100%/.test(rule(css, '.sheet')), 'ordinary and wide sheets fit the available viewport width even with a page scrollbar');
ok(/--sheet-width:\s*980px/.test(rule(css, '.sheet.wide')), 'wide warbond sheet keeps its 980px maximum width');
ok(/overflow-y:\s*auto/.test(rule(css, '.sheet-body')), 'ordinary sheets retain their inner scroller');
ok(/overflow:\s*hidden/.test(rule(css, '.sheet-body:has(> .wb-workspace)')), 'warbond workspace disables the redundant sheet-body scroller');
ok(/overflow-y:\s*auto/.test(rule(css, '.wb-bond-pane, .wb-item-pane')), 'each warbond panel owns its vertical scroller');
ok(/grid-template-columns:\s*minmax\(0,\s*1fr\)/.test(rule(css, '.wb-workspace')), 'warbond board occupies the full sheet width');
ok(!/\.sheet[^{}]*\.split[^{}]*\{[^{}]*(?:width\s*:|grid-template-columns\s*:)/.test(css), 'opening an item never changes the sheet width or workspace columns');
ok(!/\.sheet\.split\s+\.wb-(?:hero|info|tile)/.test(css), 'opening an item does not compact the unchanged warbond board');
const desktopPane = rule(desktopCss, '.wb-item-pane');
ok(/position:\s*fixed/.test(desktopPane) && /top:\s*0/.test(desktopPane) && /bottom:\s*0/.test(desktopPane), 'desktop item pane escapes dialog clipping and spans the viewport height');
ok(/--wb-item-width:\s*clamp\(360px,\s*calc\((?:100vw|calc\(100vw \/ var\(--zoom\)\)) - var\(--sheet-width\)\),\s*560px\)/.test(desktopPane) && /width:\s*var\(--wb-item-width\)/.test(desktopPane), 'desktop item pane prefers the free space left of the sheet, clamped between 360px and 560px');
ok(/right:\s*min\(var\(--sheet-width\),\s*calc\((?:100vw|calc\(100vw \/ var\(--zoom\)\)) - var\(--wb-item-width\)\)\)/.test(desktopPane), 'item pane sits immediately left of the sheet and overlaps it when needed to stay on-screen');
ok(/z-index:\s*3/.test(desktopPane) && /border-left:/.test(desktopPane) && /box-shadow:/.test(desktopPane) && /background:\s*var\(--bg-raise\)/.test(rule(css, '.wb-item-pane')), 'item pane paints above the board with the sheet background, its own left border and shadow');
ok(/animation:\s*none/.test(rule(desktopCss, '.sheet[open].split')), 'direct item links and early clicks remove the animated transform that would contain the fixed pane');
const phoneCss = css.slice(css.indexOf('@container page (max-width: 820px)'));
ok(/--sheet-width:\s*(?:100vw|calc\(100vw \/ var\(--zoom\)\))/.test(rule(phoneCss, '.sheet, .sheet.wide')) && /height:\s*(?:92dvh|calc\(92dvh \/ var\(--zoom\)\))/.test(rule(phoneCss, '.sheet, .sheet.wide')), 'bottom sheets keep their full width and 92dvh height');
ok(!/\.wb-item-pane\s*\{[^}]*top:\s*8dvh/.test(phoneCss), 'bottom sheets no longer carry a side-pane overlay: the item opens in place of the board');
const narrowCss = css.match(/@container page\s*\(max-width:\s*1339px\)\s*\{([\s\S]*?)\n\}/)?.[1] || '';
ok(/display:\s*none/.test(rule(narrowCss, '.sheet.split .wb-bond-pane')) && !/position:\s*fixed/.test(rule(css, '.wb-item-pane')), 'below 1340px item details replace the board within the sheet instead of covering it');
for (const language of ['ko', 'en']) {
  setLang(language);
  const ref = resolveWarbondItem('scope-of-authority', 'gear/sightliner');
  const weapon = weaponById.get(ref.id);
  for (const content of [String(weaponDetail(weapon)), String(await itemDetailContent('scope-of-authority', 'gear/sightliner'))]) {
    const sources = content.match(/<div class="sources">([\s\S]*?)<\/div>/)?.[1];
    // No checked date on the site (user decision 2026-12-03); the wiki link stays (its license credit).
    ok(sources?.includes(escape(weapon.source)) && !/\d{4}-\d{2}-\d{2}/.test(sources), `${language}: ordinary and embedded gear sources keep the wiki link, no checked date`);
    ok(!/한국어 이름|나무위키|Korean name|Namuwiki/i.test(sources), `${language}: gear sources omit Korean-name attribution`);
  }
}
setLang('ko');
// The Lumberer Exosuit's weapons are mode tabs (the Epoch now shows its charge as ranges, without tabs).
const modeHtml = String(await itemDetailContent('exo-experts', 'arsenal/lumberer', 'flame'));
ok(modeHtml.includes('data-variant="flame" aria-pressed="true"'), 'embedded stratagem selects URL mode');
ok(modeHtml.includes('href="#/arsenal/lumberer?m=flame"'), 'full-page link preserves mode');
const epochHtml = String(await itemDetailContent('control-group', 'arsenal/epoch'));
ok(!epochHtml.includes('data-variant=') && epochHtml.includes('400~800') && epochHtml.includes('AP 4~5'), 'epoch: no mode tabs, charge shown as ranges');
ok((epochHtml.match(/class="ballistic"/g) ?? []).length === 1 && epochHtml.includes('AP 4~5 / 4~5 / 4~5 / 4~5'), 'epoch: one set of detailed stats with the charge as ranges');
// Weapons with selectable firing modes get the same mode tabs as stratagems. Expected numbers are
// read from the data, so a routine wiki refresh that changes a value or adds a weapon does not fail
// these checks; they only confirm that whatever the data holds is shown in the right panel.
const { num } = await import('../dist/core/explain.js');
const multiMode = Object.entries(personalProfiles).filter(([, profile]) => profile.modes.length > 1);
ok(multiMode.length > 0, 'some weapons have selectable firing modes');
// One panel's text, so a check cannot pass on another mode's numbers.
const panel = (content, id) => content.split(`data-variant-panel="${id}"`)[1]?.split('data-variant-panel=')[0] ?? '';
// A label may carry a tooltip (tips.js tipLabel); the check reads the label itself.
const untip = content => content.replace(/<span class="col-tip"[^>]*>([\s\S]*?)<span class="sr-only">[^<]*<\/span><\/span>/g, '$1');
const shows = (content, label, text) => untip(content).includes(`<dt>${label}</dt><dd class="">${text}`) || untip(content).includes(`<dt>${label}</dt><dd>${text}`);
// The row may start with its damage icon (ico-fire, ico-gas, ico-arc).
const DOT_ROW = /<dt>(?:<span class="ico-[a-z]+" aria-hidden="true"><\/span>)?(?:화상|가스|전기) 피해<\/dt>/;
const hiveWeapon = weaponById.get('hive');
ok(gearStats(hiveWeapon).some(stat => stat.caption === '+ 초소형 미사일 6발'), 'Hive card distinguishes missiles from fragments');
ok(String(weaponDetail(hiveWeapon)).includes('1발당 직격 150 (AP 4) · 폭발 400 (AP 3)'), 'Hive sheet shows damage by delivery');
for (const [id, profile] of multiMode) {
  const w = weaponById.get(id);
  const content = String(weaponDetail(w));
  eq([...content.matchAll(/data-variant="([^"]+)"/g)].map(m => m[1]), profile.modes.map(m => m.id), `${id}: one tab per firing mode`);
  eq((content.match(/data-variant-panel="/g) || []).length, profile.modes.length, `${id}: one panel per firing mode`);
  ok(content.includes(`data-variant="${profile.modes[0].id}" aria-pressed="true"`), `${id}: first mode selected by default`);
  ok(!content.includes('class="compare-table gear-modes"'), `${id}: mode tabs replace the component table`);
  for (const m of profile.modes) {
    const p = panel(content, m.id), extra = w.modeDetails?.[m.id], where = `${id}/${m.id}`;
    if (m.unsupported && !extra) { ok(p.includes(m.unsupported), `${where}: mode without numbers shows its reason`); continue; }
    ok(!p.includes(m.unsupported ?? '\u0000'), `${where}: filled-in mode does not show the calculator's reason`);
    if (!m.unsupported && m.ammoPerShot > 1) {
      const perRound = m.hitCondition?.kind === 'pellets' ? m.hitCondition.max / m.ammoPerShot : 1;
      ok(shows(p, '한 번에 발사', num(m.ammoPerShot)) && p.includes(`모두 맞으면 ${num(m.standard * perRound * m.ammoPerShot)}`), `${where}: rounds fired at once and their total`);
    }
    if (m.id === 'underbarrel') ok(!p.includes('<dt>예비 탄창') && (extra?.rpm != null || !p.includes('<dt>연사')), `${where}: no spare magazines or fire rate borrowed from the main gun`);
    if (extra?.spareRounds != null) ok(p.includes(`예비탄 ${num(extra.spareRounds)}발`), `${where}: own spare rounds`);
    if (extra?.rpm != null) ok(shows(p, '연사', num(extra.rpm)), `${where}: own fire rate`);
    if (extra?.reload != null) ok(shows(p, '재장전', num(extra.reload)), `${where}: own reload`);
    if (extra?.fuel) ok(shows(p, '연료', num(extra.magazine)) && p.includes(`AP ${extra.ap}`) && !p.includes('<dt>직격 피해'), `${where}: fuel and AP, no main-barrel damage`);
    if (extra?.ammoAll) ok(shows(p, '한 번에 발사', num(w.magazine)) && p.includes(num(extra.direct * w.magazine)), `${where}: whole magazine at once and its total`);
    for (const note of extra?.modeNotes ?? []) ok(p.includes(note), `${where}: note shown`);
    eq(DOT_ROW.test(p), extra?.dot?.perSecond != null, `${where}: over-time damage only in the mode it belongs to`);
  }
}
const [pickId, pickProfile] = multiMode[0];
const picked = String(weaponDetail(weaponById.get(pickId), { variant: pickProfile.modes[1].id }));
ok(picked.includes(`data-variant="${pickProfile.modes[1].id}" aria-pressed="true"`) && picked.includes(`data-variant-panel="${pickProfile.modes[0].id}" hidden`), 'weapon detail selects the given mode');
const singles = [...weaponById.values()].filter(w => !(personalProfiles[w.id]?.modes.length > 1));
const arcShown = w => w.splash === 0 && (w.variants ?? []).some(v => v.delivery === 'arc');
for (const w of singles) {
  const content = String(weaponDetail(w));
  ok(!content.includes('data-variant'), `${w.id}: single-mode weapon has no mode tabs`);
  // The Arc grenade shows its arcs as the hit ('아크 피해' with the arc icon), with no component table (user requests 2026-11-26).
  if (arcShown(w)) ok(!content.includes('class="compare-table gear-modes"') && shows(content, '<span class="ico-arc" aria-hidden="true"></span>아크 피해', '100') && content.includes('아크 효과') && !content.includes('폭발 효과'), `${w.id}: arcs as the hit, no component table or blast effect`);
  // Charge and heat states read as 'low~high' in the key stats, as the Epoch does, and the Accelerator Rifle's empty charge
  // stages get no table (user request 2026-11-26); the others keep their component table.
  else if (['loyalist', 'purifier', 'double-edge-sickle'].includes(w.id)) ok(!content.includes('class="compare-table gear-modes"') && /\d~\d/.test(content), `${w.id}: states as a range, no component table`);
  else if (w.id === 'accelerator-rifle') ok(!content.includes('class="compare-table gear-modes"'), `${w.id}: no table of empty charge stages`);
  else if ((w.variants?.length ?? 0) > 1) ok(content.includes('class="compare-table gear-modes"'), `${w.id}: single-mode weapon keeps its component table`);
}
// Mode names are set in personal-profiles.mjs (code, not wiki data).
// The tab text after its mode icon (mode-icons.js: a drawn SVG or a game icon span), if any.
const tabNames = id => [...String(weaponDetail(weaponById.get(id))).matchAll(/data-variant="[^"]+" aria-pressed="\w+">(?:<svg class="mode-icon"[\s\S]*?<\/svg>|<span class="mode-icon"[^>]*><\/span>)?([^<]+)/g)].map(m => m[1]);
const expectedNames = { 'double-freedom': ['기본 사격', '일제 사격'], bushwhacker: ['기본 사격', '일제 사격'], variable: ['기본 사격', '일제 사격', '전탄 발사'], 'missile-pistol': ['비유도', '유도 사격'], warrant: ['비유도', '유도 사격'] };
for (const [id, names] of Object.entries(expectedNames)) if (personalProfiles[id]?.modes.length > 1) eq(tabNames(id), names, `${id} mode names`);
// Notes from wiki prose are optional: a reworded page drops them with a warning, never fails the build.
const weaponsDb = (await import('../db/weapons.js')).weapons;
const datamine = JSON.parse(await readFile(new URL('../db/source/weapons_data.json', import.meta.url), 'utf8')).data;
for (const weapon of ['stoker', 'missile-pistol', 'warrant', 'variable'].map(id => weaponsDb.find(w => w.id === id)).filter(Boolean)) {
  const warnings = [];
  const loose = modeDetails(weapon, datamine, 'reworded page', message => warnings.push(message)).modeDetails ?? {};
  // "Same damage as unguided" comes from the datamine, not the prose, so it stays.
  ok(warnings.length > 0 && Object.values(loose).every(detail => (detail.modeNotes ?? []).every(n => n === '피해는 비유도 사격과 같습니다.')), `${weapon.id}: reworded wiki page leaves the prose notes out with a warning`);
}
const embeddedWeapon = String(await itemDetailContent('ironclad-democracy', 'gear/arbitrator', 'underbarrel'));
ok(embeddedWeapon.includes('data-variant="underbarrel" aria-pressed="true"'), 'embedded weapon selects URL mode');
ok(embeddedWeapon.includes('href="#/gear/arbitrator?m=underbarrel"'), 'full-page link preserves weapon mode');
// Effect badges from the wiki infobox trait list: each traitTags entry shows once, burn never twice. Fire reads
// '인화성'. The details show every tag, the secondaries' '한손' too (user request 2026-12-11; the list leaves it out).
{
  const LABELS = { fire: '인화성', guided: '유도', arc: '아크', stun: '기절', 'charge-up': '차지업', 'one-handed': '한손' };
  for (const w of weaponById.values()) {
    const chips = String(weaponDetail(w)).match(/<div class="chips"[\s\S]*?<\/div>/)?.[0] ?? '';
    for (const tag of w.traitTags ?? []) ok(chips.includes(`>${LABELS[tag]}</span>`), `${w.id}: ${LABELS[tag]} badge shown`);
    ok((chips.match(/>인화성<\/span>/g) || []).length <= 1, `${w.id}: one burn badge at most`);
  }
  // A range written as text ('0~1') shows as it is, not as an unverified number (user report 2026-11-30).
  for (const [id, text] of [['purifier', '0~1'], ['loyalist', '0~0.75'], ['thermite', '9.2~9.8']]) {
    const sheet = String(weaponDetail(weaponById.get(id)));
    ok(sheet.includes(`>${text}<`) , `${id}: extra cell shows ${text}`);
  }
  const base = (await import('../db/weapons.js')).weapons.find(w => w.id === 'liberator');
  eq(playerDetails(base, { throwable_traits: 'Sticky {{*}} Stun' }).traitTags, ['stun'], 'trait list read from the infobox');
  eq(playerDetails(base, { weapon_traits: 'Heavy Armor Penetrating {{*}} Explosive {{*}} Guided' }).traitTags, ['guided'], 'only the badge traits are kept');
  eq(playerDetails(base, { weapon_traits: 'Light Armor Penetrating {{*}} One Handed' }).traitTags, ['one-handed'], 'one-handed trait read from the infobox');
  eq(playerDetails(base, {}).traitTags, [], 'no trait list, no badges');
}
// Warbond chip on weapon and stratagem details: exactly the items a warbond page links, pointing at that item.
{
  const { warbondSources } = await import('../dist/data/warbond-sources.js');
  const { stratagems } = await import('../dist/core/catalog.js');
  const linked = new Map();
  for (const bond of warbonds) for (const page of bond.pages) for (const item of page.items) if (item.ref) linked.set(`${item.ref.view}/${item.ref.id}`, { bond, page: page.number });
  eq(Object.keys(warbondSources).sort(), [...linked.keys()].sort(), 'warbond index lists every linked item');
  for (const [key, { bond, page }] of linked) eq(warbondSources[key], { id: bond.id, name: bond.name, en: bond.en, tier: bond.tier, price: bond.price, page, date: bond.date, ...(bond.unreleased && { unreleased: true }) }, `${key}: index matches the warbond board`);
  const { superstorePages } = await import('../dist/data/superstore.js');
  const sold = new Set(superstorePages.flatMap(page => page.items).filter(item => item.ref && item.ref.view !== 'armor').map(item => `${item.ref.view}/${item.ref.id}`));
  ok(sold.has('gear/sai') && sold.has('gear/warrant'), 'Superstore weapons are found');
  const details = [...[...weaponById.values()].map(w => ['gear', w.id, weaponDetail(w)]), ...stratagems.map(s => ['arsenal', s.id, stratagemDetail(s)])];
  for (const [view, id, html] of details) {
    const chip = String(html).match(/<a class="badge warbond" href="([^"]+)"[^>]*>[\s\S]*?<\/a>/);
    if (sold.has(`${view}/${id}`)) { ok(chip && chip[1] === formatRoute({ view: 'superstore' }) && chip[0].includes('슈퍼 스토어'), `${view}/${id}: Superstore chip`); continue; }
    if (`${view}/${id}` === 'gear/knight') { ok(!chip && String(html).includes('슈퍼 시민 에디션'), 'gear/knight: Super Citizen Edition chip'); continue; }
    const source = warbondSources[`${view}/${id}`];
    if (!source) { ok(!chip, `${view}/${id}: no warbond chip for an item no warbond links`); continue; }
    ok(chip && chip[1] === formatRoute(itemRoute({ id: source.id, query: {} }, `${view}/${id}`)), `${view}/${id}: chip links the item on its warbond board`);
    ok(chip && chip[0].includes(escape(source.name)) && chip[0].includes('무료') === (source.price === 0), `${view}/${id}: chip names the warbond and marks a free one`);
    eq(chip[0].includes('출시 예정'), !!source.unreleased, `${view}/${id}: upcoming gear has a label`);
  }
}
// The full-screen views show complete sections and every mode without disclosure controls.
{
  const options = { expandable: true, expanded: true };
  const coyote = String(weaponDetail(weaponById.get('coyote'), options));
  const oneTwo = String(weaponDetail(weaponById.get('one-two'), options));
  const recoilless = String(stratagemDetail(stratagemById.get('recoilless'), options));
  const airburst = String(stratagemDetail(stratagemById.get('airburst-launcher'), options));
  for (const content of [coyote, oneTwo, recoilless, airburst]) {
    ok(!/<(?:details|summary)\b|data-(?:variant|fire-mode)=/.test(content), 'full screen has no folds or mode selectors');
  }
  ok(coyote.includes('<section class="block ballistic-block">') && coyote.includes('<section class="block gear-block gear-attach-block">'), 'weapon ballistics and attachments are already visible');
  eq((oneTwo.match(/class="item-detail-mode"/g) || []).length, personalProfiles['one-two'].modes.length, 'weapon shows every mode');
  eq((recoilless.match(/class="item-detail-mode"/g) || []).length, stratagemById.get('recoilless').variants.length, 'stratagem shows every mode');
  const airburstItem = stratagemById.get('airburst-launcher');
  eq([...airburst.matchAll(/class="item-detail-mode"><h4>(?:<svg class="mode-icon"[\s\S]*?<\/svg>|<span class="mode-icon"[^>]*><\/span>)?([^<]+)<\/h4>/g)].map(match => match[1]),
    [...airburstItem.variants.map(mode => mode.tab || mode.name), ...airburstItem.firingModes.map(mode => mode.name)],
    'stratagem shows every damage component and firing mode');
  ok(recoilless.includes('<h3>행성 조건과 함선 모듈에 따른 변화</h3>'), 'planet and ship changes are already visible');
}
// Spread choices picked before throwing (Caltrops) show only where the data has them.
for (const w of weaponById.values()) eq(String(weaponDetail(w)).includes('<dt>퍼뜨리기'), Boolean(w.spreadModes?.length), `${w.id}: spread row only with spread choices`);
const caltrops = (await import('../db/weapons.js')).weapons.find(w => w.id === 'caltrops');
if (caltrops) {
  const spreadWarnings = [];
  eq(throwChoices(caltrops, 'reworded page', message => spreadWarnings.push(message)), {}, 'reworded Caltrops page leaves the spread row out');
  eq(spreadWarnings.length, 1, 'and warns once');
}
// Support weapon fire rates, durable damage, magazine and spare ammo: whatever the data holds is
// shown in the stat grid, and nothing otherwise. With tabs, the first grid is the first tab's.
{
  const { stratagems } = await import('../dist/core/catalog.js');
  const { num } = await import('../dist/core/explain.js');
  const shows = (content, label, text) => untip(content).includes(`<dt>${label}</dt><dd>${text}`);
  for (const item of stratagems.filter(s => s.category === 'support' || s.category === 'belt')) {
    // The stat grid, not a firing-mode panel's grid or the cooldown block above it.
    const statsHtml = String(stratagemDetail(item)).replace(/<div class="variant-panel" data-fire-mode-panel[\s\S]*?<\/dl>/g, '')
      .replace(/<section class="block"><h3>재사용 대기시간과 호출<\/h3>[\s\S]*?<\/section>/, '');
    const grid = statsHtml.match(/<dl class="detail-grid">[\s\S]*?<\/dl>/)?.[0] ?? '';
    if (item.rpmModes?.length > 1) ok(shows(grid, '연사 모드', item.rpmModes.map(num).join(' / ')), `${item.id}: selectable fire rates shown`);
    else if (item.rpm != null) ok(shows(grid, '연사', num(item.rpm)), `${item.id}: fire rate shown`);
    else ok(!grid.includes('<dt>연사'), `${item.id}: no fire rate row without a fire rate`);
    const durable = item.variants?.length > 1 ? item.variants[0].durable : item.durable;
    const cells = [['내구 피해', durable], [item.fuel ? '연료' : '용량', item.magazine]];
    for (const [label, value] of cells) {
      if (value != null) ok(shows(grid, label, num(value)), `${item.id}: ${label} ${value} shown`);
      else ok(!grid.includes(`<dt>${label}</dt>`), `${item.id}: no ${label} cell without a value`);
    }
    // Spare ammo is the magazine cell's second line, not a cell of its own.
    const spareLine = item.spareMags != null ? `${item.fuel ? '예비 연료통' : '예비 탄창'} ${num(item.spareMags)}개` : item.spareRounds != null ? (item.countUnit ? `예비 ${num(item.spareRounds)}개` : `예비탄 ${num(item.spareRounds)}발`) : null;
    if (spareLine && item.magazine != null) ok(grid.includes(spareLine) && !grid.includes('<dt>예비 탄창</dt>') && !grid.includes('<dt>예비탄</dt>'), `${item.id}: ${spareLine} under the magazine`);
  }
}
// Firing modes picked on a stratagem weapon (Airburst cluster/flak, W.A.S.P. burst/artillery): one button and
// panel per mode, above the damage stats, showing whatever the data holds.
{
  const { stratagems } = await import('../dist/core/catalog.js');
  const withModes = stratagems.filter(s => s.firingModes?.length);
  ok(withModes.length > 0, 'some stratagems have firing modes');
  for (const item of withModes) {
    const content = String(stratagemDetail(item));
    eq([...content.matchAll(/data-fire-mode="([^"]+)" aria-pressed="(\w+)">(?:<svg class="mode-icon"[\s\S]*?<\/svg>|<span class="mode-icon"[^>]*><\/span>)?([^<]+)/g)].map(m => [m[1], m[2], m[3]]),
      item.firingModes.map((m, i) => [m.id, String(!i), m.name]), `${item.id}: one button per firing mode, first selected`);
    for (const [i, m] of item.firingModes.entries()) {
      const panel = content.split(`data-fire-mode-panel="${m.id}"`)[1]?.split('data-fire-mode-panel=')[0] ?? '';
      ok(panel.startsWith(i ? ' hidden' : ''), `${item.id}/${m.id}: only the first panel is open`);
      for (const row of m.rows) ok(panel.includes(`<dt>${escape(row.label)}</dt>`) && panel.includes(escape(row.value)), `${item.id}/${m.id}: ${row.label} shown`);
      if (m.note) ok(panel.includes(escape(m.note)), `${item.id}/${m.id}: note shown`);
    }
    if (item.firingModesNote) ok(content.includes(escape(item.firingModesNote)), `${item.id}: shared note shown`);
    const modes = content.indexOf('data-fire-modes'), stats = content.indexOf('<dl class="detail-grid">', content.indexOf('</div>', content.lastIndexOf('data-fire-mode-panel')));
    ok(modes > 0 && modes < stats, `${item.id}: modes sit above the damage stats`);
  }
}
setLang('en');
const en = String(await itemDetailContent('scope-of-authority', 'gear/sightliner'));
ok(en.includes('Open full page') && en.includes('Back') && en.includes('Close item details'), 'new toolbar strings have English');
ok(!/[가-힣]/.test(en.split('<div class="sheet-content">')[0]), 'new English toolbar contains no Korean text');
setLang('ko');

const grid = String(listContent());
const ids = [...grid.matchAll(/data-open="([^"]+)"/g)].map(m => m[1]);
eq(ids.length, warbonds.length, 'one card per warbond');
eq((grid.match(/class="grid wb-grid"/g) || []).length, 1, 'one continuous grid');
ok(!grid.includes('wb-tier') && !grid.includes('<section') && !grid.includes('<h2'), 'no tier groups or titles');
const original = new Map(warbonds.map((w, index) => [w.id, index]));
const byId = new Map(warbonds.map(w => [w.id, w]));
const filtered = (...args) => [...String(listContent(...args)).matchAll(/data-open="([^"]+)"/g)].map(m => m[1]);
eq(filtered('', '듄'), ['desert-legionnaires'], 'collaboration name finds the warbond');
eq(filtered('legendary', 'Dune'), ['desert-legionnaires'], 'search combines with the selected tier');
eq(filtered('premium', 'Dune'), [], 'a tier filter can exclude the match');
for (const [sort, field, direction] of [['new', 'date', -1], ['price', 'price', 1], ['medals', 'totalCost', 1], ['items', 'itemCount', -1]]) {
  const values = filtered('', '', sort).map(id => byId.get(id)[field]);
  eq(values.length, warbonds.length, sort + ': every warbond stays on the list');
  ok(values.every((value, index) => !index || value == null || (direction === 1 ? values[index - 1] <= value : values[index - 1] >= value)), sort + ': ordered by ' + field);
}
for (let i = 1; i < ids.length; i++) {
  const a = byId.get(ids[i - 1]), b = byId.get(ids[i]);
  ok(a.date <= b.date, 'oldest release first');
  if (a.date === b.date) ok(original.get(a.id) < original.get(b.id), 'same-day releases keep existing order');
}
for (const tier of ['standard', 'premium', 'legendary']) {
  eq([...String(listContent(tier)).matchAll(/data-open="([^"]+)"/g)].map(m => m[1]), ids.filter(id => byId.get(id).tier === tier), `${tier} chip filters the same ordered grid`);
}

// Small DOM/history doubles exercise the real view lifecycle and click handlers.
// ctx.go intentionally defers update, like the browser's hashchange event.
const savedDocument = globalThis.document, savedHistory = globalThis.history;
const node = () => ({ innerHTML: '', scrollTop: 0, hidden: false, attributes: {}, listeners: {},
  setAttribute(key, value) { this.attributes[key] = value; },
  removeAttribute(key) { delete this.attributes[key]; },
  addEventListener(type, listener) { this.listeners[type] = listener; },
  focus() { this.focused = true; },
  getClientRects() { return [1]; },
});
const root = node(), list = node(), sheet = node();
let listRenders = 0;
Object.defineProperty(list, 'innerHTML', {
  get() { return this.content; },
  set(content) { this.content = content; listRenders++; },
});
let pane = node(), bondPane = node(), closeHandler, entries = [], cursor = 0, pending = false;
const classes = new Set();
sheet.classList = { toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); } };
const controls = { '#wb-list': list, '#wb-q': node(), '#wb-sort': node(), '#wb-count': node() };
root.querySelector = selector => controls[selector] || null;
root.querySelectorAll = () => [];
const links = ['gear/sightliner', 'arsenal/nova'].map(value => ({ ...node(), dataset: { wbItem: value },
  closest(selector) { return selector === '.wb-workspace' || selector === '[data-wb-item]' ? this : null; },
}));
sheet.querySelector = selector => ({ '.wb-item-pane': pane, '.wb-bond-pane': bondPane }[selector] || null);
sheet.querySelectorAll = selector => selector === '[data-wb-item]' ? links : [];
// addEventListener: the weapon detail's charts wire one page listener (warbond-item.js now loads on demand, 2026-12-08).
globalThis.document = { querySelector: selector => selector === '#sheet' ? sheet : null, addEventListener() {} };
const context = {
  route: parseRoute('#/warbonds'),
  go(route) { entries.splice(cursor + 1); entries.push({ hash: formatRoute(route), state: null }); cursor++; pending = true; },
  replace(route) { entries[cursor].hash = formatRoute(route); this.route = parseRoute(entries[cursor].hash); },
  openSheet(content, options) { sheet.innerHTML = String(content); sheet.open = true; classes.clear(); pane = node(); bondPane = node(); closeHandler = options.onClose; },
  closeSheet() { if (!sheet.open) return; sheet.open = false; closeHandler?.(); },
};
const flush = () => { pending = false; context.route = parseRoute(entries[cursor].hash); update(context.route); };
globalThis.history = {
  get state() { return entries[cursor].state; },
  replaceState(value) { entries[cursor].state = value; },
  back() { this.go(-1); },
  go(delta) { cursor += delta; assert(cursor >= 0 && cursor < entries.length); flush(); },
};
const visit = hash => { entries = [{ hash, state: null }]; cursor = 0; context.route = parseRoute(hash); mount(root, context); update(context.route); };
const click = (target, extra = {}) => {
  const event = { target, button: 0, preventDefault() { this.prevented = true; }, ...extra };
  sheet.listeners.click(event);
  if (pending) flush();
  return event;
};
const closeItem = { closest: selector => ['.wb-workspace', '[data-wb-item-close]'].includes(selector) ? closeItem : null };
await preloadWarbondSheet();
try {
  visit('#/warbonds?t=premium');
  eq(listRenders, 1, 'mount renders the filtered list once');
  const card = { dataset: { open: 'scope-of-authority' }, closest() { return this; } };
  root.listeners.click({ target: card }); flush();
  ok(sheet.innerHTML.includes('wb-bond-pane') && sheet.innerHTML.includes('data-wb-item="gear/sightliner"'), 'warbond sheet has embedded item links');
  const preserved = bondPane; bondPane.scrollTop = 480;
  click(links[0]);
  eq(context.route.query.item, 'gear/sightliner', 'item click stays on warbonds');
  ok(classes.has('split') && !pane.hidden, 'item pane is visible within the dialog');
  click(links[1]);
  eq(entries.length, 3, 'switching item replaces the history entry');
  eq(context.route.query.item, 'arsenal/nova', 'second item replaces first');
  eq(bondPane, preserved, 'warbond DOM retained while item changes');
  eq(listRenders, 1, 'opening a board and switching items do not recreate the card grid');
  eq(bondPane.scrollTop, 480, 'page list scroll position retained');
  history.back();
  ok(!context.route.query.item && pane.hidden && !classes.has('split'), 'browser Back closes item first');
  eq(bondPane.scrollTop, 480, 'Back preserves page list scroll position');
  history.go(1); click(closeItem);
  ok(!context.route.query.item && pane.hidden, 'close control after Forward returns to the page list');
  click(links[0]);
  context.closeSheet();
  eq(entries[cursor].hash, '#/warbonds?t=premium', 'closing warbond closes both and returns to filtered grid');
  ok(!sheet.open, 'both panes are closed');

  visit(hash);
  eq(entries.length, 1, 'deep link opens without adding history');
  const modified = click(links[1], { ctrlKey: true });
  ok(!modified.prevented && context.route.query.item === 'gear/sightliner', 'modified clicks keep native link behavior');
  const cancel = { preventDefault() { this.prevented = true; } };
  sheet.listeners.cancel(cancel);
  ok(cancel.prevented && !context.route.query.item && sheet.open, 'Escape on direct item link returns to warbond without leaving site');
  eq(entries.length, 1, 'closing direct item link replaces URL');
  context.closeSheet();
  eq(entries[cursor].hash, '#/warbonds?t=premium', 'closing direct warbond link returns to grid without unrelated history traversal');
  visit('#/warbonds/scope-of-authority');
  bondPane.scrollTop = 720;
  click(links[0]);
  // Model display:none returning zero in a narrow browser.
  bondPane.getClientRects = () => [];
  bondPane.scrollTop = 0;
  click(links[1]);
  click(closeItem);
  eq(bondPane.scrollTop, 720, 'narrow page-list scroll restored even if hiding it reported zero');
  context.closeSheet();
  // A weapon mode in the URL survives a deep link into the item pane (not only stratagem modes).
  visit('#/warbonds/ironclad-democracy?item=gear%2Farbitrator&m=underbarrel');
  for (let i = 0; i < 100 && !pane.innerHTML.includes('data-variant='); i++) await new Promise(resolve => setImmediate(resolve));
  ok(pane.innerHTML.includes('data-variant="underbarrel" aria-pressed="true"'), 'deep link keeps the weapon mode in the warbond item pane');
  context.closeSheet();
  visit('#/warbonds?t=legendary&q=Dune&sort=new');
  const desertCard = { dataset: { open: 'desert-legionnaires' }, closest() { return this; } };
  root.listeners.click({ target: desertCard }); flush();
  eq(context.route.id, 'desert-legionnaires', 'a filtered result opens the matching board');
  context.closeSheet();
  eq(entries[cursor].hash, '#/warbonds?t=legendary&q=Dune&sort=new', 'closing retains search, tier and order');
  eq(controls['#wb-q'].value, 'Dune', 'search text restored');
  eq(controls['#wb-sort'].value, 'new', 'sort control restored');
  // Allow pending lazy detail renders to settle before restoring globals.
  await new Promise(resolve => setImmediate(resolve));
} finally {
  if (savedDocument === undefined) delete globalThis.document; else globalThis.document = savedDocument;
  if (savedHistory === undefined) delete globalThis.history; else globalThis.history = savedHistory;
}
// Every effect the datamine records shows a cell (user request 2026-11-25): each stratagem mode panel shows a direct
// and a blast cell when the records it covers have them, and each gear weapon with direct or blast forces shows its
// cell. Fragments are left out on purpose (user decision 2026-11-19), so a direct force only from fragments (Frag,
// Pineapple, Lure Mine) needs no direct cell.
{
  const { stratagems } = await import('../dist/core/catalog.js');
  const { stratagemStats } = await import('../dist/data/stratagem-stats.js');
  const { personalWeapons } = await import('../dist/data/personal-weapons.js');
  const labelsOf = html => [...html.matchAll(/<dt>(.*?)<\/dt><dd class="force-lines">/g)].map(m => m[1].replace(/<[^>]+>/g, ''));
  const panels = html => { const parts = html.split('data-variant-panel="').slice(1); return parts.length ? parts.map(p => [p.slice(0, p.indexOf('"')), p]) : [['', html]]; };
  for (const item of stratagems) {
    const forces = stratagemStats[item.id]?.forces ?? [];
    if (!forces.length) continue;
    const claimed = (item.variants ?? []).flatMap(v => [v.record ?? []].flat());
    for (const [id, body] of panels(String(stratagemDetail(item)))) {
      const variant = item.variants?.find(v => v.id === id);
      const kinds = new Set(forces.filter(f => !variant || [variant.record ?? []].flat().includes(f.attack) || !claimed.includes(f.attack)).flatMap(f => f.parts.map(p => p.kind)));
      const labels = labelsOf(body);
      if (['direct', 'beam', 'arc', 'spray'].some(k => kinds.has(k))) ok(labels.some(l => /직격|광선|아크|분사/.test(l)), `${item.id} ${id}: direct effect cell`);
      // A blast with no force at all (the De-Escalator's burst) has no cell.
      const blasts = forces.flatMap(f => f.parts).filter(p => p.kind === 'blast' && (p.demo || p.stun || p.push));
      if (kinds.has('blast') && blasts.length) ok(labels.some(l => /폭발 효과/.test(l)), `${item.id} ${id}: blast effect cell`);
    }
  }
  for (const w of personalWeapons) {
    if (arcShown(w)) continue;   // checked with the single-mode weapons above
    const rows = [w, ...(w.variants ?? [])].filter(r => !String(r.id ?? '').startsWith('shrapnel'));
    const labels = labelsOf(String(weaponDetail(w)));
    if (rows.some(r => r.delivery !== 'explosion' && (r.demolition != null || r.stun != null || r.push != null))) ok(labels.some(l => /직격|광선|아크|분사/.test(l)), `${w.id}: direct effect cell`);
    if (rows.some(r => (r.delivery === 'explosion' && (r.demolition != null || r.stun != null || r.push != null)) || r.splashDemolition != null || r.splashStun != null || r.splashPush != null)) ok(labels.some(l => /폭발/.test(l)), `${w.id}: blast effect cell`);
  }
}

// Firing mode icons (mode-icons.js): every listed weapon and mode exists, and its tab and full-screen heading show it.
{
  const { modeIconKeys } = await import('../dist/ui/mode-icons.js');
  const { stratagems } = await import('../dist/core/catalog.js');
  const { personalWeapons } = await import('../dist/data/personal-weapons.js');
  for (const [key, modes] of Object.entries(modeIconKeys)) {
    const [kind, id] = key.split('/');
    const strat = stratagems.find(s => s.id === id);
    // A stratagem's icons mark its stat tabs (variants) or its firing mode block (firingModes).
    const known = kind === 'gear' ? personalProfiles[id]?.modes.map(m => m.id) : (Object.keys(modes).every(m => strat?.firingModes?.some(f => f.id === m)) ? strat.firingModes : strat?.variants)?.map(v => v.id);
    ok(known?.length > 1, `${key}: has firing modes`);
    for (const mode of Object.keys(modes)) ok(known.includes(mode), `${key}: mode ${mode} exists`);
    const item = kind === 'gear' ? personalWeapons.find(w => w.id === id) : stratagems.find(s => s.id === id);
    const panel = String(kind === 'gear' ? weaponDetail(item) : stratagemDetail(item));
    const full = String(kind === 'gear' ? weaponDetail(item, { expanded: true }) : stratagemDetail(item, { expanded: true }));
    ok((panel.match(/class="mode-icon"/g) ?? []).length >= Object.keys(modes).length, `${key}: mode tabs show the icons`);
    ok((full.match(/class="mode-icon"/g) ?? []).length >= Object.keys(modes).length, `${key}: full-screen mode headings show the icons`);
  }
}

console.log(`PASS warbond detail: ${checks} checks (shared details, routes, grid order, history and scroll).`);

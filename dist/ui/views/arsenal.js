// Stratagem catalogue: filter, sort, detail sheet and side-by-side comparison.
import { stratagems, stratagemById, categoryOf, isCarried, apBands, apBandOf, withVariant, variantOf } from '../../core/catalog.js';
import { KINDS, kindOf, matchKinds, CHARGE_RANGE, chargeTop, filterStratagems } from '../../core/stratagem-filter.js';
import { num, strongest } from '../../core/explain.js';
import { shieldRecovery } from '../../core/defense.js';
import { stratagemIcons } from '../../data/stratagem-icons.js';
import { html, raw, render, $, $$, icon, keycaps, external, reloadPrompt } from '../dom.js';
import { blastFigure, blastCaption } from '../blast.js';
import { ballisticsBlock } from '../ballistics-view.js';
import { thrownReach } from '../../core/ballistics.js';
import { recoilSimBlock } from '../recoil-sim.js';
import { strikeSimBlock } from '../strike-sim.js';
import { compareSimsBlock } from '../compare-sims.js';
import { modeIcon } from '../mode-icons.js';
import { detailColumns, detailModeList, detailStatCell, rangeGrid, bindItemSheetActions, afterSheetClose, FEAR_SLOW_NOTE, FORCE_NOTE, durableNote, AP_NOTE, ERGONOMICS_LOW, ergonomicsNote, itemDetailToggle, itemVariantPanel, openItemPanel, openItemSheet, updateItemDetail } from '../item-detail.js';
import { createComparison, compareHead, compareControls, compareAction } from '../comparison.js';
import { stratagemRanges, stratagemTurrets } from '../../data/game-catalog.js';
import { supportProjectileRecords } from '../../data/support-records.js';
// Count units the English edition leaves out ('4 uses' reads as '4'); seconds become 's'.
const UNIT_EN = { '발': '', '회': '', '개': '', '초': 's' };
// Emplacements' rounds for the detailed stats only (user request 2026-11-26), not for the combat range falloff: the
// Grenadier Battlement fires the Grenade Launcher's round, the other two their game data sheet round (ballistics.js).
const DETAIL_RECORDS = { 'hmg-emplacement': { standard: 'E/MG-101_P' }, 'at-emplacement': { standard: 'E/AT-12_P' }, 'grenadier-battlement': { standard: 'GL-21_P' } };
import { warbondChip } from '../warbond-chip.js';
import { bindTips, tipLabel, heatSwapCaption, coolLabel } from '../tips.js';
import { recoilStats, gameErgonomics } from '../recoil-shared.js';
import { chip, placed, chipRow, lowErgonomicsChip } from '../chips.js';
import { HOLE_CONDITIONS, HOLE_TAGS, stratagemHoleTier } from '../hole-tags.js';
import { L, T, lang } from '../../core/i18n.js';
import { timingOf, modulesOn, setModulesOn, sentryLoadOf } from '../../core/modules.js';
import { stratagemEffects } from '../../data/planet-stratagem-effects.js';
import { stratagemStats } from '../../data/stratagem-stats.js';
import { shipModuleSections } from '../../data/ship-module-upgrades.js';
// The ship module tab's counts for the head badge.
const shipModuleCounts = { sections: shipModuleSections.length, modules: shipModuleSections.reduce((n, section) => n + section.modules.length, 0) };
import { vehicleDurability } from '../../data/vehicle-durability.js';

const SORTS = [
  { id: '', name: L('기본 순서', 'Default order') },
  // A first cell that is a blast of its own (directLabel, the Solo Silo's impact) is no direct hit to sort by.
  { id: 'direct', name: L('직격 피해 순', 'Direct damage'), value: item => item.directLabel ? null : chargeTop(item).direct },
  { id: 'splash', name: L('폭발 피해 순', 'Blast damage'), value: item => chargeTop(item).splash },
  { id: 'ap', name: L('관통력 순', 'Penetration'), value: item => chargeTop(item).ap },
  { id: 'reach', name: L('사거리·반경 순', 'Range / radius'), value: item => item.noReach ? null : item.range ?? item.innerRadius ?? item.radius },
];

let root, ctx;
// In-game permit (menu colour) from each stratagem's wiki page (stratagem-stats.js).
const PERMITS = [
  { id: 'offensive', name: L('공격', 'Offensive'), color: '#e0533f' }, { id: 'defensive', name: L('방어', 'Defensive'), color: '#5fae4f' },
  { id: 'supply', name: L('보급', 'Supply'), color: '#3f8fd8' }, { id: 'mission', name: L('임무', 'Mission'), color: '#e6b627' },
];
const permitOf = item => stratagemStats[item.id]?.permit;
// Categories with nothing in the picked type are let go (they are dimmed under it).
const keepKindsInPermit = () => { if (state.p) state.c = state.c.filter(id => stratagems.some(item => kindOf(id).test(item) && permitOf(item) === state.p)); };
// AP bands offered as filters ("unverified AP" is not one).
const AP_FILTERS = apBands.filter(band => band.id !== 'unknown');
const state = { c: [], ap: '', p: '', q: '', sort: '', mod: true, compare: new Set(), detail: null, variant: '', expanded: false };

const subtitle = item => lang === 'en' ? (item.code && !item.en.startsWith(item.code) ? item.code : '') : item.en;
export const iconOf = item => html`<img class="strat-icon" src="${stratagemIcons[item.id]?.src}" alt="" width="44" height="44" loading="lazy" decoding="async">`;

// --- Stats ---------------------------------------------------------------------
function stats(item) {
  const dps = item.damageKind === 'dps';
  const none = item.utility;
  const value = (number, text, zero) => text ? { text } : none ? { text: '—', dim: true } : number == null ? { text: L('미확인', 'Unverified'), dim: true } : number === 0 && zero ? { text: zero, dim: true } : { text: num(number), unit: dps && zero == null ? '/s' : '' };
  // Where the game's targeting range (data/game-catalog.js, user decision 2026-12-02) is not the range shown (the Tesla
  // Tower's arc reach, the Flame Sentry's spray), the caption adds it.
  const detect = stratagemRanges[item.id], reachCaption = detect != null && detect !== item.range ? L(`${item.rangeType ?? ''} · 표적 탐지 ${num(detect)}m`, `${T(item.rangeType ?? '')} · targets from ${num(detect)} m`) : item.rangeType;
  const reach = item.range != null ? { text: num(item.range), unit: 'm', label: L('사거리', 'Range'), caption: reachCaption }
    // With both radii known, the full-damage core is the headline and the falloff edge the caption (user decision 2026-11-23).
    : item.radius != null && item.innerRadius != null ? { text: num(item.innerRadius), unit: 'm', label: L('반경', 'Radius'), caption: blastCaption(item) }
    : item.radius != null ? { text: num(item.radius), unit: 'm', label: L('반경', 'Radius'), caption: L('폭발 외곽 반경', 'Outer blast radius') }
    : { text: item.rangeLabel || L('미확인', 'Unverified'), dim: !item.rangeLabel || item.rangeLabel === '미확인', label: L('범위', 'Area'), caption: item.rangeNoteShort };
  const kind = hitKind(item);
  const hitName = dps ? (kind === 'beam' ? L('광선 피해', 'Beam damage') : kind === 'spray' && streamOf(item) === 'fire' ? L('화염 피해', 'Fire damage') : L('지속 피해', 'Damage/s'))
    : { arc: L('아크 피해', 'Arc damage'), spray: L('입자 피해', 'Particle damage'), beam: L('광선 피해', 'Beam damage') }[kind] ?? (item.directLabel ? T(item.directLabel) : L('직격 피해', 'Direct damage'));
  // Arc and beam hits carry their damage icon, as the continuous ones do (user request 2026-11-26).
  // With no projectile hit, the first cell can hold a smaller blast of its own (the Solo Silo's impact, user request
  // 2026-12-11): its name and the blast icon.
  const hitIcon = dps ? streamOf(item) : { arc: 'arc', beam: 'laser', spray: '' }[kind] ?? (item.directLabel ? 'blast' : item.direct > 0 ? 'ballistic' : '');
  // A grenade whose burst is a ring of arcs (De-Escalator) names its second cell for them.
  const splashName = item.splashKind === 'arc' ? L('아크 피해', 'Arc damage') : L('폭발 피해', 'Blast damage');
  return [
    // A hit with no caption of its own says when it lands in full, as the gear's does (user request 2026-11-26).
    { label: hitName, icon: hitIcon, caption: item.directNoteShort || (none ? L('지원 장비', 'Utility gear') : dps ? L('초당', 'Per second') : item.unit || (item.direct > 0 ? L('관통이 장갑보다 높을 때 들어가는 피해', 'Damage when penetration beats the armor') : '')), ...value(item.direct, item.directText) },
    { label: splashName, icon: item.splashKind === 'arc' ? 'arc' : item.splash > 0 ? 'blast' : '', caption: item.splashNoteShort || (item.splash > 0 ? item.innerRadius != null ? L(`반경 ${num(item.innerRadius)}m`, `${num(item.innerRadius)} m radius`) : L('중심부 최대', 'Max at center') : ''), ...value(item.splash, item.splashText, L('없음', 'None')) },
    { label: L('관통', 'Penetration'), caption: item.apNoteShort || (item.ap != null ? apBandOf(item).name + (item.splashAp != null && item.splashAp !== item.ap ? ` · ${splashName} AP ${item.splashAp}` : '') : ''),
      ...(item.ap != null ? { text: `AP ${item.ap}${item.splashAp != null && item.splashAp !== item.ap ? `/${item.splashAp}` : ''}` } : { text: none ? '—' : L('미확인', 'Unverified'), dim: true }) },
    { caption: reach.caption, ...reach },
  ];
}

// Card cells are narrow: an unverified value shows as "?" there in English.
const cellText = stat => lang === 'en' && stat.dim && stat.text === 'Unverified' ? '?' : stat.text;
// A card shows only numbers that say something (user request 2026-11-27): no 'none' blast cell, no direct 0 on a
// pure blast, no reach that is unverified or only a word. Room left goes to the fire rate and the capacity. Gear with no
// attack shows its own numbers (extra stats, call-in time, limited uses, health) and no row when it has none.
const statRow = item => {
  if (item.utility) return statRowOf(utilityCells(item));
  const charge = CHARGE_RANGE.has(item.id) && item.variants?.length > 1;
  const [hit, blast, ap, reach] = summaryStats(item);
  // A cell that is only words ('탄종별 상이', '가스 효과') is cut off on a card: left to the details.
  const numeric = text => /\d/.test(text ?? '');
  const hasBlast = numeric(item.splashText) || !item.splashText && item.splash > 0 || charge && !blast.dim;
  const hasHit = item.directText ? numeric(item.directText) : item.direct > 0 || charge;
  const cells = [
    ...(hasHit ? [hit] : []),
    ...(hasBlast ? [blast] : []),
    ap,
    ...(reach.unit && !reach.dim && !item.noReach ? [reach] : []),
  ];
  // Selectable fire rates show their highest (the card cell is too narrow for the range).
  const modes = item.rpmModes?.length > 1;
  const rate = modes ? item.rpmModes.at(-1) : item.rpm;
  if (cells.length < 4 && rate != null) cells.push({ label: modes ? L('최대 연사', 'Max rate') : L('연사', 'Fire rate'), text: num(rate), unit: L('/분', '/min') });
  // The Breakthrough's shield bash (user request 2026-11-27).
  const bash = item.extraStats?.find(stat => stat.label === '방패 타격');
  if (cells.length < 4 && bash) cells.push({ label: L('방패 타격', 'Shield bash'), text: num(bash.value) });
  if (cells.length < 4 && item.magazine > 1) cells.push({ label: item.fuel ? L('연료', 'Fuel') : item.gas ? L('가스', 'Gas') : L('용량', 'Capacity'), text: num(item.magazine), unit: item.fuel || item.gas || item.countUnit ? '' : L('발', '') });
  return statRowOf(cells);
};
// Jump and hover packs show their recharge, shields what they hold (user request 2026-11-27): an energy shield's
// capacity, a ballistic shield's own health.
function utilityCells(item) {
  const timing = timingOf(item), body = stratagemStats[item.id]?.body, recharge = stratagemStats[item.id]?.times?.recharge;
  const guard = item.defense?.type === 'energy' ? { label: L('보호막 용량', 'Shield capacity'), value: item.defense.shield?.capacity }
    : item.defense?.type === 'ballistic' ? { label: L('방패 체력', 'Shield health'), value: item.defense.body?.hp } : null;
  return [
    ...(item.extraStats ?? []).filter(stat => typeof stat.value === 'number').slice(0, 2).map(stat => ({ label: T(stat.label), text: num(stat.value), unit: lang === 'en' ? UNIT_EN[stat.unit] ?? T(stat.unit ?? '') : stat.unit ?? '' })),
    ...(recharge != null ? [{ label: L('재충전', 'Recharge'), text: num(recharge), unit: L('초', 's') }] : []),
    ...(guard?.value != null ? [{ label: guard.label, text: num(guard.value) }] : []),
    ...(timing?.callIn > 0 ? [{ label: L('호출', 'Call-in'), text: num(timing.callIn), unit: L('초', 's') }] : []),
    ...(typeof timing?.uses === 'number' ? [{ label: L('사용 횟수', 'Uses'), text: num(timing.uses), unit: L('회', '') }] : []),
    ...(body?.health != null && !body.drone ? [{ label: L('체력', 'Health'), text: num(body.health) }] : []),
  ].slice(0, 4);
}
const statRowOf = cells => cells.length ? html`<dl class="stat-row" style="--cols:${cells.length}">${cells.map(stat => html`<div><dt>${stat.label}</dt><dd class="${stat.dim ? 'dim' : ''}" title="${stat.dim ? stat.text : ''}">${cellText(stat)}${stat.unit ? html`<small>${stat.unit}</small>` : ''}</dd></div>`)}</dl>` : '';

// One-line numbers for a mode, used on cards and in the comparison table.
function variantBrief(item, variant) {
  const v = withVariant(item, variant);
  const parts = [`${L('직격 피해', 'Direct damage')} ${T(v.directText) || num(v.direct)}`];
  if (v.splashText) parts.push(T(v.splashText));
  else if (v.splash > 0) parts.push(`${L('폭발 피해', 'Blast damage')} ${num(v.splash)}`);
  parts.push(`AP ${v.ap}${v.splashAp != null && v.splashAp !== v.ap ? `/${v.splashAp}` : ''}`);
  if (v.radius != null && v.innerRadius != null) parts.push(`${L('반경', 'radius')} ${num(v.innerRadius)}m`);
  else if (v.radius != null) parts.push(`${L('외곽', 'outer')} ${num(v.radius)}m`);
  return parts.join(' · ');
}

// Cards show the other modes under the main numbers; long shell lists collapse to names.
function cardModes(item) {
  const variants = item.variants || [];
  if (variants.length < 2) return '';
  const rest = variants.slice(1);
  if (rest.length > 2) return html`<span class="card-modes" data-kind="${item.variantKind || 'modes'}"><span><b>${L(`${variants.length}종`, `${variants.length} modes`)}</b> ${variants.map(v => T(v.tab || v.name)).join(' · ')}</span></span>`;
  return html`<span class="card-modes" data-kind="${item.variantKind || 'modes'}">${rest.map(v => html`<span><b>${v.tab || v.name}</b> ${variantBrief(item, v)}</span>`)}</span>`;
}

// Cooldown in seconds at the right end of the stratagem code row, following the ship module choice.
// Cooldowns show whole seconds (user decision 2026-11-19); call-in and rearm keep their decimals.
const seconds = value => `${num(Math.round(value))}${L('초', 's')}`;
function cardCooldown(item) {
  const cooldown = timingOf(item)?.cooldown;
  if (cooldown == null) return '';
  const label = modulesOn() ? L('재사용 대기시간 · 함선 모듈 적용', 'Cooldown with ship modules') : L('재사용 대기시간 · 함선 모듈 미적용', 'Cooldown without ship modules');
  return html`<span class="card-cooldown" title="${label}" aria-label="${label} ${seconds(cooldown)}">${seconds(cooldown)}</span>`;
}

const comparison = createComparison({ state, byId: stratagemById, name: item => item.name, content: comparisonContent, label: L('스트라타젬 비교', 'Stratagem comparison') });

function card(item) {
  const selected = state.compare.has(item.id);
  return html`<article class="card ${selected ? 'selected' : ''}" style="--cat:${categoryOf(item.category).color}" data-id="${item.id}">
    <button class="card-open" type="button" data-open="${item.id}" aria-label="${item.name} ${L('자세히 보기', 'details')}">
      <div class="card-head">${iconOf(item)}<div><h3>${item.name}</h3><p class="en">${subtitle(item)}</p></div></div>
      <div class="card-keys">${item.input ? keycaps(item.input) : html`<span>${categoryOf(item.category).name}</span>`}${cardCooldown(item)}</div>
      <p class="summary">${item.summary}</p>
      ${statRow(item)}
      ${cardModes(item)}
    </button>
    ${comparison.button(item.id)}
  </article>`;
}

// --- Filtering -------------------------------------------------------------------
function visibleItems() {
  const allowed = state.p ? stratagems.filter(item => permitOf(item) === state.p) : stratagems;
  let items = filterStratagems(state, allowed);
  const sort = SORTS.find(item => item.id === state.sort);
  if (sort?.value) items = [...items].sort((a, b) => (sort.value(b) ?? -1) - (sort.value(a) ?? -1));
  return items;
}

function syncUrl() {
  if (state.tab === 'modules') { ctx.replace({ view: 'arsenal', query: { tab: 'modules', u: shipModule.focus, q: shipModule.q, plan: shipModule.plan } }); return; }
  ctx.replace({ view: 'arsenal', id: state.detail, query: { c: state.c.join(','), ap: state.ap, p: state.p, q: state.q, sort: state.sort, mod: state.mod ? '' : 'off', m: state.detail ? state.variant : '', full: state.expanded ? '1' : '' } });
}

// --- Tabs: the catalogue and the ship modules (ship-modules.js, loaded on demand) ----------------
const LEDES = {
  browse: '',
  // Each upgrade's wiki page requires the one before it in its section, so a section unlocks tier by tier.
  modules: L('슈퍼 구축함의 여섯 부서에 샘플과 요청 신청서를 사용해서 업그레이드하는 영구 강화입니다. 부서마다 1단계부터 차례로 해금할 수 있습니다.', 'Permanent Super Destroyer upgrades in six sections, paid for with samples and Requisition Slips. Each section unlocks in order, from tier 1 up.'),
};
const shipModule = { focus: '', q: '', plan: '' };
let modulesUi = null;
async function renderModules() {
  const panel = $('#arsenal-modules', root);
  if (!modulesUi) {
    render(panel, html`<p class="faint" style="padding:24px 0">${L('함선 모듈 목록을 불러오는 중…', 'Loading the ship modules...')}</p>`);
    modulesUi = import('./ship-modules.js').catch(error => { modulesUi = null; throw error; });
  }
  const module = await modulesUi;
  if (state.tab !== 'modules' || !panel.isConnected || document.body.dataset.view !== 'arsenal') return;
  module.renderModules(panel, { state: shipModule, onChange: syncUrl, toast: ctx.toast });
}
function showTab() {
  for (const button of $$('[data-tab-pick]', root)) button.setAttribute('aria-pressed', String(button.dataset.tabPick === state.tab));
  $('#arsenal-lede', root).textContent = LEDES[state.tab];
  // The count badge of the head, as on the enemy page (user request 2026-11-26).
  $('#arsenal-tally', root).textContent = state.tab === 'modules'
    ? L(`부서 ${shipModuleCounts.sections}곳 · 모듈 ${shipModuleCounts.modules}개`, `${shipModuleCounts.sections} sections · ${shipModuleCounts.modules} upgrades`)
    : L(`스트라타젬 ${stratagems.length}종`, `${stratagems.length} stratagems`);
  $('#arsenal-browse', root).hidden = state.tab !== 'browse';
  $('#arsenal-modules', root).hidden = state.tab !== 'modules';
  // Offer a page reload if the module failed to load.
  if (state.tab === 'modules') renderModules().catch(error => {
    console.error(error);
    if (state.tab !== 'modules' || document.body.dataset.view !== 'arsenal') return;
    render($('#arsenal-modules', root), reloadPrompt(L('함선 모듈 목록을 불러오지 못했습니다.', 'The ship modules could not be loaded.')));
  });
  else renderList();
}

// What the list on screen was drawn from: opening or closing an item's details changes the address only, so the list
// behind stays as it is (compare buttons are updated in place).
let drawnList = '';
const listKey = () => JSON.stringify([state.c, state.ap, state.p, state.q, state.sort, state.mod]);
function renderList() {
  drawnList = listKey();
  const items = visibleItems();
  // A sort that cannot reorder this list (no item here has the value, or all share one) is greyed out: among the
  // expendables 'direct damage' left the order as it was.
  for (const option of $('#arsenal-sort', root).options) {
    const sort = SORTS.find(item => item.id === option.value);
    option.disabled = Boolean(sort?.value) && new Set(items.map(item => sort.value(item) ?? -1)).size < 2;
  }
  // The type (permit) comes first: the categories under it count only its stratagems (user request 2026-11-27); a
  // category with none of them stays, dimmed with 0, so the chips do not move (user decision 2026-12-08).
  const catCounts = new Map();
  let total = 0, catAll = 0;
  for (const item of stratagems) {
    if (state.p && permitOf(item) !== state.p) continue;
    catAll++;
    if (matchKinds(item, state.c)) total++;
    for (const kind of KINDS) if (kind.test(item)) catCounts.set(kind.id, (catCounts.get(kind.id) || 0) + 1);
  }
  for (const chip of $$('[data-cat]', root)) {
    const n = chip.dataset.cat ? (catCounts.get(chip.dataset.cat) || 0) : catAll;
    chip.querySelector('.count').textContent = n;
    chip.classList.toggle('is-empty', !n);
  }
  $('#arsenal-count').innerHTML = html`<span>${state.ap === 'unknown' ? L('관통 미확인 · ', 'Unverified AP · ') : ''}${L(html`<b>${items.length}</b>개 표시 · 전체 ${total}개`, html`Showing <b>${items.length}</b> of ${total}`)}</span>`.toString();
  render($('#arsenal-grid'), items.length ? items.map(card) : html`<div class="empty" style="grid-column:1/-1"><h3>${L('맞는 스트라타젬이 없습니다', 'No matching stratagems')}</h3><p>${L('검색어를 줄이거나 필터를 해제해 보세요.', 'Try a shorter search or clear the filters.')}</p><button class="button" type="button" data-reset>${L('필터 초기화', 'Reset filters')}</button></div>`);
  for (const chip of $$('[data-cat]', root)) chip.setAttribute('aria-pressed', String(chip.dataset.cat ? state.c.includes(chip.dataset.cat) : !state.c.length));
  for (const chip of $$('[data-ap]', root)) chip.setAttribute('aria-pressed', String(chip.dataset.ap === state.ap));
  for (const chip of $$('[data-permit]', root)) chip.setAttribute('aria-pressed', String(chip.dataset.permit === state.p));
  for (const chip of $$('[data-mod]', root)) chip.setAttribute('aria-pressed', String((chip.dataset.mod === 'on') === state.mod));
  $('[data-reset-inline]', root).hidden = !state.c.length && !state.ap && !state.p && !state.q && !state.sort;
  comparison.renderTray();
}


// --- Detail sheet ------------------------------------------------------------------
function defenseBlock(item) {
  const d = item.defense;
  if (!d) return '';
  const rows = [];
  const add = (label, value, unit = '', caption = '') => rows.push({ label, value, unit, caption });
  const s = L('초', 's');
  if (d.type === 'energy') {
    const shield = d.shield || {};
    add(L('보호막 용량', 'Shield capacity'), num(shield.capacity), '', L('장치 체력과 별개', 'Separate from device health'));
    add(L('재생 속도', 'Regeneration'), num(shield.regeneration), L('/초', '/s'));
    add(L('피격 후 재생 대기', 'Regen delay after a hit'), shield.hitDelay <= 0.01 ? L('즉시', 'Instant') : num(shield.hitDelay), shield.hitDelay <= 0.01 ? '' : s, L('일부만 깎였을 때', 'When only partly depleted'));
    if (shield.regeneratesAfterDepletion === false) add(L('완전히 깨진 뒤', 'Once fully broken'), L('재생 안 됨', 'No regen'), '', L('장비 수명 안에 복구되지 않음', 'Does not recover within its lifetime'));
    else {
      add(L('완전히 깨진 뒤 대기', 'Delay once fully broken'), num(shield.depletedDelay), s);
      const full = shieldRecovery(d, 0);
      add(L('0 → 가득 회복', '0 → full recovery'), full ? num(full.total) : L('미확인', 'Unverified'), full ? s : '', full ? L(`대기 ${num(full.delay)}초 + 재생 ${num(full.filling)}초`, `${num(full.delay)}s delay + ${num(full.filling)}s regen`) : '');
    }
    add(L(`${d.bodyLabel || '장치 본체'} 체력`, `${T(d.bodyLabel) || 'Device body'} health`), d.body?.hp != null ? num(d.body.hp) : L('미확인', 'Unverified'), '', d.body?.armor != null ? L(`장갑 ${d.body.armor}`, `Armor ${d.body.armor}`) : '');
    if (d.lifetime != null) add(L('지속시간', 'Duration'), d.lifetime === 'unlimited' ? L('제한 없음', 'Unlimited') : num(d.lifetime), d.lifetime === 'unlimited' ? '' : s);
    if (shield.radius != null) add(L('보호 반경', 'Shield radius'), num(shield.radius), 'm', shield.coverage || '');
    else if (shield.coverage) add(L('보호 방향', 'Coverage'), shield.coverage);
  } else {
    add(L('본체 체력', 'Body health'), num(d.body?.hp), '', L(`장갑 ${d.body?.armor ?? '?'} · 내구도 ${d.body?.durability ?? '?'}%`, `Armor ${d.body?.armor ?? '?'} · durability ${d.body?.durability ?? '?'}%`));
    if (d.replacement === 'new-call') add(L('파괴되면', 'When destroyed'), L('재호출', 'Call in again'), '', L('수리되지 않음', 'Cannot be repaired'));
  }
  return html`<section class="block"><h3>${L('방어 성능', 'Defense')}</h3>
    <dl class="detail-grid">${rows.map(row => html`<div><dt>${row.label}</dt><dd class="${/\d/.test(row.value) ? '' : 'dim'}">${row.value}${row.unit ? html`<small>${row.unit}</small>` : ''}</dd>${row.caption ? html`<div class="caption">${row.caption}</div>` : ''}</div>`)}</dl>
    ${d.notes?.length ? html`<ul class="notes" style="margin-top:10px">${d.notes.map(note => html`<li>${note}</li>`)}</ul>` : ''}
  </section>`;
}

// A cell or row that names a fragment or bomblet record (thrown) shows how far those can land (core/ballistics.js
// thrownReach; user request 2026-12-23).
const aboutReach = record => L(`약 ${num(thrownReach(record))}`, `About ${num(thrownReach(record))}`);
// Measured spread of sub-munitions: big numbers first, then the conditions behind them.
function spreadBlock(item) {
  const s = item.spread;
  if (!s) return '';
  return html`<section class="block"><h3>${s.title}</h3>
    <dl class="detail-grid">${s.rows.map(row => html`<div><dt>${row.label}</dt><dd>${row.thrown ? aboutReach(row.thrown) : row.value}<small>${L(row.unit, row.unit === '개' ? '' : row.unit)}</small></dd><div class="caption">${row.caption}</div></div>`)}</dl>
    <ul class="notes" style="margin-top:10px">${s.notes.map(note => html`<li>${note}</li>`)}</ul>
    <p class="faint" style="font-size:12.5px;margin-top:8px">${s.source}</p>
  </section>`;
}

// Durable damage, magazine and spare ammo from the datamine (see data-support.js).
// Time to cool down after firing up to the overheat point (stratagem-stats.js coolSeconds; user request 2026-12-14),
// after '과열까지' wherever that cell is (the Laser Sentry's is an extra stat).
const coolCell = item => {
  const { coolSeconds: cool, coolDelay: delay } = stratagemStats[item.id]?.heat ?? {};
  return cool != null ? statCell({ label: coolLabel(delay != null), text: num(cool), unit: L('초', 's'),
    ...(delay != null && { caption: L(`발사 후 대기 ${num(delay)}초`, `${num(delay)} s wait after firing`) }) }) : '';
};
function refillCell(item, cell) {
  const refill = stratagemStats[item.id]?.refill;
  if (!refill) return '';
  const unit = item.countUnit ? L('개', '') : item.spareRounds != null ? L('발', ' rounds') : item.fuel || item.gas ? (item.spareMags != null ? L('개', '') : '') : L('탄창', ' mags');
  // Only an ammo box value on the page (the Apex): that one alone.
  if (refill.supply == null) return cell(L('탄약 상자', 'Ammo box'), num(refill.ammo), unit, '');
  return cell(L('보급 상자', 'Supply box'), num(refill.supply), unit, refill.ammo != null ? L(`탄약 상자 ${num(refill.ammo)}${unit}`, `Ammo box ${num(refill.ammo)}${unit}`) : '');
}
function ammoCells(item) {
  const heat = stratagemStats[item.id]?.heat;
  const cell = (label, text, unit, caption) => html`<div><dt>${label}</dt><dd>${text}${unit ? html`<small>${unit}</small>` : ''}</dd>${caption ? html`<div class="caption">${caption}</div>` : ''}</div>`;
  // Spare ammo is the magazine cell's second line (user request 2026-11-24), as in the gear details.
  const pack = item.spareFromBackpack ? L('(탄약 배낭)', ' (in the backpack)') : '';
  const spare = item.spareMags != null ? (item.fuel ? L(`예비 연료통 ${num(item.spareMags)}개`, `${num(item.spareMags)} spare tanks`) : item.gas ? L(`예비 가스통 ${num(item.spareMags)}개`, `${num(item.spareMags)} spare canisters`) : L(`예비 탄창 ${num(item.spareMags)}개`, `${num(item.spareMags)} spare magazines`)) + pack
    : item.spareRounds != null ? (item.countUnit ? L(`예비 ${num(item.spareRounds)}개`, `${num(item.spareRounds)} spare`) : L(`예비탄 ${num(item.spareRounds)}발`, `${num(item.spareRounds)} spare rounds`)) + pack
    // A weapon that never reloads says so instead.
    : item.noReload === 'backpack' ? (item.fuel ? L('연료 배낭에서 바로 공급 · 재장전 없음', 'Fed straight from the fuel backpack · no reload') : L('탄약 배낭에서 바로 공급 · 재장전 없음', 'Fed straight from the ammo backpack · no reload'))
    : item.noReload === 'expendable' ? L('재장전 없음 · 다 쓰면 버림', 'No reload · thrown away when empty') : '';
  // An emplacement's own line (data-equipment.js ammoNote): its guns and that it never reloads.
  const ownNote = item.ammoNote ? T(item.ammoNote) : '';
  return [
    // durableText: a range in place of one number (Railgun Unsafe Mode).
    item.durable != null ? cell(tipLabel(L('내구 피해', 'Durable damage'), item.durableText ? durableNote() : durableNote(item.direct, item.durable)), item.durableText ?? num(item.durable), item.damageKind === 'dps' ? '/s' : '', L('단단한 부위에 들어가는 피해', 'Damage against durable parts')) : '',
    item.magazine != null ? cell(item.fuel ? L('연료', 'Fuel') : item.gas ? L('가스', 'Gas') : L('용량', 'Capacity'), num(item.magazine), item.fuel || item.gas ? '' : item.countUnit ? L('개', '') : L('발', ''), [ownNote, spare].filter(Boolean).join(' · ')) : '',
    item.magazine == null && item.spareMags != null ? cell(item.fuel ? L('예비 연료통', 'Spare tanks') : L('예비 탄창', 'Spare magazines'), num(item.spareMags), L('개', ''), L('최대 보유', 'Maximum carried')) : '',
    item.magazine == null && item.spareRounds != null ? cell(L('예비탄', 'Spare rounds'), num(item.spareRounds), L('발', ''), L('최대 보유', 'Maximum carried')) : '',
    // What a supply box gives back, the ammo box's in the caption (wiki infobox, user request 2026-12-21): rounds,
    // magazines, tanks or charges as the weapon counts its spares.
    refillCell(item, cell),
    // Beam weapons that heat up (datamine heatdata, stratagem-stats.js): how long they fire in a row before
    // overheating; a support weapon then swaps a heat sink, the Laser Sentry burns out and self-destructs.
    // The caption holds only the warm-up (data-support.js warmUp: the Laser Cannon's 0.5 s); the spare heat sinks are a
    // cell of their own, '예비 탄창' (user request 2026-12-12). An item with its own '과열까지' cell (the Laser Sentry's
    // measured 31 s, data-equipment.js) shows only that one.
    heat && !item.extraStats?.some(extra => extra.label === '과열까지') ? cell(L('과열까지', 'Until overheat'), num(heat.seconds), L('초', 's'),
      [item.warmUp != null ? L(`발사 전 예열 ${num(item.warmUp)}초`, `${num(item.warmUp)} s warm-up before firing`) : '',
        heat.heatsinks == null ? L('과열되면 자폭', 'Self-destructs when it overheats') : ''].filter(Boolean).join(' · ')) : '',
    heat?.heatsinks != null ? cell(L('예비 탄창', 'Spare magazines'), num(heat.heatsinks), L('개', '')) : '',
  ];
}

// Reload tags beside the hole tag (user request 2026-11-24): the Stationary Reload trait, and a teammate's assisted reload.
// Support weapon reload from the wiki infobox (stratagem-stats.js reload): from empty, with rounds left, by a teammate
// from the backpack, a clip-fed weapon's clips, and the Stationary Reload trait (user request 2026-11-24).
function reloadCell(item) {
  const r = stratagemStats[item.id]?.reload;
  if (!r || (r.time == null && r.tactical == null)) return '';
  const s = L('초', 's');
  // With ship modules on, the wiki's upgraded values (Payroll Management System, -10%); off, the base ones.
  const on = modulesOn();
  const v = key => on ? r[`${key}Upgraded`] ?? r[key] : r[key];
  const main = r.time != null ? 'time' : 'tactical';
  // The base time and the module's cut are a tooltip on the cell's label (reloadModuleNote, user request 2026-11-25),
  // not in the caption.
  const parts = [
    !on ? L('함선 모듈 미적용', 'Without ship modules') : '',
    // Emptying first is faster on a heat weapon: an overheated heat sink pops out by itself (Laser Cannon).
    r.time != null && r.tactical != null && r.time < r.tactical ? (stratagemStats[item.id]?.heat ? heatSwapCaption(num(v('tactical')))
      : L(`탄창을 비웠을 때 · 전술 재장전 ${num(v('tactical'))}초(비우고 장전하는 쪽이 더 빠름)`, `From empty · tactical reload ${num(v('tactical'))}s (emptying first is faster)`))
    : r.time != null && r.tactical != null ? (r.time === r.tactical ? L('전술 재장전 없음', 'No tactical reload') : L(`전술 재장전 ${num(v('tactical'))}초`, `Tactical reload ${num(v('tactical'))}s`)) : r.time == null ? L('전술 재장전', 'Tactical reload') : L('탄창을 비웠을 때', 'From empty'),
    // Only the clip-fed Autocannon (the one with a per-clip assisted time) loads by clip; the others load round by round.
    r.clipFirst != null ? (r.assistedPerClip != null ? L(`클립 하나씩 장전 ${num(v('clipFirst'))}초, 다음 클립 ${num(v('clipRest'))}초`, `Clip by clip: ${num(v('clipFirst'))}s, then ${num(v('clipRest'))}s each`)
      : L(`한 발씩 장전 ${num(v('clipFirst'))}초, 다음 발 ${num(v('clipRest'))}초`, `Round by round: ${num(v('clipFirst'))}s, then ${num(v('clipRest'))}s each`)) : '',
    r.assisted != null ? L(`동료가 장전하면 ${num(r.assisted)}초`, `${num(r.assisted)}s when a teammate loads it`) : r.assistedPerClip != null ? L(`동료가 장전하면 클립당 ${num(r.assistedPerClip)}초`, `${num(r.assistedPerClip)}s a clip when a teammate loads it`) : '',
    // Stationary reload is a chip already (reloadBadges), not repeated here (user request 2026-11-27).
  ].filter(Boolean).map((part, i) => i ? [' · ', part] : part); // an array, so the tooltip's markup stays markup
  const note = reloadModuleNote(item);
  return html`<div><dt>${note ? tipLabel(L('재장전', 'Reload'), note) : L('재장전', 'Reload')}</dt><dd>${num(v(main))}<small>${s}</small></dd><div class="caption">${parts}</div></div>`;
}

// Fire rate from the wiki infobox, or the rates the player picks between.
function rateCell(item) {
  if (item.rpmModes?.length > 1) return html`<div><dt>${L('연사 모드', 'Fire rate modes')}</dt><dd>${item.rpmModes.map(num).join(' / ')}</dd><div class="caption">${L('분당 발수 · 골라서 사용', 'Rounds per minute · pick one')}</div></div>`;
  if (item.rpm == null) return '';
  return html`<div><dt>${L('연사', 'Fire rate')}</dt><dd>${num(item.rpm)}</dd><div class="caption">${item.rpmNote ? T(item.rpmNote) : L('분당 발수', 'Rounds per minute')}</div></div>`;
}
// Modes picked on the weapon that change how it fires or detonates (Airburst cluster/flak,
// W.A.S.P. burst/artillery). Each mode lists its own facts; the damage stats stay below.
function firingModesBlock(item, expanded = false) {
  const modes = item.firingModes;
  if (!modes?.length) return '';
  const unit = value => value === '발' || value === '개' ? L(value, '') : value;
  const modeRows = mode => html`<dl class="detail-grid">${mode.rows.map(row => html`<div><dt>${row.label}</dt><dd class="${/\d/.test(row.value) ? '' : 'dim'}">${row.value}${row.unit ? html`<small>${unit(row.unit)}</small>` : ''}</dd>${row.caption ? html`<div class="caption">${row.caption}</div>` : ''}</div>`)}</dl>
    ${mode.note ? html`<p class="variant-note">${mode.note}</p>` : ''}`;
  const note = item.firingModesNote ? html`<p class="variant-note">${item.firingModesNote}</p>` : '';
  // Called the firing mode, like the mode tabs, with the weapon wheel's icons (user request 2026-11-25).
  if (expanded) return html`${detailModeList(L('발사 모드', 'Firing mode'), modes.map(mode => ({ name: html`${modeIcon(`arsenal/${item.id}`, mode.id)}${mode.name}`, content: modeRows(mode) })))}${note}`;
  return html`<div class="firing-modes" data-fire-modes>
    <div class="variant-tabs"><h3>${L('발사 모드', 'Firing mode')}</h3><div class="segmented" role="group" aria-label="${L('모드 선택', 'Mode')}">${modes.map((m, i) => html`<button type="button" data-fire-mode="${m.id}" aria-pressed="${String(!i)}">${modeIcon(`arsenal/${item.id}`, m.id)}${m.name}</button>`)}</div></div>
    ${modes.map((m, i) => html`<div class="variant-panel" data-fire-mode-panel="${m.id}" ${i ? raw('hidden') : ''}>${modeRows(m)}</div>`)}
    ${note}
  </div>`;
}
// The buttons switch only their own block, in the arsenal sheet or an embedded warbond pane.
globalThis.document?.addEventListener('click', event => {
  const pick = event.target.closest?.('[data-fire-mode]');
  const group = pick?.closest('[data-fire-modes]');
  if (!group) return;
  for (const button of $$('[data-fire-mode]', group)) button.setAttribute('aria-pressed', String(button === pick));
  for (const panel of $$('[data-fire-mode-panel]', group)) panel.hidden = panel.dataset.fireModePanel !== pick.dataset.fireMode;
});

// Planet conditions, modifiers and events that change this stratagem, applied to the value shown above.
const EFFECT_KIND = { condition: L('환경 조건', 'Environment'), gloom: L('글룸', 'Gloom'), modifier: L('작전 제한 조건', 'Operation modifier'), event: L('이벤트 효과', 'Event effect') };
function planetLines(t) {
  const s = L('초', 's');
  const pct = factor => Math.round((factor - 1) * 100);
  const lines = stratagemEffects.filter(effect => !effect.types || effect.types.includes(t.type)).flatMap(effect => {
    const label = `${T(effect.name)} (${EFFECT_KIND[effect.kind]})`;
    // Ion Storms only block stratagems now and then: no number to show, so no line (user request 2026-12-23).
    if (effect.disable) return [];
    if (effect.cooldownUp && t.cooldown != null) return [L(`${label}: 재사용 대기시간 증가(수치 미확인)`, `${label}: longer cooldown (amount unverified)`)];
    const rows = [];
    if (effect.cooldown && t.cooldown != null) rows.push(L(`${label}: 재사용 대기시간 +${pct(effect.cooldown)}% → ${num(Math.round(t.cooldown * effect.cooldown))}${s}`, `${label}: cooldown +${pct(effect.cooldown)}% → ${num(Math.round(t.cooldown * effect.cooldown))}${s}`));
    if (effect.callIn && t.callIn != null) rows.push(L(`${label}: 호출 시간 +${pct(effect.callIn)}% → ${num(Math.round(t.callIn * effect.callIn * 100) / 100)}${s}`, `${label}: call-in +${pct(effect.callIn)}% → ${num(Math.round(t.callIn * effect.callIn * 100) / 100)}${s}`));
    if (effect.rearm && t.rearm != null) rows.push(L(`${label}: 재무장 +${pct(effect.rearm)}% → ${num(Math.round(t.rearm * effect.rearm * 100) / 100)}${s}`, `${label}: rearm +${pct(effect.rearm)}% → ${num(Math.round(t.rearm * effect.rearm * 100) / 100)}${s}`));
    return rows;
  });
  return lines;
}

// Planet and ship module changes to the cooldown block, folded by default (user decision 2026-11-19) and placed
// below the special effects (user decision 2026-11-23).
function changesBlock(item, expanded = false) {
  const t = timingOf(item);
  if (!t || (t.cooldown == null && t.rearm == null && t.callIn == null)) return '';
  const lines = planetLines(t);
  const pct = factor => Math.round((1 - factor) * 100);
  const effect = module => module.cooldown ? L(`재사용 대기시간 -${pct(module.cooldown)}%`, `cooldown -${pct(module.cooldown)}%`)
    : module.rearm ? L(`재무장 -${pct(module.rearm)}%`, `rearm -${pct(module.rearm)}%`)
    : module.uses ? L(`사용 +${module.uses}회`, `+${module.uses} use`)
    : module.ammo ? L(`탄약 +${Math.round((module.ammo - 1) * 100)}%`, `ammo +${Math.round((module.ammo - 1) * 100)}%`)
    : module.health ? L(`체력 +${Math.round((module.health - 1) * 100)}%`, `health +${Math.round((module.health - 1) * 100)}%`) : L('호출 시간 단축', 'faster call-in');
  const modules = expanded || modulesOn() ? t.modules : [];
  if (!lines.length && !modules.length) return '';
  const title = L('행성 조건과 함선 모듈에 따른 변화', 'Changes under planet conditions and ship modules');
  const content = html`${lines.length ? html`<ul class="notes">${lines.map(line => html`<li>${line}</li>`)}</ul>
    <p class="faint" style="font-size:12.5px">${L('재사용 대기시간과 호출에 표시된 값에 비율을 곱한 값입니다.', 'The rate applied to the cooldown and call-in values shown above.')} <a href="#/planets?tab=modifiers">${L('작전 제한 조건 보기', 'See operation modifiers')}</a></p>` : ''}
    ${modules.length ? html`<p class="faint" style="font-size:12.5px;margin-top:8px">${L('함선 모듈(모두 최고 단계)', 'Ship modules (all fully upgraded)')}: ${modules.map(module => `${lang === 'en' ? module.en : module.name} (${effect(module)})`).join(' · ')}</p>` : ''}`;
  return expanded ? html`<section class="block item-detail-changes"><h3>${title}</h3><div class="item-detail-card">${content}</div></section>`
    : html`<details class="planet-effects"><summary>${title}</summary>${content}</details>`;
}

// Cooldown, call-in time, uses and Eagle rearm, with the ship modules that change them.
// Part health of a vehicle (Exosuit, FRV, tank) from its wiki Anatomy table (vehicle-durability.js).
function durabilityBlock(item) {
  const vehicle = vehicleDurability[item.id];
  if (!vehicle) return '';
  const main = vehicle.parts.find(part => part.en === 'Main');
  const health = part => part.health === 'indestructible' ? L('파괴 불가', 'Indestructible') : part.health === 'main' ? L('본체와 공유', 'Shares main') : part.health == null ? '-' : num(part.health);
  const pctText = value => value == null ? '-' : `${num(value)}%`;
  return html`<section class="block"><h3>${L('내구도', 'Durability')}</h3>
    <div class="compare-scroll" role="region" aria-label="${L('부위별 내구도', 'Durability by part')}" tabindex="0"><table class="compare-table vehicle-table">
      <thead><tr><th scope="col">${L('부위', 'Part')}</th><th scope="col">${L('체력', 'Health')}</th><th scope="col">${L('장갑', 'Armor')}</th><th scope="col">${L('내구도', 'Durability')}</th><th scope="col">${L('본체 전달', 'To main')}</th></tr></thead>
      <tbody>${vehicle.parts.map(part => html`<tr><th scope="row">${L(part.name, part.en)}${part.count > 1 ? L(` ${part.count}개`, ` x${part.count}`) : ''}${part.downs ? html`<small>${L('부서지면 쓰러짐', 'Downs when destroyed')}</small>` : ''}</th>
        <td>${health(part)}</td><td>${part.armor == null ? '-' : part.armor}</td><td>${pctText(part.durability)}</td><td>${part === main ? '-' : pctText(part.toMain)}</td></tr>`)}</tbody>
    </table></div>
    <p class="faint" style="font-size:12.5px;margin-top:8px">${main?.bleed ? L(`본체 체력이 0이 되면 출혈 체력 ${num(main.bleed.health)}이 초당 ${num(main.bleed.perSecond)}씩 줄어들다가 파괴됩니다. `, `When main health runs out, ${num(main.bleed.health)} bleed-out health drains at ${num(main.bleed.perSecond)} per second before it is destroyed. `) : ''}${L("'본체 전달'은 그 부위에 들어간 피해 중 본체 체력으로도 넘어가는 비율입니다.", "'To main' is the share of a part's damage that also hits main health.")} ${external(`https://helldivers.wiki.gg/wiki/${encodeURIComponent(vehicle.page.replaceAll(' ', '_'))}#Anatomy`, L('위키 해부표', 'Wiki anatomy table'))}</p>
  </section>`;
}

function timingBlock(item, expanded = false) {
  const t = timingOf(item);
  const pending = stratagemStats[item.id]?.cooldownSource === 'conflict';
  if (!t || (!pending && t.cooldown == null && t.rearm == null && t.callIn == null)) return '';
  const on = modulesOn();
  const upgraded = expanded && !on ? timingOf(item, true) : null;
  const s = L('초', 's');
  const caption = key => {
    const value = t[key];
    const unit = key === 'uses' ? L('회', '') : s;
    if (!on) {
      const enhanced = upgraded?.[key];
      if (enhanced == null || enhanced === value) return L('함선 모듈 미적용', 'Without ship modules');
      const adjusted = num(key === 'cooldown' ? Math.round(enhanced) : enhanced);
      // A short cooldown rounds to the same second with the modules (10 s and 9.5 s): nothing to tell apart.
      if (key === 'cooldown' && adjusted === num(Math.round(value))) return L('함선 모듈 미적용', 'Without ship modules');
      return L(`함선 모듈 적용 시 ${adjusted}${unit}`, `With ship modules: ${adjusted}${unit}`);
    }
    // With modules on, a changed value explains itself in its label's tooltip (moduleNote) and an unchanged one says
    // nothing (user request 2026-11-25): the caption stays empty.
    return '';
  };
  // The ship module change as a tooltip on the label (user request 2026-11-25), e.g. cooldown 480 s -> 410 s.
  const NAMES = { cooldown: ['재사용 대기시간', 'the cooldown'], rearm: ['재무장 시간', 'the rearm time'], uses: ['사용 횟수', 'the uses'], callIn: ['호출 시간', 'the call-in time'] };
  const moduleNote = key => {
    const base = t[`${key}Base`], value = t[key];
    if (!on || base == null || value == null || value === base) return '';
    const unit = key === 'uses' ? L('회', '') : s, shown = num(key === 'cooldown' ? Math.round(value) : value);
    // No note where both show as the same second (10 s to 9.5 s read '10초에서 10초로 줄어듭니다').
    if (shown === num(base)) return '';
    const [ko, en] = NAMES[key], fewer = value < base;
    return L(`함선 모듈 업그레이드 시 ${ko}${key === 'uses' ? '가' : '이'} ${num(base)}${unit}에서 ${shown}${unit}${fewer ? '로 줄어듭니다' : '로 늘어납니다'}.`,
      `With the ship module upgrades ${en} goes from ${num(base)}${unit} to ${shown}${unit}.`);
  };
  const label = (key, text) => moduleNote(key) ? tipLabel(text, moduleNote(key)) : text;
  const cell = (label, value, unit, text) => html`<div><dt>${label}</dt><dd>${value}${unit ? html`<small>${unit}</small>` : ''}</dd>${text ? html`<div class="caption">${text}</div>` : ''}</div>`;
  return html`<section class="block"><h3>${L('재사용 대기시간과 호출', 'Cooldown and call-in')}</h3>
    <dl class="detail-grid">
      ${t.cooldown != null ? cell(label('cooldown', L('재사용 대기시간', 'Cooldown')), num(Math.round(t.cooldown)), s, caption('cooldown')) : ''}
      ${pending ? cell(L('재사용 대기시간', 'Cooldown'), L('미확인', 'Unconfirmed'), '', L('게임 자료와 위키가 다릅니다.', 'Game data and the wiki disagree.')) : ''}
      ${t.callIn != null ? cell(label('callIn', L('호출 시간', 'Call-in time')), num(t.callIn), s, caption('callIn')) : ''}
      ${typeof t.uses === 'number' ? cell(label('uses', t.rearm != null ? L('재무장당 사용', 'Uses per rearm') : L('사용 횟수', 'Uses')), num(t.uses), L('회', ''), caption('uses')) : ''}
      ${t.rearm != null ? cell(label('rearm', L('재무장 시간', 'Rearm time')), num(t.rearm), s, caption('rearm')) : ''}
    </dl>
  </section>`;
}

// Special effects: demolition, stagger and push force of each attack from the wiki attack
// datamine (stratagem-stats.js `forces`); demolition-data.js where the datamine has no record.
const FORCE_KIND = { direct: L('직격', 'Direct'), beam: L('광선', 'Beam'), arc: L('아크', 'Arc'), spray: L('분사', 'Spray'), blast: L('폭발', 'Blast'), fragment: L('파편', 'Fragment'), overcharge: L('과충전 폭발', 'Overcharge blast'), backblast: L('후폭풍', 'Backblast'), wreck: L('차량 폭발', 'Vehicle explosion') };
export { FORCE_NOTE };
const DIRECT_KINDS = ['direct', 'beam', 'arc', 'spray'];
// Explosions (the blast, an overcharge, a backblast) carry the blast icon in front of their name.
const BLAST_KINDS = ['blast', 'overcharge', 'backblast', 'wreck'];
// What a continuous attack is made of: gas (items with a gas damage cell), fire (the 화염 tag) or a laser
// (a beam in the datamine attacks, or the Orbital Laser, whose datamine attack is a spray).
const streamOf = item => item.extraStats?.some(cell => cell.icon === 'gas') ? 'gas' : item.tags?.includes('화염') ? 'fire'
  : item.id === 'orbital-laser' || stratagemStats[item.id]?.forces?.some(group => group.parts.some(part => part.kind === 'beam')) ? 'laser' : '';
// What the main hit is, for its labels (user request 2026-11-26): a spray particle (a mode whose unit says so), a
// direct hit, an arc (a datamine arc, or an arc weapon with no datamine record: Tesla Tower), a laser beam (the
// Orbital Laser's datamine attack is a spray) or a spray.
const hitKind = item => {
  const kinds = (stratagemStats[item.id]?.forces ?? []).flatMap(group => group.parts.map(part => part.kind));
  if (item.unit === '분사 입자 1개') return 'spray';
  if (kinds.includes('direct')) return 'direct';
  if (kinds.includes('arc') || (!kinds.length && item.tags?.includes('아크'))) return 'arc';
  if (kinds.includes('beam') || streamOf(item) === 'laser') return 'beam';
  return kinds.includes('spray') ? 'spray' : 'direct';
};
// Explosions carry the blast icon, arc attacks the arc icon, beams the laser icon and a spray what it sprays.
const kindIcon = (kind, item) => BLAST_KINDS.includes(kind) ? 'ico-blast' : kind === 'direct' ? 'ico-ballistic' : kind === 'arc' ? 'ico-arc' : kind === 'beam' ? 'ico-laser'
  : kind === 'spray' && streamOf(item) ? `ico-${streamOf(item)}` : '';
// One force in an effect cell: its name small, its number in the stat font (user request 2026-11-25).
const forcePair = (name, value) => html`<span class="force-pair"><b>${name}</b><span class="force-val">${value}</span></span>`;
function fallbackRows(profile, value, item) {
  const top = key => profile.modes.map(mode => mode[key]).filter(force => force != null)
    .reduce((best, force) => best == null || (typeof force === 'number' ? force : force.max) > (typeof best === 'number' ? best : best.max) ? force : best, null);
  const arc = hitKind(item) === 'arc';
  const rows = [['direct', arc ? html`<span class="ico-arc" aria-hidden="true"></span>${tipLabel(L('아크 효과', 'Arc effects'), FORCE_NOTE)}` : html`<span class="ico-ballistic" aria-hidden="true"></span>${tipLabel(L('직격 효과', 'Direct effects'), FORCE_NOTE)}`], ['explosion', html`<span class="ico-blast" aria-hidden="true"></span>${tipLabel(L('폭발 효과', 'Blast effects'), FORCE_NOTE)}`]].map(([key, label]) => [label, top(key)]).filter(([, force]) => force != null)
    .map(([label, force]) => ({ label, text: html`<span class="force-line">${forcePair(L('철거력', 'Demolition'), value(force))}</span>` }));
  return rows.length ? rows : [{ label: tipLabel(L('철거력', 'Demolition'), FORCE_NOTE), text: html`<span class="force-line dim">${L('확인 중', 'Unverified')}</span>` }];
}
// Combat modes of the detailed stats block with no matching table variant.
const MODE_LABELS = { flak: L('대공포탄 모드', 'Flak mode'), cluster: L('집속탄 모드', 'Cluster mode') };

// variant: a mode tab whose datamine record(s) it names (variant.record: one SEAF Artillery shell, a vehicle's weapon); it
// shows its own records plus any record no tab claims (e.g. a launcher's backblast). Without one, every attack.
const recordsOf = variant => [variant?.record ?? []].flat();
// Cells at the end of the key stats (user request 2026-11-24: no separate block); [] when there is nothing to show.
// skip: effect kinds a mode leaves out (the Railgun's Safe Mode never overcharges, user request 2026-11-26).
function specialCells(item, profile, variant = null, skip = []) {
  const claimed = (item.variants ?? []).flatMap(recordsOf);
  const forces = (stratagemStats[item.id]?.forces ?? []).filter(group => !variant || recordsOf(variant).includes(group.attack) || !claimed.includes(group.attack));
  if (!profile?.modes?.length && !forces.length) return [];
  const value = force => force == null ? '?' : typeof force === 'number' ? num(force) : `${num(force.min)}~${num(force.max)}`;
  const line = (demo, stun, push) => html`<span class="force-line">${forcePair(L('철거력', 'Demolition'), demo)}${forcePair(L('저지력', 'Stagger'), stun ?? '?')}${forcePair(L('넉백', 'Push'), push ?? '?')}</span>`;
  // One row per kind of attack: the strongest direct hit and the strongest blast (user decision 2026-11-19): highest
  // demolition, then stagger, then push, one number each for readability (2026-11-26: the Eagle 500kg's blast reads
  // 50 / 100 / 40, not a range over its impact and main blasts). Fragments are left out.
  // A laser that the datamine stores as a spray (Orbital Laser) is a beam; a blast with no force at all (the
  // De-Escalator's burst, whose force is in its arcs) is left out (user request 2026-11-26).
  const parts = forces.flatMap(group => group.parts).map(part => part.kind === 'spray' && streamOf(item) === 'laser' ? { ...part, kind: 'beam' } : part)
    .filter(part => part.kind !== 'blast' || part.demo || part.stun || part.push).filter(part => !skip.includes(part.kind));
  // The overcharge blast (Railgun, Epoch) is the weapon blowing up, and the backblast comes out of the back of a
  // launcher when it fires: neither is a shot, so each gets its own row with a warning.
  // Each kind of hit has its own row: the De-Escalator's grenade hit and its arcs (user request 2026-11-26).
  const chosen = [...DIRECT_KINDS.map(kind => strongest(parts.filter(part => part.kind === kind))), strongest(parts.filter(part => part.kind === 'blast')), strongest(parts.filter(part => part.kind === 'overcharge')), strongest(parts.filter(part => part.kind === 'backblast')), strongest(parts.filter(part => part.kind === 'wreck'))].filter(Boolean);
  const rows = forces.length
    ? (chosen.length ? chosen : parts.slice(0, 1)).map(part => ({
      label: html`${kindIcon(part.kind, item) ? html`<span class="${kindIcon(part.kind, item)}" aria-hidden="true"></span>` : ''}${tipLabel(html`${FORCE_KIND[part.kind]}${L(' 효과', ' effects')}`, FORCE_NOTE)}`,
      text: html`${line(value(part.demo), part.stun, part.push)}${item.forceWarn?.[part.kind] ? html`<span class="force-note">${item.forceWarn[part.kind]}</span>` : ''}${part.kind === 'overcharge' ? html`<span class="force-note">${L('과충전 시 무기가 파괴되며 즉사합니다.', 'Overcharging destroys the weapon and kills you instantly.')}</span>` : ''}${part.kind === 'backblast' ? html`<span class="force-note">${L('탄이 아니라 쏠 때 무기 뒤쪽으로 나오는 후폭풍입니다. 뒤에 선 아군이 넘어지거나 다칠 수 있습니다.', 'Not a shot: the blast out of the back of the launcher when it fires. Teammates standing behind can be knocked down or hurt.')}</span>` : ''}${part.kind === 'wreck' ? html`<span class="force-note">${L(`차량이 파괴될 때 연료 탱크가 터지는 폭발입니다. 피해 ${num(part.damage)}, 중심 ${num(part.inner)}m에서 ${num(part.outer)}m까지 줄어들고 충격파는 ${num(part.shockwave)}m까지로 이글 500kg 폭탄과 같은 크기이며, 타고 있던 헬다이버는 죽습니다. 화염방사기 연료가 다 떨어진 뒤에는 일반 차량 폭발로 바뀝니다.`, `Not a shot: the fuel tank blows up when the vehicle is destroyed. ${num(part.damage)} damage out to ${num(part.inner)} m, falling off to ${num(part.outer)} m, with a shockwave out to ${num(part.shockwave)} m, the same size as an Eagle 500kg Bomb, and it kills anyone inside. Once the flamethrower's fuel runs out, it becomes an ordinary vehicle explosion.`)}</span>` : ''}${DIRECT_KINDS.includes(part.kind) && item.directCaution ? html`<span class="force-note">${item.directCaution}</span>` : ''}`,
    }))
    // No attack records in the datamine: the highest direct and blast demolition force of the demolition data.
    : fallbackRows(profile, value, item);
  return rows.map(row => html`<div><dt>${row.label}</dt><dd class="force-lines">${row.text}</dd></div>`);
}
// The key stats grid with the special effect cells at its end, and their note under it.
// The ship module's cut to a support weapon's reload: the percentage its own effect text gives (Payroll Management
// System, 'Reduces reload time for all support weapons by 10%.', user request 2026-11-24), on weapons the wiki lists
// an upgraded reload for.
const RELOAD_CUT = Number(/reload time for all support weapons by (\d+)%/i.exec(shipModuleSections.flatMap(section => section.modules).map(module => module.effectEn).join(' '))?.[1]);
function reloadModuleNote(item) {
  const r = stratagemStats[item.id]?.reload;
  const main = r?.time != null ? 'time' : 'tactical';
  if (!r?.[`${main}Upgraded`]) return '';
  // A time measured in game with every module (stratagem-stats-parse.mjs MEASURED_RELOAD) is not the module's 10% cut.
  if (r.measured) return L(`함선 모듈을 모두 올린 상태에서 잰 값입니다. 모듈이 없을 때는 ${num(r[main])}초입니다.`, `Measured with every ship module upgrade. Without them it is ${num(r[main])}s.`);
  if (!RELOAD_CUT) return '';
  const cut = RELOAD_CUT;
  return L(`함선 모듈 업그레이드 시 재장전 시간이 ${num(r[main])}초에서 ${cut}% 감소합니다.`, `The ship module upgrade cuts the reload from ${num(r[main])}s by ${cut}%.`);
}
// The force note and the reload module note are tooltips on their cells' labels (user request 2026-11-25).
const statsWithEffects = (shown, cells, expanded = false) => statGrid(shown, cells, expanded);

// The detail grid: the card stats plus durable damage, ammo and fire rate (data-support.js), a support
// weapon's ergonomics and sway (datamine) and the ship unlock (level and Requisition Slips, wiki infobox).
// Same order as the gear sheet: damage (direct, blast, durable, penetration), reach, ammo and fire rate,
// handling, unlock. A stat the item does not have at all (no blast, '—' on utility gear) is left out;
// an unverified one stays as 미확인.
const statCell = detailStatCell;
// Hits that frighten for 1 s and slow for 0.5 s, a note on the particle or beam damage label (user request 2026-12-07).
const FEAR_SLOW = new Set(['flamethrower', 'cremator', 'flame-sentry', 'meltagun', 'incinerator-frv']);
// A sentry's or vehicle gun's turret (game files, user request 2026-12-03): turn speeds, aim angles, and its traverse
// where it does not turn all the way round.
const deg = v => `${num(v)}°`;
const turretCells = item => {
  const t = stratagemTurrets[item.id];
  if (!t) return '';
  const full = t.traverse[0] <= -180 && t.traverse[1] >= 180;
  return html`${statCell({ label: L('포탑 회전 속도', 'Turret turn speed'), text: num(t.yaw), unit: '°/s', caption: t.pitch !== t.yaw ? L(`위아래 ${num(t.pitch)}°/s`, `up and down ${num(t.pitch)}°/s`) : L('좌우와 위아래가 같음', 'side to side and up and down alike') })}${statCell({ label: L('사격 각도', 'Aim angles'), text: `${deg(t.aim[0])} ~ ${deg(t.aim[1])}`, unit: '', caption: full ? L('위아래 각도 · 좌우로는 한 바퀴 돎', 'up and down · all the way round') : L(`위아래 각도 · 좌우 ${deg(t.traverse[0])} ~ ${deg(t.traverse[1])}`, `up and down · side to side ${deg(t.traverse[0])} ~ ${deg(t.traverse[1])}`) })}`;
};
const statGrid = (item, effects = [], expanded = false) => {
  const [direct, blast, apStat, reach] = stats(item);
  const ap = { ...apStat, label: tipLabel(apStat.label, AP_NOTE) };
  const [durable, ...ammo] = ammoCells(item);
  const { ergonomics: wikiErgonomics, sway, unlock, times, body } = stratagemStats[item.id] ?? {};
  // The game armory screen's ergonomics where the game data sheet has it (user decision 2026-11-25).
  const ergonomics = gameErgonomics(`arsenal/${item.id}`) ?? wikiErgonomics;
  // Lifetime, strike duration and pack recharge from the wiki datamine (stratagem-stats.js `times`); a shield
  // relay's lifetime is already in its defense table.
  const s = L('초', 's');
  const timeCells = [
    times?.lifetime != null && !item.defense?.lifetime ? { label: L('유지 시간', 'Lifetime'), text: num(times.lifetime), unit: s, caption: L('설치 후 사라질 때까지', 'From deployment until it goes away') } : null,
    times?.duration != null ? { label: L('지속 시간', 'Duration'), text: num(times.duration), unit: s, caption: L('한 번 호출했을 때', 'Per call-in') } : null,
    times?.recharge != null ? { label: L('재충전', 'Recharge'), text: num(times.recharge), unit: s, caption: L('다시 쓸 수 있을 때까지', 'Until it can be used again') } : null,
  ].filter(Boolean);
  // Main health and armor of a sentry or emplacement, a drone's health and ammo (wiki datamine table); a shield
  // relay's or backpack's body is already in its defense table.
  // A sentry's ammo and health follow the ship module toggle (Shock Absorption Gel, Advanced Construction).
  const load = sentryLoadOf(item);
  const on = modulesOn();
  const moduleNote = (value, base, upgraded) => {
    if (on) return value !== base ? L(`기본 ${num(base)}`, `Base ${num(base)}`) : '';
    if (expanded && upgraded != null && upgraded !== base) return L(`함선 모듈 적용 시 ${num(upgraded)}`, `With ship modules: ${num(upgraded)}`);
    return L('함선 모듈 미적용', 'Without ship modules');
  };
  const bodyHealth = load?.health ?? body?.health;
  const bodyCells = body && !item.defense?.body ? [
    { label: body.drone ? L('드론 체력', 'Drone health') : L('본체 체력', 'Main health'), text: num(bodyHealth),
      caption: [L(`장갑 ${body.armor}`, `Armor ${body.armor}`), load?.healthBase != null ? moduleNote(load.health, load.healthBase, load.healthModules) : ''].filter(Boolean).join(' · ') },
    // The item's own spare count where it has one (Hot Dog 12 measured in game, user decision 2026-11-30).
    ...(body.magazine != null ? [{ label: L('드론 탄창', 'Drone magazine'), text: num(body.magazine), caption: ['hot-dog', 'dog-breath'].includes(item.id) ? L(`연료 · 최대 ${item.spareMags ?? body.mags}개 보유`, `Fuel · up to ${item.spareMags ?? body.mags} carried`) : L(`최대 ${item.spareMags ?? body.mags}개 보유`, `Up to ${item.spareMags ?? body.mags} carried`) }] : []),
  ] : [];
  // Sentry gun (stratagem-stats.js `sentry`): fire rate from the wiki stats table, else the datamine; ammo with
  // the ship module; and, when it fires fewer rounds than it carries before reloading, the reload point. The
  // reload time itself is on neither the wiki nor the datamine.
  const gun = stratagemStats[item.id]?.sentry;
  const rpm = gun?.rpm ?? gun?.rpmData;
  const firstPod = load?.ammo != null && gun?.magazine < load.ammoBase ? load.ammo - (load.ammoBase - gun.magazine) : null;
  const sentryCells = !gun ? [] : [
    rpm != null ? { label: L('연사', 'Fire rate'), text: gun.rpmApprox ? L(`약 ${num(rpm)}`, `~${num(rpm)}`) : num(rpm),
      caption: [L('분당 발수', 'Rounds per minute'), ''].filter(Boolean).join(' · ') } : null,
    load?.ammo != null ? { label: L('탄약', 'Ammo'), text: num(load.ammo), unit: L('발', ''),
      caption: [moduleNote(load.ammo, load.ammoBase, load.ammoModules) || L('설치 1회에 쏘는 양', 'Fired per deployment'),
        on && firstPod != null && firstPod !== gun.magazine ? L(`모듈은 첫 탄창에만 적용`, 'The module fills only the first load') : '',
        on && !load.ammoFromPage && load.ammo !== load.ammoBase ? L('모듈 50%로 계산', 'Module 50% applied') : ''].filter(Boolean).join(' · ') } : null,
    firstPod != null ? { label: L('재장전', 'Reload'), text: L(`${num(gun.magazine)}발마다`, `Every ${num(gun.magazine)}`),
      caption: [firstPod !== gun.magazine ? L(`첫 탄창 ${num(firstPod)}발`, `First load ${num(firstPod)}`) : '',
        expanded && !on && load.ammoModules > load.ammoBase ? L(`함선 모듈 적용 시 첫 탄창 ${num(gun.magazine + load.ammoModules - load.ammoBase)}발`, `First load with ship modules: ${num(gun.magazine + load.ammoModules - load.ammoBase)}`) : '',
        L('짧은 재장전 · 시간 미확인', 'Short reload · time unverified')].filter(Boolean).join(' · ') } : null,
  ].filter(Boolean);
  const absent = stat => stat.dim && (stat.text === '—' || stat.text === L('없음', 'None'));
  // A support weapon with no known reach leaves the area cell out instead of showing 미확인 (user request 2026-11-23).
  const unverifiedArea = isCarried(item) && reach.dim && reach.text === L('미확인', 'Unverified');
  const handling = [
    // Support weapons take no attachments: below 30 only the armor passives are named.
    ...(ergonomics == null ? [] : [{ label: ergonomics < ERGONOMICS_LOW ? tipLabel(L('인체공학형', 'Ergonomics'), ergonomicsNote(false)) : L('인체공학형', 'Ergonomics'), text: num(ergonomics), caption: L('높을수록 조준이 빠름', 'Higher = faster aim') }]),
    // Sway only where it differs from the standard 100% (user decision 2026-11-19).
    ...(sway == null || sway === 1 ? [] : [{ label: L('흔들림', 'Sway'), text: num(Math.round(sway * 100)), unit: '%', caption: L('표준 100% · 낮을수록 덜 흔들림', 'Standard 100% · lower sways less') }]),
    ...(unlock ? [{ label: L('해금', 'Unlock'), text: L(`레벨 ${unlock.level}`, `Level ${unlock.level}`), caption: unlock.requisition ? L(`요청 신청서 ${num(unlock.requisition)}`, `${num(unlock.requisition)} Requisition Slips`) : L('처음부터 사용 가능', 'Available from the start') }] : []),
  ];
  // Extra cells from the data (numbers the stats above have no slot for), placed with their group.
  // A count that a ship module raises (modules: More Guns +1 salvo on the 380 and 120, XXL Weapons Bay +1 bomb)
  // follows the list's ship module choice, on by default (user decision 2026-11-28).
  const withModules = cell => cell.modules != null && modulesOn();
  const extra = after => (item.extraStats ?? []).filter(cell => (cell.after ?? 'damage') === after)
    .map(cell => statCell({ label: FEAR_SLOW.has(item.id) && cell.label === '입자 피해' ? tipLabel(cell.label, FEAR_SLOW_NOTE()) : cell.label, icon: cell.icon, text: cell.thrown ? aboutReach(cell.thrown) : withModules(cell) ? num(cell.modules) : typeof cell.value === 'number' ? num(cell.value) : cell.value, unit: lang === 'en' ? UNIT_EN[cell.unit] ?? cell.unit : cell.unit,
      // A warning part (the overcharge) shows in the overcharge blast note's colour (user request 2026-11-26).
      caption: cell.warn ? html`${cell.caption ? html`${cell.caption} · ` : ''}<span class="force-note">${cell.warn}</span>`
        : withModules(cell) ? (cell.caption === '기본' ? L('함선 모듈 적용', 'With ship modules') : html`${cell.caption} · ${L('함선 모듈 적용', 'with ship modules')}`) : cell.caption }));
  // A direct hit that practically never happens (a carrier shell bursting in the air) is flagged in orange.
  if (item.directWarn) direct.warn = item.directWarn;
  // The Flame Sentry's particles and the Meltagun's beam frighten and slow (the Flamethrower's, Cremator's and
  // Incinerator FRV's particle cell is an extra stat, above).
  if (FEAR_SLOW.has(item.id) && !item.extraStats?.some(cell => cell.label === '입자 피해')) direct.label = tipLabel(direct.label, FEAR_SLOW_NOTE());
  // Direct, durable, then blast damage (user request 2026-11-26). A bomb with no hit at all (noDirect: Stone Burner,
  // Hellbombs) leaves the direct cell out (user request 2026-12-11).
  return html`<dl class="detail-grid">${absent(direct) || item.noDirect ? '' : statCell(direct)}${durable}${absent(blast) ? '' : statCell(blast)}${absent(ap) ? '' : statCell(ap)}${extra('damage')}${unverifiedArea || item.noReach ? '' : statCell(reach)}${extra('reach')}${turretCells(item)}${ammo}${extra('ammo')}${coolCell(item)}${rateCell(item)}${reloadCell(item)}${sentryCells.map(statCell)}${timeCells.map(statCell)}${bodyCells.map(statCell)}${item.weight ? statCell({ label: L('무게', 'Weight'), text: num(item.weight), unit: 'kg' }) : ''}${handling.map(statCell)}${effects}</dl>`;
};

// Two texts as one 'low~high' range, number by number where they differ ('AP 4' and 'AP 5' -> 'AP 4~5').
function rangeText(low, high) {
  if (low === high) return low;
  const a = String(low).split(/(\d[\d,.]*)/), b = String(high).split(/(\d[\d,.]*)/);
  if (a.length === b.length && a.every((part, i) => i % 2 || part === b[i])) return a.map((part, i) => (i % 2 && part !== b[i] ? `${part}~${b[i]}` : part)).join('');
  return `${low}~${high}`;
}
export function stratagemDetail(item, { demolition = false, force = null, header = null, titleId = 'sheet-title', variant = state.variant, compare = true, expandable = false, expanded = false } = {}) {
  const cat = categoryOf(item.category);
  const charge = CHARGE_RANGE.has(item.id) && item.variants?.length > 1 ? [withVariant(item, item.variants[0]), withVariant(item, item.variants.at(-1))] : null;
  const variants = item.variants?.length > 1 && !charge ? item.variants : null;
  const current = variantOf(item, variant);
  const combat = isCarried(item);
  // Every vehicle comes down with a Pelican that fires on enemies nearby (game sheet shuttle_gunship_turret_hmg: 500
  // rounds, 300 a minute, 40mm shell 450 AP 5, blast 150 out to 6 m; the in-game meter saw 3-shot bursts about 2 s apart,
  // 39 shells from 3 Pelicans in about 15 s, HD2 project 2026-11-29; user decision 2026-11-30).
  const pelican = item.category === 'vehicle' ? L('탈것을 내려 주는 펠리컨이 주변 적을 쏩니다. 40mm 포탄(피해 450, 관통 5, 폭발 150, 반경 6m)을 약 2초마다 3발씩 쏩니다.', 'The Pelican that drops the vehicle fires on enemies nearby: 40mm shells (450 damage, AP 5, 150 blast out to 6 m) in bursts of 3 about every 2 seconds.') : '';
  // The Combat Belt's two utility slots (user decision 2026-12-11). The C4 Pack reloads its charges from the backpack, so
  // a second detonator alone is no use: it says the backpack is needed instead (user request 2026-12-11). The Stone
  // Burner's detonator goes on the belt but the charge itself is carried in both hands (user request 2026-12-11).
  const belt = item.category !== 'belt' ? null : item.tags?.includes('배낭 필요')
    ? L('기폭 장치는 전투 벨트에 넣지만, 폭약은 배낭에서 재장전하므로 배낭을 메고 있어야 합니다.', 'The detonator goes on the Combat Belt, but the charges reload from the backpack, so you need to wear it.')
    : item.tags?.includes('양손 운반')
    ? L('기폭 장치는 전투 벨트에 넣지만, 폭약 본체는 양손으로 들고 옮겨야 합니다.', 'The detonator goes on the Combat Belt, but the charge itself has to be carried in both hands.')
    : L('전투 벨트에 2개까지 넣을 수 있으며, 같은 것을 2개 넣을 수도 있습니다.', 'The Combat Belt holds two Utility Items, and both slots can hold the same one.');
  const notes = [belt, item.rangeNote, item.notes, pelican, ...(item.modes || [])].filter(Boolean);
  const inCompare = state.compare.has(item.id);
  const variantStats = variants?.map(mode => ({ mode, stats: withVariant(item, mode) }));
  const effectsByMode = variants?.some(v => v.record);
  const modeTitle = item.variantLabel || L('발사 모드', 'Firing mode');
  const modeStats = ({ mode, stats }) => html`${statsWithEffects(stats, specialCells(item, force, effectsByMode ? mode : null, mode.noForces ?? []), expanded)}${blastFigure({ ...stats, blastMode: mode.id }, null, `arsenal/${item.id}`)}${mode.note ? html`<p class="variant-note">${mode.note}</p>` : ''}`;
  let base;
  if (variantStats) {
    base = expanded
      ? detailModeList(modeTitle, variantStats.map(entry => ({
        name: html`${modeIcon(`arsenal/${item.id}`, entry.mode.id)}${entry.mode.tab || entry.mode.name}`,
        content: modeStats(entry),
      })))
      : html`<div class="variant-tabs"><h3>${modeTitle}</h3><div class="segmented" role="group" aria-label="${item.variantLabel || L('모드 선택', 'Mode')}">${variants.map(v => html`<button type="button" data-variant="${v.id}" aria-pressed="${String(v === current)}">${modeIcon(`arsenal/${item.id}`, v.id)}${v.tab || v.name}</button>`)}</div></div>
        ${variantStats.map(entry => itemVariantPanel(entry.mode.id, current.id, modeStats(entry)))}`;
  } else if (charge) {
    const cells = specialCells(item, force);
    base = html`<section class="block item-detail-key-stats"><h3>${L('기본 수치', 'Key stats')}</h3>${raw(rangeGrid(String(statsWithEffects(charge[0], cells, expanded)), String(statsWithEffects(charge[1], cells, expanded))))}</section>`;
  } else {
    base = html`<section class="block item-detail-key-stats"><h3>${L('기본 수치', 'Key stats')}</h3>${statsWithEffects(item, specialCells(item, force), expanded)}</section>`;
  }
  const blasts = variantStats ? '' : charge ? blastFigure(charge[1], charge[0], `arsenal/${item.id}`) : blastFigure(item, null, `arsenal/${item.id}`);
  const spread = spreadBlock(item);
  const timing = timingBlock(item, expanded);
  const durability = durabilityBlock(item);
  const defense = defenseBlock(item);
  const changes = changesBlock(item, expanded);
  const firing = firingModesBlock(item, expanded);
  // A charge weapon's rounds differ only by charge (the Epoch's by AP): one set of detailed stats, its numbers as
  // 'low~high' like the key stats (user request 2026-11-25).
  const chargeRecords = charge ? Object.values(supportProjectileRecords[item.id] || {}) : [];
  const ballistics = chargeRecords.length > 1
    ? raw(rangeGrid(...[chargeRecords[0], chargeRecords.at(-1)].map(record => String(ballisticsBlock([{ label: '', record }], expanded, recoilStats(`arsenal/${item.id}`))))))
    : ballisticsBlock(Object.entries(supportProjectileRecords[item.id] ?? DETAIL_RECORDS[item.id] ?? {}).map(([modeId, record]) => ({ label: T(item.variants?.find(v => v.id === modeId)?.name) ?? MODE_LABELS[modeId] ?? item.name, record })), expanded, recoilStats(`arsenal/${item.id}`));
  const recoilSim = recoilSimBlock(`arsenal/${item.id}`, expanded);
  // Orbital, Eagle and Buzzard strikes: where and when the shells or bombs land, after the blast radius (strike-sim.js).
  const strikeSim = strikeSimBlock(item.id, expanded);
  const statsLayout = expanded
    ? html`${timing}${variantStats || !blasts ? base : detailColumns(base, blasts)}
      ${strikeSim}${firing}${ballistics}${recoilSim}${changes}${detailColumns(spread, defense)}${durability}`
    : html`${timing}${firing}${base}${blasts}${strikeSim}${spread}${durability}${defense}${ballistics}${recoilSim}${changes}`;
  const heroHead = html`<div class="detail-id${expandable && !item.input ? ' item-detail-actions' : ''}"><img class="strat-icon large" src="${stratagemIcons[item.id]?.src}" alt="" width="64" height="64">
      <div><h2 id="${titleId}">${item.name}</h2><p>${subtitle(item)}</p>
      <div class="chips" style="margin-top:6px">${chipRow(stratagemChips(item, charge))}</div>${holeNote(item)}</div>
      ${expandable && !item.input ? itemDetailToggle(expanded) : ''}</div>
    ${item.input ? html`<div class="item-detail-actions item-detail-strat-bar"><div class="block"><h3>${L('호출 코드', 'Stratagem code')}</h3>${keycaps(item.input, 'large')}</div>${expandable ? itemDetailToggle(expanded) : ''}</div>` : ''}
    <p class="item-detail-summary" style="font-size:16px">${item.summary}</p>`;
  return html`${header ?? html`<div class="sheet-top"><span>${cat.name} · ${L('상세', 'Details')}</span><button class="icon-button" type="button" data-close aria-label="${L('닫기', 'Close')}" title="${L('닫기', 'Close')}">${icon('close', 18)}</button></div>`}
  <div class="sheet-content">
    ${expanded ? html`<div class="item-detail-strat-head" style="--cat:${cat.color}">${heroHead}</div>` : heroHead}
    ${statsLayout}
    <section class="block"><h3>${L('이렇게 쓰세요', 'How to use it')}</h3><p>${item.usage}</p></section>
    ${item.warning ? html`<div class="callout warn"><h3>${L('주의', 'Watch out')}</h3><p>${item.warning}</p></div>` : ''}
    ${notes.length ? html`<section class="block"><h3>${L('수치 기준', 'About the numbers')}</h3><ul class="notes">${notes.map(note => html`<li>${note}</li>`)}</ul></section>` : ''}
    <div class="links">
      ${combat ? html`<a class="button primary" href="#/enemy?w=${item.id}">${icon('enemy', 18)} ${L('적 대응 계산', 'Shots to kill')}</a>` : ''}
      ${demolition ? html`<a class="button" href="#/demolition?w=${item.id}">${icon('demolition', 18)} ${L('철거 가능 시설', 'What it can demolish')}</a>` : ''}
      ${compare ? html`<button class="button ghost" type="button" data-compare="${item.id}" aria-pressed="${inCompare}">${icon(inCompare ? 'check' : 'plus', 18)} ${compareAction(inCompare)}</button>` : ''}
      ${compare && state.compare.size >= 2 ? html`<button class="button ghost" type="button" data-compare-open>${icon('compare', 18)} ${L(`나란히 비교 (${state.compare.size})`, `Side by side (${state.compare.size})`)}</button>` : ''}
    </div>
    <div class="sources">
      ${item.source ? external(item.source, L('위키 항목', 'Wiki page')) : ''}
      ${stratagemIcons[item.id]?.source ? external(stratagemIcons[item.id].source, L('아이콘 원본', 'Icon source')) : ''}
      ${item.extraSource ? external(item.extraSource, L('추가 수치 근거', 'Extra source')) : ''}
    </div>
    <p class="faint" style="font-size:12.5px">${L('피해 수치는 함선 모듈·행성 효과를 뺀 기본값입니다. 실제 피해는 맞은 부위의 장갑·내구도와 거리, 각도에 따라 달라집니다.', 'Damage figures are base values without ship modules or planetary effects. Real damage depends on the armor and durability of the part you hit, range and angle.')}</p>
  </div>`;
}

// Demolition data and its solver are large: loaded once, the first time a detail needs them.
let demolitionProfiles = null;
let bugHoleTier = () => null;
export async function loadDemolition() {
  if (demolitionProfiles) return demolitionProfiles;
  const [data, solver] = await Promise.all([import('../../data/demolition-data.js'), import('../../core/demolition.js')]);
  // The bug hole's two routes, as on the Demolition tab: outer (any hit of enough force) or inner (an explosion).
  const hole = data.structures.find(item => item.id === 'bug-hole');
  bugHoleTier = id => stratagemHoleTier(id, data.demolitionProfiles, hole, solver.solveDemolition);
  return demolitionProfiles = data.demolitionProfiles;
}
const holeTag = item => {
  const tier = bugHoleTier(item.id);
  return tier ? chip('ability', HOLE_TAGS[tier][0], { title: tier === 'conditional' ? HOLE_CONDITIONS[item.id] : HOLE_TAGS[tier][1] }) : null;
};
// The stratagem's chips by role (chips.js orders them): its tags' elements as elements ('폭발' reads '폭발성', as on the
// gear), '한손무기' as the one-handed trait, the other tags as traits (user decision 2026-12-08).
const TAG_ELEMENTS = new Set(['아크', '화염', '가스']);
function stratagemChips(item, charge) {
  const stats = stratagemStats[item.id] ?? {};
  const ap = charge ? `AP ${charge[0].ap}~${charge[1].ap} · ${apBandOf(charge[0]).name}~${apBandOf(charge[1]).name}` : item.ap != null ? `AP ${item.ap} · ${apBandOf(item).name}` : null;
  const r = stats.reload;
  return [
    chip('class', categoryOf(item.category).name), placed('source', warbondChip('arsenal', item.id)), ap && chip('pen', ap),
    ...item.tags.map(tag => tag === '폭발' ? chip('element', L('폭발성', 'Explosive'), { tone: '' }) : TAG_ELEMENTS.has(tag) ? chip('element', tag) : tag === '한손무기' ? chip('trait', L('한손', 'One-handed')) : chip('trait', tag)),
    stats.oneHanded && chip('trait', L('한손', 'One-handed')), stats.chargeUp && chip('trait', L('차지업', 'Charge-up')),
    // A weapon fed straight from its backpack never reloads (user request 2026-12-11: Cremator, Belt-Fed Grenade Launcher,
    // Maxigun), nor does one thrown away when empty (user request 2026-12-17: Bullet Storm).
    item.noReload && chip('trait', L('재장전 없음', 'No reload')),
    r?.stationary && chip('trait', L('정지 재장전', 'Stationary reload')), (r?.assisted != null || r?.assistedPerClip != null) && chip('trait', L('장전 지원', 'Assisted reload')),
    holeTag(item), lowErgonomicsChip(gameErgonomics(`arsenal/${item.id}`) ?? stats.ergonomics),
  ];
}
const holeNote = item => bugHoleTier(item.id) === 'conditional' ? html`<p class="note" style="margin-top:6px">${HOLE_CONDITIONS[item.id]}</p>` : '';

function openDetail(id, keepScroll = false) {
  const item = stratagemById.get(id);
  if (!item) return;
  const show = keepScroll => openItemSheet(ctx, state, stratagemDetail(item, {
    demolition: Boolean(demolitionProfiles?.[id]),
    force: demolitionProfiles?.[id],
    expandable: true,
    expanded: state.expanded,
  }), {
    label: `${T(item.name)} ${L('상세', 'details')}`,
    keepScroll,
  });
  show(keepScroll);
  // Demolition data is large; learn which stratagems have it only when needed.
  if (!demolitionProfiles) loadDemolition().then(profiles => {
    if (ctx.route?.view === 'arsenal' && state.detail === id && $('#sheet').open && (profiles[id] || bugHoleTier(id))) show(true);
  }).catch(error => {
    console.error(error);
    if (ctx.route?.view === 'arsenal' && state.detail === id && $('#sheet').open) ctx.toast(L('철거 정보를 불러오지 못했습니다.', 'Demolition data could not be loaded.'));
  });
}

// --- Comparison ---------------------------------------------------------------------
// The same card and comparison cells must show the same charge range. A number
// on the base item is only one end of the range, so it cannot win a comparison.
function summaryStats(item) {
  const cells = stats(item);
  if (!CHARGE_RANGE.has(item.id) || !(item.variants?.length > 1)) return cells;
  const low = stats(withVariant(item, item.variants[0]));
  const high = stats(chargeTop(item));
  return cells.map((cell, i) => ({
    ...cell,
    varies: low[i].text !== high[i].text,
    text: rangeText(low[i].text, high[i].text),
    caption: low[i].caption !== high[i].caption ? L('충전량에 따라 변화', 'Varies with charge') : cell.caption,
  }));
}
function comparisonValue(item, index) {
  if (index === 0) {
    if (item.noDirect || item.directLabel || item.directText) return null;
    return [item.damageKind === 'dps' ? 'per-second' : hitKind(item), item.direct];
  }
  if (index === 1) return item.splashText ? null : [item.splashKind ?? 'blast', item.splash];
  if (index === 2) {
    if (item.splashAp != null && item.splashAp !== item.ap) return null;
    return ['ap', item.ap];
  }
  if (item.noReach) return null;
  if (item.range != null) return [item.rangeType || 'range', item.range];
  return item.innerRadius != null ? ['inner', item.innerRadius] : ['outer', item.radius];
}

export function comparisonContent(items) {
  const columns = items.map(item => {
    const cells = summaryStats(item);
    if (item.noDirect) cells[0] = null;
    // Apply the same rule as the detail sheet for a carried weapon with no range.
    if (item.noReach || (isCarried(item) && cells[3].dim && cells[3].text === L('미확인', 'Unverified'))) cells[3] = null;
    return cells;
  });
  const numericRow = (label, index) => {
    const row = columns.map(cells => cells[index]);
    if (row.every(cell => !cell)) return '';
    const labels = new Set(row.filter(Boolean).map(cell => cell.label));
    const header = labels.size === 1 ? [...labels][0] : label;
    const values = items.map((item, i) => row[i] && !row[i].dim && !row[i].varies ? comparisonValue(item, index) : null);
    const known = values.filter(value => Number.isFinite(value?.[1]));
    // A range or a multi-value cell can outrank both fixed values. Skipping just
    // that cell would, for example, crown AP 4 next to AP 3 and AP 4~5.
    const comparable = known.length === row.length
      && new Set(known.map(([, n]) => n)).size > 1 && known.every(([unit]) => unit === known[0][0]);
    const top = comparable ? Math.max(...known.map(([, n]) => n)) : null;
    return html`<tr><th scope="row">${header}</th>${row.map((stat, i) => {
      if (!stat) return html`<td>—</td>`;
      const best = top != null && values[i]?.[1] === top;
      return html`<td class="${best ? 'best' : ''}">${labels.size > 1 ? html`<small>${stat.label}</small>` : ''}${stat.text}${stat.unit || ''}${stat.caption ? html`<small>${stat.caption}</small>` : ''}</td>`;
    })}</tr>`;
  };
  const textRow = (label, pick) => html`<tr><th scope="row">${label}</th>${items.map(item => html`<td>${pick(item) || html`<span class="faint">—</span>`}</td>`)}</tr>`;
  // Cooldown, call-in and uses (user request 2026-12-22), with the list's ship module choice as the detail sheet shows
  // them. The shortest time is marked when every item has a number; uses are not ranked (an Eagle's are per rearm).
  const timeRow = (label, key, unit, how, note = () => '') => {
    const values = items.map(item => (key === 'cooldown' && stratagemStats[item.id]?.cooldownSource === 'conflict' ? 'pending' : timingOf(item)?.[key]));
    if (!values.some(value => typeof value === 'number' || value === 'pending')) return '';
    const displayed = values.map(value => typeof value === 'number' && key === 'cooldown' ? Math.round(value) : value);
    const known = displayed.filter(Number.isFinite);
    const top = how && known.length === values.length && new Set(known).size > 1 ? Math[how](...known) : null;
    return html`<tr><th scope="row">${label}</th>${displayed.map((value, i) => value === 'pending' ? html`<td><span class="faint">${L('미확인', 'Unconfirmed')}</span></td>`
      : typeof value !== 'number' ? html`<td>—</td>` : html`<td class="${value === top ? 'best' : ''}">${num(value)}${unit}${note(items[i]) ? html`<small>${note(items[i])}</small>` : ''}</td>`)}</tr>`;
  };
  const s = L('초', 's');
  return html`<div class="sheet-top"><span>${L('나란히 비교', 'Side by side')}</span><button class="icon-button" type="button" data-close aria-label="${L('닫기', 'Close')}" title="${L('닫기', 'Close')}">${icon('close', 18)}</button></div>
  <div class="sheet-content">
    <h2 id="sheet-title" style="font-size:22px">${items.map(item => T(item.name)).join(' vs ')}</h2>
    ${compareControls()}
    <div class="compare-scroll" role="region" aria-label="${L('비교표', 'Comparison table')}" tabindex="0"><table class="compare-table side" style="--cols:${items.length}">
      ${compareHead(items, { art: iconOf, name: item => item.name, sub: item => categoryOf(item.category).name })}
      <tbody>
        ${numericRow(L('기본 피해', 'Damage'), 0)}
        ${numericRow(L('폭발·아크 피해', 'Blast / arc damage'), 1)}
        ${numericRow(L('관통', 'Penetration'), 2)}
        ${numericRow(L('사거리·반경', 'Range / radius'), 3)}
        ${timeRow(L('재사용 대기시간', 'Cooldown'), 'cooldown', s, 'min')}
        ${timeRow(L('호출 시간', 'Call-in time'), 'callIn', s, 'min')}
        ${timeRow(L('사용 횟수', 'Uses'), 'uses', L('회', ''), null, item => (timingOf(item)?.rearm != null ? L('재무장당', 'Per rearm') : ''))}
        ${timeRow(L('재무장 시간', 'Rearm time'), 'rearm', s, 'min')}
        ${items.some(item => item.variants) ? textRow(L('모드별', 'Modes'), item => item.variants ? html`<ul class="compare-modes">${item.variants.map(v => html`<li><b>${v.name}</b> ${variantBrief(item, v)}</li>`)}</ul>` : '') : ''}
        ${textRow(L('호출 코드', 'Stratagem code'), item => item.input ? keycaps(item.input) : L('미확인', 'Unverified'))}
        ${items.some(item => item.defense) ? textRow(L('방어', 'Defense'), item => item.defense?.type === 'energy' ? L(`보호막 ${num(item.defense.shield?.capacity)} · 재생 ${num(item.defense.shield?.regeneration)}/초`, `Shield ${num(item.defense.shield?.capacity)} · regen ${num(item.defense.shield?.regeneration)}/s`) : item.defense ? L(`본체 체력 ${num(item.defense.body?.hp)} · 장갑 ${item.defense.body?.armor}`, `Body health ${num(item.defense.body?.hp)} · armor ${item.defense.body?.armor}`) : '') : ''}
        ${textRow(L('용도', 'Role'), item => item.tags.map(T).join(' · '))}
        ${textRow(L('사용법', 'How to use'), item => item.usage)}
        ${textRow(L('주의', 'Watch out'), item => item.warning)}
      </tbody>
    </table></div>
    ${compareSimsBlock(items.map(item => ({ name: T(item.name), strike: item.id, recoil: `arsenal/${item.id}` })))}
    <p class="faint" style="font-size:12.5px">${L('한 줄의 수치를 모두 같은 기준으로 비교할 수 있을 때만 가장 좋은 값을 노란색으로 표시합니다. 시간은 짧은 쪽, 피해·관통·사거리는 높은 쪽입니다. 재사용 대기시간과 사용 횟수는 목록의 함선 모듈 설정을 따릅니다.', 'Yellow marks the best value only when the values in a row are directly comparable: the shortest time, or the highest damage, penetration and reach. Cooldown and uses follow the list\'s ship module setting.')}</p>
  </div>`;
}

function toggleCompare(id) {
  if (comparison.toggle(id) && state.detail === id) openDetail(id, true);
}

// --- View lifecycle -------------------------------------------------------------------
export function mount(container, context) {
  bindTips();
  root = container; ctx = context; drawnList = '';
  // A fresh visit has no open detail; leaving through a link skips the close handler that clears it.
  Object.assign(state, { detail: null, variant: '', expanded: false, panelSnapshot: null });
  LEDES.browse = L('스트라타젬마다 피해와 관통, 범위, 그리고 쓰는 법을 정리했습니다. 카드를 누르면 자세한 수치와 그 기준이 열립니다.', 'The damage, penetration, reach and use of every stratagem. Open a card for the detailed numbers and what they are based on.');
  // Two tabs as on the gear view: the catalogue and the ship modules (moved from the gear view, user request 2026-11-26).
  render(root, html`<div class="page-head gear-head"><div><div class="eyebrow">Stratagem Arsenal</div>
    <h1 class="sr-only">${L('스트라타젬 도감', 'Stratagems')}</h1>
    <div class="gear-tabs" role="group" aria-label="${L('스트라타젬 보기', 'Stratagem views')}"><button type="button" data-tab-pick="browse">${L('스트라타젬 도감', 'Stratagems')}</button><button type="button" data-tab-pick="modules">${L('함선 모듈', 'Ship modules')}</button></div>
    <p id="arsenal-lede"></p></div><span class="badge outline" id="arsenal-tally"></span></div>
  <div id="arsenal-browse">
  <div class="arsenal-tools">
    <div class="row">
      <label class="field">${icon('search', 18)}<span class="sr-only">${L('스트라타젬 검색', 'Search stratagems')}</span><input class="input" id="arsenal-q" type="search" placeholder="${L('이름·코드·용도·채권 검색 (예: 도밀타)', 'Search by name, code, role or warbond')}" autocomplete="off"></label>
      <label><span class="sr-only">${L('정렬', 'Sort')}</span><select class="select" id="arsenal-sort">${SORTS.map(sort => html`<option value="${sort.id}">${sort.name}</option>`)}</select></label>
    </div>
    <div class="chip-row">
    <div class="segmented gear-groups" role="group" aria-label="${L('스트라타젬 구분', 'Stratagem type')}"><button type="button" data-permit="">${L('전체', 'All')} <span class="count">${stratagems.length}</span></button>${PERMITS.map(permit => html`<button type="button" data-permit="${permit.id}" style="--dot:${permit.color}"><span class="dot"></span>${permit.name} <span class="count">${stratagems.filter(item => permitOf(item) === permit.id).length}</span></button>`)}</div>
      <div class="segmented" role="group" aria-label="${L('함선 모듈', 'Ship modules')}"><button type="button" data-mod="on">${L('함선 모듈 적용', 'Ship modules on')}</button><button type="button" data-mod="off">${L('미적용', 'Off')}</button></div>
    </div>
    <div class="chip-row">
      <div class="chips" role="group" aria-label="${L('종류', 'Category')}"><button class="chip" type="button" data-cat="">${L('전체', 'All')} <span class="count">${stratagems.length}</span></button>${KINDS.map(kind => html`<button class="chip" type="button" data-cat="${kind.id}" style="--dot:${kind.color}"><span class="dot"></span>${kind.name} <span class="count">${stratagems.filter(kind.test).length}</span></button>`)}</div>
    </div>
    <div class="chip-row">
      <div class="chips" role="group" aria-label="${L('관통력', 'Penetration')}"><button class="chip" type="button" data-ap="">${L('모든 관통력', 'Any penetration')}</button>${AP_FILTERS.map(band => html`<button class="chip" type="button" data-ap="${band.id}">${band.name} <span class="count">${band.label}</span></button>`)}</div>
    </div>
  </div>
  <div class="arsenal-meta"><span id="arsenal-count" role="status"></span><button class="link" type="button" data-reset data-reset-inline>${L('필터 초기화', 'Reset filters')}</button></div>
  <div id="arsenal-grid" class="grid"></div>
  <div id="arsenal-tray" class="tray" data-compare-tray hidden></div>
  </div>
  <div id="arsenal-modules" hidden></div>`);

  comparison.mount(root, ctx);
  const input = $('#arsenal-q', root);
  input.addEventListener('input', () => { state.q = input.value; renderList(); syncUrl(); });
  $('#arsenal-sort', root).addEventListener('change', event => { state.sort = event.target.value; renderList(); syncUrl(); });
  root.addEventListener('click', event => {
    const target = event.target.closest('button, a');
    if (!target) return;
    if (target.dataset.tabPick) { state.tab = target.dataset.tabPick; showTab(); syncUrl(); return; }
    if (target.dataset.cat != null) {
      const id = target.dataset.cat;
      // A dimmed category (none of it under the picked type) lets the type go, as the gear browser's chips do.
      if (id && target.classList.contains('is-empty')) state.p = '';
      state.c = !id ? [] : state.c.includes(id) ? state.c.filter(c => c !== id) : [...state.c, id];
      renderList(); syncUrl();
    }
    else if (target.dataset.ap != null) { state.ap = state.ap === target.dataset.ap ? '' : target.dataset.ap; renderList(); syncUrl(); }
    else if (target.dataset.permit != null) {
      state.p = target.dataset.permit;
      keepKindsInPermit();
      renderList(); syncUrl();
    }
    else if (target.dataset.mod) { state.mod = target.dataset.mod === 'on'; setModulesOn(state.mod); renderList(); syncUrl(); }
    else if (target.dataset.open) openItemPanel(ctx, target.dataset.open);
    else if (target.dataset.compare) toggleCompare(target.dataset.compare);
    else if (target.hasAttribute('data-compare-clear')) comparison.clear();
    else if (target.hasAttribute('data-compare-open')) comparison.open();
    else if (target.hasAttribute('data-reset')) { Object.assign(state, { c: [], ap: '', p: '', q: '', sort: '' }); input.value = ''; $('#arsenal-sort', root).value = ''; renderList(); syncUrl(); }
  });
  // Buttons inside the sheet live outside `root`; register that listener once.
  if (!sheetListener) {
    sheetListener = true;
    bindItemSheetActions('arsenal', state, ctx, { onCompare: toggleCompare, onVariant: syncUrl, onCompareOpen: () => afterSheetClose(comparison.open),
      onCompareRemove: comparison.remove, onCompareDetail: id => afterSheetClose(() => openItemPanel(ctx, id)) });
  }
}
let sheetListener = false;

export function update(route) {
  const q = route.query;
  state.tab = q.tab === 'modules' ? 'modules' : 'browse';
  if (state.tab === 'modules') {
    Object.assign(shipModule, { focus: q.u || '', q: q.q || '', plan: q.plan || '' });
    updateItemDetail(ctx, state, route, null);
    showTab();
    comparison.update(route);
    return;
  }
  const prevMod = state.mod;
  Object.assign(state, {
    c: [...new Set(String(q.c ?? '').split(',').filter(kindOf))],
    // Legacy tool links can ask for unverified AP even though it has no chip.
    ap: apBands.some(band => band.id === q.ap) ? q.ap : '',
    p: PERMITS.some(permit => permit.id === q.p) ? q.p : '',
    q: q.q || '', sort: SORTS.some(sort => sort.id === q.sort) ? q.sort : '',
    mod: q.mod !== 'off',
  });
  // Categories a linked type has nothing in are dropped, as picking the type would; the address then
  // says what the screen shows (syncUrl below).
  const kindsBefore = state.c.length;
  keepKindsInPermit();
  const conflict = state.c.length !== kindsBefore;
  setModulesOn(state.mod);
  $('#arsenal-q', root).value = state.q;
  $('#arsenal-sort', root).value = state.sort;
  if ($('#arsenal-browse', root).hidden || drawnList !== listKey()) showTab();
  const id = stratagemById.has(route.id) ? route.id : null;
  updateItemDetail(ctx, state, route, id, stratagemById.get(id)?.variants, openDetail, { refresh: prevMod !== state.mod });
  if (conflict) syncUrl();
  comparison.update(route);
}

// Gear: browse primaries, secondaries and throwables with their numbers, and
// check a loadout against a faction's key enemies.
//   #/gear[/<weapon>]?cat=<group>&type=<type>&q=<text>&sort=<key>
//   #/gear?tab=loadout&p=<primary>&s=<secondary>&g=<throwable>&st=<a,b,c,d>&f=<faction>
//   #/gear?tab=armor&w=<light|medium|heavy>&a=<armor>&d=<armor>&q=<text>   (body armor grouped by passive, gear-armor.js; d: open its details; q: search)
//   #/gear?tab=boosters&b=<booster>   (boosters, gear-boosters.js)
//   #/gear?tab=modules&u=<module>   now opens the stratagem view's ship module tab (#/arsenal?tab=modules, user request 2026-11-26)
import { personalWeapons } from '../../data/personal-weapons.js';
import { throwableStats } from '../../data/game-catalog.js';
import { THROWS } from '../../core/reach.js';
import { thrownReach } from '../../core/ballistics.js';
import { personalProfiles } from '../../data/personal-profiles.js';
import { weaponImages } from '../../data/weapon-images.js';
import { attachmentParts, weaponAttachments } from '../../data/weapon-attachments.js';
import { quickMelee, bayonetWeapons } from '../../data/melee.js';
import { weaponExperience } from '../../data/weapon-experience.js';
import { apBandOf } from '../../core/ap-bands.js';
import { search, personalNames, withWarbond } from '../../core/search.js';
import { warbondSources } from '../../data/warbond-sources.js';
import { num, strongest } from '../../core/explain.js';
import { html, raw, render, $, $$, icon, badge, external, reloadPrompt } from '../dom.js';
import { blastFigure, blastCaption } from '../blast.js';
import { ballisticsBlock } from '../ballistics-view.js';
import { recoilSimBlock } from '../recoil-sim.js';
import { compareSimsBlock } from '../compare-sims.js';
import { modeIcon } from '../mode-icons.js';
import { detailColumns, detailDisclosure, detailModeList, detailStatCell, rangeGrid, bindItemSheetActions, afterSheetClose, FEAR_SLOW_NOTE, FORCE_NOTE, durableNote, AP_NOTE, ERGONOMICS_LOW, ergonomicsNote, itemDetailToggle, itemVariantPanel, openItemPanel, openItemSheet, updateItemDetail } from '../item-detail.js';
import { createComparison, compareHead, compareControls, compareAction } from '../comparison.js';
import { warbondChip } from '../warbond-chip.js';
import { bindTips, tipLabel, heatSwapCaption, coolLabel } from '../tips.js';
import { GROUPS, groupOf, typeName, weaponById, displayName, orderTypes, oneHanded, holeTier, HOLE_OUTER, HOLE_INNER, HOLE_CONDITIONS } from '../gear-shared.js';
import { recoilStats, gameErgonomics } from '../recoil-shared.js';
import { chip, placed, chipRow, lowErgonomicsChip } from '../chips.js';
import { L, T, lang } from '../../core/i18n.js';

const DOT_ICON = { gas: 'gas', fire: 'fire', arc: 'arc', electric: 'arc' };
const ELEMENTS = { fire: L('화상', 'Fire'), gas: L('가스', 'Gas'), arc: L('아크', 'Arc'), electric: L('아크', 'Arc') };
// Chip words, the game's trait names (user requests 2026-11-27): fire is '인화성' (INCENDIARY) on chips, while damage
// labels keep ELEMENTS; arc stays '아크' (ARC).
const TRAIT_BADGES = { fire: L('인화성', 'Incendiary'), guided: L('유도', 'Guided'), arc: L('아크', 'Arc'), stun: L('기절', 'Stun'), 'charge-up': L('차지업', 'Charge-up'), 'one-handed': L('한손', 'One-handed') };
const SORTS = [
  { id: '', name: L('기본 순서', 'Default order') },
  { id: 'damage', name: L('피해 순', 'Damage'), value: w => w.direct != null ? w.direct * (w.pellets || 1) : w.splash },
  { id: 'ap', name: L('관통력 순', 'Penetration'), value: w => w.ap ?? w.splashAp },
  { id: 'magazine', name: L('탄창 순', 'Magazine'), value: w => w.magazine ?? w.throwableCapacity },
  { id: 'rpm', name: L('연사 순', 'Fire rate'), value: w => w.rpm },
  // The game armory's ergonomics first, as the details show it (user request 2026-12-08).
  { id: 'ergonomics', name: L('인체공학형 순', 'Ergonomics'), value: w => gameErgonomics(`gear/${w.id}`) ?? w.ergonomics },
];

let root, ctx;
const state = { tab: 'browse', cat: 'primary', type: '', hand: false, hole: false, q: '', sort: '', detail: null, variant: '', expanded: false, compare: new Set() };
const comparison = createComparison({ state, byId: weaponById, name: displayName, content: gearComparison, label: L('장비 비교', 'Gear comparison') });
const HOLE = {
  outer: [L('굴 파괴', 'Closes bug holes'), L(`철거력 ${HOLE_OUTER} 이상이라 굴 밖에 맞혀도 버그 구멍이 닫힙니다.`, `Demolition force ${HOLE_OUTER}+: closes a bug hole even hitting outside it.`)],
  inner: [L('굴 안쪽 파괴', 'Bug holes from inside'), L(`폭발 철거력 ${HOLE_INNER} 이상이라 굴 안쪽에 넣어 터뜨려야 버그 구멍이 닫힙니다.`, `Blast demolition force ${HOLE_INNER}+: closes a bug hole when it explodes inside.`)],
  conditional: [L('굴 안쪽 파괴 · 조건부', 'Bug holes from inside · conditional'), ''],
};
const holeText = (w, tier) => tier === 'conditional' ? HOLE_CONDITIONS[w.id] : HOLE[tier][1];

// --- Pieces ------------------------------------------------------------------------
export function weaponArt(w, cls = 'gear-art') {
  const image = weaponImages[w.id];
  return html`<span class="${cls}" data-group="${w.category}">${image ? html`<img src="${image.src}" alt="" width="${image.width}" height="${image.height}" loading="lazy" decoding="async">` : html`<span class="faint">${w.code || ''}</span>`}</span>`;
}

const dim = text => ({ text, dim: true });
const value = (number, unit = '') => number == null ? dim(L('미확인', 'Unverified')) : { text: num(number), unit };
const apOf = w => w.ap ?? w.splashAp;
const apText = w => {
  const ap = apOf(w);
  if (ap == null) return null;
  return w.ap != null && w.splashAp != null && w.splashAp !== w.ap ? `AP ${w.ap}/${w.splashAp}` : `AP ${ap}`;
};
// How a throwable goes off: timer, impact, proximity or a choice of timers.
export const fuseText = w => w.fuseType === 'impact' ? L('충격식', 'Impact') : w.fuseType === 'proximity' ? L('근접 감지', 'Proximity') : w.fuseType === 'selectable' && w.fuseOptions?.length ? L(`${w.fuseOptions.map(num).join('/')}초 선택`, `${w.fuseOptions.map(num).join('/')}s selectable`) : w.fuse != null ? `${num(w.fuse)}${L('초', 's')}` : null;
const isUtility = w => w.direct == null && w.splash == null && w.dot?.perSecond == null;
// What the main hit is, for its labels (user request 2026-11-26): an arc, a laser beam, a flame spray or a direct hit.
const hitKind = w => ({ arc: 'arc', beam: 'beam', spray: 'spray' })[w.delivery] ?? 'direct';
// Burning after a flame spray sets a target alight: the Fire status, as on the stratagem flamethrowers
// (data-support.js flamethrower, data-equipment.js hot-dog and flame-sentry: 100/s, AP 4, 3 s).
const BURN = { perSecond: 100, ap: 4, duration: 3 };
// It also shows on a weapon whose attack sets targets on fire (the datamine Fire status) where the wiki infobox gives
// no fire damage (Coyote, Cookout, Immolation; user request 2026-11-26: Hyena shows its wiki 100/s, they showed none).
// The Cookout page's change history gives the same 100 ('Burn damage increased from 50 to 100').
const burns = w => (hitKind(w) === 'spray' || w.dot?.perSecond == null) && (w.statuses ?? []).includes('Fire');
// The Arc grenade's main record is a burst with no damage; its damage is the arcs it lets out (wiki: 100 per arc),
// so the sheet shows the arc as its hit, its radius as the arc reach and no component table (user request 2026-11-26).
function shownAs(w) {
  const arc = w.splash === 0 && w.variants?.find(v => v.delivery === 'arc');
  if (!arc) return w;
  const hit = Object.fromEntries(['direct', 'durable', 'ap', 'demolition', 'stun', 'push', 'delivery', 'statuses'].map(key => [key, arc[key]]));
  return { ...w, ...hit, splash: null, splashAp: null, splashDemolition: null, splashStun: null, splashPush: null, innerRadius: null, variants: [] };
}

// Four headline numbers, chosen for what matters on that kind of item.
export function gearStats(w) {
  w = shownAs(w);
  const damage = hitKind(w) === 'spray' && w.dot?.perSecond != null
    ? { label: L('화염 피해', 'Fire damage'), text: num(w.dot.perSecond), unit: '/s', caption: L('분사 중 초당', 'Per second of spray') }
    : w.direct != null && w.damageKind === 'dps'
    ? { label: L('지속 피해', 'Damage/s'), text: num(w.direct), unit: '/s', caption: L('광선 초당', 'Beam per second') }
    : w.direct != null
    ? { label: L('피해', 'Damage'), text: w.pellets > 1 ? `${num(w.direct)}×${w.pellets}` : num(w.direct), caption: w.pellets > 1 ? L(`펠릿 ${w.pellets}개`, `${w.pellets} pellets`) : w.splash ? L(`+ 폭발 ${num(w.splash)}`, `+ ${num(w.splash)} blast`) : hitKind(w) === 'arc' ? L('아크 1개', 'Per arc') : L('한 발', 'Per shot') }
    : w.splash != null ? { label: L('폭발 피해', 'Blast damage'), text: num(w.splash), caption: w.id === 'hive' ? L(`+ 초소형 미사일 ${w.shrapnelCount}발`, `+ ${w.shrapnelCount} micro missiles`) : w.shrapnelCount ? L(`+ 파편 ${w.shrapnelCount}개`, `+ ${w.shrapnelCount} fragments`) : w.innerRadius != null ? L(`반경 ${num(w.innerRadius)}m`, `${num(w.innerRadius)} m radius`) : L('중심부 최대', 'Max at center') }
    : w.dot?.perSecond != null ? { label: L('지속 피해', 'Damage/s'), text: num(w.dot.perSecond), unit: '/s', caption: ELEMENTS[w.dot.element] || '' }
    : { label: L('피해', 'Damage'), ...dim(isUtility(w) ? L('없음', 'None') : L('미확인', 'Unverified')), caption: isUtility(w) ? L('지원용', 'Utility') : '' };
  const ap = apText(w);
  const pen = { label: L('관통', 'Penetration'), ...(ap ? { text: ap } : dim(isUtility(w) ? '—' : L('미확인', 'Unverified'))), caption: ap ? apBandOf({ ap: apOf(w) })?.name : '' };
  if (w.category === 'throwable') {
    return [damage, pen,
      w.radius != null && w.innerRadius != null ? { label: L('반경', 'Radius'), text: num(w.innerRadius), unit: 'm', caption: blastCaption(w) }
        : w.radius != null ? { label: L('반경', 'Radius'), text: num(w.radius), unit: 'm', caption: '' } : { label: L('반경', 'Radius'), ...dim('—') },
      { label: L('소지', 'Carried'), ...value(w.throwableCapacity, L('개', '')), caption: fuseText(w) ? L(`신관 ${fuseText(w)}`, `Fuse: ${fuseText(w)}`) : '' }];
  }
  const ammo = w.heatCapacity?.seconds != null ? { label: L('과열까지', 'Until overheat'), text: num(w.heatCapacity.seconds), unit: L('초', 's'), caption: w.heatCapacity.shots ? L(`약 ${w.heatCapacity.shots}발`, `About ${w.heatCapacity.shots} shots`) : L('무한 탄약', 'Unlimited ammo') }
    : w.heatCapacity?.shots != null ? { label: L('과열까지', 'Until overheat'), text: num(w.heatCapacity.shots), unit: L('발', ' shots'), caption: L('연달아 쏠 때', 'Firing nonstop') }
    // Melee weapons show swings, unverified where the wiki gives no rate (Stun Lance, Stun Baton), never a magazine.
    : w.type === 'melee' ? { label: L('휘두르기', 'Swings'), ...(w.swingsPerMinute != null ? { text: num(w.swingsPerMinute), unit: L('/분', '/min') } : dim(L('미확인', 'Unverified'))), caption: L('근접', 'Melee') }
    : { label: L('탄창', 'Magazine'), ...value(w.magazine), caption: w.spareMags != null ? L(`예비 ${w.spareMags}개`, `${w.spareMags} spare`) : w.spareRounds != null ? L(`예비탄 ${w.spareRounds}`, `${w.spareRounds} spare rounds`) : '' };
  const rate = w.rpmModes?.length > 1 ? { label: L('연사', 'Fire rate'), text: w.rpmModes.map(num).join('/'), caption: L('분당 · 모드별', 'RPM · by mode') }
    : w.rpm != null ? { label: L('연사', 'Fire rate'), text: num(w.rpm), caption: L('분당 발수', 'Rounds per minute') }
    : w.reload != null ? { label: L('재장전', 'Reload'), text: num(w.reload), unit: L('초', 's') } : { label: L('연사', 'Fire rate'), ...dim('—') };
  return [damage, pen, ammo, rate];
}

const statRow = w => html`<dl class="stat-row">${gearStats(w).map(stat => html`<div><dt>${stat.label}</dt><dd class="${stat.dim ? 'dim' : ''}" title="${stat.dim ? stat.text : ''}">${lang === 'en' && stat.dim && stat.text === 'Unverified' ? '?' : stat.text}${stat.unit ? html`<small>${stat.unit}</small>` : ''}</dd></div>`)}</dl>`;

// How loud it is (user request 2026-11-27): the attack datamine's weapon noise 'supressor_small' (the wiki's Suppressed
// trait: heard within about 12-13 m) or 'none' (melee, Caltrops, Stim Pistol), and the wiki pages for the Throwing
// Knife ('thrown silently'), the Urchin ('no noise when pulsing') and the Re-Educator (heard within 1-2 m, but a miss
// alerts enemies). The Grenade Pistol (datamine 'weapon_small', loud blast) and the Constitution (only its bayonet is
// silent) get none.
// '소음' is the game's word for the SUPPRESSED trait (user request 2026-11-27).
const QUIET = L('소음', 'Suppressed'), SILENT = L('무음', 'Silent');
const SUPPRESSED_TIP = L('소음기 무기입니다. 약 12~13m 안에서만 들리고, 빗나간 탄에 적이 덜 반응합니다.', 'Suppressed: heard within about 12-13 m, and missed shots alert enemies less.');
const SOUND = {
  suppressor: [QUIET, SUPPRESSED_TIP], smg: [QUIET, SUPPRESSED_TIP], censor: [QUIET, SUPPRESSED_TIP], pistol: [QUIET, SUPPRESSED_TIP],
  're-educator': [QUIET, L('약 1~2m 안에서만 들립니다. 다만 빗나가면 적이 알아챕니다.', 'Heard within about 1-2 m, but a miss alerts enemies.')],
  'throwing-knife': [SILENT, L('소리 없이 던집니다. 빗나가도 주변 적이 알아채지 않습니다.', 'Thrown silently; a miss does not alert nearby enemies.')],
  urchin: [SILENT, L('작동할 때 소리가 나지 않습니다.', 'Makes no noise when it pulses.')],
  caltrops: [SILENT, L('소리를 내지 않습니다.', 'Makes no noise.')],
  'stim-pistol': [SILENT, L('소리를 내지 않습니다.', 'Makes no noise.')],
};
const soundOf = w => SOUND[w.id] ?? (w.type === 'melee' ? [SILENT, L('근접 공격은 소리를 내지 않습니다.', 'Melee attacks make no noise.')] : null);

// The weapon's chips by role (chips.js orders them).
function traitChips(w, { detail = false } = {}) {
  const list = [];
  const sound = soundOf(w);
  if (sound) list.push(chip('trait', sound[0], { title: sound[1] }));
  const hole = holeTier(w);
  if (hole) list.push(chip('ability', HOLE[hole][0], { title: holeText(w, hole) }));
  // Gas reads '부식성', the game's word for the CAUSTIC trait (user request 2026-11-27).
  if (w.dot?.element) list.push(chip('element', w.dot.element === 'fire' ? TRAIT_BADGES.fire : w.dot.element === 'gas' ? L('부식성', 'Caustic') : ELEMENTS[w.dot.element] || w.dot.element));
  // Wiki infobox traits (traitTags); not repeated when the over-time damage badge already shows that effect.
  const dotTag = { fire: 'fire', arc: 'arc', electric: 'arc' }[w.dot?.element];
  // Every secondary is one-handed, so the list does not say so (user request 2026-11-27); its details do (2026-12-11).
  for (const tag of w.traitTags || []) if (tag !== dotTag && !(tag === 'one-handed' && w.category === 'secondary' && !detail)) list.push(chip(tag === 'fire' || tag === 'arc' ? 'element' : 'trait', TRAIT_BADGES[tag]));
  // Weapons of the explosive type already say so with their type badge, so only the others get this one.
  if (w.category !== 'throwable' && w.type !== 'explosives' && w.splash > 0) list.push(chip('element', L('폭발성', 'Explosive'), { tone: '' }));
  if (w.heatCapacity?.raw) list.push(chip('trait', L('과열식', 'Heat-based')));
  // The Lasgun has no heat sinks to change and the Blitzer no magazine; only their details say so (user request 2026-12-17).
  if (detail && (w.id === 'lasgun' || w.id === 'blitzer')) list.push(chip('trait', L('재장전 없음', 'No reload')));
  if (w.pellets > 1) list.push(chip('trait', L('산탄', 'Pellets')));
  list.push(lowErgonomicsChip(gameErgonomics(`gear/${w.id}`) ?? w.ergonomics));
  // Selectable firing modes only: variants are damage components (an impact
  // and its delayed explosion), not modes the player switches between.
  const modes = personalProfiles[w.id]?.modes.length ?? 0;
  // A weapon whose tabs are magazine attachments (the Shear) gets no count chip (user request 2026-12-12).
  if (modes > 1 && !byMagazine(w)) list.push(chip('trait', L(`모드 ${modes}`, `${modes} modes`)));
  return list;
}

function card(w) {
  return html`<article class="card gear-card${state.compare.has(w.id) ? ' selected' : ''}" style="--cat:${groupOf(w.category).color}" data-id="${w.id}">
    <button class="card-open" type="button" data-open="${w.id}" aria-label="${displayName(w)}${w.code ? ` ${w.code}` : ''} ${L('자세히 보기', 'details')}">
      ${weaponArt(w)}
      <div class="gear-title"><h3>${displayName(w)}</h3><p class="en">${lang === 'en' ? '' : w.en}</p></div>
      <div class="chips gear-traits">${chipRow([chip('class', typeName(w.type)), ...traitChips(w)])}</div>
      ${statRow(w)}
    </button>
    ${comparison.button(w.id)}
  </article>`;
}

// --- Browse ------------------------------------------------------------------------
const typesOf = cat => orderTypes(new Set(personalWeapons.filter(w => w.category === cat).map(w => w.type)));
const fields = w => withWarbond({ names: personalNames(w), text: [typeName(w.type), groupOf(w.category).name] }, warbondSources[`gear/${w.id}`]);

function visibleItems() {
  // A search looks across every group, so "세열" finds the grenade from the rifle list.
  let items = state.q ? personalWeapons : personalWeapons.filter(w => w.category === state.cat && (!state.type || w.type === state.type) && (!state.hand || oneHanded(w)) && (!state.hole || holeTier(w)));
  items = search(items, state.q, fields);
  const sort = SORTS.find(item => item.id === state.sort);
  if (sort?.value) items = [...items].sort((a, b) => (sort.value(b) ?? -1) - (sort.value(a) ?? -1));
  return items;
}

function syncUrl() {
  const query = state.tab === 'loadout' ? { tab: 'loadout', ...loadoutQuery() } : state.tab === 'armor' ? { tab: 'armor', w: armor.weight, p: armor.passive, a: armor.focus, d: armor.detail, q: armor.q } : state.tab === 'boosters' ? { tab: 'boosters', b: booster.focus, q: booster.q } : { cat: state.cat === 'primary' ? '' : state.cat, type: state.type, h: state.hand ? '1' : '', bh: state.hole ? '1' : '', q: state.q, sort: state.sort };
  ctx.replace({ view: 'gear', id: state.detail, query: { ...query, m: state.detail ? state.variant : '', full: state.expanded ? '1' : '' } });
}

function renderBrowse() {
  const items = visibleItems();
  // A sort that cannot reorder this list (no item here has the value, or all share one) is greyed out: the throwables
  // have no fire rate.
  for (const option of $('#gear-sort', root).options) {
    const sort = SORTS.find(item => item.id === option.value);
    option.disabled = Boolean(sort?.value) && new Set(items.map(item => sort.value(item) ?? -1)).size < 2;
  }
  for (const button of $$('[data-cat]', root)) button.setAttribute('aria-pressed', String(!state.q && button.dataset.cat === state.cat));
  const types = typesOf(state.cat);
  // Count each type, one-handed, and bug-hole chip in a single pass over the active group.
  const inCat = personalWeapons.filter(w => w.category === state.cat);
  let showHandAll = true, hasHand = false, showHoleAll = true, hasHole = false;
  let handCount = 0, holeCount = 0;
  const typeCounts = new Map();
  for (const w of inCat) {
    const isHand = oneHanded(w);
    const isHole = Boolean(holeTier(w));
    if (isHand) hasHand = true; else showHandAll = false;
    if (isHole) hasHole = true; else showHoleAll = false;
    if ((!state.hand || isHand) && (!state.hole || isHole)) typeCounts.set(w.type, (typeCounts.get(w.type) || 0) + 1);
    if ((!state.type || w.type === state.type) && (!state.hole || isHole) && isHand) handCount++;
    if ((!state.type || w.type === state.type) && (!state.hand || isHand) && isHole) holeCount++;
  }
  const showHand = hasHand && !showHandAll;
  const showHole = hasHole && !showHoleAll;
  const typeCount = type => typeCounts.get(type) || 0;
  render($('#gear-types', root), types.length > 1 ? html`<button class="chip" type="button" data-type="" aria-pressed="${!state.type}">${L('전체', 'All')}</button>${types.map(type => html`<button class="chip ${typeCount(type) ? '' : 'is-empty'}" type="button" data-type="${type}" aria-pressed="${state.type === type}">${typeName(type)} <span class="count">${typeCount(type)}</span></button>`)}${showHand ? html`<button class="chip chip-hand ${handCount ? '' : 'is-empty'}" type="button" data-hand aria-pressed="${state.hand}" title="${L('달리면서 쏘거나 방패, 임무 물건을 든 채 쓸 수 있는 무기', 'Weapons you can fire while jogging or while holding a shield or mission item')}">${L('한손 무기만', 'One-handed only')} <span class="count">${handCount}</span></button>` : ''}${showHole ? html`<button class="chip chip-hole ${holeCount ? '' : 'is-empty'}" type="button" data-hole aria-pressed="${state.hole}" title="${L('버그 구멍을 닫을 수 있는 무기(굴 밖에서도 닫히는 것과 굴 안쪽에 넣어야 하는 것)', 'Weapons that can close bug holes (from outside, or only from inside the hole)')}">${L('굴 파괴 가능', 'Closes bug holes')} <span class="count">${holeCount}</span></button>` : ''}` : '');
  $('#gear-types', root).hidden = Boolean(state.q) || types.length < 2;
  const total = inCat.length;
  $('#gear-count', root).innerHTML = html`<span>${L(html`<b>${items.length}</b>개 표시${state.q ? ' · 모든 분류에서 검색' : ` · ${groupOf(state.cat).name} ${total}개`}`, html`Showing <b>${items.length}</b>${state.q ? ' · searching every group' : ` of ${total} ${groupOf(state.cat).name.toLowerCase()}`}`)}</span>`.toString();
  render($('#gear-grid', root), items.length ? items.map(card) : html`<div class="empty" style="grid-column:1/-1"><h3>${L('맞는 장비가 없습니다', 'No matching gear')}</h3><p>${L('검색어를 줄이거나 분류를 바꿔 보세요.', 'Try a shorter search or another group.')}</p></div>`);
}

// --- Detail sheet ------------------------------------------------------------------
// Same order as the stratagem sheet: damage (direct, blast, durable, penetration, fragments, over time),
// reach, ammo, fire rate and reload, handling, throwable facts, quick melee.
// Recoil for the detailed stats: the wiki's own recoil cell (EXTRA_STATS) and the base kick and climb (weapon-recoil.js).
const recoilCells = w => [...(w.extraStats ?? []).filter(cell => cell.label === '반동').map(cell => ({ label: L('반동 수치', 'Recoil rating'), text: num(cell.value), unit: cell.unit, caption: cell.caption })), ...recoilStats(`gear/${w.id}`)];

// The best ergonomics the attachment table reaches from `base` (the default attachments): in each slot, the option
// with the most ergonomics in place of the default one (the free level 1 part).
function bestErgonomics(w, base) {
  const slots = new Map();
  for (const it of weaponAttachments[w.id] ?? []) {
    const part = attachmentParts[it.part];
    if (part) (slots.get(part.slot) ?? slots.set(part.slot, []).get(part.slot)).push({ ...it, e: part.effects?.ergonomics ?? 0 });
  }
  let best = base;
  for (const list of slots.values()) {
    // A fixed part already contributes to the game screen's base ergonomics.
    if (list.some(it => it.builtIn)) continue;
    const current = list.find(it => it.level === 1 && it.cost === 0);
    if (current) best += Math.max(...list.map(it => it.e)) - current.e;
  }
  return best;
}

// The reload and tactical reload of a weapon, the missing ones taken from its default magazine (the free level 1
// magazine of its attachment table) when that magazine's reload is the weapon's own. Modes of a weapon with several
// (an underbarrel has no reload of its own) are left as they are.
function withDefaultMagazineReload(w) {
  if (w.reloadTactical != null || (personalProfiles[w.id]?.modes.length ?? 0) > 1) return w;
  const mag = (weaponAttachments[w.id] ?? []).map(it => ({ ...it, part: attachmentParts[it.part] }))
    .find(it => it.part.slot === 'magazine' && it.level === 1 && it.cost === 0)?.part.effects;
  if (mag?.reloadTactical == null || mag.reload == null) return w;
  // A heat weapon whose wiki reload is its heat sink's swap before overheating (Scythe 3 s): the overheated time
  // (1.8 s) is the main reload, as for the Sickle.
  const heatSwap = w.heatCapacity?.raw && w.reload === mag.reloadTactical;
  if (w.reload != null && w.reload !== mag.reload && !heatSwap) return w;
  return { ...w, reload: mag.reload, reloadTactical: mag.reloadTactical };
}

// The spare ammo line under the magazine: spare magazines (or fuel tanks), or rounds loaded one at a time.
const spareText = w => w.spareMags != null ? (w.fuel ? L(`예비 연료통 ${num(w.spareMags)}개`, `${num(w.spareMags)} spare tanks`) : L(`예비 탄창 ${num(w.spareMags)}개`, `${num(w.spareMags)} spare magazines`))
  : w.spareRounds != null ? L(`예비탄 ${num(w.spareRounds)}발 · 한 발씩 장전`, `${num(w.spareRounds)} spare rounds · loaded one at a time`) : '';

function detailRows(w) {
  const rows = [];
  // Numbers show at full strength; words (a fuse type, raw wiki text) are dimmed.
  const add = (label, text, unit = '', caption = '') => text != null && rows.push({ label, text, unit, caption, dim: !/\d/.test(String(text)) });
  const s = L('초', 's'), perSecond = L('/초', '/s');
  const kind = hitKind(w);
  // A flame spray: the wiki's damage per second while the flames touch, then one particle (user request 2026-11-26).
  if (kind === 'spray' && w.dot?.perSecond != null) {
    add(L('화염 피해', 'Fire damage'), num(w.dot.perSecond), perSecond, L('불길이 닿는 동안', 'While the flames touch · wiki value'));
    rows.at(-1).icon = 'fire';
  }
  if (w.direct != null && w.damageKind === 'dps') add(L('광선 피해', 'Beam damage'), num(w.direct), perSecond, L('광선이 닿는 동안', 'While the beam is on target'));
  if (w.direct != null && w.damageKind === 'dps') rows.at(-1).icon = 'laser';
  // The Torcher's flames frighten for 1 s and slow for 0.5 s, a note on the label (user request 2026-12-07).
  else if (w.direct != null && kind === 'spray') add(w.id === 'torcher' ? tipLabel(L('입자 피해', 'Particle damage'), FEAR_SLOW_NOTE()) : L('입자 피해', 'Particle damage'), num(w.direct), '', L('분사 입자 1개', 'One spray particle'));
  else if (w.direct != null) add(w.pellets > 1 ? L('펠릿당 피해', 'Damage per pellet') : kind === 'arc' ? L('아크 피해', 'Arc damage') : kind === 'beam' ? L('광선 피해', 'Beam damage') : L('직격 피해', 'Direct damage'), num(w.direct), '', w.pellets > 1 ? L(`${w.pellets}발 모두 맞으면 ${num(w.direct * w.pellets)}`, `${num(w.direct * w.pellets)} if all ${w.pellets} hit`) : L('관통이 장갑보다 높을 때 들어가는 피해', 'Damage when penetration beats the armor'));
  // Arc and beam hits carry their damage icon (user request 2026-11-26).
  if (w.direct != null && w.damageKind !== 'dps' && kind !== 'spray' && !(w.pellets > 1)) rows.at(-1).icon = kind === 'arc' ? 'arc' : kind === 'beam' ? 'laser' : 'ballistic';
  // Direct, durable, then blast damage (user request 2026-11-26); the volley counts follow them.
  if (w.durable != null) add(tipLabel(L('내구 피해', 'Durable damage'), durableNote(w.direct, w.durable)), num(w.durable), '', L('단단한 부위에 들어가는 피해', 'Damage against durable parts'));
  if (w.splash != null) add(L('폭발 피해', 'Blast damage'), num(w.splash), '', w.splashAp != null ? L(`폭발 AP ${w.splashAp}`, `Blast AP ${w.splashAp}`) : '');
  if (w.splash != null) rows.at(-1).icon = 'blast';
  // Only firing modes carry ammoPerShot (all barrels at once, a volley).
  if (w.ammoPerShot > 1 && w.direct != null) add(L('한 번에 발사', 'Fired at once'), num(w.ammoPerShot), L('발', ''), L(`모두 맞으면 ${num(w.direct * (w.pellets || 1) * w.ammoPerShot)}`, `${num(w.direct * (w.pellets || 1) * w.ammoPerShot)} if all hit`));
  // Fires whatever is left in the magazine (Variable "Total"), so the full magazine is the most.
  if (w.ammoAll && w.direct != null && w.magazine != null) add(L('한 번에 발사', 'Fired at once'), num(w.magazine), L('발', ''), L(`남은 탄 전부 · 가득 차 있으면 모두 맞을 때 ${num(w.direct * w.magazine)}`, `Every round left · ${num(w.direct * w.magazine)} if a full magazine all hits`));
  // Extra cells (EXTRA_STATS in personal-display.mjs), each with its group of rows.
  const UNIT_EN = { '초': 's', '개': '' };
  // The wiki's recoil cell goes to the detailed stats with the other recoil numbers (recoilCells).
  const extra = after => (w.extraStats ?? []).filter(cell => cell.after === after && cell.label !== '반동')
    .forEach(cell => add(cell.label, typeof cell.value === 'number' ? num(cell.value) : cell.value, lang === 'en' ? UNIT_EN[cell.unit] ?? cell.unit : cell.unit, cell.caption));
  if (apOf(w) != null) add(tipLabel(L('관통', 'Penetration'), AP_NOTE), apText(w), '', apBandOf({ ap: apOf(w) })?.name);
  const missile = w.id === 'hive' && w.variants?.find(v => v.id === 'micro-missile');
  if (missile) add(L('초소형 미사일', 'Micro missiles'), num(w.shrapnelCount), L('발', ''),
    L(`1발당 직격 ${num(missile.direct)} (AP ${missile.ap}) · 폭발 ${num(missile.splash)} (AP ${missile.splashAp})`,
      `Each deals ${num(missile.direct)} impact (AP ${missile.ap}) and ${num(missile.splash)} blast damage (AP ${missile.splashAp})`));
  else if (w.shrapnelCount) add(L('파편', 'Fragments'), num(w.shrapnelCount), L('개', ''), L('폭발 1회당 · 다 맞지는 않음', 'Per explosion · not all of them hit'));
  // How far those fragments can land (core/ballistics.js thrownReach; user request 2026-12-23).
  const fragmentReach = !missile && w.shrapnelCount ? thrownReach(w.variants?.find(v => v.id === 'shrapnel')?.record) : null;
  if (fragmentReach) add(L('파편 최대 도달 거리', 'Farthest fragment reach'), L(`약 ${num(fragmentReach)}`, `About ${num(fragmentReach)}`), 'm', L('평지에서 터질 때 · 높은 곳에서 터지면 더 멀리', 'burst on level ground · farther from a burst higher up'));
  extra('damage');
  // A flame spray's wiki damage is its spray (above), so its burn is the Fire status instead.
  if (w.dot?.perSecond != null && kind !== 'spray') add(L(`${ELEMENTS[w.dot.element] || '지속'} 피해`, `${ELEMENTS[w.dot.element] || 'Over-time'} damage`), num(w.dot.perSecond), perSecond, w.dot.duration != null ? L(`${num(w.dot.duration)}초 동안`, `For ${num(w.dot.duration)}s`) : w.dot.element === 'gas' ? L('중독되어 있는 동안', 'While poisoned') : L('불이 붙어 있는 동안', 'While it burns'));
  // Gas and arc damage rows carry the wiki damage icon.
  if (w.dot?.perSecond != null && kind !== 'spray' && DOT_ICON[w.dot.element]) rows.at(-1).icon = DOT_ICON[w.dot.element];
  if (burns(w)) {
    const after = kind === 'spray' ? L('분사 피해와 별도', 'on top of the spray') : w.delivery === 'explosion' ? L('폭발 피해와 별도', 'on top of the blast') : L('탄 피해와 별도', 'on top of the hit');
    add(L('화상 피해', 'Burn damage'), num(BURN.perSecond), perSecond, L(`AP ${BURN.ap} · 지속 ${BURN.duration}초 · `, `AP ${BURN.ap} · ${BURN.duration} s · `) + after);
    rows.at(-1).icon = 'fire';
  }
  if (w.radius != null && w.innerRadius != null) add(L('폭발 반경', 'Blast radius'), num(w.innerRadius), 'm', blastCaption(w));
  else if (w.radius != null && kind === 'arc') add(L('아크 범위', 'Arc reach'), num(w.radius), 'm');
  else if (w.radius != null) add(L('폭발 반경', 'Blast radius'), num(w.radius), 'm', L('외곽', 'Outer'));
  extra('reach');
  // A throwable's farthest throw (core/reach.js; none for the grenades that fly on by themselves) and, where it has one,
  // its arming delay (game files, user request 2026-12-03).
  const thrown = throwableStats[w.id];
  if (w.category === 'throwable' && THROWS[w.id]) add(L('최대 투척 거리', 'Farthest throw'), num(THROWS[w.id]), 'm', L('서서 높이 던질 때 · 방어구 패시브 적용 전', 'thrown high while standing · before armor passives'));
  if (thrown?.arming) add(L('무장 지연', 'Arming delay'), num(thrown.arming), L('초', 's'), L('던진 뒤 터질 수 있게 될 때까지', 'after the throw, before it can go off'));
  // The deployed shield of the Shield grenade (wiki datamine table).
  if (w.shield) {
    // A shield that never regenerates (regen 0, the G/SH-39) has no regen delay to show: its lifetime is an extra cell.
    add(L('실드 체력', 'Shield health'), num(w.shield.capacity), '', w.shield.regen ? L(`재생 초당 ${num(w.shield.regen)}`, `Regen ${num(w.shield.regen)}/s`) : L('재생 없음', 'No regen'));
    add(L('실드 반경', 'Shield radius'), num(w.shield.radius), 'm', L('전방위', 'All around'));
    if (w.shield.regen) add(L('재생 대기', 'Regen delay'), num(w.shield.regenDelay), s, L(`맞은 뒤 · 깨지면 ${num(w.shield.brokenDelay)}초`, `After a hit · ${num(w.shield.brokenDelay)} s once broken`));
  }
  // Spare ammo is the magazine cell's second line (user request 2026-11-24); a heat weapon has no magazine,
  // so its spare heatsinks go under 'until overheat' instead.
  const spare = spareText(w), heat = w.heatCapacity?.raw;
  if (w.magazine != null) add(w.fuel ? L('연료', 'Fuel') : L('용량', 'Capacity'), num(w.magazine), w.fuel ? '' : L('발', ''), spare);
  else if (w.spareMags != null && !heat) add(L('예비 탄창', 'Spare magazines'), num(w.spareMags), L('개', ''), L('최대 보유', 'Maximum carried'));
  // What a supply box gives back, the ammo box's in the caption (wiki infobox, user request 2026-12-21): magazines,
  // rounds or heat sinks as the weapon counts its spares; one number per ammunition where it has two.
  if (w.refill?.supply) {
    const unit = w.spareRounds != null ? L('발', ' rounds') : heat ? L('개', '') : L('탄창', ' mags');
    const label = text => text === 'Flamethrower' ? L('화염방사기', 'flamethrower') : text;
    const amount = parts => parts.length === 1 ? `${num(parts[0].count)}${unit}` : parts.map(p => `${num(p.count)} (${label(p.label)})`).join(' · ');
    const one = w.refill.supply.length === 1;
    add(L('보급 상자', 'Supply box'), one ? num(w.refill.supply[0].count) : amount(w.refill.supply), one ? unit : '', w.refill.ammo ? L(`탄약 상자 ${amount(w.refill.ammo)}`, `Ammo box ${amount(w.refill.ammo)}`) : '');
  }
  extra('ammo');
  if (heat) {
    // A beam that warms up before it fires (wiki page text, else the game sheet: Scythe 0.25 s, Dagger 0.25 s; user requests 2026-11-26, 2026-12-12).
    // The caption holds only the warm-up; the spare heat sinks are a cell of their own, '예비 탄창' (user request 2026-12-12).
    const warm = w.warmUp != null ? L(`발사 전 예열 ${num(w.warmUp)}초`, `${num(w.warmUp)} s warm-up before firing`) : '';
    // Each heat sink of the attachment table in one cell, its name in small type (the Sai, the Scythe; user request
    // 2026-12-12, as the Helldiver base stats' damage taken by part).
    const sinks = w.heatsinkHeat;
    const sinkName = sink => L(sink.ko?.replace(/ 방열판$/, '') ?? sink.name, sink.name.replace(/ Heatsink$/, ''));
    if (sinks?.length > 1) add(L('과열까지', 'Until overheat'), html`${sinks.map((sink, i) => html`${i ? ' · ' : ''}<small class="dd-name">${sinkName(sink)}</small>${num(sink.seconds)}`)}`, s,
      [sinks.every(sink => sink.shots != null) ? L(`약 ${sinks.map(sink => num(sink.shots)).join(' · ')}발`, `About ${sinks.map(sink => num(sink.shots)).join(' · ')} shots`) : '', warm].filter(Boolean).join(' · '));
    // A count of shots (Talon): only that many in a row overheats it; fewer, and it cools down between them.
    else if (w.heatCapacity.seconds == null && w.heatCapacity.shots != null) add(L('과열까지', 'Until overheat'), num(w.heatCapacity.shots), L('발', ' shots'), warm);
    else add(L('과열까지', 'Until overheat'), w.heatCapacity.seconds != null ? num(w.heatCapacity.seconds) : w.heatCapacity.raw, w.heatCapacity.seconds != null ? s : '', [w.heatCapacity.shots ? L(`약 ${w.heatCapacity.shots}발`, `About ${w.heatCapacity.shots} shots`) : '', warm].filter(Boolean).join(' · '));
    // Time to cool down after firing up to the overheat point (user request 2026-12-14): each heat sink's in one cell where
    // the attachment table has several; a weapon that keeps firing after it overheats (the Lasgun) also its overheated time.
    // Its caption: the wait after firing before it starts to cool (the Lasgun; the counterpart of '발사 전 예열', user request
    // 2026-12-14) and the overheated time.
    // Heat sinks that wait differently name each (the Shear's shared tab; user decision 2026-12-15).
    const sinkDelays = sinks?.length > 1 && new Set(sinks.map(sink => sink.delay)).size > 1
      ? sinks.map(sink => `${sinkName(sink)} ${num(sink.delay)}`).join(' · ') : null;
    const delay = sinkDelays ?? (w.cooling?.delay != null ? num(w.cooling.delay) : null);
    const coolNote = [delay != null ? L(`발사 후 대기 ${delay}초`, `${delay} s wait after firing`) : '',
      w.cooling?.overheated != null ? L(`과열되면 ${num(w.cooling.overheated)}초`, `${num(w.cooling.overheated)} s once overheated`) : ''].filter(Boolean).join(' · ');
    // Heat sinks that cool alike share one entry ('표준·고용량 18.5', the Sai; user request 2026-12-14).
    const coolGroups = (sinks ?? []).reduce((groups, sink) => {
      const last = groups.at(-1);
      if (last && last.cool === sink.cool) last.names.push(sinkName(sink)); else groups.push({ cool: sink.cool, names: [sinkName(sink)] });
      return groups;
    }, []);
    if (sinks?.length > 1 && sinks.every(sink => sink.cool != null)) add(coolLabel(delay != null), html`${coolGroups.map((group, i) => html`${i ? ' · ' : ''}<small class="dd-name">${group.names.join('·')}</small>${num(group.cool)}`)}`, s, coolNote);
    else if (w.cooling?.seconds != null) add(coolLabel(delay != null), num(w.cooling.seconds), s, coolNote);
    // Heat sinks that each carry their own spares (the Shear's shared tab) name them in one cell too.
    if (sinks?.length > 1 && sinks.every(sink => sink.spare != null)) add(L('예비 탄창', 'Spare magazines'), html`${sinks.map((sink, i) => html`${i ? ' · ' : ''}<small class="dd-name">${sinkName(sink)}</small>${num(sink.spare)}`)}`, L('개', ''));
    else if (w.magazine == null && w.spareMags != null) add(L('예비 탄창', 'Spare magazines'), num(w.spareMags), L('개', ''));
  }
  // A bolt or pump worked after every shot (wiki firing_modes, user request 2026-11-26) is why the rate is low.
  const cycle = { bolt: L(' · 쏠 때마다 볼트를 당겨 한 발씩 장전', ' · the bolt is worked after every shot'), pump: L(' · 쏠 때마다 펌프를 당겨 한 발씩 장전', ' · the pump is worked after every shot') }[w.action] ?? '';
  if (w.rpmModes?.length > 1) add(L('연사 모드', 'Fire rate modes'), w.rpmModes.map(num).join(' / '), '', L('분당 발수', 'Rounds per minute') + cycle);
  else if (w.rpm != null) add(L('연사', 'Fire rate'), num(w.rpm), '', L('분당 발수', 'Rounds per minute') + cycle);
  if (w.swingsPerMinute != null) add(L('휘두르기', 'Swings'), num(w.swingsPerMinute), L('/분', '/min'));
  // Where emptying it first is faster (heat weapons: an overheated heat sink pops out by itself, wiki Sickle and Talon
  // pages), the caption says so (user request 2026-11-24).
  // Round-by-round reload (wiki rounds_reload_*, user request 2026-11-24): with a clip or speedloader an empty magazine
  // refills at once (faster); otherwise the reload value is the time to fill it from empty, one load at a time.
  const rr = w.roundsReload;
  const roundsText = rr && (rr.clip
    ? L(`비웠을 때 한 번에 장전(더 빠름) · 남았을 때는 한 발씩: 첫 발 ${num(rr.first)}초, 이후 발당 ${num(rr.rest)}초`, `From empty, all at once (faster) · with rounds left, one at a time: ${num(rr.first)}s, then ${num(rr.rest)}s each`)
    : L(`비운 탄창을 다 채울 때 · 하나씩 장전: 첫 장전 ${num(rr.first)}초${rr.firstPartial != null ? `(남았을 때 ${num(rr.firstPartial)}초)` : ''}, 이후 한 번 넣을 때마다 ${num(rr.rest)}초`, `Filling it from empty · loaded one at a time: ${num(rr.first)}s for the first${rr.firstPartial != null ? ` (${num(rr.firstPartial)}s with rounds left)` : ''}, then ${num(rr.rest)}s each`));
  // Some customizable weapons' wiki infobox leaves the tactical reload out, while their default magazine (the free
  // level 1 one in the attachment table) gives it; Liberator Legacy has no reload at all there. The default magazine
  // fills the gap when its reload matches the weapon's (user request 2026-11-25).
  const r = withDefaultMagazineReload(w);
  if (r.reload != null) add(L('재장전', 'Reload'), num(r.reload), s, roundsText ? roundsText : r.reloadTactical == null ? L('탄창을 비웠을 때', 'From empty')
    : r.reload < r.reloadTactical ? (w.heatCapacity?.raw ? heatSwapCaption(num(r.reloadTactical))
      : L(`탄창을 비웠을 때 · 전술 재장전 ${num(r.reloadTactical)}초(비우고 장전하는 쪽이 더 빠름)`, `From empty · tactical reload ${num(r.reloadTactical)}s (emptying first is faster)`))
    // The same time with rounds left: there is no faster tactical reload (user request 2026-11-24).
    : r.reloadTactical === r.reload ? L('전술 재장전 없음', 'No tactical reload') : L(`전술 재장전 ${num(r.reloadTactical)}초`, `Tactical reload ${num(r.reloadTactical)}s`));
  // Customizable weapons (an attachment table) read with the default attachments; others have no 'base' to name.
  // The game armory screen's value replaces the wiki value where the game data sheet has one.
  const customizable = w.category === 'primary' && weaponAttachments[w.id]?.length;
  const ergonomics = gameErgonomics(`gear/${w.id}`) ?? w.ergonomics;
  const ergoLabel = ergonomics != null && ergonomics < ERGONOMICS_LOW ? tipLabel(L('인체공학형', 'Ergonomics'), ergonomicsNote(customizable && bestErgonomics(w, ergonomics) >= ERGONOMICS_LOW)) : L('인체공학형', 'Ergonomics');
  if (ergonomics != null) add(ergoLabel, num(ergonomics), '', customizable ? L('기본 부착물 기준 · 높을수록 조준이 빠름', 'With the default attachments · higher = faster aim') : L('높을수록 조준이 빠름', 'Higher = faster aim'));
  // Sway only where it differs from the standard 100% (user decision 2026-11-19).
  if (w.sway != null && w.sway !== 1) add(L('흔들림', 'Sway'), num(Math.round(w.sway * 100)), '%', L('표준 100% · 낮을수록 덜 흔들림', 'Standard 100% · lower sways less'));
  if (w.throwableCapacity != null) add(L('소지 수', 'Carried'), num(w.throwableCapacity), L('개', ''), w.throwableStart != null ? L(`출격 시 ${w.throwableStart}개`, `${w.throwableStart} at deployment`) : '');
  if (w.fuse != null) add(L('신관', 'Fuse'), num(w.fuse), s, L('던진 뒤 폭발까지', 'From throw to detonation'));
  else if (fuseText(w)) add(L('신관', 'Fuse'), fuseText(w), '', { impact: L('닿는 순간 폭발', 'Explodes on contact'), proximity: L('적이 가까이 오면 폭발', 'Explodes when an enemy comes close'), selectable: L('던지기 전에 시간 선택', 'Pick the timer before throwing') }[w.fuseType] || '');
  // Whether the fuse can run in the hand before the throw (wiki Infobox Throwable cookable, user request 2026-12-21).
  if (w.cookable != null) add(L('쿠킹', 'Cooking'), w.cookable ? L('가능', 'Yes') : L('불가', 'No'), '', w.cookable ? L('쥐고 있는 동안에도 신관 시간이 흐름', 'The fuse runs while you hold it') : '');
  if (w.spreadModes?.length) add(L('퍼뜨리기', 'Spread'), w.spreadModes.map(id => ({ narrow: L('좁게', 'Narrow'), wide: L('넓게', 'Wide') })[id] ?? id).join(' / '), '', L('던지기 전에 선택', 'Pick before throwing'));
  // Quick melee (melee.js): every Helldiver's strike, or the bayonet on the weapons that carry one.
  if ((w.category === 'primary' || w.category === 'secondary') && w.type !== 'melee') {
    const bayonet = bayonetWeapons.includes(w.id), hit = bayonet ? quickMelee.bayonet : quickMelee.helldiver;
    add(bayonet ? L('총검 공격', 'Bayonet') : L('근접 공격', 'Quick melee'), num(hit.damage), '', L(`관통 ${hit.ap}, 내구 피해 ${num(hit.durable)}`, `AP ${hit.ap}, durable ${num(hit.durable)}`));
  }
  return rows;
}

// Player-facing names for data-mined attack components.
const variantLabel = v => v.displayName || (v.id === 'shrapnel' ? L('파편 (1개당)', 'Fragment (each)') : /^explosion-/.test(v.id) ? L('폭발', 'Explosion') : /^projectile-/.test(v.id) ? L('탄체', 'Projectile') : /^charge-stage-/.test(v.id) ? v.name.split(' · ')[0] : v.name);

// Single-mode weapons whose records are states of one shot rather than parts of it (user request 2026-11-26): the key
// stats show each number from its lowest to its highest state as 'low~high', as the Epoch does, and the component
// table is left out. The charge stage records with no numbers of their own stay out; the wiki infobox's charge pair
// counts for the numbers it gives (the Purifier's direct 100 uncharged, 200 charged, where the datamine has 200 for
// both: user decision 2026-11-26).
// Charge ranges have no caption (user request 2026-11-26); the heat states keep theirs.
const STATE_RANGE = { loyalist: '', purifier: '',
  'double-edge-sickle': L('열 상태에 따라 가장 낮을 때~가장 높을 때', 'Lowest~highest across the heat states') };
// The Accelerator Rifle's charge stages have no numbers yet: no range and no table, only its known shot.
const NO_COMPONENT_TABLE = new Set(['accelerator-rifle', ...Object.keys(STATE_RANGE)]);
const STATE_FIELDS = ['direct', 'durable', 'ap', 'splash', 'splashAp', 'radius', 'innerRadius'];
function stateRange(w) {
  if (!Object.hasOwn(STATE_RANGE, w.id)) return null;
  const states = (w.variants ?? []).filter(v => !v.id.startsWith('charge-stage-') && v.direct != null);
  if (states.length < 2) return null;
  const pick = how => ({ ...w, ...Object.fromEntries(STATE_FIELDS.map(key => {
    const values = states.map(v => v[key]).filter(v => v != null);
    return [key, values.length ? Math[how](...values) : null];
  })) });
  return [pick('min'), pick('max')];
}

function variantTable(w) {
  const variants = w.variants || [];
  if (variants.length < 2 || NO_COMPONENT_TABLE.has(w.id)) return '';
  return html`<section class="block gear-block"><h3>${L('모드·구성 요소별 수치', 'Stats by mode and component')}</h3>
    <div class="compare-scroll" role="region" aria-label="${L('모드별 수치', 'Stats by mode')}" tabindex="0"><table class="compare-table gear-modes">
      <thead><tr><th scope="col">${L('구분', 'Part')}</th><th scope="col">${L('직격 피해', 'Direct damage')}</th><th scope="col">${L('관통', 'Penetration')}</th><th scope="col">${L('폭발 피해', 'Blast damage')}</th><th scope="col">${L('반경', 'Radius')}</th></tr></thead>
      <tbody>${variants.map(v => html`<tr><th scope="row">${variantLabel(v)}</th>
        <td>${v.direct != null ? html`${num(v.direct)}${v.pellets > 1 ? html`<small>×${v.pellets}</small>` : ''}` : html`<span class="faint">—</span>`}</td>
        <td>${v.ap != null ? `AP ${v.ap}` : v.splashAp != null ? `AP ${v.splashAp}` : html`<span class="faint">—</span>`}</td>
        <td>${v.splash != null ? num(v.splash) : html`<span class="faint">—</span>`}</td>
        <td>${v.radius != null && v.innerRadius != null ? html`${num(v.innerRadius)}m <small class="faint">${L(`외곽 ${num(v.radius)}m`, `outer ${num(v.radius)}m`)}</small>` : v.radius != null ? `${num(v.radius)}m` : html`<span class="faint">—</span>`}</td></tr>`)}</tbody>
    </table></div></section>`;
}

const detailGrid = (w, extra = []) => html`<dl class="detail-grid">${detailRows(w).map(stat => detailStatCell(stat, true))}${extra}</dl>`;

// An underbarrel attachment has its own ammo, fire rate and reload; a mode the
// shot calculator skips starts with no damage numbers of its own.
const GUN_FIELDS = { spareMags: null, spareRounds: null, rpm: null, rpmModes: null, reload: null, reloadTactical: null, heatCapacity: null };
const NO_DAMAGE = { direct: null, durable: null, ap: null, splash: null, splashAp: null, radius: null, innerRadius: null, pellets: 1, shrapnelCount: null };

// A firing mode (personal-profiles) over the weapon's own numbers, then that
// mode's display details (modeDetails, scripts/personal-display.mjs). A pellet
// hit condition counts every round fired at once, so it is split back per round.
// Burn damage is listed for the whole weapon; modeDetails says which mode has it.
function modeView(w, m) {
  const extra = w.modeDetails?.[m.id];
  if (m.unsupported && !extra) return null;
  let own = NO_DAMAGE;
  if (!m.unsupported) {
    const hit = m.hitCondition;
    const pellets = hit?.kind === 'pellets' && hit.max % m.ammoPerShot === 0 ? hit.max / m.ammoPerShot : 1;
    const blast = m.explosion > 0;
    own = { direct: m.standard, durable: m.durable, ap: m.ap, pellets, magazine: m.magazine, ammoPerShot: m.ammoPerShot,
      splash: blast ? m.explosion : null, splashAp: blast ? m.explosionAp : null, radius: m.radius, innerRadius: m.innerRadius, shrapnelCount: null };
  }
  return { ...w, dot: null, ...(m.id === 'underbarrel' ? GUN_FIELDS : {}), ...own, ...extra };
}

// An attachment's attacks as tabs of its key stats (the Shear: its beam and the burst when it fully overheats; user
// request 2026-12-11, as the Airburst Rocket Launcher's missile and bomblets): each tab its own damage, penetration
// and effect cells. The tabs sit on the right of the key stats title (user request 2026-12-11).
function partViews(stats, w) {
  const beam = w.variants.find(v => v.id === stats.parts.beam), burst = w.variants.find(v => v.id === stats.parts.burst);
  // The beam tab shows the beam's own numbers, not the calculator's shot (the Shear's Rapid Heatsink counts beam and
  // burst as one shot; user decision 2026-12-12).
  const beamView = { ...stats, direct: beam.direct, durable: beam.durable, ap: beam.ap, apAll: beam.apAll, splash: null, splashAp: null,
    radius: null, innerRadius: null, pellets: 1, delivery: beam.delivery, damageKind: beam.damageKind };
  const burstView = { direct: burst.direct, durable: burst.durable, ap: burst.ap, apAll: burst.apAll, splash: burst.splash, splashAp: burst.splashAp,
    radius: burst.radius, innerRadius: burst.innerRadius, pellets: 1, delivery: burst.delivery, damageKind: burst.damageKind };
  const parts = [
    ['beam', L('광선', 'Beam'), statsWithEffects(beamView, { variants: [beam] })],
    ['burst', L('과열 폭발', 'Overheat burst'), html`${statsWithEffects(burstView, { variants: [burst] })}${blastFigure(burstView, null, `gear/${w.id}`)}`],
  ];
  return parts;
}
// The part picked last (beam or burst) stays picked when another attachment is chosen and when the sheet is drawn again
// (user request 2026-12-12).
let pickedPart = null;
const shownPart = parts => parts.some(([id]) => id === pickedPart) ? pickedPart : parts[0][0];
const partButtons = parts => html`<div class="segmented" role="group" aria-label="${L('공격 선택', 'Attack')}">${parts.map(([id, name]) => html`<button type="button" data-part="${id}" aria-pressed="${String(id === shownPart(parts))}">${name}</button>`)}</div>`;
const partPanels = parts => parts.map(([id, , content]) => html`<div class="variant-panel" data-part-panel="${id}" ${id === shownPart(parts) ? '' : raw('hidden')}>${content}</div>`);
// In the panel a part button switches every attachment's panel alike; in full screen only its own column.
globalThis.document?.addEventListener('click', event => {
  const pick = event.target.closest?.('[data-part]');
  const column = pick?.closest('.item-detail-mode');
  const group = column ?? pick?.closest('[data-variant-panel]')?.parentElement;
  if (!group) return;
  pickedPart = pick.dataset.part;
  const blocks = column ? [column] : [...group.querySelectorAll(':scope > [data-variant-panel]')];
  for (const block of blocks) {
    if (![...block.querySelectorAll('[data-part]')].some(button => button.dataset.part === pickedPart)) continue;
    for (const button of block.querySelectorAll('[data-part]')) button.setAttribute('aria-pressed', String(button.dataset.part === pickedPart));
    for (const panel of block.querySelectorAll('[data-part-panel]')) panel.hidden = panel.dataset.partPanel !== pickedPart;
  }
});

function modeStats({ mode, stats }, w) {
  if (!stats) return html`<p class="variant-note">${mode.unsupported}</p>`;
  // Full screen: no key stats title in a column, so the tabs get a row of their own, on the right.
  if (stats.parts) { const parts = partViews(stats, w); return html`<div class="variant-tabs part-tabs-row">${partButtons(parts)}</div>${partPanels(parts)}`; }
  return html`${statsWithEffects(stats, w)}${blastFigure(stats, null, `gear/${w.id}`)}
    ${stats.modeNotes?.length ? html`<ul class="notes">${stats.modeNotes.map(note => html`<li>${note}</li>`)}</ul>` : ''}`;
}

// Mode tabs the recoil simulation does not cover: an underbarrel weapon has no recoil data of its own, and firing
// several barrels at once is not one round per shot (user request 2026-11-25). The panel hides the simulation while
// one of these is picked.
const NO_RECOIL_SIM = ['underbarrel', 'all-barrels', 'volley', 'total'];

// A weapon whose choices are magazine attachments (the Shear) names them so (user decision 2026-12-11); the others'
// are firing modes.
const byMagazine = w => personalProfiles[w.id]?.modesAre === 'magazine';
const modeTitle = w => byMagazine(w) ? L('탄창 부착물', 'Magazine attachment') : L('발사 모드', 'Firing mode');

// Modes the player switches between get tabs in the compact panel.
function modeTabs(w, modes, current) {
  return html`<div class="variant-tabs"><h3>${modeTitle(w)}</h3><div class="segmented" role="group" aria-label="${byMagazine(w) ? L('부착물 선택', 'Attachment') : L('모드 선택', 'Mode')}">${modes.map(({ mode }) => html`<button type="button" data-variant="${mode.id}" aria-pressed="${String(mode === current)}">${modeIcon(`gear/${w.id}`, mode.id)}${mode.name}</button>`)}</div></div>
    ${modes.map(entry => {
      if (!entry.stats?.parts) return itemVariantPanel(entry.mode.id, current.id, modeStats(entry, w));
      const parts = partViews(entry.stats, w);
      return itemVariantPanel(entry.mode.id, current.id, partPanels(parts), partButtons(parts));
    })}`;
}

// Customization (primary weapons): every attachment per slot with its unlock level,
// cost and stat changes, from the wiki's attachments table (weapon-attachments.js).
const slotName = slot => ({ optics: L('광학 장비', 'Optics'), underbarrel: L('총열 하부', 'Underbarrel'), muzzle: L('총구', 'Muzzle'), magazine: L('탄창', 'Magazine') })[slot];
const signed = n => n > 0 ? `+${num(n)}` : num(n);
// "+25%" / "-20%" are changes from the base weapon; "= 75" sets the value outright.
const change = v => v.startsWith('=') ? L(`${v.slice(1).trim()}로 고정`, `set to ${v.slice(1).trim()}`) : v;
const DEG = '\u00b0C'; // degree sign
const EFFECTS = [
  ['ergonomics', () => L('인체공학형', 'Ergonomics'), signed],
  ['zoom', () => L('조준 거리', 'Zoom'), v => v.map(n => `${num(n)}m`).join(' / ')],
  ['sway', () => L('흔들림', 'Sway'), change],
  ['fireRate', () => L('연사', 'Fire rate'), v => L(`분당 ${num(v)}발`, `${num(v)} RPM`)],
  ['verticalRecoil', () => L('수직 반동', 'Vertical recoil'), change],
  ['horizontalRecoil', () => L('수평 반동', 'Horizontal recoil'), change],
  ['verticalSpread', () => L('수직 확산', 'Vertical spread'), change],
  ['horizontalSpread', () => L('수평 확산', 'Horizontal spread'), change],
  ['magCapacity', () => L('탄창 용량', 'Capacity'), v => L(`${num(v)}발`, `${num(v)} rounds`)],
  ['overheat', () => L('과열 온도', 'Overheats at'), v => `${num(v)}${DEG}`],
  ['cooldown', () => L('냉각 속도', 'Cooldown'), v => L(`초당 ${num(v)}${DEG}`, `${num(v)}${DEG}/s`)],
  ['heatPerShot', () => L('발당 열', 'Heat per shot'), v => `${num(v)}${DEG}`],
  ['startMags', () => L('출격 시 탄창', 'Starting magazines'), v => L(`${num(v)}개`, num(v))],
  ['maxMags', () => L('최대 탄창', 'Max magazines'), v => L(`${num(v)}개`, num(v))],
  ['reload', () => L('재장전', 'Reload'), v => L(`${num(v)}초`, `${num(v)}s`)],
  ['reloadTactical', () => L('전술 재장전', 'Tactical reload'), v => L(`${num(v)}초`, `${num(v)}s`)],
  ['function', () => L('기능', 'Function'), v => v.map(f => f === 'laser' ? L('레이저 조준', 'Laser') : L('조명', 'Flashlight')).join(' + ')],
];
export const attachmentEffects = effects => EFFECTS.filter(([key]) => effects[key] != null).map(([key, label, text]) => ({ key, label: label(), text: text(effects[key]) }));

const estSlotHeight = items => items.reduce((sum, it) => {
  const part = attachmentParts[it.part];
  const effects = part.effects ? Object.keys(part.effects).length : 1;
  const xpLines = it.level != null && !it.builtIn ? 2.2 : 1.2;
  return sum + Math.max(xpLines, effects * 1.45) + 0.9;
}, 2.6);

function partitionAttachmentSlots(entries) {
  let best = null;
  for (let mask = 0; mask < (1 << (entries.length - 1)); mask++) {
    const left = [entries[0]], right = [];
    let hl = entries[0].height, hr = 0;
    for (let i = 1; i < entries.length; i++) {
      if ((mask >> (i - 1)) & 1) { left.push(entries[i]); hl += entries[i].height; }
      else { right.push(entries[i]); hr += entries[i].height; }
    }
    if (!right.length) continue;
    const diff = Math.abs(hl - hr);
    if (!best || diff < best.diff) best = { cols: [left, right], diff };
  }
  return best.cols;
}

export function attachmentTable(w, expanded = false) {
  const list = w.category === 'primary' ? weaponAttachments[w.id] : null;
  if (!list?.length) return '';
  const unconfirmed = html`<span class="dim">${L('미확인', 'Unverified')}</span>`;
  const slotMap = new Map();
  for (const item of list) {
    const slot = attachmentParts[item.part].slot;
    let group = slotMap.get(slot);
    if (!group) { group = []; slotMap.set(slot, group); }
    group.push(item);
  }
  const row = item => {
    const part = attachmentParts[item.part];
    const effects = part.effects ? attachmentEffects(part.effects) : null;
    // An empty choice shows the game's own name where it has one (총열 하부 없음), else 장착 안 함.
    return html`<tr><th scope="row">${part.ko ? L(part.ko, part.name) : part.none ? L('장착 안 함', part.name) : part.name}</th>
      <td>${item.level != null ? html`${L(`레벨 ${item.level}`, `Level ${item.level}`)}${weaponExperience[item.level] ? html`<small class="attach-xp">${L(`누적 경험치 ${num(weaponExperience[item.level])}`, `${num(weaponExperience[item.level])} XP total`)}</small>` : ''}` : unconfirmed}</td>
      <td>${item.builtIn ? L('기본 장착', 'Built in') : item.cost != null ? num(item.cost) : unconfirmed}</td>
      <td>${effects == null ? unconfirmed : effects.length ? html`<ul class="attach-effects">${effects.map(e => html`<li>${e.label} <b>${e.text}</b></li>`)}</ul>` : html`<span class="faint">${L('변화 없음', 'No change')}</span>`}</td></tr>`;
  };
  const tableHead = html`<thead><tr><th scope="col">${L('부착물', 'Attachment')}</th><th scope="col">${L('해금', 'Unlock')}</th><th scope="col">${L('비용', 'Cost')}</th><th scope="col">${L('변동 수치', 'Stat changes')}</th></tr></thead>`;
  const bySlot = [...slotMap].map(([slot, items]) => ({ slot, items, height: estSlotHeight(items) }));
  let bodyTable;
  if (expanded) {
    const slotCard = ({ slot, items }, wide = false) => html`<section class="attach-slot-card${wide ? ' is-wide' : ''}">
      <header class="attach-slot-head"><h4>${slotName(slot)}</h4><span>${L(`${items.length}종`, `${items.length}`)}</span></header>
      <div class="compare-scroll" role="region" aria-label="${slotName(slot)}" tabindex="0"><table class="compare-table gear-modes gear-attach">
        ${tableHead}<tbody>${items.map(row)}</tbody>
      </table></div>
    </section>`;
    if (bySlot.length === 1) {
      bodyTable = slotCard(bySlot[0], true);
    } else if (bySlot.length === 2) {
      bodyTable = html`<div class="attach-slot-grid">${bySlot.map(entry => slotCard(entry))}</div>`;
    } else if (bySlot.length === 3) {
      const sorted = [...bySlot].sort((a, b) => b.height - a.height);
      const top = bySlot.filter(entry => entry !== sorted[2]);
      bodyTable = html`<div class="attach-slot-grid">${top.map(entry => slotCard(entry))}${slotCard(sorted[2], true)}</div>`;
    } else {
      const cols = partitionAttachmentSlots(bySlot);
      bodyTable = html`<div class="attach-slot-grid">${cols.map(col => html`<div class="attach-slot-col">${col.map(entry => slotCard(entry))}</div>`)}</div>`;
    }
  } else {
    bodyTable = html`<div class="compare-scroll" role="region" aria-label="${L('부착물', 'Attachments')}" tabindex="0"><table class="compare-table gear-modes gear-attach">
      ${tableHead}
      ${bySlot.map(({ slot, items }) => html`<tbody><tr class="attach-slot"><th scope="rowgroup" colspan="4">${slotName(slot)}</th></tr>${items.map(row)}</tbody>`)}
    </table></div>`;
  }
  const content = html`${bodyTable}
    <p class="faint attach-note">${L('+/-와 %는 기본 상태 대비 변화, 탄창 용량과 탄창 수, 재장전 시간은 장착했을 때의 값입니다. 해금은 무기 레벨(누적 경험치는 그 레벨까지 필요한 무기 경험치로 모든 주 무기가 같음), 비용은 요청 신청서 기준입니다. 한국어 이름을 확인하지 못한 부착물은 영어 이름으로 표시합니다.', 'Signed numbers and percentages are changes from the base weapon; capacity, magazine counts and reload times are the values with the attachment fitted. Unlock is the weapon level (the XP total to reach it is the same for every primary); cost is in Requisition Slips.')} ${external(`${w.source}#Attachments`, L('위키 부착물 표', 'Wiki attachments table'))}</p>
  `;
  return detailDisclosure(L('커스터마이징', 'Customization'), content, {
    className: 'gear-block gear-attach-block',
    expanded,
    meta: html`<span class="attach-count">${L(`부착물 ${list.length}개`, `${list.length} attachments`)}</span>`,
  });
}

// Special effects: demolition, stagger and push force of each attack record (db/weapons.js datamine fields), as
// cells at the end of the key stats (user request 2026-11-24: no separate block).
// One force in an effect cell: its name small, its number in the stat font (user request 2026-11-25).
const forcePair = (name, value) => html`<span class="force-pair"><b>${name}</b><span class="force-val">${value}</span></span>`;
function specialCells(w) {
  // Only the strongest direct hit and the strongest blast (user decision 2026-11-19): highest
  // demolition, then stagger, then push. A record delivered as an explosion counts as a blast; a shot that
  // explodes on impact (Evictor, Eruptor, Exploding Crossbow...) adds its explosion as a blast of its own.
  const has = row => row.demolition != null || row.stun != null || row.push != null;
  // Fragments are left out, as on the stratagem sheet (user decision 2026-11-19).
  const all = (w.variants?.length ? w.variants : [w]).filter(row => !String(row.id ?? '').startsWith('shrapnel')).flatMap(row => [
    ...(has(row) ? [{ ...row, blast: row.delivery === 'explosion' }] : []),
    ...(row.delivery !== 'explosion' && (row.splashDemolition != null || row.splashStun != null || row.splashPush != null)
      ? [{ demolition: row.splashDemolition, stun: row.splashStun, push: row.splashPush, blast: true }] : []),
  ]);
  const top = list => strongest(list.map(row => ({ ...row, demo: row.demolition })));
  const rows = [top(all.filter(row => !row.blast)), top(all.filter(row => row.blast))].filter(Boolean);
  // The hit row is named for what hits: a beam, an arc or a flame spray (user request 2026-11-26).
  const HIT = { direct: ['ico-ballistic', L('직격 효과', 'Direct effects')], beam: ['ico-laser', L('광선 효과', 'Beam effects')], arc: ['ico-arc', L('아크 효과', 'Arc effects')], spray: ['ico-fire', L('분사 효과', 'Spray effects')] };
  const hitLabel = row => { const [cls, text] = HIT[hitKind(row)]; return html`<span class="${cls}" aria-hidden="true"></span>${tipLabel(text, FORCE_NOTE)}`; };
  return rows.map(row => html`<div><dt>${row.blast ? html`<span class="ico-blast" aria-hidden="true"></span>${tipLabel(L('폭발 효과', 'Blast effects'), FORCE_NOTE)}` : hitLabel(row)}</dt><dd class="force-lines">
    <span class="force-line">${forcePair(L('철거력', 'Demolition'), row.demolition ?? '?')}${forcePair(L('저지력', 'Stagger'), row.stun ?? '?')}${forcePair(L('넉백', 'Push'), row.push ?? '?')}</span></dd></div>`);
}
// The key stats grid with the special effect cells at its end; their note is a tooltip on each cell's label
// (user request 2026-11-25).
const statsWithEffects = (v, w) => detailGrid(v, specialCells(w));

// The penetration chip; a weapon shown as a range of states (stateRange) gives its lowest to highest.
function apBadge(w) {
  const range = stateRange(w);
  if (range && range[0].ap !== range[1].ap) return badge(`AP ${range[0].ap}~${range[1].ap} · ${apBandOf(range[0])?.name}~${apBandOf(range[1])?.name}`, 'accent');
  return apOf(w) != null ? badge(`${apText(w)} · ${apBandOf({ ap: apOf(w) })?.name}`, 'accent') : '';
}

export function weaponDetail(w, { header = null, titleId = 'sheet-title', variant = state.variant, expandable = false, expanded = false, compare = false } = {}) {
  const inCompare = state.compare.has(w.id);
  const group = groupOf(w.category);
  const image = weaponImages[w.id];
  const modes = personalProfiles[w.id]?.modes || [];
  const current = modes.find(m => m.id === variant) || modes[0];
  const modeDetails = modes.length > 1 ? modes.map(mode => ({ mode, stats: modeView(w, mode) })) : [];
  let stats;
  if (modeDetails.length) {
    const byMode = expanded
      ? detailModeList(modeTitle(w), modeDetails.map(entry => ({ name: html`${modeIcon(`gear/${w.id}`, entry.mode.id)}${entry.mode.name}`, content: modeStats(entry, w) })))
      : modeTabs(w, modeDetails, current);
    stats = byMode;
  } else {
    const v = shownAs(w), range = stateRange(w);
    const base = range
      ? html`<section class="block item-detail-key-stats"><h3>${L('기본 수치', 'Key stats')}</h3>${raw(rangeGrid(String(statsWithEffects(range[0], w)), String(statsWithEffects(range[1], w))))}
        ${STATE_RANGE[w.id] ? html`<p class="faint" style="font-size:12.5px;margin-top:8px">${STATE_RANGE[w.id]}</p>` : ''}</section>`
      : html`<section class="block item-detail-key-stats"><h3>${L('기본 수치', 'Key stats')}</h3>${statsWithEffects(v, v)}</section>`;
    const blast = range ? blastFigure(range[1], range[0], `gear/${w.id}`) : blastFigure(v, null, `gear/${w.id}`);
    stats = expanded
      ? html`${blast ? detailColumns(base, blast) : base}${variantTable(v)}`
      : html`${base}${blast}${variantTable(v)}`;
  }
  // A weapon shown as a range of states gives one set of detailed stats too, its first to last state's numbers as
  // 'a~b' (the Loyalist's speed 550~350 m/s, the Sickle's AP 2~4), as the Epoch does (user request 2026-11-26).
  const stateRecords = stateRange(w) ? [...new Set((w.variants ?? []).filter(v => !v.id.startsWith('charge-stage-') && v.record).map(v => v.record))] : [];
  const ballistics = stateRecords.length > 1
    ? raw(rangeGrid(...[stateRecords[0], stateRecords.at(-1)].map(record => String(ballisticsBlock([{ label: '', record }], expanded, recoilCells(w))))))
    : ballisticsBlock([...modes.map(m => ({ label: T(m.name), record: m.record })), { label: L('기본 사격', 'Standard shot'), record: w.record }, ...(w.variants || []).filter(v => v.id !== 'shrapnel').map(v => ({ label: v.displayName, record: v.record }))], expanded, recoilCells(w));
  const art = weaponArt(w, 'gear-art large');
  const identity = html`<div class="detail-id gear-id${expandable ? ' item-detail-actions' : ''}"><div><h2 id="${titleId}">${displayName(w)}</h2><p>${lang === 'en' ? '' : w.en}</p>
      <div class="chips" style="margin-top:6px">${chipRow([chip('class', group.name), chip('class', typeName(w.type)), placed('source', warbondChip('gear', w.id)), placed('pen', apBadge(w)), ...traitChips(w, { detail: true })])}</div>${holeTier(w) === 'conditional' ? html`<p class="note" style="margin-top:6px">${HOLE_CONDITIONS[w.id]}</p>` : ''}</div>
      ${expandable ? itemDetailToggle(expanded) : ''}</div>`;
  return html`${header ?? html`<div class="sheet-top"><span>${group.name} · ${L('상세', 'Details')}</span><button class="icon-button" type="button" data-close aria-label="${L('닫기', 'Close')}" title="${L('닫기', 'Close')}">${icon('close', 18)}</button></div>`}
  <div class="sheet-content">
    ${expanded ? html`<div class="item-detail-gear-head" data-group="${w.category}">${art}${identity}</div>` : html`${art}${identity}`}
    ${stats}
    ${ballistics}
    ${recoilSimBlock(`gear/${w.id}`, expanded, expanded ? {} : { hideFor: modes.filter(m => NO_RECOIL_SIM.includes(m.id)).map(m => m.id), current: current?.id })}
    ${attachmentTable(w, expanded)}
    ${w.playerNotes?.length ? html`<section class="block"><h3>${L('알아 둘 점', 'Good to know')}</h3><ul class="notes">${w.playerNotes.map(note => html`<li>${note}</li>`)}</ul></section>` : ''}
    <div class="links">
      ${w.category !== 'throwable' || w.splash != null ? html`<a class="button primary" href="#/enemy?w=${w.id}">${icon('enemy', 18)} ${L('적 대응 계산', 'Shots to kill')}</a>` : ''}
      <a class="button" href="${raw(loadoutHref({ [slotOf(w)]: w.id }))}">${icon('gear', 18)} ${L('로드아웃에 넣기', 'Add to loadout')}</a>
      ${compare ? html`<button class="button ghost" type="button" data-compare="${w.id}" aria-pressed="${inCompare}">${icon(inCompare ? 'check' : 'plus', 18)} ${compareAction(inCompare)}</button>` : ''}
      ${compare && state.compare.size >= 2 ? html`<button class="button ghost" type="button" data-compare-open>${icon('compare', 18)} ${L(`나란히 비교 (${state.compare.size})`, `Side by side (${state.compare.size})`)}</button>` : ''}
    </div>
    <div class="sources">
      ${external(w.source, L('위키 항목', 'Wiki page'))}
      ${image?.source ? external(image.source, L('이미지 원본', 'Image source')) : ''}
    </div>
  </div>`;
}

function openDetail(id, keepScroll = false) {
  const w = weaponById.get(id);
  if (!w) return;
  openItemSheet(ctx, state, weaponDetail(w, { expandable: true, expanded: state.expanded, compare: true }), {
    label: `${T(displayName(w))} ${L('상세', 'details')}`,
    keepScroll,
  });
}

// --- Comparison (user request 2026-12-22) -------------------------------------------
// The detail sheet's key stats side by side, each row under its label. A weapon with firing modes shows its first
// mode, and one shown as a range of states (the Loyalist's charge) its lowest to highest number.
const rowKey = label => String(label).replace(/<span class="sr-only">[\s\S]*?<\/span>/g, '').replace(/<[^>]+>/g, '').trim();
function compareRows(w) {
  const range = stateRange(w);
  if (range) {
    const [low, high] = range.map(detailRows);
    return low.map(row => {
      const top = high.find(other => rowKey(other.label) === rowKey(row.label));
      return top && top.text !== row.text ? { ...row, text: `${row.text}~${top.text}`, varies: true } : row;
    });
  }
  const modes = personalProfiles[w.id]?.modes || [];
  return detailRows((modes.length > 1 && modeView(w, modes[0])) || shownAs(w));
}
// Rows where the highest, or the lowest, number is the best one. A row is ranked only when every weapon has a plain
// number in it, in the same unit.
const HIGHER = new Set([L('직격 피해', 'Direct damage'), L('펠릿당 피해', 'Damage per pellet'), L('내구 피해', 'Durable damage'), L('폭발 피해', 'Blast damage'), L('관통', 'Penetration'), L('폭발 반경', 'Blast radius'), L('용량', 'Capacity'), L('예비 탄창', 'Spare magazines'), L('연사', 'Fire rate'), L('인체공학형', 'Ergonomics'), L('소지 수', 'Carried'), L('최대 투척 거리', 'Farthest throw')]);
const LOWER = new Set([L('재장전', 'Reload'), L('흔들림', 'Sway')]);
export function gearComparison(items) {
  const columns = items.map(w => new Map(compareRows(w).map(row => [rowKey(row.label), row])));
  // Every label once, each weapon's own order kept: a new label goes after the one before it in its weapon.
  const keys = [];
  for (const column of columns) {
    let at = -1;
    for (const key of column.keys()) {
      const found = keys.indexOf(key);
      if (found >= 0) at = found; else keys.splice(++at, 0, key);
    }
  }
  const number = cell => (cell && !cell.varies && /^(AP )?[\d,]+(\.\d+)?$/.test(String(cell.text)) ? Number(String(cell.text).replace(/^AP |,/g, '')) : null);
  const statRow = key => {
    const cells = columns.map(column => column.get(key));
    const values = cells.map(number), units = new Set(cells.filter(Boolean).map(cell => String(cell.unit ?? '')));
    const how = HIGHER.has(key) ? 'max' : LOWER.has(key) ? 'min' : null;
    const top = how && values.every(value => value != null) && units.size === 1 && new Set(values).size > 1 ? Math[how](...values) : null;
    // A caption every weapon shares ('rounds per minute') says nothing in a comparison and is left out.
    const shared = cells.length > 1 && cells.every(Boolean) && new Set(cells.map(cell => String(cell.caption ?? ''))).size === 1;
    return html`<tr><th scope="row">${cells.find(Boolean).label}</th>${cells.map((cell, i) => !cell ? html`<td><span class="faint">—</span></td>`
      : html`<td class="${top != null && values[i] === top ? 'best' : ''}">${cell.text}${cell.unit || ''}${cell.caption && !shared ? html`<small>${cell.caption}</small>` : ''}</td>`)}</tr>`;
  };
  const textRow = (label, pick) => html`<tr><th scope="row">${label}</th>${items.map(w => html`<td>${pick(w) || html`<span class="faint">—</span>`}</td>`)}</tr>`;
  const modesOf = w => personalProfiles[w.id]?.modes || [];
  return html`<div class="sheet-top"><span>${L('나란히 비교', 'Side by side')}</span><button class="icon-button" type="button" data-close aria-label="${L('닫기', 'Close')}" title="${L('닫기', 'Close')}">${icon('close', 18)}</button></div>
  <div class="sheet-content">
    <h2 id="sheet-title" style="font-size:22px">${items.map(w => T(displayName(w))).join(' vs ')}</h2>
    ${compareControls()}
    <div class="compare-scroll" role="region" aria-label="${L('비교표', 'Comparison table')}" tabindex="0"><table class="compare-table side" style="--cols:${items.length}">
      ${compareHead(items, { art: w => weaponArt(w, 'gear-art compare-art'), name: displayName, sub: w => `${T(groupOf(w.category).name)} · ${T(typeName(w.type))}` })}
      <tbody>
        ${keys.map(statRow)}
        ${items.some(w => modesOf(w).length > 1) ? textRow(modeTitle(items.find(w => modesOf(w).length > 1)), w => modesOf(w).length > 1 ? html`${modesOf(w).map(mode => T(mode.name)).join(' · ')}<small>${L(`위 수치는 ${T(modesOf(w)[0].name)} 기준`, `The numbers above are for ${T(modesOf(w)[0].name)}`)}</small>` : '') : ''}
        ${textRow(L('특성', 'Traits'), w => chipRow(traitChips(w)).length ? html`<div class="chips">${chipRow(traitChips(w))}</div>` : '')}
      </tbody>
    </table></div>
    ${compareSimsBlock(items.map(w => ({ name: T(displayName(w)), recoil: `gear/${w.id}` })))}
    <p class="faint" style="font-size:12.5px">${L('한 줄의 수치를 모두 같은 기준으로 비교할 수 있을 때만 가장 좋은 값을 노란색으로 표시합니다. 재장전과 흔들림은 낮은 쪽, 피해·관통·탄약·연사는 높은 쪽입니다.', 'Yellow marks the best value only when the values in a row are directly comparable: the lowest reload and sway, or the highest damage, penetration, ammo and fire rate.')}</p>
  </div>`;
}
function toggleCompare(id) {
  if (comparison.toggle(id) && state.detail === id) openDetail(id, true);
}

// --- Loadout -----------------------------------------------------------------------
const SLOT_OF = { primary: 'p', secondary: 's', throwable: 'g' };
const slotOf = w => SLOT_OF[w.category];
const loadout = { p: '', s: '', g: '', ar: '', st: ['', '', '', ''], f: '' };
function loadoutQuery() { return { p: loadout.p, s: loadout.s, g: loadout.g, ar: loadout.ar, st: loadout.st.some(Boolean) ? loadout.st.join(',') : '', f: loadout.f }; }
function loadoutHref(patch) {
  const query = new URLSearchParams(Object.entries({ tab: 'loadout', ...loadoutQuery(), ...patch }).filter(([, v]) => v));
  return `#/gear?${query}`;
}

let loadoutUi = null;
async function renderLoadout() {
  const panel = $('#gear-loadout', root);
  const route = ctx.route;
  if (!loadoutUi) {
    render(panel, html`<p class="faint" style="padding:24px 0">${L('로드아웃 점검 도구를 불러오는 중…', 'Loading the loadout check…')}</p>`);
    loadoutUi = Promise.all([
      import('./gear-loadout.js'),
      import('../../core/blast-data.js').then(m => m.loadBlastData()),
      lang === 'en' ? import('../../i18n/en-loader.js').then(m => m.loadEnglishFor('gear-loadout')) : null,
    ]).then(([m]) => m, error => { loadoutUi = null; throw error; });
  }
  const module = await loadoutUi;
  if (!loadoutShown() || !panel.isConnected) return;
  await module.renderLoadout(panel, { ctx, loadout, onChange: () => { syncUrl(); showTab(); }, showDetail: showLoadoutDetail, showWarbond: showLoadoutWarbond });
  if (!loadoutShown() || !panel.isConnected || ctx.route !== route || route.query.tab !== 'loadout') return;
  // Share the four slots the panel actually accepted, including any gaps.
  const clean = loadoutQuery();
  if (Object.keys(clean).some(k => route.query[k] && route.query[k] !== clean[k])) syncUrl();
}
const loadoutShown = () => document.body.dataset.view === 'gear' && state.tab === 'loadout';
// The loadout check's warbond chips (user request 2026-12-08): the warbond's detail, as the warbond tab shows it, opens
// in the sheet with no page change, and a gear tile in it opens that gear's detail there too (showLoadoutDetail).
let warbondClicksBound = false;
let detailGen = 0;
function preview(loader) {
  return async id => {
    const gen = ++detailGen;
    // Keep a late response from reopening a dismissed warbond or replacing a new picker.
    const previous = $('#sheet[open] .lo-warbond-sheet');
    const active = () => gen === detailGen && loadoutShown() && (previous ? previous.isConnected && $('#sheet').open : !$('#sheet').open);
    try { await loader(id, active); }
    catch (error) {
      console.error(error);
      if (active()) ctx.toast(L('상세 정보를 불러오지 못했습니다. 다시 시도해 주세요.', 'Could not load details. Please try again.'));
    }
  };
}
const showLoadoutWarbond = preview(async (id, active) => {
  const [mod, { warbonds }] = await Promise.all([import('./warbond-sheet.js'), import('../../data/warbonds.js'),
    lang === 'en' ? import('../../i18n/en-loader.js').then(m => m.loadEnglishFor('warbond-sheet')) : null]);
  const warbond = warbonds.find(item => item.id === id);
  if (!warbond || !active()) return;
  ctx.openSheet(html`<div class="lo-warbond-sheet">${mod.detailContent(warbond)}</div>`, { wide: true, transient: true, label: `${T(warbond.name)} ${L('상세', 'details')}` });
  if (warbondClicksBound) return;
  warbondClicksBound = true;
  $('#sheet').addEventListener('click', event => {
    const link = event.target.closest('.lo-warbond-sheet [data-wb-item]');
    if (!link || state.tab !== 'loadout' || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    showLoadoutDetail(link.dataset.wbItem.split('/')[1]);
  });
});
// The loadout check's Details button (user request 2026-12-08): the item's detail opens in the sheet over the loadout,
// with no page change; a stratagem's comes from the stratagem view, as the warbond sheet does it.
const showLoadoutDetail = preview(async (id, active) => {
  const w = weaponById.get(id);
  if (w) {
    ctx.openSheet(weaponDetail(w, { variant: '' }), { transient: true, label: `${T(displayName(w))} ${L('상세', 'details')}` });
    return;
  }
  // Armor (the loadout's armor slot): the armor tab's detail.
  const { armors } = await import('../../data/armor.js');
  const armor = armors.find(item => item.id === id);
  if (armor) {
    const [{ armorDetail }] = await Promise.all([import('./gear-armor.js'), lang === 'en' ? import('../../i18n/en-loader.js').then(m => m.loadEnglishFor('gear-armor')) : null]);
    if (!active()) return;
    const header = html`<div class="sheet-top"><span>${L('방어구', 'Armor')} · ${L('상세', 'Details')}</span><button class="icon-button" type="button" data-close aria-label="${L('닫기', 'Close')}" title="${L('닫기', 'Close')}">${icon('close', 18)}</button></div>`;
    ctx.openSheet(armorDetail(armor, { header, inGear: true }), { transient: true, label: `${L(armor.name, armor.en)} ${L('상세', 'details')}` });
    return;
  }
  const [{ stratagemDetail, loadDemolition }, { stratagemById }] = await Promise.all([import('./arsenal.js'), import('../../core/catalog.js'),
    lang === 'en' ? import('../../i18n/en-loader.js').then(m => m.loadEnglishFor('arsenal')) : null]);
  const item = stratagemById.get(id);
  const profiles = await loadDemolition();
  if (!item || !active()) return;
  ctx.openSheet(stratagemDetail(item, { variant: '', compare: false, demolition: Object.hasOwn(profiles, id), force: profiles[id] }), { transient: true, label: `${T(item.name)} ${L('상세', 'details')}` });
});

// --- Armor -------------------------------------------------------------------------
const armor = { weight: '', passive: '', focus: '', detail: '', q: '' };
const ARMOR_WEIGHTS = ['light', 'medium', 'heavy'];
let armorUi = null;
// Still on the armor tab of this view: its list and details load lazily, and the user may have moved on meanwhile (to
// another tab, or another view, whose tab state stays 'armor').
const armorShown = () => document.body.dataset.view === 'gear' && state.tab === 'armor';
async function renderArmor() {
  const panel = $('#gear-armor', root);
  if (!armorUi) {
    render(panel, html`<p class="faint" style="padding:24px 0">${L('방어구 목록을 불러오는 중…', 'Loading the armor list…')}</p>`);
    armorUi = Promise.all([
      import('./gear-armor.js'),
      lang === 'en' ? import('../../i18n/en-loader.js').then(m => m.loadEnglishFor('gear-armor')) : null,
    ]).then(([m]) => m, error => { armorUi = null; throw error; });
  }
  const module = await armorUi;
  if (!armorShown() || !panel.isConnected) return;
  const { armors, armorPassives } = await import('../../data/armor.js');
  if (!armorShown() || !panel.isConnected) return;
  setTally(L(`방어구 ${armors.length}종 · 패시브 ${armorPassives.length}종`, `${armors.length} armor sets · ${armorPassives.length} passives`));
  // The address is saved after the render, which lets go of passives the new weight lacks.
  module.renderArmor(panel, { state: armor, onChange: () => renderArmor().then(() => { if (armorShown() && panel.isConnected) syncUrl(); }), onOpen: id => { armor.detail = id; syncUrl(); openArmor(true); } });
  if (armor.detail) openArmor();
}
// An armor set's details in the side sheet, like a weapon or stratagem (#/gear?tab=armor&d=<armor>).
async function openArmor(transient = false) {
  const module = await armorUi;
  const item = module.armorById(armor.detail);
  if (!armorShown()) return;
  if (!item) { armor.detail = ''; return; }
  const header = html`<div class="sheet-top"><span>${L('방어구', 'Armor')} · ${L('상세', 'Details')}</span><button class="icon-button" type="button" data-close aria-label="${L('닫기', 'Close')}" title="${L('닫기', 'Close')}">${icon('close', 18)}</button></div>`;
  ctx.openSheet(module.armorDetail(item, { header, inGear: true }), {
    transient, label: `${T(item.name)} ${L('상세', 'details')}`,
    onClose: () => { if (armor.detail === item.id) { armor.detail = ''; syncUrl(); } },
  });
}

// --- Boosters ----------------------------------------------------------------------
const booster = { focus: '', q: '' };
let boostersUi = null;
async function renderBoosters() {
  const panel = $('#gear-boosters', root);
  if (!boostersUi) {
    render(panel, html`<p class="faint" style="padding:24px 0">${L('부스터 목록을 불러오는 중…', 'Loading the booster list…')}</p>`);
    boostersUi = Promise.all([
      import('./gear-boosters.js'),
      lang === 'en' ? import('../../i18n/en-loader.js').then(m => m.loadEnglishFor('gear-boosters')) : null,
    ]).then(([m]) => m, error => { boostersUi = null; throw error; });
  }
  const module = await boostersUi;
  const { boosters } = await import('../../data/boosters.js');
  if (state.tab !== 'boosters' || !panel.isConnected || document.body.dataset.view !== 'gear') return;
  setTally(L(`부스터 ${boosters.length}종`, `${boosters.length} boosters`));
  module.renderBoosters(panel, { state: booster, onChange: syncUrl });
}

// --- View lifecycle -------------------------------------------------------------------
// The count badge of the head (none on the loadout check).
function setTally(text) {
  const badge = $('#gear-tally', root);
  badge.hidden = !text;
  badge.textContent = text || '';
}
const LEDES = {
  browse: '',
  loadout: L('무기와 스트라타젬을 담고 팩션을 고르면, 주요 적마다 무엇으로 몇 번 만에 처치하는지와 대응 공백을 보여 줍니다.', 'Fill in your weapons and stratagems and pick a faction to see what kills each key enemy in how many shots — and where your loadout has gaps.'),
  armor: L('몸통 방어구를 패시브별로 묶었습니다. 장갑 등급이 높을수록 덜 다치는 대신 속도와 스태미나 회복이 낮아집니다.', 'Body armor grouped by passive. A higher armor rating means less damage taken, at the cost of speed and stamina regen.'),
  boosters: L('출격 전에 한 명당 하나씩 고르는 부스터입니다. 효과는 분대 전원에게 적용되고, 같은 부스터는 겹쳐 쓸 수 없습니다.', 'Each Helldiver picks one booster before the drop. Its effect applies to the whole squad, and the same booster does not stack.'),
};
// A failed dynamic import may need a page reload before the browser retries it.
const tabFailed = (tab, text) => error => {
  console.error(error);
  if (state.tab !== tab || document.body.dataset.view !== 'gear') return;
  setTally('');
  render($(`#gear-${tab}`, root), reloadPrompt(text));
};
function showTab() {
  for (const button of $$('[data-tab-pick]', root)) button.setAttribute('aria-pressed', String(button.dataset.tabPick === state.tab));
  $('#gear-lede', root).textContent = LEDES[state.tab];
  // Armor and boosters fill in their count once loaded; the badge keeps its row until then (2026-12-22).
  setTally(state.tab === 'browse' ? L(`무기 ${personalWeapons.length}종`, `${personalWeapons.length} weapons`) : state.tab === 'loadout' ? '' : '…');
  $('#gear-browse', root).hidden = state.tab !== 'browse';
  $('#gear-loadout', root).hidden = state.tab !== 'loadout';
  $('#gear-armor', root).hidden = state.tab !== 'armor';
  $('#gear-boosters', root).hidden = state.tab !== 'boosters';
  if (state.tab === 'browse') renderBrowse();
  else if (state.tab === 'armor') renderArmor().catch(tabFailed('armor', L('방어구 목록을 불러오지 못했습니다.', 'The armor list could not be loaded.')));
  else if (state.tab === 'boosters') renderBoosters().catch(tabFailed('boosters', L('부스터 목록을 불러오지 못했습니다.', 'The booster list could not be loaded.')));
  else renderLoadout().catch(tabFailed('loadout', L('로드아웃 점검 도구를 불러오지 못했습니다.', 'The loadout check could not be loaded.')));
}

export function mount(container, context) {
  detailGen++;
  root = container; ctx = context;
  bindTips();
  // A fresh visit has no open detail; leaving through a link skips the close handler that clears it.
  Object.assign(state, { detail: null, variant: '', expanded: false, panelSnapshot: null });
  const count = id => personalWeapons.filter(w => w.category === id).length;
  LEDES.browse = L('주 무기, 보조 무기, 투척 무기의 피해와 관통, 탄약 같은 수치를 한눈에 비교해 보세요. 카드를 누르면 자세한 수치와 그 기준이 열립니다.', 'Compare the damage, penetration, ammo and other numbers of primaries, secondaries and throwables at a glance. Open a card for the detailed numbers and what they are based on.');
  render(root, html`<div class="page-head gear-head"><div><div class="eyebrow">Armory</div>
    <h1 class="sr-only">${L('장비', 'Gear')}</h1>
    <div class="gear-tabs" role="group" aria-label="${L('장비 보기', 'Gear views')}"><button type="button" data-tab-pick="browse">${L('장비 둘러보기', 'Browse gear')}</button><button type="button" data-tab-pick="armor">${L('방어구', 'Armor')}</button><button type="button" data-tab-pick="boosters">${L('부스터', 'Boosters')}</button><button type="button" data-tab-pick="loadout">${L('로드아웃 점검', 'Loadout check')}</button></div>
    <p id="gear-lede"></p></div><span class="badge outline" id="gear-tally" hidden></span></div>
  <div id="gear-browse">
    <div class="arsenal-tools">
      <div class="row">
        <label class="field">${icon('search', 18)}<span class="sr-only">${L('장비 검색', 'Search gear')}</span><input class="input" id="gear-q" type="search" placeholder="${L('이름·코드·채권 검색 (예: ㄹㅂㄹㅇㅌ, AR-23)', 'Search by name, code or warbond')}" autocomplete="off"></label>
        <label><span class="sr-only">${L('정렬', 'Sort')}</span><select class="select" id="gear-sort">${SORTS.map(sort => html`<option value="${sort.id}">${sort.name}</option>`)}</select></label>
      </div>
      <div class="chip-row"><div class="segmented gear-groups" role="group" aria-label="${L('분류', 'Group')}">${GROUPS.map(group => html`<button type="button" data-cat="${group.id}" style="--dot:${group.color}"><span class="dot"></span>${group.name} <span class="count">${count(group.id)}</span></button>`)}</div></div>
      <div class="chips" id="gear-types" role="group" aria-label="${L('세부 종류', 'Type')}"></div>
    </div>
    <div class="arsenal-meta"><span id="gear-count" role="status"></span></div>
    <div id="gear-grid" class="grid gear-grid"></div>
    <div id="gear-tray" class="tray" data-compare-tray hidden></div>
  </div>
  <div id="gear-loadout" hidden></div>
  <div id="gear-armor" hidden></div>
  <div id="gear-boosters" hidden></div>
`);

  const input = $('#gear-q', root);
  input.addEventListener('input', () => { state.q = input.value; renderBrowse(); syncUrl(); });
  $('#gear-sort', root).addEventListener('change', event => { state.sort = event.target.value; renderBrowse(); syncUrl(); });
  root.addEventListener('click', event => {
    const target = event.target.closest('button, a');
    if (!target) return;
    if (target.dataset.tabPick) { detailGen++; state.tab = target.dataset.tabPick; showTab(); syncUrl(); }
    else if (target.dataset.cat) { state.cat = target.dataset.cat; state.type = ''; state.hand = false; state.hole = false; state.q = ''; input.value = ''; renderBrowse(); syncUrl(); }
    else if (target.dataset.hand != null) { state.hand = !state.hand; if (target.classList.contains('is-empty')) { state.type = ''; state.hole = false; } renderBrowse(); syncUrl(); }
    else if (target.dataset.hole != null) { state.hole = !state.hole; if (target.classList.contains('is-empty')) { state.type = ''; state.hand = false; } renderBrowse(); syncUrl(); }
    else if (target.dataset.type != null) { state.type = state.type === target.dataset.type ? '' : target.dataset.type; if (target.classList.contains('is-empty')) { state.hand = false; state.hole = false; } renderBrowse(); syncUrl(); }
    else if (target.dataset.open) openItemPanel(ctx, target.dataset.open);
    else if (target.dataset.compare) toggleCompare(target.dataset.compare);
    else if (target.hasAttribute('data-compare-clear')) comparison.clear();
    else if (target.hasAttribute('data-compare-open')) comparison.open();
  });
  comparison.mount(root, ctx);
  // Mode buttons inside the sheet live outside `root`; register that listener once.
  if (!sheetListener) {
    sheetListener = true;
    bindItemSheetActions('gear', state, ctx, { onVariant: syncUrl, onCompare: toggleCompare, onCompareOpen: () => afterSheetClose(comparison.open),
      onCompareRemove: comparison.remove, onCompareDetail: id => afterSheetClose(() => openItemPanel(ctx, id)) });
  }
}
let sheetListener = false;

export function update(route) {
  detailGen++;
  const q = route.query;
  // The ship module tab moved to the stratagem view: an old link goes there.
  if (q.tab === 'modules') { ctx.go({ view: 'arsenal', query: { tab: 'modules', u: q.u, q: q.q, plan: q.plan } }, { replace: true }); return; }
  // Search and Back can leave an armor detail without leaving the gear view.
  // Clear its selection before closing so the old handler cannot replace the new URL.
  if (armor.detail && (q.tab !== 'armor' || q.d !== armor.detail)) {
    armor.detail = '';
    ctx.closeSheet();
  }
  state.tab = ['loadout', 'armor', 'boosters'].includes(q.tab) ? q.tab : 'browse';
  if (state.tab === 'armor') Object.assign(armor, { weight: ARMOR_WEIGHTS.includes(q.w) ? q.w : '', passive: /^[a-z0-9-]+(,[a-z0-9-]+)*$/.test(q.p || '') ? q.p : '', focus: q.a || '', detail: q.d || '', q: q.q || '' });
  else if (state.tab === 'boosters') Object.assign(booster, { focus: q.b || '', q: q.q || '' });
  else if (state.tab === 'browse') {
    Object.assign(state, {
      cat: GROUPS.some(group => group.id === q.cat) ? q.cat : 'primary',
      q: q.q || '', sort: SORTS.some(sort => sort.id === q.sort) ? q.sort : '', hand: q.h === '1', hole: q.bh === '1',
    });
    state.type = typesOf(state.cat).includes(q.type) ? q.type : '';
    $('#gear-q', root).value = state.q;
    $('#gear-sort', root).value = state.sort;
  } else {
    const valid = (id, cat) => weaponById.get(id)?.category === cat ? id : '';
    Object.assign(loadout, { p: valid(q.p, 'primary'), s: valid(q.s, 'secondary'), g: valid(q.g, 'throwable'), ar: /^[a-z0-9-]+$/.test(q.ar || '') ? q.ar : '', f: q.f || '' });
    loadout.st = [...String(q.st || '').split(',').slice(0, 4), '', '', '', ''].slice(0, 4);
  }
  showTab();
  const id = weaponById.has(route.id) ? route.id : null;
  updateItemDetail(ctx, state, route, id, personalProfiles[id]?.modes, openDetail);
  comparison.update(route);
}

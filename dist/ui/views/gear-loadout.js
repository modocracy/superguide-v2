// Loadout check inside the gear tab: pick a primary, secondary, throwable and
// four stratagems, choose a faction, and see which key enemies the loadout
// answers (and with what), which it does not, and what could fill the gap.
import { personalWeapons } from '../../data/personal-weapons.js';
import { weaponImages } from '../../data/weapon-images.js';
import { stratagemIcons } from '../../data/stratagem-icon-paths.js';
import { pickerEnemyImages } from '../../data/enemy-portraits.js';
import { SIZE_NAMES } from '../../core/enemy-size.js';
import { stratagems, stratagemById, categories, categoryOf } from '../../core/catalog.js';
import { search, stratagemFields, personalNames, withWarbond } from '../../core/search.js';
import { warbondSources } from '../../data/warbond-sources.js';
import { num, outcomeOf, unitText } from '../../core/explain.js';
import { L, T, lang } from '../../core/i18n.js';
import { html, raw, render, $, $$, icon, badge, escape, copyPageLink } from '../dom.js';
import { weaponById, displayName, typeName, orderTypes, oneHanded, holeTier } from '../gear-shared.js';
import { apBandOf } from '../../core/ap-bands.js';
import { timingOf, modulesOn } from '../../core/modules.js';
import { structures, missionHellbombSites, demolitionProfiles } from '../../data/demolition-data.js';
import { structureThumbs } from '../../data/structure-renders.js';
import { solveDemolition, isPossible } from '../../core/demolition.js';
import { gearProfiles } from '../../core/gear-demolition.js';
import { armors, armorPassives, armorWeights } from '../../data/armor.js';
import { armorImages } from '../../data/armor-images.js';
import { subfactionIcons } from '../../data/subfaction-icons.js';
import { gearAcquisition } from '../../data/gear-acquisition.js';
import { gameErgonomics } from '../recoil-shared.js';
import { passiveGameIcons } from '../../data/game-ui-icons.js';
import { ERGONOMICS_LOW } from '../item-detail.js';
import { chip, chipRow, lowErgonomicsChip } from '../chips.js';
import { HOLE_TAGS, stratagemHoleTier } from '../hole-tags.js';

// Kept on this device (user request 2026-12-08): saved loadouts, favorite picks, owned warbonds and the owned-only filter.
const KEYS = { saved: 'hd2-loadouts', favorites: 'hd2-loadout-favorites', owned: 'hd2-owned-warbonds', ownedOnly: 'hd2-owned-only' };
const readStore = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
function writeStore(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; }
  catch {
    env.ctx.toast(L('이 기기에 저장하지 못했습니다. 브라우저 저장 공간과 권한을 확인해 주세요.', 'Could not save on this device. Check browser storage and permissions.'));
    return false;
  }
}
// Salvage readable entries for display, but never replace a damaged collection.
function readList(key, valid = id => typeof id === 'string') {
  try {
    const all = JSON.parse(localStorage.getItem(key) ?? '[]');
    if (Array.isArray(all)) {
      const items = all.filter(valid);
      return { items, intact: items.length === all.length };
    }
  } catch { /* unavailable or invalid storage */ }
  return { items: [], intact: false };
}
const readSaved = () => readList(KEYS.saved, item => typeof item?.name === 'string' && item.name.trim());
const prefs = {
  saved: readSaved().items,
  favorites: new Set(readList(KEYS.favorites).items),
  owned: new Set(readList(KEYS.owned).items),
  ownedOnly: readStore(KEYS.ownedOnly, false) === true,
};
const MAX_SAVED = 30;

// Merge only the checkboxes this tab changed. Otherwise starring one weapon
// would drop stars from another tab. Keep unsaved choices usable in this tab.
const pending = { favorites: new Map(), owned: new Map() };
function changeChecks(group, ids, checked) {
  const edits = pending[group];
  for (const id of ids) edits.set(id, checked);
  const latest = readList(KEYS[group]);
  const next = new Set(latest.intact ? latest.items : prefs[group]);
  for (const [key, on] of edits) {
    if (on) next.add(key); else next.delete(key);
  }
  prefs[group] = next;
  if (!latest.intact) {
    env.ctx.toast(L('저장 목록을 읽지 못했습니다. 변경은 현재 탭에만 적용됩니다.', 'Could not read the saved list. Changes only apply in this tab.'));
  } else if (writeStore(KEYS[group], [...next])) edits.clear();
}

// Owned gear (user requests 2026-12-08): gear from a warbond counts once its warbond is ticked (the free one always),
// and the rest the player ticks too: a Superstore item, a campaign or event reward, a pre-order or DLC item, the Super
// Citizen Edition. Starter gear and ship module stratagems need nothing. Weapons' sources come from the wiki infobox
// (gear-acquisition.js), armor's from the armor data.
const FREE_WARBOND = 'helldivers-mobilize';
const BUG_HOLE = structures.find(item => item.id === 'bug-hole');
const WARBONDS = [...new Map(Object.values(warbondSources).map(source => [source.id, source])).values()];
const SUPER_CITIZEN = 'edition:super-citizen';
const ACQUISITION_GROUPS = [
  { id: 'edition', name: '슈퍼 시민 에디션', en: 'Super Citizen Edition' },
  { id: 'store', name: '슈퍼 스토어', en: 'Superstore' },
  { id: 'reward', name: '캠페인·이벤트 보상', en: 'Campaign and event rewards' },
  { id: 'extra', name: '사전 예약·DLC', en: 'Pre-order and DLC' },
];
const ARMOR_OTHER = { 'Starter equipment': 'starter', 'Super Citizen Edition': 'edition', 'Pre-order bonus': 'extra', 'Downloadable content': 'extra' };
const sourceOf = id => warbondSources[`gear/${id}`] || warbondSources[`arsenal/${id}`] || null;
function acquisitionOf(id) {
  const armor = armorById.get(id);
  let kind;
  if (armor) {
    const source = armor.source || {};
    if (source.kind === 'warbond') return { kind: 'warbond', key: source.warbondId };
    kind = source.kind === 'superstore' ? 'store' : source.kind === 'campaign' ? 'reward' : ARMOR_OTHER[source.en] ?? 'reward';
  } else {
    const source = sourceOf(id);
    if (source) return { kind: 'warbond', key: source.id };
    const acquired = gearAcquisition[id]?.kind;
    kind = !acquired ? 'starter' : acquired === 'super-citizen' ? 'edition' : acquired === 'superstore' ? 'store' : acquired === 'starter' ? 'starter' : 'reward';
  }
  if (kind === 'starter') return null;
  return { kind, key: kind === 'edition' ? SUPER_CITIZEN : `${kind}:${id}` };
}
const isOwned = id => { const acquired = acquisitionOf(id); return !acquired || acquired.key === FREE_WARBOND || prefs.owned.has(acquired.key); };
const ownedFilter = () => (prefs.ownedOnly ? isOwned : null);
// Leave previews selectable for planning. A random pick or a swap suggestion should be obtainable.
const upcoming = new Set(WARBONDS.filter(source => source.unreleased).map(source => source.id));
const available = id => !upcoming.has(acquisitionOf(id)?.key) && (!prefs.ownedOnly || isOwned(id));
const warbondName = source => (lang === 'en' ? source.en : source.name) + (source.unreleased ? L(' · 출시 예정', ' · upcoming') : '');
// What the loadout's gear needs, warbonds oldest release first, then the other groups (user requests 2026-12-08), each
// with the names of its gear. Starter gear and ship module stratagems need nothing.
function warbondNeeds() {
  const needs = new Map();
  for (const slot of SLOTS) {
    const id = slotValue(slot);
    const acquired = id && acquisitionOf(id);
    if (!acquired) continue;
    const source = acquired.kind === 'warbond' ? WARBONDS.find(item => item.id === acquired.key) : ACQUISITION_GROUPS.find(group => group.id === acquired.kind);
    if (!source) continue;
    if (!needs.has(source.id)) needs.set(source.id, { source, warbond: acquired.kind === 'warbond', items: [], ids: [] });
    needs.get(source.id).items.push(nameOf(id));
    needs.get(source.id).ids.push(id);
  }
  return [...needs.values()].sort((a, b) => Number(!a.warbond) - Number(!b.warbond) || (a.source.date || '9999').localeCompare(b.source.date || '9999'));
}
// Not owned: once anything is ticked, a warbond left unticked or a group with an unticked item of the loadout.
const notOwned = need => prefs.owned.size > 0 && need.ids.some(id => !isOwned(id));
function warbondLine() {
  const needs = warbondNeeds();
  if (!needs.length) return '';
  // A warbond chip opens the warbond's detail over the loadout; another group, its first item's detail.
  return html`<div class="lo-warbonds"><small>${L('필요한 채권·항목', 'Warbonds and items needed')}</small>${needs.map(need => html`<button type="button" class="lo-warbond ${notOwned(need) ? 'missing' : ''}" ${need.warbond ? html`data-lo-warbond="${need.source.id}"` : html`data-lo-detail="${need.ids[0]}"`} title="${need.items.map(T).join(', ')}">${raw(escape(warbondName(need.source)))}${need.source.id === FREE_WARBOND ? html` <em>${L('무료', 'Free')}</em>` : ''}${notOwned(need) ? html` <em>${L('미보유', 'Not owned')}</em>` : ''}</button>`)}</div>`;
}

const SLOTS = [
  { key: 'p', label: L('주 무기', 'Primary'), group: 'primary' },
  { key: 's', label: L('보조 무기', 'Secondary'), group: 'secondary' },
  { key: 'g', label: L('투척', 'Throwable'), group: 'throwable' },
  // Armor (user request 2026-12-08): part of the loadout and its picture, not of the enemy count.
  { key: 'ar', label: L('방어구', 'Armor'), group: 'armor' },
  ...[0, 1, 2, 3].map(index => ({ key: `st${index}`, label: `${L('스트라타젬', 'Stratagem')} ${index + 1}`, stratagem: index })),
];

let core = null; // dist/core/loadout.js, loaded with the panel
let env = null;  // { ctx, loadout, onChange }
let panelEl = null;

const armorById = new Map(armors.map(armor => [armor.id, armor]));
const passiveById = new Map(armorPassives.map(passive => [passive.id, passive]));
const WEIGHT_NAMES = { light: L('경량', 'Light'), medium: L('일반', 'Medium'), heavy: L('중량', 'Heavy') };
const armorName = armor => L(armor.name, armor.en || armor.name);
const passiveName = armor => { const passive = passiveById.get(armor.passive); return passive ? L(passive.name, passive.en || passive.name) : ''; };
const armorSrc = id => armorImages[armorById.get(id)?.image]?.src;
// The armor's passive under its card (user decision 2026-12-08, in place of a booster): the game's icon, else the wiki's.
const passiveOf = id => passiveById.get(armorById.get(id)?.passive) || null;
const passiveSrc = passive => (passiveGameIcons[passive.id] ?? armorImages[passive.icon])?.src;
const itemOf = id => weaponById.get(id) || stratagemById.get(id) || armorById.get(id) || null;
const nameOf = id => { const item = itemOf(id); return item ? (weaponById.has(id) ? displayName(item) : armorById.has(id) ? armorName(item) : item.name) : id; };
const slotValue = slot => slot.stratagem != null ? env.loadout.st[slot.stratagem] : env.loadout[slot.key];

export function thumb(id, size = 40) {
  const image = weaponImages[id]?.src || armorSrc(id);
  if (image) return html`<span class="lo-thumb" style="width:${size}px;height:${size}px"><img src="${image}" alt="" loading="lazy" decoding="async"></span>`;
  const iconSrc = stratagemIcons[id]?.src;
  return iconSrc ? html`<img class="strat-icon" src="${iconSrc}" alt="" width="${size}" height="${size}" style="width:${size}px;height:${size}px" loading="lazy">` : html`<span class="lo-thumb empty" style="width:${size}px;height:${size}px">${icon('plus', 16)}</span>`;
}

// A slot card (user request 2026-12-08): its name on a head line with the clear button, a large picture, the
// item's name, code and kind, its chips, and a link to its full page; an empty slot is one big 'choose' button.
const KIND_NAMES = { primary: L('주 무기', 'Primary'), secondary: L('보조 무기', 'Secondary'), throwable: L('투척', 'Throwable'), armor: L('방어구', 'Armor') };
function slotArt(id) {
  if (armorById.has(id)) return html`<span class="lo-slot-art" data-art="armor">${armorSrc(id) ? html`<img src="${armorSrc(id)}" alt="" loading="lazy" decoding="async">` : ''}</span>`;
  const image = weaponImages[id];
  if (image) return html`<span class="lo-slot-art" data-art="${weaponById.get(id)?.category}"><img src="${image.src}" alt="" loading="lazy" decoding="async"></span>`;
  const iconSrc = stratagemIcons[id]?.src;
  return html`<span class="lo-slot-art" data-art="stratagem">${iconSrc ? html`<img class="strat-icon" src="${iconSrc}" alt="" loading="lazy" decoding="async">` : ''}</span>`;
}
function slotSub(id) {
  const armor = armorById.get(id);
  if (armor) return L(`${WEIGHT_NAMES[armor.weight] || ''} · 장갑 ${armor.armorRating}`, `${WEIGHT_NAMES[armor.weight] || ''} · armor ${armor.armorRating}`);
  const weapon = weaponById.get(id), item = weapon || stratagemById.get(id);
  const kind = weapon ? typeName(weapon.type) : categoryOf(item.category)?.name;
  // English names already carry the code (SG-225 Breaker).
  return [lang === 'en' ? '' : item.code, kind].filter(Boolean).join(' · ');
}
const slotTitle = (slot, pinned) => html`${slot.label}${pinned ? html` <em class="lo-pinned-tag">${L('고정', 'Pinned')}</em>` : ''}`;
const pinLabel = (slot, pinned) => pinned ? L(`${slot.label} 고정 풀기`, `Unpin ${slot.label.toLowerCase()}`) : L(`${slot.label} 고정 (무작위에서 그대로 둠)`, `Pin ${slot.label.toLowerCase()} (kept by Random)`);

// Pinning only affects the next random roll. Keep the focused button and the current results.
function togglePin(slot, button) {
  const pinned = !pins.has(slot.key);
  if (pinned) pins.add(slot.key); else pins.delete(slot.key);
  const tile = button.closest('.lo-slot');
  tile.classList.toggle('pinned', pinned);
  render($('.lo-slot-head > span', tile), slotTitle(slot, pinned));
  button.setAttribute('aria-pressed', String(pinned));
  button.title = pinLabel(slot, pinned);
  button.setAttribute('aria-label', button.title);
}

function slotTile(slot) {
  const id = slotValue(slot);
  const item = id && itemOf(id);
  const stratagem = item && stratagemById.has(id);
  const kind = slot.stratagem != null ? 'stratagem' : slot.group;
  const pinned = item && pins.has(slot.key);
  const label = pinLabel(slot, pinned);
  return html`<div class="lo-slot ${item ? 'filled' : ''} ${pinned ? 'pinned' : ''}" data-slot-kind="${kind}">
    <div class="lo-slot-head"><span>${slotTitle(slot, pinned)}</span>${item ? html`<span class="lo-slot-tools"><button type="button" class="icon-button lo-slot-detail" data-lo-detail="${id}" aria-label="${L(`${nameOf(id)} 상세 보기`, `${T(nameOf(id))} details`)}" title="${L('상세 보기', 'Details')}">${icon('info', 15)}</button><button type="button" class="icon-button lo-pin" data-pin="${slot.key}" aria-pressed="${Boolean(pinned)}" aria-label="${label}" title="${label}">${icon('pin', 14)}</button><button type="button" class="icon-button lo-clear" data-clear="${slot.key}" aria-label="${slot.label} ${L('비우기', 'clear')}" title="${slot.label} ${L('비우기', 'clear')}">${icon('close', 14)}</button></span>` : ''}</div>
    <button type="button" class="lo-slot-pick" data-slot="${slot.key}" aria-label="${slot.label} ${item ? L(`${nameOf(id)} 바꾸기`, `change ${T(nameOf(id))}`) : L('고르기', 'choose')}" title="${item ? L('눌러서 바꾸기', 'Tap to change') : ''}">
      ${item ? html`${slotArt(id)}
        <span class="lo-slot-text"><b>${nameOf(id)}</b><small>${slotSub(id)}</small>
          ${!armorById.has(id) && !core.computable(id) ? html`<em>${L('계산 대상 아님', 'Not calculated')}</em>` : ''}</span>
        ${slotChips(id)}`
      : html`<span class="lo-slot-add">${icon('plus', 20)}</span><span class="lo-slot-hint">${slot.stratagem != null ? L('스트라타젬 고르기', 'Choose a stratagem') : L(`${KIND_NAMES[slot.group]} 고르기`, `Choose a ${KIND_NAMES[slot.group].toLowerCase()}`)}</span>`}
    </button>
    ${item && passiveOf(id) ? passiveLine(id) : ''}
  </div>`;
}
// It opens the armor's detail, where the passive's effects are.
const passiveLine = id => { const passive = passiveOf(id); return html`<button type="button" class="lo-slot-passive" data-lo-detail="${id}" title="${L('패시브 효과 보기', 'Passive effects')}">${passiveSrc(passive) ? html`<img src="${passiveSrc(passive)}" alt="" width="22" height="22" loading="lazy">` : ''}<span>${L('패시브', 'Passive')} · ${passiveName(armorById.get(id))}</span></button>`; };

// The chips of a filled slot (user request 2026-12-08): its penetration band, damage traits, and a stratagem's
// cooldown as the stratagem list shows it (with or without ship modules, as chosen there).
const ELEMENT_CHIPS = { fire: L('인화성', 'Incendiary'), gas: L('부식성', 'Caustic'), arc: L('아크', 'Arc') };
function slotChips(id) {
  // Armor: only the warbond it needs (user request 2026-12-08); its passive has its own line.
  if (armorById.has(id)) {
    const acquired = acquisitionOf(id);
    const warbond = acquired?.kind === 'warbond' && acquired.key !== FREE_WARBOND ? WARBONDS.find(source => source.id === acquired.key) : null;
    return warbond ? html`<span class="lo-slot-chips">${chipRow([chip('source', warbondName(warbond), { tone: 'warbond', title: L('필요한 채권', 'Warbond needed') })])}</span>` : '';
  }
  const weapon = weaponById.get(id), item = weapon || stratagemById.get(id);
  const ap = item.ap ?? item.splashAp;
  const band = ap != null ? apBandOf({ ap }) : null;
  const element = weapon ? ELEMENT_CHIPS[weapon.dot?.element] || (weapon.traitTags?.includes('fire') ? ELEMENT_CHIPS.fire : weapon.traitTags?.includes('arc') ? ELEMENT_CHIPS.arc : null) : null;
  const explosive = item.splash > 0 || weapon?.type === 'explosives';
  const cooldown = weapon ? null : timingOf(item)?.cooldown;
  // One-handed (the wiki trait; every secondary is, so it says nothing there, user decision 2026-11-27) and low
  // ergonomics (below 30, as the details warn) (user request 2026-12-08).
  const oneHand = weapon ? weapon.category !== 'secondary' && oneHanded(weapon) : Boolean(item.tags?.includes('한손무기'));
  const ergonomics = gameErgonomics(`${weapon ? 'gear' : 'arsenal'}/${id}`) ?? item.ergonomics ?? null;
  const heavy = ergonomics != null && ergonomics < ERGONOMICS_LOW;
  // Its bug hole chip unless only conditional, and the warbond it needs, the free one aside (user requests 2026-12-08).
  const tier = weapon ? holeTier(weapon) : stratagemHoleTier(id, demolitionProfiles, BUG_HOLE, solveDemolition);
  const hole = tier && tier !== 'conditional' ? tier : null;
  const acquired = acquisitionOf(id);
  const warbond = acquired?.kind === 'warbond' && acquired.key !== FREE_WARBOND ? WARBONDS.find(source => source.id === acquired.key) : null;
  const cooldownLabel = modulesOn() ? L('재사용 대기시간 · 함선 모듈 적용', 'Cooldown with ship modules') : L('재사용 대기시간 · 함선 모듈 미적용', 'Cooldown without ship modules');
  if (!band && !element && !explosive && !oneHand && !heavy && !hole && !warbond && cooldown == null) return '';
  return html`<span class="lo-slot-chips">${chipRow([
    warbond && chip('source', warbondName(warbond), { tone: 'warbond', title: L('필요한 채권', 'Warbond needed') }),
    hole && chip('ability', HOLE_TAGS[hole][0], { title: HOLE_TAGS[hole][1] }),
    band && chip('pen', L(`${band.name} 관통`, `${band.name} pen.`), { title: `${L('관통', 'Penetration')} AP ${ap}` }),
    element && chip('element', element), explosive && chip('element', L('폭발성', 'Explosive'), { tone: '' }), oneHand && chip('trait', L('한손', 'One-handed')),
    lowErgonomicsChip(ergonomics), cooldown != null && chip('stat', `${num(Math.round(cooldown))}${L('초', 's')}`, { title: cooldownLabel }),
  ])}</span>`;
}

// --- Slot picker sheet -------------------------------------------------------------
// Candidates grouped by kind: weapon subtypes (data order) or stratagem categories.
const armorFields = armor => {
  const passive = passiveById.get(armor.passive);
  return withWarbond({ names: [...personalNames(armor), passive?.name, passive?.en] }, WARBONDS.find(bond => bond.id === armor.source.warbondId));
};
const weaponFields = w => withWarbond({ names: personalNames(w), text: [typeName(w.type)] }, warbondSources[`gear/${w.id}`]);
const supportFields = item => stratagemFields(item, warbondSources[`arsenal/${item.id}`]);
function pickerGroups(slot, { ignoreFilters = false } = {}) {
  // With 'owned gear only' on, gear from unticked warbonds is left out.
  const owned = ownedFilter() || (() => true);
  if (slot.stratagem != null) {
    const taken = new Set(env.loadout.st.filter((id, index) => id && index !== slot.stratagem));
    // Mission and shared stratagems (reinforce, resupply, objectives) are not loadout picks.
    const list = stratagems.filter(item => item.category !== 'mission' && !taken.has(item.id) && owned(item.id));
    return categories.map(cat => ({ id: cat.id, name: cat.name, color: cat.color, fields: supportFields, items: list.filter(item => item.category === cat.id) }))
      .filter(group => group.items.length);
  }
  // Armor by weight, in the armor tab's order.
  if (slot.group === 'armor') {
    const list = armors.filter(armor => owned(armor.id));
    return armorWeights.map(weight => ({ id: weight.id, name: WEIGHT_NAMES[weight.id], fields: armorFields, items: list.filter(armor => armor.weight === weight.id) }));
  }
  // A kind stays listed (with 0) when the filters leave none of it, as in the gear browser.
  const list = personalWeapons.filter(w => w.category === slot.group && owned(w.id));
  const shown = ignoreFilters ? list : list.filter(w => passesFilters(w));
  return orderTypes(new Set(list.map(w => w.type))).map(type => ({ id: type, name: typeName(type), fields: weaponFields, items: shown.filter(w => w.type === type) }));
}

const picker = { kind: '', filters: { hand: false, hole: false } }; // the kind chip resets each time the sheet opens; the filters stay
const FAVORITES = 'favorites'; // the kind chip of the starred picks
// The gear browser's filters in the primary, secondary and throwable pickers (user request 2026-12-08), with the same
// rules: one-handed weapons (wiki trait) and gear that closes bug holes (gear-shared.js holeTier).
const PICK_FILTERS = [
  { key: 'hand', test: oneHanded, label: L('한손 무기만', 'One-handed only'), title: L('달리면서 쏘거나 방패, 임무 물건을 든 채 쓸 수 있는 무기', 'Weapons you can fire while jogging or while holding a shield or mission item') },
  { key: 'hole', test: w => Boolean(holeTier(w)), label: L('굴 파괴 가능', 'Closes bug holes'), title: L('버그 구멍을 닫을 수 있는 무기(굴 밖에서도 닫히는 것과 굴 안쪽에 넣어야 하는 것)', 'Weapons that can close bug holes (from outside, or only from inside the hole)') },
];
const passesFilters = (w, skip = '') => PICK_FILTERS.every(filter => filter.key === skip || !picker.filters[filter.key] || filter.test(w));
// A filter shows only where it splits the slot's gear (every secondary is one-handed: no chip); its count follows the
// chosen kind and the other filter.
function filterChips(slot) {
  if (slot.stratagem != null || slot.group === 'armor') return '';
  const owned = ownedFilter() || (() => true);
  const list = personalWeapons.filter(w => w.category === slot.group && owned(w.id));
  const inKind = w => !picker.kind || (picker.kind === FAVORITES ? prefs.favorites.has(w.id) : w.type === picker.kind);
  return PICK_FILTERS.filter(filter => list.some(filter.test) && !list.every(filter.test)).map(filter => {
    const count = list.filter(w => inKind(w) && passesFilters(w, filter.key) && filter.test(w)).length;
    return html`<button type="button" class="chip ${count ? '' : 'is-empty'}" data-pick-filter="${filter.key}" aria-pressed="${picker.filters[filter.key]}" title="${filter.title}">${filter.label} <span class="count">${count}</span></button>`;
  });
}

function choiceButton(slot, item) {
  if (armorById.has(item.id)) return choiceRow(slot, item, armorName(item), L(`${passiveName(item)} · 장갑 ${item.armorRating}`, `${passiveName(item)} · armor ${item.armorRating}`));
  const personal = weaponById.has(item.id);
  const counted = !personal && core.computable(item.id);
  const sub = lang === 'en' ? (personal ? typeName(item.type) : counted ? 'Shots to kill available' : '') : personal ? item.en : `${item.en}${counted ? ' · 적 대응 계산' : ''}`;
  const name = personal ? displayName(item) : item.name;
  return choiceRow(slot, item, name, sub);
}
function choiceRow(slot, item, name, sub) {
  const starred = prefs.favorites.has(item.id);
  if (upcoming.has(acquisitionOf(item.id)?.key)) sub = [sub, L('출시 예정', 'Upcoming')].filter(Boolean).join(' · ');
  const starLabel = starred ? L(`${name} 즐겨찾기 빼기`, `Remove ${T(name)} from favorites`) : L(`${name} 즐겨찾기`, `Add ${T(name)} to favorites`);
  return html`<div class="lo-choice-row"><button type="button" class="picker-item lo-choice" data-choose="${item.id}" aria-current="${slotValue(slot) === item.id}">${thumb(item.id, 36)}<span>${name}<small>${sub}</small></span></button>
    <button type="button" class="icon-button lo-fav" data-fav="${item.id}" aria-pressed="${starred}" aria-label="${starLabel}" title="${starLabel}">${icon('star', 18)}</button></div>`;
}

// The starred picks of this slot, across every kind.
const favoriteGroup = slot => {
  const items = pickerGroups(slot).flatMap(group => group.items.filter(item => prefs.favorites.has(item.id)));
  return items.length ? { id: FAVORITES, name: L('즐겨찾기', 'Favorites'), fields: item => (weaponById.has(item.id) ? weaponFields(item) : armorById.has(item.id) ? armorFields(item) : supportFields(item)), items } : null;
};

function pickerList(slot, q) {
  // A search looks through every kind; otherwise the chosen chip narrows the list.
  // A search looks through everything, past the filters too, as the gear browser's does.
  let groups = pickerGroups(slot, { ignoreFilters: Boolean(q) });
  if (q) groups = groups.map(group => ({ ...group, items: search(group.items, q, group.fields) }));
  else if (picker.kind === FAVORITES) groups = [favoriteGroup(slot)].filter(Boolean);
  else if (picker.kind) groups = groups.filter(group => group.id === picker.kind);
  groups = groups.filter(group => group.items.length);
  if (!groups.length) return html`<p class="empty" style="padding:24px 8px">${picker.kind === FAVORITES && !q ? L('별표를 누른 장비가 여기에 모입니다.', 'Gear you star gathers here.') : L('찾는 항목이 없습니다.', 'Nothing found.')}</p>`;
  return groups.map(group => html`<section class="lo-choice-group" style="${group.color ? `--fc:${group.color}` : ''}"><div class="picker-group">${group.name} · ${group.items.length}</div>${group.items.map(item => choiceButton(slot, item))}</section>`);
}

function kindChips(slot) {
  const groups = pickerGroups(slot);
  const favorites = favoriteGroup(slot);
  return html`<button type="button" class="chip" data-kind="" aria-pressed="${!picker.kind}">${L('전체', 'All')}</button>${favorites || picker.kind === FAVORITES ? html`<button type="button" class="chip lo-fav-chip" data-kind="${FAVORITES}" aria-pressed="${picker.kind === FAVORITES}">${icon('star', 14)}${L('즐겨찾기', 'Favorites')} <span class="count">${favorites?.items.length ?? 0}</span></button>` : ''}${groups.map(group => html`<button type="button" class="chip ${group.items.length ? '' : 'is-empty'}" data-kind="${group.id}" aria-pressed="${picker.kind === group.id}" style="${group.color ? `--dot:${group.color}` : ''}">${group.color ? html`<span class="dot"></span>` : ''}${group.name} <span class="count">${group.items.length}</span></button>`)}`;
}

// The four stratagem slots above the stratagem picker (user request 2026-12-08): the one being picked is marked, and
// another can be picked without closing the sheet.
const stratagemSlots = () => SLOTS.filter(item => item.stratagem != null);
function nextEmptyStratagem(slot) {
  const list = stratagemSlots(), at = list.indexOf(slot);
  return [...list.slice(at + 1), ...list.slice(0, at)].find(item => !slotValue(item)) || null;
}
function stratagemStrip(current) {
  return html`<div class="lo-strip" role="group" aria-label="${L('스트라타젬 칸', 'Stratagem slots')}">${stratagemSlots().map(item => {
    const id = slotValue(item);
    return html`<button type="button" class="lo-strip-slot" data-pick-slot="${item.key}" aria-current="${item === current}" title="${item.label}${id ? ` · ${T(nameOf(id))}` : ''}">${id ? thumb(id, 40) : html`<span class="lo-strip-empty">${item.stratagem + 1}</span>`}</button>`;
  })}</div>`;
}
function openPicker(slot) {
  const { ctx } = env;
  picker.kind = '';
  ctx.openSheet(html`<div class="sheet-top"><span>${L(`${slot.label} 고르기`, `Choose: ${slot.label}`)}</span><button class="icon-button" type="button" data-close aria-label="${L('닫기', 'Close')}" title="${L('닫기', 'Close')}">${icon('close', 18)}</button></div>
    <div class="sheet-content lo-picker">
      <h2 id="sheet-title" style="font-size:20px">${slot.label}</h2>
      ${slot.stratagem != null ? stratagemStrip(slot) : ''}
      ${prefs.ownedOnly ? html`<p class="muted">${L('\'보유 장비만\'이 켜져 있어 체크한 채권과 항목의 장비만 나옵니다.', '\'Owned gear only\' is on: only what is ticked is listed.')}</p>` : ''}
      <label class="field">${icon('search', 16)}<span class="sr-only">${L('검색', 'Search')}</span><input class="input" id="lo-q" type="search" placeholder="${L('이름·코드 검색 — 초성도 됩니다', 'Search by name or code')}" autocomplete="off"></label>
      <div class="chips lo-kinds" id="lo-kinds" role="group" aria-label="${L('종류', 'Kind')}">${kindChips(slot)}</div>
      <div class="chips lo-kinds lo-pick-filters" id="lo-filters" role="group" aria-label="${L('필터', 'Filters')}">${filterChips(slot)}</div>
      <div class="lo-choices" id="lo-choices">${pickerList(slot, '')}</div>
    </div>`, { transient: true, label: L(`${slot.label} 고르기`, `Choose: ${slot.label}`) });
  const sheet = $('#sheet');
  const input = $('#lo-q', sheet);
  const refresh = () => {
    render($('#lo-choices', sheet), pickerList(slot, input.value));
    render($('#lo-kinds', sheet), kindChips(slot));
    const filters = filterChips(slot);
    render($('#lo-filters', sheet), filters);
    $('#lo-kinds', sheet).hidden = Boolean(input.value);
    $('#lo-filters', sheet).hidden = Boolean(input.value) || !filters.length;
  };
  input.addEventListener('input', refresh);
  $('#lo-kinds', sheet).addEventListener('click', event => {
    const chip = event.target.closest('[data-kind]');
    if (!chip) return;
    picker.kind = chip.dataset.kind;
    refresh();
  });
  $('#lo-filters', sheet).addEventListener('click', event => {
    const chip = event.target.closest('[data-pick-filter]');
    if (!chip) return;
    picker.filters[chip.dataset.pickFilter] = !picker.filters[chip.dataset.pickFilter];
    refresh();
  });
  $('#lo-filters', sheet).hidden = !filterChips(slot).length;
  $('#lo-choices', sheet).addEventListener('click', event => {
    const star = event.target.closest('[data-fav]');
    if (star) {
      const id = star.dataset.fav;
      changeChecks('favorites', [id], !prefs.favorites.has(id));
      refresh();
      $(`[data-fav="${CSS.escape(id)}"]`, sheet)?.focus({ preventScroll: true });
      return;
    }
    const choice = event.target.closest('[data-choose]');
    if (!choice) return;
    setSlot(slot, choice.dataset.choose);
    // Picking a stratagem moves on to the next empty stratagem slot (user request 2026-12-08); the last one closes.
    const next = slot.stratagem != null ? nextEmptyStratagem(slot) : null;
    if (next) openPicker(next); else ctx.closeSheet();
  });
  $('.lo-strip', sheet)?.addEventListener('click', event => {
    const target = event.target.closest('[data-pick-slot]');
    if (target && target.dataset.pickSlot !== slot.key) openPicker(SLOTS.find(item => item.key === target.dataset.pickSlot));
  });
  setTimeout(() => input.focus({ preventScroll: true }), 50);
}

function setSlot(slot, id) {
  remember();
  if (slot.stratagem != null) env.loadout.st[slot.stratagem] = id;
  else env.loadout[slot.key] = id;
  env.onChange();
}

// --- Undo (user request 2026-12-08): the loadout before each change, newest last; the button and Ctrl+Z step back.
const undoStack = [];
const MAX_HISTORY = 50;
const snapshotOf = loadout => ({ p: loadout.p, s: loadout.s, g: loadout.g, ar: loadout.ar || '', st: [...loadout.st], f: loadout.f });
const sameLoadout = (a, b) => JSON.stringify(snapshotOf(a)) === JSON.stringify(snapshotOf(b));
function remember() {
  const now = snapshotOf(env.loadout);
  if (undoStack.length && sameLoadout(undoStack[undoStack.length - 1], now)) return;
  undoStack.push(now);
  if (undoStack.length > MAX_HISTORY) undoStack.shift();
}
function undo() {
  const last = undoStack.pop();
  if (!last || !env) return;
  Object.assign(env.loadout, last);
  env.onChange();
}

// --- Random loadout (user request 2026-12-08): core/random-loadout.js rules, within owned gear when that is on ----
async function rollRandom() {
  const request = env;
  const current = () => env === request && panelEl.isConnected !== false && !panelEl.hidden;
  const module = await import('../../core/random-loadout.js').catch(error => {
    console.error(error);
    if (current()) request.ctx.toast(L('무작위 선택을 불러오지 못했습니다. 다시 시도해 주세요.', 'Could not load random selection. Please try again.'));
  });
  if (!module || !current()) return;
  const kept = slot => (pins.has(slot.key) ? slotValue(slot) : '');
  const armorOnly = SLOTS.every(slot => slot.key === 'ar' || kept(slot));
  const keepArmor = pins.has('ar') && env.loadout.ar;
  if (armorOnly && keepArmor) { env.ctx.toast(L('모든 칸이 고정되어 있습니다. 바꿀 칸의 고정을 풀어 주세요.', 'Every slot is pinned. Unpin the ones to change.')); return; }
  const slotOf = key => SLOTS.find(slot => slot.key === key);
  const fixed = { p: kept(slotOf('p')), s: kept(slotOf('s')), g: kept(slotOf('g')), st: SLOTS.filter(slot => slot.stratagem != null).map(kept) };
  const drawn = armorOnly ? { ...fixed, problems: [] } : module.randomLoadout(env.loadout.f, { allowed: available, fixed });
  if (!drawn) { env.ctx.toast(L('체크한 채권의 장비로는 조건에 맞는 조합을 만들 수 없습니다.', "The ticked warbonds' gear cannot make a set that meets the rules.")); return; }
  remember();
  // Armor has no rule to meet: any owned set, unless pinned.
  const armorPool = armors.filter(armor => available(armor.id));
  const ar = keepArmor || armorPool[Math.floor(Math.random() * armorPool.length)]?.id || '';
  Object.assign(env.loadout, { p: drawn.p, s: drawn.s, g: drawn.g, ar, st: drawn.st });
  env.onChange();
  if (drawn.problems.length) env.ctx.toast(L(`고정한 칸 때문에 ${drawn.problems.map(problem => PROBLEM_NAMES[problem]).join(', ')} 조건을 맞추지 못했습니다.`, `With the pinned slots, the ${drawn.problems.map(problem => PROBLEM_NAMES[problem]).join(', ')} rule could not be met.`));
  else if (drawn.gaps) env.ctx.toast(L(`공백 없는 조합을 찾지 못해 공백이 가장 적은 조합(${drawn.gaps}종)을 골랐습니다.`, `No set without gaps turned up; this one has the fewest (${drawn.gaps}).`));
}
const PROBLEM_NAMES = { support: L('지원 무기 1개', 'one support weapon'), backpack: L('배낭 칸 1개', 'one backpack slot'), belt: L('보조 아이템 2개 이하', 'at most two Utility Items'), vehicle: L('탈것 1개', 'one vehicle'), 'anti-tank': L('대전차 장비', 'anti-tank gear'), spawner: L('기본 시설 파괴', 'spawner destruction') };
// Pinned slots (user request 2026-12-08): kept by Random; a slot that empties drops its pin.
const pins = new Set();
const prunePins = () => { for (const slot of SLOTS) if (!slotValue(slot)) pins.delete(slot.key); };

// --- Saved loadouts (user request 2026-12-08) -----------------------------------------------
// Ids that no longer exist come back as empty slots.
function selection({ p, s, g, ar, st, f }) {
  const value = core.decodeLoadout({ p, s, g, st, f });
  return { p: value.primary, s: value.secondary, g: value.throwable, ar: armorById.has(ar) ? ar : '', st: value.stratagems, f: value.faction };
}
function loadSaved(item) {
  remember();
  Object.assign(env.loadout, selection({ ...item, f: item.f ?? env.loadout.f }));
  env.onChange();
}
// Only a deliberately entered name may replace an existing loadout. Deleting an
// earlier numbered entry leaves holes, so the length alone is not a free number.
const named = name => prefs.saved.some(item => item.name === name);
function nextName() {
  const prefix = L('로드아웃', 'Loadout');
  let number = 1;
  while (named(`${prefix} ${number}`)) number++;
  return `${prefix} ${number}`;
}
const saveLabel = name => named(name.trim()) ? L('덮어쓰기', 'Overwrite') : L('저장', 'Save');
let savedUndo = null;
function commitSaved(next, undoLabel = '') {
  // Another tab may have changed the order since these buttons were drawn.
  // Never delete by an outdated index or replace a list we couldn't read.
  const { items: latest, intact } = readSaved();
  if (!intact) {
    env.ctx.toast(L('저장 목록을 읽지 못해 변경하지 않았습니다. 로드아웃 링크를 복사해 두세요.', 'Could not read saved loadouts. The list is unchanged. Copy the loadout link to keep it.'));
    return false;
  }
  if (JSON.stringify(latest) !== JSON.stringify(prefs.saved)) {
    prefs.saved = latest;
    savedUndo = null;
    renderLoadout(panelEl, env);
    env.ctx.toast(L('저장 목록이 바뀌어 다시 불러왔습니다. 확인 후 다시 시도해 주세요.', 'Saved loadouts have changed. Review the refreshed list and try again.'));
    return false;
  }
  if (!writeStore(KEYS.saved, next)) return false;
  savedUndo = undoLabel ? { items: prefs.saved, label: undoLabel } : null;
  prefs.saved = next;
  return true;
}
function saveCurrent(name) {
  const label = name.trim().slice(0, 30) || nextName();
  const entry = { name: label, ...snapshotOf(env.loadout) };
  const index = prefs.saved.findIndex(item => item.name === label);
  const saved = [...prefs.saved];
  if (index >= 0) saved[index] = entry;
  else if (prefs.saved.length >= MAX_SAVED) { env.ctx.toast(L(`로드아웃은 ${MAX_SAVED}개까지 저장됩니다. 하나를 지워 주세요.`, `Up to ${MAX_SAVED} loadouts can be saved. Delete one first.`)); return; }
  else saved.push(entry);
  if (!commitSaved(saved, index >= 0 ? L('덮어쓰기 취소', 'Undo overwrite') : '')) return;
  const input = panelEl.querySelector?.('#lo-save-name');
  if (input) input.value = '';
  env.ctx.toast(index >= 0 ? L(`'${label}'을 덮어 저장했습니다.`, `'${label}' updated.`) : L(`'${label}'으로 저장했습니다.`, `Saved as '${label}'.`));
  renderLoadout(panelEl, env);
}
function deleteSaved(index) {
  const saved = [...prefs.saved];
  const [item] = saved.splice(index, 1);
  if (!item || !commitSaved(saved, L('삭제 취소', 'Undo delete'))) return;
  env.ctx.toast(L(`'${item.name}'을 지웠습니다.`, `'${item.name}' deleted.`));
  renderLoadout(panelEl, env);
}

function savedBar(anyPicked, draft) {
  return html`<div class="lo-saved">
    <form class="lo-save-form" data-lo-save-form><label class="sr-only" for="lo-save-name">${L('로드아웃 이름', 'Loadout name')}</label><input class="input" id="lo-save-name" name="name" maxlength="30" value="${draft}" placeholder="${L('로드아웃 이름', 'Loadout name')}" autocomplete="off"><button class="button small" type="submit" ${anyPicked ? '' : 'disabled'}>${saveLabel(draft)}</button></form>
    ${savedUndo ? html`<button type="button" class="button small ghost" data-lo-restore>${icon('undo', 16)} ${savedUndo.label}</button>` : ''}
    <div class="lo-saved-list" role="group" aria-label="${L('저장한 로드아웃', 'Saved loadouts')}">${prefs.saved.length
      // A saved name is the player's own text: shown as typed, never looked up in the English dictionary.
      ? prefs.saved.map((item, index) => html`<span class="lo-saved-chip"><button type="button" data-lo-load="${index}" title="${L('불러오기', 'Load')} · ${raw(escape(item.name))}">${raw(escape(item.name))}</button><button type="button" class="lo-saved-delete" data-lo-delete="${index}" aria-label="${L('지우기', 'Delete')} · ${raw(escape(item.name))}" title="${L('지우기', 'Delete')}">${icon('close', 12)}</button></span>`)
      : html`<small class="faint" title="${L('이름을 적고 저장하면 이 기기에 남습니다.', 'Name a loadout and save it to keep it on this device.')}">${L('저장한 로드아웃 없음', 'No saved loadouts')}</small>`}</div>
  </div>`;
}


// --- Owned gear (user requests 2026-12-08: ticked here, in the loadout check): warbonds, then the other groups -------
// Every key a player can tick: the warbonds but the free one, the Super Citizen Edition, and each item of the groups.
const groupItems = kind => [...personalWeapons, ...armors].filter(item => acquisitionOf(item.id)?.kind === kind);
const ownedKeys = () => [...WARBONDS.map(source => source.id).filter(id => id !== FREE_WARBOND), SUPER_CITIZEN,
  ...ACQUISITION_GROUPS.filter(group => group.id !== 'edition').flatMap(group => groupItems(group.id).map(item => `${group.id}:${item.id}`))];
const ownedCount = () => ownedKeys().filter(key => prefs.owned.has(key)).length;
const ownedBox = (key, label, extra = '') => html`<label class="check lo-owned-item"><input type="checkbox" data-owned="${key}" ${prefs.owned.has(key) ? raw('checked') : ''}> <span>${raw(escape(label))}${extra}</span></label>`;
function ownedList() {
  const warbonds = WARBONDS.map(source => {
    const free = source.id === FREE_WARBOND;
    return html`<label class="check lo-owned-item"><input type="checkbox" data-owned="${source.id}" ${free || prefs.owned.has(source.id) ? raw('checked') : ''} ${free ? raw('disabled') : ''}> <span>${raw(escape(warbondName(source)))}${free ? html` <small class="faint">${L('무료', 'Free')}</small>` : ''}</span></label>`;
  });
  const edition = groupItems('edition');
  return html`<h3 class="lo-owned-head">${L('전쟁 채권', 'Warbonds')}</h3><div class="lo-owned-list">${warbonds}</div>
    <h3 class="lo-owned-head">${L('슈퍼 시민 에디션', 'Super Citizen Edition')}</h3><div class="lo-owned-list">${ownedBox(SUPER_CITIZEN, L('업그레이드 보유', 'Upgrade owned'), html` <small class="faint">${edition.map(item => nameOf(item.id)).join(', ')}</small>`)}</div>
    ${ACQUISITION_GROUPS.filter(group => group.id !== 'edition').map(group => {
      const items = groupItems(group.id);
      return items.length ? html`<h3 class="lo-owned-head">${warbondName(group)} <small class="faint">${items.length}</small></h3><div class="lo-owned-list">${items.map(item => ownedBox(`${group.id}:${item.id}`, nameOf(item.id), html` <small class="faint">${weaponById.has(item.id) ? KIND_NAMES[item.category] : KIND_NAMES.armor}</small>`))}</div>` : '';
    })}`;
}
function openOwned() {
  const { ctx } = env;
  ctx.openSheet(html`<div class="sheet-top"><span>${L('보유 항목', 'Owned gear')}</span><button class="icon-button" type="button" data-close aria-label="${L('닫기', 'Close')}" title="${L('닫기', 'Close')}">${icon('close', 18)}</button></div>
    <div class="sheet-content lo-owned">
      <h2 id="sheet-title" style="font-size:20px">${L('보유 항목', 'Owned gear')}</h2>
      <p class="muted">${L('가진 전쟁 채권과 장비를 체크하세요. \'보유 장비만\'을 켜면 고르기 목록, 교체 후보, 무작위 생성에 체크한 것만 나옵니다. 기본 지급 장비와 함선 모듈 스트라타젬은 늘 나옵니다. 이 기기에만 저장됩니다.', 'Tick the warbonds and gear you own. With \'Owned gear only\' on, the pick lists, swap suggestions and Random use only what is ticked. Starter gear and ship module stratagems always show. Kept on this device only.')}</p>
      <div class="lo-owned-actions"><button type="button" class="button small" data-owned-all>${L('모두 체크', 'Tick all')}</button><button type="button" class="button small ghost" data-owned-none>${L('모두 해제', 'Untick all')}</button></div>
      <div id="lo-owned-list">${ownedList()}</div>
    </div>`, { transient: true, label: L('보유 항목', 'Owned gear') });
  const box = $('.lo-owned', $('#sheet'));
  const apply = (keys, checked) => {
    changeChecks('owned', keys, checked);
    // Reflect edits from other tabs without replacing the focused control.
    for (const input of $$('[data-owned]:enabled', box)) input.checked = prefs.owned.has(input.dataset.owned);
    env.onChange();
  };
  box.addEventListener('change', event => {
    const id = event.target.dataset?.owned;
    if (!id) return;
    apply([id], event.target.checked);
  });
  box.addEventListener('click', event => {
    const all = event.target.closest('[data-owned-all]'), none = event.target.closest('[data-owned-none]');
    if (!all && !none) return;
    apply(ownedKeys(), Boolean(all));
  });
}

// --- Save as a picture: the eight slots and the coverage line on one PNG -------------
const loadImage = src => new Promise(resolve => { const image = new Image(); image.onload = () => resolve(image); image.onerror = () => resolve(null); image.src = src; });
function fitText(context, text, width) {
  if (context.measureText(text).width <= width) return text;
  let cut = text;
  while (cut.length > 1 && context.measureText(`${cut}…`).width > width) cut = cut.slice(0, -1);
  return `${cut}…`;
}
async function saveImage(faction, result) {
  // A later pick while the icons download must not mix two loadouts in one picture.
  const ids = new Map(SLOTS.map(slot => [slot, slotValue(slot)]));
  const css = getComputedStyle(document.documentElement);
  const color = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
  const font = getComputedStyle(document.body).fontFamily;
  const needs = warbondNeeds();
  const W = 1200, PAD = 32, GAP = 12, HEAD = 92, BOX_H = 220, FOOT = 28, BONDS = needs.length ? 40 : 0;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = HEAD + BOX_H * 2 + GAP + BONDS + FOOT;
  const c = canvas.getContext('2d');
  c.fillStyle = color('--bg', '#f1efe8'); c.fillRect(0, 0, canvas.width, canvas.height);
  // The title: 'Loadout · ' then the faction's icon and name in the faction's colour, as the page's theme shows it
  // (user request 2026-12-08); the site's name at the top right.
  c.fillStyle = color('--text', '#1d1d1b'); c.font = `700 30px ${font}`; c.textBaseline = 'alphabetic';
  const lead = L('로드아웃 · ', 'Loadout · ');
  c.fillText(lead, PAD, 50);
  const tint = color(`--${faction.id}`, '#1d1d1b'), iconX = PAD + c.measureText(lead).width + 2;
  const factionImage = subfactionIcons[faction.id] ? await loadImage(subfactionIcons[faction.id].src) : null;
  if (factionImage) {
    const size = 30, layer = document.createElement('canvas');
    layer.width = size * 2; layer.height = size * 2;
    const lc = layer.getContext('2d');
    lc.drawImage(factionImage, 0, 0, layer.width, layer.height);
    lc.globalCompositeOperation = 'source-in'; lc.fillStyle = tint; lc.fillRect(0, 0, layer.width, layer.height);
    c.drawImage(layer, iconX, 50 - size + 4, size, size);
  }
  c.fillStyle = tint;
  c.fillText(T(faction.name), iconX + (factionImage ? 36 : 0), 50);
  c.fillStyle = color('--text-3', '#77766f'); c.font = `600 14px ${font}`; c.textAlign = 'right';
  c.fillText(`${L('HD2 필드 가이드', 'HD2 Field Guide')} · ${location.host}${location.pathname}`, W - PAD, 44);
  c.textAlign = 'left';
  if (result) {
    const covered = result.rows.filter(row => row.status === 'route').length;
    c.font = `600 17px ${font}`; c.fillStyle = color('--text-2', '#4a4a45');
    c.fillText(L(`${faction.name} 주요 적 ${result.rows.length}종 중 ${covered}종 대응`, `Covers ${covered} of ${result.rows.length} key ${T(faction.name)} enemies`), PAD, 78);
  }
  const rows = [SLOTS.filter(slot => slot.stratagem == null), SLOTS.filter(slot => slot.stratagem != null)];
  for (const [r, list] of rows.entries()) {
    const boxW = (W - PAD * 2 - GAP * (list.length - 1)) / list.length, y = HEAD + r * (BOX_H + GAP);
    for (const [i, slot] of list.entries()) {
      const x = PAD + i * (boxW + GAP), id = ids.get(slot);
      c.fillStyle = color('--surface', '#ffffff'); c.strokeStyle = color('--line', '#d8d5cc'); c.lineWidth = 2;
      c.beginPath(); c.roundRect(x, y, boxW, BOX_H, 12); c.fill(); c.stroke();
      c.fillStyle = color('--text-3', '#77766f'); c.font = `600 15px ${font}`;
      c.fillText(fitText(c, T(slot.label), boxW - 28), x + 14, y + 28);
      const weaponSrc = id && (weaponImages[id]?.src || armorSrc(id)), iconSrc = id && !weaponSrc && stratagemIcons[id]?.src;
      const image = weaponSrc || iconSrc ? await loadImage(weaponSrc || iconSrc) : null;
      if (image && iconSrc) {
        // A stratagem icon sits on the dark tile the site gives it (.strat-icon).
        const size = 104, ix = x + (boxW - size) / 2, iy = y + 45;
        c.fillStyle = '#141714'; c.beginPath(); c.roundRect(ix, iy, size, size, 6); c.fill();
        c.drawImage(image, ix + 10, iy + 10, size - 20, size - 20);
      } else if (image) {
        // An armor leaves room for its passive line under the picture.
        const artH = armorById.has(id) ? 96 : 110;
        const max = Math.min(boxW - 40, 220), scale = Math.min(max / image.naturalWidth, artH / image.naturalHeight) || 1;
        const w = image.naturalWidth * scale || max, h = image.naturalHeight * scale || artH;
        c.drawImage(image, x + (boxW - w) / 2, y + 42 + (artH - h) / 2, w, h);
      }
      c.fillStyle = id ? color('--text', '#1d1d1b') : color('--text-3', '#77766f'); c.font = `700 18px ${font}`; c.textAlign = 'center';
      c.fillText(fitText(c, id ? T(nameOf(id)) : L('비어 있음', 'Empty'), boxW - 24), x + boxW / 2, y + BOX_H - 24);
      c.textAlign = 'left';
      // The armor's passive as one line, its icon and name centred just above the armor's name (user request 2026-12-08).
      const passive = id && passiveOf(id), passiveImage = passive && passiveSrc(passive) ? await loadImage(passiveSrc(passive)) : null;
      if (passive) {
        c.font = `600 14px ${font}`;
        const label = fitText(c, T(passiveName(armorById.get(id))), boxW - 60), icon = passiveImage ? 20 : 0, gap = passiveImage ? 6 : 0;
        const start = x + (boxW - (icon + gap + c.measureText(label).width)) / 2, line = y + BOX_H - 54;
        if (passiveImage) c.drawImage(passiveImage, start, line - 15, icon, icon);
        c.fillStyle = color('--text-2', '#4a4a45');
        c.fillText(label, start + icon + gap, line);
      }
    }
  }
  if (needs.length) {
    c.fillStyle = color('--text-2', '#4a4a45'); c.font = `600 16px ${font}`;
    const names = needs.map(({ source }) => `${warbondName(source)}${source.id === FREE_WARBOND ? L(' (무료)', ' (free)') : ''}`).join(' · ');
    c.fillText(fitText(c, `${L('필요한 채권·항목', 'Warbonds and items needed')}: ${names}`, W - PAD * 2), PAD, HEAD + BOX_H * 2 + GAP + 30);
  }
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) { env.ctx.toast(L('그림을 만들지 못했습니다.', 'Could not make the picture.')); return; }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  // The save time in the name, so a second picture does not come out as '(1)' (user request 2026-12-08).
  const now = new Date(), two = n => String(n).padStart(2, '0');
  link.download = `loadout-${faction.id}-${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}.png`;
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

// --- Coverage ----------------------------------------------------------------------
const hitsText = (answer) => answer?.calls ? L(`호출 ${num(answer.hits)}회`, `${num(answer.hits)} ${answer.hits === 1 ? 'call' : 'calls'}`) : answer?.hits != null ? L(`${num(answer.hits)}${answer.unit || '발'}${answer.lowerBound ? '+' : ''}`, `${num(answer.hits)}${answer.lowerBound ? '+' : ''}${unitText(answer.unit, answer.hits)}`) : '';
const ASSUMED_NOUN = L({ pellets: '펠릿', arcs: '아크', bomblets: '자탄', shrapnel: '파편' }, { pellets: 'pellets', arcs: 'arcs', bomblets: 'bomblets', shrapnel: 'fragments' });
const magsText = answer => answer?.magazinesNeeded > 1 ? L(`탄창 ${num(answer.magazinesNeeded)}개`, `${num(answer.magazinesNeeded)} magazines`) : '';

function assumedNote(answer) {
  if (answer.fragmentsExcluded) return L(' · 파편 제외', ' · no shrapnel');
  if (answer.defaultAssumed) {
    const noun = ASSUMED_NOUN[answer.defaultAssumed.kind], pct = answer.defaultAssumed.pct ?? Math.round(answer.defaultAssumed.count / answer.defaultAssumed.max * 100);
    return L(` · ${noun || '명중'} ${pct}% 가정`, ` · ${pct}% ${noun || 'hits'} assumed`);
  }
  return answer.allPelletsAssumed ? L(' · 펠릿 전부 명중', ' · all pellets hit') : answer.assumption ? L(' · 명중 수 가정', ' · assumed hits') : '';
}

function answerLine(answer) {
  if (!answer) return html`<span class="faint">—</span>`;
  const outcome = answer.outcome ? outcomeOf({ outcome: answer.outcome, target: { resultLabel: answer.resultLabel } }) : null;
  return html`<span class="lo-answer">${thumb(answer.weaponId, 28)}<span><b>${nameOf(answer.weaponId)}</b>${answer.modeName ? html` <small>${answer.modeName}</small>` : ''}<br>
    <small>${answer.partName || ''}${answer.hits != null ? ` · ${hitsText(answer)}` : ''}${magsText(answer) ? ` · ${magsText(answer)}` : ''}${assumedNote(answer)}${answer.kind === 'stratagem' && callTime(answer.weaponId) ? ` · ${T(callTime(answer.weaponId))}` : ''}</small></span>${outcome ? badge(outcome.label, outcome.tone) : ''}${answer.conditional ? badge(L('조건부', 'Conditional'), 'conditional') : ''}</span>`;
}

function coverageSection(result, faction) {
  const rows = result.rows || [];
  const gaps = rows.filter(row => row.status !== 'route');
  // Enemies only a strike, sentry, mine or vehicle answers come right after the gaps (user request 2026-12-08). Large
  // enemies that take several shots are not singled out as a warning (user request 2026-12-08: almost no loadout
  // one-shots them all, and a warning would push everyone to the same gear); a one-shot is noted as a plus instead.
  // By enemy lists the largest first (user request 2026-12-08).
  const callOnly = rows.filter(row => row.stratagemOnly);
  const covered = rows.filter(row => row.status === 'route' && !row.stratagemOnly).sort((a, b) => sizeRank(a) - sizeRank(b));
  const large = rows.filter(row => row.isLarge), oneShot = large.filter(row => row.status === 'route' && !row.stratagemOnly && row.oneShot);
  const routed = covered.length + callOnly.length;
  return html`<div class="lo-summary">
      <div class="lo-score"><b>${routed}</b><span>/ ${rows.length} ${L('대응', 'covered')}</span></div>
      <p>${L(html`${faction.name} 주요 적 ${rows.length}종 중 <b>${routed}종</b>은 현재 로드아웃으로 확인된 처치 경로가 있습니다.${gaps.length ? html` <b style="color:var(--blocked)">${gaps.length}종</b>은 현재 계산 범위에서 처치 경로가 없습니다.` : ' 공백이 없습니다.'}${oneShot.length ? html` 대형 적 ${large.length}종 중 <b style="color:var(--kill)">${oneShot.length}종</b>은 한 번에 처치할 수 있습니다.` : ''}`,
        html`This loadout has a verified kill route for <b>${routed}</b> of ${rows.length} key ${faction.name} enemies.${gaps.length ? html` <b style="color:var(--blocked)">${gaps.length}</b> have no kill route within what the calculator covers.` : ' No gaps.'}${oneShot.length ? html` <b style="color:var(--kill)">${oneShot.length}</b> of ${large.length} large enemies can be one-shot.` : ''}`)}${callOnly.length ? L(html` <b style="color:var(--accent-text)">${callOnly.length}종</b>은 폭격·센트리 같은 스트라타젬으로만 처치할 수 있습니다.`, html` <b style="color:var(--accent-text)">${callOnly.length}</b> only fall to strikes, sentries and the like.`) : ''}</p>
    </div>
    ${sizeOverview(rows)}
    ${gaps.length ? html`<div class="section-title"><h2>${L('대응 공백', 'Gaps')}</h2><p>${L('로드아웃 안의 계산 가능한 무기로는 확인된 처치 경로가 없는 적입니다.', 'Enemies no calculated weapon in the loadout has a verified kill route for.')}</p></div>
      <div class="lo-rows">${gaps.map(row => gapCard(row))}</div>` : ''}
    ${callOnly.length ? html`<div class="section-title"><h2>${L('스트라타젬으로만 처치', 'Stratagems only')}</h2><p>${L('들고 쏘는 무기로는 처치 경로가 없고, 재사용 대기시간이 있는 폭격·센트리·지뢰·탈것으로만 처치할 수 있는 적입니다.', 'No carried weapon has a kill route; only strikes, sentries, mines or vehicles, all on a cooldown, do.')}</p></div>
      <div class="lo-rows">${callOnly.map(row => html`<article class="panel lo-row call-only">${enemyHead(row)}<div class="lo-row-body">${answerLine(row.best)}${alsoLine(row)}</div></article>`)}</div>` : ''}
    <div class="section-title"><h2>${L('적 대응', 'By enemy')}</h2><p>${L('휴대 장비 중 필요한 횟수가 가장 적은 것을 먼저 표시합니다. 시간으로 계산하는 장비와 호출형 스트라타젬은 그다음입니다. 보호막은 이미 해제된 상태로 보고 연사력·재장전·조준 난도는 반영하지 않습니다.', 'Carried gear is ranked by hits, followed by timed attacks and call-ins. Shields are assumed down. Fire rate, reloads and aiming difficulty are excluded.')}</p></div>
    <div class="lo-rows">${covered.map(row => coveredCard(row))}</div>
    ${structureSection(faction)}
    ${result.notComputable?.length ? html`<p class="faint" style="font-size:13px;margin-top:12px">${L('계산하지 않은 로드아웃 항목:', 'Loadout items not calculated:')} ${result.notComputable.map(item => `${T(nameOf(item.id))}${item.reason ? ` (${T(item.reason)})` : ''}`).join(' · ')}</p>` : ''}`;
}

// The key enemies at a glance by size (user request 2026-12-08): covered, by stratagems only, or a gap; a name
// scrolls to its card below.
const SIZE_ORDER = ['small', 'medium', 'large', 'massive'];
const sizeRank = row => { const index = SIZE_ORDER.indexOf(row.size); return index < 0 ? SIZE_ORDER.length : SIZE_ORDER.length - 1 - index; };
const TONES = { covered: L('대응', 'Covered'), call: L('스트라타젬으로만', 'Stratagems only'), gap: L('처치 경로 없음', 'No kill route') };
function sizeOverview(rows) {
  const toneOf = row => row.status !== 'route' ? 'gap' : row.stratagemOnly ? 'call' : 'covered';
  const groups = [...SIZE_ORDER.map(size => ({ name: SIZE_NAMES[size], rows: rows.filter(row => row.size === size) })),
    { name: L('크기 미분류', 'Size unknown'), rows: rows.filter(row => !SIZE_ORDER.includes(row.size)) }].filter(group => group.rows.length);
  return html`<div class="lo-sizes panel">
    ${groups.map(group => html`<div class="lo-size-row"><span class="lo-size-name">${group.name}</span><div class="lo-size-chips">${group.rows.map(row => html`<button type="button" class="lo-size-chip" data-tone="${toneOf(row)}" data-lo-jump="${row.enemyId}" title="${TONES[toneOf(row)]}">${row.enemyName}</button>`)}</div></div>`)}
    <p class="lo-size-legend">${Object.entries(TONES).map(([tone, label]) => html`<span data-tone="${tone}">${label}</span>`)}</p>
  </div>`;
}

// Faction structures the loadout can destroy (user request 2026-12-08), counted as the demolition tab counts them:
// a demolition force that meets the threshold, then wearing down health, then conditions (an opening, a shield,
// a jammer). Shared objectives come after the faction's own.
const STRUCTURE_OUTCOMES = {
  demolish: { label: L('철거 가능', 'Demolishes'), tone: 'kill', order: 0 },
  health: { label: L('체력 파괴', 'Via health'), tone: 'health', order: 1 },
  conditional: { label: L('조건부', 'Conditional'), tone: 'conditional', order: 2 },
};
const SHARED_STRUCTURES = '공용 시설';
// Left out of the list (user decision 2026-12-08): objectives mostly destroyed with the mission's own Hellbomb (spore
// lung, infested tower, rogue research station), and the stalker lair, which has the bug hole's numbers.
const LEFT_OUT_STRUCTURES = new Set(['spore-lung', 'infested-tower', 'research', 'stalker-lair']);
// Structures only a Hellbomb (the mission's or the backpack) or the mission's SEAF artillery destroys are left out too
// (user request 2026-12-08): nothing a player brings in a loadout decides them. Counted once over every attack.
const HELLBOMB_ONLY_GEAR = new Set(['hellbomb', 'portable-hellbomb', 'seaf-artillery']);
let hellbombOnly = null;
function isHellbombOnly(structure) {
  hellbombOnly ||= new Set(structures.filter(item => !Object.entries({ ...demolitionProfiles, ...gearProfiles }).some(([id, profile]) =>
    !HELLBOMB_ONLY_GEAR.has(id) && profile.modes.some(mode => isPossible(solveDemolition(item, profile, mode, { shieldCleared: true }))))).map(item => item.id));
  return hellbombOnly.has(structure.id);
}
// The same mission list drives both screens. A demolition threshold alone cannot grant a mission call-in.
const MISSION_HELLBOMB = 'hellbomb';
const SOMETIMES_HELLBOMB = new Set(['command-bunker']);
function missionHellbomb(structure, options) {
  const profile = demolitionProfiles[MISSION_HELLBOMB];
  const sometimes = SOMETIMES_HELLBOMB.has(structure.id);
  if (!profile || !missionHellbombSites.has(structure.id)) return null;
  const answer = profile.modes.map(mode => ({ id: MISSION_HELLBOMB, mode, result: solveDemolition(structure, profile, mode, options) })).find(item => isPossible(item.result));
  return answer ? { ...answer, sometimes } : null;
}
function structureAnswers(structure, ids) {
  // Shields count as out of the way (user decision 2026-12-08: always, with no checkbox).
  const options = { shieldCleared: true };
  let unknown = false;
  const answers = ids.flatMap(id => {
    const profile = demolitionProfiles[id] || gearProfiles[id];
    if (!profile) return [];
    return profile.modes.map(mode => ({ id, mode, result: solveDemolition(structure, profile, mode, options) })).filter(answer => {
      if (answer.result.outcome === 'unknown') unknown = true;
      return isPossible(answer.result);
    });
  });
  answers.sort((a, b) => STRUCTURE_OUTCOMES[a.result.outcome].order - STRUCTURE_OUTCOMES[b.result.outcome].order || (a.result.hits ?? 0) - (b.result.hits ?? 0));
  return { best: answers[0] || null, others: [...new Set(answers.slice(1).map(answer => answer.id))].filter(id => id !== answers[0]?.id), unknown,
    mission: answers.length ? null : missionHellbomb(structure, options) };
}
function structureSection(faction) {
  const ids = [env.loadout.p, env.loadout.s, env.loadout.g, ...env.loadout.st].filter(Boolean);
  const list = [...structures.filter(item => item.faction === faction.name), ...structures.filter(item => item.faction === SHARED_STRUCTURES)].filter(item => !LEFT_OUT_STRUCTURES.has(item.id) && !isHellbombOnly(item));
  if (!ids.length || !list.length) return '';
  const cards = list.map(structure => ({ structure, ...structureAnswers(structure, ids) }));
  const able = cards.filter(card => card.best).length, bombed = cards.filter(card => card.mission).length;
  return html`<div class="section-title"><h2>${L('시설 철거', 'Structures')}</h2><p>${L(`${faction.name} 시설과 공용 시설 ${cards.length}곳 중 ${able}곳을 로드아웃 속 장비로 부술 수 있습니다.${bombed ? ` ${bombed}곳은 임무에서 주는 지옥폭탄으로 부술 수 있습니다.` : ''} 누르면 철거 탭에서 자세히 봅니다.`, `Gear in this loadout destroys ${able} of ${cards.length} ${T(faction.name)} and shared structures.${bombed ? ` ${bombed} more can fall to a Hellbomb from the mission.` : ''} Tap one to open it in Demolition.`)}</p></div>
    <div class="lo-rows">${cards.map(structureCard)}</div>`;
}
function structureCard({ structure, best, others, unknown, mission }) {
  const thumbSrc = structureThumbs[structure.id]?.[0];
  const missionOutcome = mission && STRUCTURE_OUTCOMES[mission.result.outcome];
  const outcome = best && STRUCTURE_OUTCOMES[best.result.outcome];
  const profileModes = best && (demolitionProfiles[best.id] || gearProfiles[best.id]).modes.length;
  const amount = best?.result.outcome === 'health' && best.result.hits != null ? `${num(best.result.hits)}${L(best.result.unit, unitText(best.result.unit, best.result.hits))}` : '';
  return html`<article class="panel lo-row lo-structure ${best || mission ? '' : 'gap'}">
    <a class="lo-enemy" href="#/demolition?s=${structure.id}" title="${L('철거에서 자세히 보기', 'Open in Demolition')}">${thumbSrc ? html`<img src="${thumbSrc}" alt="" loading="lazy" decoding="async">` : html`<span></span>`}<b>${structure.name}</b></a>
    <div class="lo-row-body">${best
      ? html`<span class="lo-answer">${thumb(best.id, 28)}<span><b>${nameOf(best.id)}</b>${profileModes > 1 ? html` <small>${best.mode.name}</small>` : ''}${amount ? html`<br><small>${amount}</small>` : ''}</span>${badge(outcome.label, outcome.tone)}</span>
        ${others.length ? html`<div class="lo-also"><small>${L('그 밖에', 'Also')}</small>${others.map(id => html`<span class="lo-also-item">${thumb(id, 18)}${nameOf(id)}</span>`)}</div>` : ''}`
      : mission ? html`<span class="lo-answer">${thumb(MISSION_HELLBOMB, 28)}<span><b>${nameOf(MISSION_HELLBOMB)}</b><br><small>${mission.sometimes ? L('임무에서 제공되기도 함', 'Sometimes provided by the mission') : L('임무에서 제공', 'Provided by the mission')}</small></span>${badge(missionOutcome.label, missionOutcome.tone)}</span>`
      : html`<span class="badge ${unknown ? 'unknown' : 'blocked'}">${unknown ? L('자료 미확인', 'Unverified') : L('편성 내 철거 장비 없음', 'No suitable gear in this loadout')}</span>`}</div>
  </article>`;
}

function enemyHead(row) {
  const image = pickerEnemyImages[row.enemyId]?.src;
  const size = row.isLarge ? html`<em class="size-tag" data-size="${row.size}">${SIZE_NAMES[row.size]}</em>` : '';
  return html`<a class="lo-enemy" href="#/enemy/${row.enemyId}" data-lo-enemy="${row.enemyId}" title="${L('적 대응에서 자세히 보기', 'Open in Enemies')}">${image ? html`<img src="${image}" alt="" loading="lazy" decoding="async">` : html`<span></span>`}<b>${row.enemyName}</b>${size}</a>`;
}

// Other loadout slots that also answer this enemy, so a rifle that handles
// small enemies shows up even when a stratagem needs fewer hits.
function alsoLine(row) {
  // Strikes and other call-ins get their own line (callInLine), with their cooldown.
  const others = (row.perSlot || []).map(entry => entry.best)
    .filter(answer => answer?.status === 'route' && answer.weaponId !== row.best?.weaponId && answer.kind !== 'stratagem')
    // Seconds of a held beam or flame stream come after shot counts, never mixed by number.
    .sort((a, b) => Number(Boolean(a.mode?.stream)) - Number(Boolean(b.mode?.stream)) || a.hits - b.hits);
  const also = others.length ? html`<div class="lo-also"><small>${L('그 밖에', 'Also')}</small>${others.map(answer => html`<span class="lo-also-item">${thumb(answer.weaponId, 18)}${nameOf(answer.weaponId)} <b>${answer.partName} ${hitsText(answer)}</b></span>`)}</div>` : '';
  return html`${also}${callInLine(row)}`;
}
// The call-in stratagems that also answer the enemy (or the other ones, when one is the answer), with their cooldown or
// uses: a strike is not there whenever it is needed.
function callInLine(row) {
  const calls = (row.perSlot || []).map(entry => entry.modes.find(mode => mode.verified))
    .filter(answer => answer?.kind === 'stratagem' && answer.weaponId !== row.best?.weaponId)
    .sort((a, b) => Number(Boolean(a.mode?.stream)) - Number(Boolean(b.mode?.stream)) || a.hits - b.hits);
  // A random barrage that would need several shells on the one target is named, not counted (user decision 2026-12-08).
  const barrages = (row.perSlot || []).filter(entry => !entry.modes.some(mode => mode.verified) && entry.modes.some(mode => mode.barrageNeedsMore)).map(entry => entry.weaponId);
  if (!calls.length && !barrages.length) return '';
  return html`<div class="lo-also lo-calls"><small>${L('스트라타젬', 'Stratagems')}</small>${calls.map(answer => html`<span class="lo-also-item">${thumb(answer.weaponId, 18)}${nameOf(answer.weaponId)} <b>${answer.partName} ${hitsText(answer)}</b>${callTime(answer.weaponId) ? html` <small class="faint">(${callTime(answer.weaponId)})</small>` : ''}</span>`)}${barrages.map(id => html`<span class="lo-also-item" title="${L('호출 한 번에 여러 발이 넓은 범위에 무작위로 떨어져, 같은 표적에 두 발 이상 맞는 것은 운에 달려 있습니다.', 'One call scatters several shells over a wide area, so two or more on the same target is down to chance.')}">${thumb(id, 18)}${nameOf(id)} <small class="faint">${L('여러 발 필요 · 단일 표적용 아님', 'needs several shells · not for one target')}</small></span>`)}</div>`;
}
// A stratagem's cooldown, or an Eagle's uses before it rearms (with or without ship modules, as the stratagem list).
function callTime(id) {
  const timing = timingOf(stratagemById.get(id) || {});
  if (!timing) return '';
  if (typeof timing.uses === 'number' && timing.rearm) return L(`사용 ${timing.uses}회 · 재무장 ${num(Math.round(timing.rearm))}초`, `${timing.uses} uses · rearm ${num(Math.round(timing.rearm))} s`);
  return timing.cooldown ? L(`재사용 대기시간 ${num(Math.round(timing.cooldown))}초`, `${num(Math.round(timing.cooldown))} s cooldown`) : '';
}

function coveredCard(row) {
  const single = row.isLarge && row.oneShot;
  return html`<article class="panel lo-row ${single ? 'one-shot' : ''}">${enemyHead(row)}<div class="lo-row-body">${single ? html`<span class="one-shot-badge">${L('한 번에 처치', 'One hit')}</span>` : ''}${answerLine(row.best)}${alsoLine(row)}</div></article>`;
}

// Suggestions arrive per slot; a stratagem appears once, aimed at the first
// empty stratagem slot (or the first slot when all four are taken).
function fixGroups(row) {
  const emptyIndex = env.loadout.st.findIndex(id => !id);
  const seen = new Set();
  const groups = new Map();
  for (const fix of row.fixes || []) {
    if (seen.has(fix.weaponId)) continue;
    seen.add(fix.weaponId);
    const stratagem = /^st\d$/.test(fix.slot);
    const slot = stratagem ? `st${emptyIndex >= 0 ? emptyIndex : 0}` : fix.slot;
    const title = stratagem ? (emptyIndex >= 0 ? L('스트라타젬 추가', 'Add a stratagem') : L('스트라타젬 1 교체', 'Replace stratagem 1')) : L(`${SLOTS.find(item => item.key === fix.slot)?.label || ''} 교체`, `Replace ${(SLOTS.find(item => item.key === fix.slot)?.label || '').toLowerCase()}`);
    if (!groups.has(title)) groups.set(title, []);
    groups.get(title).push({ ...fix, slot });
  }
  return [...groups];
}

function gapCard(row) {
  const groups = fixGroups(row);
  return html`<article class="panel lo-row gap">${enemyHead(row)}
    <div class="lo-gap-body"><span class="badge blocked">${L('처치 경로 없음', 'No kill route')}</span>
      ${groups.length ? html`<div class="lo-fixes">${groups.map(([title, fixes]) => html`<div class="lo-fix-group"><span>${title}</span>${fixes.map(fix => html`<button type="button" class="chip lo-fix" data-fix-slot="${fix.slot}" data-fix-id="${fix.weaponId}">${thumb(fix.weaponId, 20)} ${nameOf(fix.weaponId)} <span class="count">${fix.partName ? `${T(fix.partName)} ` : ''}${hitsText(fix)}</span></button>`)}</div>`)}</div>`
        : html`<small class="faint">${L('같은 칸에서 바꿔 끼워 해결되는 후보가 없습니다.', 'No swap in the same slot fixes this.')}</small>`}
    </div></article>`;
}

// --- Render ------------------------------------------------------------------------
export async function renderLoadout(panel, options) {
  if (!core) core = await import('../../core/loadout.js');
  if (panel.isConnected === false || panel.hidden) return;
  env = options; panelEl = panel;
  const factions = core.loadoutFactions;
  // Links and saved entries must show exactly the same four slots the calculator counts.
  Object.assign(env.loadout, selection(env.loadout));
  prunePins();
  const faction = factions.find(f => f.id === env.loadout.f);
  const combatPicked = ['p', 's', 'g'].some(key => env.loadout[key]) || env.loadout.st.some(Boolean);
  const anyPicked = combatPicked || Boolean(env.loadout.ar);
  const draft = panel.querySelector?.('#lo-save-name')?.value ?? '';
  // Swap suggestions stay within owned gear while 'owned gear only' is on.
  const { p, s, g, st } = env.loadout;
  // Pinning, saving a name or changing armor does not affect enemy coverage.
  // changeChecks replaces the owned set even if storage is unavailable.
  const key = JSON.stringify([p, s, g, st, faction.id]);
  const owned = prefs.ownedOnly ? prefs.owned : null;
  if (!lastView || key !== lastView.key || owned !== lastView.owned) {
    const result = combatPicked ? core.loadoutView(env.loadout, faction.id, { shieldCleared: true, allowed: available }) : null;
    lastView = { key, owned, faction, result };
  }
  const { result } = lastView;
  render(panel, html`
    <section class="panel lo-builder">
      <div class="lo-slots">${SLOTS.map(slotTile)}</div>
      ${warbondLine()}
      <div class="lo-actions">
        <div class="segmented" role="group" aria-label="${L('팩션', 'Faction')}">${factions.map(f => html`<button type="button" data-lo-faction="${f.id}" aria-pressed="${f.id === faction.id}" data-side="${f.id}">${factionIcon(f.id)}${f.name}</button>`)}</div>
        <label class="check lo-shield"><input type="checkbox" data-lo-owned-only ${prefs.ownedOnly ? raw('checked') : ''}> ${L('보유 장비만', 'Owned gear only')}</label>
        <button type="button" class="button small ghost" data-lo-owned>${L(`보유 항목 ${ownedCount()}/${ownedKeys().length}`, `Owned gear ${ownedCount()}/${ownedKeys().length}`)}</button>
        <span style="flex:1"></span>
        <button type="button" class="button small" data-lo-random title="${L('대전차 장비와 팩션 기본 시설을 부술 장비가 든 조합을 뽑습니다. 고정한 칸은 그대로 둡니다.', "Draws a set with anti-tank gear and something that destroys the faction's spawner. Pinned slots stay.")}">${icon('shuffle', 16)} ${L('무작위', 'Random')}</button>
        <button type="button" class="button small ghost" data-lo-undo ${undoStack.length ? '' : 'disabled'} title="${L('되돌리기 (Ctrl+Z)', 'Undo (Ctrl+Z)')}">${icon('undo', 16)} ${L('되돌리기', 'Undo')}</button>
        <button type="button" class="button small ghost" data-lo-reset ${anyPicked ? '' : 'disabled'}>${L('비우기', 'Clear')}</button>
      </div>
      <div class="lo-actions lo-tools">
        ${savedBar(anyPicked, draft)}
        <span style="flex:1"></span>
        <button type="button" class="button small" data-lo-image ${anyPicked ? '' : 'disabled'}>${icon('image', 16)} ${L('이미지 저장', 'Save image')}</button>
        <button type="button" class="button small" data-lo-share ${anyPicked ? '' : 'disabled'}>${icon('arrow', 16)} ${L('로드아웃 링크 복사', 'Copy loadout link')}</button>
      </div>
    </section>
    ${result ? coverageSection(result, faction) : html`<div class="empty lo-empty"><h3>${L('장비를 골라 로드아웃을 짜 보세요', 'Build a loadout')}</h3><p>${L(html`칸을 눌러 무기와 스트라타젬을 담으면, ${faction.name} 주요 적마다 어떤 장비로 몇 번 만에 처치할 수 있는지와 대응 공백을 보여 줍니다.`, html`Tap a slot to add weapons and stratagems. You will see what kills each key ${faction.name} enemy in how many shots, and where the gaps are.`)}</p></div>`}
    <p class="faint" style="font-size:12.5px;margin-top:14px">${L('서로 다른 무기를 섞어 쓰는 연계는 계산하지 않습니다. "처치 경로 없음"은 현재 계산 범위의 결과이며, 실제로 처치할 수 없다는 뜻은 아닙니다.', 'Combos that mix different weapons are not calculated. "No kill route" reflects what the calculator covers, not that the enemy cannot be killed.')}</p>`);
  bind(panel);
}

// The faction's wiki icon before its name (user request 2026-12-08), tinted as the faction picks tint theirs.
const factionIcon = id => subfactionIcons[id] ? html`<span class="subfaction-icon" data-tint="${id}" style="--icon:url('${new URL(subfactionIcons[id].src, location.href).href}')" aria-hidden="true"></span>` : '';
let lastView = null; // the faction and coverage last shown, for the picture
let keysBound = false;
function bind(panel) {
  // Ctrl+Z (Cmd+Z) steps the loadout back while the loadout check is on screen; not while typing or with a sheet open.
  if (!keysBound) {
    keysBound = true;
    document.addEventListener('keydown', event => {
      if (event.key.toLowerCase() !== 'z' || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
      if (!env || !panelEl?.isConnected || panelEl.offsetParent === null || document.querySelector('dialog[open]')) return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) || !undoStack.length) return;
      event.preventDefault();
      undo();
    });
  }
  if (panel.dataset.bound) return;
  panel.dataset.bound = '1';
  panel.addEventListener('input', event => {
    if (event.target.id === 'lo-save-name') event.target.form.querySelector('button[type="submit"]').textContent = saveLabel(event.target.value);
  });
  panel.addEventListener('change', event => {
    if (!env) return;
    if (event.target.matches('[data-lo-owned-only]')) { prefs.ownedOnly = event.target.checked; writeStore(KEYS.ownedOnly, prefs.ownedOnly); env.onChange(); }
  });
  panel.addEventListener('submit', event => {
    if (!event.target.matches('[data-lo-save-form]') || !env) return;
    event.preventDefault();
    saveCurrent(event.target.elements.name.value);
  });
  panel.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (!target || !env) return;
    const slot = SLOTS.find(item => item.key === (target.dataset.slot || target.dataset.clear || target.dataset.fixSlot || target.dataset.pin));
    if (target.dataset.slot) openPicker(slot);
    else if (target.dataset.clear) setSlot(slot, '');
    else if (target.dataset.fixSlot) setSlot(slot, target.dataset.fixId);
    else if (target.dataset.loFaction) { remember(); env.loadout.f = target.dataset.loFaction; env.onChange(); }
    else if (target.hasAttribute('data-lo-reset')) { remember(); Object.assign(env.loadout, { p: '', s: '', g: '', ar: '', st: ['', '', '', ''] }); env.onChange(); }
    else if (target.hasAttribute('data-lo-undo')) undo();
    else if (target.hasAttribute('data-lo-random')) return rollRandom();
    else if (target.dataset.pin) togglePin(slot, target);
    else if (target.dataset.loDetail) env.showDetail?.(target.dataset.loDetail);
    else if (target.dataset.loWarbond) env.showWarbond?.(target.dataset.loWarbond);
    else if (target.dataset.loLoad) { const item = prefs.saved[Number(target.dataset.loLoad)]; if (item) loadSaved(item); }
    else if (target.dataset.loDelete) deleteSaved(Number(target.dataset.loDelete));
    else if (target.hasAttribute('data-lo-restore') && savedUndo && commitSaved(savedUndo.items)) {
      renderLoadout(panelEl, env);
      env.ctx.toast(L('저장 목록을 복구했습니다.', 'Saved loadouts restored.'));
    }
    else if (target.hasAttribute('data-lo-owned')) openOwned();
    else if (target.hasAttribute('data-lo-image') && lastView) saveImage(lastView.faction, lastView.result).catch(() => env.ctx.toast(L('그림을 만들지 못했습니다.', 'Could not make the picture.')));
    else if (target.dataset.loJump) $(`[data-lo-enemy="${CSS.escape(target.dataset.loJump)}"]`, panel)?.closest('article')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    else if (target.hasAttribute('data-lo-share')) return copyPageLink(env.ctx.toast, L('로드아웃 링크를 복사했습니다.', 'Loadout link copied.'));
  });
}

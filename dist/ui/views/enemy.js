// Enemy-first combat view: pick an enemy, see every weapon of a group (support,
// primary, secondary, throwable) ranked by its quickest verified route, then open
// any weapon for part-by-part detail.
import { enemies, weaponProfiles, unsupportedWeapons, damageSource } from '../../data/combat-data.js';
import { bindTips, tipLabel } from '../tips.js';
import { stickyInTop, topBarButton } from '../sheet-top.js';
import { personalProfiles, personalUnsupported } from '../../core/personal-combat.js';
import { personalWeapons } from '../../data/personal-weapons.js';
import { weaponImages } from '../../data/weapon-images.js';
import { pickerEnemyImages } from '../../data/enemy-portraits.js';
import { enemyListThumbs } from '../../data/enemy-list-thumbs.js';
import { modelTabName } from './enemy-model-names.js';
import { stratagemIcons } from '../../data/stratagem-icon-paths.js';
import { enemyPages, difficultyNames } from '../../data/enemy-pages.js';
import { ignitionOf } from '../../data/enemy-ignition.js';
import { enemyGameStats, helldiverStats } from '../../data/game-catalog.js';
import { difficultyIcons } from '../../data/difficulty-icons.js';
import { factionGuides } from '../../data/faction-data.js';
import { subfactionIcons } from '../../data/subfaction-icons.js';
import { stratagems, stratagemById, isCarried } from '../../core/catalog.js';
import { againstEnemy, solveMatchup, withHitAssumption, spearCannotLock, NO_LOCK, partPool, isFatal, FATAL, explosionsOf, ROUTE_DISTANCES } from '../../core/combat.js';
import { blastZoneIds } from '../../data/blast-zone-ids.js';
import { compareAttacks } from '../../core/compare.js';
import { enemySize, isLargeEnemy, SIZE_NAMES } from '../../core/enemy-size.js';
import { solveAccumulation, noFatalPart } from '../../core/accumulate.js';
import { ballisticsOf, falloffAt, fallsWithRange } from '../../core/ballistics.js';
import { passesThrough, passThroughShots } from '../../core/pass-through.js';
import { farthestReach, lobText, reachAt, reachText } from '../../core/reach.js';
import { wikiReference } from '../../core/factions.js';
import { indexedFields, search } from '../../core/search.js';
import { markCurrent, renderItems } from '../list.js';
import { num, pct, unitOf, outcomeOf, countText, attackStats, assumptionText, aimText, routeNotes, assumptionSummary, assumptionTag, deliveryOf, josa, stageName, stageCount, countsByStage } from '../../core/explain.js';
import { html, raw, render, $, $$, icon, badge, external, reloadPrompt } from '../dom.js';
import { L, T, lang } from '../../core/i18n.js';
import { displayName } from '../gear-shared.js';
import { modeIcon } from '../mode-icons.js';

const FACTIONS = ['테르미니드', '오토마톤', '일루미닛'];
// The faction's and the subfaction's wiki icons before their names (user request 2026-12-14), tinted as on the faction
// tab. A url() inside a custom property resolves against the stylesheet, so pass an absolute URL.
// The '장갑' stat's note where the highest armor is a shield or a tougher shell than the body (user request
// 2026-12-14), from the parts' armor and the enemy pages.
const ARMOR_NOTES = {
  'incendiary-mg-devastator': L('가장 높은 장갑 5는 방패입니다. 방패는 부술 수 없고 탄도 무기로는 피해를 주지 못합니다. 방패를 빼면 몸에서 가장 단단한 곳은 흉부 장갑(장갑 3)입니다.',
    'The highest armor, 5, is the shield. It cannot be destroyed, and ballistic weapons do it no damage. Apart from the shield, the toughest part of the body is the chest armor (armor 3).'),
  'conflagration-devastator': L('가장 높은 장갑 4는 방패입니다. 방패는 체력 800으로 부술 수 있습니다. 방패를 빼면 몸에서 가장 단단한 곳은 흉부 장갑(장갑 3)입니다.',
    'The highest armor, 4, is the shield, which has 800 health and can be destroyed. Apart from the shield, the toughest part of the body is the chest armor (armor 3).'),
  // The Heavy Devastator's shield is the Conflagration Devastator's (user request 2026-12-15).
  'heavy-devastator': L('가장 높은 장갑 4는 방패입니다. 방패는 체력 800으로 부술 수 있습니다. 방패를 빼면 몸에서 가장 단단한 곳은 흉부 장갑(장갑 3)입니다.',
    'The highest armor, 4, is the shield, which has 800 health and can be destroyed. Apart from the shield, the toughest part of the body is the chest armor (armor 3).'),
  'hive-guard': L('본체는 장갑 2지만 머리 장갑과 앞다리 족판은 장갑 3입니다. 총에 맞으면 앞다리를 모아 웅크려 이 단단한 부위로 앞을 막습니다.',
    'The body is armor 2, but the head armor and the front leg plates are armor 3. When shot it draws its front legs in and crouches, covering its front with these hard parts.'),
  'rupture-warrior': L('본체는 장갑 1이지만 일반 워리어와 달리 머리와 앞발이 장갑 3인 단단한 외피입니다.',
    'The body is armor 1, but unlike the plain Warrior its head and claws are a hard shell of armor 3.'),
  'rupture-charger': L('본체는 장갑 4이고, 머리와 앞다리 정면 족판이 다른 차저보다 높은 장갑 5입니다. 앞다리 옆면 장갑은 4 그대로입니다.',
    'The body is armor 4, and the head and the front leg plates are armor 5, higher than other Chargers. The side armor of the front legs stays at 4.'),
  'rupture-spewer': L('본체는 장갑 2지만 머리 장갑과 앞다리가 장갑 3이라, 약점인 머리를 뚫으려면 관통 3이 필요합니다.',
    'The body is armor 2, but the head armor and the front legs are armor 3, so the head, its weak spot, needs armor penetration 3.'),
  crusher: L('헬멧은 체력 300, 장갑 4이며 파괴되면 장갑 1인 머리가 노출됩니다. 나머지 부위는 모두 장갑 1입니다.',
    'The helmet has 300 health and 4 armor. When it breaks, it exposes the head, which has 1 armor. All other body parts also have 1 armor.'),
};
const FACTION_IDS = { '테르미니드': 'terminid', '오토마톤': 'automaton', '일루미닛': 'illuminate' };
const factionIcon = (id, tint = id) => subfactionIcons[id] ? html`<span class="subfaction-icon" data-tint="${tint}" style="--icon:url('${new URL(subfactionIcons[id].src, location.href).href}')" aria-hidden="true"></span>` : '';
const DEFAULT_ENEMY = 'charger';
// Support weapons, and the stratagems listed as not calculated (the carried charges, user request 2026-12-09).
const supportWeapons = stratagems.filter(item => (isCarried(item) && weaponProfiles[item.id]) || unsupportedWeapons[item.id]);
const GROUPS = [
  { id: 'support', name: L('지원 무기', 'Support'), link: id => `#/arsenal/${id}`, linkLabel: L('도감에서 보기', 'Open in Stratagems') },
  { id: 'primary', name: L('주 무기', 'Primary'), link: id => `#/gear/${id}`, linkLabel: L('장비에서 보기', 'Open in Gear') },
  { id: 'secondary', name: L('보조 무기', 'Secondary'), link: id => `#/gear/${id}`, linkLabel: L('장비에서 보기', 'Open in Gear') },
  { id: 'throwable', name: L('투척', 'Throwable'), link: id => `#/gear/${id}`, linkLabel: L('장비에서 보기', 'Open in Gear') },
];
const personalEntry = w => ({ id: w.id, name: displayName(w), code: w.code, source: w.source, group: w.category });
const weaponsOf = {
  support: supportWeapons.map(item => ({ ...item, group: 'support' })),
  ...Object.fromEntries(['primary', 'secondary', 'throwable'].map(group => [group, personalWeapons.filter(w => w.category === group && (personalProfiles[w.id] || personalUnsupported[w.id])).map(personalEntry)])),
};
const weaponById = new Map(Object.values(weaponsOf).flat().map(weapon => [weapon.id, weapon]));
const profileOf = id => weaponProfiles[id] || personalProfiles[id];
const unsupportedOf = id => unsupportedWeapons[id] || personalUnsupported[id];
const groupOf = id => GROUPS.find(group => group.id === id);
// Large and massive enemies call out weapons that finish them in a single hit.
const oneShot = entry => entry.status === 'route' && !entry.mode?.stream && entry.best?.hits === 1 && isFatal(entry.best) && !entry.best.lowerBound;
// The enemy's wiki fire damage multiplier and ignition threshold, for held beams, flame streams and burning
// (core/combat.js solveStream).
// Engine options from the enemy (fire multiplier, ignition threshold). How many pieces of a part one blast catches
// is always counted from the game's part shapes inside the engine (data/blast-pieces.js; user request 2026-11-30,
// replacing the 1/2/3-piece buttons).
const fireOptions = enemy => ({ fireMult: enemyPages[enemy.id]?.fireMult, ignition: ignitionOf(enemy.id) });
// Enemies without a fatal part die from damage piled onto the main body across
// several parts; such routes come from solveAccumulation (parts one after another).
const stepName = step => L(step.partName.replace(/ 한 ?(개|쪽)$/, ''), T(step.partName).replace(/^One /, ''));
const stepsLabel = acc => acc.steps.map(step => L(`${stepName(step)} ${step.instances}개`, `${stepName(step)} ×${step.instances}`)).join(' → ');
const accumulatedBest = acc => ({ hits: acc.hits, outcome: acc.outcome, target: { name: stepsLabel(acc) }, stages: [], notes: [], accumulated: acc });
const sizeTag = enemy => { const size = enemySize(enemy); return size === 'large' || size === 'massive' ? html`<em class="size-tag" data-size="${size}">${SIZE_NAMES[size]}</em>` : ''; };
const enemyById = new Map(enemies.map(enemy => [enemy.id, enemy]));

let root, ctx;
let extraMod = null, extraPromise = null, extraGen = 0, renderedTopKey = '';
function loadExtra() {
  if (extraMod) return Promise.resolve(extraMod);
  return extraPromise ||= Promise.all([
    import('./enemy-extra.js'),
    lang === 'en' ? import('../../i18n/en-loader.js').then(m => m.loadEnglishFor('enemy-extra')) : null,
  ]).then(([mod]) => (extraMod = mod), err => { extraPromise = null; throw err; });
}
const MAX_COMPARE = 3;
const compare = { picks: [], part: '' }; // [{ weaponId, modeId }] kept across enemies
// Only the hit count starts blank; primary-hit options fall back to each mode's
// own defaults (e.g. W.A.S.P. counts sub-missile hits, not the parent blast).
const DEFAULT_ASSUME = { hitCount: '' };
const state = { enemy: DEFAULT_ENEMY, group: 'support', weapon: null, mode: null, shield: true, faction: '', q: '', assume: { ...DEFAULT_ASSUME }, pickerOpen: false, attacksOpen: false, partsOpen: false, detailsOpen: true, distance: 0 };
// Shooting distances for range falloff (wiki Damage formula); 0 = full close-range damage.
const DISTANCES = ROUTE_DISTANCES;
// Range only matters for a mode with a direct hit (a grenade launcher's 0 direct damage has nothing to lose).
const hitsDirect = mode => mode && mode.directKind !== 'none' && (mode.standard > 0 || mode.durable > 0);
// 0 too where the round does not get there: the counts under 'out of reach' are point blank ones.
const rangeFor = mode => (fallsWithRange(mode) && hitsDirect(mode) && reachAt(null, mode, state.distance).ok ? state.distance : 0);
// Until the player picks a count, modes with a conservative default use it.
// Every multi-hit attack shows a hit-rate slider. Arcs start at 100 %, pellets at 50 % (they spread; user
// request 2026-11-26), scattering bomblets and fragments at 20 %; the data's own default wins when present.
const HIT_KINDS = {
  pellets: { noun: L('펠릿', 'pellets'), unit: L('개', ''), per: L('한 발에', 'per shot'), pct: 50, why: L('펠릿은 퍼지므로 기본은 절반(반올림)이 맞는다고 계산합니다. 가까이서 큰 부위를 쏘면 더 맞고, 멀거나 작은 부위면 덜 맞으니 명중률을 바꿔 다시 볼 수 있습니다.', 'Pellets spread, so by default half of them (rounded) hit. Close up on a big part more land, at range or on a small part fewer, so you can change the hit rate to check again.') },
  arcs: { noun: L('아크', 'arcs'), unit: L('회', ''), per: L('한 발에', 'per shot'), pct: 100, why: L('기본은 아크가 모두 이 적에게 닿는다고 계산합니다. 주변 적에게 튀면 일부만 맞습니다.', 'By default every arc reaches this enemy (the same basis as the wiki damage numbers). Arcs that jump to nearby enemies mean fewer hits.') },
  bomblets: { noun: L('자탄', 'bomblets'), unit: L('개', ''), per: L('한 발에', 'per shot'), pct: 20, why: L('자탄은 넓게 흩어져 한 부위에 다 맞는 일이 드물어 기본은 20%로 계산합니다. 0%는 주탄만 계산합니다.', 'Bomblets scatter widely and rarely all hit one part, so the default is 20%. 0% counts the main projectile only.') },
  shrapnel: { noun: L('파편', 'fragments'), unit: L('개', ''), per: L('폭발 1회에', 'per explosion'), pct: 20, why: L('파편은 사방으로 흩어져 기본은 20%로 계산합니다. 0%로 두면 파편을 빼고 직격·폭발만 계산합니다.', 'Fragments fly in every direction, so the default is 20%. At 0% only the impact and explosion are counted.') },
};
// Pellets a mode names itself (the Variable's bullets, the Trident's beams) keep that name in these labels.
const PELLET_EN = { 탄환: 'bullets', 광선: 'beams' };
const hitKind = c => {
  const kind = HIT_KINDS[c?.kind];
  const name = c?.kind === 'pellets' && c.projectileName;
  if (!kind || !name) return kind;
  if (c.defaultPct === 100) return { ...kind, noun: L(name, PELLET_EN[name] || 'pellets'),
    why: L(`기본은 ${josa(name, ['이', '가'])} 모두 맞는다고 계산합니다. 일부만 맞으면 명중률을 낮춰 다시 볼 수 있습니다.`,
      `By default all the ${PELLET_EN[name] || 'pellets'} hit. If only some land, lower the hit rate to check again.`) };
  return { ...kind, noun: L(name, PELLET_EN[name] || 'pellets'),
    why: L(`${josa(name, ['은', '는'])} 퍼지므로 기본은 절반(반올림)이 맞는다고 계산합니다. 가까이서 큰 부위를 쏘면 더 맞고, 멀거나 작은 부위면 덜 맞으니 명중률을 바꿔 다시 볼 수 있습니다.`,
      `The ${PELLET_EN[name] || 'pellets'} spread, so by default half of them (rounded) hit. Close up on a big part more land, at range or on a small part fewer, so you can change the hit rate to check again.`) };
};
const hitCount = (c, pct) => pct <= 0 && c.min === 0 ? 0 : Math.max(c.min, Math.round(c.max * pct / 100));
// The slider shows the 10 % step that yields this count, preferring the data's
// default percentage (7 sub-missiles at 20 % is 1, which is also what 10 % gives).
const hitPct = (c, count) => {
  const n = Number(count), low = c.min === 0 ? 0 : 10;
  const pctDefault = c.defaultPct ?? HIT_KINDS[c.kind]?.pct;
  if (pctDefault != null && hitCount(c, pctDefault) === n) return pctDefault;
  const steps = Array.from({ length: (100 - low) / 10 + 1 }, (_, i) => low + i * 10).filter(pct => hitCount(c, pct) === n);
  return steps.length ? steps[0] : Math.min(100, Math.max(low, Math.round(n / c.max * 10) * 10));
};
const defaultCount = mode => {
  const c = mode?.hitCondition;
  if (!c) return null;
  return c.default ?? (HIT_KINDS[c.kind] ? hitCount(c, HIT_KINDS[c.kind].pct) : null);
};
const effectiveAssume = mode => state.assume.hitCount === '' && defaultCount(mode) != null
  ? { ...state.assume, hitCount: String(defaultCount(mode)) } : state.assume;
const defaultLabel = mode => {
  const c = mode?.hitCondition, kind = hitKind(c);
  if (!kind) return L('기본 명중 수 가정', 'Default hit assumption');
  const pct = hitPct(c, defaultCount(mode));
  return pct === 100 ? L(`${kind.noun} 전부 명중 가정`, `All ${kind.noun} hit (assumed)`) : pct === 0 ? L(`${kind.noun} 제외`, `No ${kind.noun}`) : L(`${kind.noun} ${pct}% 명중 가정`, `${pct}% of ${kind.noun} hit (assumed)`);
};
// Short note for answers built on an assumed hit count (comparison table).
const assumedText = answer => {
  if (answer.fragmentsExcluded) return L(' · 파편 제외', ' · no shrapnel');
  if (answer.defaultAssumed) {
    const noun = hitKind(answer.mode?.hitCondition?.kind === answer.defaultAssumed.kind ? answer.mode.hitCondition : answer.defaultAssumed)?.noun, pct = answer.defaultAssumed.pct ?? Math.round(answer.defaultAssumed.count / answer.defaultAssumed.max * 100);
    return L(` · ${noun || '명중'} ${pct}% 가정`, ` · ${pct}% ${noun || 'hits'} assumed`);
  }
  return answer.allPelletsAssumed ? L(` · ${hitKind(answer.mode?.hitCondition)?.noun ?? '펠릿'} 전부 명중`, ` · all ${hitKind(answer.mode?.hitCondition)?.noun ?? 'pellets'} hit`) : answer.assumption ? L(' · 명중 수 가정', ' · assumed hits') : '';
};
const countLine = (c, count) => { const kind = hitKind(c); return L(`${kind.per} ${kind.noun} ${c.max}${kind.unit} 중 ${count}${kind.unit}가 이 부위에 명중`, `${count} of ${c.max} ${kind.noun} ${kind.per} hit this part`); };


const PRIMARY_HITS = [['blast', L('주탄 폭발만', 'Main projectile explosion only')], ['direct', L('주탄 직격 + 폭발', 'Main projectile impact + explosion')], ['none', L('주탄 피해 없음', 'No main projectile damage')]];

// --- Ranking ----------------------------------------------------------------------
// Each list retains every weapon's per-part calculations. Keep enough recent
// lists for one enemy at all group/distance combinations, even after a long visit.
const MAX_RANK_LISTS = GROUPS.length * DISTANCES.length;
const rankCache = new Map();
const PREFERRED_MODE = { variable: 'total' };
function rankWeapons(enemy, shieldCleared, group = state.group) {
  const key = `${enemy.id}|${shieldCleared}|${group}|${state.distance}`;
  const cached = rankCache.get(key);
  if (cached) {
    rankCache.delete(key);
    rankCache.set(key, cached);
    return cached;
  }
  const entries = weaponsOf[group].map((weapon, order) => {
    const profile = profileOf(weapon.id);
    if (!profile) return { weapon, order, status: 'unsupported', reason: unsupportedOf(weapon.id) };
    const tries = profile.modes.map(mode => {
      if (mode.unsupported) return { mode, status: 'unsupported', reason: mode.unsupported };
      // A guided weapon that cannot lock on to this enemy is not calculated (user decision 2026-12-22).
      if (spearCannotLock(enemy, mode)) return { mode, status: 'unsupported', reason: NO_LOCK };
      // Out of reach at the chosen distance (user request 2026-12-16): listed apart, without a count.
      const reach = reachAt(weapon.id, mode, state.distance);
      if (!reach.ok) return { mode, status: 'far', reach };
      // A conservative default (e.g. no fragments) still ranks; others wait for a choice.
      const fallback = defaultCount(mode);
      if (mode.hitCondition && fallback == null) return { mode, status: 'assume' };
      const solved = fallback == null ? mode : withHitAssumption(mode, { ...DEFAULT_ASSUME, hitCount: String(fallback) });
      const { best, rows } = solveMatchup(enemy, solved, { shieldCleared, distance: state.distance, ...fireOptions(enemy) });
      if (!best && noFatalPart(enemy)) {
        const acc = solveAccumulation(enemy, solved, { shieldCleared, distance: state.distance });
        if (acc) return { mode, status: 'route', best: accumulatedBest(acc), rows, reach, defaulted: fallback != null };
      }
      return { mode, status: best ? 'route' : 'none', best, rows, reach, defaulted: fallback != null };
    });
    // A weapon with both (the Stoker's underbarrel flamethrower) ranks by its shots; seconds never beat shots by number.
    const routes = tries.filter(item => item.status === 'route').sort((a, b) => Number(Boolean(a.mode.stream)) - Number(Boolean(b.mode.stream)) || a.best.hits - b.best.hits || Number(a.best.outcome !== 'kill') - Number(b.best.outcome !== 'kill'));
    // A weapon listed by one of its modes whenever that mode has a route (the Variable by its full-magazine volley,
    // user request 2026-11-30); otherwise its fastest mode.
    const preferred = PREFERRED_MODE[weapon.id] && routes.find(item => item.mode.id === PREFERRED_MODE[weapon.id]);
    const pick = preferred || routes[0] || tries.find(item => item.status === 'assume') || tries.find(item => item.status === 'none')
      || tries.filter(item => item.status === 'far').sort((a, b) => b.reach.max - a.reach.max)[0] || tries[0];
    return { weapon, order, profile, ...pick, reference: wikiReference(enemy, weapon.id, pick.mode) };
  });
  const tier = entry => ({ route: 0, assume: 1, far: 2, none: 3, unsupported: 4 })[entry.status];
  const lead = entry => tacticOf(entry.reference, entry.best) || entry.best;
  entries.sort((a, b) => tier(a) - tier(b) || (a.status === 'route' ? lead(a).hits - lead(b).hits || Number(lead(a).outcome !== 'kill') - Number(lead(b).outcome !== 'kill') : a.status === 'far' ? b.reach.max - a.reach.max : 0) || a.order - b.order);
  if (rankCache.size >= MAX_RANK_LISTS) rankCache.delete(rankCache.keys().next().value);
  rankCache.set(key, entries);
  return entries;
}

// A wiki tactic that needs no more hits than the best single part gives the count and the result shown (user decision
// 2026-12-22: the Leveller kills a Vox Engine in one, where one part alone stops at a bleed-out), as on the faction cards.
const tacticOf = (reference, best) => (reference && best && reference.hits <= best.hits ? reference : null);

// --- Pieces -------------------------------------------------------------------------
// The list takes the small portrait (enemy-list-thumbs.js, user request 2026-12-14); the panel the full one.
const portrait = (enemy, cls = '', eager = false, small = false) => {
  const image = (small && enemyListThumbs[enemy.id]) || pickerEnemyImages[enemy.id];
  return image?.src ? html`<img class="${cls}" src="${image.src}" alt="" width="${image.width}" height="${image.height}" loading="${eager ? 'eager' : 'lazy'}" decoding="async">` : html`<span class="${cls}"></span>`;
};
// A very tall or very long picture (the Throwing Knife, the Stun Lance) lies diagonally in the small square, where it
// would otherwise shrink to a thin line (user request 2026-11-27).
const thumbShape = image => image.height > image.width * 4 ? ' tall' : image.width > image.height * 4 ? ' long' : '';
const weaponIcon = (id, size = 34) => weaponImages[id]
  ? html`<span class="w-thumb${thumbShape(weaponImages[id])}" style="width:${size}px;height:${size}px"><img src="${weaponImages[id].src}" alt="" loading="lazy" decoding="async"${thumbShape(weaponImages[id]) === ' tall' ? raw(` style="height:${Math.round(size * 1.25)}px"`) : ''}></span>`
  : html`<img class="strat-icon" style="width:${size}px;height:${size}px" src="${stratagemIcons[id]?.src}" alt="" width="${size}" height="${size}" loading="lazy">`;

const enemyFields = indexedFields(enemy => ({
  names: [enemy.name, T(enemy.name), enemy.id.replaceAll('-', ' ')], text: [enemy.faction, T(enemy.faction)],
}));

function pickerRow(enemy) {
  if (enemy.heading) return html`<div class="picker-group" data-faction="${enemy.heading}">${factionIcon(FACTION_IDS[enemy.heading])}${enemy.heading} · ${enemy.count}</div>`;
  return html`<button class="picker-item" type="button" data-enemy="${enemy.id}" aria-current="${enemy.id === state.enemy}">${portrait(enemy, '', false, true)}<span>${enemy.name}${sizeTag(enemy)}${enemy.id.startsWith('voteless-') ? html`<small>${L('체형별 수치 · 공통 이미지', 'Stats per build · shared image')}</small>` : ''}</span></button>`;
}

function renderPicker() {
  const q = state.q;
  const input = $('#enemy-q', root);
  if (input.value !== q) input.value = q;
  let list = enemies.filter(enemy => !state.faction || enemy.faction === state.faction);
  if (q) list = search(list, q, enemyFields);
  const groups = q ? [[L('검색 결과', 'Results'), list]] : FACTIONS.map(faction => [faction, list.filter(enemy => enemy.faction === faction)]).filter(([, items]) => items.length);
  // Headers are specific to the current counts. Portrait buttons are stable.
  const rows = list.length ? groups.flatMap(([heading, items]) => [{ heading, count: items.length }, ...items]) : [];
  renderItems($('#enemy-list', root), rows, pickerRow, {
    empty: html`<p class="empty" style="padding:24px 8px">${L('찾는 적이 없습니다.', 'No enemy found.')}</p>`,
    current: (node, enemy) => (node.getAttribute('aria-current') === 'true') === (enemy.id === state.enemy),
  });
  for (const button of $$('[data-faction-filter]', root)) button.setAttribute('aria-pressed', String(button.dataset.factionFilter === state.faction));
  $('.picker', root).classList.toggle('collapsed', !state.pickerOpen);
  $('[data-picker-toggle]', root).setAttribute('aria-expanded', String(state.pickerOpen));
  $('#picker-current', root).textContent = T(enemyById.get(state.enemy).name);
}

// How an enemy calls reinforcements (enemy-pages.js `reinforcements`).
const REINFORCEMENTS = { breach: L('페로몬으로 버그 출몰', 'Bug Breach by pheromones'), dropship: L('조명탄으로 봇 투하', 'Bot Drop by flare'), warp: L('조명탄으로 워프 함선', 'Warp Ships by flare') };

// Wiki fire damage multiplier shown like the explosive resistance: x0.8 = 20%, x1.5 = -50% (takes more).
const fireText = mult => mult == null ? L('미확인', 'Unverified') : pct(Math.round((1 - mult) * 100));

// Speeds from the game files (data/game-catalog.js, user decision 2026-12-02): patrol, combat and charge (m/s); one
// faster than the Helldiver's sprint says so in its tooltip (user request 2026-12-03).
function speedText([patrol, combat, charge]) {
  const parts = [patrol != null && L(`순찰 ${num(patrol)}`, `patrol ${num(patrol)}`), L(`전투 ${num(combat)}`, `combat ${num(combat)}`), charge != null && L(`돌진 ${num(charge)}`, `charge ${num(charge)}`)].filter(Boolean);
  const sprint = helldiverStats.speed.sprint, faster = Math.max(combat, charge ?? 0) > sprint;
  return faster ? html`<span title="${L(`질주(${num(sprint)})보다 빠름`, `Faster than a sprint (${num(sprint)})`)}">${parts.join(' · ')}\u00a0m/s</span>` : `${parts.join(' · ')}\u00a0m/s`;
}

// "난이도 N" / "Difficulty N" in a summary line: the wiki difficulty icon and the game's name for that level. The top
// outposts named there carry their tier icon the same way (user request 2026-12-13): the Terminids' Mega Nest and the
// Automatons' Fortress (assets/outposts/tier-bug_4.png, tier-bot_4.png).
const OUTPOST_TIERS = [[/^(?:최상급 둥지|Mega Nests?)$/, './assets/outposts/tier-bug_4.png'], [/^(?:요새|(?:Automaton )?Fortress(?:es)?)$/, './assets/outposts/tier-bot_4.png']];
function withDifficulty(text) {
  return text.split(/((?:난이도|Difficulty) \d+|최상급 둥지|요새|Mega Nests?|(?:Automaton )?Fortress(?:es)?)/).map((part, i) => {
    const tier = i % 2 ? OUTPOST_TIERS.find(([name]) => name.test(part)) : null;
    if (tier) return html`<span class="difficulty"><img src="${tier[1]}" alt="">${part}</span>`;
    const level = i % 2 ? Number(part.match(/\d+/)[0]) : 0;
    const name = difficultyNames[level - 1];
    if (!name || !difficultyIcons[level]) return part;
    return html`<span class="difficulty"><img src="${difficultyIcons[level].src}" alt="">${lang === 'en' ? `${name.en} (${part})` : `${name.name}(${part})`}</span>`;
  });
}

// Spawning, Behavior and Tactics from the enemy's wiki page, summarized, and field tips players found (enemy-pages.js).
// "Details": Spawning, Behavior, Tactics and Field tips as plain blocks, with the Attacks table
// folding inside (closed by default). The whole panel folds, open by default, and keeps the
// player's choice across enemies (state.detailsOpen, user decision 2026-11-23).
function enemyDetails(enemy) {
  const info = enemyPages[enemy.id];
  const block = (title, lines = [], linesEn = [], wide = false, divided = false) => lines.length ? html`<div class="${wide ? 'wide' : ''}${divided ? ' divided' : ''}"><h2>${title}</h2><ul class="notes">${(lang === 'en' ? linesEn : lines).map(line => html`<li>${withDifficulty(line)}</li>`)}</ul></div>` : '';
  const blocks = info ? [block(L('등장', 'Spawning'), info.spawning, info.spawningEn), block(L('행동', 'Behavior'), info.behavior, info.behaviorEn),
    // A divider above Tactics, where Spawning and Behavior used to end their own panel.
    block(L('공략 요령', 'Tactics'), info.tactics, info.tacticsEn, true, Boolean(info.spawning?.length || info.behavior?.length)), block(L('실전 팁', 'Field tips'), info.tips, info.tipsEn, true)].filter(Boolean) : [];
  if (!blocks.length) return '';
  // The bullets the blocks show: a block shows only when it has Korean lines, in the current language.
  const lines = info ? [['spawning', 'spawningEn'], ['behavior', 'behaviorEn'], ['tactics', 'tacticsEn'], ['tips', 'tipsEn']]
    .reduce((n, [ko, en]) => n + (info[ko]?.length ? (lang === 'en' ? info[en] : info[ko])?.length ?? 0 : 0), 0) : 0;
  return html`<details class="panel fold enemy-details" data-details ${state.detailsOpen ? raw('open') : ''}><summary><h2>${L('상세 정보', 'Details')}</h2><span class="count">${lines}</span></summary>
    <div class="enemy-lore">${blocks}</div></details>`;
}

function renderExtraPanels(enemy) {
  const box = $('#enemy-extra-panels', root);
  if (!box) return;
  if (extraMod) {
    render(box, html`${extraMod.partInfo(enemy, state.partsOpen)}${extraMod.attacks(enemy, state.attacksOpen)}`);
    return;
  }
  // Lightweight folded shells keep page height stable (no CLS) while enemy-extra.js loads.
  render(box, html`<details class="panel fold enemy-details enemy-attacks enemy-parts" data-parts ${state.partsOpen ? raw('open') : ''}><summary><h2>${L('부위 정보', 'Part info')}</h2><span class="count">…</span></summary><p class="faint" style="padding:12px 16px">${L('불러오는 중…', 'Loading…')}</p></details>
    <details class="panel fold enemy-details enemy-attacks" data-attacks ${state.attacksOpen ? raw('open') : ''}><summary><h2>${L('공격 패턴', 'Attacks')}</h2><span class="count">…</span></summary><p class="faint" style="padding:12px 16px">${L('불러오는 중…', 'Loading…')}</p></details>`);
  const gen = ++extraGen;
  loadExtra().then(mod => {
    if (gen !== extraGen || ctx.route.view !== 'enemy' || state.enemy !== enemy.id) return;
    render(box, html`${mod.partInfo(enemy, state.partsOpen)}${mod.attacks(enemy, state.attacksOpen)}`);
  }).catch(error => {
    if (gen !== extraGen || ctx.route.view !== 'enemy' || state.enemy !== enemy.id) return;
    console.error(error);
    render(box, reloadPrompt(L('부위 정보와 공격 패턴을 불러오지 못했습니다.', 'Part info and attacks could not be loaded.')));
  });
}

function hero(enemy) {
  const m = enemy.main;
  const info = enemyPages[enemy.id];
  const sub = info?.subfaction && factionGuides.find(guide => guide.id === info.subfaction), game = enemyGameStats[enemy.id];
  const vitals = [
    // Main health, and the highest armor of the main body, its parts and its shield (user requests 2026-12-14, 12-15: the
    // Heavy Devastator's shield is not one of its parts). Ignition and stun
    // thresholds stay in the data only (user request 2026-12-03), and a value not verified is left out rather than
    // shown as such.
    [L('체력', 'Health'), num(m.hp)], [ARMOR_NOTES[enemy.id] ? tipLabel(L('장갑', 'Armor'), ARMOR_NOTES[enemy.id]) : L('장갑', 'Armor'), num(Math.max(m.armor, ...enemy.parts.map(part => part.armor), enemy.shield?.armor ?? 0))],
    [L('내구도', 'Durability'), pct(m.durability)], [L('폭발 저항', 'Explosive resistance'), pct(m.exdr)],
    ...(m.constitution ? [[L('출혈 체력', 'Bleed-out health'), num(m.constitution)]] : []),
    // Fire resistance: the wiki infobox, or a game measurement where it has none (scripts/enemy-fire-measured.mjs).
    // Arc resistance only where the wiki infobox gives arc_mult (the Fleshmob, user request 2026-11-26).
    ...(info?.fireMult != null ? [[L('화염 저항', 'Fire resistance'), fireText(info.fireMult)]] : []), ...(info?.arcMult != null ? [[L('아크 저항', 'Arc resistance'), fireText(info.arcMult)]] : []), ...(info?.staggerReq != null ? [[L('경직치', 'Stagger threshold'), num(info.staggerReq)]] : []),
    ...(game?.speed ? [[L('이동 속도', 'Speed'), speedText(game.speed)]] : []),
    ...(game?.sight ? [[L('시야', 'Sight'), L(`${num(game.sight)}m`, `${num(game.sight)} m`)]] : []),
    // Enemies that can call reinforcements (wiki Behavior): worth killing first.
    ...(info?.reinforcements ? [[L('증원 호출', 'Calls reinforcements'), REINFORCEMENTS[info.reinforcements]]] : []),
  ];
  // A small button at the panel's top left opens the enemy's 2D renders large in the side sheet (user request 2026-12-03).
  const zoom = pickerEnemyImages[enemy.id]?.gallery ? html`<button class="icon-button hero-zoom" type="button" data-render-gallery aria-label="${L('썸네일 이미지 크게 보기', 'View the picture large')}" title="${L('썸네일 이미지 크게 보기', 'View the picture large')}">${icon('expand', 16)}</button>` : '';
  return html`<section class="panel enemy-hero" data-faction="${enemy.faction}">
    ${zoom}${portrait(enemy, '', true)}
    <div><span class="faction-tag">${factionIcon(FACTION_IDS[enemy.faction])}${enemy.faction}${sub ? html` · ${factionIcon(sub.id, sub.side)}${sub.name}` : ''}</span>${sizeTag(enemy)}<h1>${enemy.name}</h1>
      <div class="vitals">${vitals.map(([label, value]) => html`<span>${label}<b>${value}</b></span>`)}</div>
      <p class="note">${enemy.note}</p>
      <p class="sources">${external(enemy.source, L('위키 항목', 'Wiki page'))}</p>
    </div>
  </section>
  ${enemy.shield ? html`<label class="toggle" style="margin-top:12px"><input type="checkbox" data-shield ${state.shield ? raw('checked') : ''}>
    <div><b>${icon('shield', 16)} ${enemy.shield.label || (enemy.shield.kind === 'energy' ? L('보호막을 제거한 상태로 계산', 'Calculate with the shield down') : L('방패를 피해 부위에 닿는 상태로 계산', 'Calculate hits that get past the shield'))}</b>
    <span>${enemy.shield.kind === 'energy' ? L('보호막', 'Shield') : L('방패', 'Shield')} ${enemy.shield.infiniteHealth ? L('파괴 불가', 'indestructible') : L(`체력 ${num(enemy.shield.hp)}`, `health ${num(enemy.shield.hp)}`)}${Number.isFinite(enemy.shield.armor) ? L(` · 장갑 ${enemy.shield.armor}`, ` · armor ${enemy.shield.armor}`) : ''}.${enemy.shield.note ? ` ${T(enemy.shield.note)}` : ''}</span></div></label>` : ''}`;
}

// The quickest kill that needs a prerequisite first (e.g. the Impaler's face
// exposed). It never counts as the verified route, but players should see it.
const conditionalBest = entry => (entry.rows || []).filter(row => row.conditional && FATAL.includes(row.outcome) && row.hits != null)
  .sort((a, b) => a.hits - b.hits)[0] || null;
const conditionalText = (row, mode) => L(`${row.target.prerequisite}: ${row.target.name} ${num(row.hits)}${unitOf(mode, row.hits).unit}`,
  `${T(row.target.prerequisite)}: ${T(row.target.name)} ${num(row.hits)}${unitOf(mode, row.hits).unit}`);

// How many heat sinks or fuel canisters a held stream's time takes, stream held throughout.
function capacityText({ kind, seconds }, time) {
  const count = Math.max(1, Math.ceil(time / seconds - 1e-9));
  if (kind === 'heat') return count === 1 ? L('방열판 1개 이내', 'Within one heat sink') : L(`방열판 ${count}개`, `${count} heat sinks`);
  return count === 1 ? L('연료 1통 이내', 'Within one fuel canister') : L(`연료 ${count}통`, `${count} fuel canisters`);
}
function rankRow(entry, selected, large = false, noFatal = false) {
  const { weapon, status } = entry;
  const single = large && oneShot(entry);
  const unit = unitOf(entry.mode, entry.best?.hits).unit;
  const multi = entry.profile?.modes.length > 1;
  const conditional = conditionalBest(entry);
  let part = '', hits = html`<span class="hits dim">—</span>`, tag = '';
  if (status === 'route') {
    const tactic = tacticOf(entry.reference, entry.best);
    const outcome = tactic ? outcomeOf({ outcome: tactic.outcome, target: {} }) : outcomeOf(entry.best);
    const aside = tactic ? L(`전술 · 한 부위만 따지면 ${entry.best.target.name} ${num(entry.best.hits)}${unit}`, `Tactic · one part alone: ${T(entry.best.target.name)} ${num(entry.best.hits)}${unit}`)
      : entry.reference ? L(`전술: ${entry.reference.target} ${entry.reference.hits}${unit}`, `Tactic: ${T(entry.reference.target)} ${entry.reference.hits}${unitOf(entry.mode, entry.reference.hits).unit}`)
      : entry.best.accumulated ? L('누적 처치 · 덩어리를 차례로 터뜨림', 'Cumulative kill · pop the lumps in turn')
      : entry.best.blastRoute ? L('폭발이 주변 부위에도 닿는 것까지 합산', 'Counts the parts around it the blast also hits')
      : entry.best.keptOn ? L('부서진 뒤에도 같은 자리를 계속 맞힘', 'Keep shooting the same spot after it breaks')
      : conditional && conditional.hits < entry.best.hits ? conditionalText(conditional, entry.mode)
      : entry.mode?.stream?.capacity ? capacityText(entry.mode.stream.capacity, entry.best.fireSeconds ?? entry.best.seconds ?? entry.best.hits)
      : entry.defaulted ? defaultLabel(entry.mode) : assumptionTag(entry.mode);
    const under = [aside, lobText(entry.reach ?? { ok: true })].filter(Boolean).join(' · ');
    part = html`<span>${tactic ? tactic.target : entry.best.target.name}</span>${under ? html`<small>${under}</small>` : ''}`;
    // A fire grenade or napalm whose blast kills on its own (best.blastKill) counts one grenade or shot, not '0 s'.
    hits = tactic ? html`<span class="hits">${num(tactic.hits)}<small>${unitOf(entry.mode, tactic.hits).unit}</small></span>` : entry.best.blastKill ? html`<span class="hits">1<small>${L(entry.mode?.stream?.countUnit ?? '개', entry.mode?.stream?.countUnit === '발' ? ' shot' : ' grenade')}</small></span>` : html`<span class="hits">${num(entry.best.hits)}<small>${unit}${entry.best.lowerBound ? '+' : ''}</small></span>`;
    tag = badge(outcome.label, outcome.tone);
  } else if (status === 'assume') {
    part = html`<span class="faint">${L('명중 수 가정 필요', 'Pick a hit assumption')}</span>`; tag = badge(L('가정 선택', 'Assumption'), 'unknown');
  } else if (status === 'far') {
    part = html`<span class="faint">${reachText(entry.reach)}</span>`; tag = badge(L('적중 불가', 'Out of reach'), 'blocked');
  } else if (status === 'none' && conditional) {
    part = html`<span>${conditional.target.name}</span><small>${L(`${conditional.target.prerequisite}에만`, `Only ${T(conditional.target.prerequisite).replace(/^./, c => c.toLowerCase())}`)}</small>`;
    hits = html`<span class="hits">${num(conditional.hits)}<small>${unitOf(entry.mode, conditional.hits).unit}</small></span>`;
    tag = badge(L('선행 조건', 'Prerequisite'), 'conditional');
  } else if (status === 'none') {
    const blocked = entry.rows.every(row => ['blocked', 'shield'].includes(row.outcome) || row.hits != null);
    const pierces = entry.rows.some(row => row.hits != null);
    if (noFatal && pierces) { part = html`<span class="faint">${L('치명 부위 없음 · 여러 부위에 피해를 쌓아야 함', 'No fatal part · damage has to build up over several parts')}</span>`; tag = badge(L('누적 필요', 'Cumulative'), 'conditional'); }
    else {
      // Why there is no route (user request 2026-11-30): the quickest part it can break, or that it gets through no armor.
      const breaks = entry.rows.filter(row => row.hits != null).sort((x, y) => x.hits - y.hits);
      const why = !blocked ? (entry.rows.some(row => row.reason === 'fire-mult-missing') ? L('이 적의 화염 피해 배율 미확인', 'Fire multiplier unverified for this enemy') : L('일부 부위 자료 미확인', 'Some part data unverified'))
        : breaks.length ? L(`부술 수 있는 부위만 있음 · ${breaks[0].target.name} ${num(breaks[0].hits)}${unitOf(entry.mode, breaks[0].hits).unit}에 파괴`, `It only breaks parts · ${T(breaks[0].target.name)} in ${num(breaks[0].hits)}${unitOf(entry.mode, breaks[0].hits).unit}`)
        : L('모든 부위의 장갑을 뚫지 못함', 'It gets through no part armor');
      part = html`<span class="faint">${why}</span>`; tag = badge(blocked ? L('처치 경로 없음', 'No kill route') : L('계산 보류', 'Not calculated'), blocked ? 'blocked' : 'unknown');
    }
  } else {
    // The weapon's own reason under the label (gear that deals no damage, guided fire not counted...).
    part = html`<span class="faint">${L('정밀 계산 미지원', 'Not supported yet')}</span>${entry.reason ? html`<small>${T(entry.reason)}</small>` : ''}`; tag = badge(L('미지원', 'Unsupported'), 'unknown');
  }
  if (single) hits = html`<span class="hits one-shot-hits" title="${L('한 발 처치', 'One-shot kill')}">1<small>${unitOf(entry.mode, 1).unit}</small></span>`;
  return html`<button class="rank-row ${single ? 'one-shot' : ''}" type="button" data-weapon="${weapon.id}" data-mode="${entry.mode?.id || ''}" aria-current="${selected}" aria-expanded="${selected}">
    ${weaponIcon(weapon.id)}
    <span class="w"><b>${weapon.name}</b><small>${multi || entry.mode?.id !== 'standard' ? entry.mode?.name || '' : lang === 'en' && T(weapon.name).startsWith(weapon.code) ? '' : weapon.code || ''}</small></span>
    <span class="part">${part}</span>${hits}${tag}
  </button>`;
}

// The selected weapon's part-by-part calculation opens in a wide side sheet (showMatchupSheet).
function ranking(enemy, entries, selectedId) {
  const counted = entries.filter(entry => entry.status === 'route' || entry.status === 'assume');
  const main = counted.filter(entry => !(entry.status === 'route' && entry.mode?.stream));
  const streams = counted.filter(entry => !main.includes(entry));
  const far = entries.filter(entry => entry.status === 'far');
  const rest = entries.filter(entry => !counted.includes(entry) && !far.includes(entry));
  const large = isLargeEnemy(enemy);
  const noFatal = noFatalPart(enemy);
  const singles = large ? entries.filter(oneShot).length : 0;
  const row = entry => rankRow(entry, entry.weapon.id === selectedId, large, noFatal);
  return html`<div class="section-title" id="rank-title"><h2>${L('무기별 최소 횟수', 'Fewest shots by weapon')}</h2><p>${L(`${groupOf(state.group).name} ${entries.length}종 · 가장 빠른 확인된 경로 기준. 연사력·재장전·조준 난도는 반영하지 않습니다. 무기를 누르면 부위별 계산이 창으로 열립니다.`, `${entries.length} ${groupOf(state.group).name.toLowerCase()} weapons · ranked by their quickest verified route. Fire rate, reloads and aiming difficulty are not included. Tap a weapon to open its part-by-part calculation in a panel.`)}</p></div>
  ${large ? html`<div class="one-shot-note ${singles ? '' : 'none'}">${L(singles ? html`<b>${SIZE_NAMES[enemySize(enemy)]} 적</b> · ${groupOf(state.group).name} 중 <b>${singles}종</b>이 한 발에 처치합니다. 강조된 줄을 먼저 보세요.` : html`<b>${SIZE_NAMES[enemySize(enemy)]} 적</b> · ${groupOf(state.group).name} 중 한 발에 처치하는 무기가 없습니다. 여러 발이 필요하니 주의하세요.`,
    singles ? html`<b>${SIZE_NAMES[enemySize(enemy)]} enemy</b> · <b>${singles}</b> ${groupOf(state.group).name.toLowerCase()} ${singles === 1 ? 'weapon kills' : 'weapons kill'} it in one shot. Check the highlighted rows first.` : html`<b>${SIZE_NAMES[enemySize(enemy)]} enemy</b> · no ${groupOf(state.group).name.toLowerCase()} weapon kills it in one shot. Expect to need several.`)}</div>` : ''}
  <div class="rank-filters"><div class="segmented group-tabs" role="group" aria-label="${L('무기 분류', 'Weapon group')}">${GROUPS.map(group => html`<button type="button" data-group-pick="${group.id}" aria-pressed="${group.id === state.group}">${group.name} <span class="count">${weaponsOf[group.id].length}</span></button>`)}</div>
    <div class="segmented range-tabs" role="group" aria-label="${L('사격 거리', 'Shooting distance')}">${DISTANCES.map(d => html`<button type="button" data-distance="${d}" aria-pressed="${d === state.distance}">${d}m</button>`)}</div></div>
  ${state.distance && state.group === 'throwable' ? html`<p class="note">${L('투척 무기는 서서 높이 던졌을 때 닿는 거리로 판정합니다. 달리며 던지거나 투척 거리를 늘리는 방어구를 입으면 더 멀리 닿습니다.', 'Throwables are judged by how far they go when thrown high while standing. Throwing on the run, or wearing armor that adds throwing range, reaches farther.')}</p>` : ''}
  <div class="panel ranking">
    <div class="rank-head" aria-hidden="true"><span></span><span>${L('무기', 'Weapon')}</span><span>${L('노릴 부위', 'Aim for')}</span><span>${L('횟수', 'Shots')}</span><span>${L('결과', 'Result')}</span></div>
    ${main.map(row)}
    ${streams.length ? html`<div class="rank-sub">${L('광선·화염 무기 · 같은 부위에 계속 맞힐 때 걸리는 시간', 'Beams and flames · time held on the same part')}</div>${streams.map(row)}` : ''}
    ${far.length ? html`<details class="rank-more" ${far.some(entry => entry.weapon.id === selectedId) ? raw('open') : ''}><summary>${L(`${state.distance}m에서 적중 불가 ${far.length}종`, `${far.length} out of reach at ${state.distance} m`)}</summary>${far.map(row)}</details>` : ''}
    ${rest.length ? html`<details class="rank-more" ${rest.some(entry => entry.weapon.id === selectedId) ? raw('open') : ''}><summary>${L(`처치 경로가 없거나 계산하지 않은 무기 ${rest.length}종`, `${rest.length} weapons with no kill route or not calculated`)}</summary>${rest.map(row)}</details>` : ''}
  </div>`;
}

// --- Matchup detail -----------------------------------------------------------------------
const photoButton = (enemy, target) => extraMod ? extraMod.photoButton(enemy, target) : '';

function stageLines(row, enemy, mode) {
  const main = row.target.main || enemy.main;
  return row.stages.map((stage, index) => {
    const part = stage.part;
    const events = stage.events || [];
    const lines = events.map(event => {
      const d = event.damage;
      const who = event.name ? html`<b>${event.name}${event.times > 1 ? ` ×${event.times}` : ''}</b> ` : '';
      const blasts = d.blasts.map(blast => blast.excluded ? html`<br><span class="faint">${blast.name}: ${L('장치는 폭발 면역 → 0', 'device is immune to explosions → 0')}</span>`
        : html`<br><span>${blast.name}: AP ${num(blast.effectiveAp)} → ${blast.redirected ? L('본체', 'main') : L('부위', 'part')} ${L('장갑', 'armor')} ${num(blast.armor)}, ${L('폭발 저항', 'explosive resistance')} ${pct(blast.exdr)} → <code>${num(blast.redirected ? blast.toMain : blast.toPart)}</code>${blast.redirected ? L(' (본체로)', ' (to main)') : ''}</span>`);
      const ranged = !row.nearRow && rangeFor(event.attack) && d.direct > 0 ? html` <span class="faint">(${L(`${state.distance}m 거리 감쇠 반영`, `after ${state.distance} m falloff`)})</span>` : '';
      return html`<div>${who}${event.attack.extraDirect ? L('광선 + 직격', 'Beam + direct hit') : deliveryOf(event.attack).hit} <code>${num(d.direct)}</code>${event.attack.stream ? L('/초', '/s') : ''}${ranged} · ${L('부위 폭발', 'part explosion')} <code>${num(d.explosion)}</code>${d.mainExplosion ? html` · ${L('본체 폭발', 'main explosion')} <code>${num(d.mainExplosion)}</code>` : ''}${blasts}</div>`;
    });
    const transfer = part.partOnly ? L('독립 장치 — 본체 전달 없음', 'Separate device — nothing passes to main') : `${L('본체 전달', 'To main')} ${num(part.toMain)}%${part.overflowCap == null ? L(' · 상한 미확인', ' · cap unverified') : part.overflowCap ? L(` · 누적 상한 ${num(partPool(part) + (part.constitution || 0) + (part.transferExtraHealth || 0))}`, ` · total cap ${num(partPool(part) + (part.constitution || 0) + (part.transferExtraHealth || 0))}`) : L(' · 상한 없음', ' · no cap')}`;
    const contact = mode?.stream?.gas ? L('가스 중독 약', 'Poisoned about') : mode?.delivery === 'saw' ? L('톱날 접촉 약', 'Blade contact about') : mode?.stream?.fire ? L('불길 접촉 약', 'Flame contact about') : L('광선 접촉 약', 'Beam contact about');
    const burned = Number.isFinite(stage.burnTotal) && stage.burnTotal > 0 ? html` · ${mode?.stream?.gas ? L('가스 피해', 'gas damage') : L('화상', 'burning')} <code>${num(Math.round(stage.burnTotal))}</code>` : '';
    // A blast that kills on its own (row.blastKill) shows its damage, not a contact time of 0 s.
    const beam = row.blastKill ? html`<div>${L('부위 폭발', 'part explosion')} <code>${num(stage.damage.explosion)}</code>${stage.damage.mainExplosion ? html` · ${L('본체 폭발', 'main explosion')} <code>${num(stage.damage.mainExplosion)}</code>` : ''} · ${L('본체 전달', 'to main')} <code>${num(stage.mainTotal)}</code></div>`
      : Number.isFinite(stage.contactSeconds) ? html`<div>${contact} <code>${num(stage.contactSeconds)}${L('초', 's')}</code> · ${L('부위 누적', 'part total')} <code>${num(stage.partTotal)}</code> · ${L('본체 전달', 'to main')} <code>${num(stage.mainTotal)}</code>${burned}</div>` : '';
    const header = html`<b>${stageName(stage)}</b> — ${L('체력', 'health')} ${num(partPool(stage.part))}, ${L('장갑', 'armor')} ${num(stage.part.armor)}, ${L('내구도', 'durability')} ${pct(stage.part.durability)}${countsByStage(row) && !Number.isFinite(stage.contactSeconds) && stage.hits > 0 ? html` → <b>${num(stage.hits)}${unitOf(mode, stage.hits).unit}</b>` : ''}${stage.carried ? html`<div class="faint">${L(`장갑 부위를 파괴한 탄의 폭발이 ${num(stage.carried)} 피해를 먼저 줍니다.`, `The blast of the round that broke the armor deals ${num(stage.carried)} first.`)}</div>` : ''}`;
    return html`<li>${header}${lines}${beam}<div class="faint">${transfer}${index === 0 ? L(` · 본체 체력 ${num(main.hp)}`, ` · main health ${num(main.hp)}`) : ''}</div></li>`;
  });
}

// What a part can pass to main over its life (combat.js transferCap: health, bleed and extra health) where it has a
// cap; none where excess damage overflows (user request 2026-11-30).
const capText = part => (part.mainOnly ? L('본체 공유', 'Shares main') : part.overflowCap == null ? L('미확인', 'Unverified')
  : part.overflowCap ? num(partPool(part) + (part.constitution || 0) + (part.transferExtraHealth || 0)) : L('없음', 'None'));
// The count when each round goes through the part into the one behind it, where that takes fewer rounds (user request
// 2026-12-16: the Chargers' rear). The matchup's own count and order stay one part a hit.
function throughLine(row, enemy, mode) {
  const through = row.shieldShots ? null : passThroughShots(enemy.id, row.target.id, mode, state.distance, row.hits);
  if (!through) return '';
  const [first, ...behind] = through.names.map(name => T(name)), unit = unitOf(mode, through.hits).unit;
  return html`<p class="part-through">${tipLabel(L('뚫고 맞히면', 'Passing through'), L(`뒤에서 쏜 탄이 매번 ${first}를 뚫고 ${behind.join(', ')}까지 맞힐 때의 횟수입니다. 바로 뒤에서 ${first}를 맞힌 탄의 약 ${through.share}%가 이 길로 지나갑니다. 몸통 쪽을 향해 쏘세요. 맞은 적이 몸을 틀면 다음 탄이 등 장갑이나 다리에 막힐 수 있습니다.`,
    `The count when every round fired from behind goes through this part (${first}) and hits what is behind it too (${behind.join(', ')}). About ${through.share}% of the rounds that hit it from straight behind go this way. Shoot toward the torso. If the enemy turns after a hit, the next round can be stopped by its back armor or a leg.`))} <b>${num(through.hits)}${unit}</b></p>`;
}
function partCard(row, enemy, mode, isBest) {
  const target = row.target;
  const outcome = outcomeOf(row);
  const count = countText(row, mode);
  const notes = routeNotes(row, mode);
  const next = target.next;
  const stat = (label, value, nextValue) => html`<div><dt>${label}</dt><dd>${value}${nextValue != null && nextValue !== value ? html` <span class="faint">→ ${nextValue}</span>` : ''}</dd></div>`;
  return html`<article class="panel part-card" ${isBest ? raw('data-best') : ''}>
    <div class="part-top">
      <div><h3>${target.name} ${badge(outcome.label, outcome.tone)}${isBest ? badge(L('최단', 'Fastest'), 'accent') : ''}${row.conditional ? badge(L('선행 조건', 'Prerequisite'), 'conditional') : ''}</h3>
        <div class="part-count ${count ? '' : 'none'}">${count && row.blastKill ? html`<b>1</b><span>${L(mode?.stream?.countUnit ?? '개', mode?.stream?.countUnit === '발' ? ' shot' : ' grenade')}</span>` : count ? html`<b>${num(row.hits)}${row.lowerBound ? L('', '+') : ''}</b><span>${unitOf(mode, row.hits).unit}${row.lowerBound ? L(' 이상 · 재생 제외', ' · regen not included') : ''}${target.prerequisite ? L(` · ${target.prerequisite} 후`, ` · after: ${T(target.prerequisite)}`) : ''}</span>` : html`<b>${row.outcome === 'blocked' ? L('관통 불가', 'No penetration') : row.outcome === 'shield' ? L('보호막부터', 'Shield first') : L('계산 보류', 'Not calculated')}</b>`}</div></div>
      ${photoButton(enemy, target)}
    </div>
    ${throughLine(row, enemy, mode)}
    <dl class="part-stats">
      ${stat(L('체력', 'Health'), target.hp == null ? L('미확인', 'Unverified') : num(partPool(target)) + (target.mainOnly ? L(' (본체)', ' (main)') : ''), next ? num(partPool(next)) : null)}
      ${stat(L('장갑', 'Armor'), num(target.armor), next ? num(next.armor) : null)}
      ${stat(L('내구도', 'Durability'), pct(target.durability), next ? pct(next.durability) : null)}
      ${stat(L('폭발 저항', 'Explosive resistance'), pct(target.exdr))}
      ${stat(L('본체 전달', 'To main'), target.toMain == null ? L('미확인', 'Unverified') : pct(target.toMain), next?.toMain != null ? pct(next.toMain) : null)}
      ${stat(L('전달 상한', 'Transfer cap'), capText(target), next ? capText(next) : null)}
    </dl>
    <div class="aim">${aimText(row, mode).map((line, index) => html`<p>${index === 0 ? '' : '· '}${line}</p>`)}</div>
    ${notes.length ? html`<ul class="notes">${notes.map(note => html`<li>${note}</li>`)}</ul>` : ''}
    ${row.stages.length ? html`<details class="disclosure"><summary>${row.blastKill ? L(`1${mode?.stream?.countUnit ?? '개'} 피해 계산 과정`, `Damage math for ${mode?.stream?.countUnit === '발' ? '1 shot' : '1 grenade'}`) : L(`${unitOf(mode).one} 피해 계산 과정`, `Damage math for ${unitOf(mode).one}`)}</summary><div class="calc"><ol>${stageLines(row, enemy, mode)}</ol></div></details>` : ''}
  </article>`;
}

function wikiReferenceBlock(reference, unit) {
  if (!reference) return '';
  const x = reference.explanation;
  return html`<div class="callout info wiki-ref"><h3>${L(`전술: ${reference.target} 명중 시 ${num(reference.hits)}${unit} ${outcomeOf({ outcome: reference.outcome, target: {} }).label}`, `Tactic: ${num(reference.hits)}${unit} on ${T(reference.target)} · ${outcomeOf({ outcome: reference.outcome, target: {} }).label}`)}</h3>
    <p>${reference.note}</p>
    ${x ? html`<details class="disclosure" style="margin-top:8px"><summary>${L('왜 가능한가 — 여러 부위 동시 피격 가정', 'Why it works — assumes several parts are hit at once')}</summary><div>
      <p>${x.intro}</p><ul class="notes">${x.attacks.map(item => html`<li>${item}</li>`)}</ul>
      <table><thead><tr><th>${L('피격 부위', 'Part hit')}</th><th>${L('전달 계산', 'Transfer')}</th><th>${L('본체 피해', 'Main damage')}</th></tr></thead><tbody>${x.rows.map(item => html`<tr><td>${item.part}</td><td>${item.formula}</td><td>${num(item.mainDamage)}</td></tr>`)}</tbody>
      <tfoot><tr><th colspan="2">${L('가정 합계', 'Assumed total')}</th><td>${num(x.total)}</td></tr></tfoot></table>
      <ul class="notes">${x.notes.map(item => html`<li>${item}</li>`)}</ul>
      <p class="sources">${x.sources.map(source => external(source.url, source.label))}</p></div></details>` : ''}
    <p class="sources" style="margin-top:6px">${external(reference.source, L('위키 전술 설명', 'Wiki tactic'))}</p>
  </div>`;
}

function hitRateControls(mode, c) {
  const kind = hitKind(c);
  const count = Number(effectiveAssume(mode).hitCount);
  // Keep the percentage the player picked; several steps can round to one count.
  const pct = state.assume.pct != null && hitCount(c, state.assume.pct) === count ? state.assume.pct : hitPct(c, count);
  const low = c.min === 0 ? 0 : 10;
  // Pellets and arcs: the label already gives the count, and the summary's exact share (6 of 11 = 55%) read as out
  // of step with the slider's 50%. Bomblets and fragments keep it for what else hits (main projectile, impacts).
  const summary = ['pellets', 'arcs'].includes(c.kind) ? '' : html` ${assumptionSummary(withHitAssumption(mode, effectiveAssume(mode)))}`;
  return html`<div class="assumptions pellet-range">
    <label for="hit-pct">${L('명중률', 'Hit rate')} <b data-pct-label>${pct}%</b> <span class="faint" data-pct-count>${countLine(c, count)}</span></label>
    <input id="hit-pct" type="range" min="${low}" max="100" step="10" value="${pct}" data-assume-pct data-kind="${c.kind}" data-min="${c.min}" data-max="${c.max}" aria-valuetext="${L(`${pct}%, ${kind.noun} ${count}${kind.unit}`, `${pct}%, ${count} ${kind.noun}`)}">
    <div class="range-scale" aria-hidden="true">${[low, 50, 100].map(value => html`<span style="--at:${(value - low) / (100 - low)}">${value}%</span>`)}</div>
    ${c.kind === 'bomblets' ? html`<div class="bomblet-extra"><label>${L('주탄', 'Main projectile')}
      <select class="select" data-assume="primaryHit">${PRIMARY_HITS.map(([value, name]) => html`<option value="${value}" ${(state.assume.primaryHit ?? mode.hitCondition.defaultPrimaryHit ?? 'blast') === value ? raw('selected') : ''}>${name}</option>`)}</select></label>
      <label class="check"><input type="checkbox" data-assume="bombletDirect" ${(state.assume.bombletDirect ?? mode.hitCondition.defaultBombletDirect ?? false) ? raw('checked') : ''} ${count > 0 ? '' : raw('disabled')}> ${L('자탄 직격도 포함', 'Include bomblet impacts')}</label></div>` : ''}
    <p>${kind.why}${summary}</p>
  </div>`;
}

function assumptionControls(mode) {
  const c = mode.hitCondition;
  if (!c) return '';
  if (HIT_KINDS[c.kind]) return hitRateControls(mode, c);
  const unit = L(c.kind === 'arcs' ? '회' : '개', '');
  const label = L({ arcs: '한 발당 이 부위 아크 명중 수', bomblets: '한 발당 이 부위 자탄 명중 수', pellets: '한 발당 이 부위 펠릿 명중 수', shrapnel: '폭발 1회당 이 부위 파편 명중 수' }[c.kind] || '이 부위 명중 수',
    { arcs: 'Arcs per shot hitting this part', bomblets: 'Bomblets per shot hitting this part', pellets: 'Pellets per shot hitting this part', shrapnel: 'Fragments per explosion hitting this part' }[c.kind] || 'Hits on this part');
  const options = Array.from({ length: c.max - c.min + 1 }, (_, i) => c.min + i);
  return html`<div class="assumptions">
    <label>${label}
      <select class="select" data-assume="hitCount"><option value="">${L('선택하세요', 'Choose')}</option>${options.map(n => html`<option value="${n}" ${String(n) === String(effectiveAssume(mode).hitCount) ? raw('selected') : ''}>${n}${unit}</option>`)}</select></label>
    ${c.kind === 'bomblets' ? html`<label>${L('주탄', 'Main projectile')}
      <select class="select" data-assume="primaryHit">${PRIMARY_HITS.map(([value, name]) => html`<option value="${value}" ${state.assume.primaryHit === value ? raw('selected') : ''}>${name}</option>`)}</select></label>
      <label class="check"><input type="checkbox" data-assume="bombletDirect" ${state.assume.bombletDirect ? raw('checked') : ''} ${Number(state.assume.hitCount) > 0 ? '' : raw('disabled')}> ${L('자탄 직격도 포함', 'Include bomblet impacts')}</label>` : ''}
    <p>${L('실제 명중 수는 확인된 자료가 없어 직접 고르는 가정입니다.', 'There is no verified data on the real number of hits, so this is your own assumption.')}${c.default != null && state.assume.hitCount === '' ? L(` 고르기 전에는 ${c.default}${unit}로 계산합니다.`, ` Until you choose, ${c.default} is used.`) : ''} ${assumptionSummary(withHitAssumption(mode, effectiveAssume(mode)))}</p>
  </div>`;
}

function verdict(enemy, weapon, mode, matchup, reference) {
  const unitFor = count => unitOf(mode, count).unit;
  const label = html`<span class="label">${enemy.name} × ${weapon.name}${mode ? html` · ${modeName(weapon, mode)}` : ''}</span>`;
  if (!mode || mode.unsupported) {
    return html`<div class="verdict">${label}<h3>${L(`이 ${mode ? '모드' : '무기'}는 정밀 계산을 지원하지 않습니다`, `This ${mode ? 'mode' : 'weapon'} is not supported by the calculator`)}</h3><p>${mode?.unsupported || unsupportedOf(weapon.id) || L('이 무기의 부위별 피해 조건을 아직 검증하지 않았습니다.', 'Its per-part damage has not been verified yet.')} ${mode?.noLock ? '' : L('처치할 수 없다는 뜻은 아닙니다.', 'That does not mean it cannot kill.')}</p></div>`;
  }
  if (mode.hitCondition && !mode.assumption) return html`<div class="verdict">${label}<h3>${L('명중 수 가정을 먼저 고르세요', 'Pick a hit assumption first')}</h3><p>${assumptionText(mode)}</p></div>`;
  const best = matchup.best;
  const tactic = tacticOf(reference, best);
  if (tactic) {
    const outcome = outcomeOf({ outcome: tactic.outcome, target: {} });
    return html`<div class="verdict" data-tone="${outcome.tone}">${label}
      <h3><span class="big">${num(tactic.hits)}${unitFor(tactic.hits)}</span> · ${tactic.target} · ${outcome.label}</h3>
      <p>${L(`아래 전술 기준입니다. 한 부위만 따지면 ${best.target.name} ${num(best.hits)}${unitFor(best.hits)} ${outcomeOf(best).label}입니다.`, `By the tactic below. One part alone: ${T(best.target.name)}, ${num(best.hits)}${unitFor(best.hits)}, ${T(outcomeOf(best).label)}.`)}</p>
    </div>`;
  }
  if (best) {
    const outcome = outcomeOf(best);
    return html`<div class="verdict" data-tone="${outcome.tone}">${label}
      <h3><span class="big">${best.blastKill ? L(`1${mode?.stream?.countUnit ?? '개'}`, mode?.stream?.countUnit === '발' ? '1 shot' : '1 grenade') : html`${num(best.hits)}${L('', best.lowerBound ? '+' : '')}${unitFor(best.hits)}`}</span>${best.lowerBound ? L(' 이상', '') : ''} · ${best.target.name} · ${outcome.label}</h3>
      <p>${countsByStage(best) ? best.stages.map(stage => stageCount(stage, mode)).join(' → ') + ' · ' : best.stages.length > 1 ? L('폭발이 주변 부위에도 닿는 것까지 합산', 'Counts the parts around it the blast also hits') + ' · ' : ''}${best.target.tip}</p>
      ${best.lowerBound ? html`<p>${best.notes[0]}</p>` : ''}
    </div>`;
  }
  const allShield = matchup.rows.every(row => row.outcome === 'shield');
  if (allShield) return html`<div class="verdict">${label}<h3>${L('보호막(방패)을 먼저 처리해야 합니다', 'Deal with the shield first')}</h3><p>${enemy.shield.note ? `${T(enemy.shield.note)} ` : ''}${L('위의 체크를 켜면 제거한 뒤의 횟수를 보여 줍니다.', 'Tick the box above to see the count once it is out of the way.')}</p></div>`;
  const pending = matchup.rows.some(row => row.outcome === 'unknown');
  const acc = !pending && noFatalPart(enemy) ? solveAccumulation(enemy, mode, { shieldCleared: state.shield, distance: rangeFor(mode) }) : null;
  if (acc) {
    return html`<div class="verdict" data-tone="kill">${label}
      <h3><span class="big">${num(acc.hits)}${unitFor(acc.hits)}</span> · ${L('누적 처치', 'Cumulative kill')}</h3>
      <p>${L(`치명 부위가 없어 여러 부위에 피해를 쌓아 본체 체력 ${num(enemy.main.hp)}을 깎는 경로입니다. 부위를 하나씩 부수며 이 순서로 맞히세요.`, `With no fatal part, damage has to build up over several parts to wear down its ${num(enemy.main.hp)} main health. Break the parts one at a time in this order.`)}</p>
      ${acc.nearRow ? html`<p>${acc.notes.at(-1)}</p>` : ''}
      <ol class="acc-steps">${acc.steps.map(step => html`<li><b>${L(`${stepName(step)} ${step.instances}개`, `${stepName(step)} ×${step.instances}`)}</b> · ${L(`하나당 ${num(step.hitsPerInstance)}${unitFor(step.hitsPerInstance)}`, `${num(step.hitsPerInstance)}${unitFor(step.hitsPerInstance)} each`)} → ${num(step.hits)}${unitFor(step.hits)} <span class="faint">(${L('본체', 'main')} ${num(step.mainDamage)})</span></li>`)}</ol>
      <p class="faint">${L('폭발이 여러 부위에 동시에 닿는 피해는 빼고 계산한 보수적인 값입니다. 실제로는 더 적게 들 수 있습니다.', 'A conservative value that leaves out explosions hitting several parts at once. In practice it can take fewer.')}</p></div>`;
  }
  if (!pending && noFatalPart(enemy) && matchup.rows.some(row => row.hits != null)) {
    return html`<div class="verdict">${label}<h3>${L('치명 부위가 없어 여러 부위에 피해를 쌓아야 합니다', 'No fatal part: damage has to build up over several parts')}</h3>
      <p>${L(`${josa(enemy.name, ['은', '는'])} 한 부위를 부숴도 죽지 않고, 여러 부위를 통해 본체 체력 ${num(enemy.main.hp)}을 모두 깎아야 처치됩니다. 한 부위만 계속 맞히는 계산으로는 경로가 나오지 않을 뿐, 처치할 수 없다는 뜻은 아닙니다. 아래에서 부위별 파괴 횟수와 본체 전달 비율을 확인하세요.`, `The ${T(enemy.name)} does not die from breaking one part; its ${num(enemy.main.hp)} main health has to be worn down through several parts. Hitting a single part just gives no route here — it does not mean it cannot be killed. Check the break counts and % to main for each part below.`)}</p></div>`;
  }
  return html`<div class="verdict">${label}<h3>${pending ? L('일부 부위는 자료가 없어 계산을 보류했습니다', 'Some parts lack data, so they were not calculated') : reference ? L('단일 부위로는 처치 경로가 없습니다', 'No kill route through a single part') : L('확인된 부위에서 바로 처치하는 경로가 없습니다', 'No direct kill route through a verified part')}</h3>
    <p>${matchup.rows.some(row => row.conditional && row.outcome === 'kill') ? L('아래에서 선행 조건이 붙은 경로를 확인하세요.', 'See the routes with prerequisites below.') : L('아래에서 관통 가능한 부위와 부위 파괴 결과를 확인하세요.', 'See which parts it can penetrate and break below.')} ${L('이 결과만으로 처치 불가능하다고 단정하지는 않습니다.', 'This alone does not mean it cannot be killed.')}</p></div>`;
}

// A mode tab as the weapon's own detail names it, with its weapon wheel icon (user request 2026-12-07): a stratagem's
// variant or firing mode of the same id ('APHET', '대공포탄'), else the calculation's own name (the W.A.S.P.'s hit
// assumptions, the Meltagun's ranges).
function modeName(weapon, mode) {
  const item = stratagemById.get(weapon.id), same = [...(item?.variants ?? []), ...(item?.firingModes ?? [])].find(v => v.id === mode.id);
  return same ? same.tab || same.name : mode.name;
}
const modeLabel = (weapon, mode) => html`${modeIcon(`${stratagemById.has(weapon.id) ? 'arsenal' : 'gear'}/${weapon.id}`, mode.id)}${modeName(weapon, mode)}`;

// The weapon and mode a matchup sheet shows: an explicit mode wins; otherwise the weapon's best-ranked mode.
function sheetPick(entries) {
  const weapon = weaponById.get(state.weapon) || entries[0].weapon, profile = profileOf(weapon.id);
  return { weapon, profile, rawMode: profile?.modes.find(mode => mode.id === state.mode) || entries.find(entry => entry.weapon.id === weapon.id)?.mode || profile?.modes[0] };
}
// The sheet's distance buttons change no count for a mode that loses no damage with range, is in reach with a level
// muzzle at every distance and has no pass-through line here that distance changes, nor for a weapon that is not
// calculated: greyed out there. Only the simulation's way in of a round in flight would follow them, and that was not
// worth live buttons (user decision 2026-12-22).
const distanceIdle = (enemy, weapon, mode) => !(mode && fallsWithRange(mode) && hitsDirect(mode))
  && DISTANCES.every(d => { const reach = reachAt(weapon.id, mode, d); return reach.ok && !lobText(reach); })
  && !(mode && !mode.unsupported && passesThrough(mode) && solveMatchup(enemy, mode, { shieldCleared: state.shield, distance: rangeFor(mode), ...fireOptions(enemy) }).rows
    .some(row => !row.shieldShots && new Set(DISTANCES.map(d => JSON.stringify(passThroughShots(enemy.id, row.target.id, mode, d, row.hits)))).size > 1));

function matchupSection(enemy, entries) {
  const { weapon, profile, rawMode } = sheetPick(entries);
  const group = groupOf(weapon.group);
  const assumed = withHitAssumption(rawMode, effectiveAssume(rawMode));
  // A guided weapon that cannot lock on to this enemy is shown as not calculated, like an unsupported mode.
  const mode = spearCannotLock(enemy, assumed) ? { ...assumed, unsupported: NO_LOCK, noLock: true } : assumed;
  const matchup = solveMatchup(enemy, mode, { shieldCleared: state.shield, distance: rangeFor(mode), ...fireOptions(enemy) });
  const reference = wikiReference(enemy, weapon.id, mode);
  const stats = attackStats(mode, { distance: rangeFor(mode) });
  const falls = fallsWithRange(mode) && hitsDirect(mode);
  const rangeNote = !falls ? (state.distance && mode && !mode.unsupported ? L('이 모드는 사격 거리로 피해가 줄지 않습니다(항력이 없는 탄, 로켓 추진탄, 폭발, 광선 등).', 'This mode does not lose damage with shooting distance (no-drag or rocket-propelled rounds, explosions, beams and the like).') : '')
    : state.distance ? L(`${state.distance}m에서 탄 피해가 ${Math.round(falloffAt(ballisticsOf(mode), state.distance) * 100)}%로 줄어든 값으로 계산했습니다. 폭발 피해는 거리로 줄지 않습니다.`, `Counted with shot damage down to ${Math.round(falloffAt(ballisticsOf(mode), state.distance) * 100)}% at ${state.distance} m. Explosion damage does not fall off with range.`)
    : L(`가까운 거리(0m) 기준입니다. 위에서 사격 거리를 고르면 거리에 따라 줄어든 피해로 다시 계산합니다(100m에서 탄 피해 ${Math.round(falloffAt(ballisticsOf(mode), 100) * 100)}%).`, `Counted at close range (0 m). Pick a shooting distance above to recount with the damage left at that range (${Math.round(falloffAt(ballisticsOf(mode), 100) * 100)}% shot damage at 100 m).`);
  // The calculation's assumption joins the notes (user request 2026-11-30: not beside the section title).
  const reach = reachAt(weapon.id, mode, state.distance), lob = lobText(reach);
  const lobNote = lob ? L(`${state.distance}m까지 탄이 떨어지는 만큼 총구를 약 ${Math.round(reach.angle)}° 들어야 하고, 맞을 때까지 약 ${num(Math.round(reach.time * 10) / 10)}초 걸립니다.`, `To reach ${state.distance} m the muzzle has to be raised about ${Math.round(reach.angle)}° for the drop, and the shot takes about ${num(Math.round(reach.time * 10) / 10)} s to land.`) : '';
  const notes = [mode ? assumptionText(mode) : '', reach.ok ? rangeNote : '', lobNote, mode?.note, profile?.note].filter(Boolean);
  return html`<section class="matchup" id="matchup">
    <div class="section-title" style="margin-bottom:0"><h2>${L('부위별 계산', 'Part by part')}</h2></div>
    <div class="panel" style="padding:16px;display:grid;gap:12px">
      <div class="matchup-head">${weaponIcon(weapon.id, 44)}<div><h2>${weapon.name}</h2><a class="ext" href="${group.link(weapon.id)}">${group.linkLabel}</a></div>
        ${compareToggle(weapon, rawMode)}
        ${profile?.modes.length > 1 ? html`<div class="segmented" role="group" aria-label="${profile.modesAre === 'magazine' ? L('탄창 부착물', 'Magazine attachment') : profile.modes.some(item => item.beam) ? L('거리', 'Range') : L('발사 모드', 'Firing mode')}">${profile.modes.map(item => html`<button type="button" data-mode-pick="${item.id}" aria-pressed="${item.id === rawMode?.id}">${modeLabel(weapon, item)}</button>`)}</div>` : ''}</div>
      ${stats.length ? html`<div class="stat-chips">${stats.map(stat => html`<div class="stat-chip"><span>${stat.icon ? html`<span class="ico-${stat.icon}" aria-hidden="true"></span>` : ''}${stat.label}</span><b>${stat.value}</b>${stat.note ? html`<small>${stat.note}</small>` : ''}</div>`)}</div>` : ''}
      ${notes.length ? html`<ul class="notes">${notes.map(note => html`<li>${note}</li>`)}</ul>` : ''}
    </div>
    ${mode ? assumptionControls(mode) : ''}
    ${reach.ok ? verdict(enemy, weapon, mode, matchup, reference) : html`<div class="verdict"><span class="label">${enemy.name} × ${weapon.name} · ${modeName(weapon, mode)}</span>
      <h3>${L(`${state.distance}m에서는 적중 불가`, `Out of reach at ${state.distance} m`)}</h3>
      <p>${reachText(reach)} · ${L('아래 횟수는 0m에서 맞혔을 때의 값입니다.', 'The counts below are for hits at 0 m.')}</p></div>`}
    ${wikiReferenceBlock(reference, unitOf(mode, reference?.hits).unit)}
    ${mode && !mode.unsupported ? html`<div class="parts">${matchup.rows.map(row => partCard(row, enemy, mode, row === matchup.best))}</div>` : ''}
    ${rangeTableBlock(enemy, mode, weapon.id)}
    ${blastSimBlock(enemy, weapon, mode)}
    <p class="sources">${profile?.extraSource ? external(profile.extraSource, L('광선 세부 수치', 'Beam details')) : ''} ${external(damageSource, L('피해 계산 규칙', 'Damage rules'))}</p>
  </section>`;
}

// --- Kill count by shooting distance (user request 2026-12-08): every metre from 0 to the farthest distance button,
// rows merged while the count and the part stay the same. Counted only while the panel is open (about 200 solves).
const RANGE_MAX = DISTANCES[DISTANCES.length - 1];
function killAt(enemy, mode, distance) {
  const matchup = solveMatchup(enemy, mode, { shieldCleared: state.shield, distance, ...fireOptions(enemy) });
  const best = matchup.best;
  if (best) return { hits: best.blastKill ? 1 : best.hits, lowerBound: best.lowerBound, part: best.target.name };
  if (noFatalPart(enemy) && !matchup.rows.some(row => row.outcome === 'unknown')) {
    const acc = solveAccumulation(enemy, mode, { shieldCleared: state.shield, distance });
    if (acc) return { hits: acc.hits, part: L('누적 처치', 'Cumulative kill') };
  }
  return null;
}
function rangeTableBlock(enemy, mode, weaponId) {
  if (!mode || mode.unsupported || (mode.hitCondition && !mode.assumption) || !(fallsWithRange(mode) && hitsDirect(mode))) return '';
  const rows = [];
  if (state.rangeTableOpen) {
    const farthest = farthestReach(weaponId, mode);
    for (let d = 0; d <= RANGE_MAX; d++) {
      const far = d > farthest, kill = far ? null : killAt(enemy, mode, d);
      const key = far ? 'far' : kill ? `${kill.hits}|${kill.lowerBound}|${kill.part}` : '';
      if (rows.length && rows[rows.length - 1].key === key) rows[rows.length - 1].to = d;
      else rows.push({ key, kill, far, from: d, to: d });
    }
  }
  const count = kill => { const unit = unitOf(mode, kill.hits).unit; return `${num(kill.hits)}${kill.lowerBound ? L('', '+') : ''}${unit}${kill.lowerBound ? L(' 이상', '') : ''}`; };
  return html`<details class="block disclosure" data-range-table ${state.rangeTableOpen ? raw('open') : ''}><summary><h3>${L('거리별 처치 횟수', 'Kill count by distance')}</h3></summary>
    ${rows.length ? html`<div class="compare-scroll" role="region" aria-label="${L('거리별 처치 횟수', 'Kill count by distance')}" tabindex="0"><table class="compare-table ballistic-table">
      <thead><tr><th scope="col">${L('사격 거리', 'Distance')}</th><th scope="col">${L('처치 횟수', 'To kill')}</th><th scope="col">${L('부위', 'Part')}</th></tr></thead>
      <tbody>${rows.map(row => html`<tr><th scope="row">${row.from === row.to ? `${row.from}m` : `${row.from}~${row.to}m`}</th><td>${row.kill ? count(row.kill) : row.far ? L('적중 불가', 'Out of reach') : L('경로 없음', 'No route')}</td><td>${row.kill?.part ?? ''}</td></tr>`)}</tbody>
    </table></div>` : ''}
  </details>`;
}

// --- Blast part simulation (ui/blast-sim.js, loaded when opened): one blast of this mode placed next to the enemy's
// part shapes from the game data sheets (user request 2026-11-30). Only for enemies with shapes, and modes that explode
// or fire a single round (user request 2026-12-01: a bullet's direct hit too; not beams and flame streams, counted in
// seconds, nor arcs, pellets and bomblets, counted by hit assumptions).
const blastIds = new Set(blastZoneIds);
const loadBlastSim = () => import('../blast-sim.js').catch(console.error);
function blastSimBlock(enemy, weapon, mode) {
  if (!mode || mode.unsupported || !blastIds.has(enemy.id)) return '';
  const blasts = explosionsOf(mode).filter(b => b.radius > 0 && b.durable > 0).map(b => ({ standard: b.standard, durable: b.durable, ap: b.ap, innerRadius: b.innerRadius ?? 0, radius: b.radius }));
  // The round's own hit too (user request 2026-11-30: the simulation counts the direct hit, renamed for it); not for a
  // mode counted by hit assumptions (pellets, bomblets).
  // With the enemy's own arc multiplier, as the matchup counts it (the Arc Thrower on the Fleshmob).
  // The direct hit at the shooting distance picked above, and the round itself where it goes on through what it hits
  // (user request 2026-12-16).
  const distance = rangeFor(mode), own = againstEnemy(enemy, mode);
  const direct = !mode.hitCondition && (mode.standard > 0 || mode.durable > 0) ? { standard: own.standard || 0, durable: own.durable || 0, ap: mode.ap || 0, record: mode.record, through: passesThrough(mode) } : null;
  if (!blasts.length && !(direct && !mode.beam && !mode.stream && !mode.events)) return '';
  // For the Helldiver and the shot's way in the 3D view: the picked distance (0 where it does not get there) and the
  // round's flight record; none for a guided round, whose way in is not known.
  const range = reachAt(weapon.id, mode, state.distance).ok ? state.distance : 0, flight = mode.delivery !== 'guided' && ballisticsOf(mode) ? mode.record : '';
  if (state.blastSimOpen) loadBlastSim();
  return html`<details class="block disclosure blast-sim-block" data-blast-sim ${state.blastSimOpen ? raw('open') : ''}><summary><h3>${L('적 대응 시뮬레이션', 'Matchup simulation')}</h3></summary>
    <blast-sim data-enemy="${enemy.id}" data-blasts="${JSON.stringify(blasts)}" data-direct="${JSON.stringify(direct)}" data-distance="${distance}" data-range="${range}" data-flight="${flight}" data-falls="${fallsWithRange(mode) && hitsDirect(mode) ? 1 : ''}"></blast-sim></details>`;
}

// --- Comparison: the same enemy (and optionally the same part) for up to three weapons ---
const pickKey = pick => `${pick.weaponId}:${pick.modeId || ''}`;
const isPicked = (weaponId, modeId) => compare.picks.some(pick => pick.weaponId === weaponId && (pick.modeId || '') === (modeId || ''));
function compareToggle(weapon, mode) {
  const picked = isPicked(weapon.id, mode?.id);
  return html`<button type="button" class="button small ${picked ? 'primary' : 'ghost'} compare-add" data-compare-add="${weapon.id}" data-compare-mode="${mode?.id || ''}" aria-pressed="${picked}">${icon(picked ? 'check' : 'compare', 16)} ${picked ? L('비교에 담김', 'Added to compare') : L('비교에 담기', 'Add to compare')}</button>`;
}

function togglePick(weaponId, modeId) {
  const index = compare.picks.findIndex(pick => pick.weaponId === weaponId && (pick.modeId || '') === (modeId || ''));
  if (index >= 0) compare.picks.splice(index, 1);
  else if (compare.picks.length >= MAX_COMPARE) { ctx.toast(L(`비교는 최대 ${MAX_COMPARE}개까지입니다. 하나를 빼 주세요.`, `You can compare up to ${MAX_COMPARE}. Remove one first.`)); return; }
  else compare.picks.push({ weaponId, modeId: modeId || undefined });
  renderMain();
}

function renderTray() {
  const tray = $('#enemy-tray', root);
  if (!tray) return;
  tray.hidden = !compare.picks.length;
  if (!compare.picks.length) return;
  const label = pick => { const weapon = weaponById.get(pick.weaponId); const mode = profileOf(pick.weaponId)?.modes.find(item => item.id === pick.modeId); return `${T(weapon?.name) || pick.weaponId}${mode && profileOf(pick.weaponId).modes.length > 1 ? ` · ${T(mode.name)}` : ''}`; };
  render(tray, html`<span class="names">${icon('compare', 18)} ${compare.picks.map(label).join(' · ')}</span>
    <span class="faint num">${compare.picks.length}/${MAX_COMPARE}</span>
    <button class="button small" type="button" data-compare-clear>${L('비우기', 'Clear')}</button>
    <button class="button small primary" type="button" data-compare-open ${compare.picks.length < 2 ? html`disabled title="${L('2개 이상 담으면 비교할 수 있습니다', 'Add 2 or more to compare')}"` : ''}>${L(`${enemyById.get(state.enemy).name} 기준 비교`, `Compare vs ${T(enemyById.get(state.enemy).name)}`)}</button>`);
}

// Assumed counts: the current weapon keeps the player's choice; others use their default.
function compareAssumptions() {
  return Object.fromEntries(compare.picks.map(pick => {
    const mode = profileOf(pick.weaponId)?.modes.find(item => item.id === pick.modeId) || profileOf(pick.weaponId)?.modes[0];
    const own = pick.weaponId === state.weapon && state.assume.hitCount !== '';
    const fallback = defaultCount(mode);
    return [pickKey({ ...pick, modeId: pick.modeId || mode?.id }), own ? state.assume : fallback != null ? { ...DEFAULT_ASSUME, hitCount: String(fallback) } : DEFAULT_ASSUME];
  }));
}

function compareContent() {
  const enemy = enemyById.get(state.enemy);
  // The several-parts-in-turn route only where the ranking and the part sheet offer it.
  const result = compareAttacks(enemy, compare.picks, { partId: compare.part || undefined, shieldCleared: state.shield, distance: state.distance, ...fireOptions(enemy), assume: compareAssumptions(), accumulation: noFatalPart(enemy) });
  const routes = result.entries.filter(entry => entry.status === 'route' && entry.hits != null);
  const fewest = routes.length > 1 ? Math.min(...routes.map(entry => entry.hits)) : null;
  const partName = entry => entry.part?.name || entry.route?.target?.name || entry.best?.target?.name || '';
  const unit = entry => unitOf(profileOf(entry.weaponId)?.modes.find(item => item.id === entry.modeId), entry.hits).unit;
  const cell = entry => {
    if (entry.status === 'route') {
      const outcome = outcomeOf({ outcome: entry.outcome, target: {} });
      return html`<td class="${entry.hits === fewest ? 'best' : ''}"><b class="compare-hits">${num(entry.hits)}${unit(entry)}${entry.lowerBound ? '+' : ''}</b> ${badge(outcome.label, outcome.tone)}<small>${T(partName(entry))}${entry.conditional ? L(' · 선행 조건', ' · prerequisite') : ''}${assumedText(entry)}</small></td>`;
    }
    const label = { assume: L('명중 수 가정 필요', 'Needs a hit assumption'), far: L(`${state.distance}m에서 적중 불가`, `Out of reach at ${state.distance} m`), none: L('처치 경로 없음', 'No kill route'), unsupported: L('계산 미지원', 'Not supported') }[entry.status] || L('계산 보류', 'Not calculated');
    return html`<td><span class="faint">${label}</span>${entry.reason ? html`<small>${entry.reason}</small>` : ''}</td>`;
  };
  return html`<div class="sheet-top"><span>${L('같은 적 기준 비교', 'Compare against one enemy')}</span><button class="icon-button" type="button" data-close aria-label="${L('닫기', 'Close')}" title="${L('닫기', 'Close')}">${icon('close', 18)}</button></div>
  <div class="sheet-content">
    ${sheetView ? backToMatchup() : ''}
    <h2 id="sheet-title" style="font-size:22px">${enemy.name} · ${L(`무기 ${result.entries.length}개 비교`, `${result.entries.length} weapons compared`)}</h2>
    <div class="segmented" role="group" aria-label="${L('비교할 부위', 'Part to compare')}"><button type="button" data-compare-part="" aria-pressed="${!compare.part}">${L('각자 가장 빠른 부위', 'Each one\'s fastest part')}</button>${result.parts.map(part => html`<button type="button" data-compare-part="${part.id}" aria-pressed="${compare.part === part.id}">${part.name}</button>`)}</div>
    <div class="compare-scroll" role="region" aria-label="${L('비교표', 'Comparison table')}" tabindex="0"><table class="compare-table enemy-compare">
      <thead><tr><th></th>${result.entries.map(entry => html`<th scope="col"><div class="compare-weapon">${weaponIcon(entry.weaponId, 36)}<div>${entry.weaponLabel}<small>${entry.modeLabel}</small></div></div></th>`)}</tr></thead>
      <tbody>
        <tr><th scope="row">${compare.part ? L('이 부위 횟수', 'Shots on this part') : L('최소 횟수', 'Fewest shots')}</th>${result.entries.map(cell)}</tr>
        <tr><th scope="row">${L('필요 탄창', 'Magazines needed')}</th>${result.entries.map(entry => html`<td>${entry.magazinesNeeded != null ? html`${L(`${num(entry.magazinesNeeded)}개`, num(entry.magazinesNeeded))}${profileOf(entry.weaponId)?.modes.find(item => item.id === entry.modeId)?.magazine ? html`<small>${L(`탄창 ${num(profileOf(entry.weaponId).modes.find(item => item.id === entry.modeId).magazine)}발 기준`, `${num(profileOf(entry.weaponId).modes.find(item => item.id === entry.modeId).magazine)}-round magazine`)}</small>` : ''}` : html`<span class="faint">—</span>`}</td>`)}</tr>
      </tbody>
    </table></div>
    ${state.distance ? html`<p class="faint" style="font-size:12.5px">${L(`사격 거리 ${state.distance}m 기준입니다. 탄의 직격 피해는 위키 공식으로 줄였고, 폭발 피해는 그대로입니다.`, `At a shooting distance of ${state.distance} m: direct shot damage is reduced with the wiki formula; explosion damage is unchanged.`)}</p>` : ''}
    <p class="faint" style="font-size:12.5px">${L('노란 값이 가장 적은 횟수입니다. 연사력·재장전·조준 난도는 반영하지 않으므로 처치 속도 순위가 아닙니다.', 'Yellow marks the fewest shots. Fire rate, reloads and aiming difficulty are not included, so this is not a time-to-kill ranking.')} ${state.shield && enemy.shield ? L('방패·보호막을 피한 상태 기준입니다.', 'Assumes the shield is out of the way.') : ''} ${L('명중 수를 골라야 하는 무기는 부위별 계산에서 가정을 고른 뒤 다시 비교하세요.', 'For weapons that need a hit assumption, pick one in the part-by-part calculation and compare again.')}</p>
  </div>`;
}

function openCompare(keepScroll = false) {
  if (compare.picks.length < 2) return;
  const label = L('같은 적 기준 무기 비교', 'Weapon comparison against one enemy');
  if (sheetView) { sheetView = 'compare'; showSheet(compareContent(), label, keepScroll); }
  else { ctx.openSheet(compareContent(), { wide: true, transient: true, label, keepScroll }); stickySheet(); }
}
let sheetListener = null;

function syncPickerSelection() {
  markCurrent(root, 'data-enemy', state.enemy);
  $('.picker', root)?.classList.toggle('collapsed', !state.pickerOpen);
  $('[data-picker-toggle]', root)?.setAttribute('aria-expanded', String(state.pickerOpen));
  const current = $('#picker-current', root);
  if (current) current.textContent = T(enemyById.get(state.enemy).name);
}

function renderMain() {
  const enemy = enemyById.get(state.enemy);
  const topKey = `${enemy.id}|${state.shield}`;
  if (renderedTopKey !== topKey) {
    renderedTopKey = topKey;
    render($('#enemy-top', root), html`${hero(enemy)}${enemyDetails(enemy)}`);
    renderExtraPanels(enemy);
    syncPickerSelection();
  }
  const entries = rankWeapons(enemy, state.shield);
  const selected = weaponsOf[state.group].some(weapon => weapon.id === state.weapon) ? state.weapon : null;
  render($('#enemy-ranking', root), ranking(enemy, entries, selected));
  renderTray();
  if (sheetView === 'matchup') showMatchupSheet(true);
}

const urlQuery = () => ({ q: state.q, f: FACTION_IDS[state.faction], g: state.group === 'support' ? null : state.group, w: state.weapon, m: state.weapon ? state.mode : null, shield: state.shield ? null : '0', r: state.distance || null });
function syncUrl() {
  ctx.replace({ view: 'enemy', id: state.enemy, query: urlQuery() });
}

// --- Part-by-part sheet -------------------------------------------------------------------------
// The picked weapon's calculation opens in a wide side sheet, like the gear and stratagem details
// (user decision 2026-11-23). While the sheet belongs to the picked weapon, sheetView says what it
// shows: the calculation, a part's photos or the comparison opened from it (both with a way back).
// Closing it (or Back) drops the pick.
let sheetView = null;
// Full screen for these sheets (user request 2026-12-08), kept while one moves between the math, a part and the
// comparison; Esc or the button returns to the panel.
let sheetExpanded = false;
function showSheet(content, label, keepScroll = false) {
  // A weapon matchup already has its own route. A standalone part photo opens after a lazy import.
  ctx.openSheet(content, { wide: true, expanded: sheetExpanded, label, keepScroll, transient: !state.weapon, onClose: matchupClosed, onCollapse: () => setSheetExpanded(false) });
  stickySheet();
}
function setSheetExpanded(on) {
  sheetExpanded = on;
  $('#sheet').classList.toggle('expanded', on);
  for (const button of $$('#sheet [data-sheet-expand]')) button.setAttribute('aria-expanded', String(on));
}
const expandButton = () => html`<button class="button ghost item-detail-toggle" type="button" data-sheet-expand aria-expanded="${String(sheetExpanded)}">
    <span class="item-detail-expand">${icon('expand', 16)} ${L('전체 화면', 'Full screen')}</span>
    <span class="item-detail-collapse">${icon('collapse', 16)} ${L('패널로 돌아가기', 'Back to panel')}</span>
  </button>`;
function matchupClosed() {
  sheetExpanded = false;
  if (!sheetView) return;
  sheetView = null;
  state.weapon = null; state.mode = null; resetAssumption();
  renderMain();
  // Back returns to the URL before the pick; if the distance changed in the sheet, keep it instead.
  const back = state.pushedMatchup && state.distance === state.openedDistance;
  state.pushedMatchup = false;
  if (back) history.back(); else syncUrl();
}
const backToMatchup = () => html`<button class="button small ghost sheet-back" type="button" data-matchup-back>${L('부위별 계산으로 돌아가기', 'Back to the part-by-part math')}</button>`;
function showMatchupSheet(keepScroll = false) {
  const enemy = enemyById.get(state.enemy);
  const renderNow = () => {
    const entries = rankWeapons(enemy, state.shield);
    sheetView = 'matchup';
    const picks = compare.picks.length;
    const pick = sheetPick(entries), idle = distanceIdle(enemy, pick.weapon, pick.rawMode);
    const idleNote = L('이 무기 모드는 사격 거리로 결과가 달라지지 않습니다.', 'Shooting distance does not change the result for this weapon mode.');
    showSheet(html`<div class="sheet-top"><span>${enemy.name} · ${L('부위별 계산', 'Part by part')}</span><button class="icon-button" type="button" data-close aria-label="${L('닫기', 'Close')}" title="${L('닫기', 'Close')}">${icon('close', 18)}</button></div>
      <div class="sheet-content matchup-sheet">
        <div class="rank-filters"><div class="segmented range-tabs" role="group" aria-label="${L('사격 거리', 'Shooting distance')}" ${idle ? html`title="${idleNote}"` : ''}>${DISTANCES.map(d => html`<button type="button" data-distance="${d}" aria-pressed="${d === state.distance}" ${idle ? raw('disabled') : ''}>${d}m</button>`)}</div>
          ${picks ? html`<span class="sheet-compare">${L(`비교에 담은 무기 ${picks}/${MAX_COMPARE}`, `${picks}/${MAX_COMPARE} in the comparison`)} <button class="button small" type="button" data-compare-open ${picks < 2 ? raw('disabled') : ''}>${L('비교 보기', 'Compare')}</button></span>` : ''}</div>
        ${matchupSection(enemy, entries)}
      </div>`, L(`${enemy.name} 부위별 계산`, `${T(enemy.name)} part by part`), keepScroll);
  };
  renderNow();
  if (!extraMod) {
    loadExtra().then(() => {
      if (sheetView === 'matchup' && ctx.route.view === 'enemy' && state.enemy === enemy.id) renderNow();
    }).catch(console.error);
  }
}

// The enemy's 2D renders (the HD2 project's, of the game model) large in the side sheet, one side at a time by tabs,
// the three-quarter view from above (the thumbnail's) first (user request 2026-12-03).
// q34: 45 degrees round from the front, 29 degrees above; eye45: 45 degrees round at eye level; low_eye: from below at a
// Helldiver's eye level, in perspective (the renders' cameras).
const VIEW_NAMES = { q34: L('쿼터뷰', 'Quarter view'), front: L('정면', 'Front'), back: L('후면', 'Back'), bottom: L('하부', 'Underside'), side: L('측면', 'Side'), eye45: L('반측면', 'Three-quarter view'), low_eye: L('낮은 눈높이', 'Low eye level') };
// Further models (renderMoreModels: the Stalker cloaked, the Harvester shielded...) by model tabs above the views, laid
// out as the Demolition tab's pictures (user requests 2026-12-07).
const galleryTabs = (enemy, models) => {
  const views = Object.keys(VIEW_NAMES).filter(view => models.some(shots => shots.some(shot => shot[0] === view))), first = views[0];
  return html`<div class="demo-images-body" data-model="0" data-view="${first}">
    ${models.length > 1 ? html`<div class="segmented" role="group" aria-label="${L('모델', 'Model')}">${models.map((_, i) => html`<button type="button" data-gallery-model="${i}" aria-pressed="${i === 0}">${modelTabName(enemy.id, i)}</button>`)}</div>` : ''}
    <div class="segmented" role="group" aria-label="${L('구도', 'View')}">${views.map(view => html`<button type="button" data-gallery-view="${view}" aria-pressed="${view === first}">${VIEW_NAMES[view]}</button>`)}</div>
    ${models.map((shots, i) => shots.map(([view, src, width, height]) => html`<figure data-model="${i}" data-view="${view}"${i === 0 && view === first ? '' : raw(' hidden')}><img src="${src}" alt="${enemy.name} · ${VIEW_NAMES[view]}" width="${width}" height="${height}" decoding="async"></figure>`))}
  </div>`;
};
// A model or view tab of the large view shows that model from that side.
function switchGallery(button) {
  const box = button.closest('.demo-images-body');
  if (button.dataset.galleryModel != null) box.dataset.model = button.dataset.galleryModel;
  else box.dataset.view = button.dataset.galleryView;
  for (const tab of button.parentElement.querySelectorAll('button')) tab.setAttribute('aria-pressed', String(tab === button));
  for (const figure of box.querySelectorAll('figure')) figure.hidden = figure.dataset.model !== box.dataset.model || figure.dataset.view !== box.dataset.view;
}
// A tab of a sheet's views (data-view-tab, here and in ui/views/enemy-extra.js viewTabs) shows its pane.
function switchView(button) {
  // The tabs' copy in the sheet's top bar works the panes below it and keeps both sets of tabs pressed alike.
  const inTop = button.closest('.sheet-top');
  const box = inTop ? $('#sheet-body .sheet-content') : button.closest('.sheet-content') ?? button.parentElement.parentElement, key = button.dataset.viewTab;
  const tabs = inTop || button.closest('#sheet') ? $$('#sheet [data-view-tab]') : button.parentElement.querySelectorAll('[data-view-tab]');
  for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.dataset.viewTab === key));
  for (const pane of box.querySelectorAll('[data-view-pane]')) pane.hidden = pane.dataset.viewPane !== key;
  for (const hint of box.querySelectorAll('[data-view-hint]')) hint.hidden = hint.dataset.viewHint !== key;
  // The large pictures' top bar names the view that is on.
  const title = button.closest('#sheet') && $('#sheet [data-view-title]');
  if (title) title.textContent = button.textContent;
}
// The large pictures and, where the site has the enemy's model, the 3D model, one at a time by the part sheets' tabs
// (user request 2026-12-22).
function pictureFailed(error) {
  console.error(error);
  if (ctx.route.view === 'enemy') ctx.toast(L('사진을 불러오지 못했습니다. 연결을 확인한 뒤 새로 고침해 주세요.', 'Photos could not be loaded. Check your connection and reload the page.'));
}
async function openGallery() {
  const enemy = enemyById.get(state.enemy);
  const owner = root;
  const [mod, { renderGallery, renderMoreModels }] = await Promise.all([loadExtra(), import('../../data/enemy-render-images.js')]);
  if (owner !== root || ctx.route.view !== 'enemy' || state.enemy !== enemy.id || document.querySelector('dialog[open]')) return;
  const shots = renderGallery[enemy.id] ?? [];
  const pictures = L('2D 사진', '2D photos');
  showSheet(html`<div class="sheet-top"><span>${enemy.name} · <span data-view-title>${pictures}</span></span><button class="icon-button" type="button" data-close aria-label="${L('닫기', 'Close')}" title="${L('닫기', 'Close')}">${icon('close', 18)}</button></div>
    <div class="sheet-content image-viewer render-gallery"><h2 id="sheet-title" style="font-size:20px">${enemy.name}</h2>
      ${mod.viewTabs([['photo', pictures, galleryTabs(enemy, [shots, ...(renderMoreModels[enemy.id] ?? [])])], ['model', L('3D 모델', '3D model'), mod.galleryModel(enemy)]])}
    </div>`, L(`${enemy.name} 2D 사진`, `${T(enemy.name)} 2D photos`));
  lazyModels();
}

async function openPhotos(targetId) {
  const enemy = enemyById.get(state.enemy);
  const mod = await loadExtra();
  if (ctx.route.view !== 'enemy' || state.enemy !== enemy.id) return;
  const { content, label } = mod.photosSheet(enemy, targetId, backToMatchup());
  sheetView = 'photo';
  showSheet(content, label);
  lazyModels();
}

// A part info row in the side sheet: the wiki image large, then every value with the column's note.
async function openAnatomy(index) {
  const enemy = enemyById.get(state.enemy);
  const mod = await loadExtra();
  if (ctx.route.view !== 'enemy' || state.enemy !== enemy.id) return;
  const result = mod.anatomySheet(enemy, index);
  if (!result) return;
  sheetView = 'photo';
  showSheet(result.content, result.label);
  lazyModels();
}
// The sheets' 3D models (<model-3d>, ui/views/enemy-extra.js) stay undefined, so nothing loads, until one scrolls into
// view: then three.js and the model (a few hundred KB) load (user request 2026-12-01: most open a sheet for the photos).
// Its 'back to the part-by-part math' button, once scrolled away, shows at the left of the sheet's top bar (user requests
// 2026-12-01), and so do the math's distance buttons and a part's 2D / 3D tabs, left of the full-screen button (user
// requests 2026-12-08), which sits by the close button from the start.
function stickySheet() {
  const body = $('#sheet-body');
  stickyInTop(body, [
    { el: $('[data-matchup-back]', body), className: 'sheet-top-back', start: true },
    { el: $('.matchup-sheet .range-tabs', body), className: 'sheet-top-modes' },
    { el: $('.view-tabs', body), className: 'sheet-top-modes' },
  ]);
  const holder = document.createElement('template');
  render(holder, expandButton());
  topBarButton(body, holder.content.firstElementChild ?? holder.firstElementChild);
}
function lazyModels() {
  const models = [...$('#sheet').querySelectorAll('model-3d')];
  if (!models.length || customElements.get('model-3d')) return; // once defined, each model waits for its own view
  const seen = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    seen.disconnect();
    import('../model-3d.js').catch(console.error);
  });
  models.forEach(model => seen.observe(model));
}

// --- Lifecycle ----------------------------------------------------------------------------------
// The enemy list fits the window below where it starts (user request 2026-12-07: on a 1920x1080 screen its foot sat
// below the fold until the page scrolled): the room from its top to the window's foot, at most its sticky height (CSS).
let pickerFitBound = false;
function fitPicker() {
  const picker = document.querySelector('.enemy-layout > .picker');
  if (!picker) return;
  if (getComputedStyle(picker).position !== 'sticky') { picker.style.maxHeight = ''; return; }
  const zoom = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--zoom')) || 1;
  picker.style.maxHeight = `${Math.max(240, (innerHeight - picker.getBoundingClientRect().top) / zoom - 16)}px`;
}

export function mount(container, context) {
  root = container; ctx = context;
  // Leaving the page closes the sheet without its handler: start clean.
  sheetView = null; state.pushedMatchup = false; renderedTopKey = ''; ++extraGen;
  // What the page lists: every enemy in the picker and every weapon in the four ranking tabs (user request 2026-12-03:
  // the counts of enemy families and calculated profiles did not match the lists).
  const enemyCount = enemies.length, weaponCount = Object.values(weaponsOf).reduce((sum, list) => sum + list.length, 0);
  render(root, html`<div class="page-head"><div><div class="eyebrow">Target Analysis</div><h1>${L('적 대응', 'Enemies')}</h1><p>${L('적을 고르면 지원 무기·주 무기·보조 무기·투척을 필요 횟수 순으로 비교합니다. 무기를 누르면 부위별 계산이 열립니다.', 'Pick an enemy to rank support, primary, secondary and throwable weapons by shots to kill. Tap a weapon to open the part-by-part math.')}</p></div>
    <span class="badge outline">${L(`적 ${enemyCount}종 · 비교 무기 ${weaponCount}종`, `${enemyCount} enemies · ${weaponCount} weapons compared`)}</span></div>
  <div class="enemy-layout">
    <aside class="panel picker" aria-label="${L('적 선택', 'Choose an enemy')}">
      <div class="picker-head">
        <button class="button picker-toggle" type="button" data-picker-toggle aria-expanded="false">${icon('enemy', 18)} <span id="picker-current"></span><span class="faint" style="margin-left:auto">${L('적 바꾸기', 'Change enemy')}</span></button>
        <label class="field">${icon('search', 16)}<span class="sr-only">${L('적 검색', 'Search enemies')}</span><input class="input" id="enemy-q" type="search" placeholder="${L('적 이름 검색', 'Search enemies')}" autocomplete="off" style="height:38px"></label>
        <div class="segmented" role="group" aria-label="${L('진영', 'Faction')}"><button type="button" data-faction-filter="">${L('전체', 'All')}</button>${FACTIONS.map(faction => html`<button type="button" data-faction-filter="${faction}">${faction}</button>`)}</div>
      </div>
      <div class="picker-list" id="enemy-list"></div>
    </aside>
    <div id="enemy-main"><div id="enemy-top"></div><div id="enemy-extra-panels"></div><div id="enemy-ranking"></div></div>
  </div>
  <div id="enemy-tray" class="tray" hidden></div>`);

  listenToSheet();
  if (!pickerFitBound) {
    pickerFitBound = true;
    addEventListener('scroll', fitPicker, { passive: true });
    addEventListener('resize', fitPicker);
  }
  requestAnimationFrame(fitPicker);
  const input = $('#enemy-q', root);
  input.addEventListener('input', () => { state.q = input.value; renderPicker(); syncUrl(); });
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing && event.keyCode !== 229) { const first = $('[data-enemy]', root); if (first) first.click(); }
  });
  // <details> toggle does not bubble: listen in the capture phase.
  root.addEventListener('toggle', event => {
    if (event.target.matches?.('[data-attacks]')) state.attacksOpen = event.target.open;
    if (event.target.matches?.('[data-parts]')) state.partsOpen = event.target.open;
    if (event.target.matches?.('[data-details]')) state.detailsOpen = event.target.open;
  }, true);
  root.addEventListener('change', onChange);
  root.addEventListener('input', onInput);
  root.addEventListener('click', onClick);
  // The blast simulation can sit in the page or in the part-by-part sheet: listen on the document.
  if (!blastToggleBound) {
    blastToggleBound = true;
    document.addEventListener('toggle', event => {
      // The distance table is counted only while open: count it on opening.
      if (event.target.matches?.('[data-range-table]')) {
        if (state.rangeTableOpen !== event.target.open) { state.rangeTableOpen = event.target.open; renderMain(); }
        return;
      }
      if (!event.target.matches?.('[data-blast-sim]')) return;
      state.blastSimOpen = event.target.open;
      if (state.blastSimOpen) loadBlastSim();
    }, true);
  }
  bindTips();
  bindListKeys();
}
let blastToggleBound = false;

// Arrow keys on the enemy list (user request 2026-12-03): up and down pick the previous and next enemy as the list
// shows them, left and right the previous and next faction filter. Only while the focus is on the list or nowhere in
// particular: not while typing (the search box keeps its keys), elsewhere on the page or with a dialog open.
let listKeysBound = false;
function bindListKeys() {
  if (listKeysBound) return;
  listKeysBound = true;
  document.addEventListener('keydown', event => {
    if (document.body.dataset.view !== 'enemy' || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || document.querySelector('dialog[open]')) return;
    const active = document.activeElement;
    if (active && active !== document.body && (!active.closest('.picker') || ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName))) return;
    event.preventDefault();
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const filters = $$('[data-faction-filter]', root).map(button => button.dataset.factionFilter);
      const i = Math.max(filters.indexOf(state.faction), 0);
      state.faction = filters[(i + (event.key === 'ArrowRight' ? 1 : -1) + filters.length) % filters.length];
      renderPicker(); syncUrl();
      return;
    }
    const items = $$('[data-enemy]', root).map(button => button.dataset.enemy);
    if (!items.length) return;
    const i = items.indexOf(state.enemy);
    const next = i < 0 ? items[0] : items[Math.min(Math.max(i + (event.key === 'ArrowDown' ? 1 : -1), 0), items.length - 1)];
    if (next === state.enemy) return;
    ctx.go({ view: 'enemy', id: next, query: urlQuery() });
    // Keep the picked enemy in sight in the list (only the list scrolls, not the page).
    setTimeout(() => {
      const list = $('#enemy-list', root), item = list && $('[aria-current="true"]', list);
      if (!item) return;
      const box = list.getBoundingClientRect(), at = item.getBoundingClientRect();
      if (at.top < box.top || at.bottom > box.bottom) list.scrollTop += at.top - box.top - (box.height - at.height) / 2;
    }, 60);
  });
}

// Shared by the page and the part-by-part sheet (listenToSheet); `scope` is where the event came from.
function onChange(event) {
  const target = event.target, scope = event.currentTarget;
  if (target.matches('[data-shield]')) { state.shield = target.checked; renderMain(); syncUrl(); }
  if (target.matches('[data-assume-pct]')) {
    state.assume.hitCount = String(hitCount({ min: Number(target.dataset.min), max: Number(target.dataset.max) }, Number(target.value)));
    state.assume.pct = Number(target.value);
    renderMain();
    $('[data-assume-pct]', scope)?.focus({ preventScroll: true });
  }
  if (target.dataset.assume) {
    const key = target.dataset.assume;
    state.assume[key] = target.type === 'checkbox' ? target.checked : target.value;
    if (key === 'hitCount' && !(Number(target.value) > 0)) state.assume.bombletDirect = false;
    renderMain();
  }
}
function onInput(event) {
  const range = event.target.closest('[data-assume-pct]');
  if (!range) return;
  const scope = event.currentTarget;
  const c = { kind: range.dataset.kind, min: Number(range.dataset.min), max: Number(range.dataset.max) };
  $('[data-pct-label]', scope).textContent = `${range.value}%`;
  $('[data-pct-count]', scope).textContent = countLine(c, hitCount(c, Number(range.value)));
}
function onClick(event) {
  const target = event.target.closest('button');
  if (!target) return;
  if (target.dataset.enemy) {
    state.pickerOpen = false;
    // Choosing the current enemy has no hashchange to collapse the mobile list.
    if (target.dataset.enemy === state.enemy) syncPickerSelection();
    else ctx.go({ view: 'enemy', id: target.dataset.enemy, query: urlQuery() });
  } else if (target.dataset.groupPick) {
    state.group = target.dataset.groupPick;
    if (weaponById.get(state.weapon)?.group !== state.group) { state.weapon = null; state.mode = null; resetAssumption(); }
    renderMain(); syncUrl();
  } else if (target.dataset.factionFilter != null) { state.faction = target.dataset.factionFilter; renderPicker(); syncUrl(); }
  else if (target.hasAttribute('data-picker-toggle')) { state.pickerOpen = !state.pickerOpen; renderPicker(); if (state.pickerOpen) $('#enemy-q', root).focus(); }
  else if (target.dataset.weapon) {
    // A new history entry, so Back closes the sheet (update opens it from the URL).
    state.pushedMatchup = true;
    ctx.go({ view: 'enemy', id: state.enemy, query: { ...urlQuery(), w: target.dataset.weapon, m: target.dataset.mode || null } });
  } else if (target.dataset.distance) {
    state.distance = Number(target.dataset.distance); renderMain(); syncUrl();
  } else if (target.dataset.modePick) {
    state.weapon ||= selectedWeaponId(); state.mode = target.dataset.modePick; resetAssumption(); renderMain(); syncUrl();
  } else if (target.hasAttribute('data-render-gallery')) openGallery().catch(pictureFailed);
  else if (target.dataset.viewTab) switchView(target);
  else if (target.dataset.galleryModel != null || target.dataset.galleryView) switchGallery(target);
  else if (target.dataset.photo) openPhotos(target.dataset.photo).catch(pictureFailed);
  else if (target.dataset.anatomy) openAnatomy(Number(target.dataset.anatomy)).catch(pictureFailed);
  else if (target.dataset.compareAdd) togglePick(target.dataset.compareAdd, target.dataset.compareMode);
  else if (target.hasAttribute('data-compare-clear')) { compare.picks = []; compare.part = ''; renderMain(); }
  else if (target.hasAttribute('data-compare-open')) { compare.part = ''; openCompare(); }
  else if (target.hasAttribute('data-matchup-back')) showMatchupSheet();
  else if (target.hasAttribute('data-sheet-expand')) setSheetExpanded(!sheetExpanded);
  else if (target.hasAttribute('data-anatomy-tips')) {
    const on = $('#sheet .anatomy-facts')?.classList.toggle('show-tips');
    target.setAttribute('aria-expanded', String(Boolean(on)));
  }
}
const resetAssumption = () => { state.assume = { ...DEFAULT_ASSUME }; };
// The sheet lives outside the page: its buttons and inputs reach the same handlers from here.
function listenToSheet() {
  if (sheetListener) return;
  const sheet = $('#sheet');
  const mine = () => document.body.dataset.view === 'enemy';
  sheetListener = event => {
    if (!mine()) return;
    const pick = event.target.closest('[data-compare-part]');
    if (!pick) return onClick(event);
    compare.part = pick.dataset.comparePart;
    openCompare(true);
  };
  sheet.addEventListener('click', sheetListener);
  sheet.addEventListener('change', event => { if (mine()) onChange(event); });
  sheet.addEventListener('input', event => { if (mine()) onInput(event); });
}
const selectedWeaponId = () => rankWeapons(enemyById.get(state.enemy), state.shield)[0].weapon.id;

export function update(route) {
  const enemy = enemyById.has(route.id) ? route.id : state.enemy || DEFAULT_ENEMY;
  const weapon = weaponById.has(route.query.w) ? route.query.w : null;
  const modes = profileOf(weapon)?.modes || [];
  // A linked weapon decides its group; otherwise the query (or support) does.
  state.group = weapon ? weaponById.get(weapon).group : GROUPS.some(group => group.id === route.query.g) ? route.query.g : 'support';
  const mode = modes.some(mode => mode.id === route.query.m) ? route.query.m : null;
  if (weapon !== state.weapon || mode !== state.mode) resetAssumption();
  const q = route.query.q || '';
  const faction = FACTIONS.find(name => FACTION_IDS[name] === route.query.f) || '';
  const pickerChanged = !renderedTopKey || q !== state.q || faction !== state.faction;
  const switched = state.shown && enemy !== state.enemy;
  Object.assign(state, {
    enemy, weapon, mode, q, faction, shown: true,
    shield: route.query.shield !== '0',
    distance: DISTANCES.includes(Number(route.query.r)) ? Number(route.query.r) : 0,
  });
  if (pickerChanged) renderPicker();
  if (!weapon && sheetView) { sheetView = null; state.pushedMatchup = false; ctx.closeSheet(); }
  renderMain();
  if (route.id !== enemy) syncUrl();
  // A weapon in the URL (a picked row, or a link from the gear or stratagem details) opens its
  // calculation; Back to a URL without one closes it.
  if (state.weapon && !sheetView) { state.openedDistance = state.distance; showMatchupSheet(); }
  // After picking another enemy, bring its summary into view.
  const main = $('#enemy-main', root);
  if (switched && main.getBoundingClientRect().top < 0) main.scrollIntoView({ block: 'start' });
}


// Demolition: look up by structure (what destroys it?), by stratagem or by gear (what can it destroy?).
import { structures, missionHellbombSites, missionHellbombNotes, demolitionProfiles, demolitionSource, structureDamageSource } from '../../data/demolition-data.js';
import { pickerStructureImages } from '../../data/structure-images.js';
import { structureObjectives } from '../../data/structure-objectives.js';
import { structureRenders, structureThumbs, poiRenders } from '../../data/structure-renders.js';
import { stratagemIcons } from '../../data/stratagem-icon-paths.js';
import { structureSpawns } from '../../data/game-catalog.js';
import { stratagems, stratagemById, categories, categoryOf } from '../../core/catalog.js';
import { solveDemolition, structureOverview, forceRange, hitCountOf } from '../../core/demolition.js';
import { gearProfiles, HIT_KINDS } from '../../core/gear-demolition.js';
import { stratagemStats } from '../../data/stratagem-stats.js';
import { indexedFields, search, stratagemFields, withWarbond, personalNames } from '../../core/search.js';
import { markCurrent, renderItems } from '../list.js';
import { warbondSources } from '../../data/warbond-sources.js';
import { personalWeapons } from '../../data/personal-weapons.js';
import { weaponImages } from '../../data/weapon-images.js';
import { GROUPS, groupOf, typeName, displayName } from '../gear-shared.js';
import { num, unitText } from '../../core/explain.js';
import { L, T, lang } from '../../core/i18n.js';
import { html, raw, render, $, $$, icon, badge, external, escape } from '../dom.js';
import { bindTips, tipLabel } from '../tips.js';
import { demolitionTabs } from '../demolition-tabs.js';

const MAX_FORCE = 60;
const structureById = new Map(structures.map(item => [item.id, item]));
const armed = stratagems.filter(item => demolitionProfiles[item.id]);
// Collaboration warbonds' game names (e.g. Warhammer) also find their stratagems.
const armedFields = item => stratagemFields(item, warbondSources[`arsenal/${item.id}`]);
const confirmedCount = Object.values(demolitionProfiles).filter(profile => profile.modes.some(mode => !mode.forceUnknown)).length;

// A structure's wiki links (user requests 2026-12-07): its own page once, as '위키 항목' (its wikiPage, else its source,
// else the page its tactics come from, else its health's), and the wiki's shared Demolition page under its own name.
// The tactics link went (it led to the same page), and so did the shared Damage page's (user request 2026-12-07).
const GENERIC_PAGES = new Set([demolitionSource, structureDamageSource]);
// A line drawing of the Hellbomb (the user's picture, 2026-12-08) painted in the text colour (app.css).
// The same mark at the right of the structure's panel, with what the mission hands out (user request 2026-12-08): the
// Spore Lung's mission a portable one, the others one to call in.
const hellbombNote = structure => structure.id === 'spore-lung'
  ? html`<div class="demo-hellbomb">${hellbombMark()}<div><b>${L('임무에서 휴대용 지옥폭탄 제공', 'Mission supplies a Portable Hellbomb')}</b><small>${L('휴대용 지옥폭탄을 메고 스포어 렁 옆까지 가서 터뜨립니다.', 'Carry the Portable Hellbomb to the Spore Lung and set it off.')}</small></div></div>`
  : html`<div class="demo-hellbomb">${hellbombMark()}<div><b>${L('임무에서 지옥폭탄 제공', 'Mission supplies a Hellbomb')}</b><small>${hellbombWhere(structure)}</small></div></div>`;
// Where it can be called in (the structure's hellbombRange, user values 2026-12-13) and when the mission gives none.
const hellbombWhere = structure => [structure.hellbombRange ? L(`목표 ${structure.hellbombRange}m 안에서 지옥폭탄을 호출할 수 있습니다.`, `A Hellbomb can be called in within ${structure.hellbombRange} m of the objective.`) : L('목표 근처에서 지옥폭탄을 호출할 수 있습니다.', 'A Hellbomb can be called in near the objective.'),
  missionHellbombNotes[structure.id] && T(missionHellbombNotes[structure.id])].filter(Boolean).join(' ');
const hellbombMark = () => html`<span class="tile-hellbomb" role="img" aria-label="${L('임무에서 지옥폭탄 제공', 'Mission supplies a Hellbomb')}" title="${L('임무에서 지옥폭탄 제공', 'Mission supplies a Hellbomb')}"></span>`;
function sourceLinks(structure) {
  const tactics = structure.tacticsRef && `https://helldivers.wiki.gg/wiki/${structure.tacticsRef.page.replaceAll(' ', '_')}`;
  const own = [structure.wikiPage, structure.source, tactics, structure.healthSource].find(url => url && !GENERIC_PAGES.has(url));
  // No '위키 항목' where a mission it appears in already links that page (user request 2026-12-08).
  const linked = (structureObjectives[structure.id] ?? []).some(item => item.wiki === own);
  // And the outpost it stands in (user request 2026-12-15: the Bug Nest, Automaton Outpost and Illuminate Encampment).
  return html`${structure.source === demolitionSource ? external(structure.source, L('시설 철거 조건', 'Demolition requirements')) : ''}${own && !linked ? external(own, L('위키 항목', 'Wiki page')) : ''}${structure.outpostPage ? external(structure.outpostPage, L('전초기지 위키 항목', 'Outpost wiki page')) : ''}`;
}
const gearById = new Map(personalWeapons.map(w => [w.id, w]));
// The gear with a known demolition force, counted with the stratagems in the page head (user request 2026-12-03).
const gearConfirmedCount = Object.values(gearProfiles).filter(profile => profile.modes.some(mode => !mode.forceUnknown)).length;
const gearFields = w => withWarbond({ names: personalNames(w), text: [typeName(w.type), groupOf(w.category).name] }, warbondSources[`gear/${w.id}`]);
const gearIcon = (w, size = 40) => weaponImages[w.id]?.src ? html`<img src="${weaponImages[w.id].src}" alt="" width="${size}" height="${size}" loading="lazy" decoding="async" style="width:${size}px;height:${size}px;object-fit:contain">` : '';

let root, ctx, renderedBy = null;
// tacticsOpen: the Tactics fold starts open and keeps the player's choice across structures.
// restOpen: the fold of stratagems off a structure's list, kept the same way.
// Each lookup remembers its own selection. A gear mode can share a name with
// a stratagem mode even when those two verdicts use different attacks.
const state = {
  by: 'structure', structure: null, weapon: null, gear: null,
  queries: { structure: '', weapon: '', gear: '' }, modes: { weapon: null, gear: null },
  hitPct: {}, shieldCleared: false, jammerDisabled: false, tacticsOpen: true, restOpen: false,
};

// --- Text -----------------------------------------------------------------------------
const OUTCOME = {
  demolish: { label: L('철거 가능', 'Demolishes'), tone: 'kill' },
  health: { label: L('체력 파괴', 'Via health'), tone: 'health' },
  conditional: { label: L('조건부', 'Conditional'), tone: 'conditional' },
  // Health it could wear down, but past what one Helldiver carries or a minute of fire (core/demolition.js impractical).
  impractical: { label: L('사실상 불가', 'Practically impossible'), tone: 'blocked' },
  blocked: { label: L('불가', 'Cannot'), tone: 'blocked' },
  // An Eagle or Buzzard strike the Anti-Air Emplacement keeps from being called in (user request 2026-12-15).
  antiair: { label: L('대공에 막힘', 'Blocked by anti-air'), tone: 'blocked' },
  unknown: { label: L('자료 미확인', 'Unverified'), tone: 'unknown' },
};
const REASON = {
  'no-data': L('이 공격의 철거 수치와 시설 피해가 아직 확인되지 않았습니다. 파괴할 수 없다는 뜻은 아닙니다.', 'Its demolition force and structure damage are not verified yet. That does not mean it cannot destroy it.'),
  'force-unknown': L('철거력이 미확인이거나 자료끼리 엇갈려 판정하지 않았습니다.', 'Demolition force is unverified or sources disagree, so no verdict.'),
  'threshold-unknown': L('이 시설에 필요한 철거력이 확인되지 않아 판정하지 않았습니다.', 'The demolition force this structure needs is unverified, so no verdict.'),
  'health-unknown': L('철거력은 부족합니다. 체력으로 부술 수 있는 시설이지만 이 공격의 피해가 확인되지 않았습니다.', 'Not enough demolition force. The structure can be destroyed through its health, but this attack\'s damage is unverified.'),
  // A structure with health: neither the force nor the penetration is enough; one only force brings down: the force
  // falls short (user requests 2026-11-27).
  'blocked-armor': L('철거력과 장갑 관통이 모두 부족합니다.', 'Neither its demolition force nor its armor penetration is enough.'),
  'blocked-durable': L('철거력이 부족하고, 내구도가 높아 체력에도 피해를 주지 못합니다.', 'Not enough demolition force, and the structure is too durable for its damage to count.'),
  'blocked-force': L('철거력이 부족합니다.', 'Not enough demolition force.'),
  'blocked-no-damage': L('피해를 주지 않는 장비이고, 철거력도 부족합니다.', 'It deals no damage, and its demolition force falls short.'),
  'out-of-reach': L('행성 방어 포대로만 파괴할 수 있습니다.', 'Only the planetary defense cannon can destroy it.'),
  'blocked-known': L('수치로는 가능해 보이지만, 실제로는 이 시설을 부수지 못하는 것으로 알려져 있습니다.', 'The numbers suggest it could, but in play it is known not to destroy this structure.'),
};
// A structure only its health brings down: demolition force is not in question.
const HEALTH_ONLY_REASON = {
  'health-unknown': L('체력으로만 부술 수 있는 시설인데, 이 공격의 피해가 확인되지 않았습니다.', 'Only its health brings it down, and this attack\'s damage is unverified.'),
  'blocked-armor': L('장갑 관통이 부족합니다.', 'Not enough armor penetration.'),
  'blocked-durable': L('내구도가 높아 체력에 피해를 주지 못합니다.', 'The structure is too durable for its damage to count.'),
  'blocked-no-damage': L('피해를 주지 않는 장비입니다.', 'It deals no damage.'),
};
const healthOnly = structure => structure.routes.every(route => route.healthOnly);
const forceText = (value, unknown) => {
  if (unknown) return L('미확인', 'Unverified');
  const force = forceRange(value);
  return !force ? L('없음', 'None') : force.min === force.max ? String(force.min) : L(`${force.min}–${force.max} (자료 불일치)`, `${force.min}–${force.max} (sources disagree)`);
};
// A structure's threshold can be unverified (null); it is shown, never read as 0.
// A structure only its health brings down (route.healthOnly) says so instead.
const thresholdText = route => route.healthOnly ? L('체력만', 'Health only') : route.threshold == null ? L('미확인', 'Unverified') : String(route.threshold);
// The wiki's explosion damage icon, drawn by CSS from one 830-byte file. Decorative next to text;
// with a label where it stands alone (the explosive-only threshold on a tile).
const blastIcon = (label = '') => label ? html`<span class="ico-blast" role="img" aria-label="${label}"></span>` : html`<span class="ico-blast" aria-hidden="true"></span>`;
const conditionText = (condition, profile) => ({
  opening: () => L(`${condition.route.name}에 폭발을 넣어야 합니다.`, `The explosion has to go into the ${T(condition.route.name)}.`),
  aim: () => profile.note || L('실제 명중·기폭 조건을 확인하세요.', 'Check the actual hit and detonation conditions.'),
  shield: () => L('워프 함선의 보호막을 먼저 벗겨야 합니다. 보호막 제거에 드는 공격은 제외합니다.', 'The Warp Ship\'s shield has to come down first. Attacks spent on the shield are not counted.'),
  jammer: () => L('교란기를 끈 뒤에만 호출할 수 있습니다.', 'Can only be called in once the jammer is off.'),
})[condition.kind]();

// How far from the blast's center it still demolishes (result.reach, user request 2026-11-26). Past the inner radius the
// distance comes from the falloff, so it is rounded; its explanation is a tooltip on it (no 'estimate' mark, user
// decision 2026-11-26).
const REACH_TIP = L('폭발은 안쪽 반경 밖에서 철거력이 피해와 함께 줄어 바깥 반경에서 0이 됩니다. 이 시설에 필요한 철거력이 남는 거리를 계산한 이론값이고, 폭발 중심에서 시설 몸체까지 잰 거리입니다. 큰 시설은 한가운데에서 재면 이보다 멀어도 부서집니다.',
  "Past the inner radius a blast's demolition force falls with its damage, to 0 at the outer radius. This is the calculated distance at which the force this structure needs is left, measured from the blast center to the structure's body. A big structure falls even when its middle is farther away.");
function reachText(reach) {
  if (!reach) return '';
  if (!reach.falloff) return L(` · 폭발 중심 ${num(Math.round(reach.distance * 10) / 10)}m 안`, ` · within ${num(Math.round(reach.distance * 10) / 10)} m of the blast center`);
  const d = num(reach.distance >= 10 ? Math.round(reach.distance) : Math.round(reach.distance * 10) / 10);
  return html`${L(' · 폭발 중심 ', ' · within ')}${tipLabel(L(`약 ${d}m`, `about ${d} m`), REACH_TIP)}${L(' 안', ' of the blast center')}`;
}

function howText(result) {
  if (result.reason === 'anti-air') return L('대공 거치포의 반경 150m 안에서는 부를 수 없습니다.', 'Cannot be called in within 150 m of the AA Emplacement.');
  if (result.reason === 'cannot-reach') return L('이 시설에는 공격이 닿지 않습니다.', 'Its attack does not reach this structure.');
  if (result.outcome === 'impractical') {
    // Short of ammunition: the count says it, with no figure for what the weapon holds (user decision 2026-12-22).
    const { why, seconds } = result.slow, need = `${num(result.hits)}${result.unit}`;
    const ko = why === 'time' ? (result.unit === '초' ? ' · 1분 넘게 계속 맞혀야 함' : ` · 쉬지 않고 공격해도 약 ${num(seconds)}초`) : '';
    const en = why === 'time' ? (result.unit === '초' ? ' · over a minute held on it' : ` · about ${num(seconds)} s without a pause`) : '';
    return L(`체력 파괴에 ${need} 필요${ko}`, `Its health takes ${num(result.hits)}${unitText(result.unit, result.hits)}${en}`);
  }
  if (result.method === 'health') {
    const openings = result.routes.filter(row => row.verdict === 'pass' && row.route.opening).map(row => row.route.name);
    // A call-in that sends several shells or bombs (result.perCall) says how many calls that is.
    const calls = result.perCall ? Math.ceil(result.hits / result.perCall) : null;
    const perCall = calls ? L(` (호출 ${calls}번 · 한 번에 ${result.perCall}발)`, ` (${calls} call-in${calls > 1 ? 's' : ''}, ${result.perCall} per call)`) : '';
    return L(`${num(result.hits)}${result.unit}로 체력 파괴${perCall}${openings.length ? ` · 또는 ${openings.join('·')}에 폭발 1${result.unit}` : ''}`,
      `Destroyed through health in ${num(result.hits)}${unitText(result.unit, result.hits)}${perCall}${openings.length ? ` · or one explosive ${unitText(result.unit, 1).trim()} into the ${openings.map(T).join(' / ')}` : ''}`);
  }
  // A beam or flame stream (counted in seconds) demolishes as soon as it touches.
  if (result.method === 'force' && result.unit === '초') return html`${L(`${result.route.name}에 닿으면 바로 철거`, `Demolishes the ${T(result.route.name)} as soon as it touches`)}${reachText(result.reach)}`;
  if (result.method === 'force') return html`${L(`${result.route.name}에 ${result.via === 'explosion' ? '폭발' : '직접 명중'} 1${result.unit}로 철거`, `One ${result.via === 'explosion' ? 'explosion' : 'direct hit'} on the ${T(result.route.name)} demolishes it`)}${reachText(result.reach)}`;
  if (result.reason === 'health-unknown' && result.healthNote) return healthOnly(result.structure) ? T(result.healthNote) : L(`철거력은 부족합니다. ${result.healthNote}`, `Not enough demolition force. ${T(result.healthNote)}`);
  return healthOnly(result.structure) && HEALTH_ONLY_REASON[result.reason] || REASON[result.reason] || '';
}

const weaponIcon = (id, size = 36) => html`<img class="strat-icon" style="width:${size}px;height:${size}px" src="${stratagemIcons[id]?.src}" alt="" width="${size}" height="${size}" loading="lazy" decoding="async">`;
const structureImage = (structure, size = 44) => {
  const image = pickerStructureImages[structure.id] ?? structure.icon;
  return image?.src ? html`<img src="${image.src}" alt="" width="${size}" height="${size}" loading="lazy" decoding="async" style="width:${size}px;height:${size}px;object-fit:contain">` : '';
};

// --- Pieces ---------------------------------------------------------------------------------
function forceScale(structure) {
  return html`<div class="force-scale">${structure.routes.map(route => html`<div class="force-row">
    <span>${route.name}${route.explosiveOnly ? html` <span class="faint">· ${blastIcon()}${L('내부 폭발만', 'explosions inside only')}</span>` : ''}</span>
    <span class="force-bar" role="img" aria-label="${route.healthOnly ? L('철거력으로는 부서지지 않음', 'No demolition force destroys it') : route.threshold == null ? L('필요한 철거력 미확인', 'Demolition force needed is unverified') : L(`철거력 ${route.threshold} 필요`, `Needs demolition force ${route.threshold}`)}"><i style="width:${(route.threshold ?? 0) / MAX_FORCE * 100}%${route.threshold ? `;background-size:${MAX_FORCE / route.threshold * 100}% 100%` : ''}"></i></span>
    <b class="num">${thresholdText(route)}</b></div>`)}</div>`;
}

function conditionToggles(needShield, needJammer) {
  if (!needShield && !needJammer) return '';
  return html`<div style="display:grid;gap:8px">
    ${needShield ? html`<label class="toggle"><input type="checkbox" data-opt="shieldCleared" ${state.shieldCleared ? raw('checked') : ''}><div><b>${L('워프 함선 보호막을 이미 벗겼다고 가정', 'Assume the Warp Ship shield is already down')}</b><span>${L('켜지 않으면 보호막을 통과하지 못하는 공격은 ‘조건부’로 표시합니다.', 'If off, attacks that cannot get through the shield are marked “Conditional”.')}</span></div></label>` : ''}
    ${needJammer ? html`<label class="toggle"><input type="checkbox" data-opt="jammerDisabled" ${state.jammerDisabled ? raw('checked') : ''}><div><b>${L('교란기를 이미 껐다고 가정', 'Assume the jammer is already off')}</b><span>${L('교란기가 켜져 있으면 궤도·이글·버저드 같은 호출 공격은 쓸 수 없습니다.', 'While the jammer is on, called-in attacks such as Orbitals, Eagles and Buzzards cannot be used.')}</span></div></label>` : ''}
  </div>`;
}

// Missions whose objective is this structure (or, marked appears, whose map has it: the Hive World Gate); ones that never reach difficulty 10 are dimmed.
const titleCase = text => text === text.toUpperCase() ? text.toLowerCase().replace(/(^|[\s:(-])([a-z])/g, (_, gap, letter) => gap + letter.toUpperCase()) : text;
function missionsBlock(structure) {
  const list = structureObjectives[structure.id];
  if (!list?.length) return '';
  const range = item => item.min == null ? '' : item.min === item.max ? L(`난이도 ${item.min}`, `difficulty ${item.min}`) : L(`난이도 ${item.min}~${item.max}`, `difficulty ${item.min}-${item.max}`);
  return html`<div><div class="note" style="margin-bottom:6px;font-weight:650;color:var(--text)">${L('나오는 임무', list.some(item => item.appears) ? 'Missions it appears in' : 'Missions that target it')}</div>
    <ul class="mission-list">${list.map(item => html`<li class="${item.max != null && item.max < 10 ? 'faint' : ''}">${badge(item.kind === 'main' ? L('주요 목표', 'Main objective') : L('전술 목표', 'Tactical objective'), item.kind === 'main' ? 'accent' : 'outline')}
      <a href="${item.wiki}" target="_blank" rel="noopener noreferrer">${lang === 'en' ? titleCase(item.en) : item.name}<span aria-hidden="true"> ↗</span></a>${range(item) ? html` <span class="faint">· ${range(item)}${item.max != null && item.max < 10 ? L(' (난이도 10에는 없음)', ' (not at difficulty 10)') : ''}</span>` : ''}</li>`)}</ul></div>`;
}

// The structure's pictures, the HD2 project's 2D renders of the game models (user decisions 2026-12-03, in place of the
// 3D model; laid out as on the enemy page): the panel shows the first model's quarter view as its thumbnail, and a small
// button at its top left opens them all large in the side sheet, one model and one view at a time by tabs. Views:
// quarter view (45 degrees round, from above), front, side, half side (45 degrees round, eye level); the Stalker Lair
// has only its burrow entrance view, and no view tabs (user request 2026-12-07).
const VIEW_NAMES = { hole: L('굴 입구', 'Burrow entrance'), q34: L('쿼터뷰', 'Quarter view'), front: L('정면', 'Front'), back: L('후면', 'Back'), side: L('측면', 'Side'), eye45: L('반측면', 'Three-quarter view'), low_eye: L('낮은 눈높이', 'Low eye level') };
function structureArt(structure) {
  const thumb = structureThumbs[structure.id] ?? structure.thumb;
  if (!thumb) return structureImage(structure, 56);
  const [src, width, height] = thumb;
  return html`<div class="demo-art"><button class="icon-button hero-zoom" type="button" data-structure-pictures aria-label="${L('썸네일 이미지 크게 보기', 'View the picture large')}" title="${L('썸네일 이미지 크게 보기', 'View the picture large')}">${icon('expand', 16)}</button><img src="${src}" alt="" width="${width}" height="${height}" decoding="async"></div>`;
}
// The Cargo Container's summary links what it is not (user request 2026-12-08): the bunker two players open and the
// supply pod one player opens, each word opening their pictures closed and open.
const POI_LINKS = { container: [['벙커', 'bunker', 'bunker'], ['물자 포드', 'supply pod', 'supply-pod']] };
const POI_NAMES = { bunker: L('벙커', 'Bunker'), 'supply-pod': L('물자 포드', 'Supply pod') };
// Model tabs (user requests 2026-12-08): the state where the models are one thing in two states, else 'Type n'.
const CLOSED_OPEN = [L('닫힘', 'Closed'), L('열림', 'Open')];
const MODEL_NAMES = { container: CLOSED_OPEN, 'warp-ship': [L('기본', 'Normal'), L('보호막', 'Shielded')], 'warp-gate': [L('포털 꺼짐', 'Portal off'), L('포털 켜짐', 'Portal on')],
  'spore-lung': [L('본체', 'Body'), L('촉수 포함', 'With tentacles')] };
// The first '요새' / 'Fortress' of a structure's panel carries the fortress tier icon, as on the enemy pages (user request
// 2026-12-13: the Detector Tower's tactics); `seen` keeps it to the first.
const FORTRESS = /요새|Fortress(?:es)?/;
function withFortress(line, seen) {
  const text = T(line), at = seen.done ? -1 : text.search(FORTRESS);
  if (at < 0) return raw(escape(text));
  seen.done = true;
  const word = text.match(FORTRESS)[0];
  return html`${raw(escape(text.slice(0, at)))}<span class="difficulty"><img src="./assets/outposts/tier-bot_4.png" alt="">${raw(escape(word))}</span>${raw(escape(text.slice(at + word.length)))}`;
}
function tipText(structure) {
  let parts = [T(structure.tip)];
  for (const [ko, en, id] of POI_LINKS[structure.id] ?? []) {
    const word = lang === 'en' ? en : ko;
    parts = parts.flatMap(part => {
      const at = typeof part === 'string' ? part.indexOf(word) : -1;
      return at < 0 ? [part] : [part.slice(0, at), html`<button type="button" class="demo-poi-link" data-poi-pictures="${id}">${raw(escape(word))}</button>`, part.slice(at + word.length)];
    });
  }
  return parts.map(part => typeof part === 'string' ? raw(escape(part)) : part);
}
function openPictures(structure, poi = null) {
  const models = poi ? poiRenders[poi] : structureRenders[structure.id] ?? (structure.pictures && [[structure.id, structure.pictures]]);
  if (!models?.length) return;
  const names = poi ? CLOSED_OPEN : MODEL_NAMES[structure.id];
  if (poi) structure = { name: POI_NAMES[poi] };
  const modelName = i => names?.[i] ?? L(`타입 ${i + 1}`, `Type ${i + 1}`);
  const views = Object.keys(VIEW_NAMES).filter(view => models.some(([, shots]) => shots.some(shot => shot[0] === view)));
  // Models may have different views (the Stalker Lair: its hole from the quarter view, its mounds into the burrow):
  // a model shows only its own view tabs, and none when it has one view.
  const own = i => views.filter(view => models[i][1].some(shot => shot[0] === view)), first = own(0)[0];
  ctx.openSheet(html`<div class="sheet-top"><span>${structure.name} · ${L('2D 사진', '2D photos')}</span><button class="icon-button" type="button" data-close aria-label="${L('닫기', 'Close')}" title="${L('닫기', 'Close')}">${icon('close', 18)}</button></div>
    <div class="sheet-content image-viewer render-gallery"><h2 id="sheet-title" style="font-size:20px">${structure.name}</h2>
      <div class="demo-images-body" data-model="0" data-view="${first}">
        ${models.length > 1 ? html`<div class="segmented" role="group" aria-label="${L('모델', 'Model')}">${models.map((model, i) => html`<button type="button" data-render-model="${i}" aria-pressed="${i === 0}">${modelName(i)}</button>`)}</div>` : ''}
        ${views.length > 1 ? html`<div class="segmented" role="group" aria-label="${L('구도', 'View')}"${own(0).length > 1 ? '' : raw(' hidden')}>${views.map(view => html`<button type="button" data-render-view="${view}" aria-pressed="${view === first}"${own(0).includes(view) ? '' : raw(' hidden')}>${VIEW_NAMES[view]}</button>`)}</div>` : ''}
        ${models.map(([, shots], i) => shots.map(([view, src, width, height]) => html`<figure data-model="${i}" data-view="${view}"${i === 0 && view === first ? '' : raw(' hidden')}><img src="${src}" alt="${structure.name} · ${VIEW_NAMES[view]}" width="${width}" height="${height}" decoding="async"></figure>`))}
      </div></div>`, { wide: true, transient: true, label: L(`${structure.name} 2D 사진`, `${structure.name} 2D photos`) });
}
// The pictures' tabs sit in the side sheet, outside the page: listen there once.
let sheetTabsBound = false;
function bindSheetTabs() {
  if (sheetTabsBound) return;
  sheetTabsBound = true;
  document.getElementById('sheet')?.addEventListener('click', event => {
    const tab = event.target.closest('[data-render-model], [data-render-view]');
    if (tab && document.body.dataset.view === 'demolition') switchPicture(tab);
  });
}
// A model or view tab of the pictures shows the picture of the chosen model from the chosen side.
function switchPicture(button) {
  const body = button.closest('.demo-images-body');
  if (button.dataset.renderModel != null) body.dataset.model = button.dataset.renderModel;
  else body.dataset.view = button.dataset.renderView;
  for (const tab of button.parentElement.querySelectorAll('button')) tab.setAttribute('aria-pressed', String(tab === button));
  // The chosen model's own views: keep the view when it has it, else its first.
  const has = new Set([...body.querySelectorAll(`figure[data-model="${body.dataset.model}"]`)].map(figure => figure.dataset.view));
  const viewTabs = [...body.querySelectorAll('[data-render-view]')];
  if (!has.has(body.dataset.view)) body.dataset.view = viewTabs.map(tab => tab.dataset.renderView).find(view => has.has(view)) ?? body.dataset.view;
  for (const tab of viewTabs) { tab.hidden = !has.has(tab.dataset.renderView); tab.setAttribute('aria-pressed', String(tab.dataset.renderView === body.dataset.view)); }
  if (viewTabs.length) viewTabs[0].parentElement.hidden = has.size < 2;
  for (const figure of body.querySelectorAll('figure')) figure.hidden = figure.dataset.model !== body.dataset.model || figure.dataset.view !== body.dataset.view;
}

// How a facility sends out enemies (game files, the game data editor's spawner fields; user request 2026-12-03). The
// field names are the editor's, put into words; how the game uses them together is not checked.
function spawnBlock(structure) {
  const s = structureSpawns[structure.id];
  if (!s) return '';
  const sec = v => L(`${num(v)}초`, `${num(v)} s`);
  const items = [
    [L('한 번에 나오는 수', 'Per batch'), num(s.batch)], [L('출격 간격', 'Release delay'), sec(s.every)], [L('하나씩 나오는 간격', 'Within a batch'), sec(s.apart)],
    [L('다시 채우는 시간', 'Refill delay'), sec(s.refill)], [L('최대 대기 수', 'Queue limit'), num(s.queue)], [L('첫 출격까지', 'First release'), sec(s.first)],
  ];
  return html`<div><div class="note" style="margin-bottom:6px;font-weight:650;color:var(--text)">${L('적 생성', 'Enemy spawning')}</div>
    <p class="note">${items.map(([label, value], i) => html`${i ? ' · ' : ''}${label} <b style="color:var(--text)">${value}</b>`)}</p></div>`;
}

function structurePanel(structure) {
  const h = structure.health, fortress = {};
  return html`<section class="panel" style="padding:18px;display:grid;gap:14px" data-faction="${structure.faction}">
    <div style="display:flex;flex-wrap:wrap;gap:14px;align-items:center">${structureArt(structure)}<div><span class="faction-tag">${structure.faction}</span><h2 style="font-size:22px;font-weight:800">${structure.name}</h2></div>${missionHellbombSites.has(structure.id) ? hellbombNote(structure) : ''}</div>
    <p class="muted">${tipText(structure)}</p>
    ${structure.tactics ? html`<details class="fold demo-tactics" data-demo-tactics ${state.tacticsOpen ? raw('open') : ''}><summary><span class="note" style="font-weight:650;color:var(--text)">${L('공략 요령', 'Tactics')}</span></summary><ul class="notes">${structure.tactics.map(line => html`<li>${withFortress(line, fortress)}</li>`)}</ul></details>` : ''}
    ${structure.tips ? html`<div><div class="note" style="margin-bottom:6px;font-weight:650;color:var(--text)">${L('실전 팁', 'Field tips')}</div><ul class="notes">${structure.tips.map(line => html`<li>${withFortress(line, fortress)}</li>`)}</ul></div>` : ''}
    <div><div class="note" style="margin-bottom:6px;font-weight:650;color:var(--text)">${L('필요한 철거력', 'Demolition force needed')}</div>${forceScale(structure)}</div>
    ${h ? html`<p class="note">${L(html`${structure.routes.every(route => route.healthOnly) ? '체력으로만' : '체력으로도'} 부술 수 있습니다: <b style="color:var(--text)">체력 ${num(h.hp)}</b> · 장갑 ${h.armor} · 내구도 ${h.durability}%${h.exdr < 0 ? ` · 폭발 피해 ×${num(1 - h.exdr / 100)}` : ''}`, html`It can ${structure.routes.every(route => route.healthOnly) ? 'only' : 'also'} be destroyed through health: <b style="color:var(--text)">health ${num(h.hp)}</b> · armor ${h.armor} · durability ${h.durability}%${h.exdr < 0 ? ` · explosion damage ×${num(1 - h.exdr / 100)}` : ''}`)}</p>` : ''}
    ${structure.note ? html`<p class="note">${structure.note}</p>` : ''}
    ${spawnBlock(structure)}
    ${missionsBlock(structure)}
    <p class="sources">${sourceLinks(structure)}</p>
  </section>`;
}

// One stratagem on a structure's list: every listed mode with its result; opens its leading mode.
const weaponCard = (entry, outcome) => html`<a class="panel result-item" data-outcome="${OUTCOME[outcome].tone}" style="text-decoration:none" href="#/demolition?w=${entry.weapon.id}&m=${entry.attacks[0].mode.id}${state.shieldCleared ? '&shield=1' : ''}${state.jammerDisabled ? '&jammer=0' : ''}">
        <header>${weaponIcon(entry.weapon.id)}<div><b>${entry.weapon.name}</b><small>${categoryOf(entry.weapon.category).name}</small></div></header>
        <ul class="mode-lines">${entry.attacks.map(({ mode, result }) => html`<li>${entry.profile.modes.length > 1 || mode.name !== '기본 공격' ? html`<b>${mode.name}:</b>` : ''}<span class="how">${howText(result)}</span>
          ${result.conditions.map(condition => html`<span style="color:var(--bleed)">· ${conditionText(condition, entry.profile)}</span>`)}</li>`)}</ul>
      </a>`;

function structureResults(structure) {
  const overview = structureOverview(structure, stratagems, demolitionProfiles, state);
  const groups = [
    ['demolish', L('바로 철거', 'Demolishes outright'), L('한 번의 명중이나 폭발로 무너뜨립니다.', 'One hit or explosion brings it down.')],
    ['health', L('체력으로 파괴', 'Destroys through health'), L('여러 번 맞혀 체력을 깎아 부숩니다.', 'Wears its health down over several hits.')],
    ['conditional', L('조건부', 'Conditional'), L('아래 조건을 충족해야 합니다.', 'Only if the condition below is met.')],
    ['antiair', L('대공에 막힘', 'Blocked by anti-air'), L('이글·버저드는 대공 거치포가 서 있는 동안 150m 안에서 부를 수 없습니다.', 'Eagles and Buzzards cannot be called in within 150 m while it stands.')],
  ].map(([outcome, title, hint]) => ({ outcome, title, hint, entries: outcome === 'antiair' ? overview.antiAir : overview.entries.filter(entry => entry.outcome === outcome) })).filter(group => group.entries.length);
  const needJammer = structure.condition === 'jammer' && overview.entries.some(entry => entry.profile.requiresCallIn);
  const section = group => html`<section class="result-group"><h3>${badge(OUTCOME[group.outcome].label, OUTCOME[group.outcome].tone)} ${group.title} <span class="faint" style="font-weight:500;font-size:13px">${group.entries.length}${L('종', '')} · ${group.hint}</span></h3>
      <div class="result-list">${group.entries.map(entry => weaponCard(entry, group.outcome))}</div></section>`;
  // The stratagems that do not make the list stay one fold away (user request 2026-12-22): practically impossible,
  // no verdict, cannot. Left out for a structure nothing reaches, where every card would say the same.
  const rest = structure.outOfReach ? [] : [
    ['impractical', L('사실상 부술 수 없음', 'No practical way'), L('공격이 닿지 않거나, 체력을 깎기에는 횟수가 너무 많습니다.', 'The attack does not reach it, or wearing its health down takes too many hits.')],
    ['unknown', L('판정 보류', 'No verdict'), L('파괴할 수 없다는 뜻은 아닙니다.', 'That does not mean they cannot destroy it.')],
    ['blocked', L('부술 수 없음', 'Cannot destroy it'), L('철거력이나 피해가 모자랍니다.', 'Not enough demolition force or damage.')],
  ].map(([outcome, title, hint]) => ({ outcome, title, hint, entries: overview.rest.filter(entry => entry.outcome === outcome) })).filter(group => group.entries.length);
  const restCount = rest.reduce((sum, group) => sum + group.entries.length, 0);
  return html`
    ${conditionToggles(structure.condition === 'shield', needJammer)}
    <div class="verdict" data-tone="${overview.possible ? 'kill' : ''}"><span class="label">${structure.name} × ${L('모든 스트라타젬', 'every stratagem')}</span>
      <h3>${structure.outOfReach ? L('행성 방어 포대로만 파괴할 수 있습니다', 'Only the planetary defense cannon can destroy it') : overview.entries.length ? L(html`<span class="big">${overview.possible}</span>종 바로 가능 · 조건부 ${overview.conditional}종`, html`<span class="big">${overview.possible}</span> work outright · ${overview.conditional} conditional`) : L('파괴할 수 있는 스트라타젬이 아직 확인되지 않았습니다', 'No stratagem is verified to destroy it yet')}</h3></div>
    <div class="result-groups">${groups.map(section)}</div>
    ${restCount ? html`<details class="disclosure" data-demo-rest ${state.restOpen ? raw('open') : ''}><summary>${L(`그 밖의 스트라타젬 ${restCount}종`, `${restCount} other stratagems`)} <span class="faint">· ${rest.map(group => `${OUTCOME[group.outcome].label} ${group.entries.length}${L('종', '')}`).join(', ')}</span></summary>
      <div class="result-groups">${rest.map(section)}</div></details>` : ''}`;
}

// Grouped by the stratagem type, offensive, defensive, supply, mission (user request 2026-11-27).
const PERMIT_GROUPS = [['offensive', L('공격', 'Offensive')], ['defensive', L('방어', 'Defensive')], ['supply', L('보급', 'Supply')], ['mission', L('임무', 'Mission')]].map(([id, name]) => ({ id, name }));
const weaponTile = item => html`<button class="tile" type="button" data-weapon="${item.id}" aria-current="${item.id === state.weapon}">${weaponIcon(item.id, 40)}<span><b>${item.name}</b><small class="faint">${categoryOf(item.category).name}</small></span></button>`;

// What the result header shows for a stratagem or a piece of gear.
const stratagemHead = weapon => ({ name: weapon.name, icon: weaponIcon(weapon.id, 44), href: `#/arsenal/${weapon.id}`, link: L('도감에서 보기', 'Open in Stratagems'), source: weapon.source });
const gearHead = w => ({ name: displayName(w), icon: gearIcon(w, 44), href: `#/gear/${w.id}`, link: L('장비에서 보기', 'Open in Gear'), source: w.source });

function weaponResults(head, profile) {
  const mode = profile.modes.find(item => item.id === state.modes[state.by]) || profile.modes[0];
  const rows = structures.map(structure => solveDemolition(structure, profile, mode, state));
  // Grouped by verdict, in the order the badges read: demolishes, via health, conditional, blocked by anti-air, unverified, cannot.
  const order = { demolish: 0, health: 1, conditional: 2, antiair: 3, unknown: 4, impractical: 5, blocked: 6 };
  const sorted = rows.map((row, index) => ({ row, index })).sort((a, b) => order[a.row.outcome] - order[b.row.outcome] || a.index - b.index).map(item => item.row);
  const shown = sorted.filter(row => !['blocked', 'impractical'].includes(row.outcome));
  // The fold holds what it cannot destroy, the practically impossible first.
  const blocked = sorted.filter(row => ['blocked', 'impractical'].includes(row.outcome));
  const impractical = blocked.filter(row => row.outcome === 'impractical').length;
  const possible = rows.filter(row => ['demolish', 'health'].includes(row.outcome)).length;
  const conditional = rows.filter(row => row.outcome === 'conditional').length;
  const notes = [profile.note, mode.note].filter(Boolean);
  return html`<section class="panel" style="padding:16px;display:grid;gap:12px">
      <div class="matchup-head">${head.icon}<div><h2>${head.name}</h2><a class="ext" href="${head.href}">${head.link}</a></div>
        ${profile.modes.length > 1 ? html`<div class="segmented" role="group" aria-label="${L('탄종·공격', 'Shell / attack')}">${profile.modes.map(item => html`<button type="button" data-mode-pick="${item.id}" aria-pressed="${item.id === mode.id}">${item.name}</button>`)}</div>` : ''}</div>
      <div class="stat-chips">
        <div class="stat-chip"><span>${L(`${mode.directLabel || '직격'} 철거력`, `${T(mode.directLabel) || 'Direct'} demolition force`)}</span><b>${forceText(mode.direct, mode.forceUnknown)}</b></div>
        <div class="stat-chip"><span>${blastIcon()}${L('폭발 철거력', 'Blast demolition force')}</span><b>${forceText(mode.explosion, mode.forceUnknown)}</b></div>
        ${mode.hits ? html`<div class="stat-chip"><span>${L('시설 피해 (체력 계산용)', 'Structure damage (for health)')}</span><b>${num(mode.hits.each.standard)}</b><small>${L(`${HIT_KINDS[mode.hits.kind].noun} 1${HIT_KINDS[mode.hits.kind].unit}당`, `Per ${HIT_KINDS[mode.hits.kind].noun.replace(/s$/, '')}`)} · ${L('폭발', 'Blast')} ${num(mode.hits.each.explosion ?? 0)} · AP ${mode.hits.each.ap}/${mode.hits.each.explosionAp ?? 0}</small></div>`
        : mode.damage ? html`<div class="stat-chip"><span>${L('시설 피해 (체력 계산용)', 'Structure damage (for health)')}</span><b>${num(mode.damage.standard)}${mode.damage.perSecond ? L('/초', '/s') : ''}</b><small>${mode.damage.perSecond ? L(`초당 · 내구 ${num(mode.damage.durable)} · AP ${mode.damage.ap}`, `Per second · durable ${num(mode.damage.durable)} · AP ${mode.damage.ap}`) : html`${L('폭발', 'Blast')} ${num(mode.damage.explosion)} · AP ${mode.damage.ap}/${mode.damage.explosionAp}`}</small></div>` : ''}
      </div>
      ${mode.perCall ? html`<p class="note">${L(`한 번 호출에 ${mode.perCall}발이 떨어집니다. 아래 'N발'은 그중 시설에 떨어지는 발 수입니다.`, `One call-in sends ${mode.perCall}. The counts below are how many of them land on the structure.`)}</p>` : ''}
      ${mode.hits ? hitRateControl(mode) : ''}
      ${notes.length || mode.shieldBypass || mode.damage?.falloff ? html`<ul class="notes">${notes.map(note => html`<li>${note}</li>`)}${mode.shieldBypass ? html`<li>${L('워프 함선: 본체에 닿으면 보호막을 벗기기 전에도 부술 수 있는 공격입니다.', 'Warp Ship: if it reaches the hull, this attack can destroy it even before the shield is down.')}</li>` : ''}${mode.damage?.falloff ? html`<li>${L('체력 계산은 거리 감쇠 전 최대 피해 기준입니다.', 'Health math uses full damage before falloff.')}</li>` : ''}</ul>` : ''}
    </section>
    ${conditionToggles(structures.some(structure => structure.condition === 'shield' && solveDemolition(structure, profile, mode, { ...state, shieldCleared: false }).conditions.some(condition => condition.kind === 'shield')), profile.requiresCallIn && shown.some(row => row.structure.condition === 'jammer'))}
    <div class="verdict" data-tone="${possible ? 'kill' : ''}"><span class="label">${head.name} · ${mode.name} × ${L(`시설 ${structures.length}종`, `${structures.length} structures`)}</span>
      <h3>${L(html`<span class="big">${possible}</span>곳 바로 가능 · 조건부 ${conditional}곳`, html`<span class="big">${possible}</span> right away · ${conditional} conditional`)}</h3><p>${L(`자료 미확인 ${rows.filter(row => row.outcome === 'unknown').length}곳, ${impractical ? `사실상 불가 ${impractical}곳, ` : ''}불가 ${blocked.length - impractical}곳.`, `${rows.filter(row => row.outcome === 'unknown').length} unverified, ${impractical ? `${impractical} practically impossible, ` : ''}${blocked.length - impractical} not possible.`)}</p></div>
    <div class="result-list">${shown.map(row => resultCard(row, profile, mode))}</div>
    ${blocked.length ? html`<details class="disclosure"><summary>${L(`이 공격으로 부술 수 없는 시설 ${blocked.length}곳`, `${blocked.length} structures it cannot destroy`)}</summary><div class="result-list">${blocked.map(row => resultCard(row, profile, mode))}</div></details>` : ''}
    <p class="sources">${external(demolitionSource, L('철거력·시설 기준', 'Demolition force and structures'))}${external(profile.source || head.source, L('위키 항목', 'Wiki page'))}${external(structureDamageSource, L('시설 피해 규칙', 'Structure damage rules'))}${profile.damageSource ? external(profile.damageSource, L('탄종 피해', 'Shell damage')) : ''}</p>`;
}

// How many pellets, arcs, bomblets or fragments land on the structure each shot (user request 2026-11-27).
function hitRateControl(mode) {
  const h = mode.hits, kind = HIT_KINDS[h.kind];
  const pct = state.hitPct[mode.hitKey] ?? h.defaultPct, count = hitCountOf(h, pct), low = h.min === 0 ? 0 : 10;
  const subject = h.kind === 'arcs' ? L('아크가 시설에 몇 번', '') : L(`${kind.noun}이 시설에 몇 개`, '');
  return html`<div class="assumptions pellet-range">
    <label for="demo-hit-pct">${L('명중률', 'Hit rate')} <b>${pct}%</b> <span class="faint">${L(`한 발에 ${kind.noun} ${count}${kind.unit} / ${h.max}${kind.unit}`, `${count} of ${h.max} ${kind.noun} per shot`)}</span></label>
    <input id="demo-hit-pct" type="range" min="${low}" max="100" step="10" value="${pct}" data-demo-pct="${mode.hitKey}">
    <div class="range-scale" aria-hidden="true">${[low, 50, 100].map(value => html`<span style="--at:${(value - low) / (100 - low)}">${value}%</span>`)}</div>
    <p>${L(`${subject} 맞는지는 자료가 없어 적 대응과 같은 기본 ${h.defaultPct}%로 계산합니다. 바꾸면 이 공격의 모든 시설 결과에 적용됩니다.`, `How many ${kind.noun} reach a structure is unknown, so it starts at the enemy pages' ${h.defaultPct}%. A change applies to every structure for this attack.`)}</p>
  </div>`;
}

function resultCard(row, profile, mode) {
  const s = row.structure;
  const o = OUTCOME[row.outcome];
  const verdictWord = { pass: L('충족', 'enough'), short: L('미달', 'short'), unknown: L('판정 보류', 'no verdict') };
  return html`<article class="panel result-item" data-faction="${s.faction}" data-outcome="${o.tone}">
    <header>${structureImage(s, 36)}<div><b>${s.name}</b><small class="faction-tag">${s.faction}</small></div>${badge(o.label, o.tone)}</header>
    <p class="how">${howText(row)}</p>
    ${row.conditions.map(condition => html`<p style="color:var(--bleed)">· ${conditionText(condition, profile)}</p>`)}
    <details class="disclosure"><summary>${L('판정 근거', 'Why')}</summary><div>
      <ul class="notes">${row.routes.map(result => result.route.healthOnly ? html`<li>${result.route.name}: ${L('체력으로만', 'through health only')}</li>` : html`<li>${result.route.name}: ${L('철거력', 'demolition force')} ${thresholdText(result.route)}${result.route.explosiveOnly ? html` (${blastIcon()}${L('내부 폭발', 'explosion inside')})` : ''} — ${result.parts.filter(part => part.verdict !== 'n/a').map(part => `${part.kind === 'direct' ? L('직접', 'direct') : L('폭발', 'blast')} ${forceText(mode[part.kind], mode.forceUnknown)} ${verdictWord[part.verdict]}`).join(' / ')}</li>`)}</ul>
      ${row.health?.perSecond ? html`<p class="note">${L('체력 계산', 'Health math')}: ${L('초당', 'per second')} ${num(row.health.total)}${row.health.hits ? L(` → ${num(s.health.hp)} ÷ ${num(row.health.total)}${row.health.warmUp ? ` + 예열 ${num(row.health.warmUp)}` : ''} = ${num(row.health.hits)}초 (0.1초 단위 올림)`, ` → ${num(s.health.hp)} ÷ ${num(row.health.total)}${row.health.warmUp ? ` + ${num(row.health.warmUp)} warm-up` : ''} = ${num(row.health.hits)} s (rounded up to 0.1 s)`) : L(' → 피해 없음', ' → no damage')}</p>`
      : row.health ? html`<p class="note">${L('체력 계산', 'Health math')}${row.health.hitCount != null ? L(` (${HIT_KINDS[mode.hits.kind].noun} ${row.health.hitCount}${HIT_KINDS[mode.hits.kind].unit} 명중, 명중률 ${row.health.hitPct}%)`, ` (${row.health.hitCount} ${HIT_KINDS[mode.hits.kind].noun} hit, ${row.health.hitPct}%)`) : ''}: ${L('직격', 'direct')} ${num(row.health.direct)} + ${L('폭발', 'blast')} ${num(row.health.explosion)} = ${num(row.health.total)}${row.health.hits ? L(` → ${num(s.health.hp)} ÷ ${num(row.health.total)} = ${num(row.health.hits)}${row.unit} (올림)`, ` → ${num(s.health.hp)} ÷ ${num(row.health.total)} = ${num(row.health.hits)}${unitText(row.unit, row.health.hits)} (rounded up)`) : L(' → 피해 없음', ' → no damage')}</p>` : s.health && !['out-of-reach', 'cannot-reach'].includes(row.reason) ? html`<p class="note">${row.healthNote ? L(`체력 계산: ${row.healthNote}`, `Health math: ${T(row.healthNote)}`) : L('체력 계산: 이 공격의 시설 피해가 확인되지 않았습니다.', 'Health math: this attack\'s structure damage is unverified.')}</p>` : ''}
      <p class="note">${s.tip}</p>
    </div></details>
  </article>`;
}

const gearTile = w => html`<button class="tile" type="button" data-gear="${w.id}" aria-current="${w.id === state.gear}" aria-label="${displayName(w)}${w.code ? ` ${w.code}` : ''} · ${typeName(w.type)}">${gearIcon(w)}<span><b>${displayName(w)}</b><small class="faint">${typeName(w.type)}</small></span></button>`;

const structureTile = item => html`<button class="tile" type="button" data-structure="${item.id}" aria-current="${item.id === state.structure}">${structureImage(item)}<span><b>${item.name}</b><small class="faint">${healthOnly(item) ? L('체력', 'Health') : html`${L('철거력', 'Force')} ${item.routes.map((route, i) => html`${i ? ' / ' : ''}${route.explosiveOnly ? blastIcon(L('폭발로만', 'Explosions only')) : ''}${thresholdText(route)}`)}${item.health ? L(' · 체력', ' · health') : ''}`}</small></span>${missionHellbombSites.has(item.id) ? hellbombMark() : ''}</button>`;

// Keep the search ranking within each group. Structures also order factions
// by the first match, while weapons and gear keep their usual category order.
const factions = new Map(structures.map(({ faction }) => [faction, { id: faction, name: faction }]));
function renderTiles(container, picker, matches, selected) {
  const grouped = new Map();
  for (const item of matches) {
    const id = picker.group(item);
    if (!grouped.has(id)) grouped.set(id, []);
    grouped.get(id).push(item);
  }
  const sections = picker.order ? picker.order.filter(group => grouped.has(group.id))
    : [...grouped.keys()].map(id => factions.get(id));
  const structure = picker === pickers.structure;
  const section = ({ id, name }, tiles) => html`<div>
    <div class="picker-group" ${structure ? html`data-faction="${id}"` : ''} style="padding:0 0 6px">${name}</div>
    <div class="tile-grid${structure ? ' structure-tiles' : ''}">${tiles}</div>
  </div>`;
  if (!container.ownerDocument) {
    render(container, sections.map(group => section(group, grouped.get(group.id).map(picker.tile))));
    return;
  }
  renderItems(container, sections, group => section(group));
  const current = (node, item) => node.getAttribute('aria-current') === String(item.id === selected);
  sections.forEach(({ id }, i) => {
    const grid = $('.tile-grid', container.children[i]);
    renderItems(grid, grouped.get(id), picker.tile, { current });
  });
}

const structureFields = item => ({
  names: [item.name, T(item.name), item.id.replaceAll('-', ' '),
    ...(structureObjectives[item.id] ?? []).flatMap(mission => [mission.name, mission.en])],
  text: [item.faction, T(item.faction)],
});
const pickers = {
  structure: { items: structures, fields: indexedFields(structureFields), tile: structureTile, group: item => item.faction,
    list: 'demo-structures', input: 'demo-structure-q',
    hint: L('시설명, 임무 또는 진영 검색', 'Search structures, missions or factions') },
  gear: { items: personalWeapons, fields: indexedFields(gearFields), tile: gearTile, group: item => item.category, order: GROUPS,
    list: 'demo-gear', input: 'demo-gear-q',
    hint: L('장비 검색 (예: 테르밋, 이럽터)', 'Search gear (e.g. Thermite, Eruptor)') },
  weapon: { items: armed, fields: indexedFields(armedFields), tile: weaponTile, group: item => stratagemStats[item.id]?.permit, order: PERMIT_GROUPS,
    list: 'demo-weapons', input: 'demo-q',
    hint: L('스트라타젬 검색 (예: 500, 지옥폭탄)', 'Search stratagems (e.g. 500, Hellbomb)') },
};

function filterPicker() {
  const picker = pickers[state.by];
  const { items, fields, list } = picker;
  const query = state.queries[state.by];
  const matches = search(items, query, fields);
  const selected = state[state.by];
  const count = matches.length;
  $('#demo-count', root).textContent = query ? L(`${items.length}개 중 ${count}개`, `${count} of ${items.length}`) : '';
  const container = $('#' + list, root);
  if (count) renderTiles(container, picker, matches, selected);
  else render(container, html`<p class="empty">${L('검색 결과가 없습니다. 검색어를 바꿔 보세요.', 'No results. Try another search.')}</p>`);
  // Do not show the previous verdict below an unrelated search (or an empty list).
  $('#demo-result', root).hidden = !count || Boolean(selected && !matches.some(item => item.id === selected));
}

// --- Render -----------------------------------------------------------------------------------
function resultContent() {
  if (state.by === 'structure') {
    const structure = structureById.get(state.structure);
    return structure ? html`${structurePanel(structure)}${structureResults(structure)}` : html`<div class="empty"><h3>${L('시설을 골라 주세요', 'Pick a structure')}</h3><p>${L('무엇으로 부술 수 있는지, 어디를 맞혀야 하는지 알려 드립니다.', 'See what destroys it and where to hit it.')}</p></div>`;
  }
  if (state.by === 'gear') {
    const w = gearById.get(state.gear);
    return w ? weaponResults(gearHead(w), gearProfiles[w.id]) : html`<div class="empty"><h3>${L('장비를 골라 주세요', 'Pick a weapon')}</h3><p>${L(`주무기·보조무기·투척 무기로 시설 ${structures.length}곳 각각을 부술 수 있는지와 방법을 보여 드립니다.`, `See whether and how a primary, secondary or throwable destroys each of the ${structures.length} structures.`)}</p></div>`;
  }
  const weapon = stratagemById.get(state.weapon);
  return weapon ? weaponResults(stratagemHead(weapon), demolitionProfiles[weapon.id]) : html`<div class="empty"><h3>${L('스트라타젬을 골라 주세요', 'Pick a stratagem')}</h3><p>${L(`시설 ${structures.length}곳 각각에 대해 철거 가능 여부와 방법을 보여 드립니다.`, `See whether and how it destroys each of the ${structures.length} structures.`)}</p></div>`;
}


function renderResult() {
  if (renderedBy !== state.by) { renderView(); return; }
  markCurrent(root, 'data-' + state.by, state[state.by]);
  const result = $('#demo-result', root);
  if (result) {
    result.hidden = Boolean(state.queries[state.by] && !$('.tile[aria-current="true"]', root));
    render(result, resultContent());
  }
}

function renderView() {
  for (const button of $$('[data-by]', root)) button.setAttribute('aria-pressed', String(button.dataset.by === state.by));
  const picker = pickers[state.by];
  const query = state.queries[state.by];
  if (renderedBy === state.by) {
    const input = $('#' + picker.input, root);
    if (input.value !== query) { input.value = query; filterPicker(); }
    renderResult();
    return;
  }
  renderedBy = state.by;
  render($('#demo-body', root), html`<div class="demo-lookup">
    <div class="demo-search">
      <label class="field">${icon('search', 16)}<span class="sr-only">${picker.hint}</span>
        <input class="input" id="${picker.input}" type="search" placeholder="${picker.hint}" value="${query}" autocomplete="off"></label>
      <span id="demo-count" class="faint" role="status"></span>
    </div>
    <div id="${picker.list}" class="demo-choices"></div>
    <div id="demo-result">${resultContent()}</div>
  </div>`);
  filterPicker();
  $('#' + picker.input, root).addEventListener('input', event => {
    state.queries[state.by] = event.target.value;
    filterPicker();
    syncUrl();
  });
}

function syncUrl() {
  const query = state.by === 'structure' ? { s: state.structure, by: state.structure ? null : 'structure' }
    : state.by === 'gear' ? { g: state.gear, m: state.modes.gear, by: state.gear ? null : 'gear' }
    : { w: state.weapon, m: state.modes.weapon, by: state.weapon ? null : 'weapon' };
  query.q = state.queries[state.by];
  if (state.shieldCleared) query.shield = '1';
  if (state.jammerDisabled) query.jammer = '0';
  ctx.replace({ view: 'demolition', query });
}
const scrollToResult = () => requestAnimationFrame(() => $('#demo-result', root)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));

export function mount(container, context) {
  root = container; ctx = context; renderedBy = null;
  bindSheetTabs();
  bindTips();
  render(root, html`<div class="page-head"><div><div class="eyebrow">Demolition</div><h1 class="sr-only">${L('철거', 'Demolition')}</h1>${demolitionTabs('demolition')}<p>${L('직격이나 폭발 한 번의 철거력이 시설의 기준치 이상이면 파괴할 수 있습니다. 일부 시설은 체력을 깎아서도 부술 수 있습니다.', 'A single hit or explosion must meet or exceed the required demolition force. Some structures can also be destroyed by depleting their health.')}
        ${tipLabel(L('자세히', 'Details'), L('주요·보조 임무 자리에 붙은 둥지와 기지는 다 부수지 않아도 임무가 완료됩니다. 다만 굴과 제조기에서 적이 계속 나오고 순찰대까지 오면 앞뒤로 끼이니, 여유가 있으면 부수는 것이 좋습니다. 따로 떨어진 둥지와 기지는 부수면 임무 평가에 들어갑니다.', 'Nests and bases attached to a main or side objective do not have to be destroyed to complete it. Their holes and Fabricators keep spawning enemies, though, and once patrols arrive you get caught from both sides, so destroy them if you have time. Separate nests and bases count toward the mission rating when destroyed.'))}</p></div>
    <span class="badge outline">${L(`시설 ${structures.length}곳 · 철거력 확인 스트라타젬 ${confirmedCount}종 · 장비 ${gearConfirmedCount}종`, `${structures.length} structures · verified force: ${confirmedCount} stratagems, ${gearConfirmedCount} gear`)}</span></div>
  <div class="segmented" role="group" aria-label="${L('찾는 방법', 'Look up by')}" style="margin-bottom:16px"><button type="button" data-by="structure">${icon('demolition', 16)} ${L('시설로 찾기', 'By structure')}</button><button type="button" data-by="weapon">${icon('arsenal', 16)} ${L('스트라타젬으로 찾기', 'By stratagem')}</button><button type="button" data-by="gear">${icon('gear', 16)} ${L('장비로 찾기', 'By gear')}</button></div>
  <div id="demo-body"></div>`);
  // <details> toggle does not bubble: listen in the capture phase.
  root.addEventListener('toggle', event => {
    if (event.target.matches?.('[data-demo-tactics]')) state.tacticsOpen = event.target.open;
    if (event.target.matches?.('[data-demo-rest]')) state.restOpen = event.target.open;
  }, true);
  root.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (!target) return;
    if (target.dataset.by) { state.by = target.dataset.by; renderView(); syncUrl(); }
    else if (target.dataset.structure) { state.structure = target.dataset.structure; renderResult(); syncUrl(); scrollToResult(); }
    else if (target.dataset.weapon) { state.weapon = target.dataset.weapon; state.modes.weapon = null; renderResult(); syncUrl(); scrollToResult(); }
    else if (target.dataset.gear) { state.gear = target.dataset.gear; state.modes.gear = null; renderResult(); syncUrl(); scrollToResult(); }
    else if (target.dataset.modePick) { state.modes[state.by] = target.dataset.modePick; renderResult(); syncUrl(); }
    else if (target.hasAttribute('data-structure-pictures')) openPictures(structureById.get(state.structure));
    else if (target.dataset.poiPictures) openPictures(null, target.dataset.poiPictures);
  });
  root.addEventListener('change', event => {
    if (event.target.dataset.demoPct) { state.hitPct[event.target.dataset.demoPct] = Number(event.target.value); renderResult(); return; }
    const option = event.target.dataset.opt;
    if (option) { state[option] = event.target.checked; renderResult(); syncUrl(); }
  });
}

export function update(route) {
  const q = route.query;
  const weapon = demolitionProfiles[q.w] && stratagemById.has(q.w) ? q.w : null;
  const gear = gearById.has(q.g) ? q.g : null;
  const structure = structureById.has(q.s) ? q.s : null;
  const picked = weapon ? demolitionProfiles[weapon] : gear ? gearProfiles[gear] : null;
  const by = weapon ? 'weapon' : gear ? 'gear' : structure ? 'structure' : ['weapon', 'gear'].includes(q.by) ? q.by : 'structure';
  const target = weapon || gear || structure;
  state.by = by;
  state[by] = target;
  state.queries[by] = q.q || '';
  const mode = picked?.modes.some(item => item.id === q.m) ? q.m : null;
  if (by !== 'structure') state.modes[by] = mode;
  state.shieldCleared = q.shield === '1';
  state.jammerDisabled = q.jammer === '0';
  if (q.m && !mode) syncUrl();
  // A stratagem link from the catalogue without demolition data explains itself.
  if (q.w && !weapon && stratagemById.has(q.w)) ctx.toast(L(`${stratagemById.get(q.w).name}의 철거 자료는 아직 없습니다.`, `No demolition data for ${T(stratagemById.get(q.w).name)} yet.`));
  renderView();
  // Also handle a second result chosen in the palette while already on this screen.
  const result = $('#demo-result', root);
  if (target && !result.hidden) requestAnimationFrame(() => result.scrollIntoView({ block: 'start' }));
}

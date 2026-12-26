// Faction loadout guide: editorial picks per sub-faction unit, each backed by
// the combat engine's count for the editor's aim point.
import { factionGuides, factionSides } from '../../data/faction-data.js';
import { enemies } from '../../data/combat-data.js';
import { pickerEnemyImages } from '../../data/selector-images.js';
import { stratagemIcons } from '../../data/stratagem-icons.js';
import { subfactionIcons } from '../../data/subfaction-icons.js';
import { factionStratagems, factionStratagemsCheckedAt } from '../../data/faction-stratagems.js';
import { personalWeapons } from '../../data/personal-weapons.js';
import { weaponImages } from '../../data/weapon-images.js';
// A url() inside a custom property resolves against the stylesheet, so pass an absolute URL.
const iconUrl = id => globalThis.location ? new URL(subfactionIcons[id].src, globalThis.location.href).href : subfactionIcons[id].src;
const iconSpan = (id, side, large = false) => subfactionIcons[id] ? html`<span class="subfaction-icon${large ? ' large' : ''}" data-tint="${side}" data-icon="${id}" style="--icon:url('${iconUrl(id)}')" aria-hidden="true"></span>` : '';
// A guide named after its enemies (Dragonroach · Hive Lord) shows each enemy's icon before its name.
const guideLabel = (guide, large = false) => guide.parts
  ? guide.parts.map((part, index) => html`${index ? ' · ' : ''}${iconSpan(part.icon, guide.side, large)}${T(part.name)}`)
  // English shows the guide's own English name: the shared dictionary gives every '기본' the same 'Standard'.
  : html`${iconSpan(guide.id, guide.side, large)}${lang === 'en' && guide.en ? guide.en : guide.name}`;
import { stratagemById } from '../../core/catalog.js';
import { recommend, findEnemy } from '../../core/factions.js';
import { num, unitOf, outcomeOf, countText, aimText, routeNotes, josa, stageCount, countsByStage } from '../../core/explain.js';
import { html, raw, render, $, badge, external } from '../dom.js';
import { L, T, lang } from '../../core/i18n.js';

let root, ctx;
const state = { guide: factionGuides[0].id, recsOpen: false };

const weaponIcon = id => html`<img class="strat-icon" style="width:34px;height:34px" src="${stratagemIcons[id]?.src}" alt="" loading="lazy">`;

function routeBlock(pick) {
  const { route, mode, approach } = pick;
  if (approach) {
    return html`<div class="callout"><h3>${approach.title} · ${countText(route, mode)} → ${L('제트팩 파괴로 처치', 'kill by destroying the jetpack')}</h3><p>${approach.tip}</p></div>
      <p class="note">${approach.condition}</p>
      <p class="faint" style="font-size:12.5px">${L(`제트팩 체력 ${num(route.target.hp)} · 장갑 ${num(route.target.armor)}. 관통·폭발 저항을 적용한 한 발의 폭발 피해 ${num(route.stages[0].damage.explosion)}${Number.isFinite(mode.innerRadius) ? ` (폭발 중심 ${num(mode.innerRadius)}m 안)` : ''}.`, `Jetpack health ${num(route.target.hp)} · armor ${num(route.target.armor)}. Explosion damage per shot after penetration and explosive resistance: ${num(route.stages[0].damage.explosion)}${Number.isFinite(mode.innerRadius) ? ` (within ${num(mode.innerRadius)}m of the blast center)` : ''}.`)} ${external(approach.source, L('위키 전술', 'Wiki tactic'))}</p>`;
  }
  // A blast that only reaches the main body through an immune part is a single-judgement estimate.
  const redirected = route.via === 'main' && route.target.exdr === 100 && route.stages.every(stage => stage.damage.direct === 0 && stage.damage.explosion === 0);
  const outcome = outcomeOf(route);
  return html`<div><p class="how" style="font-weight:700">${redirected ? L('본체 폭발 피해 · 단일 판정 가정', 'Main explosion damage · assumes one check per blast') : route.target.name} — ${countText(route, mode)} ${outcome.label}</p>
    ${redirected ? html`<p>${L(`‘${route.target.name}’${josa(route.target.name, ['은', '는']).slice(route.target.name.length)} 폭발 피해를 받지 않아, 폭발이 닿을 때마다 본체에 한 번 들어가는 피해만 반복한 값입니다. 이 부위를 노리는 게 가장 좋다는 뜻은 아닙니다.`, `The ${T(route.target.name)} takes no explosion damage, so this repeats only the damage that reaches main health once per blast. It does not mean this is the best part to aim for.`)}</p>` : aimText(route, mode).map(line => html`<p>${line}</p>`)}
    ${countsByStage(route) ? html`<p class="faint">${route.stages.map(stage => stageCount(stage, mode)).join(' → ')} ${route.target.copies > 1 ? '' : L('(장갑 제거 포함)', '(armor removal included)')}</p>` : ''}
    ${routeNotes(route, mode).length ? html`<ul class="notes" style="margin-top:6px">${routeNotes(route, mode).map(note => html`<li>${note}</li>`)}</ul>` : ''}</div>`;
}

// A wiki note that points 'below' at a block only the enemy page has: on this card it is in Enemies.
const hereNote = note => L(note.replace('아래 ‘왜 가능한가’에', '적 대응의 ‘왜 가능한가’에'), T(note).replace('below under ‘Why it works’', 'in Enemies under ‘Why it works’'));

// The reference time of a held flame stream on an advice pick, and whether it lights before the kill.
function streamReference({ streamRoute: route, streamMode: mode, enemy, weaponId }) {
  const lit = route.ignitedAt != null && route.ignitedAt <= route.seconds;
  return html`<p>${L(`참고: 같은 부위(${route.target.name})에 불길을 계속 맞히면 약 ${num(route.hits)}초 걸립니다(${outcomeOf(route).label}). ${lit ? '불은 그보다 먼저 붙습니다.' : '불이 붙기 전에 죽을 수 있습니다.'}`,
    `Reference: flames held on the same part (${T(route.target.name)}) take about ${num(route.hits)} s (${outcomeOf(route).label.toLowerCase()}). ${lit ? 'It catches fire before that.' : 'It may die before it catches fire.'}`)}</p>
    <div class="links"><a class="button small" href="#/enemy/${enemy.id}?w=${weaponId}&m=${mode.id}" aria-label="${L(`적 대응에서 자세히 · ${enemy.name}`, `Full details in Enemies · ${T(enemy.name)}`)}">${L('적 대응에서 자세히 →', 'Full details in Enemies →')}</a></div>`;
}
function pickRow(unit, choice, index) {
  const pick = recommend(unit, choice);
  const weapon = stratagemById.get(pick.weaponId);
  if (pick.adviceOnly) {
    return html`<details class="pick"><summary><span class="rank-num">${index + 1}</span>${weaponIcon(weapon.id)}
      <span><b>${weapon.name}</b><small>${pick.pick.label}</small></span>
      <span class="pick-result">${pick.streamRoute ? html`<b>${num(pick.streamRoute.hits)}<small style="display:inline;font-size:12px;color:var(--text-3)">${unitOf(pick.streamMode, pick.streamRoute.hits).unit}</small></b><small>${badge(L('참고', 'Reference'), 'outline')}</small>` : pick.pick.shownHits ? html`<b>${num(pick.pick.shownHits)}<small style="display:inline;font-size:12px;color:var(--text-3)">${L('발', pick.pick.shownHits === 1 ? ' shot' : ' shots')}</small></b><small>${badge(outcomeOf({ outcome: 'kill', target: {} }).label, outcomeOf({ outcome: 'kill', target: {} }).tone)}</small>` : html`${badge(L('전술 안내', 'Tactic'), 'accent')}<small class="faint">${L('횟수 미표시', 'No count shown')}</small>`}</span></summary>
      <div class="pick-body"><p class="how">${pick.pick.note}</p><p class="note">${pick.pick.limitation}</p>${pick.streamRoute ? streamReference(pick) : ''}</div></details>`;
  }
  const { route, mode, reference, tactic, enemy, alternatives, profile } = pick;
  // The headline count: a wiki tactic's own count (tactic.hits, or a wiki reference below the single-part count) comes
  // before the single-part calculation (user request 2026-11-27: Vox Engine Leveller and Solo Silo 1, Fleshmob 4).
  // A wiki reference that needs no more hits than the single-part count also gives the result (user decision 2026-12-22:
  // the Leveller kills a Vox Engine in one, where the single-part count stops at a bleed-out).
  const byReference = Boolean(reference && route && reference.hits <= route.hits);
  const shownHits = tactic?.hits ?? (byReference ? reference.hits : route?.hits);
  const unitWord = unitOf(mode, shownHits).unit;
  const outcome = route ? outcomeOf(tactic?.hits != null || byReference ? { ...route, outcome: reference?.outcome ?? route.outcome } : route) : null;
  const shield = enemy.shield?.partial ? L('조종사 보호막과 기체를 구분하세요. 아래 기체 부위는 보호막 밖 경로입니다.', 'Tell the pilot\'s shield apart from the machine. The machine parts below are routes outside the shield.')
    : enemy.shield ? L(`${enemy.shield.kind === 'energy' ? '보호막을' : '방패를'} 제거·우회한 상태 기준입니다. 그 공격은 횟수에 넣지 않습니다.`, `Assumes the shield has been removed or bypassed; those attacks are not counted.`) : '';
  const advice = tactic || (reference ? { title: L(`${reference.target} 명중 시 ${num(reference.hits)}${unitWord} ${outcomeOf({ outcome: reference.outcome, target: {} }).label}`, `${num(reference.hits)}${unitOf(mode, reference.hits).unit} on ${T(reference.target)} · ${outcomeOf({ outcome: reference.outcome, target: {} }).label}`), body: hereNote(reference.note), source: reference.source } : null);
  return html`<details class="pick"><summary><span class="rank-num">${index + 1}</span>${weaponIcon(weapon.id)}
    <span><b>${weapon.name}</b><small>${profile.modes.length > 1 ? html`${mode.name} · ` : ''}${pick.pick?.label || ''}</small></span>
    <span class="pick-result">${route ? html`<b>${num(shownHits)}<small style="display:inline;font-size:12px;color:var(--text-3)">${unitWord}${route.lowerBound ? '+' : ''}</small></b><small>${badge(outcome.label, outcome.tone)}</small>` : badge(mode.unsupported ? L('계산 미지원', 'Not supported') : L('계산 보류', 'Not calculated'), 'unknown')}</span></summary>
    <div class="pick-body">
      ${pick.pick?.note ? html`<p class="how">${pick.pick.note}</p>` : ''}
      ${shield ? html`<p class="note" style="color:var(--bleed)">${shield}</p>` : ''}
      ${advice ? html`<div class="callout info"><h3>${advice.title}</h3><p>${advice.body} ${external(advice.source, L('위키 항목', 'Wiki page'))}</p></div>` : ''}
      ${route ? (advice ? html`<details class="disclosure"><summary>${route.accumulated ? L('누적 처치 계산 보기', 'Cumulative kill calculation') : L('단일 부위 계산 보기', 'Single-part calculation')}</summary><div>${routeBlock(pick)}</div></details>` : routeBlock(pick)) : html`<p>${mode.unsupported || L('확인된 처치 경로가 없어 계산을 보류했습니다.', 'No verified kill route, so it was not calculated.')}</p>`}
      ${!advice && alternatives.length ? html`<details class="disclosure"><summary>${L(`다른 조준 위치 ${alternatives.length}곳`, `${alternatives.length} other aim ${alternatives.length === 1 ? 'point' : 'points'}`)}</summary><div>${alternatives.map(other => routeBlock({ ...pick, route: other, approach: null }))}</div></details>` : ''}
      <div class="links"><a class="button small" href="#/enemy/${enemy.id}?w=${weapon.id}&m=${mode.id}" aria-label="${L(`적 대응에서 자세히 · ${enemy.name} · ${weapon.name}`, `Full details in Enemies · ${T(enemy.name)} · ${T(weapon.name)}`)}">${L('적 대응에서 자세히 →', 'Full details in Enemies →')}</a></div>
      ${pick.approach ? html`<p class="faint" style="font-size:12.5px">${L('적 대응 화면은 선택 부위에 직접 맞히는 기준이라, 위의 정면 폭발 계산(제트팩 직격 제외)과 다를 수 있습니다.', 'The Enemies screen counts direct hits on the chosen part, so it can differ from the frontal-blast math above (which leaves out direct hits on the jetpack).')}</p>` : ''}
    </div></details>`;
}

// Recommended loadout for the whole faction (faction-stratagems.js; stratagems and some gear): one card per
// pick, alternatives joined by "or" (named 'loadout' at the user's request, 2026-11-23).
function stratagemPicks(side) {
  const recs = factionStratagems[side.id];
  if (!recs) return '';
  const item = entry => {
    if (entry.gear) {
      const weapon = personalWeapons.find(w => w.id === entry.gear);
      return html`<a href="#/gear/${weapon.id}">${weaponImages[weapon.id] ? html`<img class="strat-icon gear-icon" src="${weaponImages[weapon.id].src}" alt="" loading="lazy">` : ''}${weapon.name}</a>`;
    }
    const stratagem = stratagemById.get(entry);
    return html`<a href="#/arsenal/${stratagem.id}">${weaponIcon(stratagem.id)}${stratagem.name}</a>`;
  };
  // Folds like the enemy view's panels and starts closed (user decision 2026-11-23); the choice stays while
  // switching factions (state.recsOpen).
  return html`<details class="panel fold strat-recs" data-side="${side.id}" data-recs ${state.recsOpen ? raw('open') : ''}><summary><h2>${L(`${side.name} 추천 로드아웃`, `Recommended loadout vs ${T(side.name)}`)}</h2></summary>
    <div class="rec-grid">${recs.picks.map(pick => html`<article class="rec${pick.best ? ' best' : ''}">
      <div class="rec-items">${pick.items.map((entry, i) => html`${i ? html`<span class="faint">${L('또는', 'or')}</span>` : ''}${item(entry)}`)}</div>
      <div class="rec-tags">${pick.best ? badge(L('가장 추천', 'Top pick'), 'accent') : ''}${pick.tags.map(tag => badge(tag, 'outline'))}</div>
      <p>${pick.note}</p></article>`)}</div>
    ${recs.note ? html`<p class="note">${recs.note}</p>` : ''}
    <p class="faint" style="font-size:12.5px">${L(`플레이어 경험에 따른 추천입니다(${factionStratagemsCheckedAt} 기준).`, `Recommendations from player experience (as of ${factionStratagemsCheckedAt}).`)}</p></details>`;
}

function unitCard(unit) {
  const enemy = findEnemy(unit.enemy);
  const base = enemies.find(item => item.id === unit.base);
  const photo = pickerEnemyImages[enemy.id];
  return html`<article class="panel unit">
    <header class="unit-head">${photo?.src ? html`<img src="${photo.src}" alt="" width="${photo.width}" height="${photo.height}" loading="lazy" decoding="async">` : html`<span></span>`}
      <div><h3>${unit.name || enemy.name}</h3>${base ? html`<span class="base">${L(`일반 ${josa(base.name, ['과', '와'])} 비교`, `Compared with the regular ${T(base.name)}`)}</span>` : ''}<p>${unit.change}</p>
      <p class="sources" style="margin-top:6px">${external(enemy.source, L('위키 항목', 'Wiki page'), T(unit.name || enemy.name))}${enemies.some(item => item.id === enemy.id) ? html`<a class="ext" href="#/enemy/${enemy.id}" aria-label="${L(`적 대응 · ${unit.name || enemy.name}`, `Enemies · ${T(unit.name || enemy.name)}`)}">${L('적 대응', 'Enemies')}</a>` : ''}</p></div>
    </header>
    <div>${unit.weapons.map((choice, index) => pickRow(unit, choice, index))}</div>
  </article>`;
}

function renderView() {
  const guide = factionGuides.find(item => item.id === state.guide);
  const side = factionSides.find(item => item.id === guide.side);
  render($('#faction-body', root), html`
    <div class="segmented faction-sides" role="group" aria-label="${L('진영', 'Faction')}">${factionSides.map(item => html`<button class="faction-side" type="button" data-side="${item.id}" aria-pressed="${item.id === side.id}"><img src="${item.icon}" alt="">${item.name}</button>`)}</div>
    <div class="chips" role="group" aria-label="${L('세력', 'Enemy force')}">${factionGuides.filter(item => item.side === side.id).map(item => html`<button class="chip subfaction-chip" type="button" data-guide="${item.id}" aria-pressed="${item.id === guide.id}">${guideLabel(item)}</button>`)}</div>
    <section class="panel guide-intro" data-side="${side.id}">${lang === 'en' ? '' : html`<span class="en">${guide.en}</span>`}<h2>${guideLabel(guide, true)}</h2><p>${guide.intro}</p>
      ${guide.coverage ? html`<p class="note">${guide.coverage}</p>` : ''}
      <p class="sources">${external(guide.source, L('위키 항목', 'Wiki page'))}<span>${L(`주요 유닛 ${guide.units.length}종`, `${guide.units.length} key units`)}</span></p></section>
    ${stratagemPicks(side)}
    <div class="units">${guide.units.map(unitCard)}</div>`);
}

export function mount(container, context) {
  root = container; ctx = context;
  render(root, html`<div class="page-head"><div><div class="eyebrow">Loadout Brief</div><h1>${L('팩션 추천', 'Faction picks')}</h1><p>${L('세력별 주요 유닛과, 조준이 쉽고 다루기 편한 순서로 고른 지원 무기입니다. 가장 적은 탄수 순위가 아닙니다.', 'Key units of each enemy force, with support weapons picked in order of how easy they are to aim and handle — not a fewest-shots ranking.')}</p></div></div>
    <div id="faction-body"></div>
    <p class="faint" style="font-size:12.5px;margin-top:20px">${L('조준 난도·폭발 활용·충전과 재장전 부담을 고려한 입문자용 추천입니다. 고난이도 기준이며 실시간 패치와 연동되지 않습니다.', 'Beginner-friendly picks that weigh aiming difficulty, use of explosions, and charge and reload burden. Based on high difficulties and not linked to live patches.')}</p>`);
  // <details> toggle does not bubble: listen in the capture phase.
  root.addEventListener('toggle', event => { if (event.target.matches?.('[data-recs]')) state.recsOpen = event.target.open; }, true);
  root.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (!target) return;
    if (target.dataset.side) ctx.go({ view: 'factions', id: factionGuides.find(item => item.side === target.dataset.side).id });
    else if (target.dataset.guide) ctx.go({ view: 'factions', id: target.dataset.guide });
  });
}

export function update(route) {
  state.guide = factionGuides.some(item => item.id === route.id) ? route.id : state.guide;
  // Record the first guide too. Returning to a bare #/factions otherwise keeps the
  // guide we just left, even though Back moved to the previous history entry.
  if (route.id !== state.guide) ctx.replace({ view: 'factions', id: state.guide });
  const active = document.activeElement;
  const focus = root.contains(active) && active.matches(':focus-visible')
    ? active.hasAttribute('data-guide') ? 'guide' : active.hasAttribute('data-side') ? 'side' : null
    : null;
  renderView();
  if (focus) $(`button[data-${focus}][aria-pressed="true"]`, root)?.focus({ preventScroll: true });
}

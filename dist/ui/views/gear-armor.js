// Armor tab of the gear view: body armor grouped by passive.
//   #/gear?tab=armor&w=<light|medium|heavy>&p=<passive,passive>&a=<armor>&q=<text>   (p: show these passives; a: scroll to and mark one set; q: search all sets)
// Loaded on demand by gear.js and by the warbond item pane (armorDetail).
import { armors, armorPassives, armorWeights } from '../../data/armor.js';
import { armorImages } from '../../data/armor-images.js';
import { passiveGameIcons } from '../../data/game-ui-icons.js';
import { warbonds } from '../../data/warbond-list.js';
import { num } from '../../core/explain.js';
import { helldiverStats } from '../../data/game-catalog.js';
import { search, personalNames, collabKeywords } from '../../core/search.js';
import { html, render, $, $$, badge, external, icon } from '../dom.js';
import { L, lang } from '../../core/i18n.js';

export const WEIGHT_IDS = armorWeights.map(weight => weight.id);
export const armorById = id => armors.find(armor => armor.id === id) ?? null;
const weightName = id => armorWeights.find(weight => weight.id === id)?.name ?? id;
const warbondById = new Map(warbonds.map(warbond => [warbond.id, warbond]));
const unconfirmed = () => html`<span class="dim">${L('미확인', 'Unconfirmed')}</span>`;

// What the Scout passive's shorter detection range means in metres: the wiki Stealth page
// (revision 142153) gives a Trooper spotting a standing Helldiver at 50 m by day and 40 m at night.
const STEALTH_PAGE = 'https://helldivers.wiki.gg/wiki/Stealth';
const DETECTION = { day: 50, night: 40 };
// Field tips under the effects (Namu Wiki facts the wiki lacks), then the Scout example.
const passiveTips = passive => passive.tips ? html`<p class="info-tips-label">${L('실전 팁', 'Field tips')}</p><ul class="armor-effects">${(lang === 'en' ? passive.tipsEn : passive.tips).map(line => html`<li>${line}</li>`)}</ul>` : '';
function passiveNote(passive) {
  if (passive.id !== 'scout') return passiveTips(passive);
  const cut = Number(/by (\d+)%/.exec(passive.effects.map(effect => effect.en).join(' '))?.[1]);
  if (!cut) return '';
  const day = num(Math.round(DETECTION.day * (100 - cut)) / 100), night = num(Math.round(DETECTION.night * (100 - cut)) / 100);
  return html`${passiveTips(passive)}<p class="passive-note">${L(`예: 트루퍼는 서 있는 헬다이버를 낮에 약 ${DETECTION.day}m, 밤에 약 ${DETECTION.night}m에서 알아챕니다. 정찰 패시브를 입으면 이 거리가 약 ${day}m, ${night}m로 줄어듭니다. 웅크리거나 엎드리면 더 가까이 가도 들키지 않습니다.`,
    `Example: a Trooper spots a standing Helldiver at about ${DETECTION.day} m by day and ${DETECTION.night} m at night. With the Scout passive that drops to about ${day} m and ${night} m. Crouching or lying prone lets you get closer still.`)} ${external(STEALTH_PAGE, L('위키 Stealth', 'Wiki Stealth'))}</p>`;
}

// The game's effect line, then the exact value from the wiki Explanation where the line is vague ('higher armor rating' = +50).
const effectLine = effect => html`<li>${effect.name}${effect.exact ? html` <b class="armor-exact">${L(effect.exact, effect.exactEn)}</b>` : ''}</li>`;

function picture(file, cls, alt = '') {
  const image = armorImages[file];
  return image ? html`<img class="${cls}" src="${image.src}" alt="${alt}" width="${image.width}" height="${image.height}" loading="lazy" decoding="async">` : '';
}

// A passive's icon: the game's own (game-ui-icons.js, user request 2026-12-07), else the wiki's.
function passiveIcon(passive, cls) {
  const game = passiveGameIcons[passive.id];
  return game ? html`<img class="${cls}" src="${game.src}" alt="" width="${game.width}" height="${game.height}" loading="lazy" decoding="async">` : picture(passive.icon, cls);
}

function cost(armor) {
  if (armor.costStatus === 'exclusive') return L('한정 지급', 'Exclusive');
  if (!armor.cost) return null;
  const amount = num(armor.cost.amount);
  return armor.cost.unit === 'Medals' ? L(`${amount} 메달`, `${amount} medals`) : armor.cost.unit === 'SC' ? `${amount} SC` : `$${amount}`;
}

function source(armor) {
  const s = armor.source, price = cost(armor);
  if (s.kind === 'warbond') {
    const warbond = warbondById.get(s.warbondId);
    return html`<a href="#/warbonds/${s.warbondId}?item=armor%2F${armor.id}">${warbond.name}</a>${s.page ? L(` · ${s.page}페이지`, ` · page ${s.page}`) : ''}${price ? ` · ${price}` : ''}`;
  }
  return html`${s.name}${price ? ` · ${price}` : ''}`;
}

// The set opened from a warbond (#/gear?tab=armor&a=<id>); marked until the list is re-rendered.
let focus = '';

const stat = (label, value) => html`<div><dt>${label}</dt><dd>${value != null ? num(value) : unconfirmed()}</dd></div>`;

function armorCard(armor) {
  return html`<li class="armor-item" id="armor-item-${armor.id}" data-weight="${armor.weight}" data-armor-open="${armor.id}" tabindex="0" role="button" aria-label="${armor.name} ${L('자세히 보기', 'details')}" ${armor.id === focus ? 'data-focus' : ''}>
    <span class="armor-art">${picture(armor.image, '', '') || html`<span class="faint">${armor.code || ''}</span>`}</span>
    <div class="armor-body">
      <div class="armor-title"><h4>${armor.name}</h4>${badge(weightName(armor.weight), `outline weight-${armor.weight}`)}</div>
      ${lang === 'en' || armor.name === armor.en ? '' : html`<p class="en">${armor.en}</p>`}
      <dl class="stat-row armor-stats">${stat(L('장갑', 'Armor'), armor.armorRating)}${stat(L('속도', 'Speed'), armor.speed)}${stat(L('스태미나 회복', 'Stamina regen'), armor.staminaRegen)}</dl>
      <p class="armor-source">${source(armor)}</p>
    </div>
  </li>`;
}

function passiveSection(passive, list) {
  return html`<section class="armor-passive" id="armor-${passive.id}" aria-labelledby="armor-${passive.id}-title">
    <header class="armor-passive-head">
      <span class="armor-passive-icon">${passiveIcon(passive, '')}</span>
      <div><h3 id="armor-${passive.id}-title" tabindex="-1">${passive.name}</h3>${lang === 'en' || passive.name === passive.en ? '' : html`<p class="en">${passive.en}</p>`}</div>
      <span class="armor-passive-count">${L(`${list.length}종`, `${list.length} ${list.length === 1 ? 'set' : 'sets'}`)}</span>
    </header>
    <ul class="armor-effects">${passive.effects.map(effectLine)}</ul>${passiveNote(passive)}
    <ul class="armor-list">${list.map(armorCard)}</ul>
  </section>`;
}

/** One armor set in the warbond item pane, in the same shape as the weapon and stratagem details. */
export function armorDetail(armor, { header = null, titleId = 'sheet-title', inGear = false } = {}) {
  const passive = armorPassives.find(item => item.id === armor.passive);
  const row = (label, value, caption = '') => html`<div><dt>${label}</dt><dd class="${value == null ? 'dim' : ''}">${value != null ? num(value) : unconfirmed()}</dd>${caption ? html`<div class="caption">${caption}</div>` : ''}</div>`;
  return html`${header}
  <div class="sheet-content">
    <div class="armor-detail-art">${picture(armor.image, '', '') || html`<span class="faint">${armor.code || ''}</span>`}</div>
    <div class="detail-id"><div><h2 id="${titleId}">${armor.name}</h2>${lang === 'en' || armor.name === armor.en ? '' : html`<p>${armor.en}</p>`}
      <div class="chips" style="margin-top:6px">${badge(weightName(armor.weight), `outline weight-${armor.weight}`)}${passive ? badge(passive.name, 'accent') : ''}</div></div></div>
    <dl class="detail-grid">
      ${row(L('장갑 등급', 'Armor rating'), armor.armorRating, L('높을수록 덜 다칩니다', 'Higher means less damage taken'))}
      ${row(L('속도', 'Speed'), armor.speed)}
      ${row(L('스태미나 회복', 'Stamina regen'), armor.staminaRegen)}
      <div><dt>${L('얻는 곳', 'Where to get it')}</dt><dd class="dim">${source(armor)}</dd></div>
    </dl>
    ${passive ? html`<section class="block"><h3>${L('패시브', 'Passive')} · ${passive.name}</h3><ul class="armor-effects">${passive.effects.map(effectLine)}</ul>${passiveNote(passive)}</section>` : ''}
    ${inGear ? '' : html`<div class="links"><a class="button primary" href="#/gear?tab=armor&a=${armor.id}">${L('같은 패시브 방어구 보기', 'Armor with the same passive')}</a></div>`}
    <div class="sources">
      ${external(armor.wiki, L('위키 항목', 'Wiki page'))}
      ${armorImages[armor.image] ? external(`https://helldivers.wiki.gg/wiki/File:${encodeURIComponent(armor.image.replaceAll(' ', '_'))}`, L('이미지 원본', 'Image source')) : ''}
    </div>
  </div>`;
}

const passiveById = new Map(armorPassives.map(passive => [passive.id, passive]));
// The passive counts as a name, so its initials find it too ('ㄷㄱ' for 둔기 충격 완화), as they do the set's own name.
const searchFields = armor => ({ names: [...personalNames(armor), passiveById.get(armor.passive)?.name, passiveById.get(armor.passive)?.en].filter(Boolean), text: [warbondById.get(armor.source.warbondId)?.name].filter(Boolean), keywords: collabKeywords(armor.source.warbondId) });

/** Renders the armor tab into panel. state.weight and state.passive (comma list) filter ('' = all); state.focus marks one set.
 *  state.q searches every set (as the gear browser searches every group), still grouped by passive. */
// The Helldiver's own numbers from the game files (data/game-catalog.js, user decision 2026-12-02), above the armor
// list: what the armor's speed and stamina regen work on. Folded, under the search.
// The three weights (user request 2026-12-03): rating / speed / stamina regen as the armor screen shows them, and the
// game code's constants for them (HD2 project 게임코드표.json 방어구_무게등급, game build 26568081): speed multiplier
// 1.1 / 1.0 / 0.9 and stamina multiplier 0.75 / 1.0 / 1.5 (regen shown = 100 x (2 - it)), damage taken 1.25 / 1.00 /
// 0.75 (its armor damage curve, the same as the wiki's 1.5 - rating / 200). The game's Helldiver values are medium
// armor's (multiplier 1.0). The stamina multiplier drains stamina faster: sprint time and the time to refill are the
// base divided by it. A test video (HellLab, 'Extra Padding vs Oxygenator', 2026-05-20, user request 2026-12-03) bears
// both out: medium armor sprints 126 m in about 23 s (5.47 m/s) and refills in 7 s; heavy sprints about 79 m in 16 s
// (4.9 m/s) and refills in about 5.1 s (here 15.3 s and 4.7 s). Light armor is not in the video.
const BASE_WEIGHTS = [['light', L('경량', 'Light'), 50, 550, 125, 1.1, 0.75, 1.25], ['medium', L('일반', 'Medium'), 100, 500, 100, 1, 1, 1], ['heavy', L('중량', 'Heavy'), 150, 450, 50, 0.9, 1.5, 0.75]];
let baseWeight = 'medium';
function helldiverRows(weight) {
  const [, , rating, , , speedMul, staminaMul, taken] = BASE_WEIGHTS.find(([id]) => id === weight);
  const d = helldiverStats, st = d.stamina, pc = v => `${num(Math.round(v * 10000) / 100)}%`, r2 = v => Math.round(v * 100) / 100;
  const sp = Object.fromEntries(Object.entries(d.speed).map(([k, v]) => [k, k === 'direction_factor' ? v : r2(v * speedMul)]));
  const rt = v => num(r2(v / staminaMul));
  // A part's share of a hit times the armor's damage taken; armor of 100 or less leaves the head at its share (wiki
  // Helldiver page, Full Armor Table: the head stays 150% at 50 and 100, 112.5% at 150).
  const [head, body, arm] = [d.parts.head, d.parts.body, d.parts.arm].map(([, share]) => share);
  // The seven ways of moving, one cell each on one line (user request 2026-12-08), in place of the cells that put two or
  // three speeds together.
  const side = L(`옆·뒤로 ${num(sp.direction_factor)}배`, `x${num(sp.direction_factor)} sideways or back`);
  const speeds = [
    [L('질주', 'Sprint'), sp.sprint, L(`속도 배율 ×${num(speedMul)}`, `speed multiplier ×${num(speedMul)}`)],
    // Its own cell (user request 2026-12-03), no longer a note under Sprint.
    [L('지쳤을 때 질주', 'Sprint when exhausted'), sp.sprint_exhausted, L('기력이 다한 뒤', 'once stamina runs out')],
    [L('조깅', 'Jog'), sp.jog, side],
    [L('걷기', 'Walk'), sp.walk, side],
    [L('앉아서', 'Crouched'), sp.crouch_walk, L(`앉아서 질주 ${num(sp.crouch_sprint)}`, `crouched sprint ${num(sp.crouch_sprint)}`)],
    [L('엎드려', 'Prone'), sp.prone, ''],
    [L('수영', 'Swimming'), sp.swim, ''],
  ];
  // Several values in one cell, each with its name in small type (user request 2026-12-08): '서서7초 · 앉아서6초'.
  const named = (items, unit = '') => html`${items.map(([label, value], i) => html`${i ? ' · ' : ''}<small class="dd-name">${label}</small>${value}${unit ? html`<small>${unit}</small>` : ''}`)}`;
  // Laid out by topic (user request 2026-12-08): health and damage taken side by side, overall over by part; then what an
  // injury does, across; then movement; then stamina.
  const rows = [
    [L('체력', 'Health'), num(d.health), '', L('화염 피해 50% · 가스 피해 130%', 'fire damage 50% · gas damage 130%')],
    [L('받는 피해', 'Damage taken'), `×${num(taken)}`, '', L(`장갑 등급 ${rating}`, `armor rating ${rating}`)],
    [L('부위 체력', 'Part health'), named([[L('머리', 'Head'), num(d.parts.head[0])], [L('몸통', 'Torso'), num(d.parts.body[0])], [L('팔', 'Arm'), num(d.parts.arm[0])], [L('다리', 'Leg'), num(d.parts.leg[0])]]), '', L('서보 보조 방어구는 팔 52 · 다리 67', 'Servo-Assisted armor: arm 52 · leg 67')],
    [L('부위별 받는 피해', 'Damage taken by part'), named([[L('머리', 'Head'), pc(head * Math.min(1, taken))], [L('몸통', 'Torso'), pc(body * taken)], [L('팔다리', 'Limbs'), pc(arm * taken)], [L('폭발', 'Explosions'), pc(d.explosive * taken)]]), '', L('엎드리거나 쓰러져 있으면 폭발 피해가 90% 줄어듭니다', 'Prone or ragdolled, explosive damage drops by 90%')],
    // What breaking a part does (wiki Helldiver page, Tactical Information), each part named in small type.
    [L('부상', 'Injury'), named([[L('머리', 'Head'), L('사망', 'death')], [L('몸통', 'Torso'), L('출혈 초당 10', 'bleeds 10/s')], [L('팔', 'Arm'), L('조준 흔들림 및 투척 거리 감소', 'more sway, shorter throws')], [L('다리', 'Leg'), L('속도 저하 및 기력 0', 'slower, stamina 0')]]), '', L('몸통은 각성제를 쓸 때까지 피를 흘리고, 투척 거리는 오른팔만 줄어들며, 다리를 다치면 기력이 0인 채 차지 않습니다', 'the torso bleeds until a stim; only the right arm throws shorter; with a hurt leg stamina stays at 0')],
    [L('기력(질주)', 'Stamina (sprint)'), rt(st.sprint_duration), L('초', 's'), L(`점프 ${pc(st.cost_jump)} · 다이브 ${pc(st.cost_dodge)} · 슬라이드 ${pc(st.cost_slide)}`, `jump ${pc(st.cost_jump)} · dive ${pc(st.cost_dodge)} · slide ${pc(st.cost_slide)}`)],
    [L('기력 회복', 'Stamina regen'), named([[L('서서', 'Standing'), rt(st.recover_time_standing)], [L('앉아서', 'Crouched'), rt(st.recover_time_crouching)], [L('엎드려', 'Prone'), rt(st.recover_time_prone)]], L('초', 's')), '', L(`다 차는 시간(${num(st.recover_delay)}초 쉰 뒤부터). 기력이 닳는 속도와 차는 속도 ×${num(staminaMul)}`, `to full (after a ${num(st.recover_delay)} s pause). stamina drains and refills at ×${num(staminaMul)}`)],
  ];
  const cell = ([label, value, unit, caption]) => html`<div><dt>${label}</dt><dd>${value}${unit ? html`<small>${unit}</small>` : ''}</dd>${caption ? html`<div class="caption">${caption}</div>` : ''}</div>`;
  return html`<div class="segmented" role="group" aria-label="${L('방어구 무게', 'Armor weight')}">${BASE_WEIGHTS.map(([id, label, a, s, r]) => html`<button type="button" data-base-weight="${id}" aria-pressed="${id === weight}">${label}(${a}/${s}/${r})</button>`)}</div>
    <div class="armor-base-grids">
      <dl class="detail-grid">${rows.slice(0, 4).map(cell)}</dl>
      <dl class="detail-grid armor-injury">${cell(rows[4])}</dl>
      <dl class="detail-grid armor-speeds" aria-label="${L('이동 속도', 'Movement speed')}">${speeds.map(([label, value, caption]) => cell([label, num(value), 'm/s', caption]))}</dl>
      <dl class="detail-grid">${rows.slice(5).map(cell)}</dl>
    </div>`;
}
function helldiverBase() {
  return html`<details class="disclosure armor-base"><summary>${L('헬다이버 기본 수치', 'Helldiver base stats')}</summary><div class="armor-base-body">${helldiverRows(baseWeight)}</div></details>`;
}

export function renderArmor(panel, { state, onChange, onOpen = null }) {
  focus = state.focus || '';
  // The search box is drawn once and kept, so typing does not lose focus when the list below redraws.
  if (!$('#armor-q', panel)) {
    render(panel, html`<div class="arsenal-tools armor-tools">
        <div class="row"><label class="field">${icon('search', 18)}<span class="sr-only">${L('방어구 검색', 'Search armor')}</span><input class="input" id="armor-q" type="search" placeholder="${L('이름·코드·패시브 검색 — 초성도 됩니다 (예: ㅈㅅ, B-01)', 'Search by name, code or passive (e.g. Tactical, B-01)')}" autocomplete="off"></label></div>
        <div id="armor-filters" class="arsenal-tools" style="margin:0"></div>
      </div>
      ${helldiverBase()}
      <div id="armor-results"></div>`);
    $('#armor-q', panel).addEventListener('input', event => { state.q = event.target.value; state.focus = ''; onChange(); });
    $('.armor-base', panel).addEventListener('click', event => {
      const button = event.target.closest('[data-base-weight]');
      if (!button) return;
      baseWeight = button.dataset.baseWeight;
      render($('.armor-base-body', panel), helldiverRows(baseWeight));
    });
  }
  const input = $('#armor-q', panel);
  if (input.value !== (state.q || '')) input.value = state.q || '';
  const q = (state.q || '').trim();
  const shown = armors.filter(armor => !state.weight || armor.weight === state.weight);
  // Every passive keeps its chip, dimmed with 0 when the weight has none of it, so the chips do not move as the weight
  // changes (user request 2026-12-08); picking a dimmed one lets the weight go.
  const chipGroups = armorPassives.map(passive => [passive, shown.filter(armor => armor.passive === passive.id)]);
  const groups = chipGroups.filter(([, list]) => list.length);
  // Several passives can be picked; one with no set in the chosen weight is let go.
  const picked = (state.passive || '').split(',').filter(id => groups.some(([passive]) => passive.id === id));
  state.passive = picked.join(',');
  const found = q ? search(armors, q, searchFields) : null;
  // Search results keep their passive groups, ordered by each group's best match.
  const visible = found ? armorPassives.map(passive => [passive, found.filter(armor => armor.passive === passive.id)]).filter(([, list]) => list.length).sort(([, a], [, b]) => found.indexOf(a[0]) - found.indexOf(b[0]))
    : picked.length ? groups.filter(([passive]) => picked.includes(passive.id)) : groups;
  // Weight buttons count within the picked passives (as the passive chips count within the weight);
  // one with nothing to show is dimmed, and picking it lets the passives it lacks go (above).
  const withPassive = armor => !picked.length || picked.includes(armor.passive);
  const countOf = id => armors.filter(armor => (!id || armor.weight === id) && withPassive(armor)).length;
  const setCount = visible.reduce((sum, [, list]) => sum + list.length, 0);
  render($('#armor-filters', panel), html`<div class="segmented" role="group" aria-label="${L('무게', 'Weight')}">
        <button type="button" data-weight="" aria-pressed="${!q && !state.weight}">${L('전체', 'All')} <span class="count">${countOf('')}</span></button>
        ${armorWeights.map(weight => html`<button type="button" class="${countOf(weight.id) ? '' : 'is-empty'}" data-weight="${weight.id}" aria-pressed="${!q && state.weight === weight.id}"><span class="dot"></span>${weight.name} <span class="count">${countOf(weight.id)}</span></button>`)}
      </div>
      ${q ? '' : html`<div class="chips armor-passive-filter" role="group" aria-label="${L('패시브', 'Passive')}"><button class="chip" type="button" data-passive="" aria-pressed="${!picked.length}">${L('전체', 'All')} <span class="count">${shown.length}</span></button>${chipGroups.map(([passive, list]) => html`<button class="chip ${list.length ? '' : 'is-empty'}" type="button" data-passive="${passive.id}" aria-pressed="${picked.includes(passive.id)}">${passiveIcon(passive, 'chip-passive-icon')}${passive.name} <span class="count">${list.length}</span></button>`)}</div>`}`);
  render($('#armor-results', panel), html`<div class="arsenal-meta"><span role="status">${q ? L(html`방어구 <b>${setCount}</b>종 표시 · 모든 방어구에서 검색`, html`Showing <b>${setCount}</b> armor sets · searching all armor`) : L(html`패시브 <b>${visible.length}</b>종 · 방어구 <b>${setCount}</b>종`, html`<b>${visible.length}</b> passives · <b>${setCount}</b> armor sets`)}</span></div>
    ${visible.length ? html`<div class="armor-passives">${visible.map(([passive, list]) => passiveSection(passive, list))}</div>` : html`<div class="empty"><h3>${L('맞는 방어구가 없습니다', 'No matching armor')}</h3><p>${L('검색어를 줄이거나 바꿔 보세요.', 'Try a shorter or different search.')}</p></div>`}`);
  const marked = focus && $(`#armor-item-${focus}`, panel);
  if (marked) requestAnimationFrame(() => marked.scrollIntoView({ block: 'center' }));
  // Picking a weight or passive leaves the search, as picking a group does in the gear browser.
  const leaveSearch = () => { state.q = ''; input.value = ''; };
  for (const button of $$('button[data-weight]', panel)) button.addEventListener('click', () => { state.weight = button.dataset.weight; state.focus = ''; leaveSearch(); onChange(); });
  // A set opens its details in the side sheet (click, Enter or Space).
  if (onOpen) for (const item of $$('[data-armor-open]', panel)) {
    item.addEventListener('click', event => { if (!event.target.closest('a')) onOpen(item.dataset.armorOpen); });
    item.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onOpen(item.dataset.armorOpen); } });
  }
  // Passive chips add or remove that passive from the filter; All shows every passive.
  for (const button of $$('button[data-passive]', panel)) button.addEventListener('click', () => {
    const id = button.dataset.passive;
    if (id && button.classList.contains('is-empty')) state.weight = '';
    state.passive = id ? (picked.includes(id) ? picked.filter(item => item !== id) : [...picked, id]).join(',') : '';
    state.focus = ''; onChange();
  });
}

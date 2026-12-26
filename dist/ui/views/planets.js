// Planet tab: environmental conditions, operation modifiers, biomes and status effects.
//   #/planets?tab=<dss|conditions|hazards|modifiers|biomes|time|status>&b=<id>   (no tab: the first, dss)   (b: scroll to and mark one card of that tab, e.g. a biome)
import { conditions, gloomLevels, specialEffects, operationModifiers, eventEffects, eventKinds, biomes, statusEffects, hazards, playablePlanetCount } from '../../data/planets.js';
import { planetTimeScales } from '../../data/planet-time.js';
import { biomeImages, hazardImages } from '../../data/planet-thumbnails.js';
import { hazardRenders, hazardThumbs } from '../../data/hazard-renders.js';
import { hazardScenes, sceneThumbs } from '../../data/hazard-scenes.js';
import { renderItems } from '../list.js';
import { html, render, raw, $, $$, badge, external, icon } from '../dom.js';
import { L, lang } from '../../core/i18n.js';
import { formatRoute } from '../../core/route.js';
import { indexedFields, scorer } from '../../core/search.js';
import { planetTabs } from '../../core/planet-tabs.js';

const TABS = planetTabs.map(([id, ko, en]) => ({ id, name: L(ko, en), icon: `tab-${id}` }));
const FACTIONS = [
  { id: null, name: L('공통', 'Any faction') },
  { id: 'terminid', name: L('테르미니드', 'Terminids') },
  { id: 'automaton', name: L('오토마톤', 'Automatons') },
  { id: 'illuminate', name: L('일루미닛', 'Illuminate') },
];
const state = { tab: 'dss', biome: '', planet: '', q: '', sector: '', reverse: false, timeSort: 'asc' };
let root, ctx;

const conditionById = new Map(conditions.map(item => [item.id, item]));
const biomeById = new Map(biomes.map(item => [item.id, item]));
// Every card id the b= parameter can mark (ids are unique across the planet data).
const focusIds = new Set([conditions, gloomLevels, specialEffects, operationModifiers, eventEffects, eventKinds, hazards, statusEffects, biomes].flat().map(item => item.id));
const text = (ko, en) => lang === 'en' ? en : ko;
const enLine = item => lang === 'en' || !item.name || item.name === item.en ? '' : html`<p class="en">${item.en}</p>`;
const title = item => item.name ? (lang === 'en' ? item.en : item.name) : item.en;

// Site-drawn line icons where the wiki has none (dom.js ICONS).
const ICON_OF = {
  'complex-stratagem-plotting': 'mod-callin', 'orbital-fluctuations': 'mod-cooldown', 'poor-intel': 'mod-intel', 'civilians-and-seaf': 'mod-civilians',
  'atmospheric-spores': 'mod-spores', 'roving-shriekers': 'mod-shriekers', 'gunship-patrols': 'mod-gunships', 'leviathan-blockade': 'mod-leviathan',
  'orbital-fluctuations-event': 'mod-cooldown', 'medical-supply-strain': 'ev-stims', 'pilot-shortage': 'ev-extraction', 'slower-eagle-rearm': 'ev-eagle',
  'light-gloom-cover': 'gloom', 'moderate-gloom-blanket': 'gloom', 'heavy-gloom-shroud': 'gloom', 'gloom-source': 'gloom',
};
// Environmental hazards show their game model's quarter view (hazard-renders.js, user request 2026-12-07), which opens
// all the model's pictures large, or else a square photo from their wiki page (hazard-images.js), in the icon slot.
// Lava and the Lava Geyser show game scenes instead (hazard-scenes.js, user request 2026-12-08), opened the same way.
// A model picture cut to fill its slot (the Sinkhole's mouth, user request 2026-12-15) fills it as the photos do.
const thumbOf = id => sceneThumbs[id] ?? hazardThumbs[id];
const hazardZoom = item => L(`${title(item)} 이미지 크게 보기`, `View ${title(item)} large`);
const effectIcon = item => thumbOf(item.id) ? html`<button class="info-icon render${sceneThumbs[item.id] || hazardThumbs[item.id]?.[3] ? ' photo' : ''}" type="button" data-hazard-pictures="${item.id}" aria-label="${hazardZoom(item)}" title="${hazardZoom(item)}"><img src="${thumbOf(item.id)[0]}" alt="" width="${thumbOf(item.id)[1]}" height="${thumbOf(item.id)[2]}" loading="lazy" decoding="async"><span class="zoom-mark" aria-hidden="true">${icon('expand', 12)}</span></button>`
  : hazardImages[item.id] ? html`<span class="info-icon photo"><img src="${hazardImages[item.id].src}" alt="" width="64" height="64" loading="lazy" decoding="async"></span>`
  : item.icon ? html`<span class="info-icon"><img src="${item.icon.src}" alt="" width="56" height="56" loading="lazy" decoding="async"></span>`
  : ICON_OF[item.id] ? html`<span class="info-icon drawn" aria-hidden="true">${icon(ICON_OF[item.id], 30)}</span>` : html`<span class="info-icon" aria-hidden="true"></span>`;

// Modifiers that bring an enemy link to its page on the Enemies tab (user request 2026-12-15).
const ENEMY_OF = { 'roving-shriekers': 'shrieker', 'gunship-patrols': 'gunship', 'leviathan-blockade': 'leviathan' };

function effectCard(item) {
  return html`<li class="info-item" id="planet-${item.id}" ${item.id === state.biome ? 'data-focus' : ''}>
    ${effectIcon(item)}
    <div class="info-body">
      <h3>${title(item)}</h3>${enLine(item)}
      ${item.description ? html`<p class="info-desc">${text(item.description, item.descriptionEn)}</p>` : ''}
      ${item.where === 'metropolis' ? html`<p class="info-detail">${L('도시(메트로폴리스) 지역에서만 나옵니다.', 'Only in Metropolis areas.')}</p>` : ''}
      ${(lang === 'en' ? item.detailEn : item.detail)?.map(line => html`<p class="info-detail">${line}</p>`) ?? ''}
      ${item.tips ? html`<p class="info-tips-label">${L('실전 팁', 'Field tips')}</p>${(lang === 'en' ? item.tipsEn : item.tips).map(line => html`<p class="info-detail">${line}</p>`)}` : ''}
      ${item.biomes?.length ? html`<p class="armor-source">${L('나오는 생물군계', 'Biomes')}: ${item.biomes.map((id, i) => html`${i ? ' · ' : ''}<a href="#/planets?tab=biomes&b=${id}">${biomeById.get(id) ? title(biomeById.get(id)) : id}</a>`)}</p>` : ''}
      ${item.wiki || ENEMY_OF[item.id] ? html`<p class="armor-source">${item.wiki ? external(item.wiki, L('위키 항목', 'Wiki page'), String(title(item))) : ''}${ENEMY_OF[item.id] ? html`<a class="ext"${item.wiki ? raw(' style="margin-left:14px"') : ''} href="#/enemy/${ENEMY_OF[item.id]}" aria-label="${L(`적 대응 · ${String(title(item))}`, `Enemies · ${String(title(item))}`)}">${L('적 대응', 'Enemies')}</a>` : ''}</p>` : ''}
    </div>
  </li>`;
}

function conditionsTab() {
  return html`<p class="lede-note">${L('행성마다 붙는 날씨·지형 효과입니다. 같은 생물군계라도 행성에 따라 다를 수 있습니다. 폭풍·지진·유성처럼 잠깐씩 일어났다 멎는 효과는 임무를 시작하고 최소 5분이 지나야 처음 일어나고, 끝난 뒤에는 5분마다 다시 일어납니다.', 'Weather and terrain effects attached to each planet. Planets of the same biome can differ. Effects that come and go, such as storms, tremors and meteors, first strike at least 5 minutes into the mission and return every 5 minutes after each one ends.')}</p>
    <ul class="info-list">${conditions.map(effectCard)}</ul>
    <h2 class="planet-sub">${L('글룸', 'The Gloom')}</h2>
    <p class="lede-note">${L('글룸에 덮인 행성의 물류 효과입니다. 단계가 높을수록 탈출이 늦어지고 이글 재무장이 느려집니다.', 'Logistics effects on planets covered by the Gloom. Higher levels slow extraction and Eagle rearm more.')}</p>
    <ul class="info-list">${gloomLevels.map(effectCard)}</ul>
    <h2 class="planet-sub">${L('엑소스톰', 'Exostorms')}</h2>
    <p class="lede-note">${L('일루미닛 세력 행성에서만 생기는 폭풍입니다. 시간이 지날수록 1단계에서 3단계로 강해집니다.', 'Storms that only rise on Illuminate planets, growing from class 1 to class 3 over time.')}</p>
    <ul class="info-list">${specialEffects.filter(item => item.id.startsWith('exostorm')).map(effectCard)}</ul>
    <h2 class="planet-sub">SEAF</h2>
    <p class="lede-note">${L('슈퍼 지구 세력의 지원 효과로, 어느 세력의 행성에서든 붙을 수 있습니다.', 'A Super Earth support effect that can appear on a planet of any faction.')}</p>
    <ul class="info-list">${specialEffects.filter(item => item.id === 'heavy-seaf-presence').map(effectCard)}</ul>`;
}

// Democracy Space Station: the first planet tab (user request 2026-11-24).
function dssTab() {
  return html`<p class="lede-note">${L('헬다이버들이 투표로 옮기는 슈퍼 지구의 우주 정거장입니다. 정거장이 머무는 행성에는 기본 효과 2개가 늘 붙고, 기부로 충전한 전술 행동이 24시간 동안 켜집니다.', 'A Super Earth space station the Helldivers move by vote. The planet it orbits always gets its two base effects, plus a Tactical Action charged by donations for 24 hours.')}</p>
    <ul class="info-list">${specialEffects.filter(item => item.id.startsWith('dss')).map(effectCard)}</ul>`;
}

// Environmental hazards: a tab of their own beside the conditions (user request 2026-11-24).
function hazardsTab() {
  return html`<p class="lede-note">${L('지형에 놓인 지뢰, 식물, 용암 같은 위험 요소입니다. 생물군계나 그 지역을 차지한 적에 따라 나옵니다.', 'Mines, plants, lava and other hazards in the terrain. Which ones appear depends on the biome or the enemy holding the area.')}</p>
    <ul class="info-list hazard-list">${hazards.map(effectCard)}</ul>`;
}

function modifiersTab() {
  return html`<p class="lede-note">${L('난이도 5부터 1개, 난이도 8부터 2개가 붙는 전장의 방해 요소입니다. 코만도 작전과 방어 캠페인 중인 행성에는 붙지 않습니다.', 'Battlefield obstacles: one from difficulty 5, two from difficulty 8. Commando Operations and planets under a Defense Campaign have none.')}</p>
    ${FACTIONS.map(faction => {
      const list = operationModifiers.filter(item => item.faction === faction.id);
      return list.length ? html`<h2 class="planet-sub">${faction.name}</h2><ul class="info-list">${list.map(effectCard)}</ul>` : '';
    })}
    <h2 class="planet-sub">${L('이벤트 효과', 'Event effects')}</h2>
    <p class="lede-note">${L('행사나 주요 명령 기간에 행성 전체에 붙는 효과입니다. 모든 난이도에 적용됩니다.', 'Effects added to planets during events or Major Orders, on every difficulty.')}</p>
    <ul class="info-list">${eventEffects.map(effectCard)}</ul>
    <h2 class="planet-sub">${L('그 밖의 이벤트 효과', 'Other event effects')}</h2>
    <p class="lede-note">${L('행사마다 이름과 수치(N)가 달라지는 효과 문장입니다.', 'Effect sentences whose name and amount (N) change with each event.')}</p>
    <ul class="info-list">${eventKinds.map(kind => html`<li class="info-item plain" id="planet-${kind.id}" ${kind.id === state.biome ? 'data-focus' : ''}>
      <div class="info-body">
        <h3>${lang === 'en' ? kind.en : kind.name}</h3>
        ${(lang === 'en' ? kind.linesEn : kind.lines).map(line => html`<p class="info-detail">${line}</p>`)}
      </div>
    </li>`)}</ul>`;
}

function biomeCard(biome) {
  const image = biomeImages[biome.id];
  const selected = biome.planets.find(planet => planet.en === state.planet);
  return html`<li class="info-item biome-item" id="biome-${biome.id}" ${biome.id === state.biome ? 'data-focus' : ''}>
    ${image ? html`<img class="biome-thumb" src="${image.src}" alt="" width="${image.width}" height="${image.height}" loading="lazy" decoding="async">` : ''}
    <div class="info-body" style="grid-column:1/-1">
      <div class="armor-title"><h3>${title(biome)}</h3>${biome.archetype ? badge(lang === 'en' ? biome.archetype : biome.archetypeName ?? biome.archetype, 'outline') : ''}</div>${enLine(biome)}
      ${biome.description ? html`<p class="info-desc">${text(biome.description, biome.descriptionEn)}</p>` : ''}
      <p class="armor-source">${L('대표 환경 조건', 'Typical conditions')}: ${biome.conditions.length ? biome.conditions.map((id, i) => html`${i ? ' · ' : ''}<a href="#/planets?tab=conditions&b=${id}">${title(conditionById.get(id))}</a>`) : L('없음', 'None')}</p>
      ${biome.planets.length ? html`<details class="biome-planets" ${selected ? 'open' : ''}><summary>${L(`행성 ${biome.planets.length}개`, `${biome.planets.length} ${biome.planets.length === 1 ? 'planet' : 'planets'}`)}</summary>
        <p>${biome.planets.map((planet, i) => html`${i ? ' · ' : ''}${planet === selected ? html`<mark>${planetLink(planet)}</mark>` : planetLink(planet)}`)}</p>
        ${selected ? html`<p><a href="${formatRoute({ view: 'planets', query: { tab: 'time', q: selected.en } })}">${title(selected)} · ${L('시간 배율 보기', 'View clock speed')}</a></p>` : ''}
      </details>` : ''}
      <p class="armor-source">${external(biome.wiki, L('위키 항목', 'Wiki page'), String(title(biome)))}</p>
    </div>
  </li>`;
}

function biomesTab() {
  return html`<p class="lede-note">${L(`행성의 지형과 기후를 정하는 생물군계입니다. 행성 목록은 은하 지도에서 갈 수 있는 행성 ${playablePlanetCount}개 기준입니다(슈퍼 지구, 블랙홀, 파괴된 행성 제외).`, `The biome sets a planet's terrain and climate. Planet lists cover the ${playablePlanetCount} planets you can reach on the galaxy map (not Super Earth, black holes or destroyed planets).`)}</p>
    <ul class="info-list biome-list">${biomes.map(biomeCard)}</ul>`;
}

// A planet with a wiki page links to it (many game planets have none).
const planetLink = planet => {
  const name = lang === 'en' ? planet.en : planet.name;
  return planet.wiki ? html`<a href="https://helldivers.wiki.gg/wiki/${encodeURIComponent(planet.wiki.replaceAll(' ', '_'))}" target="_blank" rel="noopener noreferrer">${name}<span aria-hidden="true"> ↗</span></a>` : name;
};

// Clock speed (planet-time.js, measured in game): names and biomes come from the biome planet lists.
const biomeOfPlanet = new Map(biomes.flatMap(biome => biome.planets.map(planet => [planet.en, { planet, biome }])));
const duration = minutes => {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return h ? L(`${h}시간${m ? ` ${m}분` : ''}`, `${h} h${m ? ` ${m} min` : ''}`) : L(`${m}분`, `${m} min`);
};

const sectors = new Map();
const clockRows = planetTimeScales.map(({ en, rate }) => {
  const { planet, biome } = biomeOfPlanet.get(en);
  sectors.set(planet.sectorEn, L(planet.sector, planet.sectorEn));
  const names = [planet.name, en, planet.sector, planet.sectorEn, biome.name, biome.en];
  return { planet, biome, rate, names };
});

const clockFields = indexedFields(row => row);

function timeTab() {
  const hint = L('행성, 섹터, 생물군계 검색', 'Search planets, sectors or biomes');
  return html`<p class="lede-note">${L('행성마다 현지 시각이 흐르는 속도가 다릅니다. 낮은 06시부터 18시까지, 밤은 18시부터 이튿날 06시까지입니다. 은하 지도에서 시각 옆 해와 달 아이콘이 이때 바뀝니다.',
      'Each planet runs on its own clock. Day lasts from 06:00 to 18:00 and night from 18:00 to 06:00. The galaxy map switches between sun and moon icons at those hours.')}</p>
    <div class="time-filters">
      <label class="field">${icon('search', 18)}<input id="time-search" class="input" type="search" value="${state.q}" placeholder="${hint}" aria-label="${hint}" autocomplete="off"></label>
      <select class="select" id="time-sector" aria-label="${L('섹터', 'Sector')}">
        <option value="">${L('모든 섹터', 'All sectors')}</option>
        ${[...sectors].sort((a, b) => a[1].localeCompare(b[1], lang)).map(([key, name]) => html`<option value="${key}" ${key === state.sector ? 'selected' : ''}>${name}</option>`)}
      </select>
      <label class="compare-diff"><input type="checkbox" id="time-reverse" ${state.reverse ? 'checked' : ''}>${L('거꾸로 흐르는 행성만', 'Backwards clocks only')}</label>
      <button type="button" class="button ghost small" data-time-clear>${L('초기화', 'Reset')}</button>
    </div>
    <p class="empty" id="time-empty" hidden>${L('조건에 맞는 행성이 없습니다. 검색어나 섹터를 바꿔 보세요.', 'No matching planets. Try a different search or sector.')}</p>
    <div class="compare-scroll" id="time-list" role="region" aria-label="${L('행성별 시간 배율', 'Clock speed by planet')}" tabindex="0"><table class="compare-table time-table">
      <thead><tr><th scope="col">${L('행성', 'Planet')}</th><th scope="col">${L('섹터', 'Sector')}</th><th scope="col">${L('생물군계', 'Biome')}</th><th scope="col">${L('배율', 'Rate')}</th><th scope="col" aria-sort="${state.timeSort === 'asc' ? 'ascending' : 'descending'}"><button type="button" class="th-sort" data-time-sort data-dir="${state.timeSort}">${L('자전주기', 'Rotation period')}</button></th></tr></thead>
      <tbody></tbody>
    </table></div>`;
}

// Keep the controls mounted while typing (in particular while composing Korean).
function renderClocks() {
  const match = scorer(state.q);
  const rows = clockRows.filter(row => (!state.sector || state.sector === row.planet.sectorEn)
    && (!state.reverse || row.rate < 0) && (!state.q || match(clockFields(row))));
  rows.sort((a, b) => (Math.abs(b.rate) - Math.abs(a.rate)) * (state.timeSort === 'asc' ? 1 : -1));
  $('.planet-checked', root).textContent = L(`행성 ${playablePlanetCount}개 중 ${rows.length}개`, `${rows.length} of ${playablePlanetCount} planets`);
  $('#time-empty', root).hidden = rows.length > 0;
  $('#time-list', root).hidden = !rows.length;
  renderItems($('.time-table tbody', root), rows, ({ planet, biome, rate }) => {
    const link = formatRoute({ view: 'planets', query: { tab: 'biomes', b: biome.id, planet: planet.en } });
    const biomeLink = html`<a href="${link}">${title(biome)}</a>`;
    return html`<tr ${rate < 0 ? 'data-reverse' : ''}><th scope="row">${planetLink(planet)}${lang !== 'en' && planet.name !== planet.en ? html`<small>${planet.en}</small>` : ''}
      <small class="time-location">${L(`${planet.sector} (${planet.sectorEn})`, planet.sectorEn)} · ${biomeLink}</small></th>
      <td>${lang === 'en' ? planet.sectorEn : html`${planet.sector}<small>${planet.sectorEn}</small>`}</td>
      <td>${biomeLink}</td>
      <td><b>${L(`${rate}배`, `${rate}x`)}</b>${rate < 0 ? html`<small>${L('거꾸로 흐름', 'runs backwards')}</small>` : ''}</td>
      <td>${duration(Math.round(1440 / Math.abs(rate)))}</td></tr>`;
  });
}

// The wiki's damage type icons (Damage_*_Icon.svg, Dogo314) for the statuses (user request 2026-11-24); poison has
// none, so it shows the game HUD's venom drop with a skull, its flat ground cut away (user request 2026-12-21).
const STATUS_ICONS = { acid: 'damage-acid.svg', bleed: 'damage-bleed.svg', fire: 'damage-fire.svg', gas: 'damage-gas.svg', stun: 'damage-arc.svg', poison: 'status-poison.png', stagger: 'damage-stagger.svg' };

function statusTab() {
  // How a status builds up (user request 2026-11-26): the wiki's weapon pages give each attack a Status Strength, and the
  // Status Effects page says large and robotic enemies need more burning build-up before they ignite (1.003.000).
  return html`<p class="lede-note">${L('헬다이버와 적에게 걸리는 상태 이상입니다. 화상·기절 같은 상태 이상은 맞을 때마다 쌓여서 걸리고, 무기마다 한 번에 누적되는 수치가 다릅니다. 대형 적과 오토마톤은 불이 붙기까지 필요한 수치가 높습니다.', 'Status effects that hit Helldivers and enemies. Effects such as burning and stun build up with each hit, and each weapon adds a different amount at a time. Large enemies and Automatons need a higher amount before they ignite.')}</p>
    <ul class="info-list">${statusEffects.map(item => html`<li class="info-item" id="planet-${item.id}" ${item.id === state.biome ? 'data-focus' : ''}>
      ${STATUS_ICONS[item.id] ? html`<span class="info-icon"><img src="./assets/icons/${STATUS_ICONS[item.id]}" alt="" width="56" height="56" loading="lazy" decoding="async"></span>` : html`<span class="info-icon drawn" aria-hidden="true">${icon(`status-${item.id}`, 30)}</span>`}
      <div class="info-body">
        <h3>${title(item)}</h3>${enLine(item)}
        ${(lang === 'en' ? item.detailEn : item.detail).map(line => html`<p class="info-detail">${line}</p>`)}
        <p class="armor-source">${external(item.wiki, L('위키 항목', 'Wiki page'), String(title(item)))}</p>
      </div>
    </li>`)}</ul>`;
}

// A hazard's pictures in the side sheet, as on the Demolition tab: one model and one view at a time by tabs. Views:
// quarter view (45 degrees round, from above), and the sinkhole's front; a hazard with one view has no view tabs.
const VIEW_NAMES = { q34: L('쿼터뷰', 'Quarter view'), front: L('정면', 'Front'), scene: L('장면', 'Scene') };
function openPictures(item) {
  const scenes = hazardScenes[item.id], models = scenes ?? hazardRenders[item.id], name = title(item);
  const views = Object.keys(VIEW_NAMES).filter(view => models.some(([, shots]) => shots.some(shot => shot[0] === view))), first = views[0];
  ctx.openSheet(html`<div class="sheet-top"><span>${name} · ${L('2D 사진', '2D photos')}</span><button class="icon-button" type="button" data-close aria-label="${L('닫기', 'Close')}" title="${L('닫기', 'Close')}">${icon('close', 18)}</button></div>
    <div class="sheet-content image-viewer render-gallery"><h2 id="sheet-title" style="font-size:20px">${name}</h2>
      <div class="demo-images-body" data-model="0" data-view="${first}">
        ${models.length > 1 ? html`<div class="segmented" role="group" aria-label="${L('모델', 'Model')}">${models.map((model, i) => html`<button type="button" data-render-model="${i}" aria-pressed="${i === 0}">${scenes ? L(`장면 ${i + 1}`, `Scene ${i + 1}`) : L(`타입 ${i + 1}`, `Type ${i + 1}`)}</button>`)}</div>` : ''}
        ${views.length > 1 ? html`<div class="segmented" role="group" aria-label="${L('구도', 'View')}">${views.map(view => html`<button type="button" data-render-view="${view}" aria-pressed="${view === first}">${VIEW_NAMES[view]}</button>`)}</div>` : ''}
        ${models.map(([, shots], i) => shots.map(([view, src, width, height]) => html`<figure data-model="${i}" data-view="${view}"${i === 0 && view === first ? '' : raw(' hidden')}><img src="${src}" alt="${name} · ${VIEW_NAMES[view]}" width="${width}" height="${height}" decoding="async"></figure>`))}
      </div></div>`, { wide: true, transient: true, label: L(`${name} 2D 사진`, `${name} 2D photos`) });
}
// The pictures' tabs sit in the side sheet, outside the page: listen there once.
let sheetTabsBound = false;
function bindSheetTabs() {
  if (sheetTabsBound) return;
  sheetTabsBound = true;
  document.getElementById('sheet')?.addEventListener('click', event => {
    const tab = event.target.closest('[data-render-model], [data-render-view]');
    if (!tab || document.body.dataset.view !== 'planets') return;
    const body = tab.closest('.demo-images-body');
    if (tab.dataset.renderModel != null) body.dataset.model = tab.dataset.renderModel;
    else body.dataset.view = tab.dataset.renderView;
    for (const button of tab.parentElement.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button === tab));
    for (const figure of body.querySelectorAll('figure')) figure.hidden = figure.dataset.model !== body.dataset.model || figure.dataset.view !== body.dataset.view;
  });
}

const BODIES = { dss: dssTab, conditions: conditionsTab, hazards: hazardsTab, modifiers: modifiersTab, biomes: biomesTab, time: timeTab, status: statusTab };

function renderTab() {
  for (const button of $$('[data-planet-tab]', root)) button.setAttribute('aria-pressed', String(button.dataset.planetTab === state.tab));
  render($('#planet-body', root), BODIES[state.tab]());
  if (state.tab === 'time') renderClocks();
  else $('.planet-checked', root).textContent = '';
  const marked = state.biome && ($(`#biome-${state.biome}`, root) || $(`#planet-${state.biome}`, root));
  if (marked) requestAnimationFrame(() => ($('mark', marked) || marked).scrollIntoView({ block: 'center' }));
}

function syncUrl() {
  const query = state.tab === 'time'
    ? { tab: 'time', q: state.q, sector: state.sector, reverse: state.reverse ? '1' : '', sort: state.timeSort === 'desc' ? 'desc' : '' }
    : { tab: state.tab === 'dss' ? '' : state.tab, b: state.biome, planet: state.planet };
  ctx.replace({ view: 'planets', query });
}

export function mount(container, context) {
  root = container; ctx = context;
  render(root, html`<div class="page-head"><div><div class="eyebrow">Planets</div><h1>${L('행성', 'Planets')}</h1>
    <p>${L('출격할 행성의 민주주의 우주 정거장, 환경 조건, 환경 위험 요소, 작전 제한 조건, 생물군계, 시간 배율, 상태 이상을 정리했습니다.', 'The Democracy Space Station, environmental conditions, hazards, operation modifiers, biomes, clock speeds and status effects of the planets you drop on.')}</p></div></div>
    <div class="planet-head"><div class="segmented planet-tabs" role="group" aria-label="${L('행성 정보', 'Planet info')}">${TABS.map(tab => html`<button type="button" data-planet-tab="${tab.id}">${icon(tab.icon, 16)} ${tab.name}</button>`)}</div>
      <span class="planet-checked" role="status"></span></div>
    <div id="planet-body"></div>`);
  bindSheetTabs();
  root.addEventListener('input', event => {
    const field = event.target;
    if (field.id === 'time-search') state.q = field.value;
    else if (field.id === 'time-sector') state.sector = field.value;
    else if (field.id === 'time-reverse') state.reverse = field.checked;
    else return;
    renderClocks(); syncUrl();
  });
  root.addEventListener('click', event => {
    const pictures = event.target.closest('[data-hazard-pictures]');
    if (pictures) {
      openPictures(hazards.find(item => item.id === pictures.dataset.hazardPictures));
      return;
    }
    const sort = event.target.closest('[data-time-sort]');
    if (sort) {
      state.timeSort = state.timeSort === 'asc' ? 'desc' : 'asc';
      sort.dataset.dir = state.timeSort;
      sort.closest('th').setAttribute('aria-sort', state.timeSort === 'asc' ? 'ascending' : 'descending');
      renderClocks(); syncUrl();
      return;
    }
    if (event.target.closest('[data-time-clear]')) {
      update({ query: { tab: 'time' } });
      syncUrl();
      $('#time-search', root).focus();
      return;
    }
    const button = event.target.closest('[data-planet-tab]');
    if (!button) return;
    state.tab = button.dataset.planetTab; state.biome = ''; state.planet = '';
    renderTab(); syncUrl();
  });
}

export function update(route) {
  const q = route.query;
  state.tab = TABS.some(tab => tab.id === q.tab) ? q.tab : 'dss';
  state.biome = focusIds.has(q.b) ? q.b : '';
  state.planet = state.tab === 'biomes' && biomeOfPlanet.get(q.planet)?.biome.id === state.biome ? q.planet : '';
  state.q = q.q || '';
  state.sector = sectors.has(q.sector) ? q.sector : '';
  state.reverse = q.reverse === '1';
  state.timeSort = q.sort === 'desc' ? 'desc' : 'asc';
  renderTab();
}

// Outposts: the enemy outposts' tactical maps (user request 2026-12-10, modelled on the HD2 project's HellDiview level
// viewer: tier buttons with the game's outpost icons, map cards, a large view with zoom). The heavy and top tiers first.
// A card opens the outpost in the side sheet: the plan from above and the quarter views as tabs, and its objectives, each
// linking to how to destroy it on the Demolition page.
import { outposts, outpostTiers } from '../../data/outposts.js';
import { outpostNames, outpostTierNames } from '../../core/outpost-names.js';
import { outpostTargets } from '../../data/outpost-targets.js';
import { L, num } from '../../core/i18n.js';
import { html, render, $, icon } from '../dom.js';
import { demolitionTabs } from '../demolition-tabs.js';

const targetName = to => L(outpostTargets[to].name, outpostTargets[to].en);
const byId = new Map(outposts.map(item => [item.id, item]));
const SIDES = [['terminid', L('테르미니드', 'Terminids')], ['automaton', L('오토마톤', 'Automatons')], ['illuminate', L('일루미닛', 'Illuminate')]];
// The game's names of the tiers (game strings: Stronghold, Fortress); the Terminid top tier is '최상급 둥지' in Korean, not
// the game's '거점' (user decision 2026-12-10). Only these two tiers are shown, to save space (user decision 2026-12-10).
const VARIANT_NAMES = { 'hive-world': L('하이브 월드', 'Hive World'), predator: L('프레데터 변종', 'Predator Strain') };
const VIEW_NAMES = { plan: L('위에서', 'From above'), se: L('남동쪽', 'South-east'), n: L('북쪽', 'North'), e: L('동쪽', 'East'), s: L('남쪽', 'South'), w: L('서쪽', 'West'), nw: L('북서쪽', 'North-west') };
const tierById = new Map(outpostTiers.map(item => [item.id, item]));
const outpostHref = id => `#/outposts/${id}`;
const titleOf = item => L(...outpostNames(item));
const sideName = side => SIDES.find(([id]) => id === side)[1];

// The maps carry no legend: each row of the list under the map shows its marker (user request 2026-12-10: every legend
// structure, and the high-value items). Names of the rows that are not a demolition structure (the game's names; the
// large bug hole is the site's name for the larger marker of the same structure).
const NAMES = {
  hole_l: L('큰 버그 구멍', 'Large Bug Hole'), aa: L('대공 거치포', 'Anti-Air Emplacement'), bunker_turret: L('벙커 포탑', 'Bunker Turret'),
  mortar: L('박격포 거치포', 'Mortar Emplacement'), cannon: L('캐넌 포탑', 'Cannon Turret'), cannon_rand: L('캐넌 포탑', 'Cannon Turret'), bunker: L('벙커', 'Bunker'), mine: L('지뢰', 'Mine'),
  mutated_egg: L('돌연변이 알', 'Mutated Egg'), confidential: L('기밀 데이터', 'Confidential Data'),
};
const pickupSource = 'https://helldivers.wiki.gg/wiki/High-Value_Pickup';
const markerSrc = key => `./assets/outposts/marker-${key}.png`;
// A legend row: a demolition structure, an enemy (the turrets and emplacements), or a row with no page on the site.
function objective({ key, to, count, candidates }) {
  if (!to) return { key, name: NAMES[key], count, href: null, image: null, force: null };
  const { image, force } = outpostTargets[to];
  if (to.startsWith('enemy:')) return { key, name: NAMES[key], count, candidates, href: `#/enemy/${to.slice(6)}`, image, force: null };
  return { key, name: NAMES[key] ?? targetName(to), count, href: `#/demolition?s=${to}`, image, force };
}
// The card names the rows that have a page on the site, those of one structure added up (bug holes of both sizes).
function cardObjectives(item) {
  const counts = new Map();
  // Candidate places (the fortresses' cannon turrets) have no count to show (user decision 2026-12-16).
  for (const row of item.items.filter(row => row.to)) counts.set(row.to, row.candidates ? null : (counts.get(row.to) ?? 0) + row.count);
  return [...counts].map(([to, count]) => ({ count,
    name: to.startsWith('enemy:') ? NAMES[item.items.find(row => row.to === to).key] : targetName(to) }));
}
// Some of the candidate places are used in a game (the fortresses' cannon turrets, HD2 2026-12-13); how many is not said
// (user decision 2026-12-16).
const placesText = places => L(`후보 ${places}곳 중 무작위`, `Random among ${places} places`);
function objectiveRow(o) {
  const body = html`<img class="op-marker" src="${markerSrc(o.key)}" alt="" width="24" height="24" decoding="async">${o.image ? html`<img src="${o.image}" alt="" width="40" height="40" loading="lazy" decoding="async">` : ''}<span><b>${o.name}</b> ${o.candidates ? html`<small class="faint">${placesText(o.count)}</small>` : html`<span class="num">×${num(o.count)}</span>`}${o.force ? html`<small class="faint">${L(`철거력 ${o.force}`, `Demolition force ${o.force}`)}</small>` : ''}</span>`;
  return html`<li class="${o.image ? '' : 'op-no-pic'}">${o.href ? html`<a href="${o.href}">${body}<span aria-hidden="true">→</span></a>` : html`<div>${body}</div>`}</li>`;
}
// A high-value item, last in the same list so the sheet does not scroll: one of its candidate places is used in a mission
// ('1개 · 후보 3곳 중 무작위', user request 2026-12-10).
function pickupRow(row) {
  const count = row.candidates ? L(`1개 · 후보 ${row.count}곳 중 무작위`, `1 · random among ${row.count} places`) : `×${num(row.count)}`;
  return html`<li class="op-no-pic"><a href="${pickupSource}" target="_blank" rel="noopener noreferrer" aria-label="${NAMES[row.key]} · ${count} · ${L('위키 항목', 'Wiki page')} ${L('(새 탭)', '(new tab)')}"><img class="op-marker" src="${markerSrc(row.key)}" alt="" width="24" height="24" decoding="async"><span><b>${NAMES[row.key]}</b><small class="faint">${count}</small></span><span aria-hidden="true">↗</span></a></li>`;
}
// A url() in a custom property resolves against the stylesheet that uses it (ui/app.css): give it the full address.
const tierIcon = (tier, size = 22) => html`<span class="op-tier-icon" style="--icon:url('${new URL(tierById.get(tier).icon, document.baseURI).href}');width:${size}px;height:${size}px" aria-hidden="true"></span>`;

let root, ctx;
// expanded: the sheet in full screen, kept while one moves between outposts (as the gear and enemy sheets, user request
// 2026-12-10); Esc or the button returns to the panel.
const state = { open: null, view: 'se', expanded: false };
// A sheet opens on the south-east view (user request 2026-12-10), the plan when an outpost has none.
const firstView = item => (item.views.some(v => v[0] === 'se') ? 'se' : 'plan');

function card(item) {
  const [src, width, height] = item.thumb;
  return html`<a class="panel op-card" href="${outpostHref(item.id)}" data-op-open="${item.id}" data-side="${item.side}" aria-label="${sideName(item.side)} ${titleOf(item)}">
    <img src="${src}" alt="" width="${width}" height="${height}" loading="lazy" decoding="async">
    <div class="op-card-text"><b>${tierIcon(item.tier, 18)}${titleOf(item)}</b>
      <small>${cardObjectives(item).map((o, i) => html`${i ? ' · ' : ''}<span class="op-obj">${o.name}${o.count == null ? '' : ` ${num(o.count)}`}</span>`)}</small>
      ${item.variant ? html`<span class="badge outline">${VARIANT_NAMES[item.variant]}</span>` : ''}</div>
  </a>`;
}

function list() {
  return outpostTiers.map(tier => {
    const items = outposts.filter(item => item.tier === tier.id);
    return html`<section><h2 class="picker-group op-head" data-side="${tier.side}">${tierIcon(tier.id, 26)}${sideName(tier.side)} · ${L(...outpostTierNames[tier.id])} <span class="faint">${items.length}</span></h2>
      <div class="op-grid">${items.map(card)}</div></section>`;
  });
}

// The large view: the chosen picture inside a frame that zooms with the wheel or the + / − buttons and pans by dragging.
function detail(item) {
  // The cards' order on the page: by tier, then by number within the tier (the data is in file-name order).
  const order = outpostTiers.flatMap(tier => outposts.filter(o => o.tier === tier.id)),
    at = order.indexOf(item);
  const prev = order[at - 1], next = order[at + 1];
  // The plan button sits last among the view tabs (user request 2026-12-10).
  const [view, src, width, height, zoomSrc] = item.views.find(v => v[0] === state.view) ?? item.views[0];
  return html`<div class="sheet-top"><span>${sideName(item.side)} · ${L('전초기지', 'Outpost')}</span>
      <button class="button ghost item-detail-toggle sheet-top-button" type="button" data-op-expand aria-expanded="${String(state.expanded)}">
        <span class="item-detail-expand">${icon('expand', 16)} ${L('전체 화면', 'Full screen')}</span>
        <span class="item-detail-collapse">${icon('collapse', 16)} ${L('패널로 돌아가기', 'Back to panel')}</span></button>
      <div class="op-step">${prev ? html`<a class="icon-button" href="${outpostHref(prev.id)}" data-op-step="${prev.id}" aria-label="${L('이전 전초기지', 'Previous outpost')}" title="${L('이전 전초기지', 'Previous outpost')}">${icon('back', 18)}</a>` : ''}${next ? html`<a class="icon-button" href="${outpostHref(next.id)}" data-op-step="${next.id}" aria-label="${L('다음 전초기지', 'Next outpost')}" title="${L('다음 전초기지', 'Next outpost')}">${icon('arrow', 18)}</a>` : ''}</div>
      <button class="icon-button" type="button" data-close aria-label="${L('닫기', 'Close')}" title="${L('닫기', 'Close')}">${icon('close', 18)}</button></div>
    <div class="sheet-content op-detail" data-side="${item.side}">
      <h2 id="sheet-title" tabindex="-1">${tierIcon(item.tier, 26)}${titleOf(item)}${item.variant ? html` <span class="badge outline">${VARIANT_NAMES[item.variant]}</span>` : ''}</h2>
      <div class="op-view-row">${item.views.length > 1 ? html`<div class="segmented" role="group" aria-label="${L('구도', 'View')}">${[...item.views.filter(([v]) => v !== 'plan'), ...item.views.filter(([v]) => v === 'plan')].map(([v]) => html`<button type="button" data-op-view="${v}" aria-pressed="${v === view}">${v === 'plan' ? L('평면도', 'Plan') : VIEW_NAMES[v]}</button>`)}</div>` : ''}
        <p class="note">${L('휠이나 + / − 로 확대하고, 끌거나 지도를 고른 뒤 방향키로 옮깁니다.', 'Zoom with the wheel or + / −; move by dragging, or pick the map and use the arrow keys.')}</p></div>
      <div class="op-body">
        <div class="op-map" data-op-map tabindex="0" role="group" aria-label="${L('지도: 방향키로 옮기고 + / − 로 확대, 0 으로 맞춤', 'Map: arrow keys move it, + / − zoom, 0 fits')}" style="aspect-ratio:${width} / ${height}">
          <img src="${src}"${zoomSrc ? html` data-zoom-src="${zoomSrc}"` : ''} alt="${titleOf(item)} · ${view === 'plan' ? L('평면도', 'Plan') : VIEW_NAMES[view]}" width="${width}" height="${height}" decoding="async" draggable="false">
          <div class="op-zoom"><button class="icon-button" type="button" data-op-zoom="in" aria-label="${L('확대', 'Zoom in')}" title="${L('확대', 'Zoom in')}">+</button><button class="icon-button" type="button" data-op-zoom="out" aria-label="${L('축소', 'Zoom out')}" title="${L('축소', 'Zoom out')}">−</button><button class="icon-button" type="button" data-op-zoom="fit" aria-label="${L('맞춤', 'Fit')}" title="${L('맞춤', 'Fit')}">${icon('expand', 16)}</button></div></div>
        <aside class="op-side">
          <h3 class="op-side-title">${item.items.some(row => row.pickup) ? L('목표 시설 · 고가치 아이템', 'Objectives · High-value items') : L('목표 시설', 'Objectives')}</h3>
          <ul class="op-items">${item.items.filter(row => !row.pickup).map(row => objectiveRow(objective(row)))}${item.items.filter(row => row.pickup).map(pickupRow)}</ul>
        </aside>
      </div>
    </div>`;
}

// --- Zoom and pan (the frame sits in the side sheet, outside the page) -------------------------------------------
const zoom = { scale: 1, x: 0, y: 0 };
// Keep the ordinary picture visible until the larger one is decoded. Each view
// gets a new frame, so a late response can never replace another map.
const pictures = new WeakMap();
function mapPicture(frame) {
  const current = frame.querySelector('img');
  let pair = pictures.get(frame);
  if (zoom.scale > 1 && !pair && current?.dataset.zoomSrc) {
    pair = { base: current };
    pictures.set(frame, pair);
    const large = new Image();
    large.alt = current.alt;
    large.draggable = false;
    large.src = current.dataset.zoomSrc;
    large.decode().then(() => {
      if (!frame.closest('#sheet[open]')) return;
      pair.large = large;
      if (zoom.scale > 1) applyZoom(frame);
    }, () => {
      // Retry on the next zoom, never on every pointer move.
      if (zoom.scale === 1) pictures.delete(frame);
      else pair.failed = true;
    });
  }
  if (!pair) return current;
  if (zoom.scale === 1 && pair.failed) pictures.delete(frame);
  const picture = zoom.scale > 1 && pair.large ? pair.large : pair.base;
  if (current !== picture) current.replaceWith(picture);
  return picture;
}
function applyZoom(frame) {
  if (!frame) return;
  const img = mapPicture(frame);
  if (!img) return;
  const w = frame.clientWidth, h = frame.clientHeight;
  zoom.scale = Math.min(6, Math.max(1, zoom.scale));
  zoom.x = Math.min(0, Math.max(w - w * zoom.scale, zoom.x));
  zoom.y = Math.min(0, Math.max(h - h * zoom.scale, zoom.y));
  img.style.transform = `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})`;
  // Unzoomed, a swipe on the map scrolls the sheet; zoomed, it pans the map.
  frame.classList.toggle('zoomed', zoom.scale > 1);
}
function zoomAt(frame, factor, cx, cy) {
  const next = Math.min(6, Math.max(1, zoom.scale * factor)), k = next / zoom.scale;
  zoom.x = cx - (cx - zoom.x) * k; zoom.y = cy - (cy - zoom.y) * k; zoom.scale = next;
  applyZoom(frame);
}
let sheetBound = false;
function bindSheet() {
  if (sheetBound) return;
  sheetBound = true;
  const sheet = document.getElementById('sheet');
  const mine = () => document.body.dataset.view === 'outposts';
  sheet.addEventListener('click', event => {
    if (!mine()) return;
    const tab = event.target.closest('[data-op-view]'), zoomButton = event.target.closest('[data-op-zoom]');
    const step = event.target.closest('[data-op-step]');
    if (step && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.button) {
      event.preventDefault();
      ctx.go({ view: 'outposts', id: step.dataset.opStep }, { replace: true, entryState: history.state });
    } else if (event.target.closest('[data-op-expand]')) setExpanded(!state.expanded);
    else if (tab) { state.view = tab.dataset.opView; openDetail(byId.get(state.open), true); syncUrl(); }
    else if (zoomButton) {
      const frame = sheet.querySelector('[data-op-map]'), w = frame.clientWidth / 2, h = frame.clientHeight / 2;
      if (zoomButton.dataset.opZoom === 'fit') {
        Object.assign(zoom, { scale: 1, x: 0, y: 0 });
        applyZoom(frame);
      } else zoomAt(frame, zoomButton.dataset.opZoom === 'in' ? 1.5 : 1 / 1.5, w, h);
    }
  });
  sheet.addEventListener('wheel', event => {
    const frame = event.target.closest?.('[data-op-map]');
    if (!mine() || !frame) return;
    // At either zoom limit the wheel scrolls the sheet as usual; a sideways swipe (no deltaY) does not zoom.
    if (!event.deltaY || (event.deltaY < 0 ? zoom.scale >= 6 : zoom.scale <= 1)) return;
    event.preventDefault();
    const box = frame.getBoundingClientRect();
    zoomAt(frame, event.deltaY < 0 ? 1.2 : 1 / 1.2, event.clientX - box.left, event.clientY - box.top);
  }, { passive: false });
  // The keyboard path (WCAG 2.1.1): with the map focused, arrow keys pan a tenth of the frame, + / − zoom on its centre,
  // 0 fits it.
  sheet.addEventListener('keydown', event => {
    const frame = event.target.closest?.('[data-op-map]');
    if (!mine() || !frame || event.target !== frame) return;
    const w = frame.clientWidth, h = frame.clientHeight;
    const pan = { ArrowLeft: [w / 10, 0], ArrowRight: [-w / 10, 0], ArrowUp: [0, h / 10], ArrowDown: [0, -h / 10] }[event.key];
    if (pan) { zoom.x += pan[0]; zoom.y += pan[1]; applyZoom(frame); }
    else if (event.key === '+' || event.key === '=') zoomAt(frame, 1.5, w / 2, h / 2);
    else if (event.key === '-') zoomAt(frame, 1 / 1.5, w / 2, h / 2);
    else if (event.key === '0') { Object.assign(zoom, { scale: 1, x: 0, y: 0 }); applyZoom(frame); }
    else return;
    event.preventDefault();
  });
  let drag = null;
  sheet.addEventListener('pointerdown', event => {
    const frame = event.target.closest?.('[data-op-map]');
    if (!mine() || !frame || event.target.closest('button') || zoom.scale === 1) return;
    drag = { frame, x: event.clientX - zoom.x, y: event.clientY - zoom.y };
    frame.setPointerCapture(event.pointerId);
    frame.classList.add('dragging');
  });
  sheet.addEventListener('pointermove', event => {
    if (!drag) return;
    zoom.x = event.clientX - drag.x; zoom.y = event.clientY - drag.y;
    applyZoom(drag.frame);
  });
  const end = () => { drag?.frame.classList.remove('dragging'); drag = null; };
  sheet.addEventListener('pointerup', end);
  sheet.addEventListener('pointercancel', end);
  // The shared dialog keeps its contents when hidden. Drop the frame and its
  // cached pictures on both close paths, including navigation to another view.
  const releaseMap = () => {
    if (sheet.open) return; // a previous close event can arrive after reopening
    end();
    sheet.querySelector('[data-op-map]')?.remove();
  };
  sheet.addEventListener('close', releaseMap);
  sheet.addEventListener('toggle', releaseMap);
  sheet.addEventListener('dblclick', event => {
    const frame = event.target.closest?.('[data-op-map]');
    if (!mine() || !frame || event.target.closest('button')) return;
    Object.assign(zoom, { scale: 1, x: 0, y: 0 });
    applyZoom(frame);
  });
}

// A redraw (another view, the previous or next outpost) replaces the sheet's content: the control that had focus gets it
// back, or the title when that control is gone (no 'previous' on the first outpost), so keyboard users keep their place.
function focusKey() {
  const active = document.activeElement;
  if (!active?.closest('#sheet')) return null;
  if (active.dataset.opView) return `[data-op-view="${active.dataset.opView}"]`;
  if (active.closest('.op-step')) return `.op-step [aria-label="${active.getAttribute('aria-label')}"]`;
  if (active.hasAttribute('data-op-map')) return '[data-op-map]';
  return null;
}
function openDetail(item, keepScroll = false) {
  Object.assign(zoom, { scale: 1, x: 0, y: 0 });
  const refocus = focusKey();
  ctx.openSheet(detail(item), { wide: true, expanded: state.expanded, keepScroll, label: L(`${titleOf(item)} 전술 지도`, `${titleOf(item)} tactical map`), onClose: () => {
    state.open = null; state.view = 'se'; state.expanded = false;
    // A card opened from the list pushed one entry (prev/next replace it): closing returns to the list's entry, so Back
    // does not go through a duplicate list or reopen an outpost.
    if (history.state?.outpost) history.back(); else syncUrl();
  }, onCollapse: () => setExpanded(false) });
  if (refocus) {
    const sheet = document.getElementById('sheet');
    (sheet.querySelector(refocus) ?? sheet.querySelector('#sheet-title'))?.focus({ preventScroll: true });
  }
}
function setExpanded(on) {
  state.expanded = on;
  const sheet = document.getElementById('sheet');
  sheet.classList.toggle('expanded', on);
  sheet.querySelector('[data-op-expand]')?.setAttribute('aria-expanded', String(on));
  applyZoom(sheet.querySelector('[data-op-map]'));
}

function syncUrl() {
  ctx.replace({ view: 'outposts', id: state.open, query: { v: state.open && state.view !== firstView(byId.get(state.open)) ? state.view : null } });
}


export function mount(container, context) {
  root = container; ctx = context;
  bindSheet();
  render(root, html`<div class="page-head"><div><div class="eyebrow">Demolition</div><h1 class="sr-only">${L('전초기지', 'Outposts')}</h1>${demolitionTabs('outposts')}
      <p>${L('최상급 둥지와 요새를 여러 방향에서 살펴보세요. 지도와 함께 나오는 목록에서 화살표를 누르면 시설 철거 방법이나 적 대응 정보를 볼 수 있습니다.', 'Explore Strongholds and Fortresses from different angles. Follow the arrows in the map legend to see demolition details or enemy information.')}</p></div>
    <span class="badge outline">${L(`전초기지 ${outposts.length}곳`, `${outposts.length} outposts`)}</span></div>
    <div id="op-list" class="op-list"></div>`);
  render($('#op-list', root), list());
  root.addEventListener('click', event => {
    const card = event.target.closest('[data-op-open]');
    if (!card || event.ctrlKey || event.metaKey || event.shiftKey || event.button) return;
    event.preventDefault();
    ctx.go({ view: 'outposts', id: card.dataset.opOpen }, { entryState: { outpost: 1 } });
  });
}

export function update(route) {
  const item = byId.get(route.id) ?? null;
  if (item) {
    state.view = item.views.some(v => v[0] === route.query.v) ? route.query.v : firstView(item);
    const fresh = state.open !== item.id;
    state.open = item.id;
    openDetail(item, !fresh);
  } else if (state.open) {
    state.open = null;
    ctx.closeSheet();
  }
}

// Warbond guide: one release-ordered grid, with a warbond sheet and an optional
// item detail alongside it (or in its place on narrow screens).
//   #/warbonds[/<warbond>]?t=<tier>&q=<name>&sort=<order>&item=<gear|arsenal|armor>/<id>&m=<mode>
// The reward board (names, links and item thumbnails) lives
// in warbond-sheet.js and is loaded on demand when a warbond card is hovered or opened.
import { currencyIcons } from '../../data/currency-icons.js';
import { storeTabs, markTile } from '../store-tabs.js';
import { warbonds, warbondTiers, latestWarbondId } from '../../data/warbond-list.js';
import { warbondImages, warbondBannerImages } from '../../data/warbond-covers.js';
import { formatRoute } from '../../core/route.js';
import { collabKeywords, scorer } from '../../core/search.js';
import { renderItems } from '../list.js';
import { html, render, $, $$, badge, icon, reloadPrompt, canPrefetch } from '../dom.js';
import { L, T, lang, count, plural } from '../../core/i18n.js';
// The tile's gear detail (warbond-item.js) loads when a tile is opened: it imports warbond-sheet.js, which this tab
// loads on demand (a static import here loaded the weapon data and tile images with the tab; 2026-12-08).

let root, ctx;
const state = { tier: '', q: '', sort: '', detail: null, item: null, mode: '', bondScroll: 0 };
let itemRender = 0, detailGen = 0, sheetListener = false;
let sheetMod = null, sheetPromise = null;
const byId = new Map(warbonds.map(item => [item.id, item]));

export function preloadWarbondSheet() {
  if (sheetMod) return Promise.resolve(sheetMod);
  // A warmed sheet can render synchronously on click, so its tile translations must be ready too.
  return sheetPromise ||= Promise.all([
    import('./warbond-sheet.js'),
    lang === 'en' ? import('../../i18n/en-loader.js').then(m => m.loadEnglishFor('warbond-sheet')) : null,
  ]).then(([mod]) => (sheetMod = mod), err => { sheetPromise = null; throw err; });
}

const unconfirmedText = () => L('미확인', 'Unconfirmed');
const tierName = id => warbondTiers.find(tier => tier.id === id)?.name || id;
const sc = value => value == null ? unconfirmedText() : value === 0 ? L('무료', 'Free') : html`${count(value)}<small> SC</small>`;

// --- List -------------------------------------------------------------------------------
function cover(warbond, className = 'wb-cover') {
  const image = warbondImages[warbond.id];
  return image ? html`<img class="${className}" src="${image.src}" alt="" width="${image.width}" height="${image.height}" loading="lazy" decoding="async">` : html`<span class="${className}"></span>`;
}

// Card in the game's style: full-bleed cover, tier and release date, three stats, then contents.
function card(warbond) {
  const { unsure } = warbond;
  const contents = [
    warbond.counts.weapons ? L(`무기 ${warbond.counts.weapons}`, `${warbond.counts.weapons} ${plural(warbond.counts.weapons, 'weapon')}`) : '',
    warbond.counts.stratagems ? L(`스트라타젬 ${warbond.counts.stratagems}`, `${warbond.counts.stratagems} ${plural(warbond.counts.stratagems, 'stratagem')}`) : '',
  ].filter(Boolean).join(' · ');
  return html`<article class="card wb-card" data-tier="${warbond.tier}"><button class="card-open" type="button" data-open="${warbond.id}">
    ${cover(warbond)}
    <div class="wb-card-body">
      <div class="wb-card-meta"><span class="tier-tag">${tierName(warbond.tier)}</span><span class="wb-card-date">${warbond.unreleased ? L('출시 예정 · ', 'Upcoming · ') : ''}${warbond.date || unconfirmedText()}</span></div>
      <div><h3>${warbond.name}</h3>${lang === 'en' ? '' : html`<div class="en">${warbond.en}</div>`}</div>
      <dl class="wb-facts">
        <div><dt>${L('가격', 'Price')}</dt><dd>${sc(warbond.price)}</dd></div>
        <div><dt>${L('전체 메달', 'Total medals')}</dt><dd>${warbond.totalCost != null ? count(warbond.totalCost) : unconfirmedText()}</dd></div>
        <div><dt>${L('구성', 'Contents')}</dt><dd>${warbond.pageCount}<small>P</small> ${warbond.itemCount}<small>${L('개', '')}</small></dd></div>
      </dl>
      ${contents || unsure ? html`<p class="wb-card-foot">${contents}${unsure ? badge(L('일부 미확인', 'Some unconfirmed'), 'unknown') : ''}</p>` : ''}
    </div>
  </button></article>`;
}

// "Latest release" banner. latestWarbondId is chosen by the build (newest release date,
// ties by English title — scripts/build-warbonds.mjs pickLatest), so it follows data refreshes.
// Layout: the cover as a full-width strip (cropped top/bottom), then one row with the name on
// the left and the "view pages" button on the right. The up to 2048 px cover exists only for the
// latest warbond; without it the small cover is shown at its own size (never upscaled).
export function latestBanner({ large = warbondBannerImages[latestWarbondId], small = warbondImages[latestWarbondId] } = {}) {
  const warbond = warbonds.find(item => item.id === latestWarbondId);
  if (!warbond) return '';
  const image = large || small;
  const responsive = small && large && small.width < large.width
    ? html`srcset="${small.src} ${small.width}w, ${large.src} ${large.width}w" sizes="(min-width: 1280px) 1240px, 100vw"` : '';
  return html`<section class="wb-latest" aria-labelledby="wb-latest-title">
    ${image ? html`<button class="wb-latest-image" type="button" data-open="${warbond.id}" tabindex="-1" aria-label="${L(`${warbond.name} 페이지별 목록 보기`, `View ${warbond.en} pages`)}"><img class="wb-latest-cover ${large ? '' : 'is-small'}" src="${image.src}" ${responsive} alt="" width="${image.width}" height="${image.height}" fetchpriority="high" decoding="async"></button>` : ''}
    <p class="wb-latest-flag">New Warbond${lang === 'en' ? '' : html` <b>· 최신 출시 채권</b>`}</p>
    <div class="wb-latest-row">
      <div class="wb-latest-name"><span class="tier-tag" data-tier="${warbond.tier}">${tierName(warbond.tier)}</span>
        <h2 id="wb-latest-title">${warbond.name}</h2>${lang === 'en' ? '' : html`<p class="en">${warbond.en}</p>`}</div>
      <button class="button primary wb-latest-cta" type="button" data-open="${warbond.id}">${L('페이지별 목록 보기', 'View pages')} ${icon('arrow', 16)}</button>
    </div>
  </section>`;
}

const SORTS = [
  ['', L('오래된 순', 'Oldest first'), 'date', 1],
  ['new', L('최신순', 'Newest first'), 'date', -1],
  ['price', L('낮은 가격순', 'Lowest SC price'), 'price', 1],
  ['medals', L('전체 메달 적은 순', 'Fewest medals'), 'totalCost', 1],
  ['items', L('항목 많은 순', 'Most items'), 'itemCount', -1],
];
function matchingBonds(q) {
  const match = scorer(q);
  return warbonds.filter(item => match({ names: [item.name, item.en], keywords: collabKeywords(item.id) }));
}

// Keep ties stable and place unknown prices, totals and dates last in either direction.
function sortedBonds(matches, tier, sort) {
  const [, , field, direction] = SORTS.find(([id]) => id === sort) || SORTS[0];
  return matches.filter(item => !tier || item.tier === tier).sort((a, b) => {
    const x = a[field], y = b[field];
    if (x == null || y == null) return Number(x == null) - Number(y == null);
    return x === y ? 0 : x > y ? direction : -direction;
  });
}

const grid = body => html`<div class="grid wb-grid" id="wb-list">${body}</div>`;
const empty = html`<p class="empty" style="grid-column:1/-1">${L('조건에 맞는 전쟁 채권이 없습니다. 검색어나 등급을 바꿔 보세요.', 'No matching warbonds. Try another name or tier.')}</p>`;

export function listContent(tier = '', q = '', sort = '') {
  const items = sortedBonds(matchingBonds(q), tier, sort);
  return grid(items.length ? items.map(card) : empty);
}

function renderList() {
  const matches = matchingBonds(state.q);
  const items = sortedBonds(matches, state.tier, state.sort);
  renderItems($('#wb-list', root), items, card, { empty });
  for (const chip of $$('[data-tier-filter]', root)) {
    const tier = chip.dataset.tierFilter;
    const count = tier ? matches.filter(item => item.tier === tier).length : matches.length;
    chip.setAttribute('aria-pressed', String(tier === state.tier));
    chip.classList.toggle('is-empty', !count);
    $('.count', chip).textContent = count;
  }
  const n = items.length;
  $('#wb-count', root).textContent = L(`${n}종 표시`, `${n} ${plural(n, 'warbond')}`);
  const input = $('#wb-q', root);
  if (input.value !== state.q) input.value = state.q;
  $('#wb-sort', root).value = state.sort;
}

export function itemRoute(route, item, mode = '') {
  return { view: 'warbonds', id: route.id, query: { ...route.query, item, m: mode } };
}

function listRoute() { return { view: 'warbonds', query: { t: state.tier, q: state.q, sort: state.sort } }; }
function syncUrl() { ctx.replace({ ...listRoute(), id: state.detail }); }

// Mark only navigation created here. A copied URL must never send the visitor
// back to an unrelated site when they use one of the close controls.
function pushRoute(route, navigation) {
  ctx.go(route);
  history.replaceState({ ...history.state, warbondNavigation: navigation }, '');
}
function replaceRoute(route) { ctx.replace(route); update(route); }

function closeItem() {
  const route = itemRoute(ctx.route, '');
  if (history.state?.warbondNavigation?.itemParent === formatRoute(route)) history.back();
  else replaceRoute(route);
}

function closeWarbond() {
  const list = listRoute();
  const navigation = history.state?.warbondNavigation;
  if (navigation?.list === formatRoute(list) && navigation.depth > 0) history.go(-navigation.depth);
  else replaceRoute(list);
}

function renderDetailSheet(id, mod) {
  const warbond = mod.warbondById(id);
  if (!warbond) return;
  ctx.openSheet(html`<div class="wb-workspace">
    <section class="wb-item-pane" tabindex="-1" aria-label="${L('항목 상세', 'Item details')}" hidden></section>
    <section class="wb-bond-pane" aria-labelledby="sheet-title">${mod.detailContent(warbond, state.tier)}</section>
  </div>`, {
    wide: true,
    label: `${T(warbond.name)} ${L('상세', 'details')}`,
    onClose: () => { if (state.detail === id) closeWarbond(); },
  });
}

function applyDetailRoute(id, route, mod) {
  const ref = mod.resolveWarbondItem(id, route.query.item);
  const value = ref ? `${ref.view}/${ref.id}` : null;
  // Stratagem modes are checked here; weapon modes live in personal-profiles (100 KB, loaded with the
  // gear view), and weaponDetail falls back to the first mode for an unknown id.
  const mode = ref?.view === 'arsenal' ? (ref.modes?.includes(route.query.m) ? route.query.m : '')
    : ref?.view === 'gear' && /^[a-z0-9-]+$/.test(route.query.m || '') ? route.query.m : '';
  if (value !== state.item || mode !== state.mode) showItem(value, mode, mod);
  // f=<page>-<n>: mark that tile (from the search) once the sheet has rendered.
  const pane = $('.wb-bond-pane');
  if (pane && (route.query.f || $('.wb-tile[data-focus]', pane))) {
    requestAnimationFrame(() => { if (pane.isConnected) markTile(pane, route.query.f); });
  }
}

async function openDetailAsync(id, route, gen) {
  const warbond = byId.get(id);
  if (!warbond) return;
  ctx.openSheet(html`<div class="sheet-top"><span>${tierName(warbond.tier)} · ${L('전쟁 채권', 'Warbond')}</span><button class="icon-button" type="button" data-close aria-label="${L('닫기', 'Close')}" title="${L('닫기', 'Close')}">${icon('close', 18)}</button></div>
    <p class="sheet-content" role="status">${L('목록 불러오는 중…', 'Loading pages…')}</p>`, {
    wide: true,
    label: `${T(warbond.name)} ${L('상세', 'details')}`,
    onClose: () => { if (state.detail === id) closeWarbond(); },
  });
  try {
    const mod = await preloadWarbondSheet();
    if (gen !== detailGen || state.detail !== id || ctx.route.view !== 'warbonds') return;
    renderDetailSheet(id, mod);
    applyDetailRoute(id, ctx.route, mod);
  } catch (error) {
    if (gen !== detailGen || state.detail !== id || ctx.route.view !== 'warbonds') return;
    ctx.openSheet(html`<div class="sheet-top"><span>${tierName(warbond.tier)} · ${L('전쟁 채권', 'Warbond')}</span><button class="icon-button" type="button" data-close aria-label="${L('닫기', 'Close')}">${icon('close', 18)}</button></div>
      <div class="sheet-content">${reloadPrompt(L('목록을 불러오지 못했습니다.', 'Pages could not be loaded.'))}</div>`, {
      wide: true,
      onClose: () => { if (state.detail === id) closeWarbond(); },
    });
    console.error(error);
  }
}

async function showItem(value, mode, mod = sheetMod) {
  const version = ++itemRender;
  const sheet = $('#sheet'), pane = $('.wb-item-pane', sheet), bondPane = $('.wb-bond-pane', sheet);
  if (!pane || !mod) return;
  const previous = state.item;
  // Snapshot before the narrow layout hides the page list. Do not overwrite
  // it with the zero some browsers report while that pane is display:none.
  if (bondPane.getClientRects().length) state.bondScroll = bondPane.scrollTop;
  state.item = value; state.mode = mode;
  sheet.classList.toggle('split', !!value);
  pane.hidden = !value;
  for (const link of $$('[data-wb-item]', sheet)) {
    if (link.dataset.wbItem === value) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  }
  if (!value) {
    bondPane.scrollTop = state.bondScroll;
    render(pane, '');
    if (previous) $$('[data-wb-item]', sheet).find(link => link.dataset.wbItem === previous)?.focus({ preventScroll: true });
    return;
  }
  pane.scrollTop = 0;
  render(pane, html`<p class="sheet-content" role="status">${L('상세 불러오는 중…', 'Loading details…')}</p>`);
  pane.focus({ preventScroll: true });
  try {
    const { itemDetailContent } = await import('./warbond-item.js');
    const content = await itemDetailContent(state.detail, value, mode);
    if (version !== itemRender || ctx.route.view !== 'warbonds' || !sheet.open) return;
    render(pane, content);
  } catch (error) {
    if (version !== itemRender || ctx.route.view !== 'warbonds' || !sheet.open) return;
    render(pane, html`<div class="sheet-content">${reloadPrompt(L('상세를 불러오지 못했습니다.', 'Details could not be loaded.'))}
      <button class="button" type="button" data-wb-item-close>${L('뒤로', 'Back')}</button></div>`);
    console.error(error);
  }
}

function onSheetClick(event) {
  if (ctx.route.view !== 'warbonds' || !event.target.closest('.wb-workspace')) return;
  if (event.target.closest('[data-wb-item-close]')) { closeItem(); return; }
  const link = event.target.closest('[data-wb-item]');
  if (link && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    const route = itemRoute(ctx.route, link.dataset.wbItem);
    if (state.item) replaceRoute(route); // another item replaces the current one
    else {
      const navigation = history.state?.warbondNavigation;
      const list = formatRoute(listRoute());
      pushRoute(route, {
        itemParent: formatRoute(itemRoute(ctx.route, '')),
        ...(navigation?.list === list ? { list, depth: navigation.depth + 1 } : {}),
      });
    }
  }
  const variant = event.target.closest('[data-variant]');
  if (variant && state.item && sheetMod) {
    state.mode = variant.dataset.variant;
    for (const button of $$('[data-variant]', $('#sheet'))) button.setAttribute('aria-pressed', String(button === variant));
    for (const panel of $$('[data-variant-panel]', $('#sheet'))) panel.hidden = panel.dataset.variantPanel !== state.mode;
    ctx.replace(itemRoute(ctx.route, state.item, state.mode));
    const fullPage = $('.wb-full-page', $('#sheet'));
    fullPage.href = formatRoute(sheetMod.fullPageRoute(sheetMod.resolveWarbondItem(state.detail, state.item), state.mode));
  }
}

// --- View lifecycle -------------------------------------------------------------------
export function mount(container, context) {
  root = container; ctx = context;
  state.tier = null; state.detail = null; state.item = null; state.mode = ''; state.bondScroll = 0; ++itemRender; ++detailGen;
  const items = warbonds.reduce((sum, item) => sum + item.itemCount, 0);
  const superCredits = warbonds.every(item => item.price != null) ? warbonds.reduce((sum, item) => sum + item.price, 0) : null;
  const priced = warbonds.filter(item => item.totalCost != null);
  const medalTotal = priced.reduce((sum, item) => sum + item.totalCost, 0);
  const partial = priced.length < warbonds.length;
  render(root, html`<div class="page-head"><div><div class="eyebrow">Store</div><h1 class="sr-only">${L('전쟁 채권', 'Warbonds')}</h1>${storeTabs('warbonds')}
      <p>${L(`전쟁 채권 ${warbonds.length}종의 출시일, 가격, 페이지별 메달 비용과 항목입니다. 카드를 누르면 목록이 열립니다.`, `Release date, price, medal costs and items of all ${warbonds.length} warbonds. Open a card for its pages.`)}</p></div>
      <dl class="tally">
        <div><dt>Warbonds</dt><dd>${warbonds.length}</dd></div>
        <div><dt>Items</dt><dd>${count(items)}</dd></div>
        <div><dt>Pages</dt><dd>${warbonds.reduce((sum, item) => sum + item.pageCount, 0)}</dd></div>
        <div title="${L('모든 전쟁 채권 가격의 합', 'All warbond prices added up')}"><dt>Super Credits</dt><dd><img class="tally-icon" src="${currencyIcons['super-credit'].src}" alt="">${superCredits == null ? unconfirmedText() : count(superCredits)}</dd></div>
        <div title="${partial ? L('전체 메달이 확인된 채권만 합산', 'Only warbonds with confirmed totals are included') : L('모든 항목을 사는 데 드는 메달의 합', 'Medals to buy every item, added up')}"><dt>Medals${partial ? L(` · 확인 ${priced.length}/${warbonds.length}종`, ` · ${priced.length}/${warbonds.length} confirmed`) : ''}</dt><dd><img class="tally-icon" src="${currencyIcons.medal.src}" alt="">${priced.length ? count(medalTotal) : unconfirmedText()}</dd></div>
      </dl></div>
    ${latestBanner()}
    <div class="wb-filters">
      <div class="chips" role="group" aria-label="${L('등급', 'Tier')}">
        <button class="chip" type="button" data-tier-filter="" aria-pressed="true">${L('전체', 'All')} <span class="count">${warbonds.length}</span></button>
        ${warbondTiers.map(tier => html`<button class="chip" type="button" data-tier-filter="${tier.id}" aria-pressed="false">${tier.name} <span class="count">${warbonds.filter(item => item.tier === tier.id).length}</span></button>`)}
      </div>
      <div class="store-search">
        <label class="field">${icon('search', 16)}<input id="wb-q" type="search" class="input" autocomplete="off" aria-label="${L('전쟁 채권 검색', 'Search warbonds')}" placeholder="${L('채권명, 협업 작품 검색', 'Warbond or crossover name')}"></label>
        <select class="select" id="wb-sort" aria-label="${L('전쟁 채권 정렬', 'Sort warbonds')}">${SORTS.map(([id, name]) => html`<option value="${id}">${name}</option>`)}</select>
      </div>
      <div class="store-count"><span id="wb-count" role="status"></span><button type="button" class="link" data-wb-reset>${L('필터 초기화', 'Reset filters')}</button></div>
    </div>
    ${grid()}`);
  // Warm the detail sheet module when a visitor points at or focuses any warbond card.
  const warm = event => {
    if (!sheetPromise && event.target.closest?.('[data-open]') && canPrefetch()) preloadWarbondSheet().catch(() => {});
  };
  root.addEventListener('pointerenter', warm, { capture: true, passive: true });
  root.addEventListener('focusin', warm, { passive: true });
  root.addEventListener('input', event => {
    if (event.target.id === 'wb-q') state.q = event.target.value;
    else if (event.target.id === 'wb-sort') state.sort = event.target.value;
    else return;
    renderList(); syncUrl();
  });
  root.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (!target) return;
    if (target.dataset.tierFilter != null) { state.tier = state.tier === target.dataset.tierFilter ? '' : target.dataset.tierFilter; renderList(); syncUrl(); }
    else if (target.dataset.wbReset != null) {
      Object.assign(state, { tier: '', q: '', sort: '' });
      renderList(); syncUrl(); $('#wb-q', root).focus();
    } else if (target.dataset.open) {
      const list = listRoute();
      pushRoute({ ...list, id: target.dataset.open }, { list: formatRoute(list), depth: 1 });
    }
  });
  if (!sheetListener) {
    sheetListener = true;
    $('#sheet').addEventListener('click', onSheetClick);
    $('#sheet').addEventListener('cancel', event => {
      if (ctx.route.view === 'warbonds' && state.item) { event.preventDefault(); closeItem(); }
    });
  }
}

export function update(route) {
  const tier = warbondTiers.some(t => t.id === route.query.t) ? route.query.t : '';
  const q = route.query.q || '';
  const sort = SORTS.some(([id]) => id === route.query.sort) ? route.query.sort : '';
  if (state.tier !== tier || state.q !== q || state.sort !== sort) {
    Object.assign(state, { tier, q, sort });
    renderList();
  }
  const id = byId.has(route.id) ? route.id : null;
  if (id && id !== state.detail) {
    state.detail = id; state.item = null; state.mode = ''; state.bondScroll = 0; ++itemRender;
    const gen = ++detailGen;
    if (sheetMod) renderDetailSheet(id, sheetMod);
    else { openDetailAsync(id, route, gen); return; }
  } else if (!id && state.detail) {
    state.detail = null; state.item = null; ++itemRender; ++detailGen; ctx.closeSheet();
  }
  if (!id || !sheetMod) return;
  applyDetailRoute(id, route, sheetMod);
}

// Superstore: the Store tab's second page. The wiki's store pages as 3x2 boards with Super Credit
// prices, each page themed on a warbond (or the War Horses set).
//   #/superstore?q=<name>&kind=<type> or #/superstore?f=<page>-<cell>
import { superstorePages, superstoreBoard, superstoreTotal } from '../../data/superstore.js';
import { warbonds } from '../../data/warbond-list.js';
import { storeImages } from '../../data/superstore-images.js';
import { currencyIcons } from '../../data/currency-icons.js';
import { weaponList } from '../../data/weapon-list.js';
import { renderItems } from '../list.js';
import { html, render, $, $$, icon } from '../dom.js';
import { L, lang, count, plural } from '../../core/i18n.js';
import { collabKeywords, indexedFields, personalNames, scorer } from '../../core/search.js';
import { formatRoute } from '../../core/route.js';
import { storeTabs, markTile } from '../store-tabs.js';

const warbondById = new Map(warbonds.map(warbond => [warbond.id, warbond]));
const weaponById = new Map(weaponList.map(weapon => [weapon.id, weapon]));
const wikiUrl = title => `https://helldivers.wiki.gg/wiki/${encodeURIComponent(title.replaceAll(' ', '_'))}`;
const KIND = {
  armor: ['아머', 'Armor'], helmet: ['헬멧', 'Helmet'], cape: ['망토', 'Cape'], 'player-card': ['플레이어 카드', 'Player card'],
  emote: ['감정 표현', 'Emote'], weapon: ['무기', 'Weapon'],
};
const WEAPON_KIND = { primary: ['주 무기', 'Primary'], secondary: ['보조 무기', 'Secondary'], throwable: ['투척', 'Throwable'] };
const SC = html`<img class="wb-medal" src="${currencyIcons['super-credit'].src}" alt="" aria-hidden="true">`;
const boards = superstorePages.map(page => {
  const bond = warbondById.get(page.warbondId);
  const theme = bond ? [bond.name, bond.en, ...collabKeywords(bond.id)] : ['워 호스 세트', 'War Horses set'];
  const tiles = page.items.map((item, i) => {
    const weapon = item.ref?.view === 'gear' && weaponById.get(item.ref.id);
    const names = [item.ko, item.name, item.base, ...(weapon ? personalNames(weapon) : []), ...theme];
    const kindLabel = weapon ? L(...(WEAPON_KIND[weapon.category] ?? KIND.weapon)) : L(...KIND[item.kind]);
    const ko = weapon ? weapon.name : item.ko;
    const en = weapon ? weapon.en : item.base;
    return { ...item, cell: `${page.number}-${i + 1}`, names, weapon, kindLabel,
      label: ko ? L(ko, en) : en, sub: lang === 'en' || !ko ? '' : en };
  });
  return { ...page, tiles };
});
const storeItems = boards.flatMap(board => board.tiles);
const fields = indexedFields(item => item);
export function matchingStoreItems(query, kind) {
  const match = scorer(query);
  return storeItems.filter(item => (!kind || item.kind === kind) && (!query || match(fields(item))));
}

// Weapons and armor open the site's own entry; capes, cards and emotes link to the wiki.
// cell: '<page>-<n>' (n-th tile of that page), the key the search's f= parameter marks.
function tile(item) {
  const { cell, weapon, label: name, sub, kindLabel: kind } = item;
  const image = item.image ? storeImages[item.image] : null;
  const href = weapon ? formatRoute({ view: 'gear', id: weapon.id })
    : item.ref?.view === 'armor' ? formatRoute({ view: 'gear', query: { tab: 'armor', d: item.ref.id } }) : null;
  const body = html`<span class="wb-tile-cost">${SC}<span>${count(item.cost)}</span><span class="sr-only"> SC</span></span>
    <span class="wb-tile-kind">${kind}</span>
    ${image ? html`<img class="wb-tile-img" src="${image.src}" alt="" width="${image.width}" height="${image.height}" loading="lazy" decoding="async">` : ''}
    <span class="wb-tile-name"><b>${name}${href ? '' : html`<span aria-hidden="true"> ↗</span>`}</b>${sub ? html`<small>${sub}</small>` : ''}</span>`;
  const title = [name, sub, kind].filter(Boolean).join('\n');
  const inner = href ? html`<a class="wb-tile-body" href="${href}" title="${title}">${body}</a>`
    : html`<a class="wb-tile-body" href="${wikiUrl(item.link || item.name)}" target="_blank" rel="noopener noreferrer" title="${title}\n${L('위키에서 보기 ↗', 'View on the wiki ↗')}">${body}</a>`;
  return html`<li class="wb-tile" data-cell="${cell}" data-kind="${item.kind}" data-span="${item.colspan}x${item.rowspan}" style="grid-column: ${item.col} / span ${item.colspan}; grid-row: ${item.row} / span ${item.rowspan}" ${image ? '' : 'data-no-image'}>${inner}</li>`;
}

function pageBlock(page) {
  const warbond = warbondById.get(page.warbondId);
  const theme = warbond ? html`<a href="${formatRoute({ view: 'warbonds', id: warbond.id })}">${L(warbond.name, warbond.en)}</a>` : L('워 호스 세트', 'War Horses set');
  return html`<section class="block wb-page ss-page" aria-labelledby="ss-page-${page.number}"><div class="wb-page-head">
      <h3 id="ss-page-${page.number}"><span aria-hidden="true">PAGE_${page.number}</span><span class="sr-only">${L(`${page.number}페이지`, `Page ${page.number}`)}</span></h3>
      <span class="faint">${theme}</span>
      <span class="wb-page-total">${L('페이지 합계', 'Page total')} ${count(page.total)}<small> SC</small></span></div>
    <ul class="wb-board" data-tier="premium" style="--wb-cols: ${superstoreBoard.cols}; --wb-rows: ${superstoreBoard.rows}">${page.tiles.map(tile)}</ul>
    <ul class="ss-matches" aria-hidden="true"></ul></section>`;
}

let root;
export function mount(container, ctx) {
  root = container;
  const hint = L('상품명, 무기 코드, 채권명 검색', 'Search items, weapon codes or warbonds');
  render(container, html`<div class="page-head"><div><div class="eyebrow">Store</div><h1 class="sr-only">${L('슈퍼 스토어', 'Superstore')}</h1>${storeTabs('superstore')}
      <p>${L('슈퍼 크레딧으로 사는 방어구·무기·꾸미기 항목으로, 전쟁 채권에서는 얻을 수 없으며 모든 항목을 상시 판매합니다.',
        'Armor, weapons and cosmetics bought with Super Credits. They cannot be earned from warbonds, and every item is always on sale.')}</p></div>
      <dl class="tally">
        <div><dt>Pages</dt><dd>${superstorePages.length}</dd></div>
        <div><dt>Items</dt><dd>${storeItems.length}</dd></div>
        <div title="${L('모든 항목 가격의 합', 'Every item price added up')}"><dt>Super Credits</dt><dd><img class="tally-icon" src="${currencyIcons['super-credit'].src}" alt="">${count(superstoreTotal.sum)}</dd></div>
      </dl></div>
    <div class="wb-filters">
      <div class="store-search">
        <label class="field">${icon('search', 16)}<input class="input" id="ss-q" type="search" placeholder="${hint}" aria-label="${hint}" autocomplete="off"></label>
        <select class="select" id="ss-kind" aria-label="${L('상품 종류', 'Item type')}">
          <option value="">${L('모든 종류', 'All types')}</option>
          ${Object.entries(KIND).map(([id, name]) => html`<option value="${id}">${L(...name)}</option>`)}
        </select>
      </div>
      <div class="store-count"><span id="ss-count" role="status"></span><button type="button" class="link" data-ss-reset>${L('필터 초기화', 'Reset filters')}</button></div>
    </div>
    <p class="empty" id="ss-empty" hidden>${L('검색 결과가 없습니다. 검색어나 상품 종류를 바꿔 보세요.', 'No results. Try another name or item type.')}</p>
    <div class="ss-pages">${boards.map(pageBlock)}</div>`);
  const apply = query => { ctx.replace({ view: 'superstore', query }); update({ query }); };
  root.addEventListener('input', event => {
    if (!['ss-q', 'ss-kind'].includes(event.target.id)) return;
    apply({ q: $('#ss-q', root).value, kind: $('#ss-kind', root).value });
  });
  root.addEventListener('click', event => {
    if (!event.target.closest('[data-ss-reset]')) return;
    apply({});
    $('#ss-q', root).focus();
  });
}

const matchLabel = item => html`<li><span>${item.label} · ${item.kindLabel}</span><b>${count(item.cost)} SC</b></li>`;

export function update({ query }) {
  const focus = storeItems.some(item => item.cell === query.f) ? query.f : '';
  const q = focus ? '' : query.q || '';
  const kind = !focus && Object.hasOwn(KIND, query.kind) ? query.kind : '';
  const input = $('#ss-q', root);
  if (input.value !== q) input.value = q;
  $('#ss-kind', root).value = kind;
  const matches = matchingStoreItems(q, kind);
  const filtered = Boolean(kind || q.trim());
  const cells = new Map(matches.map(item => [item.cell, item]));
  const board = $('.ss-pages', root);
  // Hide whole pages only. Moving individual tiles would change the game's grid.
  for (const page of $$('.ss-page', board)) {
    const hits = [];
    for (const tile of $$('.wb-tile', page)) {
      const hit = cells.get(tile.dataset.cell);
      if (hit) hits.push(hit);
      tile.toggleAttribute('data-match', filtered && Boolean(hit));
    }
    page.hidden = !hits.length;
    const labels = filtered ? hits : hits.filter(item => item.cell === focus);
    const list = $('.ss-matches', page);
    if (labels.length || list.firstChild) renderItems(list, labels, matchLabel);
  }
  const sum = matches.reduce((total, item) => total + item.cost, 0);
  $('#ss-count', root).textContent = filtered
    ? L(`일치하는 상품 ${cells.size}개 · ${count(sum)} SC`, `${cells.size} matching ${plural(cells.size, 'item')} · ${count(sum)} SC`) : '';
  $('#ss-empty', root).hidden = cells.size > 0;
  markTile(board, focus);
}

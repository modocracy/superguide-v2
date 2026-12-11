// Warbond detail sheet and item pane (loaded on demand when a warbond is opened,
// keeping the main warbond grid free of weapon, armor, stratagem and tile-image data).
import { currencyIcons } from '../../data/currency-icons.js';
import { warbonds, warbondTiers, warbondBoard } from '../../data/warbonds.js';
import { armors } from '../../data/armor.js';
import { warbondImages } from '../../data/warbond-images.js';
import { warbondItemImages } from '../../data/warbond-item-images.js';
import { weaponImages } from '../../data/weapon-images.js';
import { personalWeapons } from '../../data/personal-weapons.js';
import { formatRoute } from '../../core/route.js';
import { stratagemById } from '../../core/catalog.js';
import { html, raw, badge, external, icon } from '../dom.js';
import { L, T, lang, locale } from '../../core/i18n.js';

const byId = new Map(warbonds.map(item => [item.id, item]));
export const warbondById = id => byId.get(id);
const weaponById = new Map(personalWeapons.map(item => [item.id, item]));
// Armor tiles carry no ref (the armor list is built from the warbonds, not the other way
// round), so they are matched by warbond and official name. Some tiles add " Armor".
const armorKey = (warbondId, name) => `${warbondId}|${name.replace(/ Armor$/, '')}`;
const armorByTile = new Map(armors.filter(armor => armor.source.kind === 'warbond').map(armor => [armorKey(armor.source.warbondId, armor.en), armor]));

// Korean name of a tile without a site entry: cosmetics and boosters carry it (`ko`, from the
// build); a helmet takes the Korean name of the armor set with its name (or its wiki link, the
// set name) from the same warbond. Null when unknown, so the English name stays.
export function koreanTileName(item, warbondId) {
  if (item.ko) return item.ko;
  if (item.kind !== 'helmet') return null;
  const armor = [item.link, item.name].filter(Boolean).map(name => armorByTile.get(armorKey(warbondId, name.replace(/ Helmet$/, '')))).find(Boolean);
  return armor?.nameStatus === 'confirmed' ? armor.name : null;
}

const unconfirmedText = () => L('미확인', 'Unconfirmed');
const count = value => value.toLocaleString(locale());
const tierName = id => warbondTiers.find(tier => tier.id === id)?.name || id;
const wikiUrl = title => `https://helldivers.wiki.gg/wiki/${encodeURIComponent(title.replaceAll(' ', '_')).replace(/%2F/g, '/')}`;
const unconfirmed = (title = '') => html`<span class="badge unknown" ${title ? html`title="${title}"` : ''}>${unconfirmedText()}</span>`;
const sc = value => value === 0 ? L('무료', 'Free') : html`${count(value)}<small> SC</small>`;
const medals = value => html`${count(value)}<small>${L(' 메달', ' medals')}</small>`;

const KIND = {
  primary: ['주무기', 'Primary'], secondary: ['보조무기', 'Secondary'], throwable: ['투척', 'Throwable'], weapon: ['무기', 'Weapon'],
  stratagem: ['스트라타젬', 'Stratagem'], booster: ['부스터', 'Booster'], helmet: ['헬멧', 'Helmet'], armor: ['아머', 'Armor'],
  cape: ['망토', 'Cape'], 'player-card': ['플레이어 카드', 'Player card'], pattern: ['패턴', 'Pattern'], emote: ['감정 표현', 'Emote'],
  'victory-pose': ['승리 포즈', 'Victory pose'], title: ['칭호', 'Title'], 'super-credits': ['슈퍼 크레딧', 'Super Credits'], other: ['기타', 'Other'],
};
const WEIGHT = { light: ['경량', 'Light'], medium: ['중간', 'Medium'], heavy: ['중량', 'Heavy'] };
const kindLabel = item => item.kind === 'armor' && WEIGHT[item.weight]
  ? `${L(...KIND.armor)} · ${L(...WEIGHT[item.weight])}` : L(...(KIND[item.kind] || KIND.other));

function cover(warbond, className = 'wb-cover') {
  const image = warbondImages[warbond.id];
  return image ? html`<img class="${className}" src="${image.src}" alt="" width="${image.width}" height="${image.height}" loading="lazy" decoding="async">` : html`<span class="${className}"></span>`;
}

// Only real links belonging to this warbond may be embedded. Ignore malformed,
// unknown and unrelated item parameters without breaking the warbond itself.
export function resolveWarbondItem(warbondId, value) {
  if (typeof value !== 'string') return null;
  const [view, id, extra] = value.split('/');
  if (extra != null || !id || !['gear', 'arsenal', 'armor'].includes(view)) return null;
  return (byId.get(warbondId)?.pages.flatMap(page => page.items) ?? [])
    .map(item => siteEntry(item, warbondId)).find(ref => ref?.view === view && ref.id === id) ?? null;
}

// The site entry a reward tile opens in the item pane, or null when the site has none.
function siteEntry(item, warbondId) {
  if (item.ref) {
    const target = item.ref.view === 'gear' ? weaponById.get(item.ref.id) : item.ref.view === 'arsenal' ? stratagemById.get(item.ref.id) : null;
    return target ? { view: item.ref.view, id: item.ref.id, target } : null;
  }
  const armor = item.kind === 'armor' ? armorByTile.get(armorKey(warbondId, item.name)) : null;
  return armor ? { view: 'armor', id: armor.id, target: armor } : null;
}

// Armor has no page of its own: its full page is the armor tab, scrolled to that set.
export const fullPageRoute = (ref, mode) => ref.view === 'armor'
  ? { view: 'gear', query: { tab: 'armor', a: ref.id } } : { view: ref.view, id: ref.id, query: { m: mode } };

// Medal mark for tile prices: the wiki's Medal icon (decorative; the price is read out as "N medals").
const MEDAL = raw(`<img class="wb-medal" src="${currencyIcons.medal.src}" alt="" aria-hidden="true">`);

// One reward tile at its in-game board position (Acquisitions Page template: col/row/span).
// Weapons, stratagems and armor with a site entry open in the item pane; other items link to the wiki.
// cell: '<page>-<n>' (n-th tile of that page), the key the search's f= parameter marks.
export function tile(item, warbondId, { placed = true, cell = '', tier = '' } = {}) {
  const ref = siteEntry(item, warbondId), target = ref?.target;
  const ko = target ? null : koreanTileName(item, warbondId);
  // Official English directly (not via the dictionary: a Korean name can be shared, e.g. 스토커).
  const shownName = target ? L(target.name || target.en, target.en || target.name) : item.kind === 'super-credits' && item.superCredits ? `${count(item.superCredits)} SC` : ko ? L(ko, item.name) : item.name;
  const sub = lang === 'en' ? '' : target ? (target.name && target.name !== target.en ? target.en : '') : ko ? item.name : '';
  // A weapon whose gear picture is its game model's render (weapon-images.js "game") shows that picture on its tile
  // too (user request 2026-12-10: the wiki's pictures of the new weapons are small or missing).
  const gamePicture = ref?.view === 'gear' && weaponImages[ref.id]?.game ? weaponImages[ref.id] : null;
  const image = gamePicture ?? (item.image ? warbondItemImages[item.image] : null);
  const notes = [];
  if (item.costStatus !== 'confirmed') notes.push(L(`비용 미확인: 템플릿 ${item.templateCost ?? '—'} · 표 ${item.tableCost ?? '—'}`, `Cost unconfirmed: template ${item.templateCost ?? '—'} · table ${item.tableCost ?? '—'}`));
  if (item.pageStatus) notes.push(L(`페이지 미확인: 표에는 ${item.tablePage}페이지`, `Page unconfirmed: the table puts it on page ${item.tablePage}`));
  if (item.nameStatus) notes.push(L(`이름 표기 미확인: 표에는 ${item.tableName}`, `Name spelling unconfirmed: the table says ${item.tableName}`));
  const title = [shownName, sub, kindLabel(item), ...notes].filter(Boolean).join('\n');
  const cost = item.cost != null
    ? html`<span class="wb-tile-cost">${MEDAL}<span>${count(item.cost)}</span><span class="sr-only">${L(' 메달', ' medals')}</span></span>`
    : html`<span class="wb-tile-cost">${unconfirmed()}</span>`;
  const wiki = !target && item.kind !== 'super-credits' && item.kind !== 'title';
  const body = html`${cost}
    <span class="wb-tile-kind">${kindLabel(item)}</span>
    ${image ? html`<img class="wb-tile-img" src="${image.src}" alt="" width="${image.width}" height="${image.height}" loading="lazy" decoding="async">` : ''}
    <span class="wb-tile-name"><b>${shownName}${wiki ? html`<span aria-hidden="true"> ↗</span>` : ''}</b>${sub ? html`<small>${sub}</small>` : ''}</span>
    ${item.costStatus === 'confirmed' && notes.length ? html`<span class="wb-tile-flag">${unconfirmed()}</span>` : ''}`;
  const inner = target
    ? html`<a class="wb-tile-body" data-wb-item="${ref.view}/${ref.id}" href="${formatRoute({ view: 'warbonds', id: warbondId, query: { t: tier, item: `${ref.view}/${ref.id}` } })}" title="${title}">${body}</a>`
    : wiki ? html`<a class="wb-tile-body" href="${wikiUrl(item.link || item.name)}" target="_blank" rel="noopener noreferrer" title="${title}\n${L('위키에서 보기 ↗', 'View on the wiki ↗')}">${body}</a>`
      : html`<div class="wb-tile-body" title="${title}">${body}</div>`;
  const area = placed ? `grid-column: ${item.col} / span ${item.colspan}; grid-row: ${item.row} / span ${item.rowspan}` : '';
  return html`<li class="wb-tile" ${cell ? html`data-cell="${cell}"` : ''} data-kind="${item.kind}" data-span="${item.colspan}x${item.rowspan}" ${area ? html`style="${area}"` : ''} ${notes.length ? 'data-unsure' : ''} ${image ? '' : 'data-no-image'}>${inner}</li>`;
}

// One page as the in-game 5×3 board. A page whose template layout does not fill the board
// (layoutStatus 미확인: an announced warbond, Desert Legionnaires) falls back to one cell per item.
export function pageBlock(page, warbond, tier = '') {
  const unlock = page.number === 1 ? L('처음부터 해금', 'Unlocked from the start')
    : page.unlock != null ? L(html`이 채권에서 메달 <b>${count(page.unlock)}</b>개 사용 시 해금`, html`Unlocks after spending <b>${count(page.unlock)}</b> medals in this warbond`)
      : html`${L('해금 조건', 'Unlock')} ${unconfirmed()}`;
  const placed = page.layoutStatus === 'confirmed';
  return html`<section class="block wb-page" aria-labelledby="wb-page-${page.number}"><div class="wb-page-head">
      <h3 id="wb-page-${page.number}"><span aria-hidden="true">PAGE_${page.number}</span><span class="sr-only">${L(`${page.number}페이지`, `Page ${page.number}`)}</span></h3>
      <span class="faint">${unlock}</span>
      <span class="wb-page-total">${page.cost != null ? html`${L('합계', 'Total')} ${medals(page.cost)}` : html`${L('합계', 'Total')} ${unconfirmed()}`}</span></div>
    <ul class="wb-board ${placed ? '' : 'is-unplaced'}" data-tier="${warbond.tier}" style="--wb-cols: ${(warbond.board ?? warbondBoard).cols}; --wb-rows: ${(warbond.board ?? warbondBoard).rows}">${page.items.map((item, i) => tile(item, warbond.id, { placed, cell: `${page.number}-${i + 1}`, tier }))}</ul>
${placed ? '' : html`<p class="faint">${L('타일 배치를 알 수 없어 순서대로 놓았습니다(배치 미확인).', 'The tile layout is unknown, so the tiles are listed in order (layout unconfirmed).')}</p>`}</section>`;
}

export function detailContent(warbond, tier = '') {
  const image = warbondImages[warbond.id];
  const fact = (label, value, caption = '') => html`<div><dt>${label}</dt><dd class="${typeof value === 'string' ? 'dim' : ''}">${value}</dd>${caption ? html`<div class="caption">${caption}</div>` : ''}</div>`;
  return html`<div class="sheet-top"><span>${tierName(warbond.tier)} · ${L('전쟁 채권', 'Warbond')}</span><button class="icon-button" type="button" data-close aria-label="${L('닫기', 'Close')}" title="${L('닫기', 'Close')}">${icon('close', 18)}</button></div>
  <div class="sheet-content">
    <div class="wb-hero">${cover(warbond, 'wb-hero-cover')}<div><h2 id="sheet-title">${warbond.name}</h2>${lang === 'en' ? '' : html`<p>${warbond.en}</p>`}
      <div class="chips" style="margin-top:6px">${badge(tierName(warbond.tier), 'outline')}${badge(L(`${warbond.pages.length}페이지 · ${warbond.itemCount}개`, `${warbond.pages.length} pages · ${warbond.itemCount} items`))}</div></div></div>
    <dl class="detail-grid wb-info">
      ${fact(L('출시일', 'Release date'), warbond.date || unconfirmedText())}
      ${fact(L('가격', 'Price'), sc(warbond.price))}
      ${fact(L('모든 항목 구매', 'Every item'), warbond.totalCost != null ? medals(warbond.totalCost) : unconfirmedText())}
      ${fact(L('모든 페이지 해금', 'Unlock every page'), warbond.allPages != null ? medals(warbond.allPages) : unconfirmedText(), L('이 전쟁 채권에서 사용한 메달 누계', 'Medals spent in this warbond'))}
      ${fact(L('슈퍼 크레딧 회수', 'Super Credits inside'), warbond.creditClaim == null ? unconfirmedText() : warbond.creditClaim === 0 ? L('없음', 'None') : sc(warbond.creditClaim), L('항목으로 얻는 슈퍼 크레딧 합계', 'Super Credits you can claim as items'))}
      ${fact(L('무기 · 스트라타젬', 'Weapons · stratagems'), html`${count(warbond.counts.weapons)}<small> · </small>${count(warbond.counts.stratagems)}`, L('누르면 이 창에서 상세 보기', 'Tap one to view its details here'))}
    </dl>
    ${warbond.pages.map(page => pageBlock(page, warbond, tier))}
    <div class="sources">
      ${external(warbond.source, L('위키 항목', 'Wiki page'))}
      ${image ? external(image.source, L('표지 원본', 'Cover source')) : ''}
    </div>
  </div>`;
}

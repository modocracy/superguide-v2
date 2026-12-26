// Boosters tab of the gear view.
//   #/gear?tab=boosters&q=<name> or &b=<booster>   (b: scroll to and mark one booster)
// Loaded on demand by gear.js.
import { boosters } from '../../data/boosters.js';
import { boosterGameIcons } from '../../data/game-ui-icons.js';
import { warbonds } from '../../data/warbond-list.js';
import { html, external } from '../dom.js';
import { renderSearchList } from '../list-search.js';
import { collabKeywords } from '../../core/search.js';
import { L, lang } from '../../core/i18n.js';

const warbondById = new Map(warbonds.map(warbond => [warbond.id, warbond]));
// Each booster shows the game's own icon (game-ui-icons.js, user request 2026-12-07), the wiki's where there is none.

function boosterCard(booster, focus) {
  const warbond = warbondById.get(booster.warbondId);
  const description = lang === 'en' ? booster.descriptionEn : booster.description;
  const detail = lang === 'en' ? booster.detailEn : booster.detail;
  return html`<li class="info-item" id="booster-${booster.id}" ${booster.id === focus ? 'data-focus' : ''}>
    <span class="info-icon"><img src="${(boosterGameIcons[booster.id] ?? booster.icon).src}" alt="" width="56" height="56" loading="lazy" decoding="async"></span>
    <div class="info-body">
      <h3>${booster.name}</h3>
      ${lang === 'en' || booster.name === booster.en ? '' : html`<p class="en">${booster.en}</p>`}
      ${description ? html`<p class="info-desc">${description}</p>` : ''}
      ${detail ? html`<p class="info-detail">${detail.split('\n').map((line, i) => i ? html`<br>${line}` : line)}</p>` : ''}
      ${booster.tips ? html`<p class="info-tips-label">${L('실전 팁', 'Field tips')}</p>${(lang === 'en' ? booster.tipsEn : booster.tips).map(line => html`<p class="info-detail">${line}</p>`)}` : ''}
      <p class="armor-source"><a href="#/warbonds/${booster.warbondId}">${warbond.name}</a>${booster.page ? L(` · ${booster.page}페이지`, ` · page ${booster.page}`) : ''}${booster.cost ? L(` · ${booster.cost} 메달`, ` · ${booster.cost} medals`) : ''}
        ${external(booster.wiki, L('위키 항목', 'Wiki page'))}</p>
    </div>
  </li>`;
}

/** Renders the boosters tab into panel. state.focus marks one booster. */
export function renderBoosters(panel, { state, onChange }) {
  renderSearchList(panel, {
    state, onChange, items: boosters,
    hint: L('부스터 이름, 효과, 채권명 검색', 'Search boosters, effects or warbonds'),
    fields(item) {
      const bond = warbondById.get(item.warbondId);
      return {
        names: [item.name, item.en, bond?.name, bond?.en], keywords: collabKeywords(item.warbondId),
        text: [item.description, item.descriptionEn, item.detail, item.detailEn, ...(item.tips ?? []), ...(item.tipsEn ?? [])],
      };
    },
    list: (rows, focus) => html`<ul class="info-list">${rows.map(item => boosterCard(item, focus))}</ul>`,
  });
}

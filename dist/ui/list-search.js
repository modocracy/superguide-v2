// Inline search for small, text-heavy lists. Replace the results only, so an
// input method composing Korean keeps its selection and the planner stays open.
import { L } from '../core/i18n.js';
import { search } from '../core/search.js';
import { $, html, icon, render } from './dom.js';

export function renderSearchList(panel, { state, items, fields, hint, intro = '', list, onChange }) {
  const focus = items.some(item => item.id === state.focus) ? state.focus : '';
  const query = focus ? '' : state.q || '';
  const matching = q => q ? search(items, q, fields) : items;
  const count = n => L(`${items.length}개 중 ${n}개`, `${n} of ${items.length}`);
  const content = (rows, mark) => rows.length ? list(rows, mark)
    : html`<p class="empty">${L('검색 결과가 없습니다. 검색어를 바꿔 보세요.', 'No results. Try another search.')}</p>`;
  const rows = matching(query);
  render(panel, html`${intro}
    <div class="list-search">
      <label class="field">${icon('search', 16)}<input type="search" class="input" data-list-query value="${query}" placeholder="${hint}" aria-label="${hint}" autocomplete="off"></label>
      <span class="faint" role="status" data-list-count>${count(rows.length)}</span>
      <button type="button" class="link" data-list-reset ${query ? '' : 'hidden'}>${L('검색 초기화', 'Clear search')}</button>
    </div>
    <div data-list-results>${content(rows, focus)}</div>`);
  if (!onChange) return;
  const input = $('[data-list-query]', panel);
  const reset = $('[data-list-reset]', panel);
  function filter() {
    state.focus = '';
    state.q = input.value;
    const next = matching(state.q);
    $('[data-list-count]', panel).textContent = count(next.length);
    reset.hidden = !state.q;
    render($('[data-list-results]', panel), content(next, ''));
    onChange();
  }
  input.addEventListener('input', filter);
  reset.addEventListener('click', () => { input.value = ''; filter(); input.focus(); });
  const marked = focus && $('[data-focus]', panel);
  if (marked) requestAnimationFrame(() => { if (marked.isConnected && !panel.hidden) marked.scrollIntoView({ block: 'center' }); });
}

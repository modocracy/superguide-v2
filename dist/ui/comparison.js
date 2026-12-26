// Side-by-side gear and stratagem comparisons share selection, navigation and
// accessibility. Each view supplies its own rows and calculations.
import { renderItems } from './list.js';
import { formatRoute } from '../core/route.js';
import { L, T } from '../core/i18n.js';
import { $, $$, html, icon, render, copyPageLink } from './dom.js';

export const MAX_COMPARE = 4;
export const compareAction = selected => selected ? L('비교에서 빼기', 'Remove from comparison') : L('비교에 담기', 'Add to compare');

export function comparisonIds(value, byId) {
  const ids = new Set();
  for (const id of String(value || '').split(',')) {
    if (byId.has(id)) ids.add(id);
    if (ids.size === MAX_COMPARE) break;
  }
  return [...ids];
}

// Keep the filters behind the comparison, but do not carry a detail mode into it.
export function comparisonRoute({ view, query }, ids, differences) {
  const { compare, diff, m, full, ...filters } = query;
  if (ids.length >= 2) {
    filters.compare = ids.join(',');
    if (differences) filters.diff = '1';
  }
  return { view, query: filters };
}

export const compareHead = (items, { art, name, sub }) => html`<thead><tr><th></th>${items.map(item => html`<th scope="col"><div class="compare-head">
  <button type="button" class="compare-head-open" data-compare-detail="${item.id}" title="${L('상세 보기', 'View details')}">${art(item)}<span>${name(item)}<small>${sub(item)}</small></span></button>
  <button class="icon-button" type="button" data-compare-remove="${item.id}" aria-label="${name(item)} ${L('비교에서 빼기', 'Remove from comparison')}" title="${L('비교에서 빼기', 'Remove from comparison')}">${icon('close', 16)}</button></div></th>`)}</tr></thead>`;

export const compareControls = () => html`<div class="compare-controls">
  <label class="compare-diff"><input type="checkbox" data-compare-diff> ${L('값이 다른 줄만 보기', 'Only rows that differ')}</label>
  <button type="button" class="button small ghost" data-compare-copy>${L('비교 링크 복사', 'Copy comparison link')}</button>
</div>`;

// Only the comparison table is filtered, never a table in a simulation.
function filterRows(sheet, differences) {
  for (const row of $$('.compare-table.side tbody tr', sheet)) {
    row.hidden = differences && new Set($$('td', row).map(cell => cell.textContent.trim())).size === 1;
  }
}

export function createComparison({ state, byId, name, content, label }) {
  let root, ctx;
  let differences = false;
  const title = id => T(name(byId.get(id)));
  const buttonLabel = id => `${title(id)} ${compareAction(state.compare.has(id))}`;
  const buttonIcon = selected => icon(selected ? 'check' : 'plus', 16);
  function button(id) {
    const selected = state.compare.has(id);
    return html`<button class="compare-toggle" type="button" data-compare="${id}" aria-pressed="${selected}" aria-label="${buttonLabel(id)}" title="${compareAction(selected)}">${buttonIcon(selected)}</button>`;
  }
  // A filtered-out card misses in-place selection updates. Check it when it returns.
  function renderCards(grid, items, card, empty) {
    renderItems(grid, items, card, {
      empty, version: state.mod,
      current: (node, item) => node.classList.contains('selected') === state.compare.has(item.id),
    });
  }
  function renderTray() {
    const tray = $('[data-compare-tray]', root);
    const names = [...state.compare].map(title);
    tray.hidden = !names.length;
    render(tray, !names.length ? '' : html`<span class="names">${icon('compare', 18)} ${names.join(' · ')}</span>
      <span class="num">${names.length}/${MAX_COMPARE}</span>
      <button class="button small" type="button" data-compare-clear>${L('비우기', 'Clear')}</button>
      <button class="button small primary" type="button" data-compare-open ${names.length < 2 ? html`disabled title="${L('2개 이상 담으면 비교할 수 있습니다', 'Add 2 or more to compare')}"` : ''}>${L('비교하기', 'Compare')}</button>`);
  }
  function mount(container, context) {
    root = container;
    ctx = context;
    renderTray();
  }
  // Update in place. Rebuilding the grid discards the focus and measured card heights.
  function select(ids) {
    const previous = state.compare;
    state.compare = new Set(ids);
    for (const id of new Set([...previous, ...ids])) {
      if (previous.has(id) === state.compare.has(id)) continue;
      const control = $(`[data-compare="${CSS.escape(id)}"]`, root);
      if (!control) continue;
      const selected = state.compare.has(id);
      control.closest('.card').classList.toggle('selected', selected);
      control.setAttribute('aria-pressed', String(selected));
      control.setAttribute('aria-label', buttonLabel(id));
      control.title = compareAction(selected);
      render(control, buttonIcon(selected));
    }
    renderTray();
  }
  function toggle(id) {
    if (!byId.has(id)) return false;
    if (state.compare.has(id)) select([...state.compare].filter(other => other !== id));
    else if (state.compare.size >= MAX_COMPARE) {
      ctx.toast(L(`비교는 최대 ${MAX_COMPARE}개까지입니다. 하나를 빼 주세요.`, `You can compare up to ${MAX_COMPARE}. Remove one first.`));
      return false;
    } else select([...state.compare, id]);
    return true;
  }
  function open() {
    if (state.compare.size < 2) return;
    ctx.go(comparisonRoute(ctx.route, [...state.compare], differences), { entryState: { comparison: true } });
  }
  function close() {
    // Back or a different route already dismissed this table.
    if (!ctx.route?.query.compare || location.hash !== formatRoute(ctx.route)) return;
    if (history.state?.comparison) history.back();
    else ctx.replace(comparisonRoute(ctx.route, []));
  }
  const copyLink = () => copyPageLink(ctx.toast, L('비교 링크를 복사했습니다.', 'Comparison link copied.'));
  function show(keepScroll = false) {
    const ids = [...state.compare];
    differences = ctx.route.query.diff === '1';
    ctx.replace(comparisonRoute(ctx.route, ids, differences));
    ctx.openSheet(content(ids.map(id => byId.get(id))), { wide: true, label, keepScroll, onClose: close });
    const sheet = $('#sheet');
    const box = $('[data-compare-diff]', sheet);
    box.checked = differences;
    if (differences) filterRows(sheet, true);
    box.addEventListener('change', () => {
      differences = box.checked;
      filterRows(sheet, differences);
      ctx.replace(comparisonRoute(ctx.route, ids, differences));
    });
    $('[data-compare-copy]', sheet).addEventListener('click', copyLink);
  }
  function remove(id) {
    const index = [...state.compare].indexOf(id);
    if (index < 0) return;
    toggle(id);
    if (state.compare.size < 2) { ctx.closeSheet(); return; }
    show(true);
    const remaining = $$('#sheet [data-compare-remove]');
    remaining[Math.min(index, remaining.length - 1)]?.focus({ preventScroll: true });
  }
  function update(route) {
    const active = !route.id && state.tab === 'browse' && route.query.compare;
    const ids = active ? comparisonIds(route.query.compare, byId) : [];
    if (ids.length < 2) {
      if ($('#sheet[open] [data-compare-diff]')) ctx.closeSheet();
      if (active) {
        ctx.replace(comparisonRoute(route, []));
        ctx.toast(L('비교할 수 있는 항목이 두 개 미만입니다.', 'This link has fewer than two available items to compare.'));
      }
      return;
    }
    select(ids);
    show();
  }
  function clear() { differences = false; select([]); }
  return { mount, button, toggle, renderCards, clear, open, remove, update };
}

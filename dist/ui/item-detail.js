import { L, locale } from '../core/i18n.js';
import { $, $$, html, icon, raw } from './dom.js';
import { stickyInTop, topBarButton } from './sheet-top.js';

export const FORCE_NOTE = L(
  '철거력은 시설을 파괴하는 데 필요한 힘이며, 저지력은 적의 동작을 끊는 힘(적마다 기준값이 다름), 넉백은 밀어내는 힘입니다.',
  'Demolition force is what it takes to destroy a structure, stagger force interrupts an enemy (each enemy has its own threshold), and push force knocks it back.',
);

// Tooltips on the key stats (user request 2026-11-30). Durable damage blends with normal damage by the part's
// durability, as combat.js directDamage counts it; penetration against armor is combat.js armorFactor.
// The example uses the weapon's own direct and durable damage on a 50% durable part, rounded down as the engine does
// (user request 2026-11-30); without both numbers only the rule is given.
export function durableNote(direct, durable) {
  const rule = L('단단한 부위일수록 일반 피해 대신 내구 피해가 들어갑니다. 들어가는 피해 = 직격 피해 × (1 − 부위 내구도) + 내구 피해 × 부위 내구도.',
    "The tougher a part, the more durable damage replaces direct damage. Damage dealt = direct × (1 − the part's durability) + durable × durability.");
  if (!Number.isFinite(direct) || !Number.isFinite(durable)) return rule;
  const n = v => v.toLocaleString(locale(), { maximumFractionDigits: 2 });
  if (direct === durable) return `${rule} ${L(`이 무기는 직격 피해와 내구 피해가 같아서(둘 다 ${n(direct)}) 부위 내구도와 상관없이 들어가는 피해가 같습니다.`, `This weapon's direct and durable damage are both ${n(direct)}, so it deals ${n(direct)} whatever the part's durability.`)}`;
  const half = Math.floor(direct * 0.5 + durable * 0.5 + 1e-9);
  return `${rule} ${L(`예: 이 무기(직격 ${n(direct)}, 내구 ${n(durable)})가 내구도 50% 부위에 맞으면 ${n(direct)} × 0.5 + ${n(durable)} × 0.5 = ${n(half)}입니다.`, `For example, this weapon (direct ${n(direct)}, durable ${n(durable)}) hitting a 50% durable part deals ${n(direct)} × 0.5 + ${n(durable)} × 0.5 = ${n(half)}.`)}`;
}
export const AP_NOTE = L(
  '관통이 부위 장갑보다 높으면 피해가 100%, 같으면 65% 들어가고, 낮으면 튕겨서 0%입니다. 비스듬히 맞으면 관통이 낮게 적용되어 튕길 수 있고, 폭발은 안쪽 반경 밖에서 관통이 1 낮아집니다(2 아래로는 내려가지 않음).',
  'Penetration above the part\'s armor deals 100% damage, equal 65%, and below it the shot bounces off for 0%. A glancing hit counts lower penetration and can ricochet, and an explosion loses 1 penetration outside its inner radius (never below 2).',
);
// Ergonomics below 30 (user request 2026-11-30): the attachment hint only where the attachment table can reach 30.
export const ERGONOMICS_LOW = 30;
export const ergonomicsNote = canReach => (canReach
  ? L(`인체공학형이 ${ERGONOMICS_LOW}보다 낮으면 조준을 옮길 때 총이 무겁게 따라와 쓰기 불편할 수 있습니다. 이 무기는 부착물을 바꿔 ${ERGONOMICS_LOW} 이상으로 올릴 수 있으니 부착물을 조정하거나, 인체공학형을 높여 주는 방어구 패시브(이상적인 체형, 진정한 위용)와 함께 쓰는 것이 좋습니다.`,
    `Below ${ERGONOMICS_LOW} ergonomics the gun lags behind your aim and can feel sluggish. Its attachments can bring it to ${ERGONOMICS_LOW} or more, so adjust them, or pair it with an armor passive that raises ergonomics (Peak Physique, True Grit).`)
  : L(`인체공학형이 ${ERGONOMICS_LOW}보다 낮으면 조준을 옮길 때 총이 무겁게 따라와 쓰기 불편할 수 있습니다. 인체공학형을 높여 주는 방어구 패시브(이상적인 체형, 진정한 위용)와 함께 쓰는 것이 좋습니다.`,
    `Below ${ERGONOMICS_LOW} ergonomics the gun lags behind your aim and can feel sluggish. Pair it with an armor passive that raises ergonomics (Peak Physique, True Grit).`));

// The fear and slow of the flame weapons' particles and the Meltagun's beam (user request 2026-12-07).
export const FEAR_SLOW_NOTE = () => L('맞은 적에게 1초간 공포 및 0.5초간 슬로우를 겁니다.', 'Hit enemies are frightened for 1 s and slowed for 0.5 s.');
export const detailStatCell = (stat, keepClass = false) => html`<div><dt>${stat.icon ? html`<span class="ico-${stat.icon}" aria-hidden="true"></span>` : ''}${stat.label}</dt><dd${stat.dim || keepClass ? raw(` class="${stat.dim ? 'dim' : ''}"`) : ''}>${stat.text}${stat.unit ? html`<small>${stat.unit}</small>` : ''}</dd>${stat.caption ? html`<div class="caption">${stat.caption}</div>` : ''}${stat.warn ? html`<div class="caption force-note">${stat.warn}</div>` : ''}</div>`;

export function bindItemSheetActions(viewName, state, ctx, { onCompare = null, onVariant = null, onCompareOpen = null, onCompareRemove = null, onCompareDetail = null } = {}) {
  const sheet = $('#sheet');
  sheet.addEventListener('click', event => {
    if (document.body.dataset.view !== viewName) return;
    if (onCompare) {
      const compareBtn = event.target.closest('[data-compare]');
      if (compareBtn) onCompare(compareBtn.dataset.compare);
    }
    // The comparison sheet's column heads (compareHead), and the detail sheet's way into the comparison.
    const remove = event.target.closest('[data-compare-remove]');
    if (remove) { onCompareRemove?.(remove.dataset.compareRemove); return; }
    const detail = event.target.closest('[data-compare-detail]');
    if (detail) { onCompareDetail?.(detail.dataset.compareDetail); return; }
    if (event.target.closest('[data-compare-open]')) { onCompareOpen?.(); return; }
    const pick = event.target.closest('[data-variant]');
    if (pick) {
      selectItemVariant(state, pick.dataset.variant);
      onVariant?.();
    }
    if (event.target.closest('[data-item-detail-toggle]')) toggleItemDetail(ctx);
  });
}

// Close the open sheet the way its close button does, then go on. The sheet's own close handling may step back in
// history (an item panel's entry, a sheet's own mark), and that has to finish first.
export function afterSheetClose(next) {
  const sheet = $('#sheet');
  if (!sheet.open) { next(); return; }
  const back = history.state?.itemDetail === 'panel' || history.state?.comparison || history.state?.sheetMark != null;
  sheet.addEventListener('close', () => {
    if (back) addEventListener('popstate', () => setTimeout(next), { once: true });
    else setTimeout(next);
  }, { once: true });
  sheet.close();
}

export function itemDetailToggle(expanded) {
  return html`<button class="button ghost item-detail-toggle" type="button" data-item-detail-toggle aria-expanded="${String(expanded)}">
    <span class="item-detail-expand">${icon('expand', 16)} ${L('전체 화면', 'Full screen')}</span>
    <span class="item-detail-collapse">${icon('collapse', 16)} ${L('패널로 돌아가기', 'Back to panel')}</span>
  </button>`;
}

export function detailColumns(...sections) {
  const visible = sections.filter(Boolean);
  if (visible.length < 2) return visible[0] ?? '';
  return html`<div class="item-detail-columns">${visible.map(section => html`<div>${section}</div>`)}</div>`;
}

export function detailModeList(title, modes) {
  return html`<section class="block"><h3>${title}</h3>
    <div class="item-detail-columns">${modes.map(({ name, content }) => html`<section class="item-detail-mode"><h4>${name}</h4>${content}</section>`)}</div>
  </section>`;
}

export function detailDisclosure(title, content, { className, expanded, meta = '' }) {
  const heading = html`<h3>${title}</h3>${meta}`;
  return expanded
    ? html`<section class="block ${className}"><header class="item-detail-section-heading">${heading}</header>${content}</section>`
    : html`<details class="block ${className} disclosure"><summary>${heading}</summary>${content}</details>`;
}

// A mode tab's stats, titled like the key stats of a weapon without modes (user request 2026-11-25). aside: controls
// on the right of the title (the Shear's beam and burst tabs, user request 2026-12-11).
export function itemVariantPanel(id, selected, content, aside = '') {
  const title = html`<h3 class="variant-panel-title">${L('기본 수치', 'Key stats')}</h3>`;
  return html`<div class="variant-panel" data-variant-panel="${id}" ${id === selected ? '' : raw('hidden')}>${aside ? html`<div class="variant-tabs">${title}${aside}</div>` : title}${content}</div>`;
}

export function openItemPanel(ctx, id) {
  const { query, view } = ctx.route;
  ctx.go({ view, id, query: { ...query, m: '', full: '' } }, { entryState: { itemDetail: 'panel' } });
}

export function toggleItemDetail(ctx) {
  const route = ctx.route;
  const expanded = route.query.full === '1';
  if (expanded && history.state?.itemDetail === 'expanded') {
    history.back();
    return;
  }
  const next = { ...route, query: { ...route.query, full: expanded ? '' : '1' } };
  ctx.go(next, expanded ? { replace: true } : { entryState: { itemDetail: 'expanded' } });
}

function panelSnapshot(body) {
  return {
    scrollTop: body.scrollTop,
    disclosures: $$('details', body).map(section => section.open),
    firingMode: $('[data-fire-mode][aria-pressed="true"]', body)?.dataset.fireMode,
  };
}

function restorePanel(body, snapshot) {
  const sections = $$('details', body);
  snapshot.disclosures.forEach((open, index) => { if (sections[index]) sections[index].open = open; });
  if (snapshot.firingMode) {
    const button = $$('[data-fire-mode]', body).find(item => item.dataset.fireMode === snapshot.firingMode);
    if (button && button.getAttribute('aria-pressed') !== 'true') button.click();
  }
  body.scrollTop = snapshot.scrollTop;
}

export function openItemSheet(ctx, state, content, { label, keepScroll = false }) {
  const body = $('#sheet-body');
  const toggleFocused = document.activeElement?.matches('[data-item-detail-toggle]');
  const previousPanel = keepScroll && !state.expanded && !$('#sheet').classList.contains('expanded') ? panelSnapshot(body) : null;
  ctx.openSheet(content, {
    expanded: state.expanded,
    keepScroll,
    label,
    onCollapse: () => toggleItemDetail(ctx),
    onClose: () => {
      if (!state.detail) return;
      if (history.state?.itemDetail === 'panel') {
        history.back();
        return;
      }
      state.detail = null;
      state.variant = '';
      state.expanded = false;
      state.panelSnapshot = null;
      const { view, query } = ctx.route;
      ctx.replace({ view, query: { ...query, m: '', full: '' } });
    },
  });
  if (previousPanel) restorePanel(body, previousPanel);
  if (toggleFocused) $('[data-item-detail-toggle]', body)?.focus({ preventScroll: true });
  stickyModes(body);
}

const stickyModes = body => {
  stickyInTop(body, [{ el: $('.variant-tabs .segmented', body), className: 'sheet-top-modes' }]);
  // The full-screen button sits in the top bar left of the close button from the start (user request 2026-12-08),
  // no longer a copy that shows once scrolled away.
  topBarButton(body, $('.item-detail-toggle', body));
};

export function selectItemVariant(state, variant) {
  state.variant = variant;
  const sheet = $('#sheet');
  const buttons = $$('[data-variant]', sheet);
  const selected = variant || buttons[0]?.dataset.variant;
  for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.variant === selected));
  for (const panel of $$('[data-variant-panel]', sheet)) panel.hidden = panel.dataset.variantPanel !== selected;
  // Parts that do not apply to some modes (data-variant-hide lists them), e.g. the recoil simulation.
  for (const part of $$('[data-variant-hide]', sheet)) part.hidden = part.dataset.variantHide.split(' ').includes(selected);
}

export function updateItemDetail(ctx, state, route, id, variants, openDetail, { refresh = false } = {}) {
  if (!id) {
    if (!state.detail) return;
    Object.assign(state, { detail: null, variant: '', expanded: false, panelSnapshot: null });
    ctx.closeSheet();
    return;
  }
  const sameItem = id === state.detail;
  const expanded = route.query.full === '1';
  const changedSize = sameItem && state.expanded !== expanded;
  const requested = route.query.m || '';
  const variant = variants?.some(mode => mode.id === requested) ? requested : '';
  state.expanded = expanded;
  if (!sameItem || !$('#sheet').open) {
    Object.assign(state, { detail: id, variant, panelSnapshot: null });
    openDetail(id);
    return;
  }
  if (changedSize) {
    const body = $('#sheet-body');
    if (expanded) state.panelSnapshot = panelSnapshot(body);
    state.variant = variant;
    openDetail(id, true);
    if (!expanded && state.panelSnapshot) restorePanel(body, state.panelSnapshot);
    else body.scrollTop = 0;
    return;
  }
  if (refresh) {
    state.variant = variant;
    openDetail(id, true);
    return;
  }
  if (state.variant !== variant) selectItemVariant(state, variant);
}

// Two renderings of the same stat grid made into one: a value or caption that differs shows as 'low~high', number by
// number when the rest of the text is the same ('AP 4~5'), else whole ('중장갑~대전차').
export function rangeGrid(low, high) {
  const CELL = /<div><dt>([\s\S]*?)<\/dt><dd([^>]*)>([\s\S]*?)<\/dd>(?:<div class="caption">([\s\S]*?)<\/div>)?<\/div>/g;
  const merge = (a = '', b = '') => {
    if (a === b) return a;
    const pa = a.split(/(\d[\d,.]*)/), pb = b.split(/(\d[\d,.]*)/);
    if (pa.length === pb.length && pa.every((part, i) => i % 2 || part === pb[i])) return pa.map((part, i) => (i % 2 && part !== pb[i] ? `${part}~${pb[i]}` : part)).join('');
    return `${a}~${b}`;
  };
  const highCells = [...high.matchAll(CELL)];
  let index = 0;
  return low.replace(CELL, (whole, dt, attrs, dd, caption) => {
    const other = highCells[index++];
    if (!other || other[1] !== dt) return whole;
    const text = merge(caption, other[4]);
    return `<div><dt>${dt}</dt><dd${attrs}>${merge(dd, other[3])}</dd>${text ? `<div class="caption">${text}</div>` : ''}</div>`;
  });
}

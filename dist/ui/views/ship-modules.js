// Ship module tab of the stratagem view (moved from the gear view, user request 2026-11-26): the six ship sections and
// their five upgrades each, with the stratagems each upgrade changes.
//   #/arsenal?tab=modules&plan=<section>:<from>-<to>&q=<query> or &u=<module>   (u: scroll to and mark one upgrade)
// Loaded on demand by arsenal.js.
import { shipModuleSections, shipModuleTotal, shipModuleUpgradesSource } from '../../data/ship-module-upgrades.js';
import { currencyIcons } from '../../data/currency-icons.js';
import { stratagemById } from '../../core/catalog.js';
import { html, render, $, $$, external, copyPageLink } from '../dom.js';
import { renderSearchList } from '../list-search.js';
import { moduleCosts, readModulePlan, writeModulePlan, planTotal } from '../../core/ship-module-plan.js';
import { stratagemFields } from '../../core/search.js';
import { L, T, lang, locale, plural } from '../../core/i18n.js';

const count = value => value.toLocaleString(locale());
// The game's names for the currencies (Common/Rare/Super Sample, Requisition Slips) with the wiki's icons.
const CURRENCIES = [['common', L('일반 샘플', 'Common Samples')], ['rare', L('희귀 샘플', 'Rare Samples')], ['super', L('슈퍼 샘플', 'Super Samples')], ['requisition', L('요청 신청서', 'Requisition Slips')]];
const ICON_IDS = { common: 'common-sample', rare: 'rare-sample', super: 'super-sample', requisition: 'requisition-slip' };
const icon = key => currencyIcons[ICON_IDS[key]] ? html`<img class="cost-icon" src="${currencyIcons[ICON_IDS[key]].src}" alt="" width="16" height="16">` : '';
const costLine = (cost, all = false) => CURRENCIES.filter(([key]) => all || cost[key] !== 0).map(([key, name]) => html`<span data-currency="${key}">${icon(key)}${name} <b>${cost[key] == null ? L('미확인', 'Unknown') : count(cost[key])}</b></span>`);

// The stratagems the upgrade changes (its wiki page's Affected Stratagems, ship-module-upgrades.js `affected`; user request
// 2026-11-26), folded, each linking to its card. An upgrade for every stratagem (Morale Augmentation) lists none.
function affectedList(module) {
  const items = (module.affected ?? []).map(id => stratagemById.get(id)).filter(Boolean);
  if (!items.length) return '';
  return html`<details class="module-affected"><summary>${L(`영향받는 스트라타젬 ${items.length}종`, `${items.length} ${items.length === 1 ? 'stratagem' : 'stratagems'} affected`)}</summary>
    <ul>${items.map(item => html`<li><a href="#/arsenal/${item.id}" aria-label="${T(item.name)} · ${L(module.name, module.en)}">${T(item.name)}</a></li>`)}</ul></details>`;
}

function moduleItem(module, focus) {
  return html`<li class="module-item" id="module-${module.id}" ${module.id === focus ? 'data-focus' : ''}>
    <span class="module-tier" aria-label="${L(`${module.tier}단계`, `Tier ${module.tier}`)}">${module.tier}</span>
    <div class="info-body">
      <h4>${L(module.name, module.en)}</h4>${lang === 'en' || module.name === module.en ? '' : html`<p class="en">${module.en}</p>`}
      <p class="info-desc">${lang === 'en' ? module.effectEn : module.effect}</p>
      <p class="module-cost">${costLine(module.cost)}</p>
      ${module.stratagemModule ? html`<p class="module-applied"><a href="#/arsenal" aria-label="${L(`스트라타젬 도감의 재사용 대기시간에 반영 · ${module.name}`, `Applied to cooldowns in the stratagem catalogue · ${module.en}`)}">${L('스트라타젬 도감의 재사용 대기시간에 반영', 'Applied to cooldowns in the stratagem catalogue')}</a></p>` : ''}
      ${affectedList(module)}
    </div>
  </li>`;
}

function sectionBlock(section, rows, focus) {
  const matches = section.modules.filter(item => rows.has(item.id));
  if (!matches.length) return '';
  return html`<section class="armor-passive module-section" id="ship-${section.id}" aria-labelledby="ship-${section.id}-title">
    <header class="armor-passive-head">
      <span class="armor-passive-icon">${section.icon ? html`<img src="${section.icon.src}" alt="" width="36" height="36" loading="lazy" decoding="async">` : ''}</span>
      <div><h3 id="ship-${section.id}-title">${L(section.name, section.en)}</h3>${lang === 'en' || section.name === section.en ? '' : html`<p class="en">${section.en}</p>`}</div>
    </header>
    <p class="module-cost module-section-cost">${L('부서 전체 비용', 'All tiers in this section')} ${costLine(moduleCosts(section.modules))}</p>
    <ol class="module-list">${matches.map(module => moduleItem(module, focus))}</ol>
  </section>`;
}

const upgrades = shipModuleSections.flatMap(section => section.modules.map(item => {
  const affected = (item.affected ?? []).map(id => stratagemById.get(id)).filter(Boolean);
  return { id: item.id, names: [item.name, item.en, section.name, section.en,
    ...affected.flatMap(s => [...stratagemFields(s).names, s.code])], text: [item.effect, item.effectEn] };
}));

function remaining(plan) {
  const total = planTotal(plan);
  return html`<strong>${L(`업그레이드 ${total.count}개`, `${total.count} ${plural(total.count, 'upgrade')}`)}</strong>
    <div class="module-cost">${costLine(total.cost, true)}</div>`;
}
function tierSelect({ section, from, to }, key) {
  const name = L(section.name, section.en);
  const label = key === 'from' ? L(`${name} 현재 단계`, `${name} current tier`) : L(`${name} 목표 단계`, `${name} target tier`);
  const tiers = [0, ...section.modules.map(module => module.tier)];
  return html`<select class="select" data-tier-pick="${key}" aria-label="${label}">
    ${tiers.map(tier => html`<option value="${tier}" ${tier === (key === 'from' ? from : to) ? 'selected' : ''} ${key === 'to' && tier < from ? 'disabled' : ''}>${tier}</option>`)}
  </select>`;
}
function planner(plan) {
  return html`<details class="module-planner panel" ${plan.some(row => row.to) ? 'open' : ''}>
    <summary>${L('함선 모듈 비용 계산', 'Plan upgrade costs')}</summary>
    <p class="faint">${L('아직 해금하지 않은 부서는 현재 단계를 0으로 두세요. 목표까지 남은 단계의 비용을 모두 더합니다.', 'Use 0 for a section with no upgrades. The total includes all tiers above your current tier up to the target.')}</p>
    <div class="module-plan-layout">
      <div>
        <div class="module-plan-row faint" aria-hidden="true"><span>${L('부서', 'Section')}</span><span>${L('현재', 'Current')}</span><span>${L('목표', 'Target')}</span></div>
        ${plan.map(row => html`<div class="module-plan-row" data-plan-section>
          <span>${L(row.section.name, row.section.en)}</span>${tierSelect(row, 'from')}${tierSelect(row, 'to')}</div>`)}
        <div class="module-plan-actions">
          <button type="button" class="button small" data-plan-max>${L('목표를 모두 최대로', 'Max all targets')}</button>
          <button type="button" class="link" data-plan-reset>${L('계산 초기화', 'Reset plan')}</button>
        </div>
      </div>
      <div class="module-plan-total">
        <h3>${L('필요한 비용', 'Cost to reach targets')}</h3>
        <div class="module-remaining" role="status">${remaining(plan)}</div>
        <button type="button" class="button small ghost" data-plan-copy ${plan.some(row => row.to) ? '' : 'disabled'}>${L('계산 링크 복사', 'Copy plan link')}</button>
      </div>
    </div>
  </details>`;
}
function bindPlanner(panel, plan, state, onChange, toast) {
  const box = $('.module-planner', panel);
  const copy = $('[data-plan-copy]', box);
  copy.addEventListener('click', () => copyPageLink(toast, L('계산 링크를 복사했습니다.', 'Plan link copied.')));
  const controls = $$('[data-plan-section]', box).map((node, i) => ({
    row: plan[i], from: $('[data-tier-pick="from"]', node), to: $('[data-tier-pick="to"]', node),
  }));
  function refresh() {
    for (const { row, from, to } of controls) {
      row.to = Math.max(row.from, row.to);
      for (const option of to.options) option.disabled = Number(option.value) < row.from;
      from.value = row.from;
      to.value = row.to;
    }
    render($('.module-remaining', box), remaining(plan));
    state.plan = writeModulePlan(plan);
    copy.disabled = !state.plan;
    onChange();
  }
  for (const { row, from, to } of controls) {
    from.addEventListener('change', () => { row.from = Number(from.value); refresh(); });
    to.addEventListener('change', () => { row.to = Number(to.value); refresh(); });
  }
  $('[data-plan-max]', box).addEventListener('click', () => {
    for (const row of plan) row.to = row.section.modules.length;
    refresh();
  });
  $('[data-plan-reset]', box).addEventListener('click', () => {
    for (const row of plan) row.from = row.to = 0;
    refresh();
  });
}

export function renderModules(panel, { state, onChange, toast }) {
  const plan = readModulePlan(state.plan);
  renderSearchList(panel, {
    state, onChange, items: upgrades, fields: item => item,
    hint: L('모듈, 효과, 적용 스트라타젬 검색', 'Search modules, effects or stratagems'),
    intro: html`<p class="lede-note module-total">${L('모든 모듈 비용 합계', 'Total cost of every module')} ${costLine(shipModuleTotal)}${external(shipModuleUpgradesSource.page, L('위키 항목', 'Wiki page'))}</p>
      ${planner(plan)}`,
    list(rows, focus) {
      const ids = new Set(rows.map(row => row.id));
      return html`<div class="armor-passives">${shipModuleSections.map(section => sectionBlock(section, ids, focus))}</div>`;
    },
  });
  if (onChange) bindPlanner(panel, plan, state, onChange, toast);
}

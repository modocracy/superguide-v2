// Global search across stratagems, gear, armor, boosters, ship modules, enemies, structures, faction guides,
// warbonds and their items, the superstore, planet conditions, modifiers, biomes, planets and status effects.
import { categoryOf } from '../core/stratagem-categories.js';
import { search, normalize, stratagemFields, personalNames, collabKeywords } from '../core/search.js';
import { searchData } from '../data/search-data.js';
import { warbondImages } from '../data/warbond-images.js';
import { html, render, $ } from './dom.js';
import { L, lang } from '../core/i18n.js';

const LIMIT = 8;

// The palette itself is imported on demand. Load its search fields in the same module graph,
// without importing any view's detail data or depending on which dictionaries are already loaded.
export function createPalette(ctx) {
  const { stratagems, boosters, shipModuleSections, planetData, gear: personalWeapons, passives: armorPassives,
    armor: armors, weights: armorWeights, tiers: warbondTiers, warbonds, warbondItems, storeItems,
    enemies, structures, factionGuides, factionSides } = searchData;
  const nameOf = item => item ? L(item.name, item.labelEn ?? item.en ?? item.name) : '';
  const factionOf = item => L(item.faction, item.factionEn);
  // As gear-shared.js displayName (that module loads the full weapon data).
  const displayName = w => L(w.name || w.en, w.en || w.name);
  const bondById = new Map(warbonds.map(bond => [bond.id, bond]));
  const tierById = new Map(warbondTiers.map(tier => [tier.id, nameOf(tier)]));
  const tierName = id => tierById.get(id) || id;
  const passiveById = new Map(armorPassives.map(p => [p.id, p]));
  const weightById = new Map(armorWeights.map(w => [w.id, w]));
  const sideById = new Map(factionSides.map(s => [s.id, s]));
  const armorCountByPassive = new Map();
  for (const armor of armors) armorCountByPassive.set(armor.passive, (armorCountByPassive.get(armor.passive) || 0) + 1);
  const GEAR_GROUP = L({ primary: '주무기', secondary: '보조무기', throwable: '투척' }, { primary: 'Primary', secondary: 'Secondary', throwable: 'Throwable' });
  // In English the subtitle skips the English name, which is already the title.
  const withEn = (text, en) => lang === 'en' ? text : `${text} · ${en}`;
  // Tile kinds as the warbond and superstore boards name them.
  const KIND = { booster: ['부스터', 'Booster'], helmet: ['헬멧', 'Helmet'], armor: ['아머', 'Armor'], cape: ['망토', 'Cape'], 'player-card': ['플레이어 카드', 'Player card'], pattern: ['패턴', 'Pattern'],
    emote: ['감정 표현', 'Emote'], 'victory-pose': ['승리 포즈', 'Victory pose'], title: ['칭호', 'Title'], stratagem: ['스트라타젬', 'Stratagem'], weapon: ['무기', 'Weapon'] };
  const kindName = kind => L(...(KIND[kind] ?? ['기타', 'Other']));
  const { conditions, gloomLevels, specialEffects, operationModifiers, eventEffects, hazards, statusEffects, biomes } = planetData;
  const PLANET_TABS = [
    ['dss', L('민주주의 우주 정거장', 'Democracy Space Station'), [specialEffects.filter(item => item.id.startsWith('dss'))]],
    ['conditions', L('환경 조건', 'Environment'), [conditions, gloomLevels, specialEffects.filter(item => !item.id.startsWith('dss'))]],
    ['hazards', L('환경 위험 요소', 'Hazards'), [hazards]],
    ['modifiers', L('작전 제한 조건', 'Operation modifiers'), [operationModifiers, eventEffects]],
    ['biomes', L('생물군계', 'Biomes'), [biomes]],
    ['status', L('상태 이상', 'Status effects'), [statusEffects]],
  ];
  const groups = [
    { id: 'stratagems', name: L('스트라타젬', 'Stratagems'), items: stratagems.map(item => ({ fields: stratagemFields(item), label: nameOf(item), sub: withEn(categoryOf(item.category).name, item.en), image: item.image, route: { view: 'arsenal', id: item.id } })) },
    { id: 'gear', name: L('장비', 'Gear'), items: personalWeapons.map(item => ({ fields: { names: personalNames(item), text: [GEAR_GROUP[item.category]] }, label: displayName(item), sub: withEn(GEAR_GROUP[item.category], item.en), image: item.image, route: { view: 'gear', id: item.id } })) },
    // Armor passives: the armor tab showing that passive's sets (#/gear?tab=armor&p=<passive>).
    { id: 'passives', name: L('방어구 패시브', 'Armor passives'), items: armorPassives.map(item => {
      const count = armorCountByPassive.get(item.id) || 0;
      return { fields: { names: [item.name, item.en], text: item.effects.flatMap(effect => [effect.name, effect.en]) }, label: nameOf(item), sub: withEn(L(`방어구 패시브 · ${count}종`, `Armor passive · ${count} ${count === 1 ? 'set' : 'sets'}`), item.en), image: item.image, route: { view: 'gear', query: { tab: 'armor', p: item.id } } };
    }) },
    { id: 'armor', name: L('방어구', 'Armor'), items: armors.map(item => {
      const passive = passiveById.get(item.passive);
      const weight = weightById.get(item.weight);
      return { fields: { names: [item.name, item.en, item.code].filter(Boolean), text: [passive?.name, passive?.en, weight?.name] }, label: nameOf(item), sub: withEn(`${nameOf(weight)} · ${nameOf(passive)}`, item.en), image: item.image, route: { view: 'gear', query: { tab: 'armor', a: item.id } } };
    }) },
    { id: 'boosters', name: L('부스터', 'Boosters'), items: boosters.map(item => ({ fields: { names: [item.name, item.en], text: [item.description, item.descriptionEn, item.detail].filter(Boolean) }, label: nameOf(item), sub: withEn(L('부스터', 'Booster'), item.en), image: item.image, route: { view: 'gear', query: { tab: 'boosters', b: item.id } } })) },
    { id: 'modules', name: L('함선 모듈', 'Ship modules'), items: shipModuleSections.flatMap(section => section.modules.map(item => ({ fields: { names: [item.name, item.en], text: [section.name, section.en, item.effect, item.effectEn] }, label: L(item.name, item.en), sub: withEn(L(`${section.name} ${item.tier}단계`, `${section.en}, tier ${item.tier}`), item.en), image: section.image, route: { view: 'arsenal', query: { tab: 'modules', u: item.id } } }))) },
    { id: 'enemies', name: L('적', 'Enemies'), items: enemies.map(item => ({ fields: { names: [item.name, nameOf(item), item.id.replaceAll('-', ' ')], text: [item.faction, factionOf(item)] }, label: nameOf(item), sub: `${factionOf(item)} · ${L('무기별 탄수 비교', 'shots to kill by weapon')}`, image: item.image, route: { view: 'enemy', id: item.id } })) },
    { id: 'structures', name: L('시설', 'Structures'), items: structures.map(item => ({ fields: { names: [item.name, nameOf(item)], text: [item.faction, factionOf(item), item.tip, L(item.tip, item.tipEn)] }, label: nameOf(item), sub: `${factionOf(item)} · ${L('철거 방법', 'how to demolish')}`, image: item.image, route: { view: 'demolition', query: { s: item.id } } })) },
    { id: 'factions', name: L('팩션', 'Factions'), items: factionGuides.map(item => {
      const side = sideById.get(item.side);
      return { fields: { names: [item.name, item.en], text: [item.intro, L(item.intro, item.introEn)] }, label: L(item.name, item.en), sub: `${nameOf(side)} · ${L('추천 장비', 'recommended loadout')}`, image: side.icon, route: { view: 'factions', id: item.id } };
    }) },
    { id: 'warbonds', name: L('전쟁 채권', 'Warbonds'), items: warbonds.map(item => ({ fields: { names: [item.name, item.en, ...collabKeywords(item.id)], text: [tierName(item.tier)], keywords: collabKeywords(item.id) }, label: nameOf(item), sub: withEn(`${tierName(item.tier)} · ${item.date}`, item.en), image: warbondImages[item.id]?.src, route: { view: 'warbonds', id: item.id } })) },
    // Warbond tiles that have no page of their own elsewhere (cosmetics, helmets, boosters...): open their
    // warbond and mark the tile (f=<page>-<n>, the n-th tile of that page).
    { id: 'warbond-items', name: L('전쟁 채권 항목', 'Warbond items'), items: warbondItems.map(item => {
      const bond = bondById.get(item.bond);
      return { fields: { names: [item.ko, item.name].filter(Boolean), text: [kindName(item.kind), bond.name, bond.en] }, label: item.ko ? L(item.ko, item.name) : item.name,
        sub: `${kindName(item.kind)} · ${nameOf(bond)}`, image: item.image, route: { view: 'warbonds', id: bond.id, query: { f: item.cell } } };
    }) },
    // Superstore cosmetics (its weapons and armor are found under Gear and Armor), tile marked the same way.
    { id: 'superstore', name: L('슈퍼 스토어', 'Superstore'), items: storeItems.map(item => ({ fields: { names: [item.ko, item.base, item.name].filter(Boolean), text: [kindName(item.kind)] }, label: item.ko ? L(item.ko, item.base) : item.base,
        sub: `${kindName(item.kind)} · ${item.cost} SC`, image: item.image, route: { view: 'superstore', query: { f: item.cell } } })) },
    // Planet tab cards: open the tab and mark the card (b=).
    { id: 'planet-info', name: L('행성 정보', 'Planet info'), items: PLANET_TABS.flatMap(([tab, tabName, lists]) => lists.flat().map(item => ({
      fields: { names: [item.name, item.en].filter(Boolean), text: [tabName, item.description, item.descriptionEn, ...(item.detail ?? [])].filter(Boolean) },
      label: nameOf(item), sub: withEn(tabName, item.en), image: item.image, route: { view: 'planets', query: { tab, b: item.id } } }))) },
    // Planets by name: open their biome.
    { id: 'planet-names', name: L('행성', 'Planets'), items: planetData.biomes.flatMap(biome => biome.planets.map(planet => ({
      fields: { names: [planet.name, planet.en], text: [biome.name, biome.en] }, label: L(planet.name, planet.en), sub: L(`생물군계 · ${biome.name}`, `Biome · ${biome.en}`),
      image: biome.image, route: { view: 'planets', query: { tab: 'biomes', b: biome.id } } }))) },
  ];

  const dialog = $('#palette');
  const input = $('#palette-input');
  const list = $('#palette-results');
  let results = [];
  let active = 0;

  // Description hits all have the same score. Normalize each item's joined text once, then
  // keep the first LIMIT matches per group in source order, just like the text-only scorer.
  let descriptions, moreLoading, waitingForText = false;
  function indexDescriptions({ searchMore }) {
    return groups.filter(group => Object.hasOwn(searchMore, group.id)).map(group => {
      const lines = searchMore[group.id];
      const entries = [];
      for (const item of group.items) {
        const text = lines[item.route.id ?? item.route.query?.s];
        if (text?.length) entries.push({ item, text: normalize(text.join(' ')) });
      }
      return { name: group.name, entries };
    });
  }
  function fullText(query) {
    if (!descriptions) {
      waitingForText = true;
      if (!moreLoading) {
        const data = lang === 'en' ? import('../data/search-more-en.js') : import('../data/search-more.js');
        moreLoading = data.then(module => {
          descriptions = indexDescriptions(module);
          if (waitingForText && dialog.open) run();
        }).catch(error => { moreLoading = null; console.error(error); });
      }
      return null;
    }
    const q = normalize(query);
    const found = [];
    for (const { name, entries } of descriptions) {
      const items = [];
      for (const { item, text } of entries) {
        if (text.includes(q)) items.push(item);
        if (items.length === LIMIT) break;
      }
      if (items.length) found.push({ name, items });
    }
    return found;
  }
  function run() {
    waitingForText = false;
    const query = input.value.trim();
    const shown = groups.map(group => ({ name: group.name, items: query ? search(group.items, query, item => item.fields).slice(0, LIMIT) : group.id === 'enemies' || group.id === 'stratagems' ? group.items.slice(0, 4) : [] }))
      .filter(group => group.items.length);
    let inText = false;
    if (query && !shown.length) {
      const found = fullText(query);
      if (!found) { render(list, html`<li class="none">${L('본문에서 찾는 중…', 'Searching the descriptions…')}</li>`); results = []; return; }
      shown.push(...found);
      inText = found.length > 0;
    }
    results = shown.flatMap(group => group.items);
    active = 0;
    let index = -1;
    render(list, results.length ? shown.map(group => html`<li class="group" role="presentation">${inText ? `${group.name} · ${L('본문에서 찾음', 'found in the text')}` : query ? group.name : `${group.name} · ${L('예시', 'examples')}`}</li>${group.items.map(item => { index++; return html`<li role="option" id="pal-${index}" data-index="${index}" aria-selected="${index === active}">
      ${item.image ? html`<img class="thumb" src="${item.image}" alt="" loading="lazy">` : html`<span class="thumb"></span>`}<span class="label"><b>${item.label}</b><span>${item.sub}</span></span></li>`; })}`)
      : html`<li class="none">${L(`‘${query}’ 검색 결과가 없습니다.`, `No results for “${query}”.`)}</li>`);
    input.setAttribute('aria-activedescendant', results.length ? 'pal-0' : '');
  }
  function move(step) {
    if (!results.length) return;
    active = (active + step + results.length) % results.length;
    for (const option of list.querySelectorAll('[role="option"]')) option.setAttribute('aria-selected', String(Number(option.dataset.index) === active));
    list.querySelector(`#pal-${active}`)?.scrollIntoView({ block: 'nearest' });
    input.setAttribute('aria-activedescendant', `pal-${active}`);
  }
  function choose(index) {
    const item = results[index];
    if (!item) return;
    dialog.close();
    ctx.go(item.route);
  }

  input.addEventListener('input', run);
  input.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown') { event.preventDefault(); move(1); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); move(-1); }
    else if (event.key === 'Enter') { event.preventDefault(); choose(active); }
    // A search input would swallow the first Esc to clear itself; close right away.
    else if (event.key === 'Escape') { event.preventDefault(); dialog.close(); }
  });
  list.addEventListener('click', event => {
    const option = event.target.closest('[role="option"]');
    if (option) choose(Number(option.dataset.index));
  });
  list.addEventListener('pointermove', event => {
    const option = event.target.closest('[role="option"]');
    if (option && Number(option.dataset.index) !== active) move(Number(option.dataset.index) - active);
  });
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });

  return {
    // Opened already while it loaded (main.js): keep what was typed meanwhile.
    open() {
      if (!dialog.open) input.value = '';
      run();
      if (!dialog.open) dialog.showModal();
      input.focus();
    },
  };
}

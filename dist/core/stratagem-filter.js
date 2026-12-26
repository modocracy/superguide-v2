// The catalogue and its in-browser tool must agree on both the count and the IDs.
import { categories, apBands, stratagems, withVariant } from './catalog.js';
import { L } from './i18n.js';
import { indexedFields, search, stratagemFields } from './search.js';
import { warbondSources } from '../data/warbond-sources.js';

// The category filter: each catalogue category, with two cuts of the support weapons after it (user request
// 2026-11-27): those that come with a backpack, and the expendables the game files under EXPENDABLE ('소모품').
// Each stratagem belongs to one filter only (user request 2026-12-11): '지원 무기' keeps the support weapons that are
// neither, and the Utility Items (Solo Silo, Stone Burner) are under '벨트', not '소모품'. The one exception: a Utility
// Item that needs a backpack (the C4 Pack) is under '배낭 필요' too, as it takes that slot as well (user request 2026-12-11).
// Several can be picked at once and show everything any of them takes in.
const EXPENDABLE = new Set(['expendable-at', 'leveller', 'expendable-napalm', 'commando', 'bullet-storm']);
const withBackpack = item => (item.category === 'support' || item.category === 'belt') && item.tags?.includes('배낭 필요');
const expendable = item => item.category === 'support' && EXPENDABLE.has(item.id);
export const KINDS = categories.flatMap(cat => [
  // The Utility Items filter reads '벨트' (user request 2026-12-11); its chip keeps the game's name.
  { id: cat.id, name: cat.id === 'belt' ? L('벨트', 'Belt') : cat.name, color: cat.color,
    test: cat.id === 'support' ? item => item.category === 'support' && !withBackpack(item) && !expendable(item) : item => item.category === cat.id },
  ...(cat.id === 'support' ? [
    // '배낭 필요', as its chip reads ('지원 배낭' sounded like support for others, user request 2026-12-11).
    { id: 'support-backpack', name: L('배낭 필요', 'Needs backpack'), color: cat.color, test: withBackpack },
    { id: 'expendable', name: L('소모품', 'Expendable'), color: cat.color, test: expendable },
  ] : []),
]);
export const kindOf = id => KINDS.find(kind => kind.id === id);
export const matchKinds = (item, ids) => !ids.length || ids.some(id => kindOf(id).test(item));

// Weapons whose shot grows with the charge rather than switching modes (user request 2026-11-25): no mode tabs; the
// key stats and the blast show the uncharged to fully charged values as 'a~b'. The data keeps both modes, which other
// views pick by name (faction picks use 'epoch:charged').
export const CHARGE_RANGE = new Set(['epoch']);
// A charge weapon's fully charged numbers, which its AP filter and sorts go by (user request 2026-11-26).
export const chargeTop = item => CHARGE_RANGE.has(item.id) && item.variants?.length > 1 ? withVariant(item, item.variants.at(-1)) : item;

const fields = indexedFields(item => stratagemFields(item, warbondSources[`arsenal/${item.id}`]));

export function filterStratagems({ c = [], ap, q }, items = stratagems) {
  const band = apBands.find(item => item.id === ap);
  const matching = items.filter(item => matchKinds(item, c) && (!band || band.test(chargeTop(item))));
  return search(matching, q, fields);
}

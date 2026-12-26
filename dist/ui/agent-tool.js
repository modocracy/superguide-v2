// WebMCP tool for in-browser agents. Keep the original fields and accept the
// catalogue's backpack and expendable filters as categories too.
import { KINDS, kindOf, CHARGE_RANGE, chargeTop, filterStratagems } from '../core/stratagem-filter.js';
import { L, T } from '../core/i18n.js';

const PENETRATION = { all: '', tank: 'tank', heavy: 'heavy', medium: 'medium', light: 'light', none: 'utility', unknown: 'unknown' };

export function registerCatalogTool(ctx) {
  const lifecycle = new AbortController();
  window.addEventListener('pagehide', () => lifecycle.abort(), { once: true });
  return Promise.resolve(document.modelContext.registerTool({
    name: 'filter_stratagem_catalog',
    title: L('스트라타젬 도감 필터', 'Stratagem catalogue filter'),
    description: L('종류, 검색어, 관통 등급으로 화면의 스트라타젬 도감 목록을 좁힙니다.', 'Narrows the on-screen stratagem list by category, search text and armor penetration band.'),
    inputSchema: {
      type: 'object',
      properties: {
        category: { type: 'string', enum: ['all', ...KINDS.map(item => item.id)] },
        query: { type: 'string', maxLength: 200 },
        penetration: { type: 'string', enum: Object.keys(PENETRATION) },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, untrustedContentHint: true },
    execute(input) {
      if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => !['category', 'query', 'penetration'].includes(key))) {
        throw new Error(L('필터는 category, query, penetration만 포함한 객체여야 합니다.', 'The filter must be an object with only category, query and penetration.'));
      }
      const { category = 'all', query = '', penetration = 'all' } = input;
      if (!(category === 'all' || kindOf(category)) || typeof penetration !== 'string' || !Object.hasOwn(PENETRATION, penetration) || typeof query !== 'string' || query.length > 200) {
        throw new Error(L('유효하지 않은 종류, 검색어 또는 관통 등급입니다.', 'Invalid category, query or penetration band.'));
      }
      const c = category === 'all' ? '' : category;
      const ap = PENETRATION[penetration];
      ctx.go({ view: 'arsenal', query: { c, ap, q: query } });
      const items = filterStratagems({ c: c ? [c] : [], ap, q: query });
      return { count: items.length, items: items.map(item => ({
        id: item.id, name: T(item.name), category: item.category, ap: chargeTop(item).ap,
        ...(CHARGE_RANGE.has(item.id) && item.variants?.length > 1 ? { apRange: [item.variants[0].ap, chargeTop(item).ap] } : {}),
      })) };
    },
  }, { signal: lifecycle.signal }));
}

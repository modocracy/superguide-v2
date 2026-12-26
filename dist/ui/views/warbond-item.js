// The board validates that the reward belongs to this warbond. Load only the
// selected item's full catalog and renderer, keeping them out of the board.
import { formatRoute } from '../../core/route.js';
import { html, icon } from '../dom.js';
import { L, lang } from '../../core/i18n.js';
import { resolveWarbondItem, fullPageRoute } from './warbond-sheet.js';

// Reuse the full-page detail renderers, with a local toolbar and a unique title.
// They are imported only after an item is opened, keeping the grid lightweight.
export async function itemDetailContent(warbondId, value, mode = '') {
  const ref = resolveWarbondItem(warbondId, value);
  if (!ref) return '';
  const header = html`<div class="sheet-top wb-item-toolbar">
    <button class="button ghost wb-item-back" type="button" data-wb-item-close>${icon('back', 16)} ${L('뒤로', 'Back')}</button>
    <a class="wb-full-page" href="${formatRoute(fullPageRoute(ref, mode))}">${L('전체 페이지로 열기', 'Open full page')} ${icon('expand', 14)}</a>
    <button class="icon-button" type="button" data-wb-item-close aria-label="${L('항목 상세 닫기', 'Close item details')}">${icon('close', 18)}</button>
  </div>`;
  const options = { header, titleId: 'wb-item-title', variant: mode, compare: false };
  const enReady = lang === 'en' ? import('../../i18n/en-loader.js').then(m => m.loadEnglishFor(ref.view === 'armor' ? 'gear-armor' : ref.view)) : null;
  if (ref.view === 'armor') {
    const [{ armorById, armorDetail }] = await Promise.all([import('./gear-armor.js'), enReady]);
    return armorDetail(armorById(ref.id), options);
  }
  if (ref.view === 'gear') {
    const [{ weaponDetail }, { weaponById }] = await Promise.all([import('./gear.js'), import('../gear-shared.js'), enReady]);
    return weaponDetail(weaponById.get(ref.id), options);
  }
  const [{ stratagemDetail, loadDemolition }, { stratagemById }] = await Promise.all([import('./arsenal.js'), import('../../core/catalog.js'), enReady]);
  const demolitionProfiles = await loadDemolition();
  return stratagemDetail(stratagemById.get(ref.id), { ...options, demolition: Object.hasOwn(demolitionProfiles, ref.id), force: demolitionProfiles[ref.id] });
}

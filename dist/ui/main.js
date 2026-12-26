// App shell: hash router, navigation, shared sheet/palette/toast.
import { parseRoute, formatRoute, TAB_OF } from '../core/route.js';
import { lang, L } from '../core/i18n.js';
import { $, $$, icon, render, html, reloadPrompt } from './dom.js';
import { initAnalytics } from './analytics.js';
import { loadBlastData } from '../core/blast-data.js';

const VIEW_MODULES = {
  warbonds: () => import('./views/warbonds.js'),
  arsenal: () => import('./views/arsenal.js'),
  gear: () => import('./views/gear.js'),
  enemy: () => import('./views/enemy.js'),
  demolition: () => import('./views/demolition.js'),
  outposts: () => import('./views/outposts.js'),
  factions: () => import('./views/factions.js'),
  planets: () => import('./views/planets.js'),
  superstore: () => import('./views/superstore.js'),
};
const TITLES = {
  warbonds: L('전쟁 채권', 'Warbonds'),
  arsenal: L('스트라타젬', 'Stratagems'), gear: L('장비', 'Gear'), enemy: L('적 대응', 'Enemies'),
  demolition: L('철거', 'Demolition'), outposts: L('전초기지', 'Outposts'), factions: L('팩션 추천', 'Faction picks'), planets: L('행성', 'Planets'),
  superstore: L('슈퍼 스토어', 'Superstore'),
};
const SITE = L('HD2 필드 가이드', 'HD2 Field Guide');
// Screens that solve matchups wait for the blast data (core/blast-data.js), loaded in parallel with their module; the
// others fetch it in the background once the browser is idle after first paint (user request 2026-11-30).
const NEEDS_BLAST = new Set(['enemy', 'factions']);
const blastFor = view => (NEEDS_BLAST.has(view) ? loadBlastData() : null);
let blastIdle = false;
const prefetchBlast = () => {
  if (blastIdle || navigator.connection?.saveData || ['slow-2g', '2g'].includes(navigator.connection?.effectiveType)) return;
  blastIdle = true;
  const start = () => loadBlastData().catch(() => { blastIdle = false; });
  if ('requestIdleCallback' in window) requestIdleCallback(start, { timeout: 8000 }); else setTimeout(start, 2000);
};

const root = $('#view');
const loaded = new Map();
let current = { view: null, module: null, route: null };
const track = initAnalytics();

// --- Language ----------------------------------------------------------------------
// index.html already chose the language. In English the static page text comes
// from data-en* attributes, and each view's English dictionary slice is loaded
// in parallel with that view (i18n/en-loader.js) so first paint never blocks on
// every other tab's data files.
const LANG_KEY = 'hd2-lang';
let enLoader = null;
const loadEnglish = view => lang !== 'en' ? null
  : (enLoader ||= import('../i18n/en-loader.js').catch(error => { enLoader = null; throw error; })).then(mod => mod.loadEnglishFor(view));
if (lang === 'en') {
  for (const node of $$('[data-en]')) node.innerHTML = node.dataset.en;
  const attributes = { enLabel: 'aria-label', enTitle: 'title', enPlaceholder: 'placeholder', enContent: 'content', enHref: 'href', enLang: 'lang' };
  for (const [key, name] of Object.entries(attributes)) for (const node of $$(`[data-${key.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`)}]`)) node.setAttribute(name, node.dataset[key]);
  // Keep ?lang=en in the address so a copied link opens in English too.
  const url = new URL(location.href);
  if (url.searchParams.get('lang') !== 'en') { url.searchParams.set('lang', 'en'); history.replaceState(null, '', url); }
}
function switchLanguage() {
  const next = lang === 'en' ? 'ko' : 'en';
  let saved = false;
  try { localStorage.setItem(LANG_KEY, next); saved = localStorage.getItem(LANG_KEY) === next; } catch {}
  const url = new URL(location.href);
  // Without storage an English browser would immediately pick English again.
  if (next === 'en' || !saved) url.searchParams.set('lang', next); else url.searchParams.delete('lang');
  location.assign(url);
}

for (const slot of $$('[data-icon]')) slot.outerHTML = icon(slot.dataset.icon, slot.closest('.tabbar') ? 22 : 18).toString();

// --- Sheet (side panel on desktop, bottom sheet on phones) ---------------------
const sheet = $('#sheet');
const sheetBody = $('#sheet-body');
let onSheetClose = null;
let onSheetCollapse = null;
// Back closes a sheet that opened without a history entry of its own (2D pictures, part info, ...; user request
// 2026-12-10: phones close sheets with Back, which went back a page). Such a sheet, opened by a click or key press
// outside a route change, pushes an entry with the same address; Back pops it and closes the sheet, any other close pops
// it and keeps the address the sheet closed with (a pick made in it, like the loadout's, stays). A sheet a route opens,
// at once or after loading (item details, an armor set, an outpost), already has its entry and pushes none.
let sheetMark = 0;          // the entry the open sheet pushed, 0 when none
let sheetParent = '', sheetEdit = '';
let closingByRoute = false; // the sheet closes because the view changed: its entry stays
// The caller knows whether there is a route. This works after an async import
// and in browsers that do not expose the non-standard window.event.
export function openSheet(content, { wide = false, expanded = false, onClose = null, onCollapse = null, label = '', keepScroll = false, transient = false } = {}) {
  const scrollTop = keepScroll ? sheetBody.scrollTop : 0;
  render(sheetBody, content);
  sheet.classList.toggle('wide', wide);
  sheet.classList.toggle('expanded', expanded);
  sheet.classList.remove('split');
  if (label) sheet.setAttribute('aria-label', label);
  else sheet.removeAttribute('aria-label');
  if ($('#sheet-title', sheetBody)) sheet.setAttribute('aria-labelledby', 'sheet-title');
  else sheet.removeAttribute('aria-labelledby');
  onSheetClose = onClose;
  onSheetCollapse = onCollapse;
  if (!sheet.open) {
    closingByRoute = false; // a close the view switch started is over once a sheet opens again
    sheetMark = transient ? Date.now() : 0;
    sheetParent = location.hash;
    sheetEdit = '';
    if (sheetMark) history.pushState({ sheetMark }, '');
    sheet.showModal();
  }
  sheetBody.scrollTop = scrollTop;
}
export const closeSheet = () => sheet.open && sheet.close();
// A link inside such a sheet replaces its entry instead of leaving it behind as a dead Back step.
// Let the sheet's own click handlers consume inline links first (e.g. a loadout's warbond tiles).
document.addEventListener('click', event => {
  const link = event.target.closest('a[href^="#/"]');
  if (!link || event.defaultPrevented || !sheet.contains(link) || !sheetMark || history.state?.sheetMark !== sheetMark || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return;
  event.preventDefault();
  const route = parseRoute(link.getAttribute('href'));
  if (formatRoute(route) === location.hash) { closeSheet(); return; }
  sheetMark = 0;
  onSheetClose = null;
  closeSheet();
  ctx.go(route, { replace: true });
});
window.addEventListener('popstate', () => {
  if (!sheet.open || !sheetMark || history.state?.sheetMark === sheetMark) return;
  // Back can dismiss the picker halfway through filling the four slots. Keep
  // its edits on the parent entry before hashchange reads the previous list.
  if (sheetEdit && location.hash === sheetParent) history.replaceState(history.state, '', sheetEdit);
  sheetMark = 0;
  sheet.close();
});
// The dialog fires 'close' a moment after close(). When a view switch closes the sheet, the next
// view may already have reopened it with its own handler by then: an event that arrives while the
// sheet is open belongs to the earlier sheet and must not run the new handler.
const sheetClosed = () => {
  if (sheet.open) return;
  const notice = $('#toast', sheet);
  if (notice) document.body.append(notice);
  const mark = sheetMark, byRoute = closingByRoute;
  sheetMark = 0; closingByRoute = false;
  const done = onSheetClose; onSheetClose = null; done?.();
  if (mark && !byRoute && history.state?.sheetMark === mark) {
    const keep = location.hash;
    addEventListener('popstate', () => { if (location.hash !== keep) history.replaceState(history.state, '', keep); }, { once: true });
    history.back();
  }
};
sheet.addEventListener('close', sheetClosed);
// Chromium can fire only 'toggle' (no 'close') when a mouse click closes the dialog: handle both,
// the handler running once (onSheetClose is cleared on the first).
sheet.addEventListener('toggle', event => { if (event.newState === 'closed') sheetClosed(); });
function collapseExpandedSheet(event) {
  if (!sheet.classList.contains('expanded') || !onSheetCollapse) return false;
  event.preventDefault();
  onSheetCollapse();
  return true;
}
sheet.addEventListener('cancel', collapseExpandedSheet);
sheet.addEventListener('click', event => {
  if (event.target.closest('[data-close]')) sheet.close();
  else if (event.target === sheet && !collapseExpandedSheet(event)) sheet.close();
});

// --- Toast -----------------------------------------------------------------------
let toastTimer;
export function toast(message) {
  const box = $('#toast');
  // A modal makes the rest of the document inert, including a body-level toast.
  const host = sheet.open ? sheet : document.body;
  if (box.parentElement !== host) host.append(box);
  box.textContent = message; box.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { box.hidden = true; }, 3200);
}

// --- Routing ---------------------------------------------------------------------
export const ctx = {
  /** Push a new history entry (Back returns here). */
  go(route, { entryState = null, replace = false } = {}) {
    const hash = formatRoute(route);
    if (hash === location.hash) return;
    if (!entryState && !replace) { location.hash = hash; return; }
    if (replace) history.replaceState(entryState, '', hash);
    else history.pushState(entryState, '', hash);
    handle().catch(console.error);
  },
  /** Update the URL for the current state without a new history entry or re-render. */
  replace(route) {
    const hash = formatRoute(route);
    // Keep navigation metadata when a view replaces filters or an open item.
    if (hash !== location.hash) {
      if (sheetMark && history.state?.sheetMark === sheetMark) sheetEdit = hash;
      history.replaceState(history.state, '', hash);
    }
    current.route = parseRoute(hash);
  },
  get route() { return current.route; },
  openSheet, closeSheet, toast,
};

let navigation = 0;
async function handle() {
  const visit = ++navigation;
  const route = parseRoute(location.hash);
  // Empty and old-site hashes (#combat …) become canonical routes.
  if (!location.hash || /^#(catalog|combat|demolition|factions)$/.test(location.hash)) history.replaceState(null, '', formatRoute(route));
  document.body.dataset.view = route.view;
  for (const link of $$('[data-tab]')) {
    if (link.dataset.tab === (TAB_OF[route.view] ?? route.view)) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  document.title = `${TITLES[route.view]} — ${SITE}`;

  // A stale failure must not replace a newer screen. Required data failures must not
  // render a calculation using the empty blast tables or a partially translated page.
  const hash = location.hash;
  const active = () => visit === navigation && location.hash === hash;
  let module = loaded.get(route.view);
  if (!module) root.setAttribute('aria-busy', 'true');
  try {
    [module] = await Promise.all([module ?? VIEW_MODULES[route.view](), loadEnglish(route.view), blastFor(route.view)]);
    loaded.set(route.view, module);
  } catch (error) {
    if (!active()) return;
    onSheetClose = null;
    if (sheet.open) closingByRoute = true;
    closeSheet();
    render(root, reloadPrompt(L('화면을 불러오지 못했습니다. 연결을 확인한 뒤 새로 고침해 주세요.', 'This screen could not be loaded. Check your connection and reload the page.')));
    document.documentElement.setAttribute('data-i18n-ready', '');
    // Late work from the previous view checks ctx.route.view before updating its DOM.
    // Keep the requested route readable, but clear the mounted view so a return remounts it.
    current = { view: null, module: null, route };
    throw error;
  } finally {
    if (visit === navigation) root.removeAttribute('aria-busy');
  }
  if (!active()) return;
  if (lang === 'en' && !document.documentElement.hasAttribute('data-i18n-ready')) {
    document.documentElement.setAttribute('data-i18n-ready', '');
  }
  const switched = current.view !== route.view;
  current = { view: route.view, module, route };
  if (switched) {
    onSheetClose = null; // the leaving view's close handler must not navigate
    if (sheet.open) closingByRoute = true;
    closeSheet();
    // A fresh container per visit, so a view's listeners never pile up.
    const container = document.createElement('div');
    root.replaceChildren(container);
    module.mount(container, ctx);
    window.scrollTo({ top: 0 });
    track(route.view);
  }
  module.update(route);
  prefetchBlast();
}
window.addEventListener('hashchange', () => handle().catch(console.error));
handle().catch(console.error);

// Warm the next view when a visitor points at its tab.
for (const link of $$('[data-tab]')) {
  for (const type of ['pointerenter', 'focus', 'touchstart']) {
    link.addEventListener(type, () => VIEW_MODULES[link.dataset.tab]?.().catch(() => {}), { once: true, passive: true });
  }
}

// --- Theme -----------------------------------------------------------------------
// Follows the system until the header toggle picks one; the choice is remembered
// in this browser only (index.html applies it before the stylesheet paints).
const THEME_KEY = 'hd2-theme';
const THEME_COLORS = { dark: '#0c0e0d', light: '#f1f1ea' };
const systemTheme = () => (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
const currentTheme = () => document.documentElement.dataset.theme || systemTheme();
function showTheme() {
  const theme = currentTheme();
  const button = $('[data-action="theme"]');
  const label = theme === 'dark' ? L('라이트 모드로 전환', 'Switch to light mode') : L('다크 모드로 전환', 'Switch to dark mode');
  button?.setAttribute('aria-label', label);
  button?.setAttribute('title', label);
  for (const meta of $$('meta[name="theme-color"]')) meta.content = document.documentElement.dataset.theme ? THEME_COLORS[theme] : meta.media.includes('light') ? THEME_COLORS.light : THEME_COLORS.dark;
}
function toggleTheme() {
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem(THEME_KEY, next); } catch {}
  showTheme();
}
showTheme();
matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', showTheme);

// --- Text size --------------------------------------------------------------------
// The whole page (text and layout) scales by the chosen step; remembered in this browser only (index.html applies it
// before the stylesheet paints). User request 2026-11-27.
const SIZE_KEY = 'hd2-size';
const SIZES = [['small', L('작게', 'Small'), 90], ['normal', L('보통', 'Normal'), 100], ['large', L('크게', 'Large'), 112], ['xlarge', L('아주 크게', 'Extra large'), 125]];
const sizeButton = $('[data-action="size"]');
const sizeMenu = $('#size-menu');
const currentSize = () => document.documentElement.dataset.size || 'normal';
function showSizes() {
  // Each step shows its scale on hover or focus (user request 2026-11-27).
  sizeMenu.innerHTML = SIZES.map(([id, label, percent]) => `<button type="button" role="menuitemradio" data-size="${id}" aria-checked="${id === currentSize()}" aria-label="${label} ${percent}%" title="${L(`화면 배율 ${percent}%`, `Page scale ${percent}%`)}" tabindex="-1">${label}<span class="size-scale" aria-hidden="true">${percent}%</span></button>`).join('');
}
function openSizes(open) {
  sizeMenu.hidden = !open;
  sizeButton.setAttribute('aria-expanded', String(open));
  if (open) { showSizes(); sizeMenu.querySelector('[aria-checked="true"]').focus(); }
}
function setSize(id) {
  if (id === 'normal') delete document.documentElement.dataset.size; else document.documentElement.dataset.size = id;
  try { localStorage.setItem(SIZE_KEY, id); } catch {}
  openSizes(false);
  sizeButton.focus();
}
sizeMenu.addEventListener('keydown', event => {
  const items = [...sizeMenu.querySelectorAll('button')];
  const at = items.indexOf(document.activeElement);
  if (event.key === 'Escape') { event.preventDefault(); openSizes(false); sizeButton.focus(); }
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); items[(at + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus(); }
});
document.addEventListener('click', event => {
  const choice = event.target.closest('[data-size]');
  if (choice && sizeMenu.contains(choice)) setSize(choice.dataset.size);
  else if (!event.target.closest('.size-picker')) openSizes(false);
});

// --- Global actions -------------------------------------------------------------
document.addEventListener('click', event => {
  // The skip link must move focus, not change the routed hash.
  if (event.target.closest('.skip')) { event.preventDefault(); root.focus(); return; }
  const action = event.target.closest('[data-action]')?.dataset.action;
  if (action === 'reload') location.reload();
  if (action === 'palette') openPalette();
  if (action === 'method') {
    const visit = navigation, hash = location.hash;
    const current = () => visit === navigation && hash === location.hash && !document.querySelector('dialog[open]');
    Promise.all([import('./views/method.js'), loadBlastData()]).then(([module]) => {
      if (current()) module.openMethod(ctx);
    }).catch(error => {
      console.error(error);
      if (current()) toast(L('계산 방식을 불러오지 못했습니다. 연결을 확인해 주세요.', 'Could not load the calculation method. Check your connection.'));
    });
  }
  if (action === 'theme') toggleTheme();
  if (action === 'lang') switchLanguage();
  if (action === 'size') openSizes(sizeMenu.hidden);
});
document.addEventListener('keydown', event => {
  if (event.isComposing || event.keyCode === 229) return;
  const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
  if ((event.key.toLowerCase() === 'k' && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey) || (event.key === '/' && !typing && !document.querySelector('dialog[open]'))) {
    event.preventDefault(); openPalette();
  }
  // Esc empties a page search box in every browser (user request 2026-12-08), as Chrome does by itself; an empty box
  // lets Esc through. The palette's own box closes the palette instead.
  const box = event.target;
  if (event.key === 'Escape' && box.id === 'palette-input') {
    event.preventDefault(); paletteDialog.close();
  } else if (event.key === 'Escape' && box.matches?.('input[type="search"]') && box.value) {
    event.preventDefault();
    box.value = '';
    box.dispatchEvent(new Event('input', { bubbles: true }));
  }
});

// Browsers with the WebMCP API get the same catalogue filter the old site offered agents.
if (document.modelContext?.registerTool) import('./agent-tool.js').then(module => module.registerCatalogTool(ctx)).catch(console.warn);

// The search loads its data on first use. On a phone that took about two seconds with nothing on
// screen (user report 2026-12-08): the box now opens at once with a loading line, typing already allowed, and the
// download starts when a finger or pointer reaches a search button, a moment before the tap.
const paletteDialog = $('#palette');
const paletteInput = $('#palette-input');
let palette, paletteMark = 0;
// Search is a temporary history entry. Choosing a result uses that entry so
// one Back returns to the screen the visitor was searching from.
function chooseResult(route) {
  if (formatRoute(route) === location.hash) return;
  paletteMark = 0;
  if (sheetMark && sheetMark === history.state?.sheetMark) {
    // Return past both temporary entries. The sheet's popstate handler first
    // applies any picks to the parent, then Back from the result can restore them.
    const parent = sheetEdit || sheetParent;
    onSheetClose = null;
    window.addEventListener('popstate', () => {
      if (location.hash === parent) ctx.go(route);
    }, { once: true });
    history.go(-2);
  } else {
    ctx.go(route, { replace: true });
  }
}
const loadPalette = () => palette ||= import('./palette.js').then(module => module.createPalette({ go: chooseResult }));
const warmPalette = event => {
  if (!event.target.closest?.('[data-action="palette"]')) return;
  loadPalette().catch(() => { palette = null; });
};
for (const type of ['pointerover', 'touchstart', 'focusin']) document.addEventListener(type, warmPalette, { passive: true });
paletteDialog.addEventListener('click', event => {
  if (event.target === paletteDialog || event.target.closest('[data-palette-close]')) paletteDialog.close();
});
paletteDialog.addEventListener('close', () => {
  if (paletteDialog.open || !paletteMark) return;
  const pop = history.state?.paletteMark === paletteMark;
  paletteMark = 0;
  if (pop) history.back();
});
window.addEventListener('popstate', () => {
  if (paletteDialog.open && history.state?.paletteMark !== paletteMark) {
    paletteMark = 0;
    paletteDialog.close();
  } else if (!paletteDialog.open && history.state?.paletteMark) {
    openPalette(history.state.paletteMark);
  }
});
async function openPalette(restoredMark = 0) {
  if (paletteDialog.open) { paletteInput.focus(); return; }
  const mark = paletteMark = restoredMark || Date.now();
  if (!restoredMark) {
    history.pushState({ ...history.state, paletteMark: mark }, '');
    paletteInput.value = '';
  }
  paletteInput.removeAttribute('aria-activedescendant');
  render($('#palette-results'), html`<li class="none" role="status">${L('검색을 불러오는 중…', 'Loading search…')}</li>`);
  paletteDialog.showModal();
  paletteInput.focus();
  try {
    const ready = await loadPalette();
    if (mark === paletteMark && paletteDialog.open) ready.open();
  } catch (error) {
    palette = null;
    if (mark !== paletteMark || !paletteDialog.open) return;
    paletteDialog.close();
    toast(L('검색을 불러오지 못했습니다. 연결을 확인해 주세요.', 'Search could not be loaded. Check your connection.'));
    console.error(error);
  }
}

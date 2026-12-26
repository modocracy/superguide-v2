// Minimal rendering helpers: an auto-escaping `html` template tag, so data
// text can never inject markup, plus a few shared UI fragments.
import { L, T } from '../core/i18n.js';

class Safe { constructor(text) { this.text = text; } toString() { return this.text; } }
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const ESC_TEST = /[&<>"']/;
const ESC_RE = /[&<>"']/g;
const ESC_FN = char => ESC[char];
export const escape = value => {
  if (typeof value === 'number') return String(value);
  const s = String(value);
  return ESC_TEST.test(s) ? s.replace(ESC_RE, ESC_FN) : s;
};
export const raw = text => new Safe(String(text));
// Shown text is looked up in the English dictionary (T is a no-op in Korean):
// text between tags and human-readable attributes. Other attribute values
// (data-*, value, class …) keep their raw text, because code reads them back.
const piece = (value, shown = true) => {
  if (value == null || value === false) return '';
  if (value instanceof Safe) return value.text;
  if (Array.isArray(value)) {
    let out = '';
    for (let i = 0; i < value.length; i++) out += piece(value[i], shown);
    return out;
  }
  return escape(shown ? T(value) : value);
};
const READABLE = /\s(?:aria-label|aria-valuetext|title|alt|placeholder)=["'][^"']*$/;
// A false branch normally emits no markup. In an ARIA state attribute an
// empty string loses the distinction between an unpressed and a plain button.
const ARIA_STATE = /\saria-(?:pressed|checked|selected|expanded|current|hidden|disabled|busy)=["']$/;
const shownAt = out => { const open = out.lastIndexOf('<'); return open <= out.lastIndexOf('>') || READABLE.test(out.slice(open)); };
export const html = (strings, ...values) => {
  let out = strings[0];
  for (let i = 0; i < values.length; i++) {
    const value = values[i] === false && ARIA_STATE.test(strings[i]) ? 'false' : values[i];
    out += piece(value, shownAt(out)) + strings[i + 1];
  }
  return new Safe(out);
};

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
export function render(root, content) { root.innerHTML = piece(content); }

// Only speculative requests respect this hint. An explicit open always loads the view.
export const canPrefetch = (connection = globalThis.navigator?.connection) =>
  !connection?.saveData && !['slow-2g', '2g'].includes(connection?.effectiveType);

// All shareable screens keep their selection in the current URL.
export async function copyPageLink(toast, message) {
  try {
    await navigator.clipboard.writeText(location.href);
  } catch {
    toast(L('주소창의 링크를 복사해 공유하세요.', 'Copy the link from the address bar to share it.'));
    return;
  }
  toast(message);
}

// A failed dynamic import can stay failed in the browser's module map until the page reloads.
// Reloading keeps the current hash, including filters and the selected detail.
export const reloadPrompt = message => html`<div class="empty" role="alert"><p>${message}</p>
  <button type="button" class="button primary" data-action="reload">${L('새로 고침', 'Reload')}</button></div>`;

// context: what the link belongs to, so same-named links on a list of cards tell themselves apart; the name always says
// it opens a new tab (user request 2026-11-27).
export const external = (url, label, context = '') => html`<a class="ext" href="${url}" target="_blank" rel="noopener noreferrer" aria-label="${label}${context ? ` · ${context}` : ''} ${L('(새 탭)', '(new tab)')}">${label}<span aria-hidden="true"> ↗</span></a>`;

// Stroke icons, 24px grid.
const ICONS = {
  warbonds: '<path d="M8 2.5h8l-2.5 6.5h-3z"/><circle cx="12" cy="15.5" r="6"/><path d="m12 12.4 1 2 2.2.3-1.6 1.5.4 2.2-2-1-2 1 .4-2.2-1.6-1.5 2.2-.3z"/>',
  // Stratagem mark from the Helldivers Wiki (File:Stratagem Icon.svg, traced by Dogo314, CC BY-NC-SA 4.0;
  // 256 px grid scaled to 24), filled in the text colour like the other tab icons.
  arsenal: '<g transform="scale(.09375)" stroke="none" fill="currentColor"><path transform="matrix(.58314 0 0 .59953 -347.554 -351.925) matrix(1.71484 0 0 1.66797 -3535.059 -333.719)" d="M2537 640c22.077 0 40 17.923 40 40s-17.923 40-40 40-40-17.923-40-40 17.923-40 40-40m-97.886 78.04c-4.593-11.797-7.114-24.627-7.114-38.04 0-52.512 38.631-96.072 89-103.786v33.573c-32.048 7.284-56 35.973-56 70.213a71.9 71.9 0 0 0 3.193 21.251zM2553 576.214c50.369 7.714 89 51.274 89 103.786 0 13.413-2.521 26.243-7.114 38.04l-29.079-16.789A71.9 71.9 0 0 0 2609 680c0-34.24-23.952-62.929-56-70.213zm65.857 169.521C2599.605 769.671 2570.078 785 2537 785s-62.605-15.329-81.857-39.265l29.074-16.786C2497.37 743.124 2516.157 752 2537 752s39.63-8.876 52.783-23.051z"/></g>',
  enemy: '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2"/><path d="M12 1.5v5M12 17.5v5M1.5 12h5M17.5 12h5"/>',
  demolition: '<path d="M3 21h18M5 21V10l7-5 7 5v11"/><path d="m9 13 3 3 3-3M12 16V9"/>',
  factions: '<path d="M5 21V3.5M5 4h12.5l-2.5 4.5 2.5 4.5H5"/>',
  // Planet tab: operation modifiers, event effects, Gloom and exostorm (no wiki icons for these).
  'mod-callin': '<circle cx="11" cy="13" r="7.5"/><path d="M11 9v4l2.5 2M19 2.5v5M16.5 5h5"/>',
  'mod-cooldown': '<path d="M6.5 3h11M6.5 21h11M8 3v2.5c0 3 8 4 8 6.5s-8 3.5-8 6.5V21M16 3v2.5c0 3-8 4-8 6.5s8 3.5 8 6.5V21"/>',
  'mod-intel': '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/><path d="M4 20 20 4"/>',
  'mod-civilians': '<circle cx="8" cy="7.5" r="2.5"/><circle cx="16" cy="7.5" r="2.5"/><path d="M3.5 20v-2.5a4.5 4.5 0 0 1 9 0V20M11.5 20v-2.5a4.5 4.5 0 0 1 9 0V20"/>',
  'mod-spores': '<circle cx="7" cy="8" r="2"/><circle cx="15" cy="6" r="1.5"/><circle cx="17" cy="13" r="2.5"/><circle cx="9" cy="15" r="1.5"/><circle cx="12.5" cy="20" r="1"/><circle cx="4.5" cy="18" r="1"/>',
  'mod-shriekers': '<path d="M12 9c-1.5-3-5-4.5-9.5-4 1.5 2 2 4 1.5 6 2.5-.5 5 .5 6.5 2.5L12 17l1.5-3.5C15 11.5 17.5 10.5 20 11c-.5-2 0-4 1.5-6-4.5-.5-8 1-9.5 4z"/>',
  'mod-gunships': '<path d="M12 3v18M5 9h14M8.5 18h7M9.5 9 12 4l2.5 5"/><circle cx="5" cy="9" r="2"/><circle cx="19" cy="9" r="2"/>',
  'mod-leviathan': '<path d="M2.5 13h19l-3 4.5H5.5zM6 13V9.5h12V13M9 9.5V6h6v3.5"/>',
  'ev-stims': '<path d="m14 4 6 6M17 7l-9 9-3.5.5L5 13l9-9M8.5 12.5l3 3M3 21l3-3"/>',
  'ev-extraction': '<path d="M12 3v12M7.5 7.5 12 3l4.5 4.5M4 21h16M7 17.5h10"/>',
  'ev-eagle': '<path d="M12 3c1 0 1.5 1.5 1.5 4v3.5l7 4v2l-7-2v3.5l2 1.5v1.5L12 20l-3.5 1v-1.5l2-1.5v-3.5l-7 2v-2l7-4V7c0-2.5.5-4 1.5-4z"/>',
  gloom: '<path d="M7 18.5h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5-1A4.5 4.5 0 0 0 7 18.5z"/>',
  // Planet sub-tab buttons: a space station, weather, a mine, a warning sign, a landscape, a pulse line and a clock.
  'tab-conditions': '<path d="M7 15.5h10a3.5 3.5 0 0 0 .4-7 5.5 5.5 0 0 0-10.6-1A4 4 0 0 0 7 15.5z"/><path d="m9 18-1 2.5M13 18l-1 2.5M17 18l-1 2.5"/>',
  // Two arrows crossing upward, after the wiki's Generic Effect Icon (the one behind is faint).
  'tab-modifiers': '<path opacity=".45" d="M8 21v-3.5c0-3.2 8-4.8 8-9.5V4M13 7l3-3 3 3"/><path d="M16 21v-3.5c0-3.2-8-4.8-8-9.5V4M5 7l3-3 3 3"/>',
  'tab-biomes': '<path d="m2.5 19.5 6-9 4 6 3-4 6 7z"/><circle cx="17" cy="6" r="2"/>',
  'tab-status': '<path d="M2.5 12h4l2-5 4 10 2.5-6 1.5 1h5"/>',
  'tab-time': '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  // Redrawn from the wiki DSS icon (File:DSS_Icon.svg, the Exosuit Reserves card's picture), filled.
  'tab-dss': '<path d="M6 16.4V3.5a1.5 1.5 0 0 1 1.5-1.5h5.8v4.1H7.1v5.2h3.6v5.1H9.4V21a1.05 1.05 0 0 1-2.1 0v-4.6z" fill="currentColor" stroke="none"/><path d="M8.1 7h9.7v3.4H8.1z" fill="currentColor" stroke="none"/>',
  'tab-hazards': '<circle cx="12" cy="13" r="6"/><path d="M12 3v4M5 6l2.5 2.5M19 6l-2.5 2.5M3 13h3M18 13h3"/>',
  planets: '<circle cx="12" cy="12" r="6.5"/><path d="M3.5 15.5c-1.8 2.2-.9 3.6 2.2 3.3 3.4-.3 8.6-2.4 12.3-5.4 3.6-2.9 4.6-5.6 2.1-6.1"/>',
  // Primary weapon mark from the Helldivers Wiki (File:Primary Weapon Currency Icon.svg, traced by Dogo314,
  // CC BY-NC-SA 4.0): its rifle outline (x 2120-2328, y 631-729) fitted 22 units wide, in the text colour.
  gear: '<path transform="translate(-1.54 -1.56) scale(.1058) translate(-2095.99 -552)" stroke="none" fill="currentColor" d="M2169 685h-3v4h-30l-6 7h-10v-43h94v-4h24v-4h-12v-14h41v18h54v11h7v7h-7v21h-7v14h-25v-14h-26l-30 41-33-14 13-30h-24v8c0 8 2 19 6 29l-20 7c-3-11-6-26-6-34zm61 3-11 28 8 5 19-26-7-7z"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>',
  // Text size: a large and a small letter A.
  textsize: '<path d="m2.5 19 6-14 6 14M4.7 14h7.6"/><path d="m14.5 19 3.5-8 3.5 8M15.8 16.2h4.4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  // The loadout check (2026-12-08): favorite star, undo, save as a picture, random loadout, pinned slot.
  star: '<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="m20.5 16-5-5-8.5 8.5"/>',
  pin: '<path d="M9 3.5h6l-1 6.5 3.5 3.5h-11L10 10z"/><path d="M12 13.5V21"/>',
  shuffle: '<path d="M16 3.5h4.5V8"/><path d="M3.5 20.5 20.5 3.5"/><path d="M20.5 16v4.5H16"/><path d="m14.5 14.5 6 6"/><path d="m3.5 3.5 5 5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  compare: '<rect x="3.5" y="5" width="7" height="14" rx="1"/><rect x="13.5" y="5" width="7" height="14" rx="1"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  shield: '<path d="M12 3 4.5 6v5.5c0 4.5 3.2 8 7.5 9.5 4.3-1.5 7.5-5 7.5-9.5V6z"/>',
  expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  collapse: '<path d="M9 4v5H4m11-5v5h5M9 20v-5H4m11 5v-5h5"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  // The language button (header): a globe.
  language: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.7 5.6 3.7 9s-1.2 6.4-3.7 9c-2.5-2.6-3.7-5.6-3.7-9S9.5 5.6 12 3z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
};
export const icon = (name, size = 20) => raw(`<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`);

/** Stratagem call code as keycaps: ↑↓←→ */
export const keycaps = (input, size = '') => input ? html`<span class="keys ${size}" aria-label="${L('호출 코드', 'Stratagem code')} ${input}">${[...input].map(key => html`<kbd>${key}</kbd>`)}</span>` : '';

export const badge = (text, tone = '') => html`<span class="badge ${tone}">${text}</span>`;

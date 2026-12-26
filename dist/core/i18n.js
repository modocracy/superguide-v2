// Display language (Korean or English).
// Engines and data stay Korean: some Korean strings are data keys (units,
// faction names), and the tests compare Korean results. English is applied only
// where text is shown:
//   L('한국어', 'English')  picks between two inline strings in code;
//   T(text)                 looks a data string up in the English dictionary by
//                           its exact Korean text (dom.js does this for every
//                           piece of shown text, so views rarely call it).
// index.html picks the language before any module runs and sets <html lang>.
export let lang = globalThis.document?.documentElement?.lang === 'en' ? 'en' : 'ko';
export const isEnglish = () => lang === 'en';

const dictionary = new Map();
const ranks = new Map();
/** Adds Korean → English pairs: the dictionary files and official names from the data.
 * Each pair set has a rank (en-loader.js gives every slice its place in en.js's override order). A higher
 * rank always wins and the later pair wins within one rank, so the English never depends on which
 * screens were opened first. */
export function addEnglish(pairs, rank = 0) {
  for (const [ko, en] of pairs) {
    if (!ko || !en) continue;
    const had = ranks.get(ko);
    if (had === undefined || rank >= had) { dictionary.set(ko, en); ranks.set(ko, rank); }
  }
}
/** For tests only: empty the dictionary. */
export function clearEnglish() { dictionary.clear(); ranks.clear(); }

export const L = (ko, en) => (lang === 'en' ? en : ko);
export const T = value => (lang === 'en' && typeof value === 'string' ? dictionary.get(value) ?? value : value);
export const locale = () => (lang === 'en' ? 'en-US' : 'ko-KR');

// Reuse each locale's formatter across cards and details. Counts keep the
// browser's default precision, while combat stats use at most two decimals.
const counts = {}, stats = {};
export const count = value => (counts[lang] ??= new Intl.NumberFormat(locale())).format(value);
export const num = value => Number.isFinite(value)
  ? (stats[lang] ??= new Intl.NumberFormat(locale(), { maximumFractionDigits: 2 })).format(value)
  : L('미확인', 'Unverified');

/** English plural for a counted noun: plural(1, 'shot') → 'shot', plural(3, 'shot') → 'shots'. */
export const plural = (count, one, many = `${one}s`) => (count === 1 ? one : many);

/** For tests only: switch the language in a running process. */
export function setLang(next) { lang = next === 'en' ? 'en' : 'ko'; }

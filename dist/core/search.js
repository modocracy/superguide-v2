// Korean-friendly fuzzy search.
// Players type names loosely, so a query matches when it is
//   - a prefix or substring of a name or alias,
//   - the initial consonants of a name ("ㄱㄷㅈㅁ" → 궤도 정밀 타격),
//   - the same characters in any order ("도밀타" → 궤도 정밀 타격),
//   - or a phrase in the code, summary or tags.
const INITIALS = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const JAMO = /^[ㄱ-ㅎ]+$/;

// NFKC folds full-width characters but also turns typed consonants (ㄱ, U+3131)
// into conjoining jamo (U+1100); map those back so initial search keeps working.
// A Korean keyboard joins two consonants typed in a row into one double final (ㄹ + ㅌ -> ㄾ), so 'ㅇㄹㅌ' arrives
// as 'ㅇㄾ'; split those back for initial search (user request 2026-11-26). ㄲ ㄸ ㅃ ㅆ ㅉ are initials and stay.
const SPLIT_FINALS = { ㄳ: 'ㄱㅅ', ㄵ: 'ㄴㅈ', ㄶ: 'ㄴㅎ', ㄺ: 'ㄹㄱ', ㄻ: 'ㄹㅁ', ㄼ: 'ㄹㅂ', ㄽ: 'ㄹㅅ', ㄾ: 'ㄹㅌ', ㄿ: 'ㄹㅍ', ㅀ: 'ㄹㅎ', ㅄ: 'ㅂㅅ' };
const MAX_CACHE = 8000;
const normCache = new Map();
const initCache = new Map();
const cacheSet = (map, key, val) => {
  if (map.size >= MAX_CACHE) map.clear();
  map.set(key, val);
  return val;
};
export const normalize = value => {
  const raw = String(value ?? '');
  if (!raw) return '';
  if (raw.length <= 400) {
    const hit = normCache.get(raw);
    if (hit !== undefined) return hit;
  }
  const out = raw.replace(/[ㄳㄵㄶㄺㄻㄼㄽㄾㄿㅀㅄ]/g, char => SPLIT_FINALS[char]).normalize('NFKC').toLowerCase()
    .replace(/[ᄀ-ᄒ]/g, char => INITIALS[char.charCodeAt(0) - 0x1100])
    .replace(/[\s\-‐‑‒–—−·"'‘’“”()/]/g, '');
  return raw.length <= 400 ? cacheSet(normCache, raw, out) : out;
};
export const initials = value => {
  const n = normalize(value);
  if (!n) return '';
  if (n.length <= 400) {
    const hit = initCache.get(n);
    if (hit !== undefined) return hit;
  }
  let out = '';
  for (let i = 0; i < n.length; i++) {
    const code = n.charCodeAt(i) - 0xac00;
    out += code >= 0 && code < 11172 ? INITIALS[Math.floor(code / 588)] : n[i];
  }
  return n.length <= 400 ? cacheSet(initCache, n, out) : out;
};

const searchText = (text, keywords) => text.length || keywords.length
  ? normalize([...text, ...keywords].filter(Boolean).join(' ')) : '';

// For immutable catalog entries only. Build the index on first search and
// keep the original names so initials always use the same Korean jamo handling.
export function indexedFields(fields) {
  const index = new WeakMap();
  return item => {
    let entry = index.get(item);
    if (!entry) {
      const { names, text = [], keywords = [] } = fields(item);
      entry = { names, keywords, normalizedNames: names.map(normalize), normalizedText: searchText(text, keywords) };
      index.set(item, entry);
    }
    return entry;
  };
}

// A query that names a collab keyword outright beats every other match, so those items list first.
const KEYWORD = 8;

/** Returns a scorer: 0 = no match, higher = better. keywords: collab game names (COLLAB_KEYWORDS). */
export function scorer(query) {
  const q = normalize(query);
  if (!q) return () => 1;
  const chars = [...q];
  const jamo = JAMO.test(q);
  const multiHangul = /^[가-힣]{2,}$/.test(q);
  // Any-order matching is for scrambled Korean syllables; on digits and
  // Latin letters it only adds noise ("500" would match "M-105").
  const anyOrder = chars.length > 1 && /[가-힣]/.test(q);
  // Each occurrence must use a different letter, even in a reordered name.
  const repeated = new Set(chars).size !== chars.length;
  const containsAll = name => {
    if (name.length < q.length) return false;
    if (!repeated) return chars.every(char => name.includes(char));
    const offsets = new Map();
    for (const char of chars) {
      const at = name.indexOf(char, offsets.get(char) ?? 0);
      if (at < 0) return false;
      offsets.set(char, at + char.length);
    }
    return true;
  };
  // The whole keyword, its full initials ('ㅇㅎㅁ' for 워해머) or a start of two or more Korean syllables ('워해').
  // One consonant names no keyword: 'ㄷ' alone is not 듄.
  const namesKeyword = word => {
    const n = normalize(word);
    return n === q || (jamo ? q.length > 1 && initials(word) === q : multiHangul && n.startsWith(q));
  };
  return ({ names, text = [], keywords = [], normalizedNames, normalizedText }) => {
    if (keywords.length && keywords.some(namesKeyword)) return KEYWORD;
    let best = 0;
    for (let i = 0; i < names.length; i++) {
      const name = names[i];
      if (!name) continue;
      const n = normalizedNames ? normalizedNames[i] : normalize(name);
      if (n === q) return 7;
      if (best >= 6) continue;
      if (n.startsWith(q)) { best = 6; continue; }
      if (n.includes(q)) { if (best < 5) best = 5; }
      // Initials from the start of a name ('ㄷㄱ' for 둔기 충격 완화) rank above initials found mid-name.
      else if (jamo) {
        const ini = initials(name);
        if (ini.includes(q)) {
          const rank = ini.startsWith(q) ? 4.5 : 4;
          if (best < rank) best = rank;
        }
      } else if (anyOrder && best < 3 && containsAll(n)) best = 3;
    }
    if (best) return best;
    // Part of a keyword ('해머', '40k') still finds the collab items, as a phrase would.
    return (normalizedText ?? searchText(text, keywords)).includes(q) ? 1 : 0;
  };
}

/** Filters and ranks; ties keep their original order. A query naming a collab game puts that collab's items
 *  first ('ㅇㅎㅁ': the Warhammer gear, then names with 위험물 in them). */
export function rankedMatches(items, score, fields) {
  const hits = [];
  for (const item of items) {
    const rank = score(fields(item));
    if (rank) hits.push({ item, rank });
  }
  return hits.sort((a, b) => b.rank - a.rank);
}

export function search(items, query, fields) {
  if (!normalize(query)) return [...items];
  return rankedMatches(items, scorer(query), fields).map(entry => entry.item);
}

// Legendary warbonds made with another game: that game's name also finds the warbond (in the search
// palette) and its weapons, stratagems and armor (in their own lists, as the keywords field), keyed by warbond id (user decision 2026-11-23).
export const COLLAB_KEYWORDS = {
  'castellans-creed': ['워해머', '워해머 40K', 'Warhammer', 'Warhammer 40,000'],
  'righteous-revenants': ['킬존', 'Killzone'],
  'obedient-democracy-support-troopers': ['헤일로', 'Halo', 'ODST'],
  'desert-legionnaires': ['듄', 'Dune'],
};
export const collabKeywords = warbondId => COLLAB_KEYWORDS[warbondId] ?? [];

/** Searchable names of a primary, secondary or throwable: Korean, English with and without its code, the code, and aliases. */
export const personalNames = item => [item.name, item.en, item.en?.replace(/^\S+\s/, ''), item.code, ...(item.aliases || [])].filter(Boolean);

// Search the source in both languages without letting it outrank the item's own name.
export function withWarbond(fields, bond) {
  if (!bond) return fields;
  return { ...fields, keywords: collabKeywords(bond.id), text: [...(fields.text ?? []), bond.name, bond.en] };
}

export function stratagemFields(item, bond) {
  // When the English title starts with an equipment code, both halves are
  // names. Plain titles like "Eagle Airstrike" must keep their first word.
  const names = item.code && item.en?.startsWith(item.code + ' ')
    ? personalNames(item) : [item.name, item.en, ...(item.aliases || [])];
  const text = [item.code, item.summary, ...(item.tags || []), ...(item.variants || []).map(variant => variant.name)];
  return withWarbond({ names, text }, bond);
}

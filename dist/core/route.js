// Every screen state lives in the URL hash, so any view can be linked or shared:
//   #/warbonds[/<warbond>]?t=<tier>&q=<name>&sort=<order>&item=<gear|arsenal|armor>/<id>&m=<mode>
//   #/arsenal[/<stratagem>]?c=<category>&ap=<band>&p=<offensive|defensive|supply|mission>&q=<text>
//   #/gear[/<weapon>]?cat=<group>&type=<type>&q=<text> | #/gear?tab=loadout&p=&s=&g=&st=&f= | #/gear?tab=armor&w=<weight>&a=<armor>
//   #/arsenal?tab=modules&q=<text>&plan=<section>:<current>-<target>,... or &u=<upgrade>
//   #/gear?tab=boosters&q=<text> or &b=<booster>
//   #/gear or #/arsenal with ?compare=<id>,<id>[,...]&diff=1 for a shared comparison
//   #/enemy[/<enemy>]?q=<name>&f=<faction>&w=<weapon>&m=<mode>&r=<distance>&shield=0
//   #/demolition?s=<structure>&q=<text> | #/demolition?w=<stratagem>&m=<mode> | #/demolition?g=<gear>
//   #/outposts[/<outpost>]?t=<tier>&v=<view>
//   #/factions[/<guide>]
//   #/superstore?q=<name>&kind=<type> or ?f=<page>-<cell>
//   #/planets?tab=<dss|conditions|hazards|modifiers|biomes|status>&b=<card>&planet=<name>
//   #/planets?tab=time&q=<text>&sector=<name>&reverse=1&sort=desc
export const VIEWS = ['warbonds', 'arsenal', 'gear', 'enemy', 'demolition', 'outposts', 'factions', 'planets', 'superstore'];
// Views shown under another view's navigation tab (the Store tab holds warbonds and the Superstore, the Demolition tab
// the structures and the outposts).
export const TAB_OF = { superstore: 'warbonds', outposts: 'demolition' };
export const HOME = 'warbonds';
// Hashes used by the previous site keep working.
const LEGACY = { catalog: 'arsenal', combat: 'enemy', demolition: 'demolition', factions: 'factions' };

export function parseRoute(hash) {
  const text = String(hash || '').replace(/^#/, '');
  if (Object.hasOwn(LEGACY, text)) return { view: LEGACY[text], id: null, query: {} };
  const separator = text.indexOf('?');
  const path = separator < 0 ? text : text.slice(0, separator);
  const search = separator < 0 ? '' : text.slice(separator + 1);
  const decode = part => { try { return decodeURIComponent(part); } catch { return part; } };
  const [view, id = null] = path.replace(/^\/+/, '').split('/').map(decode);
  return {
    view: VIEWS.includes(view) ? view : HOME,
    id: VIEWS.includes(view) && id ? id : null,
    query: Object.fromEntries(new URLSearchParams(search)),
  };
}

export function formatRoute({ view = HOME, id = null, query = {} }) {
  const params = new URLSearchParams(Object.entries(query).filter(([, value]) => value != null && value !== '' && value !== false));
  const search = params.toString();
  return `#/${view}${id ? `/${encodeURIComponent(id)}` : ''}${search ? `?${search}` : ''}`;
}

// The blast data the matchup engine reads (data/blast-pieces.js: pieces a blast catches and blast-route kill counts,
// about 250 KB before compression), kept out of the engine's static imports so the first screen does not wait for it
// (user request 2026-11-30, after PR #19's lazy loading). The screens that solve matchups load it in parallel with
// their own module (ui/main.js, gear.js, method); every other screen fetches it in the background once the browser is
// idle unless the connection is slow or saving data. Until it arrives the engine counts one piece per blast and no blast routes. Node (the checks) loads it up
// front, so every script sees the same results.
export const blastData = { pieces: {}, kills: {}, ready: false };
let task = null;
// The file is packed (scripts/build-blast-zones.mjs): keys once, and per enemy [distinct values, key/value index pairs].
// A file from before the packing (no blastKeys) is read as it is, so the build script can load the engine to rewrite it.
const unpack = (keys, table) => (!keys ? table : Object.fromEntries(Object.entries(table).map(([id, [values, pairs]]) => {
  const byKey = {};
  for (let i = 0; i < pairs.length; i += 2) byKey[keys[pairs[i]]] = values[pairs[i + 1]];
  return [id, byKey];
})));
export const loadBlastData = () => (task ||= import('../data/blast-pieces.js').then(module => {
  blastData.pieces = unpack(module.blastKeys, module.blastPieces);
  blastData.kills = unpack(module.blastKeys, module.blastKills);
  blastData.ready = true;
}, error => { task = null; throw error; }));
if (typeof window === 'undefined') await loadBlastData();

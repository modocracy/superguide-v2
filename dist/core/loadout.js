import { personalWeapons } from '../data/personal-weapons.js';
import { enemies } from '../data/combat-data.js';
import { factionSides, factionGuides } from '../data/faction-data.js';
import { stratagems, stratagemById, isCarried } from './catalog.js';
import { compareAttacks, resolveAttack } from './compare.js';
import { stratagemCombatProfiles, NOT_DAMAGE, callModel } from './stratagem-combat.js';
// The enemy's wiki fire damage multiplier and ignition threshold, for held beams, flame streams and burning
// (combat.js solveStream).
import { enemyFireMult } from '../data/enemy-fire-mult.js';
import { ignitionOf } from '../data/enemy-ignition.js';
import { enemySize, isLargeEnemy } from './enemy-size.js';
import { L } from './i18n.js';

// Common light/medium/heavy/air threats, plus the final (usually heavy) unit
// in each existing variant guide. This is a documented checklist, not spawn odds.
// Guides marked checklist: false (the Standard and Dragonroach · Hive Lord guides, 2026-11-23) add nothing:
// the Hive Lord's 150,000 health is not a one-shot target.
const baseline = {
  terminid: ['hunter-hardened', 'hive-guard', 'bile-spewer-armored', 'stalker', 'charger', 'impaler', 'shrieker', 'bile-titan'],
  automaton: ['trooper', 'berserker', 'devastator', 'heavy-devastator', 'hulk', 'annihilator-tank', 'gunship', 'factory-strider'],
  illuminate: ['voteless-light', 'overseer', 'elevated-overseer', 'watcher', 'fleshmob', 'harvester', 'warp-ship', 'leviathan'],
};
const enemyById = new Map(enemies.map(enemy => [enemy.id, enemy]));
const personalById = new Map(personalWeapons.map(weapon => [weapon.id, weapon]));
const supportWeapons = stratagems.filter(isCarried);
const personalByCategory = {
  primary: personalWeapons.filter(w => w.category === 'primary'),
  secondary: personalWeapons.filter(w => w.category === 'secondary'),
  throwable: personalWeapons.filter(w => w.category === 'throwable'),
};
export const loadoutFactions = factionSides.map(({ id, name }) => ({
  id, name, enemyIds: [...new Set([...baseline[id], ...factionGuides.filter(guide => guide.side === id && guide.checklist !== false).map(guide => guide.units.at(-1).enemy)])],
}));

// The loadout check also counts the stratagems that are not support weapons (user request 2026-12-08), with the
// profiles of core/stratagem-combat.js; other views keep resolveAttack's support weapons only.
export function resolveLoadoutAttack(weaponId) {
  const resolved = resolveAttack(weaponId);
  const profile = resolved.profile ? null : stratagemCombatProfiles[weaponId];
  if (profile) return { ...resolved, kind: 'stratagem', profile, unsupported: null };
  if (resolved.profile || !resolved.weapon || resolved.kind === 'personal') return resolved;
  return { ...resolved, unsupported: NOT_DAMAGE.has(weaponId)
    ? L('연막·가스·기절처럼 피해가 목적이 아닌 스트라타젬은 계산하지 않습니다.', 'Stratagems not meant for damage (smoke, gas, stun) are not counted.')
    : L('피해를 주는 공격이 없는 장비입니다.', 'It has no damaging attack.') };
}
export const computable = weaponId => Boolean(resolveLoadoutAttack(weaponId).profile);
const LOADOUT_OPTIONS = { resolve: resolveLoadoutAttack };

const personalSlots = ['primary', 'secondary', 'throwable'];
const keys = { primary: 'p', secondary: 's', throwable: 'g' };
function normalize(loadout = {}) {
  loadout ||= {};
  const result = Object.fromEntries(personalSlots.map(slot => {
    const id = loadout[slot] ?? loadout[keys[slot]];
    return [slot, personalById.get(id)?.category === slot ? id : ''];
  }));
  const input = loadout.stratagems ?? loadout.st ?? [];
  const ids = Array.isArray(input) ? input : typeof input === 'string' ? input.split(',') : [];
  const seen = new Set();
  result.stratagems = Array.from({ length: 4 }, (_, index) => {
    const id = ids[index];
    if (!stratagemById.has(id) || stratagemById.get(id).category === 'mission' || seen.has(id)) return '';
    seen.add(id); return id;
  });
  result.faction = loadoutFactions.some(f => f.id === (loadout.faction ?? loadout.f)) ? loadout.faction ?? loadout.f : 'terminid';
  return result;
}

/** Query string without ? or #. Empty stratagem positions are preserved. */
export function encodeLoadout(loadout) {
  const value = normalize(loadout);
  return new URLSearchParams({ p: value.primary, s: value.secondary, g: value.throwable, st: value.stratagems.join(','), f: value.faction }).toString();
}
/** Accepts a query string, full gear hash, URLSearchParams, or route.query. */
export function decodeLoadout(query) {
  let value;
  if (query instanceof URLSearchParams) value = Object.fromEntries(query);
  else if (typeof query === 'string') value = Object.fromEntries(new URLSearchParams(query.includes('?') ? query.slice(query.indexOf('?') + 1) : query.replace(/^\?/, '')));
  else value = query || {};
  return normalize(value);
}

function slotsOf(loadout) {
  return [...personalSlots.map(slot => ({ slot, slotIndex: null, weaponId: loadout[slot] })),
    ...loadout.stratagems.map((weaponId, slotIndex) => ({ slot: 'stratagems', slotIndex, weaponId }))].filter(item => item.weaponId);
}
const compareText = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const simplicity = answer => Number(Boolean(answer.conditional)) + Number(Boolean(answer.assumption) && !answer.fragmentsExcluded) + Number(Boolean(answer.lowerBound))
  + (answer.accumulated ? answer.steps.reduce((sum, step) => sum + step.instances, 0) : Math.max(0, (answer.route?.stages.length || 1) - 1));
// A held stream counts seconds, so shot answers come first and the two are never compared by number.
const rank = (a, b) => Number(b.verified) - Number(a.verified)
  || Number(Boolean(a.mode?.stream)) - Number(Boolean(b.mode?.stream))
  || (a.hits ?? Infinity) - (b.hits ?? Infinity) || simplicity(a) - simplicity(b)
  || Number(a.outcome !== 'kill') - Number(b.outcome !== 'kill')
  || compareText(a.weaponId, b.weaponId) || compareText(a.modeId || '', b.modeId || '');

function formatAnswer(answer, slot) {
  return {
    ...answer, ...slot, modeName: answer.modeLabel, partName: answer.part?.name || null,
    partId: answer.part?.id || null, unit: answer.mode?.unit || '발', resultLabel: answer.part?.resultLabel || null,
  };
}
// A call-in stratagem's count in calls (callModel): the hits it needs over the hits one call puts on the target. A random
// barrage that needs more than one shell is no single-target answer (barrageNeedsMore, left unverified).
function inCalls(answer) {
  if (answer.kind !== 'stratagem' || answer.hits == null || answer.mode?.stream) return answer;
  const model = callModel(answer.weaponId);
  if (!model) return answer;
  if (model.barrage && answer.hits > 1) return { ...answer, verified: false, barrageNeedsMore: true };
  const calls = Math.ceil(answer.hits / (answer.mode?.hitCondition ? 1 : model.perCall));
  return { ...answer, hits: calls, calls: true, perCall: model.perCall, oneShot: calls === 1 };
}
function answers(enemy, slot, options) {
  const resolved = resolveLoadoutAttack(slot.weaponId);
  const entries = resolved.profile?.modes.map(mode => ({ weaponId: slot.weaponId, modeId: mode.id })) || [{ weaponId: slot.weaponId }];
  return compareAttacks(enemy, entries, { ...options, ...LOADOUT_OPTIONS, fireMult: enemyFireMult[enemy?.id], ignition: ignitionOf(enemy?.id) })
    .entries.map(answer => inCalls(formatAnswer(answer, slot))).sort(rank);
}
function bestVerifiedFor(enemy, weapons, options) {
  const enemyOpts = { ...options, _readonly: true, fireMult: enemyFireMult[enemy?.id], ignition: ignitionOf(enemy?.id) };
  const winners = [];
  for (const weapon of weapons) {
    const resolved = resolveAttack(weapon.id);
    if (!resolved.profile) continue;
    const entries = resolved.profile.modes.map(mode => ({ weaponId: weapon.id, modeId: mode.id }));
    const fast = compareAttacks(enemy, entries, enemyOpts).entries;
    let best = null;
    for (const answer of fast) {
      if (!answer.verified) continue;
      if (!best || rank(answer, best) < 0) best = answer;
    }
    if (best) winners.push(best);
  }
  winners.sort(rank);
  return winners;
}

/** A gap has no unconditional, non-regenerating fatal route under the accepted
 * defaults. All configured hit-count defaults are allowed and keep their
 * defaultAssumed metadata and assumption simplicity penalty. Explicit zero
 * fragments excludes damage and has no positive hit-assumption penalty.
 * Explicit shieldCleared may unlock routes; shieldAssumed reports
 * that prerequisite. Each answer uses one weapon/mode; the accumulation fallback
 * may target several explicitly counted instances sequentially.
 */
export function loadoutCoverage(loadout, factionId, options = {}) {
  options ||= {};
  const value = normalize(loadout);
  const faction = loadoutFactions.find(f => f.id === (factionId || value.faction));
  const slots = slotsOf(value);
  const notComputable = slots.flatMap(slot => {
    const attack = resolveLoadoutAttack(slot.weaponId);
    return attack.profile ? [] : [{ ...slot, id: slot.weaponId, reason: attack.unsupported }];
  });
  if (!faction) return { faction: null, rows: [], gaps: [], notComputable, reason: L('알 수 없는 진영 ID입니다.', 'Unknown faction ID.') };
  const rows = faction.enemyIds.map(enemyId => {
    const enemy = enemyById.get(enemyId);
    const perSlot = slots.map(slot => {
      const modes = answers(enemy, slot, options);
      return { ...slot, best: modes.find(mode => mode.verified) || modes[0], modes };
    });
    const verified = perSlot.flatMap(slot => slot.modes.filter(mode => mode.verified)).sort(rank);
    // The weapons a Helldiver carries come first (user request 2026-12-08): a strike, sentry, mine or vehicle has a
    // cooldown or limited uses, so it is kept apart (callIn) and answers only when no carried weapon does.
    const carried = verified.find(answer => answer.kind !== 'stratagem') || null;
    const callIn = verified.find(answer => answer.kind === 'stratagem') || null;
    const best = carried || callIn;
    return { enemyId, enemyName: enemy?.name || enemyId, enemy, best, callIn, stratagemOnly: !carried && Boolean(callIn), status: best ? 'route' : 'gap', perSlot,
      size: enemySize(enemyId), isLarge: isLargeEnemy(enemyId), oneShot: best?.oneShot ?? false,
      reason: best ? null : L('편성 내 단일 무기의 확인된 처치 경로가 없습니다. 가정·자료 미확인 결과는 공백으로 남깁니다.', 'No single weapon in this loadout has a verified kill route. Assumed or unverified results are left as gaps.') };
  });
  // Stable partition: large/massive enemies without a one-hit answer first;
  // keep guide order within both groups and preserve it entirely by default.
  if (options.prioritizeLarge === true) rows.sort((a, b) => Number(b.isLarge && !b.oneShot) - Number(a.isLarge && !a.oneShot));
  return { faction, rows, gaps: rows.filter(row => row.status === 'gap'), notComputable };
}

/** Array of {enemyId, enemyName, replacements}; up to options.limit (default 3)
 * for EACH slot position. Each candidate is one complete same-category swap.
 * Already carried stratagems are excluded; ties use stable IDs after simplicity.
 * options.allowed (id => boolean), when given, limits the candidates (the loadout check's owned gear only).
 */
function suggestFixesFrom(value, coverage, options = {}) {
  const requested = options.limit ?? options.maxPerSlot ?? 3;
  const limit = Number.isInteger(requested) ? Math.max(0, Math.min(requested, 20)) : 3;
  if (!limit || !coverage.gaps.length) return coverage.gaps.map(({ enemyId, enemyName }) => ({ enemyId, enemyName, replacements: [] }));
  // Eligibility depends on the loadout, not on the enemy currently being checked.
  const allowed = typeof options.allowed === 'function' ? options.allowed : () => true;
  const slots = [...personalSlots.map(slot => ({
    slot, current: value[slot], candidates: personalByCategory[slot].filter(w => w.id !== value[slot] && allowed(w.id)),
  })), ...value.stratagems.map((current, slotIndex) => ({ slot: 'stratagems', slotIndex, current }))];
  const carried = new Set(value.stratagems.filter(Boolean));
  const stratagemPool = supportWeapons.filter(w => !carried.has(w.id) && allowed(w.id));
  const cloneWinner = (enemy, answer, slot, current) => {
    const fresh = compareAttacks(enemy, [{ weaponId: answer.weaponId, modeId: answer.modeId }], { ...options, fireMult: enemyFireMult[enemy?.id], ignition: ignitionOf(enemy?.id) }).entries[0];
    return { ...formatAnswer(fresh, slot), replaces: current || null };
  };
  return coverage.gaps.map(gap => {
    // All four stratagem slots share the exact same candidate pool; evaluate it once per gap.
    const stratagemTop = bestVerifiedFor(gap.enemy, stratagemPool, options).slice(0, limit);
    return {
      enemyId: gap.enemyId, enemyName: gap.enemyName,
      replacements: slots.flatMap(slot => {
        if (slot.slot === 'stratagems') {
          return stratagemTop.map(answer => cloneWinner(gap.enemy, answer, { slot: 'stratagems', slotIndex: slot.slotIndex, weaponId: answer.weaponId }, slot.current));
        }
        return bestVerifiedFor(gap.enemy, slot.candidates, options)
          .slice(0, limit)
          .map(answer => cloneWinner(gap.enemy, answer, { slot: slot.slot, slotIndex: null, weaponId: answer.weaponId }, slot.current));
      }),
    };
  });
}

export function suggestFixes(loadout, factionId, options = {}) {
  options ||= {};
  const value = normalize(loadout);
  const coverage = loadoutCoverage(value, factionId, options);
  return suggestFixesFrom(value, coverage, options);
}

// Additive adapter for the supervisor's short-key gear UI. Core APIs above keep
// their canonical slot names; only view fixes use p/s/g/st0..st3 action keys.
export function loadoutView(loadout, factionId, options = {}) {
  options ||= {};
  const value = normalize(loadout);
  const coverage = loadoutCoverage(value, factionId, options);
  const fixes = suggestFixesFrom(value, coverage, options);
  return { ...coverage, rows: coverage.rows.map(row => ({ ...row,
    fixes: (fixes.find(fix => fix.enemyId === row.enemyId)?.replacements || []).map(fix => ({
      ...fix, slot: fix.slot === 'stratagems' ? `st${fix.slotIndex}` : keys[fix.slot],
    })),
  })) };
}

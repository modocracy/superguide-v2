// Combat engine: how many hits a weapon needs on one hitbox route.
//
// Model: the same attack lands on the same hitbox again and again at maximum
// damage. Each hit damages the part and passes a share (toMain %) to the
// enemy's main health pool. A route ends when a fatal part breaks, the main
// pool runs out, or the part breaks without killing. Missing data is never
// read as zero: anything unverified yields `hits: null` with a reason code.
// Rules follow https://helldivers.wiki.gg/wiki/Damage.
import { L } from './i18n.js';
import { ballisticsOf, falloffAt, fallsWithRange } from './ballistics.js';
import { enemySize } from './enemy-size.js';
import { blastData } from './blast-data.js';
import { known, blastFalloff } from './attack-stats.js';
export { known, blastFalloff, WIDE_BLASTS } from './attack-stats.js';

const EPSILON = 1e-9;
const MAX_HITS = 20000;
const floor = value => Math.floor(value + EPSILON);
const sumKnown = values => values.every(known) ? values.reduce((sum, value) => sum + value, 0) : null;

// Penetration: below the armor value nothing gets through, equal value 65%.
export const armorFactor = (ap, armor) => ap < armor ? 0 : ap === armor ? 0.65 : 1;
// Overpenetration: passing through a part costs its armor plus 1, 2 or 3 AP by durability (from 25% and from 75%), and
// the AP must beat the armor both before and after paying. The AP left meets the next target; parts of one target do
// not each take their cost. Returns the AP left, or null when the round stops. The matchup's counts do not use it (one part
// a hit); pass-through.js does.
export const passCost = part => part.armor + (part.durability >= 75 ? 3 : part.durability >= 25 ? 2 : 1);
export const apAfterPass = (ap, part) => ap > part.armor && ap - passCost(part) > part.armor ? ap - passCost(part) : null;

// Static constitution is extra health that never decays (not a bleed timer).
export const partPool = part => part.hp + (part.staticConstitution || 0);
const transferCap = part => partPool(part) + (part.constitution || 0) + (part.transferExtraHealth || 0);
// What a part passes on to main health for one hit, as helldiversotl.com/research/explosion-line-of-sight has it (game
// code 7.1.0; user decision 2026-12-02 to follow that site): each amount the part takes (`amounts`: the direct hit and
// each blast where they count apart) is first held to what a part with the cap (`capped`) has left to take (`left`,
// its health and bleed health, transferCap), then multiplied by its share and rounded up. The game data stores the share
// as a 32-bit float (AffectsMainHealth, read as one in the game data sheets), so it and the product are worked out in
// single precision: 0.6 is a hair above 0.6 and 390 x 0.6 a hair above 234, as a frag grenade on a Charger showed (390
// off two legs, 50% and 60%, passing 430 on to main: 195 + 235, game measurement 2026-12-02; plain doubles give 429).
// Returns {transfer, left}.
// legacy: the site's rule before (rounded down, the cap held on the share passed on), which test-parity.mjs replays.
export function passOn(amounts, toMain, capped, left, legacy = false) {
  if (legacy) {
    const transfer = Math.min(amounts.reduce((sum, amount) => sum + floor(amount * toMain / 100), 0), capped ? left : Infinity);
    return { transfer, left: capped ? left - transfer : left };
  }
  const share = Math.fround(toMain / 100);
  let transfer = 0;
  for (const amount of amounts) {
    const taken = capped ? Math.min(amount, Math.max(0, left)) : amount;
    if (capped) left -= taken;
    transfer += taken > 0 ? Math.ceil(Math.fround(taken * share)) : 0;
  }
  return { transfer, left };
}

// Attacks list their explosions explicitly, or carry one legacy explosion field
// (where an explicit `explosionDurable: null` means "unverified", not "same").
export function explosionsOf(attack) {
  if (attack.explosions) return attack.explosions;
  if (attack.explosion === 0) return [];
  return [{
    id: 'explosion', name: attack.explosionName || L('폭발', 'Explosion'), standard: attack.explosion,
    durable: Object.hasOwn(attack, 'explosionDurable') ? attack.explosionDurable : attack.explosion,
    ap: attack.explosionAp, innerRadius: attack.innerRadius, radius: attack.radius,
  }];
}

// Explosion strength at a distance from its centre: full inside the inner
// radius, then the falloff curve with AP reduced by one (never below 2).
function blastAt(blast, distance) {
  if (!known(distance)) return { factor: null, ap: null };
  if (distance === 0) return { factor: 1, ap: blast.ap };
  if (known(blast.radius) && distance >= blast.radius) return { factor: 0, ap: blast.ap };
  if (!known(blast.innerRadius) || !known(blast.radius) || blast.radius < blast.innerRadius) return { factor: null, ap: null };
  if (distance <= blast.innerRadius) return { factor: 1, ap: blast.ap };
  return { factor: blastFalloff((distance - blast.innerRadius) / (blast.radius - blast.innerRadius)), ap: known(blast.ap) ? Math.max(2, blast.ap - 1) : null };
}

// A second direct hit carried by the same shot, with its own AP and no loss over range (extraDirect: the Shear's beam
// held on the part until it overheats, before the overheat burst; user decision 2026-12-12), is added to the first.
function directDamage(attack, part, directHit, distance = 0) {
  const first = oneDirect(attack, part, directHit, distance);
  if (!attack.extraDirect) return first;
  const extra = oneDirect(attack.extraDirect, part, directHit, 0);
  return known(first) && known(extra) ? first + extra : null;
}
// share: the damage share the round's speed leaves, in place of the distance's (core/pass-through.js).
export const directAtShare = (attack, part, share) => oneDirect(attack, part, true, 0, share);
function oneDirect(attack, part, directHit, distance = 0, share = null) {
  if (!directHit || attack.standard === 0 && attack.durable === 0) return 0;
  if (known(attack.ap) && attack.ap < part.armor) return 0;
  if (![attack.ap, part.durability, part.armor].every(known)) return null;
  // Durability blends normal and durable damage by the part's durable share.
  // Above 100% (Megafactory Gates, 800%) the blend can fall below zero: no damage.
  const d = part.durability;
  // A projectile loses damage with the speed drag takes off over `distance` metres (ballistics.js).
  const range = share ?? (distance > 0 && fallsWithRange(attack) ? falloffAt(ballisticsOf(attack), distance) : 1);
  const scale = value => range === 1 || !known(value) ? value : floor(value * range);
  let blended = null;
  if (d === 0) blended = scale(attack.standard);
  else if (d === 100) blended = scale(attack.durable);
  else if (known(attack.standard) && known(attack.durable)) blended = Math.max(0, floor((attack.standard * (1 - d / 100) + attack.durable * d / 100) * range));
  return known(blended) ? floor(blended * armorFactor(attack.ap, part.armor)) : null;
}

// One impact against one part. A part immune to explosions (ExDR 100) routes
// the blast to the main body's armor and resistance instead. A part that resists only part of a blast
// (0 < ExDR < 100) just takes less: the wiki Damage page says the share is negated, and the game sheet gives the part
// only its explosion damage ratio (1 - ExDR). The blocked share no longer goes on to main as hd2armorinspector.com
// models it (user decision 2026-11-30, replacing the 2026-11-23 one).
export function hitDamage(attack, part, main, { directHit = true, excludeMainExplosion = false, blastDistance = 0, distance = 0 } = {}) {
  const direct = directDamage(attack, part, directHit, distance);
  const blasts = explosionsOf(attack).map(blast => {
    const { factor, ap } = blastAt(blast, blastDistance);
    const redirected = part.exdr === 100;
    const receiver = redirected ? main : part;
    const excluded = redirected && excludeMainExplosion;
    let amount = null;
    if (excluded || factor === 0 || receiver.exdr === 100 || blast.durable === 0 || known(ap) && ap < receiver.armor) amount = 0;
    // Negative resistance is a verified weakness multiplier (Warp Ship hull).
    else if ([factor, ap, blast.durable, receiver.armor].every(known) && Number.isFinite(receiver.exdr) && receiver.exdr <= 100) {
      amount = floor(blast.durable * factor * armorFactor(ap, receiver.armor) * (1 - receiver.exdr / 100));
    }
    return { ...blast, effectiveAp: ap, factor, armor: receiver.armor, exdr: receiver.exdr, redirected, excluded,
      toPart: redirected ? 0 : amount, toMain: redirected ? amount : 0 };
  });
  return {
    direct, blasts,
    explosion: sumKnown(blasts.map(blast => blast.toPart)),
    mainExplosion: sumKnown(blasts.map(blast => blast.toMain)),
  };
}

// --- Hit-count assumptions for arcs and cluster bomblets -------------------

// Arcs and bomblets have no verified per-part hit count, so the user picks an
// explicit assumption. Without one the matchup stays pending.
export function withHitAssumption(mode, { hitCount = '',
  primaryHit = mode?.hitCondition?.defaultPrimaryHit ?? 'blast',
  bombletDirect = mode?.hitCondition?.defaultBombletDirect ?? false } = {}) {
  if (!mode?.hitCondition) return mode;
  const { kind, min, max } = mode.hitCondition;
  const count = typeof hitCount === 'number' || /^\d+$/.test(hitCount) ? Number(hitCount) : NaN;
  const valid = Number.isInteger(count) && count >= min && count <= max
    && ['none', 'blast', 'direct'].includes(primaryHit) && typeof bombletDirect === 'boolean';
  if (!valid) return { ...mode, events: undefined, assumption: undefined };
  const event = (name, attack, times, directHit) => ({ name, attack, times, directHit });
  // A grenade that lets out the arcs (mode.carrier, De-Escalator) hits once before them (user request 2026-11-26).
  const events = ['arcs', 'pellets'].includes(kind)
    ? [...(mode.carrier ? [event(L('유탄 직격', 'Grenade hit'), mode.carrier, 1, true)] : []),
      event(kind === 'arcs' ? L('아크', 'Arcs') : L('명중 탄체·펠릿', 'Projectiles/pellets hit'), mode, count, true)]
    : kind === 'shrapnel'
      ? [event(L('주탄·폭발', 'Main projectile/explosion'), mode, 1, mode.delivery !== 'explosive'),
        ...(count === 0 ? [] : [event(L('명중 파편', 'Fragments hit'), mode.bomblet, count, true)])]
    : [
      ...(primaryHit === 'none' ? [] : [event(L('주탄', 'Main projectile'), mode, 1, primaryHit === 'direct')]),
      ...(count === 0 ? [] : [event(L('자탄', 'Bomblets'), mode.bomblet, count, bombletDirect)]),
    ];
  return { ...mode, events, assumption: { count,
    primaryHit: kind === 'shrapnel' ? mode.delivery === 'explosive' ? 'blast' : 'direct' : primaryHit,
    bombletDirect: kind === 'shrapnel' ? true : bombletDirect } };
}

// Arc damage against an enemy with its own arc multiplier (enemy.arcMult, the wiki infobox arc_mult: the Fleshmob's 1.8),
// worked out on the weapon's damage as the fire multiplier is. Only the arcs themselves (delivery 'arc'), not a grenade
// that carries them. options.arcMult === false leaves it out (the legacy replay).
export function againstEnemy(enemy, attack, options = {}) {
  const mult = enemy?.arcMult;
  if (!mult || mult === 1 || options.arcMult === false || !attack) return attack;
  const scale = value => known(value) ? Math.round(value * mult * 1e6) / 1e6 : value;
  const own = a => a?.delivery === 'arc' ? { ...a, standard: scale(a.standard), durable: scale(a.durable) } : a;
  return { ...own(attack), ...(attack.events && { events: attack.events.map(event => ({ ...event, attack: own(event.attack) })) }) };
}
const arcNote = (enemy, attack, scaled) => scaled === attack || attack.delivery !== 'arc' ? []
  : [L(`이 적은 아크 피해를 ${enemy.arcMult}배로 받습니다. 그 값으로 계산했습니다.`, `This enemy takes x${enemy.arcMult} arc damage, which is counted.`)];

// --- Routes ------------------------------------------------------------------

const hasUnknownCap = part => part.capUnverified && part.overflowCap == null || Boolean(part.next && hasUnknownCap(part.next));
const assumeCap = (part, capped) => ({
  ...part,
  ...(part.capUnverified && part.overflowCap == null ? { overflowCap: capped } : {}),
  ...(part.next ? { next: assumeCap(part.next, capped) } : {}),
});
const CAP_NOTE = L('본체 전달 상한은 자료 미확인입니다. 상한 적용 여부가 표시 횟수와 결과에 영향을 주지 않는 경우만 계산했습니다.', 'The damage cap to main is unverified. Only cases where the cap does not change the count or the result were calculated.');

/**
 * @returns {{ target, stages, hits: number|null, outcome: string, via?: 'part'|'main',
 *   conditional: boolean, reason?: string, detail?: string, notes: string[], lowerBound?: boolean }}
 * outcome: kill | bleed | break | armor | down | blocked | shield | unknown
 */
export function solveRoute(enemy, target, weaponAttack, options = {}) {
  const attack = againstEnemy(enemy, weaponAttack, options);
  if (attack !== weaponAttack) {
    const route = solveRoute(enemy, target, attack, { ...options, arcMult: false });
    return route.hits == null ? route : { ...route, notes: [...arcNote(enemy, weaponAttack, attack), ...(route.notes ?? [])] };
  }
  // An unknown transfer cap is not "no cap": solve both ways and only publish
  // a count when both agree.
  if (hasUnknownCap(target) && !target.unknownReason) {
    const capped = solveRoute(enemy, assumeCap(target, true), attack, options);
    const open = solveRoute(enemy, assumeCap(target, false), attack, options);
    if (capped.hits !== open.hits || capped.outcome !== open.outcome) {
      return { ...pending(target), reason: 'cap-unknown' };
    }
    const agreed = { ...capped, target, via: capped.via === open.via ? capped.via : undefined };
    return capped.hits == null ? agreed : { ...agreed, notes: [...agreed.notes, CAP_NOTE] };
  }
  // A separate device (e.g. a shield generator) is solved on its own; its
  // unverified link to the main body is not invented.
  if (target.partOnly && !target.unknownReason) {
    const device = { ...target, partOnly: false, toMain: 0, overflowCap: false, isolated: true };
    const result = solveRoute(enemy, device, attack, { ...options, excludeMainExplosion: true });
    return { ...result, target, notes: [target.partOnlyNote].filter(Boolean) };
  }
  const result = solveReviewed(enemy, target, attack, options);
  // Regenerating enemies: the count ignores regeneration, so it is a floor.
  const finalPart = target.next || target;
  if (enemy.regeneration && result.hits != null && !(result.via === 'part' && finalPart.regenerates === false)) {
    return { ...result, lowerBound: true, notes: [enemy.regeneration.note] };
  }
  return result;
}

const pending = target => ({ target, stages: [], hits: null, outcome: 'unknown', conditional: Boolean(target.prerequisite), notes: [] });

// Shots to break the enemy's shield with this attack, as a part of its own (its health and armor, nothing passed on:
// a shield takes even one strong round whole), or null when it cannot be broken (no health, indestructible) or the
// attack does not get through it.
function shieldShots(enemy, attack, options) {
  const s = enemy.shield;
  if (!s || s.infiniteHealth || !(s.hp > 0)) return null;
  const part = { id: 'shield', name: L('보호막', 'Shield'), hp: s.hp, armor: s.armor ?? 0, durability: s.durability ?? 0, exdr: s.exdr ?? 0, toMain: 0, effect: 'break', overflowCap: true };
  const main = { hp: Number.MAX_SAFE_INTEGER, armor: 0, durability: 0, exdr: 0 };
  const route = solveReviewed({ ...enemy, id: `${enemy.id}:shield`, shield: null, main, parts: [part] }, { ...part, main }, attack,
    { ...options, shieldCleared: true, blastParts: 1, blastRoutes: false });
  return route.outcome === 'break' && route.hits > 0 ? route.hits : null;
}

function solveReviewed(enemy, target, attack, options) {
  const base = pending(target);
  if (!attack || attack.unsupported) return { ...base, reason: 'unsupported', detail: attack?.unsupported };
  if (enemy.shield && !options.shieldCleared && (!enemy.shield.partial || target.requiresShieldClear)) {
    // With the shield still up (the toggle off; user request 2026-11-30), the shots that break it come first and are
    // added to the route; a shield that cannot be broken still blocks.
    // options.shieldShots === false keeps the old block (the legacy replay).
    const shots = options.shieldShots === false ? null : shieldShots(enemy, attack, options);
    const route = shots ? solveReviewed(enemy, target, attack, { ...options, shieldCleared: true }) : null;
    if (!route || route.hits == null) return { ...base, outcome: 'shield', reason: 'shield', detail: enemy.shield.note };
    return { ...route, hits: route.hits + shots, shieldShots: shots, shieldKind: enemy.shield.kind ?? null, ...(route.seconds != null && { seconds: route.seconds + shots }) };
  }
  if (target.unknownReason) return { ...base, reason: 'part-unknown', detail: target.unknownReason };
  if (attack.beam) return solveBeam(enemy, target, attack, options);
  if (attack.stream) return solveStream(enemy, target, attack, options);
  if (attack.hitCondition && !attack.events) return { ...base, reason: 'assumption-needed' };
  return solveImpacts(enemy, target, attack, options);
}

// Shots made of one or more damage events. A plain shot is a single event;
// arcs and bomblets are several, each rounded and transferred on its own.
function solveImpacts(enemy, target, attack, options) {
  const base = pending(target);
  const multi = Boolean(attack.events);
  const events = attack.events || [{ name: null, attack, times: 1, directHit: options.directHit }];
  // Separate explosions are separate damage events for transfer rounding.
  const splitTransfer = multi || Boolean(attack.explosions);
  const main = target.main || enemy.main;
  const perShot = events.reduce((sum, event) => sum + event.times, 0);
  const stages = [];
  let mainLeft = main.hp;
  let shots = 0;
  let part = target;
  let copy = 1;
  // Incendiary rounds (attack.fire): each projectile adds its Fire build-up; once it reaches the enemy's ignition
  // threshold, burning takes its damage per second from main health for the time between shots (data audit 2026-11-27).
  const fire = attack.fire && known(options.fireMult) && known(options.ignition?.value) && !target.isolated ? attack.fire : null;
  const burnGap = fire ? fire.burn.perSecond * options.fireMult * armorFactor(fire.burn.ap, main.armor) * fire.interval : 0;
  let build = 0, lit = false, burned = 0;
  // One blast reaching other pieces of the same part (options.blastParts, user request 2026-11-27): a part with
  // several pieces (the Fleshmob's six head chunks) whose blast is assumed to catch that many of them at once, as
  // hd2armorinspector.com works out from its 3D models. Each extra piece takes the same blast on its own health and
  // passes its share to main; the share an ExDR part blocks reaches main once per blast. Fatal and layered parts are
  // left to the single-part count.
  // blastParts may also be a function giving each part its own count for this attack. Without it, the count comes
  // from the game's part shapes (data/blast-pieces.js, built by scripts/build-blast-zones.mjs): always by position
  // (user request 2026-11-30, replacing the 1/2/3-piece buttons).
  const pieces = typeof options.blastParts === 'function' ? options.blastParts(part, attack) : options.blastParts ?? positionPieces(enemy, part, attack);
  const spread = Math.min(Math.max(1, Math.floor(pieces || 1)), part.count || 1);
  const others = spread > 1 && !target.isolated && !part.next && !part.mainOnly && !FATAL.includes(part.effect)
    ? Array.from({ length: spread - 1 }, () => ({ left: partPool(part), cap: transferCap(part) })) : [];
  let spreadMain = 0;
  // The blast of the round whose direct hit breaks the armor also reaches the layer that shows at that moment (game
  // measurement 2026-12-15: 8 of 8 Quasar rounds on Charger, Behemoth and Impaler leg armor): checked against that layer's
  // armor and explosive resistance, in place of the armor's. The direct hit's excess still stays with the armor. Only a
  // plain round; a blast that breaks the armor itself, and the rest of a multi-hit shot, are not measured and stay as they
  // were. options.armorBlast === false keeps the old count (the legacy replay).
  let carry = null;
  const notesOf = () => [
    ...(burned > 0 ? [L(`점화 기준치 ${options.ignition.value}에 닿아 불이 붙고, 발 사이 화상이 본체 체력을 ${Math.round(burned)}만큼 더 깎았습니다.`, `It caught fire at the ignition threshold of ${options.ignition.value}; burning between shots took ${Math.round(burned)} more off main health.`)] : []),
    ...(spreadMain > 0 ? [L(`폭발이 같은 부위 ${spread}개에 함께 맞는다고 가정했습니다. 다른 ${spread - 1}개가 받은 폭발로 본체 체력이 ${Math.round(spreadMain)}만큼 더 깎였습니다.`, `Assumes the blast catches ${spread} pieces of this part at once; the blast on the other ${spread - 1} took ${Math.round(spreadMain)} more off main health.`)] : []),
  ];
  const fireNotes = () => notesOf().length ? { notes: notesOf() } : {};

  while (part) {
    const hits = events.map(event => ({ ...event, damage: hitDamage(event.attack, part, main, { ...options, directHit: event.directHit ?? options.directHit }) }));
    const total = Object.fromEntries(['direct', 'explosion', 'mainExplosion'].map(key =>
      [key, sumKnown(hits.map(event => known(event.damage[key]) ? event.damage[key] * event.times : null))]));
    const stage = { part, hits: 0, damage: total, events: hits, ...(part.copies > 1 ? { copy } : {}) };
    stages.push(stage);
    if (!Object.values(total).every(known)) return { ...base, stages, reason: multi ? 'assumption-data-missing' : 'data-missing' };
    if (total.direct + total.explosion + total.mainExplosion === 0) {
      const reason = multi ? 'no-damage-assumed' : shots ? 'no-damage-after-armor' : 'no-damage';
      return { ...base, stages, hits: shots || null, outcome: shots ? 'armor' : 'blocked', reason };
    }

    let partLeft = part.mainOnly ? Infinity : partPool(part);
    let capLeft = transferCap(part);
    // keptOn: the part broke but stays (staysWhenBroken), and the shots go on into the same spot.
    let keptOn = false;
    let advanced = false;
    if (carry) {
      const { explosion, mainExplosion, blasts } = carry;
      carry = null;
      stage.carried = explosion + mainExplosion;
      const passed = passOn(splitTransfer ? blasts.map(blast => blast.toPart) : [explosion], part.toMain, part.overflowCap, capLeft, options.legacyTransfer);
      capLeft = passed.left;
      mainLeft -= passed.transfer + mainExplosion + (explosion > 0 && partLeft <= explosion ? part.destroyMainDamage || 0 : 0);
      partLeft -= explosion;
      const done = { ...base, stages, hits: shots, ...fireNotes() };
      if (partLeft <= 0 && part.effect === 'kill') return { ...done, outcome: 'kill', via: 'part' };
      if (partLeft <= -(part.constitution || Infinity) && part.effect === 'bleed') return { ...done, outcome: 'kill', via: 'part' };
      if (mainLeft <= 0) return { ...done, outcome: main.constitution && mainLeft > -main.constitution ? 'bleed' : 'kill', via: 'main' };
      if (partLeft <= 0) {
        if (!part.next) return { ...done, outcome: part.effect, via: 'part' };
        part = part.next;
        continue;
      }
    }
    for (let shot = 0; shot < MAX_HITS && !advanced; shot++) {
      if (lit && burnGap > 0) {
        mainLeft -= burnGap; burned += burnGap;
        if (mainLeft <= 0) return { ...base, stages, hits: shots, outcome: main.constitution && mainLeft > -main.constitution ? 'bleed' : 'kill', via: 'main', ...fireNotes() };
      }
      shots++; stage.hits++;
      if (fire && !lit) { build += fire.status * perShot; lit = build >= options.ignition.value; }
      let applied = 0;
      eventsInShot: for (const event of hits) for (let i = 0; i < event.times; i++) {
        applied++;
        const { direct, blasts } = event.damage;
        const opens = part.next && !multi && !target.isolated && options.armorBlast !== false && direct > 0 && blasts.length > 0 && partLeft <= direct && copy >= (part.copies || 1);
        const { explosion, mainExplosion } = opens ? { explosion: 0, mainExplosion: 0 } : event.damage;
        const partDamage = direct + explosion;
        const passed = passOn(opens ? [direct] : splitTransfer ? [direct, ...blasts.map(blast => blast.toPart)] : [partDamage], part.toMain, part.overflowCap, capLeft, options.legacyTransfer);
        const transfer = passed.transfer;
        capLeft = passed.left;
        mainLeft -= transfer + mainExplosion;
        // A sticky thermite charge burns on into main health once per shot (attack.mainDot; data audit 2026-11-27).
        if (attack.mainDot && applied === perShot && !target.isolated) mainLeft -= attack.mainDot.total;
        for (const piece of others) {
          if (piece.left <= 0 || !explosion) continue;
          const pass = passOn(splitTransfer ? blasts.map(blast => blast.toPart || 0) : [explosion], part.toMain, part.overflowCap, piece.cap, options.legacyTransfer);
          const passed = pass.transfer;
          piece.cap = pass.left;
          piece.left -= explosion;
          mainLeft -= passed; spreadMain += passed;
        }
        // Once, on the hit that destroys it (the rest of a shot that broke it hits the same spot, below).
        if (partLeft > 0 && partLeft - partDamage <= 0) mainLeft -= part.destroyMainDamage || 0;
        partLeft -= partDamage;

        const done = { ...base, stages, hits: shots, ...fireNotes() };
        // A fatal part kills outright, skipping the main bleed-out pool.
        if (partLeft <= 0 && part.effect === 'kill' && copy >= (part.copies || 1)) return { ...done, outcome: 'kill', via: 'part' };
        if (partLeft <= -(part.constitution || Infinity) && part.effect === 'bleed' && copy >= (part.copies || 1)) return { ...done, outcome: 'kill', via: 'part' };
        // An isolated part never assumes a fresh main pool.
        if (!target.isolated && mainLeft <= 0) {
          return { ...done, outcome: main.constitution && mainLeft > -main.constitution ? 'bleed' : 'kill', via: 'main', ...(keptOn && { keptOn: true }) };
        }
        if (partLeft <= 0) {
          if (copy < (part.copies || 1)) { copy++; advanced = true; break eventsInShot; }
          copy = 1;
          // A part that stays where it is once broken and lets excess damage overflow (the Harvester's eye) keeps passing
          // the damage of shots into the same spot to main (user decision 2026-11-30, as hd2-armor-inspector counts it).
          if (!part.next && part.staysWhenBroken && part.effect === 'break' && part.overflowCap === false && part.toMain > 0 && !target.isolated) { keptOn = true; continue; }
          // The rounds of one shot land together (user's in-game finding 2026-12-13: one VG-70 Variable 'Total' through the
          // Harvester's eye kills it): the rest of the shot that broke the part still hit it and pass their damage on, as
          // the breaking round does. Only modes marked pelletsTogether (the Variable's volley and Total, user decision
          // 2026-12-13), until other weapons are confirmed.
          if (!part.next && applied < perShot && attack.pelletsTogether && part.effect === 'break' && part.toMain > 0 && !target.isolated) continue;
          if (!part.next) return { ...done, outcome: part.effect, via: 'part' };
          // Leftover arcs/bomblets of the same shot hitting the exposed layer is unverified.
          if (applied < perShot) return { ...base, stages, reason: 'leftover-events' };
          part = part.next;
          if (opens) {
            const inner = hitDamage(event.attack, part, main, { ...options, directHit: false });
            if (![inner.explosion, inner.mainExplosion].every(known)) return { ...base, stages, reason: 'data-missing' };
            if (inner.explosion + inner.mainExplosion > 0) carry = inner;
          }
          advanced = true;
          break;
        }
      }
    }
    if (!advanced) return { ...base, stages, reason: 'too-many-hits' };
  }
  return base;
}

// A beam burst is a damage budget, not an instant hit: it stops when the part
// breaks or main health runs out. A beam held on the same spot keeps burning
// once the armor there breaks, so the rest of the budget reaches the exposed
// layer. Budgets are counted in bursts (fractions of one shot) per layer.
function solveBeam(enemy, target, attack, options) {
  const base = pending(target);
  const main = target.main || enemy.main;
  const { beam } = attack;
  const bleedOrKill = main.constitution ? 'bleed' : 'kill';
  const stages = [];
  let mainLeft = main.hp;
  let spent = 0;
  let part = target;
  let copy = 1;
  // keptOn: a broken part that stays (staysWhenBroken); the beam goes on into the same spot (user request 2026-11-30).
  let keptOn = false;
  while (part) {
    const damage = hitDamage(attack, part, main, options);
    const stage = { part, hits: 0, damage, events: [{ name: null, attack, times: 1, damage }], ...(part.copies > 1 ? { copy } : {}) };
    stages.push(stage);
    if (![damage.direct, damage.explosion, damage.mainExplosion, beam.duration, beam.standardPerSecond, beam.durablePerSecond, part.hp, part.toMain, main.hp].every(known)
      || beam.duration === 0 || part.hp === 0 || main.hp === 0 || damage.explosion !== 0 || damage.mainExplosion !== 0) {
      return { ...base, stages, reason: 'beam-data-missing' };
    }
    if (damage.direct === 0) {
      return part === target ? { ...base, stages, outcome: 'blocked', reason: 'beam-blocked' }
        : { ...base, stages, hits: Math.ceil(spent - EPSILON), outcome: 'armor', reason: 'no-damage-after-armor' };
    }
    const partBursts = part.mainOnly || keptOn ? Infinity : partPool(part) / damage.direct;
    const transferPerBurst = damage.direct * part.toMain / 100;
    const cap = part.overflowCap ? transferCap(part) : Infinity;
    const mainBursts = !target.isolated && transferPerBurst > 0 && mainLeft <= cap ? mainLeft / transferPerBurst : Infinity;
    const bursts = Math.min(partBursts, mainBursts);
    const before = spent;
    spent += bursts;
    const hits = Math.ceil(spent - EPSILON);
    if (hits < 1 || hits > MAX_HITS) return { ...base, stages, reason: 'too-many-hits' };
    // A layer's count is the shots that start on it; a shot that breaks the
    // armor carries on into the next layer.
    Object.assign(stage, { hits: hits - Math.ceil(before - EPSILON), contactSeconds: bursts * beam.duration, partTotal: damage.direct * bursts, mainTotal: Math.min(transferPerBurst * bursts, cap) });
    const done = { ...base, stages, hits, ...(keptOn && { keptOn: true }) };
    if (partBursts <= mainBursts && part.effect === 'kill' && copy >= (part.copies || 1)) return { ...done, outcome: 'kill', via: 'part' };
    if (partBursts <= mainBursts && mainLeft - stage.mainTotal - (part.destroyMainDamage || 0) <= 0) return { ...done, outcome: bleedOrKill, via: 'main' };
    if (mainBursts <= partBursts) return { ...done, outcome: bleedOrKill, via: 'main' };
    if (copy < (part.copies || 1)) {
      mainLeft -= stage.mainTotal + (part.destroyMainDamage || 0);
      spent = hits; copy++; continue;
    }
    copy = 1;
    if (!part.next && part.staysWhenBroken && part.effect === 'break' && part.overflowCap === false && part.toMain > 0 && !target.isolated) { mainLeft -= stage.mainTotal + (part.destroyMainDamage || 0); keptOn = true; continue; }
    if (!part.next) return { ...done, outcome: part.effect, via: 'part' };
    mainLeft -= stage.mainTotal + (part.destroyMainDamage || 0);
    part = part.next;
  }
  return base;
}

// A held laser beam or flame stream (user request 2026-11-26) is counted in seconds on the same spot, not in
// shots. Its own damage per second works like a beam's: the part first, its share on to main health. Fire
// damage (a flame stream, and burning) is scaled by the enemy's wiki fire multiplier (options.fireMult).
// Burning starts once the stream's fire status build-up (`ignite` per second, datamine) reaches the enemy's
// ignition threshold (options.ignition, data/enemy-ignition.js; user decision 2026-11-26), and then adds its
// damage per second to main health only (wiki SG-451 Cookout: 'burning damage is inflicted to the main body of
// the target'), through the main armor at its AP. The build-up is assumed not to fade while the stream is held.
// A beam on an enemy with no fire multiplier leaves burning out; a flame stream there is not counted.
// A beam that warms up before it fires (stream.warmUp, user request 2026-11-27) adds that time in front: `seconds`
// and `hits` include it, `fireSeconds` (heat sinks, fuel) does not.
const STREAM_STEP = 10; // results in tenths of a second, rounded up
const streamSeconds = seconds => Math.max(1, Math.ceil(seconds * STREAM_STEP - EPSILON)) / STREAM_STEP;
const MAX_STREAM_SECONDS = 600;
export const BURN_LEFT_OUT = L('이 적은 화염 피해 배율이 확인되지 않아 화상 피해는 빼고 계산했습니다.', 'This enemy\'s fire damage multiplier is unverified, so burning is left out.');
const NO_IGNITION = L('점화 기준치가 주어지지 않아 화상 피해는 빼고 계산했습니다.', 'No ignition threshold was given, so burning is left out.');
const OVER_BEFORE_BURN = L('그 전에 끝나므로 화상 피해는 들어가지 않습니다.', 'It is over before that, so no burning damage is added.');
const armorStopsBurn = (armor, ap) => L(`본체 장갑이 ${armor}라 화상(관통 ${ap})은 본체에 들어가지 않습니다.`, `Main armor ${armor} stops burning (AP ${ap}), so it adds no damage.`);
const tenths = value => Math.round(value * 10) / 10;
// A flamethrower's pilot light (stream.fire) is counted from the first ignition: it stays lit about 10 s after the last
// shot (datamine lighter_time_to_shutoff; user request 2026-11-27).
const warmNote = (warm, flame) => flame
  ? L(`첫 점화 기준으로 점화 ${tenths(warm)}초를 더했습니다. 점화기는 마지막으로 쏜 뒤 약 10초 동안 켜져 있어 그동안은 바로 쏠 수 있습니다.`, `Counts the first ignition: ${tenths(warm)} s for the pilot light. It stays lit about 10 s after the last shot, and fires at once until then.`)
  : L(`발사 전 예열 ${tenths(warm)}초를 더했습니다.`, `Includes the ${tenths(warm)} s warm-up before firing.`);
function ignitionNote(ignition, ignite, after) {
  // A flame stream lights within a tenth of a second; say so rather than 'about 0 s'.
  const soon = after < 0.1;
  const when = soon ? L('불이 0.1초 이내에 붙습니다', 'Burning starts within 0.1 s') : L(`불이 붙기까지 약 ${tenths(after)}초입니다`, `Burning starts after about ${tenths(after)} s`);
  return ignition.estimated
    ? L(`${when}. 점화 기준치는 ${ignition.value}이고, 무기는 초당 ${ignite}씩 쌓습니다.`,
      `${when}. The ignition threshold is ${ignition.value}; the weapon builds up ${ignite} per second.`)
    : L(`${when}. 점화 기준치 ${ignition.value}에 무기가 초당 ${ignite}씩 쌓습니다.`,
      `${when}: an ignition threshold of ${ignition.value}, built up at ${ignite} per second.`);
}

// Seconds until main health loses `need`: the part passes `rate` per second up to `cap` in all, and burning
// takes `burn` per second from `burnStart` seconds on.
function drainSeconds(need, rate, cap, burn, burnStart) {
  if (need <= EPSILON) return 0;
  const capAt = rate > 0 ? cap / rate : Infinity;
  const loss = s => Math.min(rate * s, cap) + burn * Math.max(0, s - burnStart);
  const points = [0, burnStart, capAt].filter(Number.isFinite).sort((a, b) => a - b);
  for (let i = 0; i < points.length; i++) {
    const from = points[i], to = points[i + 1] ?? Infinity;
    const slope = (from < capAt ? rate : 0) + (from >= burnStart ? burn : 0);
    const left = need - loss(from);
    if (left <= EPSILON) return from;
    if (slope > 0 && from + left / slope <= to + EPSILON) return from + left / slope;
  }
  return Infinity;
}

function solveStream(enemy, target, attack, options) {
  const base = pending(target);
  const main = target.main || enemy.main;
  const { stream } = attack;
  if (stream.gas) return solveGas(base, target, main, stream, attack, options);
  const fire = options.fireMult;
  if (stream.fire && !known(fire)) return { ...base, reason: 'fire-mult-missing' };
  const own = stream.fire ? { ...attack, standard: attack.standard * fire, durable: attack.durable * fire } : attack;
  const ignition = options.ignition;
  const after = stream.burn && known(ignition?.value) && stream.ignite > 0 ? ignition.value / stream.ignite : null;
  const burnKnown = after != null && known(fire) && known(main.armor);
  const burn = burnKnown && !target.isolated ? stream.burn.perSecond * fire * armorFactor(stream.burn.ap, main.armor) : 0;
  const armorStops = burnKnown && !target.isolated && burn === 0;
  const notes = !stream.burn ? [] : !known(fire) ? [BURN_LEFT_OUT] : after == null ? [NO_IGNITION]
    : armorStops ? [armorStopsBurn(main.armor, stream.burn.ap)] : burn > 0 && !stream.burnOnly ? [ignitionNote(ignition, stream.ignite, after)] : [];
  const bleedOrKill = main.constitution ? 'bleed' : 'kill';
  const warm = stream.warmUp || 0;
  if (warm) notes.push(warmNote(warm, stream.fire));
  if (stream.burnOnly) return solveBurn(base, target, main, stream, ignition, burn, armorStops, notes, bleedOrKill, options, own);
  const stages = [];
  let mainLeft = main.hp;
  let time = 0;
  let part = target;
  let copy = 1;
  // keptOn: a beam (not a flame) on a broken part that stays goes on into the same spot (user request 2026-11-30).
  let keptOn = false;
  while (part) {
    const damage = hitDamage(own, part, main, options);
    const stage = { part, hits: 0, damage, events: [{ name: null, attack, times: 1, damage }], ...(part.copies > 1 ? { copy } : {}) };
    stages.push(stage);
    if (![damage.direct, part.hp, part.toMain, main.hp].every(known) || part.hp === 0 || main.hp === 0) {
      return { ...base, stages, notes, reason: 'beam-data-missing' };
    }
    if (damage.direct === 0) {
      return part === target ? { ...base, stages, notes, outcome: 'blocked', reason: 'stream-blocked' }
        : { ...base, stages, notes, hits: streamSeconds(warm + time), outcome: 'armor', reason: 'no-damage-after-armor' };
    }
    const partTime = part.mainOnly || keptOn ? Infinity : partPool(part) / damage.direct;
    const transfer = target.isolated ? 0 : damage.direct * part.toMain / 100;
    const cap = part.overflowCap ? transferCap(part) : Infinity;
    const mainTime = target.isolated ? Infinity : drainSeconds(mainLeft, transfer, cap, burn, burn > 0 ? Math.max(0, after - time) : Infinity);
    const span = Math.min(partTime, mainTime);
    if (!Number.isFinite(span) || time + span > MAX_STREAM_SECONDS) return { ...base, stages, notes, reason: 'too-many-hits' };
    const transferred = Math.min(transfer * span, cap);
    const burned = burn > 0 ? burn * Math.max(0, time + span - Math.max(time, after)) : 0;
    time += span;
    Object.assign(stage, { hits: streamSeconds(span), contactSeconds: span, partTotal: damage.direct * span, mainTotal: transferred, burnTotal: burned });
    // Over before the fire catches: say no burning was added.
    const done = { ...base, stages, notes: burn > 0 && time < after ? [...notes, OVER_BEFORE_BURN] : notes, hits: streamSeconds(warm + time), seconds: warm + time, fireSeconds: time, ignitedAt: burn > 0 ? warm + after : null, ...(keptOn && { keptOn: true }) };
    if (partTime <= mainTime && part.effect === 'kill' && copy >= (part.copies || 1)) return { ...done, outcome: 'kill', via: 'part' };
    if (partTime <= mainTime && mainLeft - transferred - burned - (part.destroyMainDamage || 0) <= EPSILON) return { ...done, outcome: bleedOrKill, via: 'main' };
    if (mainTime < partTime) return { ...done, outcome: bleedOrKill, via: 'main' };
    mainLeft -= transferred + burned + (part.destroyMainDamage || 0);
    if (copy < (part.copies || 1)) { copy++; continue; }
    copy = 1;
    if (!part.next && !stream.fire && part.staysWhenBroken && part.effect === 'break' && part.overflowCap === false && part.toMain > 0 && !target.isolated) { keptOn = true; continue; }
    if (!part.next) return { ...done, outcome: part.effect, via: 'part' };
    part = part.next;
  }
  return base;
}

// A fire pool (G-8 Immolation; user request 2026-11-27): only burning, to main health. One blast's Fire status
// (`ignite`, given all at once) lights the enemy if it reaches the ignition threshold; a kill that takes longer than
// the pool lasts is said in a note (one grenade is not enough).
const poolShort = (pool, name = '불 웅덩이') => L(`${name}(${pool}초)보다 오래 걸려 수류탄 하나로는 모자랍니다.`, `It takes longer than the fire lasts (${pool} s), so one grenade is not enough.`);
// What one grenade's blast takes from main health on this part: its transfer and any blast on main (stream.blast).
// The blast and the bomblets that land (stream.bomblets.count, a fixed share; the Expendable Napalm) hit the part one
// after another, as solveImpacts counts shots: each passes its share to main, and once the part breaks the rest stop
// (what reaches the layer under it is unknown). A broken fatal part, or main health gone, ends it there.
function blastPhase(stream, target, main, options) {
  if (!stream.blast || target.isolated) return { loss: 0 };
  const hits = [stream.blast, ...Array(stream.bomblets?.count ?? 0).fill(stream.bomblets?.attack)];
  let partLeft = target.mainOnly ? Infinity : partPool(target), capLeft = transferCap(target), loss = 0;
  for (const attack of hits) {
    const d = hitDamage(attack, target, main, options);
    if (![d.direct, d.explosion, d.mainExplosion].every(known)) return { loss };
    const passed = passOn([d.direct + d.explosion], target.toMain ?? 100, target.overflowCap, capLeft, options.legacyTransfer);
    const transfer = passed.transfer;
    capLeft = passed.left;
    loss += transfer + d.mainExplosion;
    partLeft -= d.direct + d.explosion;
    if (loss >= main.hp) return { loss: main.hp, outcome: main.constitution && loss < main.hp + main.constitution ? 'bleed' : 'kill', via: 'main' };
    if (partLeft <= 0) {
      loss += target.destroyMainDamage || 0;
      return FATAL.includes(target.effect) && !target.next ? { loss, outcome: target.effect, via: 'part' } : { loss };
    }
  }
  return { loss };
}
function solveBurn(base, target, main, stream, ignition, burn, armorStops, notes, bleedOrKill, options, own) {
  // A blast that kills on its own (one grenade, before any burning) says so instead of a time (user request 2026-11-27).
  const phase = blastPhase(stream, target, main, options);
  if (phase.outcome && !stream.blastAt) {
    const stage = { part: target, hits: 0, damage: hitDamage(stream.blast, target, main, options), events: [], contactSeconds: 0, partTotal: 0, mainTotal: phase.loss, burnTotal: 0 };
    return { ...base, stages: [stage], notes: [L('폭발 한 번으로 처치됩니다.', 'The blast alone kills it.')], hits: 0, seconds: 0, blastKill: true, outcome: phase.outcome, via: phase.via };
  }
  if (target.isolated) return { ...base, notes, outcome: 'blocked', reason: 'stream-blocked' };
  if (!known(options.fireMult)) return { ...base, notes, reason: 'fire-mult-missing' };
  if (!known(ignition?.value) || !known(main.hp) || !known(main.armor)) return { ...base, notes, reason: 'beam-data-missing' };
  if (stream.ignite < ignition.value) return { ...base, notes: [L(`폭발이 쌓는 점화 수치(${stream.ignite})가 이 적의 점화 기준치(${ignition.value})에 못 미쳐 불이 붙지 않습니다.`, `The blast's fire build-up of ${stream.ignite} is below this enemy's ignition threshold of ${ignition.value}, so it does not catch fire.`)], outcome: 'blocked', reason: 'stream-blocked' };
  if (armorStops || burn <= 0) return { ...base, notes, outcome: 'blocked', reason: 'stream-blocked' };
  // The blast takes its share off main health first; the Pyrotech's comes after its sparks (stream.blastAt).
  const blastLoss = Math.min(main.hp, phase.loss), at = stream.blastAt || 0;
  const seconds = at && main.hp / burn <= at ? main.hp / burn : at && main.hp - burn * at - blastLoss <= 0 ? at : Math.max(0, main.hp - blastLoss) / burn;
  if (seconds > MAX_STREAM_SECONDS) return { ...base, notes, reason: 'too-many-hits' };
  const blastNote = blastLoss > 0 ? [L(`폭발이 본체 체력을 먼저 ${Math.round(blastLoss)}만큼 깎습니다.`, `The blast takes ${Math.round(blastLoss)} off main health first.`)] : [];
  const lit = ignition.estimated
    ? L(`폭발이 점화 수치를 한 번에 ${stream.ignite}만큼 쌓아 바로 불이 붙습니다. 점화 기준치는 ${ignition.value}입니다.`, `The blast builds up ${stream.ignite} at once, so it catches fire at once. The ignition threshold is ${ignition.value}.`)
    : L(`폭발이 점화 수치를 한 번에 ${stream.ignite}만큼 쌓아 점화 기준치(${ignition.value})를 넘기므로 바로 불이 붙습니다.`, `The blast builds up ${stream.ignite} at once, past the threshold of ${ignition.value}, so it catches fire at once.`);
  const damage = hitDamage(own, target, main, options);
  const stage = { part: target, hits: streamSeconds(seconds), damage, events: [], contactSeconds: seconds, partTotal: 0, mainTotal: blastLoss, burnTotal: main.hp - blastLoss };
  const bombletNote = stream.bomblets ? [L(`자탄 ${stream.bomblets.of}개 중 ${stream.bomblets.count}개(20%)가 맞는다고 보았습니다.`, `${stream.bomblets.count} of the ${stream.bomblets.of} bomblets (20%) are assumed to hit.`)] : [];
  const poolNote = stream.pool == null ? [L('불길이 얼마나 남는지는 자료가 없어 계산 시간 동안 남는다고 보았습니다.', 'How long the fire lasts is unknown; it is assumed to last as long as needed.')]
    : seconds > stream.pool ? [poolShort(stream.pool, stream.poolName)] : [];
  return { ...base, stages: [stage], notes: [lit, ...blastNote, ...bombletNote, ...poolNote], hits: streamSeconds(seconds), seconds, ignitedAt: 0, outcome: bleedOrKill, via: 'main' };
}

// A gas cloud (G-4 Gas; user request 2026-11-27): its blast poisons at once and gas takes `burn.perSecond` from main
// health through the main armor at its AP, whatever the part. No fire multiplier or ignition threshold applies; any
// enemy resistance to gas is not known and left out. Past the cloud's time one grenade is not enough (a note).
const cloudShort = pool => L(`가스 구름(${pool}초)보다 오래 걸려 수류탄 하나로는 모자랍니다.`, `It takes longer than the gas cloud lasts (${pool} s), so one grenade is not enough.`);
function solveGas(base, target, main, stream, attack, options) {
  if (target.isolated) return { ...base, outcome: 'blocked', reason: 'stream-blocked' };
  if (!known(main.hp) || !known(main.armor)) return { ...base, reason: 'beam-data-missing' };
  const rate = stream.burn.perSecond * armorFactor(stream.burn.ap, main.armor);
  if (rate <= 0) return { ...base, notes: [L(`본체 장갑이 ${main.armor}라 가스(관통 ${stream.burn.ap})가 본체에 들어가지 않습니다.`, `Main armor ${main.armor} stops the gas (AP ${stream.burn.ap}).`)], outcome: 'blocked', reason: 'stream-blocked' };
  const seconds = main.hp / rate;
  if (seconds > MAX_STREAM_SECONDS) return { ...base, reason: 'too-many-hits' };
  const damage = hitDamage({ ...attack, standard: 0, durable: 0 }, target, main, options);
  const stage = { part: target, hits: streamSeconds(seconds), damage, events: [], contactSeconds: seconds, partTotal: 0, mainTotal: 0, burnTotal: main.hp };
  const bleedOrKill = main.constitution ? 'bleed' : 'kill';
  return { ...base, stages: [stage], notes: seconds > stream.pool ? [cloudShort(stream.pool)] : [], hits: streamSeconds(seconds), seconds, outcome: bleedOrKill, via: 'main' };
}

// --- Matchups ------------------------------------------------------------------

export const FATAL = ['kill', 'bleed', 'down'];
// An attack's blasts as a key (durable damage, AP, inner and outer radius of each), for the position piece counts.
export const blastSignature = attack => explosionsOf(attack).filter(b => b.radius > 0 && b.durable > 0).map(b => [b.durable, b.ap, b.innerRadius ?? 0, b.radius].join('/')).join('|');
// Pieces of a part one blast catches by the game's part shapes; 1 where the shapes or the attack are not in the table.
// The shooting distances the matchup offers (ui/views/enemy.js); blast routes are counted ahead for each.
export const ROUTE_DISTANCES = [0, 25, 50, 100, 150, 200];
// The round with its direct damage after `distance` metres of flight, as directDamage scales it (user request
// 2026-11-30: a blast route's direct hit falls off with range like a part route's).
export const atDistance = (attack, distance) => {
  if (!(distance > 0) || !fallsWithRange(attack) || !(attack.standard > 0 || attack.durable > 0)) return attack;
  const range = falloffAt(ballisticsOf(attack), distance);
  return { ...attack, standard: floor(attack.standard * range), durable: floor(attack.durable * range) };
};
// A blast route also counts the round's direct hit (user request 2026-11-30), so its key adds the direct damage.
export const routeSignature = attack => `${attack.standard || 0}/${attack.durable || 0}/${attack.ap || 0}${attack.extraDirect ? `+${attack.extraDirect.standard}/${attack.extraDirect.durable}/${attack.extraDirect.ap}` : ''}#${blastSignature(attack)}`;
const positionPieces = (enemy, part, attack) => blastData.pieces[enemy.id]?.[blastSignature(attack)]?.[part.id] ?? 1;
export const isFatal = row => !row.conditional && FATAL.includes(row.outcome) && row.hits != null;
const byFewestHits = (a, b) => a.hits - b.hits || Number(a.outcome !== 'kill') - Number(b.outcome !== 'kill');

/** Every part route of an enemy, plus the quickest unconditional fatal route. */
// A blast also hits the parts around the one aimed at (user request 2026-11-30: a Fleshmob counted one part per
// grenade took 13). Where the game's part shapes give it (data/blast-pieces.js blastKills, built from the blast
// placement simulation: shots aimed at each piece of the part, the lower middle over the pieces), a part's route is
// the count of blasts in that spot when that is fewer, or when the part alone has no kill. Only for one blast per shot
// with no hit assumption (pellets, bomblets), the shield down, and not in options.blastRoutes === false (the legacy
// replay). The round's direct hit on the part it touches is counted first, then the blast.
const HOW = { k: 'kill', b: 'bleed', d: 'down' };
function withBlastRoute(enemy, part, attack, options, row) {
  if (!attack || options.blastRoutes === false || attack.hitCondition || enemy.shield && !options.shieldCleared) return row;
  if (explosionsOf(attack).filter(b => b.radius > 0 && b.durable > 0).length !== 1) return row;
  // At the chosen distance; between two of the distances counted ahead, the farther one's count (less direct damage),
  // so the count by metre does not jump at the counted distances (2026-12-22). Never fewer than
  // at point blank: with less direct damage a piece can last a round longer and pass more on, which would make a
  // longer shot look quicker (user principle 2026-11-30: not the best case everywhere).
  const ahead = ROUTE_DISTANCES.find(d => d >= (options.distance || 0)) ?? options.distance;
  const kills = blastData.kills[enemy.id], code = kills?.[routeSignature(atDistance(attack, ahead))]?.[part.id];
  if (!code) return row;
  const near = kills[routeSignature(attack)]?.[part.id];
  const hits = Math.max(parseInt(code, 10), near ? parseInt(near, 10) : 0), outcome = HOW[code.at(-1)];
  if (FATAL.includes(row.outcome) && !row.conditional && row.hits <= hits) return row;
  return { ...row, outcome, hits, via: 'blast', blastRoute: true, conditional: Boolean(part.prerequisite), reason: undefined, lowerBound: false };
}
// A part is never counted better at a distance than at 0 m (user decision 2026-12-22, as the blast routes above): with
// less shot damage a part can last a round longer and pass more on, so the math would give fewer rounds, or a kill
// where point blank only breaks the part. Such a part keeps its 0 m result, with a note.
const NEAR_NOTE = L('0m 기준 결과입니다. 탄 피해가 줄어드는 거리에서 계산상 더 유리해지는 부위는 0m보다 유리하게 세지 않습니다.', 'The result at 0 m. Where falling shot damage would make a part look better at range, it is never counted better than at 0 m.');
const counted = row => FATAL.includes(row.outcome) && row.hits != null;
export const anyFalls = attack => fallsWithRange(attack) || (attack.events || []).some(event => event.attack && fallsWithRange(event.attack));
export function solveMatchup(enemy, attack, options = {}) {
  const solve = given => enemy.parts.map(part => withBlastRoute(enemy, part, attack, given, solveRoute(enemy, part, attack, given)));
  let rows = solve(options);
  if (options.distance > 0 && attack && anyFalls(attack)) {
    const near = solve({ ...options, distance: 0 });
    rows = rows.map((row, i) => (counted(row) && (!counted(near[i]) || row.hits < near[i].hits) ? { ...near[i], nearRow: true, notes: [...(near[i].notes || []), NEAR_NOTE] } : row));
  }
  const best = rows.filter(row => !row.conditional && FATAL.includes(row.outcome)).sort(byFewestHits)[0] || null;
  return { rows, best };
}
export const sortRoutes = rows => [...rows].sort(byFewestHits);

// The Spear only locks onto listed large targets. Newer entries carry the flag.
const SPEAR_TARGETS = new Set(['charger', 'behemoth', 'bile-titan', 'hulk', 'harvester', 'brood-commander', 'stalker', 'impaler', 'scout-strider', 'reinforced-strider', 'gunship', 'annihilator-tank']);
export const NO_LOCK = L('이 적은 해당 유도 무기의 확인된 락온 대상이 아닙니다.', 'This enemy is not a verified lock-on target for this guided weapon.');
// The W.A.S.P. (mode.lockFrom 'medium') locks onto medium enemies and larger, by the wiki's size classes
// (core/enemy-size.js); an enemy with no size class is counted (user decision 2026-12-22: every lock-on weapon).
export const spearCannotLock = (enemy, attack) => (attack?.delivery === 'guided'
  ? !(typeof enemy.spearLock === 'boolean' ? enemy.spearLock : SPEAR_TARGETS.has(enemy.id))
  : attack?.lockFrom === 'medium' && enemySize(enemy) === 'small');

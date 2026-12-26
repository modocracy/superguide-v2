// Shared by stat cards and the combat engine. No catalog or matchup data required.
export const known = value => Number.isFinite(value) && value >= 0;

// The strongest of several attacks ({ demo, stun, push }): highest demolition, then stagger, then push.
const forceRank = part => [part.demo ?? -1, part.stun ?? -1, part.push ?? -1];
export function strongest(list) {
  const beats = (a, b) => { const x = forceRank(a), y = forceRank(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
  return list.reduce((best, part) => !best || beats(part, best) ? part : best, null);
}

// Blast falloff curves from helldiversotl.com/research/explosion-falloff (game code 7.1.0, the standard
// curve also measured live; the wiki says linear): x = 0 at the inner radius, 1 at the outer radius.
// Standard blasts lose strength fast (1 - sqrt x); wide blasts (the Eagle 500kg's main blast, the Hellbombs and the
// SEAF mini-nuke, as the wiki Damage page names the 500kg and the Hellbomb family) keep most of it (1 - x^2). Demolition force falls off by the same factor.
// Combat profiles hold no wide blast (the 500kg is a stratagem), so blastAt uses the standard curve.
export const WIDE_BLASTS = new Set(['eagle-500kg', 'seaf-artillery/mini-nuke', 'hellbomb', 'portable-hellbomb']);
export const blastFalloff = (x, wide = false) => (x <= 0 ? 1 : x >= 1 ? 0 : wide ? 1 - x * x : 1 - Math.sqrt(x));

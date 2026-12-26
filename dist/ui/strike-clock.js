// A comparison shares one time range from landing to the final impact.
// Only the stratagem view needs the full strike simulator and its data.
export function syncStrikeSims(sims, restart = false) {
  if (restart) for (const sim of sims) { sim.seed++; sim.select(); }
  const end = Math.max(...sims.map(sim => sim.ownEnd));
  for (const sim of sims) { sim.tS = 0; sim.tEnd = end; sim.range.min = 0; sim.range.max = end; sim.setTime(restart ? 0 : end); }
  return end;
}

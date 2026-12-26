// A plan is independent of the catalogue's switch for applying module effects.
// The stable section ID keeps shared plans readable across section reorderings.
import { shipModuleSections, shipModuleTotal } from '../data/ship-module-upgrades.js';

export function readModulePlan(text = '') {
  const ranges = new Map();
  for (const part of String(text).split(',')) {
    const match = /^([a-z0-9-]+):(\d+)-(\d+)$/.exec(part);
    if (match) ranges.set(match[1], [Number(match[2]), Number(match[3])]);
  }
  return shipModuleSections.map(section => {
    const [from, to] = ranges.get(section.id) ?? [];
    return from <= to && to <= section.modules.length
      ? { section, from, to } : { section, from: 0, to: 0 };
  });
}

export function writeModulePlan(plan) {
  return plan.filter(row => row.to).map(({ section, from, to }) => `${section.id}:${from}-${to}`).join(',');
}

export function moduleCosts(modules) {
  return Object.fromEntries(Object.keys(shipModuleTotal).map(key => {
    const known = modules.every(item => Number.isFinite(item.cost?.[key]));
    return [key, known ? modules.reduce((sum, item) => sum + item.cost[key], 0) : null];
  }));
}

export function planTotal(plan) {
  // Tiers are consecutive from 1. Already unlocked tiers are not purchased again.
  const needed = plan.flatMap(({ section, from, to }) => section.modules.slice(from, to));
  return { count: needed.length, cost: moduleCosts(needed) };
}

import { seeded } from '../190/helpers.ts';
import { between, greedyTotal, leastTotal, pathOf, type Path, type Unit } from './reference.ts';
import type { P2, Rules } from './rules.ts';

export const SEED = 6007;
const spread = (random: () => number, size: number): number => (random() - 0.5) * size;
export const ballsOn = (r: Rules, count: number): P2[] => {
  const random = seeded(SEED);
  return Array.from({ length: count }, () => [spread(random, r.pitch[0]), spread(random, r.pitch[1])]);
};
const unitsOn = (r: Rules, random: () => number): Unit[] =>
  Array.from({ length: 2 * r.per_side }, (_, i) => ({ x: spread(random, r.pitch[0]), y: spread(random, r.pitch[1]), facing: spread(random, 360), side: i < r.per_side ? 1 : 2, alive: true }));

export interface MarkLayout { units: Unit[]; least: number; greedy: number }
export function markLayouts(r: Rules, count: number): MarkLayout[] {
  const random = seeded(SEED + 2);
  return Array.from({ length: count }, () => {
    const units = unitsOn(r, random);
    const cost = units.slice(0, r.per_side).map((d) => units.slice(r.per_side).map((a) => between(d, a)));
    return { units, least: leastTotal(cost), greedy: greedyTotal(cost) };
  });
}

export interface PassLayout { units: Unit[]; passer: number; paths: (Path | null)[]; clearances: number[] }
export function passLayouts(r: Rules, count: number): PassLayout[] {
  const random = seeded(SEED + 3);
  const layouts: PassLayout[] = [];
  while (layouts.length < count) {
    const units = unitsOn(r, random), passer = layouts.length % (2 * r.per_side), from = units[passer]!;
    const opponents = units.filter((u) => u.side !== from.side);
    const judged = units.map((u, i) => (i === passer || u.side !== from.side ? null : pathOf(r, from, u, opponents)));
    if (judged.some((p) => p?.path === 'undecided')) continue;
    layouts.push({ units, passer, paths: judged.map((p) => p?.path ?? null), clearances: judged.map((p) => p?.clearance ?? Infinity) });
  }
  return layouts;
}

import type { Bake } from '../190/helpers.ts';
import type { V3 } from './graphs.ts';
import { at, nums, offsets, piece, type Assets, type Item, type Link } from './helpers.ts';
import { followProgram, followWrites, type Move, type Unit } from './programs.ts';
import type { JsonObject } from '../190/helpers.ts';

export const FID = 'unit';
export const STRAIGHT: V3[] = [[0, 0, 0], [10, 0, 0]];
export const GOAL: V3 = [10, 0, 0];
export const RUNNER: Unit = { at: [0, 0, 0], speed: 4, arrival: 1, radius: 0.4, next: 1 };
export const STEPS = 600;

export interface FollowItem { item: Omit<Item, 'links'> }
export function followItem(name: string, module: string, route: V3[], moves: Move[] = [], probes: Unit[] = []): FollowItem {
  const writes = followWrites(probes.length);
  return { item: { program: followProgram({ name, module, route, unit: RUNNER, moves, probes }, offsets(writes)), writes } };
}
export const followPiece = (f: FollowItem, links: Link[], packs: JsonObject[] = [], carried: Assets = {}): JsonObject =>
  piece({ [FID]: { ...f.item, links } }, packs, carried);

export interface Tick { step: number; pos: V3; vel: V3; off: number; next: number }
export function ticks(b: Bake): Tick[] {
  return b.steps.map((s) => {
    const a = at(b, FID, s.step);
    const [p, v] = [nums(a['pos']), nums(a['vel'])];
    return { step: s.step, pos: [p[0]!, p[1]!, p[2]!], vel: [v[0]!, v[1]!, v[2]!], off: nums(a['off'])[0]!, next: nums(a['next'])[0]! };
  });
}
export interface Probe { vel: V3; off: number; next: number }
export function probes(b: Bake, count: number): Probe[] {
  const a = at(b, FID, b.steps[0]!.step);
  const [v, off, next] = [nums(a['probe_vel']), nums(a['probe_off']), nums(a['probe_next'])];
  return Array.from({ length: count }, (_, i) => ({ vel: [v[3 * i]!, v[3 * i + 1]!, v[3 * i + 2]!], off: off[i]!, next: next[i]! }));
}
export const dist = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const probeAt = (pos: V3, next = 1): Unit => ({ ...RUNNER, at: pos, next });

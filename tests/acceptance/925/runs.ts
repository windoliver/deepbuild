import { expect } from 'vitest';
import type { Bake, JsonObject } from '../190/helpers.ts';
import { leastCost, routeCost, type Graph, type Pair, type Usable, type V3 } from './graphs.ts';
import { at, nums, offsets, piece, type Assets, type Item, type Link } from './helpers.ts';
import { pairsProgram, pairsWrites } from './programs.ts';

export const SEARCH_BUDGET = 4000;
export const CAP = 400;
export const WAYS = 64;
export const ID = 'pairs';

export interface PairsAsk { graph: Graph; pairs: Pair[]; module: string; kinds: number; budget?: number; blocked?: number[]; funnel?: boolean }
export interface PairsItem { item: Omit<Item, 'links'>; steps: number; n: number }
export function pairsItem(a: PairsAsk): PairsItem {
  const n = a.pairs.length;
  const budget = a.budget ?? SEARCH_BUDGET;
  const funnel = a.funnel ? WAYS : 0;
  const writes = pairsWrites(n, CAP, funnel);
  const overlay = a.blocked ? Buffer.alloc(4 * a.graph.nodes.length) : null;
  for (const i of a.blocked ?? []) overlay!.writeInt32LE(1, 4 * i);
  const assets = overlay ? [a.graph.bytes, overlay] : [a.graph.bytes];
  const program = pairsProgram({
    name: `${a.graph.sha.slice(0, 8)}_${n}_${budget}_${a.blocked ? 'o' : ''}${funnel}`, module: a.module, points: a.pairs.map((p) => [p.from, p.to] as [V3, V3]),
    budget, kinds: a.kinds, cap: CAP, overlay: !!overlay, funnel, assetLengths: assets.map((b) => b.length),
  }, offsets(writes));
  const perPair = budget === 0 ? 1 : Math.ceil(a.graph.nodes.length / budget) + 1;
  return { item: { program, writes, assets }, steps: n * perPair + 1, n };
}
export const pairsPiece = (p: PairsItem, links: Link[], packs: JsonObject[] = [], carried: Assets = {}): JsonObject =>
  piece({ [ID]: { ...p.item, links } }, packs, carried);

export interface Found { count: number; cost: number; nodes: number[] }
export function foundAt(b: Bake, n: number, k?: number): Found[] {
  const last = k ?? b.steps[b.steps.length - 1]!.step;
  const a = at(b, ID, last);
  expect(nums(a['done']), `every pair's search ended by step ${last}`).toEqual([1]);
  const count = nums(a['count']), cost = nums(a['cost']), nodes = nums(a['nodes']);
  return Array.from({ length: n }, (_, i) => ({ count: count[i]!, cost: cost[i]!, nodes: count[i]! > 0 ? nodes.slice(i * CAP, i * CAP + count[i]!) : [] }));
}
export function waysAt(b: Bake, n: number): V3[][] {
  const last = b.steps[b.steps.length - 1]!.step;
  const a = at(b, ID, last);
  const wcount = nums(a['wcount']);
  return Array.from({ length: n }, (_, i) => {
    const flat = nums(a[`way_${i}`]);
    return Array.from({ length: wcount[i]! }, (_, j) => [flat[3 * j]!, flat[3 * j + 1]!, flat[3 * j + 2]!] as V3);
  });
}

export function mismatches(g: Graph, pairs: Pair[], got: Found[], use: Usable): string[] {
  const out: string[] = [];
  pairs.forEach((p, i) => {
    const want = leastCost(g, p.a, p.b, use);
    const f = got[i]!;
    if (!want) {
      if (f.count > 0) out.push(`pair ${i}: no route joins nodes ${p.a} and ${p.b}, and path found one of cost ${f.cost}`);
      return;
    }
    if (f.count <= 0) { out.push(`pair ${i}: path found no route, where the least cost is ${want.cost}`); return; }
    if (Math.abs(f.cost - want.cost) > 1e-6) out.push(`pair ${i}: path's route costs ${f.cost}, the least cost is ${want.cost}`);
    const walked = routeCost(g, f.nodes, use);
    if (f.nodes[0] !== p.a || f.nodes[f.nodes.length - 1] !== p.b || walked === null || Math.abs(walked - f.cost) > 1e-6) {
      out.push(`pair ${i}: path's node list ${JSON.stringify(f.nodes.slice(0, 12))}… isn't a route of links from node ${p.a} to node ${p.b} costing ${f.cost} (it walks ${walked})`);
    }
  });
  return out;
}

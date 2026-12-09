import { rng } from '../213/helpers.ts';
import { bakeRun } from '../183/helpers.ts';
import { SOLIDS, gridParams } from '../183/level.ts';
import { interiorOf, readGraph, type Graph } from '../925/graphs.ts';
import { FILTER, TERM, type PickAsk } from './programs.ts';
import { blocked, dist, nearAnEdge, quatZ, type Box, type V3 } from './sight.ts';

export const RING = { count: 32, radius: 8 } as const;
export const MAX_COST = 10;
export const EYE_HEIGHT = 1.6, LIFT = 1.0;
export const AWAY: V3 = [0.37, 0, 11.2];
export const POSITIONS = 50;

export const LEVEL: Box[] = Object.entries(SOLIDS).map(([id, s]) => ({ id, half: s.half, pos: s.pos, rot: s.rot ? quatZ(s.rot[2]) : [0, 0, 0, 1] }));

let graph: Promise<Graph> | undefined;
export function levelGraph(world: Record<string, unknown>): Promise<Graph> {
  graph ??= (async () => {
    const { outputs } = await bakeRun(gridParams(), world as never);
    if (!outputs['graph']) throw Error(`the navigate job wrote no graph: it wrote ${Object.keys(outputs).join(', ')}`);
    return readGraph(outputs['graph']);
  })();
  return graph;
}

export function shortest(x: number): number {
  for (let p = 1; p <= 9; p++) { const v = Number(x.toPrecision(p)); if (Math.fround(v) === Math.fround(x)) return v; }
  return x;
}

export interface Lookup { cell: number; nodeAt: (p: V3) => number; costs: (from: number) => Float64Array }
export function lookup(g: Graph): Lookup {
  const cell = shortest(g.cell);
  const byCell = new Map<string, number[]>();
  g.nodes.forEach((n, i) => { if (n.cell) { const k = `${n.cell[0]},${n.cell[1]}`; byCell.set(k, [...(byCell.get(k) ?? []), i]); } });
  const out: { b: number; cost: number }[][] = g.nodes.map(() => []);
  for (const l of g.links) if (l.kind === 0) out[l.a]!.push({ b: l.b, cost: l.cost });
  const nodeAt = (p: V3): number => {
    const here = byCell.get(`${Math.floor(p[0] / cell)},${Math.floor(p[2] / cell)}`) ?? [];
    let best = -1;
    for (const i of here) if (best < 0 || Math.abs(g.nodes[i]!.floor - p[1]) < Math.abs(g.nodes[best]!.floor - p[1])) best = i;
    return best;
  };
  const costs = (from: number): Float64Array => {
    const d = new Float64Array(g.nodes.length).fill(Infinity);
    const done = new Uint8Array(g.nodes.length);
    d[from] = 0;
    const heap: [number, number][] = [[0, from]];
    const push = (x: [number, number]): void => { heap.push(x); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p]![0] <= heap[i]![0]) break; [heap[p], heap[i]] = [heap[i]!, heap[p]!]; i = p; } };
    const pop = (): [number, number] => {
      const top = heap[0]!; const last = heap.pop()!;
      if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l]![0] < heap[m]![0]) m = l; if (r < heap.length && heap[r]![0] < heap[m]![0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i]!, heap[m]!]; i = m; } }
      return top;
    };
    while (heap.length) {
      const [c, u] = pop();
      if (done[u]) continue;
      done[u] = 1;
      for (const { b, cost } of out[u]!) if (c + cost < d[b]!) { d[b] = c + cost; push([d[b]!, b]); }
    }
    return d;
  };
  return { cell, nodeAt, costs };
}

export const ringPoint = (c: V3, i: number): V3 => {
  const t = (2 * Math.PI * i) / RING.count;
  return [c[0] + RING.radius * Math.cos(t), c[1], c[2] + RING.radius * Math.sin(t)];
};
export const lifted = (p: V3, by: number): V3 => [p[0], p[1] + by, p[2]];

export interface Choice { index: number; reason: number; point: V3 | null; ambiguous: boolean }
export function reference(lk: Lookup, player: V3, maxCost: number): Choice {
  const eye = lifted(player, EYE_HEIGHT);
  const d = lk.costs(lk.nodeAt(player));
  let ambiguous = false;
  const all = Array.from({ length: RING.count }, (_, i) => i);
  const reach = all.filter((i) => {
    const p = ringPoint(player, i);
    const fx = p[0] / lk.cell, fz = p[2] / lk.cell;
    if (Math.abs(fx - Math.round(fx)) < 1e-6 || Math.abs(fz - Math.round(fz)) < 1e-6) ambiguous = true;
    const n = lk.nodeAt(p);
    if (n < 0) return false;
    if (Math.abs(d[n]! - maxCost) < 1e-6) ambiguous = true;
    return d[n]! <= maxCost;
  });
  if (!reach.length) return { index: -1, reason: FILTER.reachable, point: null, ambiguous };
  const unseen = reach.filter((i) => {
    const target = lifted(ringPoint(player, i), LIFT);
    if (nearAnEdge(LEVEL, eye, target)) ambiguous = true;
    return blocked(LEVEL, eye, target);
  });
  if (!unseen.length) return { index: -1, reason: FILTER.unseen, point: null, ambiguous };
  const scored = unseen.map((i) => ({ i, s: dist(ringPoint(player, i), AWAY) })).sort((a, b) => b.s - a.s || a.i - b.i);
  if (scored.length > 1 && Math.abs(scored[0]!.s - scored[1]!.s) < 1e-9) ambiguous = true;
  return { index: scored[0]!.i, reason: 0, point: ringPoint(player, scored[0]!.i), ambiguous };
}

export function players(g: Graph, lk: Lookup): V3[] {
  const inside = interiorOf(g);
  const floorNodes = g.nodes.map((_, i) => i).filter((i) => g.nodes[i]!.floor === 0 && inside(i));
  const next = rng(1805);
  const out: V3[] = [];
  const tried = new Set<number>();
  while (out.length < POSITIONS && tried.size < floorNodes.length) {
    const i = floorNodes[Math.floor(next() * floorNodes.length)]!;
    if (tried.has(i)) continue;
    tried.add(i);
    const c = g.nodes[i]!.cell!;
    const p: V3 = [(c[0] + 0.5) * lk.cell, 0, (c[1] + 0.5) * lk.cell];
    if (!reference(lk, p, MAX_COST).ambiguous) out.push(p);
  }
  return out;
}

export function askAt(player: V3, world: number, maxCost: number): PickAsk {
  return {
    count: RING.count, filters: FILTER.reachable | FILTER.unseen, centre: player, radius: RING.radius, from: player, maxCost,
    eye: lifted(player, EYE_HEIGHT), lift: LIFT, world, groups: 0xffffffff, away: [AWAY], awayMin: 0, terms: [{ kind: TERM.away, weight: 1 }],
  };
}

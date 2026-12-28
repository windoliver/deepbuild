import { createHash } from 'node:crypto';
import type { V3 } from './level.ts';

export interface Node { floor: number; cell: [number, number] | null; polygon: V3[] | null }
export interface Link { a: number; b: number; cost: number; rise: number }
export interface Graph {
  form: 'grid' | 'mesh'; radius: number; height: number; climb: number; slope: number; cell: number;
  source: string; nodes: Node[]; links: Link[]; bytes: Buffer; sha: string;
}
export interface Box2 { x: [number, number]; z: [number, number] }

export const sha256 = (b: Buffer | string): string => createHash('sha256').update(b).digest('hex');

export function readGraph(bytes: Buffer): Graph {
  if (bytes.length < 72 || bytes.toString('latin1', 0, 4) !== 'NAVG') throw Error(`the graph's bytes don't open with the nav.graph@1 header (NAVG): ${bytes.length} bytes`);
  const version = bytes.readUInt32LE(4);
  if (version !== 1) throw Error(`the graph is version ${version}, not nav.graph@1`);
  const formCode = bytes.readUInt32LE(8);
  const form = formCode === 0 ? 'grid' : formCode === 1 ? 'mesh' : null;
  if (!form) throw Error(`the graph's form is ${formCode}, neither 0 (grid) nor 1 (mesh)`);
  const f = (at: number): number => bytes.readFloatLE(at);
  const nodeCount = bytes.readUInt32LE(64);
  const linkCount = bytes.readUInt32LE(68);
  let at = 72;
  const nodes: Node[] = [];
  for (let i = 0; i < nodeCount; i++) {
    const floor = f(at);
    at += 4;
    if (form === 'grid') {
      nodes.push({ floor, cell: [bytes.readInt32LE(at), bytes.readInt32LE(at + 4)], polygon: null });
      at += 8;
    } else {
      const n = bytes.readUInt32LE(at);
      at += 4;
      const polygon: V3[] = [];
      for (let j = 0; j < n; j++, at += 12) polygon.push([f(at), f(at + 4), f(at + 8)]);
      nodes.push({ floor, cell: null, polygon });
    }
  }
  const links: Link[] = [];
  for (let i = 0; i < linkCount; i++, at += 16) links.push({ a: bytes.readUInt32LE(at), b: bytes.readUInt32LE(at + 4), cost: f(at + 8), rise: f(at + 12) });
  if (at !== bytes.length) throw Error(`the graph's bytes run to ${bytes.length}, not to the end of its ${linkCount} links at ${at}`);
  return {
    form, radius: f(12), height: f(16), climb: f(20), slope: f(24), cell: f(28),
    source: bytes.subarray(32, 64).toString('hex'), nodes, links, bytes, sha: sha256(bytes),
  };
}

export function centre(g: Graph, i: number): V3 {
  const n = g.nodes[i]!;
  if (n.cell) return [(n.cell[0] + 0.5) * g.cell, n.floor, (n.cell[1] + 0.5) * g.cell];
  const p = n.polygon!;
  return [p.reduce((s, v) => s + v[0], 0) / p.length, n.floor, p.reduce((s, v) => s + v[2], 0) / p.length];
}

const inside = (v: number, [lo, hi]: [number, number]): boolean => v > lo && v < hi;
export function nodesIn(g: Graph, box: Box2, floor?: [number, number]): number[] {
  const out: number[] = [];
  g.nodes.forEach((_, i) => {
    const c = centre(g, i);
    if (inside(c[0], box.x) && inside(c[2], box.z) && (!floor || (c[1] >= floor[0] && c[1] <= floor[1]))) out.push(i);
  });
  return out;
}

export function cellIndex(g: Graph): Map<string, number[]> {
  const m = new Map<string, number[]>();
  g.nodes.forEach((n, i) => {
    if (!n.cell) return;
    const k = `${n.cell[0]},${n.cell[1]}`;
    m.set(k, [...(m.get(k) ?? []), i]);
  });
  return m;
}

export function nodeAt(g: Graph, p: V3, index = cellIndex(g)): number | undefined {
  const k = `${Math.floor(p[0] / g.cell)},${Math.floor(p[2] / g.cell)}`;
  const near = (index.get(k) ?? []).filter((i) => Math.abs(g.nodes[i]!.floor - p[1]) <= g.climb);
  return near.sort((a, b) => Math.abs(g.nodes[a]!.floor - p[1]) - Math.abs(g.nodes[b]!.floor - p[1]))[0];
}

export function outgoing(g: Graph): number[][] {
  const out: number[][] = g.nodes.map(() => []);
  for (const l of g.links) out[l.a]!.push(l.b);
  return out;
}

export function searchFrom(g: Graph, from: number, usable: (i: number) => boolean = () => true, out = outgoing(g)): Int32Array {
  const prev = new Int32Array(g.nodes.length).fill(-2);
  if (!usable(from)) return prev;
  prev[from] = -1;
  const queue = [from];
  for (let q = 0; q < queue.length; q++) {
    const at = queue[q]!;
    for (const b of out[at]!) {
      if (prev[b] !== -2 || !usable(b)) continue;
      prev[b] = at;
      queue.push(b);
    }
  }
  return prev;
}
export const reached = (prev: Int32Array, i: number): boolean => prev[i] !== -2;

export function route(g: Graph, from: number, to: number, usable?: (i: number) => boolean): number[] | null {
  const prev = searchFrom(g, from, usable);
  if (!reached(prev, to)) return null;
  const path = [to];
  while (prev[path[0]!]! >= 0) path.unshift(prev[path[0]!]!);
  return path;
}

export function nearestReached(g: Graph, prev: Int32Array, goal: V3): number[] {
  let best = Infinity;
  let ties: number[] = [];
  g.nodes.forEach((_, i) => {
    if (!reached(prev, i)) return;
    const c = centre(g, i);
    const d = (c[0] - goal[0]) ** 2 + (c[1] - goal[1]) ** 2 + (c[2] - goal[2]) ** 2;
    if (d < best - 1e-9) { best = d; ties = [i]; } else if (Math.abs(d - best) <= 1e-9) ties.push(i);
  });
  return ties;
}

export function interior(g: Graph): (i: number) => boolean {
  const index = cellIndex(g);
  return (i) => {
    const n = g.nodes[i]!;
    if (!n.cell) return true;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const near = index.get(`${n.cell[0] + dx},${n.cell[1] + dz}`) ?? [];
      if (!near.some((j) => Math.abs(g.nodes[j]!.floor - n.floor) <= g.climb)) return false;
    }
    return true;
  };
}

export function pointsOf(g: Graph, nodes: number[], simplify = true): V3[] {
  const pts = nodes.map((i) => centre(g, i));
  if (!simplify) return pts;
  const kept: V3[] = [pts[0]!];
  for (let i = 1; i < pts.length - 1; i++) {
    const [a, b, c] = [kept[kept.length - 1]!, pts[i]!, pts[i + 1]!];
    const flat = Math.abs(a[1] - b[1]) < 1e-6 && Math.abs(b[1] - c[1]) < 1e-6;
    const d1 = [Math.sign(Math.round((b[0] - a[0]) / g.cell)), Math.sign(Math.round((b[2] - a[2]) / g.cell))];
    const d2 = [Math.sign(Math.round((c[0] - b[0]) / g.cell)), Math.sign(Math.round((c[2] - b[2]) / g.cell))];
    if (!(flat && d1[0] === d2[0] && d1[1] === d2[1])) kept.push(b);
  }
  if (pts.length > 1) kept.push(pts[pts.length - 1]!);
  return kept;
}

export function offGraphAlong(g: Graph, a: V3, b: V3, index = cellIndex(g)): V3 | null {
  const steps = Math.max(1, Math.ceil((Math.hypot(b[0] - a[0], b[2] - a[2]) / g.cell) * 8));
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const p: V3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    if (nodeAt(g, p, index) === undefined) return p;
  }
  return null;
}

export function cellOf(g: Graph, p: readonly number[]): [number, number] {
  return [Math.floor(p[0]! / g.cell), Math.floor(p[2]! / g.cell)];
}

export function firstCellDiff(a: Graph, b: Graph): string | null {
  const key = (g: Graph, i: number): string => {
    const n = g.nodes[i]!;
    return n.cell ? `cell [${n.cell.join(', ')}] floor ${n.floor.toFixed(3)}` : `polygon ${JSON.stringify(n.polygon)} floor ${n.floor.toFixed(3)}`;
  };
  const as = new Set(a.nodes.map((_, i) => key(a, i)));
  const bs = new Set(b.nodes.map((_, i) => key(b, i)));
  for (const k of as) if (!bs.has(k)) return `${k} is in the graph as authored and not in the other`;
  for (const k of bs) if (!as.has(k)) return `${k} is in the other graph and not in the one as authored`;
  const link = (g: Graph, l: Link): string => `${key(g, l.a)} → ${key(g, l.b)}`;
  const al = new Set(a.links.map((l) => link(a, l)));
  const bl = new Set(b.links.map((l) => link(b, l)));
  for (const k of al) if (!bl.has(k)) return `the link ${k} is lost`;
  for (const k of bl) if (!al.has(k)) return `the link ${k} is added`;
  return null;
}

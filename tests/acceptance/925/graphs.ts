import { createHash } from 'node:crypto';

export type V3 = [number, number, number];
export const KIND = { walk: 0, jump: 1, drop: 2, wall: 3 } as const;
export const KIND_BIT = { walk: 1, jump: 2, drop: 4, wall: 8 } as const;
export const WALK_JUMP_DROP = KIND_BIT.walk | KIND_BIT.jump | KIND_BIT.drop;

export interface Node { floor: number; cell: [number, number] | null; polygon: V3[] | null }
export interface Link { a: number; b: number; cost: number; rise: number; kind: number }
export interface Graph {
  version: 1 | 2; form: 'grid' | 'mesh'; radius: number; height: number; climb: number; slope: number; cell: number;
  nodes: Node[]; links: Link[]; bytes: Buffer; sha: string;
}

const sha256 = (b: Buffer): string => createHash('sha256').update(b).digest('hex');

export function readGraph(bytes: Buffer): Graph {
  if (bytes.toString('latin1', 0, 4) !== 'NAVG') throw Error(`the graph's bytes don't open with NAVG: ${bytes.length} bytes`);
  const version = bytes.readUInt32LE(4);
  if (version !== 1 && version !== 2) throw Error(`the graph is nav.graph@${version}, neither @1 nor @2`);
  const form = bytes.readUInt32LE(8) === 0 ? 'grid' : 'mesh';
  const f = (at: number): number => bytes.readFloatLE(at);
  const nodeCount = bytes.readUInt32LE(64);
  const linkCount = bytes.readUInt32LE(68);
  let at = 72;
  if (version === 2) at += 4 + 32 * bytes.readUInt32LE(72);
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
    if (version === 2) at += 4;
  }
  const links: Link[] = [];
  for (let i = 0; i < linkCount; i++) {
    const link = { a: bytes.readUInt32LE(at), b: bytes.readUInt32LE(at + 4), cost: f(at + 8), rise: f(at + 12), kind: version === 2 ? bytes.readUInt8(at + 16) : KIND.walk };
    links.push(link);
    at += version === 2 ? 24 : 16;
  }
  if (at !== bytes.length) throw Error(`the graph's bytes run to ${bytes.length}, not to the end of its links at ${at}`);
  return {
    version: version as 1 | 2, form, radius: f(12), height: f(16), climb: f(20), slope: f(24), cell: f(28),
    nodes, links, bytes, sha: sha256(bytes),
  };
}

export interface GridSpec { cell: number; radius: number; cells: [number, number][] }
export function writeGrid(spec: GridSpec): Graph {
  const cells = [...spec.cells].sort((p, q) => p[1] - q[1] || p[0] - q[0]);
  const index = new Map(cells.map((c, i) => [`${c[0]},${c[1]}`, i]));
  const links: { a: number; b: number; cost: number }[] = [];
  cells.forEach(([x, z], a) => {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const b = index.get(`${x + dx},${z + dz}`);
      if (b !== undefined) links.push({ a, b, cost: spec.cell });
    }
  });
  return writeGraph({ cell: spec.cell, radius: spec.radius, nodes: cells, links });
}

export interface RawGraph { cell: number; radius: number; nodes: [number, number][]; links: { a: number; b: number; cost: number }[] }
export function writeGraph(g: RawGraph): Graph {
  const links = [...g.links].sort((p, q) => p.a - q.a || p.b - q.b);
  const head = Buffer.alloc(72);
  head.write('NAVG', 0, 'latin1');
  head.writeUInt32LE(1, 4);
  head.writeUInt32LE(0, 8);
  [g.radius, 1.8, 0.35, 45, g.cell].forEach((v, i) => head.writeFloatLE(v, 12 + 4 * i));
  head.writeUInt32LE(g.nodes.length, 64);
  head.writeUInt32LE(links.length, 68);
  const nodes = Buffer.alloc(12 * g.nodes.length);
  g.nodes.forEach(([x, z], i) => { nodes.writeFloatLE(0, 12 * i); nodes.writeInt32LE(x, 12 * i + 4); nodes.writeInt32LE(z, 12 * i + 8); });
  const body = Buffer.alloc(16 * links.length);
  links.forEach((l, i) => { body.writeUInt32LE(l.a, 16 * i); body.writeUInt32LE(l.b, 16 * i + 4); body.writeFloatLE(l.cost, 16 * i + 8); body.writeFloatLE(0, 16 * i + 12); });
  return readGraph(Buffer.concat([head, nodes, body]));
}

export function centre(g: Graph, i: number): V3 {
  const n = g.nodes[i]!;
  if (n.cell) return [(n.cell[0] + 0.5) * g.cell, n.floor, (n.cell[1] + 0.5) * g.cell];
  const p = n.polygon!;
  return [p.reduce((s, v) => s + v[0], 0) / p.length, n.floor, p.reduce((s, v) => s + v[2], 0) / p.length];
}

export interface Route { cost: number; nodes: number[] }
export interface Usable { kinds: number; blocked?: Set<number> }
export function leastCost(g: Graph, from: number, to: number, use: Usable): Route | null {
  const out: Link[][] = g.nodes.map(() => []);
  for (const l of g.links) if (use.kinds & (1 << l.kind)) out[l.a]!.push(l);
  const blocked = use.blocked ?? new Set<number>();
  if (blocked.has(from) || blocked.has(to)) return null;
  const dist = new Float64Array(g.nodes.length).fill(Infinity);
  const prev = new Int32Array(g.nodes.length).fill(-1);
  const done = new Uint8Array(g.nodes.length);
  const heap: [number, number][] = [[0, from]];
  dist[from] = 0;
  const push = (e: [number, number]): void => {
    heap.push(e);
    for (let i = heap.length - 1; i > 0;) {
      const p = (i - 1) >> 1;
      if (heap[p]![0] < e[0] || (heap[p]![0] === e[0] && heap[p]![1] <= e[1])) break;
      heap[i] = heap[p]!; heap[p] = e; i = p;
    }
  };
  const pop = (): [number, number] => {
    const top = heap[0]!;
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ;) {
        const [l, r] = [2 * i + 1, 2 * i + 2];
        let m = i;
        const less = (x: number, y: number): boolean => heap[x]![0] < heap[y]![0] || (heap[x]![0] === heap[y]![0] && heap[x]![1] < heap[y]![1]);
        if (l < heap.length && less(l, m)) m = l;
        if (r < heap.length && less(r, m)) m = r;
        if (m === i) break;
        [heap[i], heap[m]] = [heap[m]!, heap[i]!]; i = m;
      }
    }
    return top;
  };
  while (heap.length) {
    const [d, at] = pop();
    if (done[at]) continue;
    done[at] = 1;
    if (at === to) break;
    for (const l of out[at]!) {
      if (blocked.has(l.b)) continue;
      const nd = d + l.cost;
      if (nd < dist[l.b]!) { dist[l.b] = nd; prev[l.b] = at; push([nd, l.b]); }
    }
  }
  if (!Number.isFinite(dist[to]!)) return null;
  const nodes = [to];
  while (nodes[0] !== from) nodes.unshift(prev[nodes[0]!]!);
  return { cost: dist[to]!, nodes };
}

export function routeCost(g: Graph, nodes: number[], use: Usable): number | null {
  let cost = 0;
  for (let i = 0; i + 1 < nodes.length; i++) {
    const options = g.links.filter((l) => l.a === nodes[i] && l.b === nodes[i + 1] && use.kinds & (1 << l.kind));
    if (!options.length || use.blocked?.has(nodes[i + 1]!)) return null;
    cost += Math.min(...options.map((l) => l.cost));
  }
  return cost;
}

export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Pair { from: V3; to: V3; a: number; b: number }
export function seededPairs(g: Graph, seed: number, count: number, use: Usable, interior: (i: number) => boolean): Pair[] {
  const next = seeded(seed);
  const candidates = g.nodes.map((_, i) => i).filter(interior);
  const pairs: Pair[] = [];
  for (let tries = 0; pairs.length < count && tries < 100 * count; tries++) {
    const a = candidates[Math.floor(next() * candidates.length)]!;
    const b = candidates[Math.floor(next() * candidates.length)]!;
    if (a === b || !leastCost(g, a, b, use)) continue;
    pairs.push({ from: centre(g, a), to: centre(g, b), a, b });
  }
  if (pairs.length < count) throw Error(`only ${pairs.length} seeded pairs of ${count} join on the graph`);
  return pairs;
}

export function interiorOf(g: Graph): (i: number) => boolean {
  const at = new Map<string, number[]>();
  g.nodes.forEach((n, i) => { if (n.cell) at.set(`${n.cell[0]},${n.cell[1]}`, [...(at.get(`${n.cell[0]},${n.cell[1]}`) ?? []), i]); });
  return (i) => {
    const n = g.nodes[i]!;
    if (!n.cell) return true;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const near = at.get(`${n.cell[0] + dx},${n.cell[1] + dz}`) ?? [];
      if (!near.some((j) => Math.abs(g.nodes[j]!.floor - n.floor) <= g.climb)) return false;
    }
    return true;
  };
}

export function nodesInBox(g: Graph, x: [number, number], z: [number, number]): number[] {
  return g.nodes.map((_, i) => i).filter((i) => { const c = centre(g, i); return c[0] > x[0] && c[0] < x[1] && c[2] > z[0] && c[2] < z[1]; });
}

export const L_CORRIDOR = { cell: 0.1, radius: 0.4, corner: [4, 2] as [number, number], start: [1.05, 0, 1.05] as V3, goal: [5.05, 0, 5.05] as V3 };
export function lCorridor(): Graph {
  const cells: [number, number][] = [];
  for (let x = 0; x < 60; x++) for (let z = 0; z < 20; z++) cells.push([x, z]);
  for (let x = 40; x < 60; x++) for (let z = 20; z < 60; z++) cells.push([x, z]);
  return writeGrid({ cell: L_CORRIDOR.cell, radius: L_CORRIDOR.radius, cells });
}

export const OPEN_GRID = { side: 100, cell: 1, from: [0.5, 0, 0.5] as V3, to: [99.5, 0, 99.5] as V3 };
export function openGrid(): Graph {
  const cells: [number, number][] = [];
  for (let x = 0; x < OPEN_GRID.side; x++) for (let z = 0; z < OPEN_GRID.side; z++) cells.push([x, z]);
  return writeGrid({ cell: OPEN_GRID.cell, radius: 0.3, cells });
}

export const STRIP = { cell: 0.2, wide: 6, long: 50, row: 30 };
export function strip(withRow: boolean): Graph {
  const cells: [number, number][] = [];
  for (let x = 0; x < STRIP.wide; x++) for (let z = 0; z < STRIP.long; z++) if (!(withRow && z === STRIP.row)) cells.push([x, z]);
  return writeGrid({ cell: STRIP.cell, radius: 0.3, cells });
}

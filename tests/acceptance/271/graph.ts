import { createHash } from 'node:crypto';
import type { Footprint, V3 } from './level.ts';

export const KINDS = ['walk', 'jump', 'drop', 'wall', 'gap'] as const;
export type Kind = (typeof KINDS)[number];
export interface Node { floor: number; cell: [number, number]; tags: number }
export interface Link { a: number; b: number; cost: number; rise: number; kind: Kind; face: number; presses: number; shape: number; at: number }
export interface Nav {
  version: number; cell: number; climb: number; radius: number; source: string;
  tagNames: string[]; nodes: Node[]; links: Link[]; bytes: Buffer; sha: string;
}

export const sha256 = (b: Buffer | string): string => createHash('sha256').update(b).digest('hex');

export function readNav(bytes: Buffer): Nav {
  if (bytes.length < 72 || bytes.toString('latin1', 0, 4) !== 'NAVG') throw Error(`the graph's bytes don't open with the header NAVG: ${bytes.length} bytes`);
  const version = bytes.readUInt32LE(4);
  if (version < 1 || version > 3) throw Error(`the graph is nav.graph@${version}, none of 1, 2 and 3`);
  if (bytes.readUInt32LE(8) !== 0) throw Error('the graph is not the grid form');
  const nodeCount = bytes.readUInt32LE(64);
  const linkCount = bytes.readUInt32LE(68);
  let at = 72;
  const tagNames: string[] = [];
  if (version >= 2) {
    const tags = bytes.readUInt32LE(at);
    at += 4;
    for (let i = 0; i < tags; i++, at += 32) tagNames.push(bytes.toString('utf8', at, at + 32).replace(/\0+$/, ''));
  }
  const nodes: Node[] = [];
  for (let i = 0; i < nodeCount; i++) {
    const floor = bytes.readFloatLE(at);
    const cell: [number, number] = [bytes.readInt32LE(at + 4), bytes.readInt32LE(at + 8)];
    at += 12;
    const tags = version >= 2 ? bytes.readUInt32LE(at) : 0;
    if (version >= 2) at += 4;
    nodes.push({ floor, cell, tags });
  }
  const links: Link[] = [];
  for (let i = 0; i < linkCount; i++) {
    const link: Link = { a: bytes.readUInt32LE(at), b: bytes.readUInt32LE(at + 4), cost: bytes.readFloatLE(at + 8), rise: bytes.readFloatLE(at + 12), kind: 'walk', face: 0, presses: 0, shape: 0, at };
    if (version >= 2) {
      const kind = KINDS[bytes.readUInt8(at + 16)];
      if (!kind) throw Error(`link ${i} has the kind ${bytes.readUInt8(at + 16)}, none of ${KINDS.join(', ')}`);
      Object.assign(link, { kind, face: bytes.readUInt8(at + 17), presses: version >= 3 ? bytes.readUInt8(at + 18) : 0, shape: bytes.readUInt32LE(at + 20) });
    }
    links.push(link);
    at += version >= 2 ? 24 : 16;
  }
  if (at !== bytes.length) throw Error(`the graph's bytes run to ${bytes.length}, not to the end of its ${linkCount} links at ${at}`);
  return {
    version, cell: bytes.readFloatLE(28), climb: bytes.readFloatLE(20), radius: bytes.readFloatLE(12),
    source: bytes.subarray(32, 64).toString('hex'), tagNames, nodes, links, bytes, sha: sha256(bytes),
  };
}

export const centre = (g: Nav, i: number): V3 => {
  const n = g.nodes[i]!;
  return [(n.cell[0] + 0.5) * g.cell, n.floor, (n.cell[1] + 0.5) * g.cell];
};
export const near = (v: number, want: number, by = 0.13): boolean => Math.abs(v - want) <= by;
export const inside = (p: V3, f: { x: [number, number]; z: [number, number] }): boolean => p[0] > f.x[0] && p[0] < f.x[1] && p[2] > f.z[0] && p[2] < f.z[1];
export const onTop = (g: Nav, i: number, f: Footprint): boolean => inside(centre(g, i), f) && near(g.nodes[i]!.floor, f.top);
export const atFloor = (g: Nav, i: number, y: number): boolean => near(g.nodes[i]!.floor, y);

export function nodeAt(g: Nav, p: V3): number | undefined {
  const [i, k] = [Math.floor(p[0] / g.cell), Math.floor(p[2] / g.cell)];
  const found = g.nodes.map((n, idx) => ({ n, idx })).filter(({ n }) => n.cell[0] === i && n.cell[1] === k && Math.abs(n.floor - p[1]) <= Math.max(g.climb, 0.13));
  return found.sort((x, y) => Math.abs(x.n.floor - p[1]) - Math.abs(y.n.floor - p[1]))[0]?.idx;
}
export function placed(g: Nav, p: V3, what: string): number {
  const i = nodeAt(g, p);
  if (i === undefined) throw Error(`${what} ${JSON.stringify(p)} lies on no node of the graph`);
  return i;
}

export const linkName = (g: Nav, l: Link): string =>
  `the ${l.kind} link ${g.links.indexOf(l)} from node ${l.a} ${JSON.stringify(centre(g, l.a))} to node ${l.b} ${JSON.stringify(centre(g, l.b))}`;

export function reachedFrom(g: Nav, from: number, kinds: readonly Kind[]): boolean[] {
  const out: number[][] = g.nodes.map(() => []);
  for (const l of g.links) if (kinds.includes(l.kind)) out[l.a]!.push(l.b);
  const seen = g.nodes.map(() => false);
  seen[from] = true;
  const queue = [from];
  for (let q = 0; q < queue.length; q++) for (const b of out[queue[q]!]!) if (!seen[b]) { seen[b] = true; queue.push(b); }
  return seen;
}

export function nearestReached(g: Nav, seen: boolean[], goal: V3): number[] {
  let best = Infinity;
  let ties: number[] = [];
  seen.forEach((s, i) => {
    if (!s) return;
    const c = centre(g, i);
    const d = (c[0] - goal[0]) ** 2 + (c[1] - goal[1]) ** 2 + (c[2] - goal[2]) ** 2;
    if (d < best - 1e-9) { best = d; ties = [i]; } else if (Math.abs(d - best) <= 1e-9) ties.push(i);
  });
  return ties;
}

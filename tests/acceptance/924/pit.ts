import { createHash } from 'node:crypto';
import { worldOf, type Solid } from '../271/level.ts';
import type { JsonObject } from '../2009/helpers.ts';

export type V3 = [number, number, number];
export const KINDS = ['walk', 'jump', 'drop', 'wall', 'gap', 'ride'] as const;
export type Kind = (typeof KINDS)[number];
export interface Node { floor: number; cell: [number, number] }
export interface Link { a: number; b: number; kind: Kind; shape: number }
export interface Nav { version: number; cell: number; climb: number; radius: number; source: string; nodes: Node[]; links: Link[]; bytes: Buffer; sha: string }

const slab = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Solid =>
  ({ half: [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], pos: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2] });

export const EDGE_A = 6;
export const EDGE_B = 12;
export const PIT_DEPTH = 4;
export const SOLIDS: Record<string, Solid> = {
  floor_a: slab(0, EDGE_A, -0.2, 0, 0, 6),
  pit_bottom: slab(EDGE_A, EDGE_B, -PIT_DEPTH - 0.2, -PIT_DEPTH, 0, 6),
  floor_b: slab(EDGE_B, 18, -0.2, 0, 0, 6),
};
export const LIFT = 'lift';
export const CRATE = 'crate';
export const LANE = 3.125;
export const LIFT_HALF: V3 = [1, 0.1, 1.5];
export const NEAR_X = 6.75;
export const TRAVEL = 6.625;
export const RATE = 60;
export const DOCK = 2 * RATE;
export const CROSS = 4 * RATE;
export const CYCLE = 2 * (DOCK + CROSS);
export const nearDocked = (k: number): boolean => { const m = k % CYCLE; return m >= DOCK + CROSS && m < 2 * DOCK + CROSS; };
export const farDocked = (k: number): boolean => k % CYCLE < DOCK;
export const END_A: V3 = [5.375, 0, LANE];
export const END_B: V3 = [12.625, 0, LANE];
export const START: V3 = [2.125, 0, LANE];
export const GOAL: V3 = [16.125, 0, LANE];
export const FAR_REGION = { min: [15, -0.5, 2] as V3, max: [17, 1.5, 4] as V3 };
export const CELL = 0.25;
export const CAPSULE = { radius: 0.3, height: 1.8 };

export function pitWorld(): JsonObject {
  const w = worldOf(SOLIDS) as { shapes: JsonObject; bodies: JsonObject } & JsonObject;
  return {
    ...w,
    shapes: { ...w.shapes, [LIFT]: { kind: 'box', half: [...LIFT_HALF] }, [CRATE]: { kind: 'box', half: [0.5, 0.5, 0.5] } },
    bodies: {
      ...w.bodies,
      [LIFT]: { kind: 'kinematic', shapes: [{ shape: LIFT }], pose: { pos: [NEAR_X, -LIFT_HALF[1], LANE] }, follow: `items/${LIFT}/at/pos` },
      [CRATE]: { kind: 'dynamic', shapes: [{ shape: CRATE }], pose: { pos: [16, 0.5, 1] }, mass: 10 },
    },
  };
}
export const pitParams = (platform = LIFT): JsonObject =>
  ({ form: 'grid', capsule: { ...CAPSULE }, climb: 0.35, slope: 45, cell: CELL, links: { ride: [{ platform, ends: [[...END_A], [...END_B]] }] } });

export function readNav(bytes: Buffer): Nav {
  if (bytes.length < 72 || bytes.toString('latin1', 0, 4) !== 'NAVG') throw Error(`the graph's bytes don't open with NAVG: ${bytes.length} bytes`);
  const version = bytes.readUInt32LE(4);
  if (version < 1 || version > 4) throw Error(`the graph is nav.graph@${version}, none of 1 to 4`);
  const nodeCount = bytes.readUInt32LE(64);
  const linkCount = bytes.readUInt32LE(68);
  let at = 72;
  if (version >= 2) at += 4 + 32 * bytes.readUInt32LE(at);
  const nodes: Node[] = [];
  for (let i = 0; i < nodeCount; i++, at += version >= 2 ? 16 : 12) nodes.push({ floor: bytes.readFloatLE(at), cell: [bytes.readInt32LE(at + 4), bytes.readInt32LE(at + 8)] });
  const links: Link[] = [];
  for (let i = 0; i < linkCount; i++, at += version >= 2 ? 24 : 16) {
    const kind = version >= 2 ? KINDS[bytes.readUInt8(at + 16)] : 'walk';
    if (!kind) throw Error(`link ${i} has the kind ${bytes.readUInt8(at + 16)}, none of ${KINDS.join(', ')}`);
    links.push({ a: bytes.readUInt32LE(at), b: bytes.readUInt32LE(at + 4), kind, shape: version >= 2 ? bytes.readUInt32LE(at + 20) : 0 });
  }
  if (at !== bytes.length) throw Error(`the graph's bytes run to ${bytes.length}, not to the end of its links at ${at}`);
  return {
    version, cell: bytes.readFloatLE(28), climb: bytes.readFloatLE(20), radius: bytes.readFloatLE(12), source: bytes.subarray(32, 64).toString('hex'),
    nodes, links, bytes, sha: createHash('sha256').update(bytes).digest('hex'),
  };
}

export const centre = (g: Nav, i: number): V3 => {
  const n = g.nodes[i]!;
  return [(n.cell[0] + 0.5) * g.cell, n.floor, (n.cell[1] + 0.5) * g.cell];
};
export function nodeUnder(g: Nav, p: V3): number {
  let best = -1;
  let gap = Infinity;
  g.nodes.forEach((n, i) => {
    const c = centre(g, i);
    const d = Math.hypot(c[0] - p[0], c[2] - p[2]);
    if (Math.abs(n.floor - p[1]) <= g.climb && d <= g.radius && d < gap) { best = i; gap = d; }
  });
  if (best < 0) throw Error(`no node lies under ${JSON.stringify(p)}`);
  return best;
}
export function reachedFrom(g: Nav, from: number, kinds: readonly Kind[]): boolean[] {
  const out: number[][] = g.nodes.map(() => []);
  for (const l of g.links) if (kinds.includes(l.kind)) out[l.a]!.push(l.b);
  const seen = g.nodes.map((_, i) => i === from);
  const queue = [from];
  for (let q = 0; q < queue.length; q++) for (const b of out[queue[q]!]!) if (!seen[b]) { seen[b] = true; queue.push(b); }
  return seen;
}
export function nearestReached(g: Nav, seen: boolean[], goal: V3): number[] {
  const d = g.nodes.map((_, i) => (seen[i] ? Math.hypot(...centre(g, i).map((v, k) => v - goal[k]!)) : Infinity));
  const best = Math.min(...d);
  return d.flatMap((v, i) => (Math.abs(v - best) <= 1e-9 ? [i] : []));
}
export const rideLinks = (g: Nav): Link[] => g.links.filter((l) => l.kind === 'ride');

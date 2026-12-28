import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Chunk, Tree, V3 } from './formula.ts';
import { gridMesh, meshGlb, pointsGlb, quadGlb } from './glb.ts';

export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
export const stored = (store: string, sha: string): string => join(store, sha.slice(0, 2), sha.slice(2));
export function put(store: string, bytes: Buffer): string {
  const sha = sha256(bytes);
  const path = stored(store, sha);
  if (!existsSync(path)) {
    mkdirSync(join(store, sha.slice(0, 2)), { recursive: true });
    writeFileSync(path, bytes);
  }
  return sha;
}
export interface Stored { sha: string; path: string; tree: Tree }
export function putTree(store: string, tree: Tree): Stored {
  const sha = put(store, Buffer.from(JSON.stringify(tree), 'utf8'));
  return { sha, path: stored(store, sha), tree };
}

type Box = { x: [number, number]; z: [number, number] };
const bounds = (box: Box, y: [number, number]): [V3, V3] => [[box.x[0], y[0], box.z[0]], [box.x[1], y[1], box.z[1]]];
const quad = (store: string, box: Box, y: number, cells = 1): string => put(store, quadGlb([box.x[0], box.z[0]], [box.x[1], box.z[1]], y, cells));
const mesh = (payload: Tree['payload'], root: Chunk): Tree => ({ layout: 'chunks@1', payload, origin: [0, 0, 0], root });

export const HALF = 512;
export const THREE_LEVEL = { errors: [8, 4, 2] as const, heights: [4.5, 1.5, 0] as const, root: 0, mids: [1, 2, 3, 4], leaves: Array.from({ length: 16 }, (_, i) => 5 + i) };
export const POSES: V3[] = [[0, 2000, 20000], [0, 2000, 10000], [0, 1000, 6800], [5400, 1000, 4000], [0, 500, 3000]];
export const MISDECLARED = { errors: [0.5, 0.25, 0.125] as const, heights: [8, 0, 0] as const, measured: 8 };

export function threeLevel(store: string, errors: readonly [number, number, number] = THREE_LEVEL.errors, heights: readonly [number, number, number] = THREE_LEVEL.heights): Stored {
  const y: [number, number] = [-1, 10];
  const whole: Box = { x: [-HALF, HALF], z: [-HALF, HALF] };
  const quarter = (box: Box, q: number): Box => {
    const [w, d] = [(box.x[1] - box.x[0]) / 2, (box.z[1] - box.z[0]) / 2];
    const [x0, z0] = [box.x[0] + (q % 2) * w, box.z[0] + (q >> 1) * d];
    return { x: [x0, x0 + w], z: [z0, z0 + d] };
  };
  const root: Chunk = { id: 0, bounds: bounds(whole, y), error: errors[0], payload: quad(store, whole, heights[0]), children: [] };
  let id = 1;
  for (let q = 0; q < 4; q++) {
    const box = quarter(whole, q);
    root.children.push({ id: id++, bounds: bounds(box, y), error: errors[1], payload: quad(store, box, heights[1]), children: [] });
  }
  for (const mid of root.children) {
    const box: Box = { x: [mid.bounds[0][0], mid.bounds[1][0]], z: [mid.bounds[0][2], mid.bounds[1][2]] };
    for (let q = 0; q < 4; q++) {
      const leaf = quarter(box, q);
      mid.children.push({ id: id++, bounds: bounds(leaf, y), error: errors[2], payload: quad(store, leaf, heights[2]), children: [] });
    }
  }
  return putTree(store, mesh('mesh', root));
}

export const CHAIN = { declared: [2.2, 2.1, 2.0] as const, measured: 2, root: 0 };
export function chain(store: string): Stored {
  const box: Box = { x: [-50, 50], z: [-50, 50] };
  const y: [number, number] = [-1, 6];
  const leaf: Chunk = { id: 2, bounds: bounds(box, y), error: CHAIN.declared[2], payload: quad(store, box, 0), children: [] };
  const mid: Chunk = { id: 1, bounds: bounds(box, y), error: CHAIN.declared[1], payload: quad(store, box, 2), children: [leaf] };
  return putTree(store, mesh('mesh', { id: 0, bounds: bounds(box, y), error: CHAIN.declared[0], payload: quad(store, box, 4), children: [mid] }));
}

export const ORDER = { parent: 4, child: 5, childId: 1 };
export function childOverParent(store: string, childError = ORDER.child): Stored {
  const box: Box = { x: [-50, 50], z: [-50, 50] };
  const y: [number, number] = [-1, 2];
  const child: Chunk = { id: ORDER.childId, bounds: bounds(box, y), error: childError, payload: quad(store, box, 0), children: [] };
  return putTree(store, mesh('mesh', { id: 0, bounds: bounds(box, y), error: ORDER.parent, payload: quad(store, box, 0), children: [child] }));
}

export const OUTSIDE = { chunkId: 1, by: 1 };
export function vertexOutside(store: string, by = OUTSIDE.by): Stored {
  const whole: Box = { x: [0, 100], z: [0, 100] };
  const y: [number, number] = [-1, 3];
  const source = gridMesh([whole.x[0], whole.z[0]], [whole.x[1], whole.z[1]], 1, () => 0);
  source.positions[3] = whole.x[1] + by;
  const child: Chunk = { id: OUTSIDE.chunkId, bounds: bounds(whole, y), error: 1, payload: put(store, meshGlb(source)), children: [] };
  return putTree(store, mesh('mesh', { id: 0, bounds: bounds(whole, y), error: 4, payload: quad(store, whole, 1), children: [child] }));
}

export const MOST_ROWS = 65_536;
export function pointRows(store: string, rows: number): Stored {
  const side = 256;
  const payload = put(store, pointsGlb(rows, (row) => [(row % side) * 0.25, Math.floor(row / side / side) * 0.25, (Math.floor(row / side) % side) * 0.25], (row) => [row % 256, (row >> 8) % 256, 128]));
  return putTree(store, mesh('points', { id: 0, bounds: [[-1, -1, -1], [65, 2, 65]], error: 0.25, payload, children: [] }));
}

export interface Grouped extends Stored { levels: number; leafIds: number[] }
export function grouped(store: string, leaves: readonly Box[], cells: number): Grouped {
  interface Node { box: Box; height: number; children: Node[] }
  let row: Node[] = leaves.map((box) => ({ box, height: 0, children: [] }));
  while (row.length > 1) {
    const next: Node[] = [];
    for (let i = 0; i < row.length; i += 8) {
      const children = row.slice(i, i + 8);
      const box: Box = {
        x: [Math.min(...children.map((c) => c.box.x[0])), Math.max(...children.map((c) => c.box.x[1]))],
        z: [Math.min(...children.map((c) => c.box.z[0])), Math.max(...children.map((c) => c.box.z[1]))],
      };
      next.push({ box, height: children[0]!.height + 1, children });
    }
    row = next;
  }
  const top = row[0]!;
  const y: [number, number] = [-1, 2 ** top.height + 1];
  const lift = (height: number): number => 2 ** height / 2 - 0.5;
  const leafIds: number[] = [];
  let id = 0;
  const made = new Map<Node, Chunk>();
  let level: Node[] = [top];
  while (level.length) {
    for (const node of level) {
      const payload = quad(store, node.box, lift(node.height), node.height === 0 ? cells : 1);
      const chunk: Chunk = { id: id++, bounds: bounds(node.box, y), error: 2 ** node.height, payload, children: [] };
      made.set(node, chunk);
      if (node.height === 0) leafIds.push(chunk.id);
    }
    level = level.flatMap((node) => node.children);
  }
  const link = (node: Node): Chunk => {
    const chunk = made.get(node)!;
    chunk.children = node.children.map(link);
    return chunk;
  };
  return { ...putTree(store, mesh('mesh', link(top))), levels: top.height + 1, leafIds };
}

export const STRIP = { leaves: 873, chunks: 1000, leaf: 10, cells: 16 };
export const FIELD = { leaves: 8747, chunks: 10_000, leaf: 10, cells: 1 };
export const lineBoxes = (leaves: number, leaf: number): Box[] => Array.from({ length: leaves }, (_, i) => ({ x: [i * leaf, (i + 1) * leaf] as [number, number], z: [-leaf / 2, leaf / 2] as [number, number] }));

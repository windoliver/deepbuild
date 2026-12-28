import { expect } from 'vitest';

export type V3 = [number, number, number];
export type Size = [number, number];
export interface Chunk { id: number; bounds: [V3, V3]; error: number; payload: string | null; children: Chunk[] }
export interface Tree { layout: 'chunks@1'; payload: 'mesh' | 'height_tile' | 'points'; origin: V3; root: Chunk }
export interface Selection { selected: number[]; px: Map<number, number> }

export const LOD_PX = 1;
export const HD: Size = [1920, 1080];
export const FOV = 60;

export const focalPx = (size: Size, fov = FOV): number => Math.max(size[0], size[1]) / 2 / Math.tan((fov * Math.PI) / 360);

export const local = (source: V3, origin: V3): V3 => [source[0] - origin[0], source[1] - origin[1], source[2] - origin[2]];
export function distanceTo(eye: V3, bounds: [V3, V3]): number {
  let sum = 0;
  for (let axis = 0; axis < 3; axis++) {
    const at = eye[axis]!;
    const gap = Math.max(bounds[0][axis]! - at, 0, at - bounds[1][axis]!);
    sum += gap * gap;
  }
  return Math.sqrt(sum);
}

export function select(tree: Tree, eye: V3, focal: number, lodPx = LOD_PX): Selection {
  const selected: number[] = [];
  const px = new Map<number, number>();
  const walk = (chunk: Chunk): void => {
    const projected = (chunk.error * focal) / distanceTo(eye, chunk.bounds);
    px.set(chunk.id, projected);
    if (projected <= lodPx || chunk.children.length === 0) selected.push(chunk.id);
    else chunk.children.forEach(walk);
  };
  walk(tree.root);
  return { selected: selected.sort((a, b) => a - b), px };
}

export function chunksOf(tree: Tree): Chunk[] {
  const all: Chunk[] = [];
  const walk = (chunk: Chunk): void => { all.push(chunk); chunk.children.forEach(walk); };
  walk(tree.root);
  return all;
}
export const chunkOf = (tree: Tree, id: number): Chunk | undefined => chunksOf(tree).find((chunk) => chunk.id === id);
export const leavesOf = (tree: Tree): Chunk[] => chunksOf(tree).filter((chunk) => chunk.children.length === 0);
export function parentOf(tree: Tree, id: number): Chunk | undefined {
  return chunksOf(tree).find((chunk) => chunk.children.some((child) => child.id === id));
}

const SHA = /^[0-9a-f]{64}$/;
const isV3 = (v: unknown): v is V3 => Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n));

export function treeOf(text: string, what: string): Tree {
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch (e) { return expect.fail(`${what} is JSON: ${(e as Error).message}`); }
  const top = parsed as Record<string, unknown>;
  const faults: string[] = [];
  if (top === null || typeof top !== 'object') return expect.fail(`${what} is an object`);
  if (top['layout'] !== 'chunks@1') faults.push(`its layout is ${JSON.stringify(top['layout'])}, not chunks@1`);
  if (!['mesh', 'height_tile', 'points'].includes(String(top['payload']))) faults.push(`its payload is ${JSON.stringify(top['payload'])}`);
  if (!isV3(top['origin'])) faults.push(`its origin is ${JSON.stringify(top['origin'])}`);
  const seen = new Set<number>();
  const chunk = (raw: unknown, path: string): Chunk => {
    const c = (raw ?? {}) as Record<string, unknown>;
    const id = c['id'];
    const bounds = c['bounds'];
    const children = Array.isArray(c['children']) ? c['children'] : [];
    if (typeof id !== 'number' || !Number.isInteger(id) || id < 0 || id > 0xffffffff) faults.push(`${path}: its id is ${JSON.stringify(id)}`);
    else if (seen.has(id)) faults.push(`${path}: the id ${id} is used twice`);
    else seen.add(id);
    if (!Array.isArray(bounds) || bounds.length !== 2 || !isV3(bounds[0]) || !isV3(bounds[1])) faults.push(`${path}: its bounds are ${JSON.stringify(bounds)}`);
    if (typeof c['error'] !== 'number' || !Number.isFinite(c['error']) || c['error'] < 0) faults.push(`${path}: its error is ${JSON.stringify(c['error'])}`);
    if (c['payload'] !== null && c['payload'] !== undefined && !SHA.test(String(c['payload']))) faults.push(`${path}: its payload is ${JSON.stringify(c['payload'])}`);
    if (children.length > 8) faults.push(`${path}: it has ${children.length} children, over 8`);
    return {
      id: id as number, bounds: bounds as [V3, V3], error: c['error'] as number, payload: typeof c['payload'] === 'string' ? c['payload'] : null,
      children: children.map((child, i) => chunk(child, `${path}.children[${i}]`)),
    };
  };
  const root = chunk(top['root'], 'root');
  expect(faults.slice(0, 20), `${what} is a chunks@1 tree`).toEqual([]);
  return { layout: 'chunks@1', payload: top['payload'] as Tree['payload'], origin: top['origin'] as V3, root };
}

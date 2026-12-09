import { expect } from 'vitest';
import { world, type JsonObject } from '../2009/helpers.ts';
import { bakeRun } from '../183/helpers.ts';
import { GATE, gridParams, level } from '../183/level.ts';
import { interiorOf, nodesInBox, readGraph, seededPairs, KIND_BIT, WALK_JUMP_DROP, type Graph, type Pair } from './graphs.ts';

export const PAIRS = 50;
export const SEED = 925;

export interface Level { name: string; world: JsonObject; graph: Graph; kinds: number; pairs: Pair[] }

const slab = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): JsonObject =>
  ({ half: [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], pos: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2] });

export const BLOCKS: Record<string, JsonObject> = {
  floor: slab(0, 12, -0.2, 0, 0, 12),
  block_jump: slab(2, 4, 0, 0.8, 2, 5),
  block_drop: slab(6, 9, 0, 1.4, 2, 5),
  block_wall: slab(4, 8, 0, 1.8, 7.5, 10),
};
export const BLOCK_LINKS = { jump: { rise: 1.0 }, drop: { fall: 2.0 }, wall: { on: ['block_wall'], rise: [1.0, 2.0] } };

export function threeBlockWorld(): JsonObject {
  const shapes: JsonObject = {};
  const bodies: JsonObject = {};
  for (const [id, s] of Object.entries(BLOCKS)) {
    shapes[id] = { kind: 'box', half: s['half']! };
    bodies[id] = { kind: 'static', shapes: [{ shape: id }], pose: { pos: s['pos']! } };
  }
  return world({ capacity: { bodies: 16, shapes: 16, joints: 0, contacts: 256, particles: 0 }, shapes, bodies });
}

async function graphOf(params: JsonObject, from: JsonObject): Promise<Graph> {
  const { outputs } = await bakeRun(params, from);
  if (!outputs['graph']) throw Error(`the navigate job wrote no output graph: it wrote ${Object.keys(outputs).join(', ')}`);
  return readGraph(outputs['graph']);
}

const made = new Map<string, Promise<Level>>();
export function roomsLevel(): Promise<Level> {
  const known = made.get('rooms');
  if (known) return known;
  const p = (async () => {
    const w = level();
    const graph = await graphOf(gridParams(), w);
    return { name: '#183\'s 12 × 12 m level', world: w, graph, kinds: KIND_BIT.walk, pairs: seededPairs(graph, SEED, PAIRS, { kinds: KIND_BIT.walk }, interiorOf(graph)) };
  })();
  made.set('rooms', p);
  return p;
}
export function blocksLevel(): Promise<Level> {
  const known = made.get('blocks');
  if (known) return known;
  const p = (async () => {
    const w = threeBlockWorld();
    const graph = await graphOf(gridParams({ links: BLOCK_LINKS }), w);
    expect(graph.version, 'the navigate job writes the three-block level, baked with links, as nav.graph@2').toBe(2);
    return { name: 'the three-block level', world: w, graph, kinds: WALK_JUMP_DROP, pairs: seededPairs(graph, SEED + 1, PAIRS, { kinds: WALK_JUMP_DROP }, interiorOf(graph)) };
  })();
  made.set('blocks', p);
  return p;
}

export const gateNodes = (g: Graph): number[] => nodesInBox(g, GATE.x, GATE.z);

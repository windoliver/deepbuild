import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { expect } from 'vitest';
import { PLUGIN, TRIPLE, logicPiece, navTool, reachCall, show, type JsonObject } from '../183/helpers.ts';
import { readNav, type Nav } from '../271/graph.ts';
import { LOGIC_ID, type V3 } from './level.ts';
import { readShapes, type Shapes } from './shapes.ts';

export { TIMEOUT, physics, prebuild } from '../2009/helpers.ts';
export { failuresOf, hexNamed, passedWrong, refusedNaming, show } from '../183/helpers.ts';
export type { JsonObject };

export const AC = {
  1: '#272.02c62af5', 2: '#272.4fa31114', 3: '#272.06c2a94a', 4: '#272.e0699554', 5: '#272.95db69be', 6: '#272.c75897e1',
} as const;

export const PLANT_ENV = 'DEEP_272_PLANT';
export type Plant = 'near_drop_any_distance' | 'near_drop_ignores_floor_below' | 'inside_plan_only' | 'copy_box_moved';
export const SHAPES_OUTPUT = 'shapes';

export interface Answer { outputs: Record<string, Buffer>; refused: string | null; ms: number }
export async function runTool(params: JsonObject, from: JsonObject, plant?: Plant, entry?: string): Promise<Answer> {
  const t = await navTool();
  const file = entry ?? join(PLUGIN, t.dir, t.entry);
  const env: NodeJS.ProcessEnv = { ...process.env, DEEP_TARGET_TRIPLE: TRIPLE };
  for (const k of ['DEEP_183_PLANT', 'DEEP_271_PLANT', PLANT_ENV]) delete env[k];
  if (plant) env[PLANT_ENV] = plant;
  const input = JSON.stringify({ params, inputs: { from: Buffer.from(JSON.stringify(from)).toString('base64') } });
  const t0 = performance.now();
  const run = spawnSync(process.execPath, [file], { input, encoding: 'utf8', maxBuffer: 1 << 30, env, timeout: 1_200_000, killSignal: 'SIGKILL' });
  const ms = performance.now() - t0;
  expect(run.status, `the navigate tool ${file}${plant ? ` planted ${plant}` : ''} exits 0: ${(run.stderr ?? '').slice(-1500)}`).toBe(0);
  const answer = JSON.parse((run.stdout ?? '').trim().split('\n').pop() || '{}') as JsonObject;
  const outputs = (answer['outputs'] ?? {}) as Record<string, string>;
  return { outputs: Object.fromEntries(Object.entries(outputs).map(([n, b]) => [n, Buffer.from(b, 'base64')])), refused: typeof answer['refused'] === 'string' ? answer['refused'] : null, ms };
}

export async function outputsOf(params: JsonObject, from: JsonObject, plant?: Plant): Promise<Record<string, Buffer>> {
  const a = await runTool(params, from, plant);
  expect(a.refused, `the navigate tool${plant ? ` planted ${plant}` : ''} doesn't refuse ${show(params, 400)}`).toBeNull();
  expect(Object.keys(a.outputs), 'the navigate tool writes its graph as the output graph').toContain('graph');
  return a.outputs;
}

export async function bakeNav(params: JsonObject, from: JsonObject, version: number, plant?: Plant): Promise<Nav> {
  const g = readNav((await outputsOf(params, from, plant))['graph']!);
  expect(g.version, `with ${show({ links: params['links'] ?? null, tags: params['tags'] ?? null }, 300)} the navigate tool${plant ? ` planted ${plant}` : ''} writes nav.graph@${version}`).toBe(version);
  return g;
}

export interface Level { graph: Nav; shapes: Shapes }
export async function bakeLevel(params: JsonObject, from: JsonObject, plant?: Plant): Promise<Level> {
  const out = await outputsOf(params, from, plant);
  expect(Object.keys(out), `with shapes: true the navigate tool${plant ? ` planted ${plant}` : ''} writes static.shapes@1 as the output ${SHAPES_OUTPUT}`).toContain(SHAPES_OUTPUT);
  return { graph: readNav(out['graph']!), shapes: readShapes(out[SHAPES_OUTPUT]!) };
}

export const logicNaming = (asset: Buffer): JsonObject =>
  logicPiece({ id: LOGIC_ID, writes: { pos: { type: 'vec3', count: 1 } }, init: {}, assets: [asset] });

export interface LevelReach { world: JsonObject; graph: Nav; starts: V3[]; goals: V3[]; level?: { asset: Buffer; piece: JsonObject } }
export function levelReach(a: LevelReach): JsonObject {
  return {
    ...reachCall({ world: a.world, starts: a.starts, goals: a.goals }),
    graph: a.graph.bytes.toString('base64'),
    ...(a.level ? { level: { asset: a.level.asset.toString('base64'), logic: LOGIC_ID }, piece: a.level.piece } : {}),
  };
}

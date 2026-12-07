import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { expect } from 'vitest';
import { assemble, checkCall, onMac, piece, type Program } from '../532/helpers.ts';
import { PLUGIN, TRIPLE, navTool, reachCall, show, type JsonObject, type ReachAsk } from '../183/helpers.ts';
import { readNav, type Kind, type Nav } from './graph.ts';
import type { V3 } from './level.ts';

export { TIMEOUT, physics, prebuild } from '../2009/helpers.ts';
export { bakeLogic, crossingsOf, failuresOf, pairsOf, passedWrong, refusedNaming, samePoint, show, valueNamed } from '../183/helpers.ts';
export type { JsonObject };

export const AC = {
  1: '#271.e9fbf895', 2: '#271.55b6826b', 3: '#271.dc5a473d', 4: '#271.607085ac', 5: '#271.8da956d6',
  6: '#271.9bd8b960', 7: '#271.5bd7882f', 8: '#271.a3b1ce6d', 9: '#271.4fbb9f85', 10: '#271.9d3b54ce',
} as const;

export const PLANT_ENV = 'DEEP_271_PLANT';
export type Plant = 'drop_both_ways' | 'skip_landing_clearance' | 'wall_face_of_top' | 'links_under_nav1' | 'no_air_jump';
export const REACH_PLANT = 'nav_reach_drop_both_ways';

export interface Answer { outputs: Record<string, Buffer>; refused: string | null; ms: number }
export async function runTool(params: JsonObject, from: JsonObject, plant?: Plant, entry?: string): Promise<Answer> {
  const t = await navTool();
  const file = entry ?? join(PLUGIN, t.dir, t.entry);
  const env: NodeJS.ProcessEnv = { ...process.env, DEEP_TARGET_TRIPLE: TRIPLE };
  delete env['DEEP_183_PLANT'];
  delete env[PLANT_ENV];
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

export async function graphBytes(params: JsonObject, from: JsonObject, plant?: Plant): Promise<Buffer> {
  const a = await runTool(params, from, plant);
  expect(a.refused, `the navigate tool${plant ? ` planted ${plant}` : ''} doesn't refuse ${show(params, 400)}`).toBeNull();
  expect(Object.keys(a.outputs), 'the navigate tool writes its graph as the output graph').toContain('graph');
  return a.outputs['graph']!;
}

export async function bakeNav(params: JsonObject, from: JsonObject, version: number, plant?: Plant): Promise<Nav> {
  const g = readNav(await graphBytes(params, from, plant));
  expect(g.version, `with ${show((params as JsonObject)['links'] ?? 'no links', 300)} the navigate tool${plant ? ` planted ${plant}` : ''} writes nav.graph@${version}`).toBe(version);
  return g;
}

export interface Reach271 extends Omit<ReachAsk, 'graph'> { graph: Nav; kinds?: Kind[]; link_overlay?: string; return?: boolean }
export function reach(a: Reach271): JsonObject {
  const { graph, kinds, link_overlay: linkOverlay, return: back, ...rest } = a;
  return {
    ...reachCall({ ...rest, graph: null }),
    graph: graph.bytes.toString('base64'),
    ...(kinds ? { kinds } : {}),
    ...(linkOverlay ? { link_overlay: linkOverlay } : {}),
    ...(back !== undefined ? { return: back } : {}),
  };
}

export interface Stage { step: number; array: string; values: Map<number, number> }
export interface Writes { [name: string]: { type: 'vec3' | 'i32'; count: number } }
export interface Logic { id: string; writes: Writes; init: Record<string, V3[]>; stages: Stage[]; assets: Buffer[] }
const WRITES_AT = 1024;
const ASSETS_AT = 8 * 65536;
const head = `(memory (export "memory") 256 256)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "assets_at") i32 (i32.const ${ASSETS_AT}))`;
const itemOf = (l: Logic, p: Program): JsonObject =>
  piece({ seed: 271, items: { [l.id]: { program: p, writes: l.writes, assets: l.assets, budget: { memory: 16 } } } });

function layoutOf(l: Logic): Map<string, { offset: number; size: number }> {
  const probe = assemble(`nav271_probe_${l.id}`, `(module ${head} (func (export "init") (param $seed i64)) (func (export "step") (param $k i64)))`);
  const [reply] = onMac([checkCall(itemOf(l, probe))]);
  expect(reply?.['ok'], `deep-logic check takes the logic item ${l.id}: ${show(reply)}`).toBe(true);
  const entries = (((reply!['items'] as JsonObject)[l.id] as JsonObject)['layout'] as JsonObject)['entries'] as JsonObject[];
  return new Map(entries.filter((e) => e['region'] === 'writes').map((e) => [String(e['name']), { offset: Number(e['offset']), size: Number(e['size']) }]));
}

export function stagedPiece(l: Logic): JsonObject {
  const at = layoutOf(l);
  const slot = (name: string) => {
    const e = at.get(name);
    if (!e) throw Error(`the layout has no write ${name}`);
    expect(WRITES_AT + e.offset + e.size, `the write ${name} ends before the assets`).toBeLessThanOrEqual(ASSETS_AT);
    return { base: WRITES_AT + e.offset, stride: e.size / l.writes[name]!.count };
  };
  const points = (name: string, values: V3[]): string[] => {
    const { base, stride } = slot(name);
    const op = stride / 3 === 8 ? 'f64' : 'f32';
    return values.flatMap((p, i) => p.map((x, k) => `(${op}.store (i32.const ${base + i * stride + (k * stride) / 3}) (${op}.const ${x}))`));
  };
  const ints = (s: Stage): string[] => {
    const { base, stride } = slot(s.array);
    return [...s.values].map(([i, v]) => `(i32.store (i32.const ${base + i * stride}) (i32.const ${v}))`);
  };
  const init = Object.entries(l.init).flatMap(([n, v]) => points(n, v));
  const steps = l.stages.map((s) => `(if (i64.ge_s (local.get $k) (i64.const ${s.step})) (then ${ints(s).join(' ')}))`);
  const text = `(module ${head}
  (func (export "init") (param $seed i64) ${init.join('\n    ')})
  (func (export "step") (param $k i64) ${steps.join('\n    ')}))`;
  return itemOf(l, assemble(`nav271_${l.id}_${init.length}_${l.stages.length}`, text));
}

export const named = (r: JsonObject, text: string): boolean => JSON.stringify(r).includes(text);

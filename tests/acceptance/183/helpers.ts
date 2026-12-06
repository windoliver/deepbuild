import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect } from 'vitest';
import { REPO, type JsonObject, type JsonValue } from '../2009/helpers.ts';
import { assemble, bakeCall, checkCall, onMac, piece, type Program } from '../532/helpers.ts';
import { readGraph, type Graph } from './graph.ts';
import type { V3 } from './level.ts';

export { TIMEOUT, physics, prebuild } from '../2009/helpers.ts';
export type { JsonObject, JsonValue };

export const AC = {
  1: '#183.78ab093b', 2: '#183.e4e9939c', 3: '#183.158906d3', 4: '#183.97f3ad34', 5: '#183.2cdf92d0',
  6: '#183.d80fe168', 7: '#183.6385cd43', 8: '#183.0f21ebc3', 9: '#183.005ad3a8', 10: '#183.0b7baaf2',
  11: '#183.5cbcc2ce', 12: '#183.8896d8c0', 13: '#183.467142ed',
} as const;

export const KIND = 'navigate';
export const PLUGIN = join(REPO, 'packages', 'jobs', 'asset-tools');
export const TRIPLE = `${process.arch}-${process.platform}`;
export type Plant = 'skip_erosion' | 'skip_climb' | 'skip_slope' | 'raster_list_order_strict' | 'land_mask_all_classes';
export interface NavTool { tool: string; dir: string; entry: string; qualification: JsonObject }

let registered: Promise<NavTool | string> | undefined;
async function registerOnce(): Promise<NavTool | string> {
  const tools: { kind: string; descriptor: JsonObject }[] = [];
  const deep = new Proxy({}, {
    get: (_t, name) => {
      if (name === 'then') return undefined;
      if (name === 'registerJobTool') return async (kind: unknown, d: unknown) => { tools.push({ kind: String(kind), descriptor: JSON.parse(JSON.stringify(d ?? {})) as JsonObject }); };
      return async () => undefined;
    },
  });
  try {
    const plugin = (await import(pathToFileURL(join(PLUGIN, 'index.ts')).href)) as { default?: (d: unknown) => Promise<void> };
    await plugin.default?.(deep);
  } catch (e) {
    return `packages/jobs/asset-tools/index.ts couldn't register its tools: ${e instanceof Error ? e.message : String(e)}`;
  }
  const mine = tools.filter((t) => t.kind === KIND);
  if (mine.length !== 1) return `packages/jobs/asset-tools registers ${mine.length} tools for the job kind ${KIND}, not one; it registers ${tools.map((t) => `${t.kind}: ${String(t.descriptor['tool'])}`).join(', ')}`;
  const d = mine[0]!.descriptor;
  const run = d['run'] as JsonObject | undefined;
  if (typeof run?.['dir'] !== 'string' || typeof run['entry'] !== 'string') return `the ${KIND} tool doesn't run as its own files (run {dir, entry}): ${JSON.stringify(run)}`;
  return { tool: String(d['tool']), dir: run['dir'], entry: run['entry'], qualification: (d['qualification'] ?? {}) as JsonObject };
}
export async function navTool(): Promise<NavTool> {
  const t = await (registered ??= registerOnce());
  expect(typeof t === 'string' ? t : '', `the asset-tools plug-in registers one ${KIND} tool, run by Node from its own folder`).toBe('');
  return t as NavTool;
}

export interface Baked { outputs: Record<string, Buffer>; ms: number; cpuMs: number | null }
export async function bakeRun(params: JsonObject, from: JsonObject, plant?: Plant, timed = false): Promise<Baked> {
  const t = await navTool();
  const entry = join(PLUGIN, t.dir, t.entry);
  const env: NodeJS.ProcessEnv = { ...process.env, DEEP_TARGET_TRIPLE: TRIPLE };
  delete env['DEEP_183_PLANT'];
  if (plant) env['DEEP_183_PLANT'] = plant;
  const input = JSON.stringify({ params, inputs: { from: Buffer.from(JSON.stringify(from)).toString('base64') } });
  const [cmd, args] = timed ? ['/usr/bin/time', ['-p', process.execPath, entry]] : [process.execPath, [entry]];
  const t0 = performance.now();
  const run = spawnSync(cmd, args, { cwd: join(PLUGIN, t.dir), input, encoding: 'utf8', maxBuffer: 1 << 30, env, timeout: 1_200_000, killSignal: 'SIGKILL' });
  const ms = performance.now() - t0;
  const what = `the ${KIND} tool ${t.tool}${plant ? ` planted ${plant}` : ''}`;
  expect(run.status, `${what} exits 0: ${(run.stderr ?? '').slice(-1500)}`).toBe(0);
  const line = (run.stdout ?? '').trim().split('\n').pop() ?? '';
  const answer = JSON.parse(line || '{}') as JsonObject;
  expect(answer['refused'], `${what} doesn't refuse ${JSON.stringify(params).slice(0, 300)}`).toBeUndefined();
  const outputs = (answer['outputs'] ?? {}) as Record<string, string>;
  const times = /user\s+([\d.]+)\s+sys\s+([\d.]+)/m.exec(run.stderr ?? '');
  return { outputs: Object.fromEntries(Object.entries(outputs).map(([n, b]) => [n, Buffer.from(b, 'base64')])), ms, cpuMs: times ? (Number(times[1]) + Number(times[2])) * 1000 : null };
}
export async function bake(params: JsonObject, from: JsonObject, plant?: Plant): Promise<Graph> {
  const { outputs } = await bakeRun(params, from, plant);
  expect(Object.keys(outputs), `the ${KIND} tool writes its graph as the output graph`).toContain('graph');
  return readGraph(outputs['graph']!);
}
export async function bakeClasses(params: JsonObject, from: JsonObject, names: readonly string[], plant?: Plant): Promise<Record<string, Graph>> {
  const { outputs } = await bakeRun(params, from, plant);
  const want = names.map((n) => `graph.${n}`);
  expect(want.filter((n) => !outputs[n]), `the ${KIND} tool writes one graph a class, graph.<class>: it wrote ${Object.keys(outputs).join(', ')}`).toEqual([]);
  return Object.fromEntries(names.map((n) => [n, readGraph(outputs[`graph.${n}`]!)]));
}

export interface ReachAsk {
  world?: JsonObject; plate?: JsonObject; graph?: Graph | null; starts: V3[]; goals: V3[];
  paths?: string[]; overlay?: string; at?: number[]; walker?: string; bake?: JsonObject | null;
}
export function reachCall(a: ReachAsk): JsonObject {
  return {
    call: 'reach',
    ...(a.world ? { world: a.world } : {}),
    ...(a.plate ? { plate: a.plate } : {}),
    ...(a.graph ? { graph: a.graph.bytes.toString('base64') } : {}),
    starts: a.starts.map((p) => [...p]), goals: a.goals.map((p) => [...p]),
    ...(a.paths ? { paths: a.paths } : {}),
    ...(a.overlay ? { overlay: a.overlay } : {}),
    ...(a.at ? { at: a.at } : {}),
    ...(a.walker ? { walker: a.walker } : {}),
    ...(a.bake ? { bake: a.bake } : {}),
  };
}

export const show = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export const listOf = (v: JsonValue | undefined): JsonObject[] => (Array.isArray(v) ? v.filter((x): x is JsonObject => typeof x === 'object' && x !== null && !Array.isArray(x)) : []);
export const failuresOf = (r: JsonObject): JsonObject[] => listOf(r['failures']);
export const pairsOf = (r: JsonObject): JsonObject[] => listOf((r['result'] as JsonObject | undefined)?.['pairs']);
export const crossingsOf = (r: JsonObject): JsonObject[] => listOf((r['result'] as JsonObject | undefined)?.['crossings']);
export const samePoint = (v: JsonValue | undefined, p: readonly number[]): boolean =>
  Array.isArray(v) && v.length === 3 && v.every((x, i) => typeof x === 'number' && Math.abs(x - p[i]!) < 1e-6);

export function passedWrong(r: JsonObject, what: string): string[] {
  const out: string[] = [];
  if (r['ok'] !== true) out.push(`${what}: nav.reach answers ok: true, got ${show(r)}`);
  if (r['verdict'] !== 'PASS') out.push(`${what}: nav.reach passes, got verdict ${show(r['verdict'])}: ${show(r['failures'])}`);
  if (failuresOf(r).length) out.push(`${what}: nav.reach names no failure, got ${show(r['failures'])}`);
  return out;
}

export function refusedNaming(r: JsonObject, values: RegExp[], what: string): string[] {
  const out: string[] = [];
  if (r['verdict'] === 'PASS') out.push(`${what}: nav.reach doesn't pass, got ${show(r)}`);
  if (!(r['ok'] === false || r['verdict'] === 'FAIL')) out.push(`${what}: nav.reach refuses it (ok: false, or verdict FAIL), got ${show(r)}`);
  const text = JSON.stringify(r);
  for (const v of values) if (!v.test(text)) out.push(`${what}: the refusal names ${v.source}: ${show(r)}`);
  return out;
}
export const hexNamed = (hex: string): RegExp => new RegExp(hex);
export const valueNamed = (v: number): RegExp => new RegExp(`(^|[^0-9.])${String(v).replace('.', '\\.')}(?![0-9])`);

export interface Writes { [name: string]: { type: 'vec3' | 'i32'; count: number } }
export interface Logic { id: string; writes: Writes; init: Record<string, V3[] | number[]>; from?: { step: number; array: string; values: Map<number, number> }; assets: Buffer[] }
const MEMORY_PAGES = 256;
const WRITES_AT = 1024;
const ASSETS_AT = 8 * 65536;
const head = (assets: boolean): string => `(memory (export "memory") ${MEMORY_PAGES} ${MEMORY_PAGES})
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))${assets ? `\n  (global (export "assets_at") i32 (i32.const ${ASSETS_AT}))` : ''}`;
const itemOf = (l: Logic, p: Program): JsonObject =>
  piece({ seed: 183, items: { [l.id]: { program: p, writes: l.writes, ...(l.assets.length ? { assets: l.assets } : {}), budget: { memory: 16 } } } });

function entries(l: Logic): { name: string; offset: number; size: number }[] {
  const probe = assemble(`nav183_probe_${l.id}`, `(module ${head(l.assets.length > 0)} (func (export "init") (param $seed i64)) (func (export "step") (param $k i64)))`);
  const [reply] = onMac([checkCall(itemOf(l, probe))]);
  expect(reply?.['ok'], `deep-logic check takes the logic item ${l.id}: ${show(reply)}`).toBe(true);
  const layout = (((reply!['items'] as JsonObject)[l.id] as JsonObject)['layout'] as JsonObject)['entries'] as JsonObject[];
  return layout.filter((e) => e['region'] === 'writes').map((e) => ({ name: String(e['name']), offset: Number(e['offset']), size: Number(e['size']) }));
}

export function logicPiece(l: Logic): JsonObject {
  const at = new Map(entries(l).map((e) => [e.name, e]));
  const stores = (name: string, values: V3[] | number[]): string[] => {
    const e = at.get(name);
    if (!e) throw Error(`the layout has no write ${name}`);
    expect(WRITES_AT + e.offset + e.size, `the write ${name} ends before the assets`).toBeLessThanOrEqual(ASSETS_AT);
    const w = l.writes[name]!;
    const stride = e.size / w.count;
    if (w.type === 'i32') return (values as number[]).flatMap((v, i) => (v === 0 ? [] : [`(i32.store (i32.const ${WRITES_AT + e.offset + i * stride}) (i32.const ${v}))`]));
    const lane = stride / 3;
    const op = lane === 8 ? 'f64' : 'f32';
    return (values as V3[]).flatMap((p, i) => p.map((x, k) => `(${op}.store (i32.const ${WRITES_AT + e.offset + i * stride + k * lane}) (${op}.const ${x}))`));
  };
  const init = Object.entries(l.init).flatMap(([n, v]) => stores(n, v));
  const later = l.from ? stores(l.from.array, (() => { const vs = new Array<number>(l.writes[l.from.array]!.count).fill(0); for (const [i, v] of l.from.values) vs[i] = v; return vs; })()) : [];
  const step = l.from ? `(if (i64.ge_s (local.get $k) (i64.const ${l.from.step})) (then ${later.join(' ')}))` : '';
  const text = `(module ${head(l.assets.length > 0)}
  (func (export "init") (param $seed i64) ${init.join('\n    ')})
  (func (export "step") (param $k i64) ${step}))`;
  return itemOf(l, assemble(`nav183_${l.id}_${init.length}_${later.length}`, text));
}

export function bakeLogic(p: JsonObject, steps: number): { bake: JsonObject; reply: JsonObject } {
  const [reply] = onMac([bakeCall(p, { steps })]);
  expect(reply?.['ok'], `deep-logic bakes the piece: ${show(reply)}`).toBe(true);
  expect(listOf(reply!['traps']), 'the logic item never traps').toEqual([]);
  return { bake: { steps: reply!['steps'] as JsonValue, ranges: reply!['ranges'] as JsonValue }, reply: reply! };
}

export function firstStepHolding(reply: JsonObject, array: string): number {
  const step = listOf(reply['steps']).find((s) => {
    const v = ((s['arrays'] ?? {}) as JsonObject)[array];
    return Array.isArray(v) && v.flat(2).some((x) => x !== 0);
  });
  expect(step, `the bake holds ${array} written at some step`).toBeDefined();
  return Number(step!['step']);
}

export function graphOrFail(bytes: Buffer | undefined, what: string): Graph {
  expect(bytes, `${what}: a graph`).toBeDefined();
  return readGraph(bytes!);
}

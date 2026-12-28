import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
export const DOC = '01JB96D0000000000000000001';
const MIB = 1024 * 1024;

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };

export const show = (v: unknown): string => (JSON.stringify(v) ?? 'undefined').slice(0, 1500);
export const isObject = (v: Json | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const field = (v: Json | undefined, key: string): Json | undefined => (isObject(v) ? v[key] : undefined);
export const list = (v: Json | undefined): Json[] => (Array.isArray(v) ? v : []);

const os = createRequire(import.meta.url)('node:os') as { cpus(): unknown[]; loadavg: () => number[] };

export const cores = (): number => os.cpus().length;

export function pinLoad(): number {
  const pinned = 2 * cores() + 1;
  os.loadavg = () => [pinned, pinned, pinned];
  syncBuiltinESMExports();
  return pinned;
}

export const oneMinuteLoad = (): number => os.loadavg()[0] ?? Number.NaN;

export interface IdleMark { at: number; ticks: unknown }
export interface Verdict { status: string; reason?: string; margin?: number }
export interface Reference { model: string; chip: string; memoryBytes: number }
export interface Load { start: number; end: number }
export interface Benchmark {
  fingerprint(): Record<string, unknown>;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[]; idle: (number | null)[] }): Verdict;
  references: Reference[];
}

export async function benchmark(): Promise<Benchmark> {
  return (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Benchmark;
}

export function fitReference(fp: Record<string, unknown>, references: Reference[]): boolean {
  const mac = references.some((r) => fp['model'] === r.model && fp['chip'] === r.chip && fp['memoryBytes'] === r.memoryBytes);
  const build = fp['macosBuild'];
  return mac && fp['power'] === 'ac' && fp['lowPowerMode'] === false && fp['thermalState'] === 'nominal' && typeof build === 'string' && build !== '';
}

export function release(pkg: string, bin: string): string {
  const args = ['build', '--locked', '--release', '-p', pkg, '--bin', bin];
  // deadline: one release build of a canvas binary; a warm target finishes in seconds
  const run = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, timeout: 480_000 });
  if (run.error || run.status !== 0) throw Error(`BLOCKED: cargo ${args.join(' ')} failed: ${run.error?.message ?? ''} ${(run.stderr ?? '').slice(-3000)}`);
  const path = join(TARGET, 'release', bin);
  if (!existsSync(path)) throw Error(`BLOCKED: cargo ${args.join(' ')} left no ${path}`);
  return path;
}

export interface Ran { status: number | null; stdout: string; stderr: string; error: string }

export function runLine(bin: string, line: JsonObject): Ran {
  // deadline: one canvas process over one scenario line; a hang fails here instead of holding the lane
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(line)}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: 240_000 });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', error: r.error?.message ?? '' };
}

export function answerOf(what: string, r: Ran): JsonObject {
  if (r.error || r.status !== 0) throw Error(`BLOCKED: ${what} exited ${r.status} ${r.error}: ${r.stderr.slice(-2000)}`);
  const last = r.stdout.trim().split('\n').at(-1) ?? '';
  const answer = JSON.parse(last) as Json;
  if (!isObject(answer)) throw Error(`BLOCKED: ${what} answered no object: ${last.slice(0, 1500)}`);
  return answer;
}

const material = (base: number[], roughness: number): JsonObject => ({ kind: 'material@1', params: { base_color: [...base, 1], roughness, metallic: 0 } });
const sun = (): JsonObject => ({ kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-35, 30, 0] } });
const materials = (): Record<string, JsonObject> => ({ bark: material([0.36, 0.25, 0.16], 0.9), leaf: material([0.25, 0.5, 0.18], 0.7) });

export const BARK = 'bark';
export const LEAF = 'leaf';

function sceneDoc(id: string, size: [number, number], items: Record<string, JsonObject>): JsonObject {
  let order = 0;
  const placed: JsonObject = {};
  for (const [key, item] of Object.entries(items)) placed[key] = { ...item, id: key, name: key, order: `a${String(order++).padStart(4, '0')}`, layer: 'main' };
  return { format: 1, id, profile: 'scene', title: id, description: `${id}: a tree budget fixture.`, size, camera: 'cam', seed: 1636,
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'work_product' }, layers: { main: { writer: 'agent:alpha', title: 'Main', order: 'a0' } }, items: placed };
}

export function asAgent(doc: JsonObject): JsonObject {
  const sent = structuredClone(doc);
  delete sent['id'];
  delete sent['layers'];
  const items = sent['items'];
  if (isObject(items)) for (const item of Object.values(items)) if (isObject(item)) delete item['layer'];
  return sent;
}

const tree = (params: JsonObject, more: JsonObject = {}): JsonObject => ({ kind: 'tree@1', params, material: BARK, materials: { leaves: LEAF }, ...more });

export const BUDGET_TREE: JsonObject = { seed: 1636, levels: 4, length: 4, radius: 0.15, split: 4, angle: 40, roll: 30, gravity: 0.3,
  leaves: { per_twig: 6, size: 0.12 }, segments: 12, rings: 10 };

export function budgetDoc(): JsonObject {
  return { ...sceneDoc('tree-budget-1636', [640, 360], { cam: { kind: 'camera@1', params: { projection: 'perspective', position: [7, 5, 14], target: [0, 4, 0], fov: 60, near: 0.5, far: 2000 } },
    sun: sun(), ...materials(), tree: tree(BUDGET_TREE) }), budget: { class: 'showpiece' } };
}

export const INSTANCES = 10_000;
export const VARIANTS = Array.from({ length: 8 }, (_, k) => `variant-${k + 1}`);

export function forestDoc(): JsonObject {
  const pos = Array.from({ length: INSTANCES }, (_, k) => [4 * (k % 100), 0, 4 * Math.floor(k / 100)]);
  const variants: Record<string, JsonObject> = {};
  VARIANTS.forEach((v, k) => {
    variants[v] = tree({ seed: k + 1, levels: 4, length: 4, radius: 0.15, split: 3, angle: 40, roll: 30, gravity: 0.3, leaves: { per_twig: 6, size: 0.12 }, segments: 8, rings: 8 }, { visible: false });
  });
  return sceneDoc('forest-1636', [512, 512], { sun: sun(), ...materials(),
    cam: { kind: 'camera@1', params: { projection: 'orthographic', position: [198, 120, 198], target: [198, 0, 198], view_width: 440, near: 1, far: 300 } },
    ...variants,
    forest: { kind: 'instance@1', params: { of: VARIANTS, ids: pos.map((_, k) => k), proto: pos.map((_, k) => k % VARIANTS.length), pos, yaw: pos.map((_, k) => (k * 137.5) % 360), scale: pos.map(() => 1) } } });
}

export function look(): JsonObject {
  const base = JSON.parse(readFileSync(new URL('./fixtures/look.json', import.meta.url), 'utf8')) as JsonObject;
  const palette = isObject(base['palette']) ? base['palette'] : {};
  const roles = isObject(base['roles']) ? base['roles'] : {};
  return { ...base, id: 'plain-1636-redraft', description: 'A plain physical look for the tree budget fixtures.', basis: 'physical',
    palette: { ...palette, night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', white: '#ffffff' },
    roles: { ...roles, ground: 'night', ink: 'graphite', muted: 'slate' },
    tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ao: 'none', ground_3d: { kind: 'none' } };
}

export function showLine(evidence: string, document: JsonObject, calls: JsonObject[]): JsonObject {
  return { evidence, sessions: { s1: { thread: 'thread-a', name: 'agent-a', process: { pid: 4100, start: 1000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1000 }], panels: { main: { rect: [0, 0, 1280, 720] } },
    docs: { [DOC]: { panel: 'main' } }, calls: [{ call: 'deep_show', session: 's1', doc: DOC, document }, ...calls] };
}

export interface Built { ms: number[]; row: JsonObject }

export function treeBuilds(answer: JsonObject, count: number): Built {
  const replies = list(answer['replies']);
  if (answer['ok'] !== true || field(replies[0], 'outcome') !== 'presented') throw Error(`BLOCKED: deep-show didn't present the budget tree: ${show(answer)}`);
  const rows = replies.slice(1).map((reply, k) => {
    if (field(reply, 'code') !== undefined) throw Error(`BLOCKED: geometry call ${k + 1} refused: ${show(reply)}`);
    const row = list(field(reply, 'items')).find((r) => field(r, 'id') === 'tree');
    if (!isObject(row)) throw Error(`BLOCKED: geometry call ${k + 1} has no tree row: ${show(reply)}`);
    return row;
  });
  if (rows.length !== count) throw Error(`BLOCKED: ${rows.length} geometry replies, not ${count}`);
  const ms = rows.map((row, k) => {
    const v = row['build_ms'];
    if (typeof v !== 'number' || !Number.isFinite(v)) throw Error(`BLOCKED: geometry call ${k + 1}'s tree row has no build_ms: ${show(v)}`);
    return v;
  });
  const first = rows[0];
  if (!first) throw Error('BLOCKED: no tree row');
  return { ms, row: first };
}

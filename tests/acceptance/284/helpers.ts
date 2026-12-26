import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect } from 'vitest';
import {
  REPO, arr, failsNaming, inconclusive, isObject, leasedBuild, none, num, obj, requireMetal, sha256, shown, str, tilde, useBin, useDir, writeAsset, writeJson,
  type JsonObject, type JsonValue,
} from '../526/gpu/helpers.ts';
import { matrixOf, plainLook, runGpu } from '../526-redraft-b/helpers.ts';
import { BONES, type Q, type V3 } from './rig.ts';

export { REPO, arr, failsNaming, inconclusive, isObject, none, num, obj, plainLook, requireMetal, sha256, shown, str, tilde, useBin, useDir, writeAsset, writeJson };
export type { JsonObject, JsonValue };

export const AC = {
  1: 'AC1 #284.1b614933',
  2: 'AC2 #284.69b850e1',
  3: 'AC3 #284.55ee6569',
  4: 'AC4 #284.dbc6b23f',
  5: 'AC5 #284.b2674f51',
  6: 'AC6 #284.7d40396d',
  7: 'AC7 #284.1a8c5511',
  8: 'AC8 #284.9da0562a',
} as const;
export const TIMEOUT = 7_200_000;
export const FLICKS = 705_600_000;
export const ITEM = 'walker';
export const CROWD = Array.from({ length: 8 }, (_, c) => `c${c}`);
export const crowdAt = (c: number): V3 => [(c - 3.5) * 0.9, 0, 0];

export type Planted = 'pose_in_joint_order' | 'pose_from_off_by_one' | 'clip_after_pose' | 'blend_toward_next_step' | 'pose_normalizes_long_quat' | 'palette_uploads_every_item';

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}; this is not a pass`); };

const TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
const WAT_DIR = join(REPO, 'tests', 'acceptance', '545', 'wat');
const WAT_TARGET = join(TARGET, 'acceptance-284-wat');
let assembler = '';
function assemblerBin(): string {
  if (assembler) return assembler;
  const error = leasedBuild(['--manifest-path', join(WAT_DIR, 'Cargo.toml')], WAT_DIR, WAT_TARGET);
  if (error) blocked(`#545's assembler (tests/acceptance/545/wat) didn't build: ${error}`);
  assembler = join(WAT_TARGET, 'debug', 'acceptance-545-wat');
  return assembler;
}

export interface Program { name: string; bytes: Buffer; sha: string }
export interface Table { name: string; slices: number; rows: (readonly (readonly number[])[])[]; schedule: number[][] }
const WRITES_AT = 4096;
const escaped = (b: Buffer): string => Array.from(b, (x) => `\\${x.toString(16).padStart(2, '0')}`).join('');
function rowBytes(row: readonly (readonly number[])[]): Buffer {
  const out = Buffer.alloc(row.length * 32);
  row.forEach((q, i) => q.forEach((v, k) => out.writeDoubleLE(v, 32 * i + 8 * k)));
  return out;
}

export function tableProgram(t: Table): Program {
  const slice = BONES.length * 32;
  const table = WRITES_AT + t.slices * slice;
  const sched = table + t.rows.length * slice;
  const scheduleBytes = Buffer.alloc(t.schedule.length * t.slices * 4);
  t.schedule.forEach((rows, k) => rows.forEach((r, s) => scheduleBytes.writeInt32LE(r, 4 * (k * t.slices + s))));
  const pages = Math.ceil((sched + scheduleBytes.length) / 65_536);
  const text = `(module
  (memory (export "memory") ${pages} ${pages})
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (data (i32.const ${table}) "${escaped(Buffer.concat(t.rows.map(rowBytes)))}")
  (data (i32.const ${sched}) "${escaped(scheduleBytes)}")
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64) (local $row i32) (local $s i32) (local $src i32) (local $dst i32) (local $end i32)
    (local.set $row (i32.wrap_i64 (select (local.get $k) (i64.const ${t.schedule.length - 1}) (i64.lt_u (local.get $k) (i64.const ${t.schedule.length - 1})))))
    (loop $slices
      (local.set $src (i32.add (i32.const ${table}) (i32.mul (i32.load (i32.add (i32.const ${sched}) (i32.shl (i32.add (i32.mul (local.get $row) (i32.const ${t.slices})) (local.get $s)) (i32.const 2)))) (i32.const ${slice}))))
      (local.set $dst (i32.add (i32.const ${WRITES_AT}) (i32.mul (local.get $s) (i32.const ${slice}))))
      (local.set $end (i32.add (local.get $dst) (i32.const ${slice})))
      (loop $words
        (i64.store (local.get $dst) (i64.load (local.get $src)))
        (local.set $src (i32.add (local.get $src) (i32.const 8)))
        (local.set $dst (i32.add (local.get $dst) (i32.const 8)))
        (br_if $words (i32.lt_u (local.get $dst) (local.get $end))))
      (local.set $s (i32.add (local.get $s) (i32.const 1)))
      (br_if $slices (i32.lt_u (local.get $s) (i32.const ${t.slices}))))))
`;
  const dir = mkdtempSync(join(tmpdir(), 'deep-284-wat-'));
  try {
    const file = join(dir, `${t.name}.wat`);
    writeFileSync(file, text);
    const r = spawnSync(assemblerBin(), [dir, file], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (r.status !== 0) blocked(`the assembler refused ${t.name}: ${tilde((r.stderr ?? '').slice(-2000))}`);
    const bytes = readFileSync(join(dir, `${t.name}.wasm`));
    return { name: t.name, bytes, sha: sha256(bytes) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export const storedAt = (t: Table, k: number, slice = 0): Q[] => t.rows[t.schedule[Math.min(k, t.schedule.length - 1)]![slice]!]!.map((q) => [...q] as Q);

export interface File { sha: string; path: string }
export const asFile = (dir: string, bytes: Buffer): File => writeAsset(dir, bytes);

const LAYER = 'alpha-main';
const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Generated by the #284 acceptance suite' };
export const CAMERA: JsonObject = { kind: 'camera@1', params: { projection: 'perspective', position: [2.4, 1.3, 3.4], target: [0, 0.9, 0], fov: 40, near: 0.1, far: 60 } };
export const CROWD_CAMERA: JsonObject = { kind: 'camera@1', params: { projection: 'perspective', position: [0, 2.2, 8.5], target: [0, 0.8, 0], fov: 45, near: 0.1, far: 60 } };
const SKY: JsonObject = { kind: 'sky@1', params: { top: [0.3, 0.4, 0.7, 1], low: [0.7, 0.7, 0.7, 1], ambient_top: [0.3, 0.3, 0.3], ambient_low: [0.1, 0.1, 0.1] } };

export interface Scene {
  id: string; title: string; fps: number; span: string; rig: string; items: Record<string, JsonObject>;
  camera?: JsonObject; clips?: JsonObject; placements?: JsonObject; channels?: JsonObject; drivers?: JsonObject; programs?: Program[];
}
export function sceneDoc(s: Scene): JsonObject {
  const items: Record<string, JsonObject> = { cam: s.camera ?? CAMERA, sky: SKY, ...s.items };
  const stored: JsonObject = {};
  Object.entries(items).forEach(([id, item], k) => { stored[id] = { id, name: id, order: `a${String(k).padStart(4, '0')}`, layer: LAYER, ...item }; });
  return {
    format: 1, id: s.id, profile: 'scene', title: s.title, description: `${s.title}: a #284 acceptance fixture.`, size: [320, 240], seed: 284, camera: 'cam',
    requires: { modules: { scene3d: '^1', logic: '^1' } },
    layers: { [LAYER]: { writer: 'agent:thread-alpha', title: 'Claude Code: the loop', order: 'a0' } },
    transport: { span: s.span, frame_rate: [s.fps, 1] },
    assets: { rig: { sha256: s.rig, kind: 'mesh', license: LICENSE }, ...Object.fromEntries((s.programs ?? []).map((p) => [`${p.name}_program`, { sha256: p.sha, license: LICENSE }])) },
    ...(s.clips ? { clips: s.clips } : {}),
    ...(s.placements ? { placements: s.placements } : {}),
    ...(s.channels ? { channels: s.channels } : {}),
    ...(s.drivers ? { drivers: s.drivers } : {}),
    items: stored,
  };
}

export const logicItem = (p: Program, rate: number, writes: JsonObject): JsonObject => ({ kind: 'logic@1', params: { program: p.sha, step_rate: rate, reads: [], writes } });
export const poseWrite = (count: number, interpolate?: 'linear'): JsonObject => ({ pose: { type: 'quat', count, ...(interpolate ? { interpolate } : {}) } });
export const posed = (rig: string, array: string, from: number, at: V3 = [0, 0, 0]): JsonObject =>
  ({ kind: 'mesh.asset@1', params: { sha256: rig, node: { scene: 0 }, pose: { array, bones: BONES, from, blend: 'replace' } }, at: { pos: at } });
export const unposed = (rig: string, at: V3 = [0, 0, 0]): JsonObject => ({ kind: 'mesh.asset@1', params: { sha256: rig, node: { scene: 0 } }, at: { pos: at } });

export const worldPath = (item: string, bone: string): string => `items/${item}#${bone}/world`;
export const worldPaths = (items: readonly string[]): string[] => items.flatMap((i) => BONES.map((b) => worldPath(i, b)));

export interface View {
  doc: string; files: File[]; fps: number; frames: number; from?: number; evaluate?: string[]; seeks?: [number, number][];
  counts?: boolean; timings?: boolean; size?: [number, number]; look?: JsonObject; capture?: 'every' | number[]; targets?: string[];
}
export const view3d = (v: View): JsonObject => ({
  call: 'view3d', doc: v.doc, look: v.look ?? plainLook(), size: v.size ?? [320, 240], fps: v.fps, from: v.from ?? 0, frames: v.frames,
  assets: Object.fromEntries(v.files.map((f) => [f.sha, f.path])),
  ...(v.evaluate ? { evaluate: v.evaluate } : {}),
  ...(v.seeks ? { seeks: v.seeks.map(([after, to]) => ({ after, to })) } : {}),
  ...(v.counts ? { counts: true } : {}), ...(v.timings ? { timings: true } : {}),
  ...(v.capture ? { capture: v.capture } : {}), ...(v.targets ? { targets: v.targets } : {}),
});
export const writeDoc = (dir: string, doc: JsonObject): string => writeJson(dir, String(doc['id']), doc);

export interface Frame { frame: number; raw: JsonObject; values: JsonObject }
export type Reading = { refused: JsonObject; frames: Frame[] } | { refused: null; frames: Frame[] };
export function readAll(gpu: string, out: string, calls: JsonObject[], planted?: Planted): Reading[] {
  return runGpu(gpu, out, calls, planted).map((r, k): Reading => {
    if (r['code'] === 'unsupported_platform' || r['code'] === 'gpu_unavailable') inconclusive(`view3d reports ${String(r['code'])}`);
    if (r['code'] !== undefined) return { refused: r, frames: [] };
    return {
      refused: null,
      frames: arr(r['frames'], `call ${k}: frames`).map((f, i) => {
        const o = obj(f, `call ${k}: frames[${i}]`);
        return { frame: num(o['frame'], `call ${k}: frames[${i}].frame`), raw: o, values: isObject(o['values']) ? o['values'] : {} };
      }),
    };
  });
}
export const refusal = (r: Reading, what: string): string[] => (r.refused ? [`${what} was refused: ${tilde(shown(r.refused)).slice(0, 800)}`] : []);
export function frameOf(r: Reading, n: number, what: string): Frame | string {
  const f = r.frames.filter((x) => x.frame === n).at(-1);
  return f ?? `${what}: frame ${n} is not in the reply (frames ${r.frames.map((x) => x.frame).slice(0, 30).join(', ')})`;
}
export const worldOf = (f: Frame, item: string, bone: string): number[] | null => matrixOf(f.values[worldPath(item, bone)]);

export function firstFailureNames(failures: readonly string[], name: string, what: string): void {
  expect(failures.length, `${what} fails the criterion's check, but the check found nothing wrong`).toBeGreaterThan(0);
  expect(failures[0], `${what}: the first failure names ${name}; the failures:\n  ${failures.slice(0, 12).join('\n  ')}`).toContain(name);
}

export const load = (): number => loadavg()[0]!;
export const median = (values: readonly number[]): number => { const s = [...values].sort((a, b) => a - b); return s[Math.floor((s.length - 1) / 2)]!; };
export async function judgeLimit(limit: number, runs: number[], loads: { start: number; end: number }[]): Promise<JsonObject> {
  const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as { fingerprint: () => JsonObject; judgeLimit: (o: unknown) => JsonObject };
  return bench.judgeLimit({ limit, runs, fingerprint: bench.fingerprint(), loads });
}

export const TASTE = join(REPO, 'tests', 'acceptance', '284', 'TASTE.json');
export const readTaste = (): JsonValue | null => (existsSync(TASTE) ? (JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue) : null);

import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const ID = '#3979.3b1d1d7a';
export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
export const TEST_TIMEOUT = 5_400_000; // deadline: a cold deep-show build on a busy Mac takes up to an hour, and the runs after it minutes
const RUN_TIMEOUT = 1_200_000; // deadline: one deep-show run of 40 logic steps beside a 2,000-shape world, in a debug build
const BUILD_TIMEOUT = 3_600_000; // deadline: one cargo build of deep-show from cold
const MIB = 1024 * 1024;

export const SERVICE = 'physics.query_sync@1';
export const WORLD = 'level';
export const ASKERS = ['a', 'b'] as const;
export const QUERIES = 500;
export const STEP_K = 30;
export const STEPS = 40;
export const SHAPES = 2000;
export const LIMIT_MS = 1.0;

const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const cargoEnv = (extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv => ({
  ...process.env,
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
  ...extra,
});

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}; this is not a pass`); };
export const show = (v: unknown): string => JSON.stringify(v) ?? String(v);
export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${show(v).slice(0, 400)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is a list, got ${show(v).slice(0, 400)}`).toBe(true);
  return v as JsonValue[];
}
export function int(v: JsonValue | undefined, what: string): number {
  expect(Number.isSafeInteger(v), `${what} is a whole number, got ${show(v)}`).toBe(true);
  return v as number;
}
const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');

function cargo(args: string[], extra: NodeJS.ProcessEnv = {}): void {
  const r = spawnSync('cargo', args, { cwd: REPO, env: cargoEnv(extra), encoding: 'utf8', maxBuffer: 256 * MIB, timeout: BUILD_TIMEOUT, killSignal: 'SIGKILL' });
  if (r.error) blocked(`cargo ${args.join(' ')} could not run: ${r.error.message}`);
  if (r.status !== 0) blocked(`cargo ${args.join(' ')} exited ${r.status}: ${(r.stderr ?? '').slice(-3000)}`);
}

export type Profile = 'debug' | 'release';
const binaries = new Map<Profile, string>();
let binDir = '';
export function deepShow(profile: Profile): string {
  const known = binaries.get(profile);
  if (known) return known;
  cargo(['build', '--locked', ...(profile === 'release' ? ['--release'] : []), '-p', 'deep-show', '--bin', 'deep-show']);
  if (!binDir) binDir = mkdtempSync(join(tmpdir(), 'deep-3979r-bin-'));
  const bin = join(binDir, `deep-show-${profile}`);
  copyFileSync(join(TARGET, profile, 'deep-show'), bin);
  binaries.set(profile, bin);
  return bin;
}
export function dropBinaries(): void {
  if (binDir) rmSync(binDir, { recursive: true, force: true });
  binDir = '';
  binaries.clear();
}

const WAT_DIR = join(REPO, 'tests', 'acceptance', '544', 'wat');
const WAT_TARGET = join(TARGET, 'acceptance-544-wat');
let watBin = '';
function assemble(name: string, text: string): Buffer {
  if (!watBin) {
    cargo(['build', '--locked', '--manifest-path', join(WAT_DIR, 'Cargo.toml')], { CARGO_TARGET_DIR: WAT_TARGET });
    watBin = join(WAT_TARGET, 'debug', 'acceptance-544-wat');
  }
  const dir = mkdtempSync(join(tmpdir(), 'deep-3979r-wat-'));
  try {
    const file = join(dir, `${name}.wat`);
    writeFileSync(file, text);
    const r = spawnSync(watBin, [dir, file], { encoding: 'utf8', maxBuffer: 64 * MIB });
    if (r.status !== 0) throw Error(`the assembler refused ${name}: ${(r.stderr ?? '').slice(-2000)}`);
    return readFileSync(join(dir, `${name}.wasm`));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const REQUEST_BYTES = 160;
const WRITES_AT = 4096;
const REQUESTS_AT = 65_536;
const RESULT_AT = 196_608;

export function rayRequests(turn: number): Buffer {
  const out = Buffer.alloc(REQUEST_BYTES * QUERIES);
  for (let i = 0; i < QUERIES; i++) {
    const at = REQUEST_BYTES * i;
    const t = (2 * Math.PI * (i + turn)) / QUERIES;
    out.writeUInt32LE(0, at);
    out.writeUInt32LE(0, at + 4);
    out.writeUInt32LE(0xffffffff, at + 8);
    out.writeUInt32LE(0, at + 12);
    out.writeDoubleLE(100, at + 16);
    [0, 1, 0].forEach((v, j) => out.writeDoubleLE(v, at + 24 + 8 * j));
    [Math.cos(t), 0, Math.sin(t)].forEach((v, j) => out.writeDoubleLE(v, at + 48 + 8 * j));
  }
  return out;
}

export function asker(name: string, calls: number, turn: number): Buffer {
  const data = Array.from(rayRequests(turn), (x) => `\\${x.toString(16).padStart(2, '0')}`).join('');
  return assemble(name, `
(module
  (import "${SERVICE}" "query" (func $query (param i32 i32)))
  (memory (export "memory") 4 4)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (data (i32.const ${REQUESTS_AT}) "${data}")
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64) (local $i i32) (local $sum i32)
    (if (i64.eq (local.get $k) (i64.const ${STEP_K}))
      (then
        (block $done
          (loop $next
            (br_if $done (i32.ge_u (local.get $i) (i32.const ${calls})))
            (call $query (i32.add (i32.const ${REQUESTS_AT}) (i32.mul (local.get $i) (i32.const ${REQUEST_BYTES}))) (i32.const ${RESULT_AT}))
            (local.set $sum (i32.add (local.get $sum) (i32.load (i32.const ${RESULT_AT}))))
            (local.set $i (i32.add (local.get $i) (i32.const 1)))
            (br $next)))
        (i32.store (i32.const ${WRITES_AT}) (local.get $sum))
        (i32.store (i32.const ${WRITES_AT + 8}) (local.get $i))))))`);
}

export function levelWorld(): JsonObject {
  let a = 3979;
  const next = (): number => { a = (Math.imul(a, 1103515245) + 12345) >>> 0; return a / 4_294_967_296; };
  const bodies: JsonObject = {};
  const pillars = SHAPES - 7;
  for (let i = 0; i < pillars;) {
    const x = -20 + 40 * next();
    const z = -20 + 40 * next();
    if (Math.hypot(x, z) < 1.5) continue;
    bodies[`p${String(i).padStart(4, '0')}`] = { kind: 'static', shapes: [{ shape: 'pillar', contact_material: 'stone' }], pose: { pos: [x, 1, z] } };
    i++;
  }
  for (const [id, shape, pos] of [['w_n', 'ns', [0, 1, 22]], ['w_s', 'ns', [0, 1, -22]], ['w_e', 'ew', [22, 1, 0]], ['w_w', 'ew', [-22, 1, 0]]] as const) {
    bodies[id] = { kind: 'static', shapes: [{ shape, contact_material: 'stone' }], pose: { pos: [...pos] } };
  }
  bodies['ground'] = { kind: 'static', shapes: [{ shape: 'ground', contact_material: 'stone' }], pose: { pos: [0, -0.1, 0] } };
  bodies['ball_1'] = { kind: 'dynamic', shapes: [{ shape: 'ball', contact_material: 'rubber' }], pose: { pos: [0.6, 4, 0.3] } };
  bodies['ball_2'] = { kind: 'dynamic', shapes: [{ shape: 'ball', contact_material: 'rubber' }], pose: { pos: [-0.4, 6, -0.5] } };
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: 120, substeps: 4, gravity: [0, -9.81, 0], seed: 3979, mode: 'dynamic',
    capacity: { bodies: SHAPES, shapes: SHAPES, joints: 0, contacts: 256, particles: 0 },
    backend: { name: 'rapier3d', version: '=0.36.1' },
    contact_materials: { stone: { friction: 0.5, restitution: 0, density: 1000 }, rubber: { friction: 0.8, restitution: 0.6, density: 1000 } },
    shapes: {
      pillar: { kind: 'box', half: [0.2, 1, 0.2] }, ns: { kind: 'box', half: [23, 2, 0.5] }, ew: { kind: 'box', half: [0.5, 2, 23] },
      ground: { kind: 'box', half: [23, 0.1, 23] }, ball: { kind: 'sphere', radius: 0.25 },
    },
    bodies,
  };
}

export function shapeCount(world: JsonObject): number {
  return Object.values(obj(world['bodies'], 'the level bodies')).reduce<number>((n, b) => n + arr(obj(b, 'a body')['shapes'], 'its shapes').length, 0);
}

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by a blind redraft of an acceptance suite.' };
const SESSION = 'sess-3979r';
const DOC = '01JB3979R00000000000000001';

function putEvidence(evidence: string, bytes: Uint8Array): string {
  const h = sha256(bytes);
  mkdirSync(join(evidence, h.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, h.slice(0, 2), h.slice(2)), bytes);
  return h;
}

export function levelScene(evidence: string, programs: Record<string, Buffer>): JsonObject {
  const items: JsonObject = { cam: { id: 'cam', name: 'cam', order: 'a000', kind: 'camera@1', params: { projection: 'perspective', position: [0, 30, 40], target: [0, 0, 0], fov: 40 } } };
  const assets: JsonObject = {};
  Object.entries(programs).forEach(([id, bytes], i) => {
    const sha = putEvidence(evidence, bytes);
    items[id] = {
      id, name: id, order: `a${String(i + 1).padStart(3, '0')}`, kind: 'logic@1',
      params: {
        program: sha, step_rate: 60, services: { [SERVICE]: { max_per_step: QUERIES } },
        writes: { hits: { type: 'i32' }, asked: { type: 'i32' } }, budget: { fuel: 10_000_000 },
      },
    };
    assets[`${id}_program`] = { sha256: sha, license: LICENSE };
  });
  return {
    format: 1, profile: 'scene', title: 'Two askers in a 2,000-shape level', description: 'Two logic items querying a physics world in step k.',
    size: [640, 360], camera: 'cam', seed: 3979, transport: { span: '2s', frame_rate: [60, 1] },
    requires: { modules: { scene3d: '^1', logic: '^1' } }, worlds: { [WORLD]: levelWorld() }, items, assets,
  };
}

export interface Step { step: number; hits: Record<string, number>; asked: Record<string, number>; queryNs: Record<string, number>; worldHash: JsonValue | undefined }
export interface Ran { steps: Step[]; traps: JsonValue[]; worldHandle: JsonValue | undefined }

export function runLevel(bin: string, programs: Record<string, Buffer>, what: string): Ran {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-3979r-ev-'));
  try {
    const scenario = {
      evidence,
      sessions: { [SESSION]: { thread: 'thread-3979r', name: 'Claude Code: query lab', process: { pid: 4979, start: 1_000 } } },
      processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4979, ppid: 1, start: 1_000 }],
      panels: { p1: { rect: [0, 0, 800, 600] } }, docs: { [DOC]: { panel: 'p1' } },
      calls: [
        { call: 'deep_show', session: SESSION, doc: DOC, document: levelScene(evidence, programs), include: ['issues'] },
        { call: 'logic', doc: DOC, steps: STEPS },
      ],
    };
    const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: RUN_TIMEOUT, killSignal: 'SIGKILL' });
    expect(r.error?.message ?? '', `${what}: deep-show run finished`).toBe('');
    expect(r.status, `${what}: deep-show run exits 0; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
    const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
    expect(lines.length, `${what}: one answer line`).toBe(1);
    const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${what}: the answer`);
    expect(answer['ok'], `${what}: the scenario ran: ${show(answer).slice(0, 800)}`).toBe(true);
    const [shown, ran] = arr(answer['replies'], `${what}: replies`).map((x, i) => obj(x, `${what}: reply ${i}`));
    expect(shown?.['outcome'], `${what}: the level is presented: ${show(shown?.['issues'] ?? shown).slice(0, 1500)}`).toBe('presented');
    expect(ran?.['code'], `${what}: the logic call runs, not refuses: ${show(ran).slice(0, 1500)}`).toBeUndefined();
    const perItem = (s: JsonObject, field: string, k: number): Record<string, number> => {
      const m = obj(s[field], `${what}: step ${k}'s ${field}`);
      return Object.fromEntries(ASKERS.map((id) => [id, int(m[id], `${what}: step ${k}'s ${field}.${id}`)]));
    };
    const one = (s: JsonObject, path: string, k: number): number => int(arr(obj(s['arrays'], `${what}: step ${k}'s arrays`)[path], `${what}: step ${k}'s ${path}`)[0], `${what}: step ${k}'s ${path}[0]`);
    const steps = arr(ran!['steps'], `${what}: steps`).map((x, k) => {
      const s = obj(x, `${what}: step ${k}`);
      expect(s['step'], `${what}: step records in order`).toBe(k);
      const hashes = s['world_hashes'];
      return {
        step: k,
        hits: Object.fromEntries(ASKERS.map((id) => [id, one(s, `${id}.hits`, k)])),
        asked: Object.fromEntries(ASKERS.map((id) => [id, one(s, `${id}.asked`, k)])),
        queryNs: perItem(s, 'query_ns', k),
        worldHash: isObject(hashes) ? hashes[WORLD] : undefined,
      };
    });
    expect(steps.length, `${what}: ${STEPS} step records`).toBe(STEPS);
    const handles = isObject(ran!['handles']) && isObject(ran!['handles']['worlds']) ? ran!['handles']['worlds'][WORLD] : undefined;
    return { steps, traps: Array.isArray(ran!['traps']) ? ran!['traps'] : [], worldHandle: handles };
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

export function askersOf(calls: number): Record<string, Buffer> {
  return { a: asker(`asker_a_${calls}`, calls, 0), b: asker(`asker_b_${calls}`, calls, 0.5) };
}

export function askedRunGaps(run: Ran, what: string): string[] {
  const gaps: string[] = [];
  if (run.worldHandle !== 0) gaps.push(`${what}: the level's world handle is ${show(run.worldHandle)}, not the 0 the programs ask`);
  if (run.traps.length) gaps.push(`${what}: traps ${show(run.traps).slice(0, 600)}`);
  const k = run.steps[STEP_K];
  for (const id of ASKERS) {
    if (k?.asked[id] !== QUERIES) gaps.push(`${what}: ${id} made ${k?.asked[id]} synchronous queries in step ${STEP_K}, not ${QUERIES}`);
    if (!((k?.hits[id] ?? 0) >= QUERIES)) gaps.push(`${what}: ${id}'s ${QUERIES} rays inside four walls read ${k?.hits[id]} hits in step ${STEP_K}, under one a ray`);
    if (!((k?.queryNs[id] ?? 0) > 0)) gaps.push(`${what}: step ${STEP_K}'s query_ns.${id} is ${k?.queryNs[id]}, no time read for its queries`);
  }
  return gaps;
}

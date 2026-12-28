import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { cpus, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, type TestContext } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const ON_MAC = process.platform === 'darwin';

const nodeOs: { loadavg: () => number[] } = createRequire(import.meta.url)('node:os');
export const CORES = cpus().length;
export const PLANTED_LOAD = 2 * CORES + 1;
nodeOs.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();
export const oneMinuteLoad = (): number => nodeOs.loadavg()[0]!;

export interface Load { start: number; end: number }
export type Machine = Record<string, unknown>;
export interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string; margin?: number }
interface Reference { name: string; model: string; chip: string; memoryBytes: number; cores: number }
interface Benchmark {
  fingerprint(): Machine;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: (number | null)[] }): Judged;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  references: Reference[];
}
export const benchmark = async (): Promise<Benchmark> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;

export function fitReference(machine: Machine, references: readonly Reference[]): boolean {
  const reference = references.some((r) => machine['model'] === r.model && machine['chip'] === r.chip && machine['memoryBytes'] === r.memoryBytes);
  return reference && machine['power'] === 'ac' && machine['lowPowerMode'] === false && machine['thermalState'] === 'nominal'
    && typeof machine['macosBuild'] === 'string' && machine['macosBuild'] !== '';
}

export function isObject(v: JsonValue | undefined): v is JsonObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
export const brief = (v: JsonValue | undefined, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);

export class Unjudged extends Error {}

const SHOW = 'deep-show';
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const CARGO_ARGS = ['build', '--locked', '--bin', SHOW, '--no-default-features', '--features', 'full'];
const CARGO_ENV = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };

export function useBuild(): () => string {
  let dir = '';
  let made: { bin: string; error: string } | undefined;
  beforeAll(() => {
    if (!ON_MAC) return;
    dir = mkdtempSync(join(tmpdir(), 'deep-457-budgets-bin-'));
    const r = spawnSync('cargo', CARGO_ARGS, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: CARGO_ENV });
    if (r.error) {
      made = { bin: '', error: `BLOCKED cargo could not run: ${r.error.message}` };
      return;
    }
    if (r.status !== 0) {
      const lines = (r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l));
      made = { bin: '', error: `cargo ${CARGO_ARGS.join(' ')} failed:\n${lines.join('\n').slice(-4000)}` };
      return;
    }
    const bin = join(dir, SHOW);
    copyFileSync(join(TARGET, 'debug', SHOW), bin);
    made = { bin, error: '' };
  }, 1_140_000); // deadline: a first dev build of deep-show with its full feature set takes minutes; the lane caps the suite at 20 min
  afterAll(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = '';
  });
  return (): string => {
    if (!made) throw Error('BLOCKED the build of deep-show never ran');
    if (made.error.startsWith('BLOCKED')) throw Error(made.error);
    expect(made.error, `deep-show builds: cargo ${CARGO_ARGS.join(' ')}`).toBe('');
    return made.bin;
  };
}

export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
function putEvidence(root: string, bytes: Uint8Array): string {
  const sha = sha256(bytes);
  mkdirSync(join(root, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(root, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}

const ALPHA = { id: 'sess-alpha', thread: 'thread-alpha', name: 'Claude Code: the loop budgets', process: { pid: 4100, start: 1_000 } } as const;
const SESSIONS: JsonObject = { [ALPHA.id]: { thread: ALPHA.thread, name: ALPHA.name, process: { ...ALPHA.process } } };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 4100, ppid: 3001, start: 1_000 },
];
const PANELS: JsonObject = { main: { rect: [0, 0, 1280, 720] } };
const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
const docId = (n: number): string => ulid('01JB0457D', n);
const claimId = (n: number): string => `claim:${ulid('01JB0457C', n)}`;
const reqId = (n: number): string => `req:${ulid('01JB0457Q', n)}`;
const GOAL = 'A grey block standing in front of a grey wall, held in the middle of the shot.';
const QUIET: JsonObject = { answers: { matches_brief: 'yes', reads_as_modeled: 'yes', mood: 'yes' }, observations: [], findings: [] };

interface Case { doc: JsonObject; requirements: [string, JsonObject][]; brief?: boolean; assets?: Uint8Array[]; replies?: boolean }

function scenarioOf(evidence: string, c: Case, calls: number): JsonObject {
  const doc = docId(1);
  const claim = claimId(1);
  const out: JsonObject = {
    evidence, sessions: SESSIONS, processes: PROCESSES, panels: PANELS,
    docs: { [doc]: { panel: 'main', document: c.doc } },
    claims: {
      [claim]: {
        session: ALPHA.id, deliverables: [doc],
        requirements: c.requirements.map(([id, check]) => ({ id, check })),
        ...(c.brief ? { brief: { goal: GOAL } } : {}),
      },
    },
    calls: Array.from({ length: calls }, () => ({ call: 'verdict', claim })),
  };
  if (c.replies) out['review_model'] = { name: 'stub:457', replies: Array.from({ length: calls }, () => QUIET) };
  return out;
}

function runShow(bin: string, scenario: JsonObject): JsonObject[] {
  const calls = Array.isArray(scenario['calls']) ? scenario['calls'].length : 0;
  const input = `${JSON.stringify(scenario)}\n`;
  const r = spawnSync(bin, ['run'], { cwd: REPO, input, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 300_000, killSignal: 'SIGKILL' }); // deadline: one deep-show process of up to seven verdicts, the 60 s film's the longest; a hung one is stopped by its PID
  if (r.error && (r.error as NodeJS.ErrnoException).code !== 'ETIMEDOUT') throw Error(`BLOCKED deep-show run could not start: ${r.error.message}`);
  expect(r.error, 'deep-show run finished before its deadline').toBeUndefined();
  expect(r.status, `deep-show run exits 0 (${r.signal ?? 'no signal'}); stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, 'deep-show run: one answer line for its one scenario line').toBe(1);
  const out = JSON.parse(lines[0]!) as JsonValue;
  expect(isObject(out) && out['ok'] === true, `deep-show run accepted the scenario: ${brief(out, 3000)}`).toBe(true);
  const replies = (out as JsonObject)['replies'];
  expect(Array.isArray(replies) && replies.length === calls && replies.every(isObject), `deep-show run: one reply per verdict call: ${brief(replies, 2000)}`).toBe(true);
  return replies as JsonObject[];
}

function perCall(bin: string, c: Case, calls: number, read: (reply: JsonObject) => number): number {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-457-budgets-'));
  try {
    for (const bytes of c.assets ?? []) putEvidence(evidence, bytes);
    const started = performance.now();
    const replies = runShow(bin, scenarioOf(evidence, c, calls));
    const wallMs = performance.now() - started;
    const readings = replies.map(read);
    console.log(`the run's ${readings.length} verdicts read ${readings.map((x) => x.toFixed(3)).join(', ')} over its ${wallMs.toFixed(1)} ms`);
    const timed = readings.slice(1);
    return timed.reduce((a, b) => a + b, 0) / timed.length;
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

function rowOf(reply: JsonObject, req: string, what: string): JsonObject {
  const rows = Array.isArray(reply['requirements']) ? reply['requirements'].filter(isObject) : [];
  const found = rows.find((r) => r['id'] === req);
  expect(found, `${what}: the verdict has a row for ${req}: ${brief(reply)}`).toBeDefined();
  return found!;
}

const GPU = ['gpu_unavailable', 'unsupported_platform', 'software_adapter'];
function usable(row: JsonObject, what: string, reading = false): void {
  const blocked = Array.isArray(row['blocked']) ? row['blocked'].filter(isObject) : [];
  const gpu = blocked.map((b) => String(b['code'])).find((code) => GPU.includes(code));
  if (gpu) throw new Unjudged(`${what} could not be drawn on this machine (${gpu})`);
  const result = String(row['result']);
  const elsewhere = row['inconclusive'] ?? row['elsewhere'];
  if ((reading || result === 'INCONCLUSIVE') && elsewhere !== undefined) throw new Unjudged(`${what} was drawn where its pixels hold on no machine: ${brief(elsewhere, 600)}`);
  if (result === 'BLOCKED' || result === 'INVALID') throw Error(`BLOCKED ${what} is ${result}, so its time is no reading: ${brief(row, 2000)}`);
}

function timingOf(row: JsonObject, key: string, what: string, positive = true): number {
  const t = row['timing'];
  const v = isObject(t) ? t[key] : undefined;
  const ok = typeof v === 'number' && Number.isFinite(v) && (positive ? v > 0 : v >= 0);
  expect(ok, `${what}: the row reads timing.${key} as a number${positive ? ' above 0' : ''}, got ${brief(t ?? null)}`).toBe(true);
  return v as number;
}
const resultsOf = (row: JsonObject): JsonObject[] => (Array.isArray(row['results']) ? row['results'].filter(isObject) : []);
const listOf = (v: JsonValue | undefined): JsonValue[] => (Array.isArray(v) ? v : []);

type V3 = [number, number, number];
const LAYER = 'alpha-main';
const SIZE: [number, number] = [640, 360];
const pad = (n: number): string => String(n).padStart(4, '0');
function stored(title: string, items: Record<string, JsonObject>, extra: JsonObject): JsonObject {
  const out: JsonObject = {};
  let k = 0;
  for (const [id, item] of Object.entries(items)) out[id] = { id, name: id, order: `a${pad(k++)}`, layer: LAYER, ...item };
  return {
    format: 1, profile: 'scene', title, description: `${title}: a #457 budget fixture.`,
    layers: { [LAYER]: { writer: `agent:${ALPHA.thread}`, title: ALPHA.name, order: 'a0' } },
    size: [...SIZE], camera: 'cam', ...extra, items: out,
  };
}
const SCENE3D: JsonObject = { modules: { scene3d: '^1' } };
const SKY: JsonObject = { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } };
const camAt = (position: V3, target: V3, near: number): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov: 40, near, far: 200 } });
const box = (size: V3, pos: V3, extra: JsonObject = {}): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, ...extra });
const unlit = (grey: number): JsonObject =>
  ({ kind: 'material@1', params: { base_color: [grey, grey, grey, 1], unlit: true, alpha_mode: 'opaque', alpha: 1, double_sided: true } });

export const ITEMS = 1000;
export const KEPT = Array.from({ length: 10 }, (_, k) => `kept-${k}`);
export const DOORS = 20;
export const SAMPLES = 64;

export function town(): JsonObject {
  const items: Record<string, JsonObject> = { cam: camAt([0, 3, 14], [0, 0.5, 0], 0.1), sky: SKY };
  for (let k = 0; k < DOORS; k++) {
    const wall = `wall-${pad(k)}`;
    items[wall] = { kind: 'arch.wall@1', params: { a: [-50 + 5 * k, -40], b: [-46 + 5 * k, -40], thickness: 0.2, height: 2.7, justify: 'center', outside: 'left', cut_height: 1.2 } };
    items[`door-${pad(k)}`] = { kind: 'arch.opening@1', parent: wall, params: { wall, type: 'door', at_along: 1.5, width: 0.9, height: 2.1, sill: 0 } };
  }
  KEPT.forEach((id, k) => { items[id] = box([0.2, 0.2, 0.2], [-1.125 + 0.25 * k, 0.25, 4]); });
  for (let n = 0; Object.keys(items).length < ITEMS; n++) items[`crate-${pad(n)}`] = box([0.5, 0.5, 0.5], [-15.5 + (n % 32), 0.25, -27 + Math.floor(n / 32)]);
  return stored('A town of 1,000 items', items, { requires: { modules: { scene3d: '^1', building: '^1' } } });
}

export const PARTS = 1000;
export function yard(): JsonObject {
  const items: Record<string, JsonObject> = { cam: camAt([0, 12, 30], [0, 0, 0], 0.1), sky: SKY, floor: box([40, 0.2, 40], [0, -0.1, 0]) };
  for (let n = 0; n < PARTS - 1; n++) items[`block-${pad(n)}`] = box([0.5, 0.5, 0.5], [-18 + (n % 37), 0.25, -13 + Math.floor(n / 37)]);
  return stored('A yard of 1,000 parts', items, { requires: SCENE3D });
}

export const GRID = { cols: 250, rows: 200 } as const;
export const TRIANGLES = 2 * GRID.cols * GRID.rows;
export function gridGlb(): Uint8Array {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (let j = 0; j <= GRID.rows; j++) {
    for (let i = 0; i <= GRID.cols; i++) {
      positions.push(i * 0.01, 0, j * 0.01);
      normals.push(0, 1, 0);
    }
  }
  const at = (i: number, j: number): number => j * (GRID.cols + 1) + i;
  for (let j = 0; j < GRID.rows; j++) {
    for (let i = 0; i < GRID.cols; i++) {
      const a = at(i, j);
      const b = at(i + 1, j);
      const c = at(i + 1, j + 1);
      const d = at(i, j + 1);
      indices.push(a, d, b, b, d, c);
    }
  }
  return glb(positions, normals, indices);
}
export function meshDoc(sha: string): JsonObject {
  return stored('A 100,000-triangle grid', { cam: camAt([1.25, 3, 4], [1.25, 0, 1], 0.1), sky: SKY, grid: { kind: 'mesh.asset@1', params: { sha256: sha, node: 0 } } }, { requires: SCENE3D });
}

function glb(positions: number[], normals: number[], indices: number[]): Uint8Array {
  const floats = (xs: number[]): Buffer => {
    const b = Buffer.alloc(xs.length * 4);
    xs.forEach((v, i) => b.writeFloatLE(v, i * 4));
    return b;
  };
  const pos = floats(positions);
  const nor = floats(normals);
  const ind = Buffer.alloc(indices.length * 4);
  indices.forEach((v, i) => ind.writeUInt32LE(v, i * 4));
  const bin = Buffer.concat([pos, nor, ind]);
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    const k = i % 3;
    lo[k] = Math.min(lo[k]!, Math.fround(positions[i]!));
    hi[k] = Math.max(hi[k]!, Math.fround(positions[i]!));
  }
  const count = positions.length / 3;
  const json = {
    asset: { version: '2.0', generator: 'deepbuild tests/acceptance/457-redraft-4688' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'grid', mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, mode: 4 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count, type: 'VEC3', min: lo, max: hi },
      { bufferView: 1, componentType: 5126, count, type: 'VEC3' },
      { bufferView: 2, componentType: 5125, count: indices.length, type: 'SCALAR' },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: pos.length },
      { buffer: 0, byteOffset: pos.length, byteLength: nor.length },
      { buffer: 0, byteOffset: pos.length + nor.length, byteLength: ind.length },
    ],
    buffers: [{ byteLength: bin.length }],
  };
  let text = Buffer.from(JSON.stringify(json), 'utf8');
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const header = Buffer.alloc(12);
  header.write('glTF', 0, 'ascii');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + text.length + 8 + bin.length, 8);
  const chunk = (body: Buffer, kind: number): Buffer => {
    const h = Buffer.alloc(8);
    h.writeUInt32LE(body.length, 0);
    h.writeUInt32LE(kind, 4);
    return Buffer.concat([h, body]);
  };
  return Buffer.concat([header, chunk(text, 0x4e4f534a), chunk(bin, 0x004e4942)]);
}

export const FILM_SECONDS = 60;
export const PATH_RATE = 30;
export const FILM_SAMPLES = FILM_SECONDS * PATH_RATE + 1;
export function film(): JsonObject {
  const from: V3 = [-6, 1.6, 10];
  const to: V3 = [6, 1.6, 10];
  const items: Record<string, JsonObject> = {
    cam: camAt(from, [0, 1.1, 0], 0.05), sky: SKY,
    floor: box([40, 0.2, 40], [0, -0.1, 0]),
    statue: box([1, 2, 1], [0, 1.1, 0]),
  };
  for (let k = 0; k <= 16; k++) items[`pillar-${pad(k)}`] = box([0.3, 3, 0.3], [-8 + k, 1.5, 11.5]);
  for (let n = 0; n < 80; n++) items[`prop-${pad(n)}`] = box([0.5, 0.5, 0.5], [-4.5 + (n % 10), 0.25, -4 - Math.floor(n / 10)]);
  return stored('A 60 s dolly past a statue', items, {
    requires: SCENE3D,
    transport: { span: `${FILM_SECONDS}s` },
    channels: {
      fly: {
        target: 'items/cam/params/position', type: 'vec3',
        keys: { k0: { t: '0s', value: [...from], interp: 'linear' }, k1: { t: `${FILM_SECONDS}s`, value: [...to], interp: 'linear' } },
      },
    },
    shots: { main: { start: '0s', end: `${FILM_SECONDS}s`, camera: 'cam', move: 'hold', keyed: true } },
  });
}

const FLICKS = 705_600_000;
export const CHECKED_TIMES = [0, FLICKS / 4, FLICKS / 2, (3 * FLICKS) / 4];
export function stage(): JsonObject {
  return stored('A grey block before a grey wall', {
    cam: camAt([0, 1, 6], [0, 1, 0], 0.1), sky: SKY,
    'hero-mat': unlit(0.18), 'wall-mat': unlit(0.18),
    subject: box([1.2, 1.2, 1.2], [0, 1, 0], { material: 'hero-mat' }),
    backdrop: box([12, 8, 0.1], [0, 1, -3], { material: 'wall-mat' }),
  }, { requires: SCENE3D, transport: { span: '1s' }, collections: { hero: { members: ['subject'] } } });
}

const FRAMING = reqId(1);
const SCALE = reqId(2);
const AUDIT = reqId(3);
const SHADING = reqId(4);
const EXPOSURE = reqId(5);
const REVIEW = reqId(6);

function framingRow(reply: JsonObject, what: string): JsonObject {
  const row = rowOf(reply, FRAMING, what);
  usable(row, what);
  return row;
}
function occludedOf(row: JsonObject, what: string): JsonObject[] {
  const first = resultsOf(row)[0];
  const occluded = listOf(first?.['occluded']).filter(isObject);
  expect(occluded.map((o) => o['item']).sort(), `${what}: the occluded share is read for each kept item: ${brief(first ?? null, 1500)}`).toEqual([...KEPT].sort());
  for (const o of occluded) expect(listOf(o['points']).length, `${what}: ${String(o['item'])} is read at ${SAMPLES} sample points`).toBe(SAMPLES);
  return occluded;
}

export function cheapChecks(bin: string): number {
  const c: Case = { doc: town(), requirements: [[FRAMING, { kind: 'camera.framing', keep: [...KEPT] }], [SCALE, { kind: 'scene.scale' }]] };
  return perCall(bin, c, 7, (reply) => {
    const framing = framingRow(reply, 'camera.framing on the 1,000-item town');
    occludedOf(framing, 'camera.framing on the 1,000-item town');
    const scale = rowOf(reply, SCALE, 'scene.scale on the 1,000-item town');
    usable(scale, 'scene.scale on the 1,000-item town');
    expect(resultsOf(scale).length, `scene.scale measured each of the ${DOORS} doors once: ${brief(scale, 1500)}`).toBe(DOORS);
    return timingOf(framing, 'check_ms', 'camera.framing') + timingOf(scale, 'check_ms', 'scene.scale');
  });
}

export function occludedShare(bin: string): number {
  const c: Case = { doc: town(), requirements: [[FRAMING, { kind: 'camera.framing', keep: [...KEPT], occluded_samples: SAMPLES }]] };
  return perCall(bin, c, 7, (reply) => {
    const framing = framingRow(reply, 'camera.framing on the 1,000-item town');
    occludedOf(framing, 'camera.framing on the 1,000-item town');
    return timingOf(framing, 'occluded_ms', 'camera.framing\'s occluded share');
  });
}

export function sceneAudit(bin: string): number {
  const c: Case = { doc: yard(), requirements: [[AUDIT, { kind: 'geometry.audit', scope: 'scene', support: { floating: ['floor'] } }]] };
  return perCall(bin, c, 5, (reply) => {
    const row = rowOf(reply, AUDIT, 'the scene audit of the 1,000-part yard');
    usable(row, 'the scene audit of the 1,000-part yard');
    return (timingOf(row, 'check_ms', 'the scene audit') * 1000) / PARTS;
  });
}

export function shading(bin: string): number {
  const bytes = gridGlb();
  const c: Case = { doc: meshDoc(sha256(bytes)), requirements: [[SHADING, { kind: 'geometry.shading' }]], assets: [bytes] };
  return perCall(bin, c, 7, (reply) => {
    const row = rowOf(reply, SHADING, 'geometry.shading on the grid');
    usable(row, 'geometry.shading on the grid');
    const grid = resultsOf(row).find((r) => r['item'] === 'grid');
    expect(grid?.['triangles'], `geometry.shading counted the grid's ${TRIANGLES} triangles: ${brief(row, 1500)}`).toBe(TRIANGLES);
    return timingOf(row, 'check_ms', 'geometry.shading');
  });
}

export function cameraPaths(bin: string): number {
  const c: Case = { doc: film(), requirements: [[FRAMING, { kind: 'camera.framing', keep: ['statue'] }]] };
  return perCall(bin, c, 2, (reply) => {
    const framing = framingRow(reply, 'camera.framing on the 60 s film');
    const results = resultsOf(framing);
    expect(results.length, `camera.framing read the 60 s shot at ${PATH_RATE} Hz, its start and end among them`).toBe(FILM_SAMPLES);
    const measures = listOf(results[0]?.['paths']).filter(isObject).map((p) => p['measure']);
    expect(measures, `camera.framing lists its camera path readings, clearance among them: ${brief(results[0]?.['paths'], 1500)}`).toContain('clearance');
    return timingOf(framing, 'paths_ms', 'camera.framing\'s camera path measures');
  });
}

export const READBACK_MAX = 8 * 1024;
export function pixelCheck(bin: string): number {
  const c: Case = { doc: stage(), requirements: [[EXPOSURE, { kind: 'render.exposure', subject: 'hero', at_times: [...CHECKED_TIMES] }]] };
  return perCall(bin, c, 7, (reply) => {
    const row = rowOf(reply, EXPOSURE, 'render.exposure on the stage');
    usable(row, 'render.exposure on the stage');
    const times = timingOf(row, 'times', 'render.exposure');
    expect(times, 'render.exposure drew one frame at each of its checked times').toBe(CHECKED_TIMES.length);
    const bytes = timingOf(row, 'readback_bytes', 'render.exposure') / times;
    console.log(`render.exposure read back ${bytes} bytes per checked time`);
    expect(bytes, `render.exposure reads back a few kilobytes per checked time, at most ${READBACK_MAX} bytes`).toBeLessThanOrEqual(READBACK_MAX);
    return timingOf(row, 'gpu_ms', 'render.exposure') / times;
  });
}

export function idView(bin: string): number {
  const c: Case = { doc: stage(), requirements: [[REVIEW, { kind: 'render.review', asks: ['matches_brief', 'reads_as_modeled', 'mood'], keep: ['subject'] }]], brief: true, replies: true };
  return perCall(bin, c, 7, (reply) => {
    const row = rowOf(reply, REVIEW, 'render.review on the stage');
    usable(row, 'render.review on the stage', true);
    const reading = row['reading'];
    const views = isObject(reading) ? listOf(reading['id_views']) : [];
    expect(views.length, `render.review drew one ID view for its one render-back: ${brief(row, 1500)}`).toBe(1);
    return timingOf(row, 'id_view_ms', 'the ID view');
  });
}

export async function budget(ctx: TestContext, what: string, limit: number, unit: string, once: () => number): Promise<void> {
  if (!ON_MAC) {
    ctx.skip(`INCONCLUSIVE not a reference Mac: ${what} counts only on a reference Mac, and this machine runs ${process.platform}`);
    return;
  }
  const b = await benchmark();
  const before = b.fingerprint();
  const runs: number[] = [];
  const idle: (number | null)[] = [];
  const loads: Load[] = [];
  try {
    console.log(`${what}: warm-up run reads ${once().toFixed(4)} ${unit}`);
    for (let k = 0; k < 5; k++) {
      const start = oneMinuteLoad();
      const mark = b.idleMark();
      const started = performance.now();
      const reading = once();
      const wallMs = performance.now() - started;
      idle.push(b.idleSince(mark));
      loads.push({ start, end: oneMinuteLoad() });
      runs.push(reading);
      console.log(`${what}: run ${k + 1} reads ${reading.toFixed(4)} ${unit} over ${wallMs.toFixed(0)} ms, ${idle[k] === null ? 'cores unread' : `${idle[k]} thousandths of a core idle`}, planted load ${loads[k]!.start} to ${loads[k]!.end}`);
    }
  } catch (error) {
    if (error instanceof Unjudged) {
      ctx.skip(`INCONCLUSIVE ${error.message}`);
      return;
    }
    throw error;
  }
  const after = b.fingerprint();
  for (const l of loads) expect(l.start > CORES && l.end > CORES, `the one-minute load the judge could read is planted above the ${CORES} cores: ${JSON.stringify(l)}`).toBe(true);
  const machines = [before, after];
  const verdicts = machines.map((fingerprint) => b.judgeLimit({ limit, runs, fingerprint, loads, idle }));
  console.log(`${what}: runs ${JSON.stringify(runs)} ${unit} against ${limit} ${unit}; idle ${JSON.stringify(idle)}; loads ${JSON.stringify(loads)}; machine ${JSON.stringify(before)}`);
  for (const v of verdicts) console.log(`${what}: ${v.status}${v.reason ? ` (${v.reason})` : ''}`);
  const blocked = verdicts.find((v) => v.status === 'BLOCKED');
  if (blocked) throw Error(`BLOCKED ${what}: ${blocked.reason ?? 'the judge read no runs'}`);
  const failed = verdicts.find((v) => v.status === 'FAIL');
  if (failed) expect.fail(`FAIL ${what}: ${failed.reason ?? ''}; runs ${JSON.stringify(runs)} ${unit} against ${limit} ${unit}`);
  const unsure = verdicts.find((v) => v.status === 'INCONCLUSIVE');
  if (unsure) {
    const fit = machines.every((m) => fitReference(m, b.references));
    const unloaded = idle.every((cores) => cores !== null && cores >= 1000);
    expect(fit && unloaded, `INCONCLUSIVE on a fit reference Mac with every run leaving a core or more idle (${JSON.stringify(idle)}): the judge read the planted load, not the cores: ${unsure.reason ?? ''}`).toBe(false);
    ctx.skip(`INCONCLUSIVE ${unsure.reason ?? ''}; runs ${JSON.stringify(runs)} ${unit} against ${limit} ${unit}`);
    return;
  }
  expect(verdicts.map((v) => v.status), `${what} is within ${limit} ${unit} on all five runs`).toEqual(['PASS', 'PASS']);
}

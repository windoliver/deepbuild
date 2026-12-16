import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const MIB = 1024 * 1024;
export const TIMEOUT = 3_600_000; // deadline: a first build of deep-show takes many minutes on a loaded machine
const SHOW_TIMEOUT = 1_800_000; // deadline: one deep-show run, its export and 600 app steps included, ends well inside the test's hour

export const ID = { play: '#172.36bfe3c1', probe: '#172.4780d9da' } as const;

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: JsonValue | undefined, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${show(v, 400)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${show(v, 400)}`).toBe(true);
  return v as JsonValue[];
}
export function int(v: JsonValue | undefined, what: string): number {
  expect(Number.isSafeInteger(v), `${what} is a whole number, got ${show(v, 200)}`).toBe(true);
  return v as number;
}
export function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v === 'string' && v.length > 0, `${what} is a non-empty string, got ${show(v, 200)}`).toBe(true);
  return v as string;
}
function hex(v: JsonValue | undefined, what: string): string {
  expect(typeof v === 'string' && /^[0-9a-f]{16,64}$/.test(v), `${what} is a hash in lower-case hex, got ${show(v, 200)}`).toBe(true);
  return v as string;
}
const same = (a: JsonValue | undefined, b: JsonValue | undefined): boolean => JSON.stringify(a) === JSON.stringify(b);
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}: ${failures.length} failures, the first: ${failures.slice(0, 12).join(' | ')}`).toEqual([]);
}
export function blocked(reason: string): never {
  return expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}
export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms)); // deadline: each caller bounds its own wait

let built: { bin: string; error: string } | null = null;
export function useShow(): () => string {
  beforeAll(() => {
    if (built) return;
    const args = ['build', '--locked', '-p', 'deep-show', '--bin', 'deep-show'];
    const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
    const r = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * MIB, env, timeout: TIMEOUT - 600_000, killSignal: 'SIGKILL' }); // deadline: the build leaves ten minutes of the hour for the test
    const bin = join(TARGET, 'debug', 'deep-show');
    if (r.error) built = { bin, error: `cargo ${args.join(' ')} could not run: ${r.error.message}` };
    else if (r.status !== 0) built = { bin, error: `cargo ${args.join(' ')} failed: ${(r.stderr ?? '').split('\n').filter((l) => !/Compiling|Blocking|Finished|Download/.test(l)).join('\n').slice(-4000)}` };
    else built = { bin, error: '' };
  }, TIMEOUT);
  return () => {
    expect(built?.error, 'deep-show builds (cargo build --locked -p deep-show --bin deep-show)').toBe('');
    return built!.bin;
  };
}
export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-172r-')); made.push(d); return d; };
}

const SESSION = 'sess-172';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-172', name: 'Claude Code: the web lab', process: { pid: 4300, start: 1_000 } } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 4300, ppid: 1, start: 1_000 }];
export const DOC = '01JB172D000000000000000001';
export function scenario(evidence: string, calls: JsonObject[], planted?: string): JsonObject {
  return { evidence, sessions: SESSIONS, processes: PROCESSES, panels: { p1: { rect: [0, 0, 800, 600] } }, docs: { [DOC]: { panel: 'p1' } }, calls, ...(planted ? { planted } : {}) };
}
export function runShow(bin: string, sc: JsonObject, what: string): JsonObject[] {
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 4096 * MIB, timeout: SHOW_TIMEOUT, killSignal: 'SIGKILL' }); // deadline: SHOW_TIMEOUT bounds one scenario
  const timedOut = (r.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT';
  expect(timedOut, `${what}: deep-show run finished within ${SHOW_TIMEOUT} ms`).toBe(false);
  const stdout = r.stdout ?? '';
  expect(r.status, `${what}: deep-show run exits 0; stdout: ${stdout.slice(0, 800)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one answer line`).toBe(1);
  let parsed: JsonValue;
  try { parsed = JSON.parse(lines[0]!) as JsonValue; } catch { parsed = lines[0]!; }
  const out = obj(parsed, `${what}: the answer`);
  expect(out['ok'], `${what}: deep-show run takes the scenario${sc['planted'] ? ` (planted ${String(sc['planted'])})` : ''}: ${show(out)}`).toBe(true);
  const replies = arr(out['replies'], `${what}: replies`).map((x, i) => obj(x, `${what}: replies[${i}]`));
  expect(replies.length, `${what}: one reply per call`).toBe(arr(sc['calls'], 'calls').length);
  return replies;
}
export function presented(reply: JsonObject | undefined, what: string): void {
  const issues = reply?.['issues'];
  const errors = (Array.isArray(issues) ? issues : []).filter((i) => isObject(i) && i['severity'] === 'error');
  expect(reply?.['outcome'], `${what} is presented: ${show(reply?.['issues'] ?? reply ?? null, 3000)}`).toBe('presented');
  expect(errors.map((e) => show(e, 300)), `${what}: no error issue`).toEqual([]);
}

export const FLICKS = 705_600_000;
export const STEP = FLICKS / 60;
export const STEPS = 600;
export const EVERY = 60;
export const KICK_STEPS: readonly number[] = Array.from({ length: 10 }, (_, j) => 15 + 60 * j);
export const SAMPLE_STEPS: readonly number[] = Array.from({ length: 20 }, (_, m) => 30 * m);
export const kicksBefore = (s: number): number => KICK_STEPS.filter((k) => k < s).length;
export const WORLD = 'lab';
export const LOGIC = 'score';
export const POINTS = `${LOGIC}.points`;
export const READOUT_DATA = 'data/points';
export const labTrack = (): JsonObject[] => KICK_STEPS.map((k) => ({ t: k * STEP, seq: 0, control: 'kick', value: 1, writer: 'you', player: 1 }));

const READS_AT = 1024;
const WRITES_AT = 65_536;
function uleb(n: number): number[] {
  const out: number[] = [];
  let v = n >>> 0;
  do { let b = v & 0x7f; v >>>= 7; if (v !== 0) b |= 0x80; out.push(b); } while (v !== 0);
  return out;
}
function sleb(n: number): number[] {
  const out: number[] = [];
  let v = n | 0;
  for (;;) {
    const b = v & 0x7f;
    v >>= 7;
    if ((v === 0 && (b & 0x40) === 0) || (v === -1 && (b & 0x40) !== 0)) { out.push(b); return out; }
    out.push(b | 0x80);
  }
}
const vec = (items: number[][]): number[] => [...uleb(items.length), ...items.flat()];
const name = (s: string): number[] => { const b = [...Buffer.from(s, 'utf8')]; return [...uleb(b.length), ...b]; };
const section = (id: number, payload: number[]): number[] => [id, ...uleb(payload.length), ...payload];
const body = (code: number[]): number[] => { const b = [0x00, ...code, 0x0b]; return [...uleb(b.length), ...b]; };
export function scoreProgram(): Buffer {
  const i32 = (n: number): number[] => [0x41, ...sleb(n)];
  const step = [...i32(WRITES_AT), ...i32(WRITES_AT), 0x2b, 0x03, 0x00, ...i32(READS_AT), 0x28, 0x02, 0x00, 0xb8, 0xa0, 0x39, 0x03, 0x00];
  const global = (v: number): number[] => [0x7f, 0x00, ...i32(v), 0x0b];
  return Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, ...vec([[0x7e]]), ...vec([])]])),
    ...section(3, vec([[0x00], [0x00]])),
    ...section(5, vec([[0x01, ...uleb(2), ...uleb(2)]])),
    ...section(6, vec([global(READS_AT), global(WRITES_AT)])),
    ...section(7, vec([[...name('memory'), 0x02, 0x00], [...name('init'), 0x00, 0x00], [...name('step'), 0x00, 0x01], [...name('reads_at'), 0x03, 0x00], [...name('writes_at'), 0x03, 0x01]])),
    ...section(10, vec([body([]), body(step)])),
  ]);
}
export function putEvidence(evidence: string, bytes: Uint8Array): string {
  const h = sha256(bytes);
  mkdirSync(join(evidence, h.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, h.slice(0, 2), h.slice(2)), bytes);
  return h;
}

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made at test time by the #172 acceptance tests.' };
export function labDoc(program: string): JsonObject {
  const world: JsonObject = {
    kind: 'physics.world@1', dimensions: 3, step_rate: 60, substeps: 4, gravity: [0, -9.81, 0], seed: 172, mode: 'dynamic',
    capacity: { bodies: 2, shapes: 2, joints: 0, contacts: 16, particles: 0 },
    backend: { name: 'rapier3d', version: '=0.36.1' },
    checkpoint: { every: EVERY },
    contact_materials: { ground: { friction: 0.6, restitution: 0.1, density: 1000 }, leather: { friction: 0.5, restitution: 0.4, density: 80 } },
    shapes: { floor: { kind: 'box', half: [30, 0.1, 30] }, ball: { kind: 'sphere', radius: 0.11 } },
    bodies: {
      floor: { kind: 'static', shapes: [{ shape: 'floor', contact_material: 'ground' }], pose: { pos: [0, -0.1, 0] } },
      ball: { kind: 'dynamic', shapes: [{ shape: 'ball', contact_material: 'leather' }], pose: { pos: [0, 0.11, 0] }, mass: 0.43 },
    },
    inputs: { kick: { kind: 'launch', targets: ['ball'], on: { control: 'kick', each: 'entry' }, data: { linear: [2, 3, 0] } } },
    outputs: { ball: { from: 'ball', read: 'pose', to: 'items/ball/at' } },
  };
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [6, 3, 12], target: [6, 0.5, 0], fov: 40 } },
    ball: { kind: 'mark.box@1', params: { size: [0.22, 0.22, 0.22] } },
    readout: { kind: 'text@1', params: { text: { counter: { source: 'points', tabular: true, format: { group: 'none' } } }, font: 'body', size: 0.4, box: { w: 1.2, h: 0.56 }, widest: '88' }, at: { pos: [0, 2, 0] } },
    [LOGIC]: { kind: 'logic@1', params: { program, step_rate: 60, reads: ['kick'], writes: { points: { type: 'f64', count: 1 } }, checkpoint: { every: EVERY } } },
  };
  const withIds: JsonObject = {};
  Object.entries(items).forEach(([id, item], k) => { withIds[id] = { id, name: id, order: `a${String(k).padStart(3, '0')}`, ...item }; });
  return {
    format: 1, profile: 'scene', title: 'The lab', description: 'The lab: a world, a logic item that keeps score and a readout, a #172 acceptance fixture.',
    size: [640, 360], seed: 172, camera: 'cam', transport: { span: '10s', frame_rate: [60, 1] },
    requires: { modules: { scene3d: '^1', physics: '^1', logic: '^1', input: '^1' } },
    worlds: { [WORLD]: world },
    controls: { kick: { kind: 'press', class: 'document', label: 'Kick', role: 'button' } },
    data: { points: { value: 0, source: LOGIC } },
    drivers: { points: { target: READOUT_DATA, expr: 'p', vars: { p: POINTS } } },
    assets: { score_program: { sha256: program, license: LICENSE } },
    items: withIds,
  };
}
export const showCall = (document: JsonObject): JsonObject => ({ call: 'deep_show', session: SESSION, doc: DOC, document, include: ['issues'] });
export const exportCall = (out: string): JsonObject => ({ call: 'export', doc: DOC, out, video: { codec: 'web' }, track: labTrack() });
export const probeCall = (): JsonObject => ({ call: 'probe', doc: DOC, steps: STEPS, track: labTrack() });

export interface Bundle { out: string; files: Map<string, string>; player: string[]; raw: JsonObject }
export function bundleOf(reply: JsonObject | undefined, out: string, what: string): Bundle {
  const r = obj(reply, what);
  expect(r['outcome'], `${what} is exported: ${show(r, 2000)}`).toBe('exported');
  const receipt = obj(r['receipt'], `${what}: receipt`);
  const files = new Map<string, string>();
  arr(receipt['files'], `${what}: receipt.files`).forEach((f, i) => {
    const o = obj(f, `${what}: receipt.files[${i}]`);
    files.set(str(o['path'], `${what}: receipt.files[${i}].path`), hex(o['sha256'], `${what}: receipt.files[${i}].sha256`));
  });
  const player = obj(receipt['player'], `${what}: receipt.player`);
  const playerFiles = arr(player['files'], `${what}: receipt.player.files`).map((p, i) => str(p, `${what}: receipt.player.files[${i}]`));
  return { out, files, player: playerFiles, raw: receipt };
}
function filesUnder(dir: string): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  if (!existsSync(dir)) return out;
  const walk = (d: string): void => {
    for (const e of readdirSync(d).sort()) {
      const p = join(d, e);
      if (statSync(p).isDirectory()) walk(p);
      else out.set(relative(dir, p).split(sep).join('/'), readFileSync(p));
    }
  };
  walk(dir);
  return out;
}
export function bundleFailures(b: Bundle, shipped?: Bundle): string[] {
  const f: string[] = [];
  const disk = filesUnder(b.out);
  if (!b.files.has('index.html')) f.push('the receipt lists no index.html');
  if (b.player.length === 0) f.push('the receipt names no player file');
  for (const p of b.player) if (!b.files.has(p)) f.push(`the player file ${p} isn't among the receipt's files`);
  for (const [path, want] of b.files) {
    const bytes = disk.get(path);
    if (!bytes) f.push(`the receipt's file ${path} isn't in the bundle`);
    else if (sha256(bytes) !== want) f.push(`the bundle's file ${path} hashes to ${sha256(bytes)}, the receipt says ${want}`);
  }
  for (const path of disk.keys()) if (!b.files.has(path)) f.push(`the bundle holds ${path}, which the receipt doesn't list`);
  if (shipped) {
    for (const p of shipped.player) {
      const want = shipped.files.get(p);
      const bytes = disk.get(p);
      if (!bytes) f.push(`the shipped player file ${p} isn't in this bundle`);
      else if (sha256(bytes) !== want) f.push(`the player file ${p} hashes to ${sha256(bytes)} in this bundle, the shipped player's is ${String(want)}`);
      if (b.files.get(p) !== want) f.push(`this receipt's hash for the player file ${p} is ${String(b.files.get(p))}, the shipped player's is ${String(want)}`);
    }
    if (!same(b.player, shipped.player)) f.push(`this receipt's player files are ${b.player.join(', ')}, the shipped player's ${shipped.player.join(', ')}`);
  }
  return f;
}

export type Hashes = Record<string, Record<string, string>>;
export type Checkpoints = Record<string, Record<string, Record<string, string>>>;
export interface Probe { step: number; stepHash: Hashes; checkpoints: Checkpoints; backend: string; adapter: JsonValue; values: JsonObject }
const MODULES = ['physics', 'logic'] as const;
export function probeOf(v: JsonValue | undefined, what: string): Probe {
  const o = obj(v, what);
  const step = int(o['step'], `${what}.step`);
  const sh = obj(o['step_hash'], `${what}.step_hash`);
  const stepHash: Hashes = {};
  for (const [m, ids] of Object.entries(sh)) {
    stepHash[m] = {};
    for (const [id, h] of Object.entries(obj(ids, `${what}.step_hash.${m}`))) stepHash[m]![id] = hex(h, `${what}.step_hash.${m}.${id}`);
  }
  const ch = obj(o['checkpoint_hashes'], `${what}.checkpoint_hashes`);
  const checkpoints: Checkpoints = {};
  for (const [m, ids] of Object.entries(ch)) {
    checkpoints[m] = {};
    for (const [id, steps] of Object.entries(obj(ids, `${what}.checkpoint_hashes.${m}`))) {
      checkpoints[m]![id] = {};
      for (const [k, h] of Object.entries(obj(steps, `${what}.checkpoint_hashes.${m}.${id}`))) {
        expect(/^\d+$/.test(k), `${what}.checkpoint_hashes.${m}.${id} is keyed by step, got ${k}`).toBe(true);
        checkpoints[m]![id]![k] = hex(h, `${what}.checkpoint_hashes.${m}.${id}.${k}`);
      }
    }
  }
  const backend = typeof o['backend'] === 'string' ? o['backend'] : '';
  return { step, stepHash, checkpoints, backend, adapter: o['adapter'] ?? null, values: obj(o['values'], `${what}.values`) };
}
export function appRecord(reply: JsonObject | undefined, what: string): Probe[] {
  const r = obj(reply, what);
  expect(r['ok'], `${what}: the app's probe call answers ok: ${show(r, 2000)}`).toBe(true);
  const list = arr(r['probes'], `${what}: probes`).map((p, i) => probeOf(p, `${what}: probes[${i}]`));
  expect(list.length, `${what}: one probe per state, after 0 to ${STEPS} steps`).toBe(STEPS + 1);
  list.forEach((p, s) => expect(p.step, `${what}: probes[${s}].step`).toBe(s));
  return list;
}
export function appFailures(app: readonly Probe[]): string[] {
  const f: string[] = [];
  const last = app[STEPS]!;
  for (const [m, id] of [['physics', WORLD], ['logic', LOGIC]] as const) {
    if (!last.stepHash[m]?.[id]) f.push(`the app's step hash after ${STEPS} steps has no ${m} ${id}`);
    for (let c = EVERY; c < STEPS; c += EVERY) if (!last.checkpoints[m]?.[id]?.[String(c)]) f.push(`the app's ${m} ${id} has no checkpoint at step ${c}`);
  }
  for (const s of SAMPLE_STEPS.filter((k) => k > 0)) {
    const v = app[s]!.values;
    if (v[POINTS] !== kicksBefore(s)) f.push(`the app's ${POINTS} after ${s} steps is ${show(v[POINTS] ?? null)}, not ${kicksBefore(s)}, the kicks before it`);
    if (v[READOUT_DATA] !== kicksBefore(s)) f.push(`the app's ${READOUT_DATA}, the readout's value, after ${s} steps is ${show(v[READOUT_DATA] ?? null)}, not ${kicksBefore(s)}`);
  }
  return f;
}
export function checkpointFailures(where: string, got: Probe, want: Probe, upTo: number): string[] {
  const f: string[] = [];
  for (const m of MODULES) {
    const ids = new Set([...Object.keys(got.checkpoints[m] ?? {}), ...Object.keys(want.checkpoints[m] ?? {})]);
    for (const id of ids) {
      const g = got.checkpoints[m]?.[id] ?? {};
      const w = want.checkpoints[m]?.[id] ?? {};
      const steps = new Set([...Object.keys(g), ...Object.keys(w)].filter((k) => Number(k) <= upTo));
      for (const k of [...steps].sort((a, b) => Number(a) - Number(b))) {
        if (g[k] !== w[k]) f.push(`${where}: ${m} ${id}'s full-state hash at checkpoint ${k} is ${String(g[k])}, the reference's ${String(w[k])}`);
      }
    }
  }
  return f;
}
export function probeFailures(where: string, got: Probe, want: Probe): string[] {
  const f: string[] = [];
  if (got.step !== want.step) return [`${where}: the player is at step ${got.step}, the reference at ${want.step}`];
  for (const m of MODULES) {
    const ids = new Set([...Object.keys(got.stepHash[m] ?? {}), ...Object.keys(want.stepHash[m] ?? {})]);
    for (const id of ids) {
      const g = got.stepHash[m]?.[id];
      const w = want.stepHash[m]?.[id];
      if (g !== w) f.push(`${where}: ${m} ${id}'s step hash is ${String(g)}, the app's ${String(w)}`);
    }
  }
  const keys = new Set([...Object.keys(got.values), ...Object.keys(want.values)]);
  for (const k of keys) if (!same(got.values[k], want.values[k])) f.push(`${where}: value ${k} is ${show(got.values[k] ?? null, 200)}, the app's ${show(want.values[k] ?? null, 200)}`);
  return [...f, ...checkpointFailures(where, got, want, got.step)];
}
export function against(where: string, got: Probe, app: readonly Probe[]): string[] {
  const want = app[got.step];
  if (!want) return [`${where}: the player is at step ${got.step}, past the app's ${app.length - 1} steps`];
  return probeFailures(where, got, want);
}
export function coverageFailures(where: string, p: Probe, upTo: number): string[] {
  const f: string[] = [];
  for (const [m, id] of [['physics', WORLD], ['logic', LOGIC]] as const) {
    for (let c = EVERY; c <= upTo; c += EVERY) if (!p.checkpoints[m]?.[id]?.[String(c)]) f.push(`${where}: ${m} ${id} has no full-state hash at checkpoint ${c}`);
  }
  return f;
}
export const nextCheckpoint = (s: number): number => EVERY * (Math.floor(s / EVERY) + 1);

export interface Lab { bundle: Bundle; app: Probe[]; evidence: string }
export function exportLab(bin: string, dir: string, what: string, withApp = true): Lab {
  const evidence = join(dir, 'evidence');
  const program = putEvidence(evidence, scoreProgram());
  const document = labDoc(program);
  const out = join(dir, 'bundle');
  const [shown, exported] = runShow(bin, scenario(evidence, [showCall(document), exportCall(out)]), `${what}: the web export`);
  const bundle = bundleOf(exported, out, `${what}: the lab's export with video.codec web`);
  presented(shown, `${what}: the lab`);
  if (!withApp) return { bundle, app: [], evidence };
  const [, probed] = runShow(bin, scenario(evidence, [showCall(document), probeCall()]), `${what}: the app's run`);
  const app = appRecord(probed, `${what}: the app's run of the lab's track`);
  none(appFailures(app), `${what}: the app's run has both modules' checkpoints and keeps score`);
  return { bundle, app, evidence };
}
export function plantedBundle(bin: string, dir: string, evidence: string, planted: string, what: string): Bundle {
  const document = labDoc(sha256(scoreProgram()));
  const out = join(dir, `bundle-${planted}`);
  const [, exported] = runShow(bin, scenario(evidence, [showCall(document), exportCall(out)], planted), `${what}: the export under ${planted}`);
  return bundleOf(exported, out, `${what}: the lab's export under ${planted}`);
}

export function referenceMac(): void {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') blocked(`this host is ${process.platform} ${process.arch}; the app's readings are compared on the reference Mac, macOS arm64`);
}

export interface Served { path: string; status: number; sha: string }
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json',
  '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};
function typeOf(path: string, bytes: Buffer): string {
  const byExt = TYPES[extname(path).toLowerCase()];
  if (byExt) return byExt;
  if (bytes.length >= 4 && bytes[0] === 0x00 && bytes[1] === 0x61 && bytes[2] === 0x73 && bytes[3] === 0x6d) return 'application/wasm';
  if (!bytes.includes(0) && Buffer.from(bytes.toString('utf8'), 'utf8').equals(bytes)) return 'text/javascript';
  return 'application/octet-stream';
}
export class BundleServer {
  private constructor(private readonly server: Server, readonly origin: string, readonly served: Served[]) {}
  static async start(root: string): Promise<BundleServer> {
    const base = resolve(root);
    const log: Served[] = [];
    const server = createServer((req, res) => {
      const path = decodeURIComponent(new URL(req.url ?? '/', 'http://127.0.0.1').pathname).replace(/^\/+/, '') || 'index.html';
      const file = resolve(base, path);
      if (!(file === base || file.startsWith(base + sep)) || !existsSync(file) || !statSync(file).isFile()) {
        log.push({ path, status: 404, sha: '' });
        res.writeHead(404).end();
        return;
      }
      const bytes = readFileSync(file);
      log.push({ path, status: 200, sha: sha256(bytes) });
      res.writeHead(200, { 'content-type': typeOf(path, bytes), 'cache-control': path === 'index.html' ? 'no-cache' : 'max-age=31536000' }).end(bytes);
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', () => done()));
    return new BundleServer(server, `http://127.0.0.1:${(server.address() as AddressInfo).port}`, log);
  }
  async stop(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise<void>((done) => this.server.close(() => done()));
  }
}
export function servedFailures(server: BundleServer, b: Bundle): string[] {
  const f: string[] = [];
  for (const s of server.served) {
    if (s.path === 'favicon.ico' && s.status === 404 && !b.files.has(s.path)) continue;
    const want = b.files.get(s.path);
    if (want === undefined) f.push(`the page asked for ${s.path}, which the receipt doesn't list (answered ${s.status})`);
    else if (s.sha !== want) f.push(`the page was served ${s.path} hashing to ${s.sha}, the receipt says ${want}`);
  }
  const asked = new Set(server.served.filter((s) => s.status === 200).map((s) => s.path));
  for (const path of b.files.keys()) if (!asked.has(path)) f.push(`the page never loaded the receipt's file ${path}`);
  return f;
}

type Message = { id?: number; method?: string; params?: Record<string, unknown>; result?: Record<string, unknown>; error?: { message: string }; sessionId?: string };
class Protocol {
  private n = 0;
  private readonly pending = new Map<number, { done: (r: Record<string, unknown>) => void; fail: (e: Error) => void }>();
  private readonly listeners: { session: string; method: string; on: (p: Record<string, unknown>) => void }[] = [];
  private constructor(private readonly ws: WebSocket) {
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(String(ev.data)) as Message;
      if (m.id !== undefined) {
        const p = this.pending.get(m.id);
        this.pending.delete(m.id);
        if (m.error) p?.fail(Error(m.error.message)); else p?.done(m.result ?? {});
      } else if (m.method) for (const l of this.listeners) if (l.session === (m.sessionId ?? '') && l.method === m.method) l.on(m.params ?? {});
    });
  }
  static async connect(url: string): Promise<Protocol> {
    const ws = new WebSocket(url);
    await new Promise<void>((done, fail) => { ws.addEventListener('open', () => done()); ws.addEventListener('error', () => fail(Error(`no DevTools connection at ${url}`))); });
    return new Protocol(ws);
  }
  send(method: string, params: Record<string, unknown> = {}, session = '', timeoutMs = 60_000): Promise<Record<string, unknown>> { // deadline: a DevTools command that never answers fails, naming it
    const id = ++this.n;
    return new Promise((done, fail) => {
      const timer = setTimeout(() => { this.pending.delete(id); fail(Error(`${method}: no answer within ${timeoutMs} ms`)); }, timeoutMs); // deadline: timeoutMs, per command
      this.pending.set(id, { done: (r) => { clearTimeout(timer); done(r); }, fail: (e) => { clearTimeout(timer); fail(e); } });
      this.ws.send(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) }));
    });
  }
  on(session: string, method: string, on: (p: Record<string, unknown>) => void): void { this.listeners.push({ session, method, on }); }
  close(): void { this.ws.close(); }
}

export const CHROME = process.env['CHROME_BIN'] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const CHROME_ARGS = [
  '--headless=new', '--remote-debugging-port=0', '--window-size=1280,720', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
  '--use-mock-keychain', '--password-store=basic', '--disable-background-networking', '--disable-component-update',
  '--enable-unsafe-webgpu', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--autoplay-policy=no-user-gesture-required',
];
const PLAYER = `document.querySelector('deep-player')`;
const READY_MS = 60_000; // deadline: a player that isn't ready a minute after its page opens fails, naming it
const PLAY_MS = 300_000; // deadline: playing the 10 s lab, in real time, ends within five minutes or fails
const SEEKS_MS = 1_200_000; // deadline: 600 seeks in one page end within twenty minutes or fail

export class WebPage {
  readonly requests: string[] = [];
  constructor(private readonly cdp: Protocol, private readonly session: string, readonly target: string) {}
  async evaluate<T>(expression: string, timeoutMs = 60_000): Promise<T> { // deadline: one script in the page, bounded per call
    const r = await this.cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, this.session, timeoutMs); // deadline: timeoutMs, the caller's bound on this script
    const thrown = r['exceptionDetails'] as { text?: string; exception?: { description?: string } } | undefined;
    if (thrown) throw Error(`a script in the page threw: ${thrown.text ?? ''} ${thrown.exception?.description ?? ''}`);
    return (r['result'] as { value?: T } | undefined)?.value as T;
  }
  async navigate(url: string): Promise<void> { await this.cdp.send('Page.navigate', { url }, this.session); }
  async loaded(url: string, what: string): Promise<void> {
    const until = Date.now() + READY_MS; // deadline: READY_MS
    let ok = false;
    while (!ok && Date.now() < until) {
      ok = await this.evaluate<boolean>(`location.href === ${JSON.stringify(url)} && document.readyState === 'complete'`).catch(() => false);
      if (!ok) await sleep(100); // deadline: polled within READY_MS
    }
    if (!ok) blocked(`${what}: ${url} didn't load within ${READY_MS} ms`);
  }
  async waitReady(what: string): Promise<void> {
    const until = Date.now() + READY_MS; // deadline: READY_MS
    let ready = false;
    while (!ready && Date.now() < until) {
      ready = await this.evaluate<boolean>(`(() => { const p = ${PLAYER}; return !!p && p.ready === true; })()`).catch(() => false);
      if (!ready) await sleep(100); // deadline: polled within READY_MS
    }
    expect(ready, `${what}: the page's <deep-player> reports ready within ${READY_MS} ms`).toBe(true);
  }
  async probe(what: string): Promise<Probe> {
    return probeOf(await this.evaluate<JsonValue>(`JSON.parse(JSON.stringify(${PLAYER}.probe()))`), what);
  }
  async seekEach(seconds: readonly number[], what: string): Promise<Probe[]> {
    const raw = await this.evaluate<JsonValue>(`(async () => {
      const p = ${PLAYER}; const out = [];
      for (const t of ${JSON.stringify(seconds)}) {
        await new Promise((done) => { p.addEventListener('timeupdate', () => done(), { once: true }); p.currentTime = t; });
        out.push(JSON.parse(JSON.stringify(p.probe())));
      }
      return out; })()`, SEEKS_MS); // deadline: SEEKS_MS
    return arr(raw, `${what}: probes`).map((v, i) => probeOf(v, `${what}: the probe after seeking to ${seconds[i]} s`));
  }
  async playSampling(what: string): Promise<Probe[]> {
    const raw = await this.evaluate<JsonValue>(`(async () => {
      const p = ${PLAYER}; const rec = []; let going = true;
      const ended = new Promise((done) => p.addEventListener('ended', () => done(), { once: true }));
      const frame = () => { if (!going) return; rec.push(JSON.parse(JSON.stringify(p.probe()))); requestAnimationFrame(frame); };
      p.play(); requestAnimationFrame(frame);
      await ended; going = false; rec.push(JSON.parse(JSON.stringify(p.probe())));
      return rec; })()`, PLAY_MS); // deadline: PLAY_MS
    return arr(raw, `${what}: probes`).map((v, i) => probeOf(v, `${what}: the probe at frame ${i}`));
  }
  async playToEnd(): Promise<void> {
    await this.evaluate<boolean>(`(async () => {
      const p = ${PLAYER};
      const ended = new Promise((done) => p.addEventListener('ended', () => done(), { once: true }));
      p.play(); await ended; return true; })()`, PLAY_MS); // deadline: PLAY_MS
  }
  async playPast(step: number, what: string): Promise<Probe> {
    const raw = await this.evaluate<JsonValue>(`(async () => {
      const p = ${PLAYER};
      await new Promise((done) => { const frame = () => { if (p.probe().step > ${step}) { p.pause(); done(); } else requestAnimationFrame(frame); }; p.play(); requestAnimationFrame(frame); });
      return JSON.parse(JSON.stringify(p.probe())); })()`, PLAY_MS); // deadline: PLAY_MS
    return probeOf(raw, what);
  }
  outside(origin: string): string[] {
    return this.requests.filter((u) => !/^(data|blob|about):/.test(u) && !u.startsWith(`${origin}/`));
  }
  async close(): Promise<void> { await this.cdp.send('Target.closeTarget', { targetId: this.target }).catch(() => undefined); }
}

export class Headless {
  private readonly pages: WebPage[] = [];
  private constructor(private readonly chrome: ChildProcess, private readonly cdp: Protocol, private readonly profile: string) {}
  static async open(): Promise<Headless> {
    if (!existsSync(CHROME)) blocked(`no Google Chrome at ${CHROME} (set CHROME_BIN); the lab is played in headless Chrome`);
    const profile = mkdtempSync(join(tmpdir(), 'deep-172r-chrome-'));
    const chrome = spawn(CHROME, [...CHROME_ARGS, `--user-data-dir=${profile}`, 'about:blank'], { detached: true, stdio: 'ignore' });
    const portFile = join(profile, 'DevToolsActivePort');
    const until = Date.now() + 60_000; // deadline: Chrome opens its DevTools port within a minute or the test is BLOCKED
    while (!existsSync(portFile) || readFileSync(portFile, 'utf8').split('\n').length < 2) {
      if (Date.now() > until || chrome.exitCode !== null) { stop(chrome, profile); blocked(`${CHROME} opened no DevTools port within 60 s (exit ${String(chrome.exitCode)})`); }
      await sleep(100); // deadline: polled within the minute above
    }
    const [port, path] = readFileSync(portFile, 'utf8').split('\n');
    let cdp: Protocol;
    try { cdp = await Protocol.connect(`ws://127.0.0.1:${port!.trim()}${path!.trim()}`); } catch (e) { stop(chrome, profile); blocked((e as Error).message); }
    return new Headless(chrome, cdp, profile);
  }
  async page(): Promise<WebPage> {
    const { targetId } = await this.cdp.send('Target.createTarget', { url: 'about:blank' }) as { targetId: string };
    const { sessionId } = await this.cdp.send('Target.attachToTarget', { targetId, flatten: true }) as { sessionId: string };
    const web = new WebPage(this.cdp, sessionId, targetId);
    this.cdp.on(sessionId, 'Network.requestWillBeSent', (p) => web.requests.push(String((p['request'] as { url?: string } | undefined)?.url ?? '')));
    await this.cdp.send('Network.enable', {}, sessionId);
    await this.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false }, sessionId);
    await this.cdp.send('Page.enable', {}, sessionId);
    await this.cdp.send('Runtime.enable', {}, sessionId);
    this.pages.push(web);
    return web;
  }
  async webgpu(server: BundleServer): Promise<void> {
    const web = await this.page();
    await web.navigate(`${server.origin}/webgpu-gate`);
    await web.loaded(`${server.origin}/webgpu-gate`, 'the WebGPU gate');
    const problem = await web.evaluate<string>(`(async () => {
      if (!navigator.gpu) return 'navigator.gpu is missing';
      const a = await navigator.gpu.requestAdapter();
      return a ? '' : 'navigator.gpu.requestAdapter() gave no adapter'; })()`);
    await web.close();
    server.served.splice(0);
    if (problem) blocked(`headless Chrome offers no WebGPU here: ${problem}`);
  }
  async player(server: BundleServer, what: string): Promise<WebPage> {
    const web = await this.page();
    await web.navigate(`${server.origin}/index.html`);
    await web.waitReady(what);
    return web;
  }
  async close(): Promise<void> {
    for (const p of this.pages.splice(0)) await p.close();
    await this.cdp.send('Browser.close', {}, '', 5_000).catch(() => undefined); // deadline: Chrome closes within 5 s, then is stopped by its PID
    this.cdp.close();
    stop(this.chrome, this.profile);
  }
}
function stop(chrome: ChildProcess, profile: string): void {
  if (chrome.pid && chrome.exitCode === null) { try { process.kill(-chrome.pid, 'SIGKILL'); } catch { void 0; } }
  rmSync(profile, { recursive: true, force: true });
}

export async function inChrome<T>(bundle: Bundle, run: (browser: Headless, server: BundleServer) => Promise<T>): Promise<T> {
  const server = await BundleServer.start(bundle.out);
  try {
    const browser = await Headless.open();
    try {
      await browser.webgpu(server);
      return await run(browser, server);
    } finally { await browser.close(); }
  } finally { await server.stop(); }
}

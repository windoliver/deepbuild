import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
type Vec3 = [number, number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUST_BINS = ['/opt/homebrew/opt/rustup/bin', join(process.env['HOME'] ?? '/', '.cargo', 'bin')].filter((d) => existsSync(d));
const CARGO_ENV: NodeJS.ProcessEnv = {
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  ...(RUST_BINS.length ? { PATH: `${RUST_BINS.join(':')}:${process.env['PATH'] ?? ''}` } : {}),
};
const MIB = 1024 * 1024;

export const TIMEOUT = 3_600_000;
const BUILD_TIMEOUT = 4 * TIMEOUT;
export const CRITERION = '#6199.0876e71f';

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: JsonValue | undefined, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${show(v)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${show(v)}`).toBe(true);
  return v as JsonValue[];
}
export function num(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a finite number, got ${show(v)}`).toBe(true);
  return v as number;
}
function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string, got ${show(v)}`).toBe('string');
  return v as string;
}
const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 40).join('\n  ')}`).toEqual([]);
}

function build(to: string): string {
  const args = ['build', '--locked', '-p', 'deep-show', '--bin', 'deep-show'];
  const r = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV } });
  if (r.error) return (r.error as NodeJS.ErrnoException).code === 'ENOENT' ? 'BLOCKED: cargo is not on this machine, so deep-show cannot be built; this is not a pass' : `cargo could not run: ${r.error.message}`;
  if (r.status !== 0) return `cargo ${args.join(' ')} failed:\n${(r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Checking|Finished|Download|Updating|Locking/.test(l)).join('\n').slice(-4000)}`;
  copyFileSync(join(TARGET, 'debug', 'deep-show'), to);
  return '';
}

export function useShow(): () => string {
  let dir = '';
  let made: { bin: string; error: string } | undefined;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-6199-bin-'));
    const bin = join(dir, 'deep-show');
    made = { bin, error: build(bin) };
  }, BUILD_TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(made?.error, 'deep-show builds (cargo build --locked -p deep-show --bin deep-show)').toBe('');
    return made!.bin;
  };
}

export function useFolders(): () => string {
  const made: string[] = [];
  afterAll(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-6199-')); made.push(d); return d; };
}

const SESSION = 'sess-6199';
export const DOC = '01JB6199SAVE00000000000001';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-6199', name: 'Test agent: a save of a world logic launches', process: { pid: 4199, start: 1_000 } } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 4199, ppid: 1, start: 1_000 }];

export function runShow(bin: string, evidence: string, calls: JsonObject[], what: string): JsonObject[] {
  const sc = { evidence, sessions: SESSIONS, processes: PROCESSES, panels: { p1: { rect: [0, 0, 800, 600] } }, docs: { [DOC]: { panel: 'p1' } }, calls };
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 4096 * MIB, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL' });
  const code = (r.error as NodeJS.ErrnoException | undefined)?.code;
  expect(code === 'ETIMEDOUT' ? 'timed out' : '', `${what}: deep-show run finished within its timeout`).toBe('');
  if (r.error && code !== 'EPIPE') throw Error(`${what}: ${r.error.message}`);
  const stdout = r.stdout ?? '';
  expect(r.status, `${what}: deep-show run exits 0; stdout: ${stdout.slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one answer line`).toBe(1);
  const out = obj(JSON.parse(lines[0]!) as JsonValue, `${what}: the answer`);
  expect(out['ok'], `${what}: deep-show run takes the scenario: ${show(out, 3000)}`).toBe(true);
  const replies = arr(out['replies'], `${what}: replies`).map((x, i) => obj(x, `${what}: replies[${i}]`));
  expect(replies.length, `${what}: one reply per call`).toBe(calls.length);
  return replies;
}

const present = (document: JsonObject): JsonObject => ({ call: 'deep_show', session: SESSION, doc: DOC, document, include: ['issues'] });
function presented(reply: JsonObject | undefined, what: string): void {
  const r = obj(reply, what);
  expect(r['outcome'], `${what} is presented: ${show(r['issues'] ?? r, 3000)}`).toBe('presented');
  const errors = arr(r['issues'] ?? [], `${what}: issues`).filter((i) => isObject(i) && i['severity'] === 'error');
  expect(errors, `${what} is presented with no error`).toEqual([]);
}
function putEvidence(evidence: string, bytes: Uint8Array): string {
  const h = sha256(bytes);
  mkdirSync(join(evidence, h.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, h.slice(0, 2), h.slice(2)), bytes);
  return h;
}

export const FLICKS = 705_600_000;
export const RATE = 60;
export const STEP = FLICKS / RATE;
export const WORLD = 'lab';
export const LOGIC = 'coach';
export const HERO = 'hero';
export const LEAP = 'leap';
export const JUMP = 'jump';
export const GROUNDED = `${WORLD}.${HERO}.grounded`;
export const SLOT = 1;
export const FIRST_PRESS = 30;
export const SAVE_STEP = 120;
export const SECOND_PRESS = 180;
export const END = 300;
export const VERTICAL = 4;
export const FLIGHT_AIR = 20;
export const LAUNCHES = `${LOGIC}.launches`;
export const FLIGHTS = `${LOGIC}.flights`;

const press = (step: number, seq: number): JsonObject => ({ t: step * STEP, seq, control: JUMP, value: 1, writer: 'you', player: 1 });
export const TRACK: JsonObject[] = [press(FIRST_PRESS, 0), press(SECOND_PRESS, 1)];
export const AFTER_SAVE: JsonObject[] = TRACK.filter((e) => (e['t'] as number) > (SAVE_STEP - 1) * STEP);

const RADIUS = 0.3;
const HALF_HEIGHT = 0.6;
const use = (shape: string): JsonObject => ({ shape, contact_material: 'm' });
const box = (half: Vec3): JsonObject => ({ kind: 'box', half });

export function labWorld(): JsonObject {
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: RATE, substeps: 4, gravity: [0, -9.81, 0], seed: 6199, mode: 'dynamic',
    capacity: { bodies: 4, shapes: 4, joints: 0, contacts: 64, particles: 0 },
    contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } },
    shapes: { capsule: { kind: 'capsule', half_height: HALF_HEIGHT, radius: RADIUS }, ground: box([10, 0.5, 4]) },
    bodies: {
      ground: { kind: 'static', shapes: [use('ground')], pose: { pos: [0, -0.5, 0] } },
      [HERO]: { kind: 'character', shapes: [use('capsule')], pose: { pos: [0, 0.01 + HALF_HEIGHT + RADIUS, 0] }, character: {} },
    },
    inputs: { [LEAP]: { kind: 'launch', targets: [HERO], on: { logic: LOGIC } } },
    outputs: { hero_grounded: { from: HERO, read: 'grounded' } },
    checkpoint: { every: 1, budget: 64 * MIB },
  };
}

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #6199 acceptance tests.' };
const WRITES: JsonObject = { launches: { type: 'i32' }, flights: { type: 'i32' }, air: { type: 'i32' }, request: { type: 'i32' } };
function labDocument(program: string): JsonObject {
  const item = (id: string, order: string, rest: JsonObject): JsonObject => ({ id, name: id, order, ...rest });
  return {
    format: 1, profile: 'scene', title: 'The jumping lab', description: 'A world whose launches logic fires, with one save slot: a #6199 acceptance fixture.',
    size: [640, 360], camera: 'cam', seed: 6199, transport: { span: '6s', frame_rate: [60, 1] },
    requires: { modules: { scene3d: '^1', logic: '^1', physics: '^1' } },
    controls: { [JUMP]: { kind: 'slider', class: 'document', label: 'Jump', role: 'slider', range: [0, 1], default: 0, increment: 1 } },
    worlds: { [WORLD]: labWorld() },
    items: {
      cam: item('cam', 'a000', { kind: 'camera@1', params: { projection: 'perspective', position: [0, 3, 12], target: [0, 1, 0], fov: 50 } }),
      [LOGIC]: item(LOGIC, 'a001', {
        kind: 'logic@1',
        params: { program, step_rate: RATE, reads: [JUMP, GROUNDED], writes: WRITES, saves: { slots: SLOT, request: 'request' }, fires: { [WORLD]: [LEAP] } },
      }),
    },
    assets: { coach_program: { sha256: program, license: LICENSE } },
  };
}

interface Offsets { jump: number; grounded: number; launches: number; flights: number; air: number; request: number }
const uleb = (n: number): number[] => { const o: number[] = []; let v = n >>> 0; do { let b = v & 0x7f; v >>>= 7; if (v) b |= 0x80; o.push(b); } while (v); return o; };
function sleb(n: number): number[] {
  const o: number[] = [];
  let v = BigInt(n);
  for (;;) {
    const b = Number(v & 0x7fn);
    v >>= 7n;
    const done = (v === 0n && (b & 0x40) === 0) || (v === -1n && (b & 0x40) !== 0);
    o.push(done ? b : b | 0x80);
    if (done) return o;
  }
}
const W = 4096;
const FIRES_AT = 6144;
function coachBytes(at: Offsets | null): Buffer {
  const name = (s: string): number[] => [...uleb(s.length), ...Buffer.from(s, 'utf8')];
  const vec = (xs: number[][]): number[] => [...uleb(xs.length), ...xs.flat()];
  const section = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];
  const fn = (locals: number[][], code: number[]): number[] => { const b = [...vec(locals), ...code, 0x0b]; return [...uleb(b.length), ...b]; };
  const i32 = (n: number): number[] => [0x41, ...sleb(n)];
  const i64 = (n: number): number[] => [0x42, ...sleb(n)];
  const f64 = (x: number): number[] => { const b = Buffer.alloc(8); b.writeDoubleLE(x); return [0x44, ...b]; };
  const load = (a: number): number[] => [...i32(a), 0x28, 0x02, 0x00];
  const store = (a: number, value: number[]): number[] => [...i32(a), ...value, 0x36, 0x02, 0x00];
  const inc = (a: number): number[] => store(a, [...load(a), ...i32(1), 0x6a]);
  const [AIR, FLOWN, LAUNCHED] = [8192, 8196, 8200];
  const G = 1;
  const step = at === null ? [] : [
    ...load(at.grounded), ...i32(0), 0x47, 0x21, G,
    0x20, G, 0x04, 0x40,
    ...load(AIR), ...i32(FLIGHT_AIR), 0x4b, 0x04, 0x40, ...inc(FLOWN), 0x0b,
    ...store(AIR, i32(0)),
    0x05,
    ...inc(AIR),
    0x0b,
    ...load(at.jump), ...i32(0), 0x47, 0x04, 0x40,
    ...store(FIRES_AT, i32(1)),
    ...i32(FIRES_AT + 4), ...f64(VERTICAL), 0x39, 0x00, 0x00,
    ...inc(LAUNCHED),
    0x0b,
    ...store(W + at.launches, load(LAUNCHED)),
    ...store(W + at.flights, load(FLOWN)),
    ...store(W + at.air, load(AIR)),
    ...store(W + at.request, [0x20, 0x00, ...i64(SAVE_STEP - 1), 0x51]),
  ];
  return Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, vec([[0x00], [0x00]])),
    ...section(5, vec([[0x01, 0x01, 0x01]])),
    ...section(6, vec([[0x7f, 0x00, ...i32(0), 0x0b], [0x7f, 0x00, ...i32(W), 0x0b], [0x7f, 0x00, ...i32(FIRES_AT), 0x0b]])),
    ...section(7, vec([[...name('memory'), 0x02, 0x00], [...name('reads_at'), 0x03, 0x00], [...name('writes_at'), 0x03, 0x01], [...name('fires_at'), 0x03, 0x02], [...name('init'), 0x00, 0x00], [...name('step'), 0x00, 0x01]])),
    ...section(10, vec([fn([], []), fn([[1, 0x7f]], step)])),
  ]);
}

let offsets: Offsets | undefined;
function offsetsOf(bin: string, evidence: string): Offsets {
  if (offsets) return offsets;
  const r = runShow(bin, evidence, [
    present(labDocument(putEvidence(evidence, coachBytes(null)))),
    { call: 'deep_query', session: SESSION, doc: DOC, what: 'logic', items: [LOGIC], steps: [] },
  ], 'the layout probe');
  presented(r[0], 'the lab with the layout probe as its program');
  const read = obj(obj(obj(r[1], 'deep_query')['logic'], `deep_query's logic read: ${show(r[1], 800)}`)[LOGIC], `deep_query: logic.${LOGIC}`);
  const entries = arr(obj(read['region_map'], 'the region map')['entries'], 'the region map\'s entries').map((e, i) => obj(e, `the region map's entry ${i}`));
  const at = (region: string, n: string): number => {
    const e = entries.find((x) => x['region'] === region && x['name'] === n);
    expect(e, `the region map has the ${region} entry ${n}: ${show(entries, 800)}`).toBeTruthy();
    return num(e!['offset'], `the ${region} entry ${n}'s offset`);
  };
  offsets = {
    jump: at('reads', JUMP), grounded: at('reads', GROUNDED),
    launches: at('writes', 'launches'), flights: at('writes', 'flights'), air: at('writes', 'air'), request: at('writes', 'request'),
  };
  return offsets;
}
export function labDoc(bin: string, evidence: string): JsonObject {
  return labDocument(putEvidence(evidence, coachBytes(offsetsOf(bin, evidence))));
}

export interface Run {
  world: Map<number, string>;
  logic: Map<number, string>;
  arrays: (step: number, n: string) => number[];
}
function worldHashes(v: JsonValue | undefined, what: string): Map<number, string> {
  const list = arr(obj(v, `${what}: checkpoints`)[WORLD], `${what}: checkpoints.${WORLD}, the world's checkpoints, one a step`);
  return new Map(list.map((c, i) => {
    const o = obj(c, `${what}: checkpoints.${WORLD}[${i}]`);
    const h = str(o['deep_hash'], `${what}: checkpoints.${WORLD}[${i}].deep_hash`);
    expect(h, `${what}: checkpoints.${WORLD}[${i}].deep_hash is a full-state hash`).toMatch(/^[0-9a-f]{16}$/);
    return [num(o['step'], `${what}: checkpoints.${WORLD}[${i}].step`), h] as const;
  }));
}
function logicHash(s: JsonObject, what: string): string {
  const flat = isObject(s['hash']) ? s['hash'][LOGIC] : undefined;
  const item = isObject(s['items']) && isObject(s['items'][LOGIC]) ? s['items'][LOGIC]['hash'] : undefined;
  return str(flat ?? item, `${what}: ${LOGIC}'s step hash`);
}
export function runOf(reply: JsonObject | undefined, what: string): Run {
  const r = obj(reply, `${what}: reply`);
  expect(r['code'], `${what}: the call runs: ${show(r, 2500)}`).toBeUndefined();
  expect(r['ok'] ?? true, `${what}: the call answers ok: ${show(r, 2500)}`).toBe(true);
  expect(r['trap'] ?? null, `${what}: no item trapped`).toBeNull();
  const steps = arr(r['steps'], `${what}: steps`).map((s, i) => obj(s, `${what}: steps[${i}]`));
  const byStep = new Map(steps.map((s, i) => [num(s['step'], `${what}: steps[${i}].step`), s] as const));
  const logic = new Map([...byStep].map(([k, s]) => [k, logicHash(s, `${what}: step ${k}`)] as const));
  return {
    world: worldHashes(r['checkpoints'], what),
    logic,
    arrays: (step, n) => arr(obj(byStep.get(step)?.['arrays'], `${what}: step ${step}'s arrays`)[n], `${what}: step ${step}: ${n}`).map((x, i) => num(x, `${what}: step ${step}: ${n}[${i}]`)),
  };
}

export function judge(opened: Run, fresh: Run): string[] {
  const out: string[] = [];
  for (let k = SAVE_STEP; k <= END; k++) {
    const want = fresh.world.get(k);
    const got = opened.world.get(k);
    if (want === undefined) { out.push(`step ${k}: the uninterrupted run holds no step hash of world ${WORLD}`); break; }
    if (got !== want) { out.push(`step ${k}: world ${WORLD}'s step hash is ${got ?? 'missing'} after the open and ${want} in the uninterrupted run; the first step that differs`); break; }
  }
  for (let k = SAVE_STEP; k < END; k++) {
    const want = fresh.logic.get(k);
    const got = opened.logic.get(k);
    if (want === undefined) { out.push(`step ${k}: the uninterrupted run holds no step hash of ${LOGIC}`); break; }
    if (got !== want) { out.push(`step ${k}: ${LOGIC}'s step hash is ${got ?? 'missing'} after the open and ${want} in the uninterrupted run; the first step that differs`); break; }
  }
  return out;
}

export interface Saved { dir: string; hash: string }
export function writeSave(bin: string, evidence: string, document: JsonObject, dir: string, what: string): Saved {
  const r = runShow(bin, evidence, [present(document), { call: 'logic', doc: DOC, steps: SAVE_STEP + 1, track: TRACK, saves_dir: dir }], what);
  presented(r[0], `${what}: the lab`);
  expect(r[1]!['code'], `${what}: the logic call runs: ${show(r[1], 2500)}`).toBeUndefined();
  const saves = arr(r[1]!['saves'], `${what}: the logic call's saves`).map((s, i) => obj(s, `${what}: saves[${i}]`));
  expect(saves.length, `${what}: one save, as its steps asked: ${show(saves as JsonValue, 2500)}`).toBe(1);
  const s = saves[0]!;
  expect([s['item'], s['slot'], s['step'], s['ended']], `${what}: the save is ${LOGIC}'s slot ${SLOT} at step ${SAVE_STEP}, not ended: ${show(s, 2500)}`).toEqual([LOGIC, SLOT, SAVE_STEP, false]);
  const hash = str(s['hash'], `${what}: the save's hash`);
  const files = readdirSync(dir).filter((f) => /^[0-9a-f]{64}\.save$/.test(f)).map((f) => f.slice(0, 64));
  expect(files, `${what}: the saves folder keeps that one save`).toEqual([hash]);
  return { dir, hash };
}

export function freshRun(bin: string, evidence: string, document: JsonObject, what: string): Run {
  const r = runShow(bin, evidence, [present(document), { call: 'logic', doc: DOC, steps: END, track: TRACK }], what);
  presented(r[0], `${what}: the lab`);
  return runOf(r[1], what);
}

export function openSave(bin: string, evidence: string, document: JsonObject, dir: string, what: string): { reply: JsonObject; run: Run } {
  const r = runShow(bin, evidence, [present(document), { call: 'open_save', doc: DOC, saves_dir: dir, slot: SLOT, track: AFTER_SAVE, steps: END }], what);
  presented(r[0], `${what}: the lab`);
  const reply = obj(r[1], `${what}: open_save`);
  expect(reply['ok'], `${what}: the save opens: ${show(reply, 2500)}`).toBe(true);
  expect(num(obj(reply['opened'], `${what}: opened`)['step'], `${what}: opened.step`), `${what}: the save opens at step ${SAVE_STEP}`).toBe(SAVE_STEP);
  return { reply, run: runOf(reply, what) };
}

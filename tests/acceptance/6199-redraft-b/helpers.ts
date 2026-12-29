import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
type V3 = [number, number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const MIB = 1024 * 1024;

export const TIMEOUT = 1_200_000;
const RUN_TIMEOUT = 900_000;
const BUILD_WAIT_MINUTES = '15';

export const FLICKS = 705_600_000;
export const RATE = 60;
export const STEP = FLICKS / RATE;
export const WORLD = 'yard';
export const LOGIC = 'pilot';
export const HERO = 'hero';
const CRATE = 'crate';
const REMAP = 'slowmo';
const CHILD = `time_remaps/${REMAP}/child`;
const HERO_POS = `items/${HERO}/at/pos`;
const HERO_ROT = `items/${HERO}/at/rot`;
export const SLOW_FROM = 60;
export const SLOW_TO = 170;
export const HOLD_FROM = 240;
export const HOLD_TO = 300;
export const SLOW_SAVE = 101;
export const HOLD_SAVE = 270;
export const HOPS = [140, 310] as const;
export const END = 330;
const VERTICAL = 3;
const WALK = 1;
const POS_EPS = 1e-9;
const ROT_EPS = 1e-6;

const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const show = (v: JsonValue | undefined, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');
function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${show(v)}`).toBe(true);
  return v as JsonObject;
}
function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${show(v)}`).toBe(true);
  return v as JsonValue[];
}
function num(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a finite number, got ${show(v)}`).toBe(true);
  return v as number;
}
function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string, got ${show(v)}`).toBe('string');
  return v as string;
}
const sha256 = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');

function leasedBuild(): string {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('GIT_')) env[k] = v;
  const r = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', 'build', '--locked', '-p', 'deep-show', '--bin', 'deep-show'], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 256 * MIB,
    env: {
      ...env, CARGO_TARGET_DIR: TARGET, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
      DEEP_LEASE_WAIT: process.env['DEEP_LEASE_WAIT'] ?? BUILD_WAIT_MINUTES,
      ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
    },
  });
  const said = tilde(`${r.error?.message ?? ''}\n${r.stdout ?? ''}\n${r.stderr ?? ''}`.split('\n').filter((l) => !/Blocking waiting|Compiling|Downloaded|Downloading/.test(l)).join('\n')).slice(-4000);
  if (r.status === 0) return '';
  if (/no grant/i.test(said)) return `INCONCLUSIVE: no build grant came within ${BUILD_WAIT_MINUTES} minutes, so deep-show was not built; this is not a pass: ${said}`;
  if ((r.error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT') return `BLOCKED: scripts/lease could not run, so deep-show was not built; this is not a pass: ${said}`;
  return `scripts/lease cargo build --locked -p deep-show --bin deep-show failed: ${said}`;
}

export function useShow(): () => string {
  let dir = '';
  let error = 'the build never ran';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-6199b-bin-'));
    error = leasedBuild();
    if (error === '') copyFileSync(join(TARGET, 'debug', 'deep-show'), join(dir, 'deep-show'));
  }, TIMEOUT); // deadline: a build that never ends fails the file instead of hanging the lane
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(error, 'deep-show builds (scripts/lease cargo build --locked -p deep-show --bin deep-show)').toBe('');
    return join(dir, 'deep-show');
  };
}

export function useFolders(): () => string {
  const made: string[] = [];
  afterAll(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-6199b-')); made.push(d); return d; };
}

const SESSION = 'sess-6199b';
const DOC = '01JB6199SL0W00000000000002';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-6199b', name: 'Test agent: a save of a slowed world', process: { pid: 4299, start: 1_000 } } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 4299, ppid: 1, start: 1_000 }];

function runShow(bin: string, evidence: string, calls: JsonObject[], what: string): JsonObject[] {
  const sc = { evidence, sessions: SESSIONS, processes: PROCESSES, panels: { p1: { rect: [0, 0, 640, 360] } }, docs: { [DOC]: { panel: 'p1' } }, calls };
  const r = spawnSync(bin, ['run'], {
    cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 2048 * MIB, killSignal: 'SIGKILL',
    timeout: RUN_TIMEOUT, // deadline: a run that never answers is stopped and fails the test instead of hanging it
  });
  const code = (r.error as NodeJS.ErrnoException | undefined)?.code;
  expect(code === 'ETIMEDOUT' ? 'timed out' : '', `${what}: deep-show run answers within ${RUN_TIMEOUT / 1000} s`).toBe('');
  const stdout = r.stdout ?? '';
  expect(r.status, `${what}: deep-show run exits 0; stdout: ${stdout.slice(0, 1500)}; stderr: ${tilde((r.stderr ?? '').slice(-1500))}`).toBe(0);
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

const RADIUS = 0.3;
const HALF_HEIGHT = 0.6;
const STANDING = 0.01 + HALF_HEIGHT + RADIUS;
const use = (shape: string, material: string): JsonObject => ({ shape, contact_material: material });

function yardWorld(): JsonObject {
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: RATE, substeps: 4, gravity: [0, -9.81, 0], seed: 6199, mode: 'dynamic',
    capacity: { bodies: 4, shapes: 4, joints: 0, contacts: 64, particles: 0 },
    contact_materials: { ground: { friction: 0.5, restitution: 0, density: 1000 }, slick: { friction: 0, restitution: 0, density: 1000 } },
    shapes: { ground: { kind: 'box', half: [30, 0.5, 6] }, capsule: { kind: 'capsule', half_height: HALF_HEIGHT, radius: RADIUS }, cube: { kind: 'box', half: [0.25, 0.25, 0.25] } },
    bodies: {
      floor: { kind: 'static', shapes: [use('ground', 'slick')], pose: { pos: [20, -0.5, 0] } },
      [HERO]: { kind: 'character', shapes: [use('capsule', 'slick')], pose: { pos: [0, STANDING, 0] }, character: { rate: 'document' } },
      [CRATE]: { kind: 'dynamic', shapes: [use('cube', 'slick')], pose: { pos: [0, 0.25, 3] }, mass: 1, sleep: false, velocity: { linear: [0.5, 0, 0] } },
    },
    inputs: {
      walk: { kind: 'move', targets: [HERO], on: { logic: LOGIC }, velocity: [WALK, 0, 0] },
      hop: { kind: 'launch', targets: [CRATE], on: { logic: LOGIC } },
    },
    outputs: {
      [HERO]: { from: HERO, read: 'pose', to: `items/${HERO}/at`, interpolate: 'hold' },
      hero_grounded: { from: HERO, read: 'grounded' },
    },
    checkpoint: { every: 1, budget: 64 * MIB },
  };
}

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #6199 acceptance tests.' };
const GROUNDED = `${WORLD}.${HERO}.grounded`;
function yardDocument(program: string): JsonObject {
  const item = (id: string, order: string, rest: JsonObject): JsonObject => ({ id, name: id, order, ...rest });
  return {
    format: 1, profile: 'scene', title: 'A walk through a slow span and a hold', description: 'A world slowed by its logic, with a character walking on document time and two save slots: a #6199 acceptance fixture.',
    size: [640, 360], camera: 'cam', seed: 6199, transport: { span: '6s', frame_rate: [RATE, 1] },
    requires: { modules: { scene3d: '^1', logic: '^1', physics: '^1' } },
    worlds: { [WORLD]: yardWorld() },
    time_remaps: { [REMAP]: { target: WORLD, map: { logic: { rate: `${LOGIC}.rate` } } } },
    items: {
      cam: item('cam', 'a000', { kind: 'camera@1', params: { projection: 'perspective', position: [3, 3, 14], target: [3, 1, 1], fov: 45 } }),
      [HERO]: item(HERO, 'a001', { kind: 'mark.box@1', params: { size: [0.6, 1.8, 0.6] }, at: { pos: [0, STANDING, 0] } }),
      [LOGIC]: item(LOGIC, 'a002', {
        kind: 'logic@1',
        params: {
          program, step_rate: RATE, reads: [GROUNDED], writes: { rate: { type: 'f64', count: 1 }, request: { type: 'i32' } },
          saves: { slots: 2, request: 'request' }, fires: { [WORLD]: ['walk', 'hop'] },
        },
      }),
    },
    assets: { pilot_program: { sha256: program, license: LICENSE } },
  };
}

interface Offsets { rate: number; request: number }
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
function pilotBytes(at: Offsets | null): Buffer {
  const name = (s: string): number[] => [...uleb(s.length), ...Buffer.from(s, 'utf8')];
  const vec = (xs: number[][]): number[] => [...uleb(xs.length), ...xs.flat()];
  const section = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];
  const fn = (code: number[]): number[] => { const b = [0x00, ...code, 0x0b]; return [...uleb(b.length), ...b]; };
  const i32 = (n: number): number[] => [0x41, ...sleb(n)];
  const i64 = (n: number): number[] => [0x42, ...sleb(n)];
  const f64 = (x: number): number[] => { const b = Buffer.alloc(8); b.writeDoubleLE(x); return [0x44, ...b]; };
  const storeF64 = (a: number, x: number): number[] => [...i32(a), ...f64(x), 0x39, 0x00, 0x00];
  const storeI32 = (a: number, value: number[]): number[] => [...i32(a), ...value, 0x36, 0x00, 0x00];
  const stepAtLeast = (k: number): number[] => [0x20, 0x00, ...i64(k), 0x59];
  const stepIs = (k: number): number[] => [0x20, 0x00, ...i64(k), 0x51];
  const when = (cond: number[], body: number[]): number[] => [...cond, 0x04, 0x40, ...body, 0x0b];
  const step = at === null ? [] : [
    ...storeF64(W + at.rate, 1),
    ...when(stepAtLeast(SLOW_FROM), storeF64(W + at.rate, 0.25)),
    ...when(stepAtLeast(SLOW_TO), storeF64(W + at.rate, 1)),
    ...when(stepAtLeast(HOLD_FROM), storeF64(W + at.rate, 0)),
    ...when(stepAtLeast(HOLD_TO), storeF64(W + at.rate, 1)),
    ...when(stepIs(0), storeI32(FIRES_AT, i32(1))),
    ...HOPS.flatMap((k) => when(stepIs(k), [...storeI32(FIRES_AT + 4, i32(1)), ...storeF64(FIRES_AT + 8, VERTICAL)])),
    ...storeI32(W + at.request, [...stepIs(SLOW_SAVE - 1), ...stepIs(HOLD_SAVE - 1), ...i32(1), 0x74, 0x72]),
  ];
  return Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, vec([[0x00], [0x00]])),
    ...section(5, vec([[0x01, 0x01, 0x01]])),
    ...section(6, vec([[0x7f, 0x00, ...i32(0), 0x0b], [0x7f, 0x00, ...i32(W), 0x0b], [0x7f, 0x00, ...i32(FIRES_AT), 0x0b]])),
    ...section(7, vec([[...name('memory'), 0x02, 0x00], [...name('reads_at'), 0x03, 0x00], [...name('writes_at'), 0x03, 0x01], [...name('fires_at'), 0x03, 0x02], [...name('init'), 0x00, 0x00], [...name('step'), 0x00, 0x01]])),
    ...section(10, vec([fn([]), fn(step)])),
  ]);
}

function offsetsOf(bin: string, evidence: string): Offsets {
  const r = runShow(bin, evidence, [
    present(yardDocument(putEvidence(evidence, pilotBytes(null)))),
    { call: 'deep_query', session: SESSION, doc: DOC, what: 'logic', items: [LOGIC], steps: [] },
  ], 'the layout probe');
  presented(r[0], 'the yard with the layout probe as its program');
  const read = obj(obj(obj(r[1], 'deep_query')['logic'], `deep_query's logic read: ${show(r[1], 800)}`)[LOGIC], `deep_query: logic.${LOGIC}`);
  const entries = arr(obj(read['region_map'], 'the region map')['entries'], 'the region map\'s entries').map((e, i) => obj(e, `the region map's entry ${i}`));
  const at = (n: string): number => {
    const e = entries.find((x) => x['region'] === 'writes' && x['name'] === n);
    expect(e, `the region map has the writes entry ${n}: ${show(entries, 800)}`).toBeTruthy();
    return num(e!['offset'], `the writes entry ${n}'s offset`);
  };
  return { rate: at('rate'), request: at('request') };
}

export interface Uninterrupted { evidence: string; document: JsonObject; slowDir: string; holdDir: string; replies: JsonObject[] }
const EVALS = Array.from({ length: END - SLOW_SAVE }, (_, i) => SLOW_SAVE + i);
export function runUninterrupted(bin: string, evidence: string, slowDir: string, holdDir: string): Uninterrupted {
  const document = yardDocument(putEvidence(evidence, pilotBytes(offsetsOf(bin, evidence))));
  const replies = runShow(bin, evidence, [
    present(document),
    { call: 'logic', doc: DOC, steps: SLOW_SAVE + 1, track: [], saves_dir: slowDir },
    { call: 'logic', doc: DOC, steps: HOLD_SAVE + 1, track: [], saves_dir: holdDir },
    { call: 'logic', doc: DOC, steps: END, track: [] },
    ...EVALS.map((k) => ({ call: 'eval', doc: DOC, t: k * STEP, paths: [CHILD, HERO_POS, HERO_ROT] })),
  ], 'the yard saved and played uninterrupted');
  presented(replies[0], 'the yard');
  return { evidence, document, slowDir, holdDir, replies };
}

export function savedAt(u: Uninterrupted, slot: number, step: number): void {
  const reply = u.replies[slot === 1 ? 1 : 2]!;
  const what = `the yard played to step ${step} with its saves folder`;
  expect(reply['code'], `${what}: the logic call runs: ${show(reply, 2500)}`).toBeUndefined();
  const saves = arr(reply['saves'], `${what}: the logic call's saves`).map((s, i) => obj(s, `${what}: saves[${i}]`));
  const ours = saves.filter((s) => s['slot'] === slot);
  expect(ours.length, `${what}: one save of slot ${slot}: ${show(saves as JsonValue, 2500)}`).toBe(1);
  const s = ours[0]!;
  expect(s['code'], `${what}: the save of slot ${slot} at step ${step} is written, not refused: ${show(s, 2500)}`).toBeUndefined();
  expect([s['item'], s['slot'], s['step']], `${what}: the save is ${LOGIC}'s slot ${slot} at step ${step}: ${show(s, 2500)}`).toEqual([LOGIC, slot, step]);
  str(s['hash'], `${what}: the save's hash`);
}

function worldHashes(v: JsonValue | undefined, what: string): Map<number, string> {
  const list = arr(obj(v, `${what}: checkpoints`)[WORLD], `${what}: checkpoints.${WORLD}, the world's checkpoints, one a step`);
  return new Map(list.map((c, i) => {
    const o = obj(c, `${what}: checkpoints.${WORLD}[${i}]`);
    return [num(o['step'], `${what}: checkpoints.${WORLD}[${i}].step`), str(o['deep_hash'], `${what}: checkpoints.${WORLD}[${i}].deep_hash`)] as const;
  }));
}

export interface Pose { pos: V3; rot: V3 }
export interface Fresh { world: Map<number, string>; child: Map<number, number>; pose: Map<number, Pose> }
const v3 = (v: JsonValue | undefined, what: string): V3 => {
  const a = arr(v, what);
  expect(a.length, `${what} holds three numbers`).toBe(3);
  return [num(a[0], `${what}[0]`), num(a[1], `${what}[1]`), num(a[2], `${what}[2]`)];
};
export function freshOf(u: Uninterrupted): Fresh {
  const run = u.replies[3]!;
  const what = `the uninterrupted run to step ${END}`;
  expect(run['code'], `${what}: the logic call runs: ${show(run, 2500)}`).toBeUndefined();
  expect(run['trap'] ?? null, `${what}: no item trapped`).toBeNull();
  const child = new Map<number, number>();
  const pose = new Map<number, Pose>();
  EVALS.forEach((k, i) => {
    const r = u.replies[4 + i]!;
    const at = `the uninterrupted run's frame at step ${k}`;
    expect(r['outcome'], `${at} is evaluated: ${show(r, 800)}`).toBe('evaluated');
    const values = obj(r['values'], `${at}: values`);
    const c = values[CHILD];
    expect(Number.isSafeInteger(c), `${at}: ${CHILD}, its child time, is a whole number of flicks, got ${show(c)}`).toBe(true);
    child.set(k, c as number);
    pose.set(k, { pos: v3(values[HERO_POS], `${at}: ${HERO_POS}`), rot: v3(values[HERO_ROT], `${at}: ${HERO_ROT}`) });
  });
  return { world: worldHashes(run['checkpoints'], what), child, pose };
}

export interface Opened { step: number; world: Map<number, string>; rows: JsonValue[] }
export function openSave(bin: string, u: Uninterrupted, dir: string, slot: number, what: string): Opened {
  const r = runShow(bin, u.evidence, [
    present(u.document),
    { call: 'open_save', doc: DOC, saves_dir: dir, slot, track: [], steps: END, bodies: [`${WORLD}.${HERO}`] },
  ], what);
  presented(r[0], `${what}: the yard`);
  const reply = obj(r[1], `${what}: open_save`);
  expect(reply['ok'], `${what}: the save opens: ${show(reply, 2500)}`).toBe(true);
  const step = num(obj(reply['opened'], `${what}: opened`)['step'], `${what}: opened.step`);
  const rows = arr(obj(obj(reply['bodies'], `${what}: bodies, the poses asked for`)[WORLD], `${what}: bodies.${WORLD}`)[HERO], `${what}: bodies.${WORLD}.${HERO}`);
  return { step, world: worldHashes(reply['checkpoints'], what), rows };
}

const worldStepAt = (child: number): number => Math.floor(child / STEP);

export function firstWorldDifference(opened: Opened, fresh: Fresh, from: number): string {
  for (let k = from; k < END; k++) {
    const c = fresh.child.get(k)!;
    const w = worldStepAt(c);
    const want = fresh.world.get(w);
    if (want === undefined) return `step ${k}: the uninterrupted run holds no step hash of world ${WORLD} at its step ${w} (child time ${c} flicks)`;
    const got = opened.world.get(w);
    if (got !== want) return `step ${k}: world ${WORLD}'s step hash at its step ${w} (child time ${c} flicks) is ${got ?? 'missing'} after the open and ${want} in the uninterrupted run; the first step that differs`;
  }
  return '';
}

function euler(q: readonly number[]): V3 {
  const [x, y, z, w] = q as [number, number, number, number];
  const rx = Math.atan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y));
  const ry = Math.asin(Math.min(1, Math.max(-1, 2 * (w * y - z * x))));
  const rz = Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z));
  return [rx, ry, rz].map((r) => (r * 180) / Math.PI) as V3;
}
const near = (a: V3, b: V3, eps: number): boolean => a.every((x, i) => Math.abs(x - b[i]!) <= eps);

export function firstPoseDifference(opened: Opened, fresh: Fresh, from: number): string {
  for (let k = from; k < END; k++) {
    const row = opened.rows[k - from];
    if (!isObject(row) || !Array.isArray(row['pos']) || !Array.isArray(row['rot']) || row['rot'].length !== 4) {
      return `step ${k}: the opened run holds no pose of ${WORLD}.${HERO} (bodies.${WORLD}.${HERO}[${k - from}] is ${show(row, 300)}); the first step that differs`;
    }
    const pos = row['pos'].map((x) => Number(x)) as V3;
    const rot = euler(row['rot'].map((x) => Number(x)));
    const want = fresh.pose.get(k)!;
    if (!near(pos, want.pos, POS_EPS)) return `step ${k}: character ${HERO} is at ${show(pos)} after the open and at ${show(want.pos)} in the uninterrupted run; the first step that differs`;
    if (!near(rot, want.rot, ROT_EPS)) return `step ${k}: character ${HERO} is turned ${show(rot)}° after the open and ${show(want.rot)}° in the uninterrupted run; the first step that differs`;
  }
  return '';
}

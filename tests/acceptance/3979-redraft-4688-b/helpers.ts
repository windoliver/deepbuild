import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type Obj = { [key: string]: Json };

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const MIB = 1024 * 1024;

export const QUERIES = 500;
export const STEP_K = 30;
export const SHAPES = 2000;
export const SERVICE = 'physics.query_sync@1';
export const WORLD = 'level';
export const ITEMS = ['seeker_a', 'seeker_b'] as const;
export const BUILD = ['build', '--locked', '--release', '-p', 'deep-show', '--bin', 'deep-show'];

const REQUEST = 160;
const RESULT = 520;
const WRITES_AT = 4096;
const REQUESTS_AT = 65_536;
const RESULT_AT = REQUESTS_AT + QUERIES * REQUEST + 1024;
const PAGES = 3;
const FUEL = 8_000_000;

export function isObj(v: Json | undefined): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
export function obj(v: Json | undefined, what: string): Obj {
  expect(isObj(v), `${what} is an object, got ${JSON.stringify(v)?.slice(0, 400)}`).toBe(true);
  return v as Obj;
}
export function list(v: Json | undefined, what: string): Json[] {
  expect(Array.isArray(v), `${what} is a list, got ${JSON.stringify(v)?.slice(0, 400)}`).toBe(true);
  return v as Json[];
}
export function whole(v: Json | undefined, what: string): number {
  expect(Number.isSafeInteger(v), `${what} is a whole number, got ${JSON.stringify(v)}`).toBe(true);
  return v as number;
}

export function buildShow(dir: string): { bin: string; error: string } {
  const r = spawnSync('cargo', BUILD, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB });
  const error = r.error ? `cargo could not run: ${r.error.message}` : r.status !== 0 ? `cargo ${BUILD.join(' ')} failed:\n${(r.stderr ?? '').slice(-4000)}` : '';
  const bin = join(dir, 'deep-show');
  if (error === '') copyFileSync(join(TARGET, 'release', 'deep-show'), bin);
  return { bin, error };
}

const leb = (n: number): number[] => {
  const out: number[] = [];
  let v = n >>> 0;
  do {
    let b = v & 0x7f;
    v >>>= 7;
    if (v !== 0) b |= 0x80;
    out.push(b);
  } while (v !== 0);
  return out;
};
const sleb = (n: number): number[] => {
  const out: number[] = [];
  let v = BigInt(n);
  for (;;) {
    const b = Number(v & 0x7fn);
    v >>= 7n;
    const done = (v === 0n && (b & 0x40) === 0) || (v === -1n && (b & 0x40) !== 0);
    out.push(done ? b : b | 0x80);
    if (done) return out;
  }
};
const name = (s: string): number[] => [...leb(Buffer.byteLength(s)), ...Buffer.from(s)];
const vec = (items: number[][]): number[] => [...leb(items.length), ...items.flat()];
const section = (id: number, body: number[]): number[] => [id, ...leb(body.length), ...body];
const i32c = (n: number): number[] => [0x41, ...sleb(n)];

function requestBytes(i: number, world: number): Buffer {
  const b = Buffer.alloc(REQUEST);
  const put = (at: number, v: number[]): void => v.forEach((x, j) => b.writeDoubleLE(x, at + 8 * j));
  const cell = (n: number): number => 2 * n;
  const kind = i % 4;
  b.writeUInt32LE(kind === 3 ? 2 : kind === 2 ? 1 : 0, 0);
  b.writeUInt32LE(world, 4);
  b.writeUInt32LE(0xffffffff, 8);
  put(72, [0, 0, 0, 1]);
  put(104, [0, 0, 0, 1]);
  if (kind === 0) {
    b.writeUInt32LE(0, 12);
    put(16, [20]);
    put(24, [cell(i % 50), 5, cell((i * 7) % 40)]);
    put(48, [0, -1, 0]);
  } else if (kind === 1) {
    b.writeUInt32LE(0, 12);
    put(16, [40]);
    put(24, [30, 4 + (i % 20) * 0.1, cell(20)]);
    put(48, [1, 0, 0]);
  } else if (kind === 2) {
    b.writeUInt32LE(0, 12);
    put(24, [cell(i % 50), 3, cell((i * 3) % 40)]);
    put(48, [cell(i % 50), -1, cell((i * 3) % 40)]);
    put(136, [0.3, 0, 0]);
  } else {
    b.writeUInt32LE(2, 12);
    put(24, [cell(i % 50) + 1, 0, cell((i * 11) % 40) + 1]);
    put(136, [1.5, 1, 1.5]);
  }
  return b;
}

export function seekerProgram(queries: number, world: number): Buffer {
  const requests = Buffer.concat(Array.from({ length: QUERIES }, (_, i) => requestBytes(i, world)));
  const [I, H, N, J] = [1, 2, 3, 4];
  const get = (l: number): number[] => [0x20, l];
  const set = (l: number): number[] => [0x21, l];
  const load = (offset: number): number[] => [0x28, 2, ...leb(offset)];
  const store = (offset: number): number[] => [0x36, 2, ...leb(offset)];
  const asking = [
    ...i32c(0), ...set(I),
    ...i32c(0x811c9dc5 | 0), ...set(H),
    ...i32c(0), ...set(N),
    0x03, 0x40,
    ...get(I), ...i32c(REQUEST), 0x6c, ...i32c(REQUESTS_AT), 0x6a,
    ...i32c(RESULT_AT),
    0x10, 0,
    ...get(N), ...i32c(RESULT_AT), ...load(0), 0x6a, ...set(N),
    ...i32c(0), ...set(J),
    0x03, 0x40,
    ...get(H), ...get(J), ...load(RESULT_AT), 0x73, ...i32c(16777619), 0x6c, ...set(H),
    ...get(J), ...i32c(4), 0x6a, ...set(J),
    ...get(J), ...i32c(RESULT), 0x49, 0x0d, 0,
    0x0b,
    ...get(I), ...i32c(1), 0x6a, ...set(I),
    ...get(I), ...i32c(queries), 0x49, 0x0d, 0,
    0x0b,
  ];
  const step = [
    ...leb(1), 4, 0x7f,
    0x20, 0, 0x42, ...sleb(STEP_K), 0x51,
    0x04, 0x40,
    ...(queries > 0 ? asking : []),
    ...i32c(0), ...get(N), ...store(WRITES_AT),
    ...i32c(0), ...get(H), ...store(WRITES_AT + 8),
    ...i32c(0), ...get(I), ...store(WRITES_AT + 16),
    0x0b,
    0x0b,
  ];
  const init = [0, 0x0b];
  const types = section(1, vec([[0x60, 2, 0x7f, 0x7f, 0], [0x60, 1, 0x7e, 0]]));
  const imports = section(2, vec([[...name(SERVICE), ...name('query'), 0x00, 0]]));
  const funcs = section(3, vec([[1], [1]]));
  const memory = section(5, vec([[0x01, ...leb(PAGES), ...leb(PAGES)]]));
  const globals = section(6, vec([[0x7f, 0, ...i32c(0), 0x0b], [0x7f, 0, ...i32c(WRITES_AT), 0x0b]]));
  const exports = section(7, vec([
    [...name('memory'), 0x02, 0],
    [...name('init'), 0x00, 1],
    [...name('step'), 0x00, 2],
    [...name('reads_at'), 0x03, 0],
    [...name('writes_at'), 0x03, 1],
  ]));
  const code = section(10, vec([[...leb(init.length), ...init], [...leb(step.length), ...step]]));
  const data = section(11, vec([[0, ...i32c(REQUESTS_AT), 0x0b, ...leb(requests.length), ...requests]]));
  return Buffer.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, ...types, ...imports, ...funcs, ...memory, ...globals, ...exports, ...code, ...data]);
}

export function levelWorld(): Obj {
  const bodies: Obj = {};
  for (let n = 0; n < SHAPES - 1; n++) bodies[`crate_${n}`] = { kind: 'static', shapes: [{ shape: 'crate', contact_material: 'stone' }], pose: { pos: [2 * (n % 50), 0, 2 * Math.floor(n / 50)] } };
  bodies['ball'] = { kind: 'dynamic', shapes: [{ shape: 'ball', contact_material: 'stone' }], pose: { pos: [49, 6, 40] } };
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: 120, substeps: 4, gravity: [0, -9.81, 0], seed: 3979, mode: 'dynamic',
    capacity: { bodies: SHAPES, shapes: SHAPES, joints: 0, contacts: 256, particles: 0 },
    backend: { name: 'rapier3d', version: '=0.36.1' },
    contact_materials: { stone: { friction: 0.5, restitution: 0, density: 1000 } },
    shapes: { crate: { kind: 'box', half: [0.4, 0.4, 0.4] }, ball: { kind: 'sphere', radius: 0.5 } },
    bodies,
  };
}

const sha256 = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');
const LICENSE: Obj = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by a blind redraft for #3979.' };

export function evidenceStore(): string {
  return mkdtempSync(join(tmpdir(), 'deep-3979-4688-b-'));
}

function putEvidence(evidence: string, bytes: Buffer): string {
  const h = sha256(bytes);
  mkdirSync(join(evidence, h.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, h.slice(0, 2), h.slice(2)), bytes);
  return h;
}

export function levelScene(evidence: string, seekers: Record<string, Buffer>): Obj {
  const items: Obj = {};
  const assets: Obj = {};
  items['cam'] = { id: 'cam', name: 'cam', order: 'a000', kind: 'camera@1', params: { projection: 'perspective', position: [49, 30, 100], target: [49, 0, 40], fov: 40 } };
  Object.entries(seekers).forEach(([id, program], i) => {
    const sha = putEvidence(evidence, program);
    items[id] = {
      id, name: id, order: `a${String(i + 1).padStart(3, '0')}`, kind: 'logic@1',
      params: {
        program: sha, step_rate: 60, services: { [SERVICE]: { max_per_step: 1024 } }, budget: { fuel: FUEL },
        writes: { hits: { type: 'i32' }, digest: { type: 'i32' }, calls: { type: 'i32' } },
      },
    };
    assets[`${id}_program`] = { sha256: sha, license: LICENSE };
  });
  return {
    format: 1, profile: 'scene', title: 'Crate level', description: 'Crate level: a blind redraft fixture for #3979.', size: [640, 360], camera: 'cam', seed: 3979,
    transport: { span: '1s', frame_rate: [60, 1] }, requires: { modules: { scene3d: '^1', logic: '^1' } },
    worlds: { [WORLD]: levelWorld() }, items, assets,
  };
}

const SESSION = 'sess-3979b';
const DOC = '01JB3979B00000000000000001';

export function scenario(evidence: string, scene: Obj): Obj {
  return {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-3979b', name: 'Claude Code: crate level', process: { pid: 4397, start: 1000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4397, ppid: 1, start: 1000 }],
    panels: { p1: { rect: [0, 0, 800, 600] } },
    docs: { [DOC]: { panel: 'p1' } },
    calls: [
      { call: 'deep_show', session: SESSION, doc: DOC, document: scene, include: ['issues'] },
      { call: 'logic', doc: DOC, steps: STEP_K + 1 },
    ],
  };
}

export interface Step { query_ns: Record<string, number>; world_hashes: Record<string, Json>; arrays: Record<string, Json>; hash: Record<string, Json> }

export function runLevel(bin: string, sc: Obj, what: string): Step[] {
  const r = spawnSync(bin, ['run'], {
    cwd: REPO,
    input: `${JSON.stringify(sc)}\n`,
    encoding: 'utf8',
    maxBuffer: 1024 * MIB,
    killSignal: 'SIGKILL',
    // deadline: one deep-show run of 31 logic steps on a 2,000-shape level takes seconds; a hung run fails instead of holding the lane
    timeout: 600_000,
  });
  expect(r.error?.message ?? '', `${what}: deep-show run finishes`).toBe('');
  const stdout = r.stdout ?? '';
  expect(r.status, `${what}: deep-show run exits 0; stdout ${stdout.slice(0, 800)}; stderr ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one answer line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as Json, `${what}: the answer`);
  expect(answer['ok'], `${what}: the scenario is answered ok: ${JSON.stringify(answer).slice(0, 1500)}`).toBe(true);
  const [shown, ran] = list(answer['replies'], `${what}: replies`).map((x, i) => obj(x, `${what}: reply ${i}`));
  expect(shown?.['outcome'], `${what}: the level is presented: ${JSON.stringify(shown?.['issues'] ?? shown).slice(0, 1500)}`).toBe('presented');
  const errors = list(shown!['issues'] ?? [], `${what}: issues`).filter((i) => isObj(i) && i['severity'] === 'error');
  expect(errors, `${what}: the level is presented with no error`).toEqual([]);
  expect(ran?.['code'], `${what}: the logic call answers, not refuses: ${JSON.stringify(ran).slice(0, 1500)}`).toBeUndefined();
  expect(ran?.['traps'] ?? [], `${what}: no logic item traps`).toEqual([]);
  const steps = list(ran!['steps'], `${what}: steps`).map((s, i) => obj(s, `${what}: steps[${i}]`));
  expect(steps.map((s) => s['step']), `${what}: steps 0 to ${STEP_K}`).toEqual(Array.from({ length: STEP_K + 1 }, (_, k) => k));
  return steps.map((s, k) => ({
    query_ns: Object.fromEntries(Object.entries(obj(s['query_ns'], `${what}: step ${k}'s query_ns`)).map(([id, ns]) => [id, whole(ns, `${what}: step ${k}'s query_ns.${id}`)])),
    world_hashes: obj(s['world_hashes'], `${what}: step ${k}'s world_hashes`),
    arrays: obj(s['arrays'], `${what}: step ${k}'s arrays`),
    hash: obj(s['hash'], `${what}: step ${k}'s hash`),
  }));
}

export function written(step: Step, item: string, array: string, what: string): number {
  const v = step.arrays[`${item}.${array}`];
  const value = Array.isArray(v) ? v[0] : v;
  return whole(value, `${what}: ${item}.${array}`);
}

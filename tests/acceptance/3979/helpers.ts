import { expect } from 'vitest';
import {
  DOC, REQUEST_BYTES, RESULT_BYTES, arr, assemble, box, handleOf, handlesOf, int, logicCall, obj, presented, rayBytes, runShow, scenario,
  sceneDoc, show, showCall, showSteps, sphere, world, type JsonObject, type JsonValue, type LogicItem, type Program, type Vec3,
} from '../213/helpers.ts';
import { ticker } from '../213/programs.ts';

export const CRITERIA = {
  1: '#3979.3bff3d80',
  2: '#3979.80feba23',
  3: '#3979.3b1d1d7a',
  4: '#3979.8acbe17d',
} as const;

export const SERVICE = 'physics.query_sync@1';
export const PLANTED = 'query_sync_reads_live';
export const FUEL_PER_CALL = 2000;
export const MAX_PER_STEP = 1024;
export const I32_PER_RESULT = RESULT_BYTES / 4;
export const IDENTITY: [number, number, number, number] = [0, 0, 0, 1];

export const syncParams = (m: number, rest: JsonObject): JsonObject => ({ services: { [SERVICE]: { max_per_step: m } }, ...rest });
export const syncAndCastParams = (sync: number, cast: number, rest: JsonObject): JsonObject =>
  ({ services: { [SERVICE]: { max_per_step: sync }, 'physics.cast@1': { max_per_step: cast } }, ...rest });

export function sweepBytes(worldHandle: number, shape: 0 | 1 | 2, size: Vec3, from: Vec3, to: Vec3): Buffer {
  const b = Buffer.alloc(REQUEST_BYTES);
  b.writeUInt32LE(1, 0);
  b.writeUInt32LE(worldHandle >>> 0, 4);
  b.writeUInt32LE(0xffffffff, 8);
  b.writeUInt32LE(shape, 12);
  from.forEach((v, i) => b.writeDoubleLE(v, 24 + 8 * i));
  to.forEach((v, i) => b.writeDoubleLE(v, 48 + 8 * i));
  IDENTITY.forEach((v, i) => { b.writeDoubleLE(v, 72 + 8 * i); b.writeDoubleLE(v, 104 + 8 * i); });
  size.forEach((v, i) => b.writeDoubleLE(v, 136 + 8 * i));
  return b;
}
export function overlapBytes(worldHandle: number, shape: 0 | 1 | 2, size: Vec3, at: Vec3): Buffer {
  const b = Buffer.alloc(REQUEST_BYTES);
  b.writeUInt32LE(2, 0);
  b.writeUInt32LE(worldHandle >>> 0, 4);
  b.writeUInt32LE(0xffffffff, 8);
  b.writeUInt32LE(shape, 12);
  at.forEach((v, i) => b.writeDoubleLE(v, 24 + 8 * i));
  IDENTITY.forEach((v, i) => b.writeDoubleLE(v, 72 + 8 * i));
  size.forEach((v, i) => b.writeDoubleLE(v, 136 + 8 * i));
  return b;
}

export const GALLERY = 'gallery';
export const BALL_START: Vec3 = [6, 20, 0];
export const BALL_RADIUS = 0.5;
export const DOWN_FROM_Y = 50;
export function galleryWorld(): JsonObject {
  const use = (shape: string): JsonObject => ({ shape, contact_material: 'stone' });
  return world({
    contact_materials: { stone: { friction: 0.5, restitution: 0, density: 1000 } },
    shapes: { slab: box([0.5, 2, 2]), post: box([0.5, 0.5, 0.5]), ball: sphere(BALL_RADIUS) },
    bodies: {
      wall: { kind: 'static', shapes: [use('slab')], pose: { pos: [10.5, 0, 0] } },
      post: { kind: 'static', shapes: [use('post')], pose: { pos: [5, 5, 0] } },
      ball: { kind: 'dynamic', shapes: [use('ball')], pose: { pos: BALL_START }, sleep: false },
    },
  });
}
export const galleryScene = (evidence: string, logic: Record<string, LogicItem>): JsonObject =>
  sceneDoc(evidence, { title: 'Query gallery', span: '2s', worlds: { [GALLERY]: galleryWorld() }, logic });

export const RAY_ALONG_X = 0;
export const RAY_DOWN_ONTO_BALL = 1;
export const SPHERE_SWEEP = 2;
export const CAPSULE_SWEEP = 3;
export const BOX_SWEEP = 4;
export const BOX_OVERLAP = 5;
export const REQUEST_NAMES = ['ray along +x', 'ray down onto the ball', 'sphere sweep along +x', 'capsule sweep down onto the ball', 'box sweep up into the post', 'box overlap of the gallery'];
export function galleryRequests(w: number): Buffer[] {
  return [
    rayBytes(w, -1, 100, [0, 0, 0], [1, 0, 0]),
    rayBytes(w, -1, 100, [BALL_START[0], DOWN_FROM_Y, 0], [0, -1, 0]),
    sweepBytes(w, 0, [0.25, 0, 0], [0, 0, 0], [20, 0, 0]),
    sweepBytes(w, 1, [0.5, 0.2, 0], [BALL_START[0], DOWN_FROM_Y, 0], [BALL_START[0], -DOWN_FROM_Y, 0]),
    sweepBytes(w, 2, [0.3, 0.3, 0.3], [5, -3, 0], [5, 15, 0]),
    overlapBytes(w, 2, [8, 30, 3], [5, 10, 0]),
  ];
}

export function probeGalleryHandle(bin: string, evidence: string, what: string): { world: number; bodies: Record<string, number> } {
  const doc = DOC(99);
  const scene = galleryScene(evidence, { probe: { program: ticker(), params: { writes: { n: { type: 'i32' } } } } });
  const [shown, ran] = runShow(bin, scenario(evidence, [doc], [showCall(doc, scene), logicCall(doc, 1)]), `${what}: the handle probe`);
  presented(shown, `${what}: the handle probe`);
  const h = handlesOf(ran, `${what}: the handle probe`);
  return { world: handleOf(h, GALLERY, null, what), bodies: h.bodies[GALLERY] ?? {} };
}

const W = 4096;
const S = 65_536;
const R = 131_072;
const hexData = (b: Buffer): string => Array.from(b, (x) => `\\${x.toString(16).padStart(2, '0')}`).join('');
const head = (o: { pages: number; servicesAt?: number; requests: Buffer }): string => `
(module
  (import "${SERVICE}" "query" (func $query (param i32 i32)))
  (memory (export "memory") ${o.pages} ${o.pages})
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${W}))
  ${o.servicesAt === undefined ? '' : `(global (export "services_at") i32 (i32.const ${o.servicesAt}))`}
  (data (i32.const ${R}) "${hexData(o.requests)}")
  (func (export "init") (param $seed i64))`;

export function syncAndCast(requests: Buffer[], ask: number, key: string): Program {
  const n = requests.length;
  const castAt = W + n * RESULT_BYTES;
  const castResults = S + 16 + REQUEST_BYTES * n;
  const calls = requests.map((_, i) => `(call $query (i32.const ${R + REQUEST_BYTES * i}) (i32.const ${W + RESULT_BYTES * i}))`).join('\n      ');
  return assemble(`sync_and_cast_${key}`, `${head({ pages: 3, servicesAt: S, requests: Buffer.concat(requests) })}
  (func (export "step") (param $k i64)
    (memory.copy (i32.const ${castAt}) (i32.const ${castResults}) (i32.const ${n * RESULT_BYTES}))
    (if (i64.eq (local.get $k) (i64.const ${ask}))
      (then
      ${calls}
      (memory.copy (i32.const ${S + 8}) (i32.const ${R}) (i32.const ${n * REQUEST_BYTES}))
      (i32.store (i32.const ${S}) (i32.const ${n})))
      (else (i32.store (i32.const ${S}) (i32.const 0))))))`);
}
export const syncAndCastWrites = (n: number): JsonObject => ({ sync: { type: 'i32', count: n * I32_PER_RESULT }, cast: { type: 'i32', count: n * I32_PER_RESULT } });

export function everyStep(requests: Buffer[], key: string): Program {
  const calls = requests.map((_, i) => `(call $query (i32.const ${R + REQUEST_BYTES * i}) (i32.const ${W + RESULT_BYTES * i}))`).join('\n    ');
  return assemble(`every_step_${key}`, `${head({ pages: 3, requests: Buffer.concat(requests) })}
  (func (export "step") (param $k i64)
    ${calls}))`);
}
export const everyStepWrites = (n: number): JsonObject => ({ seen: { type: 'i32', count: n * I32_PER_RESULT } });

export function flooder(request: Buffer, m: number, trapStep: number): Program {
  const out = 196_608;
  return assemble(`flooder_${m}_${trapStep}`, `${head({ pages: 4, requests: request })}
  (func (export "step") (param $k i64) (local $c i32) (local $i i32)
    (local.set $c (select (i32.const ${m + 1}) (i32.const ${m}) (i64.eq (local.get $k) (i64.const ${trapStep}))))
    (i32.store (i32.const ${W}) (i32.wrap_i64 (local.get $k)))
    (i32.store (i32.const ${W + 8}) (local.get $c))
    (block $done (loop $each
      (br_if $done (i32.ge_u (local.get $i) (local.get $c)))
      (call $query (i32.const ${R}) (i32.const ${out}))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $each)))))`);
}
export const FLOODER_WRITES: JsonObject = { n: { type: 'i32' }, calls: { type: 'i32' } };

export function volley(requests: Buffer, count: number, key: string): Program {
  const out = 262_144;
  return assemble(`volley_${key}`, `${head({ pages: 8, requests })}
  (func (export "step") (param $k i64) (local $i i32) (local $t i32) (local $at i32)
    (block $done (loop $each
      (br_if $done (i32.ge_u (local.get $i) (i32.const ${count})))
      (local.set $at (i32.add (i32.const ${out}) (i32.mul (local.get $i) (i32.const ${RESULT_BYTES}))))
      (call $query (i32.add (i32.const ${R}) (i32.mul (local.get $i) (i32.const ${REQUEST_BYTES}))) (local.get $at))
      (local.set $t (i32.add (local.get $t) (i32.load (local.get $at))))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $each)))
    (i32.store (i32.const ${W}) (local.get $i))
    (i32.store (i32.const ${W + 8}) (local.get $t))))`);
}
export const VOLLEY_WRITES: JsonObject = { calls: { type: 'i32' }, hits: { type: 'i32' } };

export interface RunOptions { planted?: string; threads?: number; itemOrder?: 'forward' | 'reverse' | 'concurrent' }
export function runLogic(bin: string, evidence: string, doc: string, scene: JsonObject, steps: number, what: string, o: RunOptions = {}): { reply: JsonObject; steps: JsonObject[] } {
  const call: JsonObject = { ...logicCall(doc, steps), ...(o.threads === undefined ? {} : { threads: o.threads }), ...(o.itemOrder ? { item_order: o.itemOrder } : {}) };
  const sc = { ...scenario(evidence, [doc], [showCall(doc, scene), call]), ...(o.planted ? { planted: o.planted } : {}) };
  const [shown, ran] = runShow(bin, sc, what);
  presented(shown, what);
  return { reply: ran!, steps: showSteps(ran, steps, what) };
}

export function bytesOf(step: JsonObject, path: string, what: string): Buffer {
  const words = arr(obj(step['arrays'], `${what}: step ${String(step['step'])}'s arrays`)[path], `${what}: step ${String(step['step'])}'s ${path}`);
  const b = Buffer.alloc(words.length * 4);
  words.forEach((w, i) => b.writeInt32LE(int(w, `${what}: ${path}[${i}]`) | 0, 4 * i));
  return b;
}
export const resultsIn = (b: Buffer): Buffer[] => Array.from({ length: Math.floor(b.length / RESULT_BYTES) }, (_, i) => b.subarray(i * RESULT_BYTES, (i + 1) * RESULT_BYTES));
export const hitCount = (result: Buffer): number => result.readUInt32LE(0);
export const firstHit = (result: Buffer): { id: number; distance: number } => ({ id: result.readUInt32LE(8), distance: result.readDoubleLE(8 + 56) });

export const querySyncCall = (w: JsonObject, state: number, requests: Buffer[]): JsonObject =>
  ({ call: 'query_sync', world: w, state: { step: state }, requests: Buffer.concat(requests).toString('base64') });
export function resultsFrom(reply: JsonObject | undefined, n: number, what: string): Buffer {
  expect(reply?.['ok'], `${what}: query_sync answers: ${show(reply)}`).toBe(true);
  const b = Buffer.from(String(reply!['results']), 'base64');
  expect(b.length, `${what}: ${n} results of ${RESULT_BYTES} bytes`).toBe(n * RESULT_BYTES);
  return b;
}

export function firstDifferingByte(a: Buffer, b: Buffer): number {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return i;
  return -1;
}
export const requestOfByte = (at: number): string => (at < 0 ? 'none' : `${REQUEST_NAMES[Math.floor(at / RESULT_BYTES)] ?? `result ${Math.floor(at / RESULT_BYTES)}`}, byte ${at % RESULT_BYTES}`);

export function perItemNumber(step: JsonObject, field: string, item: string, what: string): number {
  const m = obj(step[field], `${what}: step ${String(step['step'])}'s ${field}`);
  return int(m[item], `${what}: step ${String(step['step'])}'s ${field}.${item}`);
}
export const asJson = (v: unknown): JsonValue => v as JsonValue;

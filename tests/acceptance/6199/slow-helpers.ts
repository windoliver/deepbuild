import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import {
  DOC, FLICKS, HERO, JUMP, LOGIC, RATE, SLOT, STEP, WORLD,
  arr, isObject, num, obj, runOf, runShow, show,
  type JsonObject, type JsonValue, type Run,
} from './helpers.ts';

export const SLOW_CRITERION = '#6199.58133b4a';
export const REMAP = 'slowmo';
export const RATE_ARRAY = `${LOGIC}.rate`;
export const HOPS = `${LOGIC}.hops`;
export const FLIGHTS = `${LOGIC}.flights`;
export const AIR = `${LOGIC}.air`;
export const CHILD = `time_remaps/${REMAP}/child`;
export const HERO_POS = `items/${HERO}/at/pos`;
export const GROUNDED = `${WORLD}.${HERO}.grounded`;
export const WALK = 'walk';
export const HOP = 'hop';
export const FIRST_PRESS = 20;
export const AIRBORNE_AT = 35;
export const FROM = 60;
export const SAVE_STEP = 100;
export const TO = 140;
export const SECOND_PRESS = 150;
export const END = 300;
export const QUARTER = 0.25;
export const HOLD = 0;
export const POSE_TOL = 1e-4;
const SESSION = 'sess-6199';
const WALK_SPEED = 2;
const HOP_HEIGHT = 1;
const FLIGHT_AIR = 20;
const START_X = 1.5;
const RADIUS = 0.3;
const HALF_HEIGHT = 0.6;
const STANDING = 0.01 + HALF_HEIGHT + RADIUS;
const MIB = 1024 * 1024;

export const childAt = (rate: number, step: number): number => {
  let c = 0;
  for (let j = 0; j < step; j++) c += (j >= FROM && j < TO ? rate : 1) * STEP;
  return Math.floor(c);
};

const press = (step: number, seq: number): JsonObject => ({ t: step * STEP, seq, control: JUMP, value: 1, writer: 'you', player: 1 });
export const TRACK: JsonObject[] = [press(FIRST_PRESS, 0), press(SECOND_PRESS, 1)];
export const AFTER_SAVE: JsonObject[] = TRACK.filter((e) => (e['t'] as number) > (SAVE_STEP - 1) * STEP);

const sha256 = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');
function putEvidence(evidence: string, bytes: Uint8Array): string {
  const h = sha256(bytes);
  mkdirSync(join(evidence, h.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, h.slice(0, 2), h.slice(2)), bytes);
  return h;
}
const present = (document: JsonObject): JsonObject => ({ call: 'deep_show', session: SESSION, doc: DOC, document, include: ['issues'] });
function presented(reply: JsonObject | undefined, what: string): void {
  const r = obj(reply, what);
  expect(r['outcome'], `${what} is presented: ${show(r['issues'] ?? r, 3000)}`).toBe('presented');
  const errors = arr(r['issues'] ?? [], `${what}: issues`).filter((i) => isObject(i) && i['severity'] === 'error');
  expect(errors, `${what} is presented with no error`).toEqual([]);
}
const use = (shape: string): JsonObject => ({ shape, contact_material: 'm' });
function slowWorld(): JsonObject {
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: RATE, substeps: 4, gravity: [0, -9.81, 0], seed: 6199, mode: 'dynamic',
    capacity: { bodies: 4, shapes: 4, joints: 0, contacts: 64, particles: 0 },
    contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } },
    shapes: { capsule: { kind: 'capsule', half_height: HALF_HEIGHT, radius: RADIUS }, ground: { kind: 'box', half: [10, 0.5, 4] } },
    bodies: {
      ground: { kind: 'static', shapes: [use('ground')], pose: { pos: [0, -0.5, 0] } },
      lower: { kind: 'static', shapes: [use('ground')], pose: { pos: [20, -1.5, 0] } },
      [HERO]: { kind: 'character', shapes: [use('capsule')], pose: { pos: [START_X, STANDING, 0] }, character: { rate: 'document' } },
    },
    inputs: {
      [WALK]: { kind: 'move', targets: [HERO], on: { logic: LOGIC }, velocity: [WALK_SPEED, 0, 0] },
      [HOP]: { kind: 'jump', targets: [HERO], on: { logic: LOGIC } },
    },
    outputs: {
      hero_grounded: { from: HERO, read: 'grounded' },
      [HERO]: { from: HERO, read: 'pose', to: `items/${HERO}/at`, interpolate: 'hold' },
    },
    checkpoint: { every: 1, budget: 64 * MIB },
  };
}

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #6199 acceptance tests.' };
const WRITES: JsonObject = { hops: { type: 'i32' }, flights: { type: 'i32' }, air: { type: 'i32' }, request: { type: 'i32' }, rate: { type: 'f64', count: 1 } };
function slowDocument(program: string): JsonObject {
  const item = (id: string, order: string, rest: JsonObject): JsonObject => ({ id, name: id, order, ...rest });
  return {
    format: 1, profile: 'scene', title: 'The slowed lab', description: 'A world slowed by a logic time remap, with a walking character and one save slot: a #6199 acceptance fixture.',
    size: [640, 360], camera: 'cam', seed: 6199, transport: { span: '6s', frame_rate: [60, 1] },
    requires: { modules: { scene3d: '^1', logic: '^1', physics: '^1' } },
    controls: { [JUMP]: { kind: 'slider', class: 'document', label: 'Jump', role: 'slider', range: [0, 1], default: 0, increment: 1 } },
    worlds: { [WORLD]: slowWorld() },
    time_remaps: { [REMAP]: { target: WORLD, map: { logic: { rate: RATE_ARRAY } } } },
    items: {
      cam: item('cam', 'a000', { kind: 'camera@1', params: { projection: 'perspective', position: [6, 3, 14], target: [6, 1, 0], fov: 50 } }),
      [HERO]: item(HERO, 'a001', { kind: 'mark.box@1', params: { size: [2 * RADIUS, 2 * (HALF_HEIGHT + RADIUS), 2 * RADIUS] }, at: { pos: [START_X, STANDING, 0] } }),
      [LOGIC]: item(LOGIC, 'a002', {
        kind: 'logic@1',
        params: { program, step_rate: RATE, reads: [JUMP, GROUNDED], writes: WRITES, saves: { slots: SLOT, request: 'request' }, fires: { [WORLD]: [WALK, HOP] } },
      }),
    },
    assets: { coach_program: { sha256: program, license: LICENSE } },
  };
}

interface Offsets { jump: number; grounded: number; hops: number; flights: number; air: number; request: number; rate: number }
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
const HOP_SLOT = FIRES_AT + 4;
function pilotBytes(at: Offsets | null, slow: number): Buffer {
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
  const [AIR_AT, FLOWN, HOPPED] = [8192, 8196, 8200];
  const G = 1;
  const inSpan = [0x20, 0x00, ...i64(FROM), 0x5a, 0x20, 0x00, ...i64(TO), 0x54, 0x71];
  const step = at === null ? [] : [
    ...i32(W + at.rate), ...f64(slow), ...f64(1), ...inSpan, 0x1b, 0x39, 0x00, 0x00,
    0x20, 0x00, 0x50, 0x04, 0x40, ...store(FIRES_AT, i32(1)), 0x0b,
    ...load(at.grounded), ...i32(0), 0x47, 0x21, G,
    0x20, G, 0x04, 0x40,
    ...load(AIR_AT), ...i32(FLIGHT_AIR), 0x4b, 0x04, 0x40, ...inc(FLOWN), 0x0b,
    ...store(AIR_AT, i32(0)),
    0x05,
    ...inc(AIR_AT),
    0x0b,
    ...load(at.jump), ...i32(0), 0x47, 0x04, 0x40,
    ...store(HOP_SLOT, i32(1)),
    ...i32(HOP_SLOT + 4), ...f64(HOP_HEIGHT), 0x39, 0x00, 0x00,
    ...inc(HOPPED),
    0x0b,
    ...store(W + at.hops, load(HOPPED)),
    ...store(W + at.flights, load(FLOWN)),
    ...store(W + at.air, load(AIR_AT)),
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
    present(slowDocument(putEvidence(evidence, pilotBytes(null, 1)))),
    { call: 'deep_query', session: SESSION, doc: DOC, what: 'logic', items: [LOGIC], steps: [] },
  ], 'the layout probe');
  presented(r[0], 'the slowed lab with the layout probe as its program');
  const read = obj(obj(obj(r[1], 'deep_query')['logic'], `deep_query's logic read: ${show(r[1], 800)}`)[LOGIC], `deep_query: logic.${LOGIC}`);
  const entries = arr(obj(read['region_map'], 'the region map')['entries'], 'the region map\'s entries').map((e, i) => obj(e, `the region map's entry ${i}`));
  const at = (region: string, n: string): number => {
    const e = entries.find((x) => x['region'] === region && x['name'] === n);
    expect(e, `the region map has the ${region} entry ${n}: ${show(entries, 800)}`).toBeTruthy();
    return num(e!['offset'], `the ${region} entry ${n}'s offset`);
  };
  offsets = {
    jump: at('reads', JUMP), grounded: at('reads', GROUNDED),
    hops: at('writes', 'hops'), flights: at('writes', 'flights'), air: at('writes', 'air'), request: at('writes', 'request'), rate: at('writes', 'rate'),
  };
  return offsets;
}
export function slowDoc(bin: string, evidence: string, slow: number): JsonObject {
  return slowDocument(putEvidence(evidence, pilotBytes(offsetsOf(bin, evidence), slow)));
}

export type V3 = [number, number, number];
function v3(v: JsonValue | undefined, what: string): V3 {
  const a = arr(v, what);
  expect(a.length, `${what} holds three numbers: ${show(v)}`).toBe(3);
  return [num(a[0], `${what}[0]`), num(a[1], `${what}[1]`), num(a[2], `${what}[2]`)];
}

export interface Fresh { run: Run; child: number; hero: V3 }
export function freshRun(bin: string, evidence: string, document: JsonObject, what: string): Fresh {
  const r = runShow(bin, evidence, [
    present(document),
    { call: 'logic', doc: DOC, steps: END, track: TRACK },
    { call: 'eval', doc: DOC, t: SAVE_STEP * STEP, paths: [CHILD, HERO_POS], track: TRACK },
  ], what);
  presented(r[0], `${what}: the slowed lab`);
  const at = `${what}: eval at step ${SAVE_STEP}`;
  const e = obj(r[2], at);
  expect(e['outcome'], `${at} is evaluated: ${show(e, 1500)}`).toBe('evaluated');
  const values = obj(e['values'], `${at}: values`);
  const child = values[CHILD];
  expect(Number.isSafeInteger(child), `${at}: ${CHILD} is a whole number of flicks, got ${show(child)}`).toBe(true);
  return { run: runOf(r[1], what), child: child as number, hero: v3(values[HERO_POS], `${at}: ${HERO_POS}`) };
}

export function writeSave(bin: string, evidence: string, document: JsonObject, dir: string, what: string): string {
  const r = runShow(bin, evidence, [present(document), { call: 'logic', doc: DOC, steps: SAVE_STEP + 1, track: TRACK, saves_dir: dir }], what);
  presented(r[0], `${what}: the slowed lab`);
  expect(r[1]!['code'], `${what}: the logic call runs: ${show(r[1], 2500)}`).toBeUndefined();
  const saves = arr(r[1]!['saves'], `${what}: the logic call's saves`).map((s, i) => obj(s, `${what}: saves[${i}]`));
  expect(saves.length, `${what}: one save, as its steps asked: ${show(saves as JsonValue, 2500)}`).toBe(1);
  const s = saves[0]!;
  expect(s['code'], `${what}: the save at step ${SAVE_STEP} is made, not refused: ${show(s, 2500)}`).toBeUndefined();
  expect([s['item'], s['slot'], s['step'], s['ended']], `${what}: the save is ${LOGIC}'s slot ${SLOT} at step ${SAVE_STEP}, not ended: ${show(s, 2500)}`).toEqual([LOGIC, SLOT, SAVE_STEP, false]);
  const hash = s['hash'];
  expect(typeof hash, `${what}: the save's hash is a string: ${show(s, 2500)}`).toBe('string');
  const files = readdirSync(dir).filter((f) => /^[0-9a-f]{64}\.save$/.test(f)).map((f) => f.slice(0, 64));
  expect(files, `${what}: the saves folder keeps that one save`).toEqual([hash as string]);
  return hash as string;
}

export interface Opened { run: Run; hero: V3 }
export function openSave(bin: string, evidence: string, document: JsonObject, dir: string, what: string): Opened {
  const r = runShow(bin, evidence, [present(document), { call: 'open_save', doc: DOC, saves_dir: dir, slot: SLOT, track: AFTER_SAVE, steps: END }], what);
  presented(r[0], `${what}: the slowed lab`);
  const reply = obj(r[1], `${what}: open_save`);
  expect(reply['ok'], `${what}: the save opens: ${show(reply, 2500)}`).toBe(true);
  expect(num(obj(reply['opened'], `${what}: opened`)['step'], `${what}: opened.step`), `${what}: the save opens at step ${SAVE_STEP}`).toBe(SAVE_STEP);
  const world = obj(obj(reply['worlds'], `${what}: worlds`)[WORLD], `${what}: worlds.${WORLD}`);
  const hero = v3(obj(world[HERO], `${what}: worlds.${WORLD}.${HERO}`)['pos'], `${what}: worlds.${WORLD}.${HERO}.pos`);
  return { run: runOf(reply, what), hero };
}

export const seconds = (flicks: number): string => `${(flicks / FLICKS).toFixed(4)} s`;

export function judgeWorld(opened: Run, fresh: Run): string[] {
  const got = [...opened.world.keys()].sort((a, b) => a - b);
  if (got.length < 2) return [`step ${SAVE_STEP}: the opened run holds ${got.length} step hashes of world ${WORLD}, not one at the save and one at each later step`];
  const first = got[0]!;
  const wanted = [...fresh.world.keys()].filter((k) => k >= first);
  if (wanted.length === 0) return [`step ${first}: the uninterrupted run holds no step hash of world ${WORLD} from the step the save opens at`];
  const keys = [...new Set([...got, ...wanted])].sort((a, b) => a - b);
  for (const k of keys) {
    const want = fresh.world.get(k);
    const have = opened.world.get(k);
    if (want !== have) return [`step ${k}: world ${WORLD}'s step hash is ${have ?? 'missing'} after the open and ${want ?? 'missing'} in the uninterrupted run; the first step that differs`];
  }
  return [];
}

export function judgeLogic(opened: Run, fresh: Run): string[] {
  for (let k = SAVE_STEP; k < END; k++) {
    const want = fresh.logic.get(k);
    const have = opened.logic.get(k);
    if (want === undefined) return [`step ${k}: the uninterrupted run holds no step hash of ${LOGIC}`];
    if (have !== want) {
      const read = (r: Run, n: string): string => { try { return JSON.stringify(r.arrays(k, n)); } catch { return 'missing'; } };
      const parts = [RATE_ARRAY, AIR, FLIGHTS, HOPS].map((n) => `${n} ${read(opened, n)} against ${read(fresh, n)}`).join(', ');
      return [`step ${k}: ${LOGIC}'s step hash is ${have ?? 'missing'} after the open and ${want} in the uninterrupted run; the first step that differs (${parts})`];
    }
  }
  return [];
}

export function judgeRates(opened: Run, fresh: Run, rate: number): string[] {
  let child = childAt(rate, SAVE_STEP);
  for (let k = SAVE_STEP; k < END; k++) {
    const want = fresh.arrays(k, RATE_ARRAY)[0]!;
    let have: number | undefined;
    try { have = opened.arrays(k, RATE_ARRAY)[0]; } catch { have = undefined; }
    if (have !== want) return [`step ${k}: child time advances at rate ${have ?? 'missing'} after the open and ${want} in the uninterrupted run, from child time ${seconds(child)}; the first step that differs`];
    child += want * STEP;
  }
  return [];
}

export function judgePose(opened: V3, fresh: V3): string[] {
  const gap = Math.max(...opened.map((v, i) => Math.abs(v - fresh[i]!)));
  return gap <= POSE_TOL ? [] : [`step ${SAVE_STEP}: ${HERO} stands at ${opened.join(', ')} after the open and ${fresh.join(', ')} in the uninterrupted run, ${gap} m apart`];
}

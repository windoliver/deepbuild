import type { Program } from '../190/helpers.ts';
import { assemble } from '../416/interfaces/wat.ts';
import { STRAIGHT } from '../923/fixtures.ts';
import { BRAKE_N, DRIVE_N, G, LAP, LOGIC_HZ, MAX_CARS, R, STEER_FULL, WIDTH, type Car, type Grid, type Query, type Role } from './fixtures.ts';

export const PAGES = 32;
export const READS_AT = 0;
export const FIRES_AT = 4096;
export const WRITES_AT = 8192;
export const OWN_AT = 12288;
export const CARS_AT = 12352;
export const QUERY_AT = 16320;
export const DATA_AT = 16384;
export const ASSETS_AT = 262_144;
export const STATE_AT = 1 << 20;
export const BUILT_TABLE_AT = ASSETS_AT + 4;
export const CAR_BYTES = 40;
export const TABLE_CAR_BYTES = 64;
export const TABLE_HEAD = 40;
export const QUERY_BYTES = 64;
export const COURSE_SPACING = 0.5;
export const WHEELBASE = 2.5;
export const GRIP = 1;
export const STEER_MAX = 35;

export const STEP_SIGNATURE = { name: 'step', params: ['i32', 'i32', 'i32', 'i32', 'i32'], results: ['i32'] };

type WriteType = 'i32' | 'f64' | 'vec3';
export type Writes = Record<string, { type: WriteType; count?: number }>;
const many = (type: WriteType) => ({ type, count: MAX_CARS });
export const WRITES: Writes = {
  drive: many('f64'), steer: many('f64'), brake: many('f64'), lane: many('f64'), along: many('f64'), state: many('i32'),
  x: many('f64'), z: many('f64'), yaw: many('f64'), v: many('f64'), n: { type: 'i32' },
  ppos: { type: 'vec3' }, pyaw: { type: 'f64' }, pspeed: { type: 'f64' }, alive: { type: 'i32' }, rows: { type: 'i32', count: 9 }, count: { type: 'i32' },
};
const BYTES: Record<WriteType, number> = { i32: 4, f64: 8, vec3: 24 };
export const OUT: Record<string, number> = (() => {
  const at: Record<string, number> = {};
  let size = 0;
  for (const [name, w] of Object.entries(WRITES)) { at[name] = size; size += Math.ceil((BYTES[w.type] * (w.count ?? 1)) / 8) * 8; }
  return at;
})();
export const OUT_BLOCK = ['drive', 'steer', 'brake', 'lane', 'along', 'state'] as const;

const i = (v: number): string => `(i32.const ${v})`;
const f = (v: number): string => `(f64.const ${Number.isInteger(v) ? v.toFixed(1) : String(v)})`;
const hex = (b: Buffer): string => Array.from(b, (x) => `\\${x.toString(16).padStart(2, '0')}`).join('');
const tag = (s: string): string => s.replace(/[^A-Za-z0-9]+/g, '_');

export function queryBytes(q: Query): Buffer {
  const b = Buffer.alloc(QUERY_BYTES);
  b.writeInt32LE(q.player, 0);
  b.writeUInt32LE(q.catchUp ? 1 : 0, 4);
  [q.lookAhead, q.gap, q.pass, q.catchUp?.lead ?? 0, q.catchUp?.ease ?? 0, q.catchUp?.push ?? 0].forEach((v, k) => b.writeDoubleLE(v, 8 + 8 * k));
  return b;
}

export function coursePoints(): [number, number][] {
  const n = Math.ceil(LAP / COURSE_SPACING);
  return Array.from({ length: n }, (_, k) => (k / n) * LAP).map((s): [number, number] => {
    if (s < STRAIGHT) return [0, s];
    if (s < STRAIGHT + Math.PI * R) { const t = (s - STRAIGHT) / R; return [-R + R * Math.cos(t), STRAIGHT + R * Math.sin(t)]; }
    if (s < 2 * STRAIGHT + Math.PI * R) return [-2 * R, STRAIGHT - (s - STRAIGHT - Math.PI * R)];
    const u = (s - 2 * STRAIGHT - Math.PI * R) / R;
    return [-R - R * Math.cos(u), -R * Math.sin(u)];
  });
}

export function tableBytes(cars: Car[]): Buffer {
  const pts = coursePoints();
  const b = Buffer.alloc(TABLE_HEAD + TABLE_CAR_BYTES * cars.length + 16 * pts.length);
  b.writeUInt32LE(pts.length, 0);
  b.writeUInt32LE(1, 4);
  b.writeDoubleLE(WIDTH, 8);
  b.writeUInt32LE(cars.length, 16);
  b.writeDoubleLE(G, 24);
  b.writeDoubleLE(1 / LOGIC_HZ, 32);
  cars.forEach((c, k) => [c.skill, DRIVE_N, BRAKE_N, c.lineError ?? 0, WHEELBASE, GRIP, STEER_MAX].forEach((v, j) => b.writeDoubleLE(v, TABLE_HEAD + TABLE_CAR_BYTES * k + 8 * j)));
  pts.forEach((p, k) => { b.writeDoubleLE(p[0], TABLE_HEAD + TABLE_CAR_BYTES * cars.length + 16 * k); b.writeDoubleLE(p[1], TABLE_HEAD + TABLE_CAR_BYTES * cars.length + 16 * k + 8); });
  return b;
}

const header = (module: string): string => `
  (import "env" "__linear_memory" (memory ${PAGES} ${PAGES}))
  (import "${module}" "step" (func $step (param i32 i32 i32 i32 i32) (result i32)))
  (global (export "reads_at") i32 ${i(READS_AT)})
  (global (export "writes_at") i32 ${i(WRITES_AT)})
  (global (export "fires_at") i32 ${i(FIRES_AT)})
  (global (export "assets_at") i32 ${i(ASSETS_AT)})
  (func (export "init") (param $seed i64)
    (i64.store ${i(QUERY_AT + 56)} (local.get $seed)))`;

const W = (name: string, k = 0): number => WRITES_AT + OUT[name]! + k;
const copyCarWrites = (n: number): string => Array.from({ length: n }, (_, c) => `
    (f64.store ${i(W('x', 8 * c))} (f64.load ${i(CARS_AT + CAR_BYTES * c)}))
    (f64.store ${i(W('z', 8 * c))} (f64.load ${i(CARS_AT + CAR_BYTES * c + 16)}))
    (f64.store ${i(W('yaw', 8 * c))} (f64.load ${i(CARS_AT + CAR_BYTES * c + 24)}))
    (f64.store ${i(W('v', 8 * c))} (f64.load ${i(CARS_AT + CAR_BYTES * c + 32)}))`).join('');
const callStep = (tableAt: number): string => `
    (i32.store ${i(W('n'))} (call $step ${i(STATE_AT)} ${i(tableAt)} ${i(QUERY_AT)} ${i(CARS_AT)} ${i(WRITES_AT)}))`;

export const probeText = (): string => `(module
  (memory (export "memory") ${PAGES} ${PAGES})
  (global (export "reads_at") i32 ${i(READS_AT)})
  (global (export "writes_at") i32 ${i(WRITES_AT)})
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)))`;
export const probe = (): Program => assemble('probe5990', probeText());

export interface CarReads { pos: number; yaw: number; speed: number }
export interface DocumentProgram { module: string; grid: Grid; query: Query; reads: { pad?: number; cars: CarReads[] } }

const THROTTLE = OWN_AT, BRAKE = OWN_AT + 4, SX = OWN_AT + 8;
const fire = (slot: number, value: string): string => `
    (i32.store ${i(FIRES_AT + 12 * slot)} (i32.const 1))
    (f64.store ${i(FIRES_AT + 12 * slot + 4)} ${value})`;
function firesFor(c: number, role: Role): string {
  const [brake, drive, steer] = [3 * c, 3 * c + 1, 3 * c + 2];
  if (role === 'held') return fire(brake, f(BRAKE_N)) + fire(drive, f(0)) + fire(steer, f(0));
  if (role === 'player') {
    return fire(brake, `(select ${f(BRAKE_N)} ${f(0)} (i32.load ${i(BRAKE)}))`) + fire(drive, `(select ${f(DRIVE_N)} ${f(0)} (i32.load ${i(THROTTLE)}))`)
      + fire(steer, `(f64.mul (f64.div (f64.load ${i(SX)}) ${f(64)}) ${f(STEER_FULL)})`);
  }
  return fire(brake, `(f64.load ${i(W('brake', 8 * c))})`) + fire(drive, `(f64.load ${i(W('drive', 8 * c))})`) + fire(steer, `(f64.load ${i(W('steer', 8 * c))})`);
}
function padLoop(pad: number): string {
  return `
    (block $read (loop $each
      (br_if $read (i32.ge_u (local.get $q) (i32.load ${i(pad)})))
      (local.set $e (i32.add ${i(pad + 16)} (i32.mul (local.get $q) (i32.const 24))))
      (local.set $tag (i32.load (local.get $e)))
      (local.set $of (i32.load offset=4 (local.get $e)))
      (if (i32.and (i32.eqz (local.get $tag)) (i32.eqz (local.get $of))) (then (i32.store ${i(THROTTLE)} (i32.const 1))))
      (if (i32.and (i32.eqz (local.get $tag)) (i32.eq (local.get $of) (i32.const 1))) (then (i32.store ${i(BRAKE)} (i32.const 1))))
      (if (i32.and (i32.eq (local.get $tag) (i32.const 3)) (i32.eqz (local.get $of))) (then (i32.store ${i(THROTTLE)} (i32.const 0))))
      (if (i32.and (i32.eq (local.get $tag) (i32.const 3)) (i32.eq (local.get $of) (i32.const 1))) (then (i32.store ${i(BRAKE)} (i32.const 0))))
      (if (i32.and (i32.eq (local.get $tag) (i32.const 1)) (i32.eqz (local.get $of)))
        (then (f64.store ${i(SX)} (f64.convert_i32_s (i32.load offset=8 (local.get $e))))))
      (local.set $q (i32.add (local.get $q) (i32.const 1)))
      (br $each)))`;
}

export function documentProgram(p: DocumentProgram): Program {
  const n = p.grid.cars.length;
  const player = p.grid.roles.indexOf('player');
  const shown = player >= 0 ? player : 0;
  if (player >= 0 && p.reads.pad === undefined) throw Error('a piece with a player car reads the pad');
  const copyReads = p.reads.cars.map((r, c) => `
    (memory.copy ${i(CARS_AT + CAR_BYTES * c)} ${i(READS_AT + r.pos)} (i32.const 24))
    (f64.store ${i(CARS_AT + CAR_BYTES * c + 24)} (f64.load ${i(READS_AT + r.yaw)}))
    (f64.store ${i(CARS_AT + CAR_BYTES * c + 32)} (f64.load ${i(READS_AT + r.speed)}))`).join('');
  const row = (k: number): string => `
    (i32.store ${i(W('rows', 12 * k))} ${i(k)})
    (i32.store ${i(W('rows', 12 * k + 4))} (i32.const 0))
    (i32.store ${i(W('rows', 12 * k + 8))} (i32.const 0))`;
  const text = `(module ${header(p.module)}
  (func (export "step") (param $k i64)
    (local $q i32) (local $e i32) (local $tag i32) (local $of i32)
    ${player >= 0 ? padLoop(READS_AT + p.reads.pad!) : ''}
    ${copyReads}
    ${copyCarWrites(n)}
    ${callStep(BUILT_TABLE_AT)}
    ${p.grid.roles.map((role, c) => firesFor(c, role)).join('')}
    (memory.copy ${i(W('ppos'))} ${i(CARS_AT + CAR_BYTES * shown)} (i32.const 24))
    (f64.store ${i(W('pyaw'))} (f64.load ${i(CARS_AT + CAR_BYTES * shown + 24)}))
    (f64.store ${i(W('pspeed'))} (f64.load ${i(CARS_AT + CAR_BYTES * shown + 32)}))
    (i32.store ${i(W('alive'))} (i32.const 1))
    ${row(0)}${row(1)}${row(2)}
    (i32.store ${i(W('count'))} (i32.const 3)))
  (data ${i(QUERY_AT)} "${hex(queryBytes(p.query))}"))`;
  return assemble(`rivals_${tag(p.module)}_${n}_${p.grid.roles.join('')}_${p.query.player}_${p.query.catchUp ? 'cu' : 'no'}`, text, 'program');
}

export interface Sample { x: number; z: number; yaw: number; speed: number }
export function benchStates(n: number, steps: number): Sample[][] {
  const pts = coursePoints();
  return Array.from({ length: steps }, (_, k) => Array.from({ length: n }, (_, c) => {
    const s = (12 * c + 0.3 * k) % LAP;
    const at = pts[Math.floor(s / COURSE_SPACING) % pts.length]!;
    const next = pts[(Math.floor(s / COURSE_SPACING) + 1) % pts.length]!;
    const yaw = (Math.atan2(next[0] - at[0], next[1] - at[1]) * 180) / Math.PI;
    return { x: at[0] + (c % 2 ? 0.7 : -0.7), z: at[1], yaw, speed: 10 + c };
  }));
}

export function benchProgram(module: string, cars: Car[], query: Query, states: Sample[][]): Program {
  const n = cars.length;
  const table = tableBytes(cars);
  const statesAt = DATA_AT + Math.ceil(table.length / 8) * 8;
  const block = Buffer.alloc(CAR_BYTES * n * states.length);
  states.forEach((row, k) => row.forEach((s, c) => [s.x, 0, s.z, s.yaw, s.speed].forEach((v, j) => block.writeDoubleLE(v, CAR_BYTES * (n * k + c) + 8 * j))));
  if (statesAt + block.length > ASSETS_AT) throw Error('the bench data runs into the assets');
  const text = `(module ${header(module)}
  (func (export "step") (param $k i64)
    (local $at i32)
    (local.set $at (select (i32.wrap_i64 (local.get $k)) ${i(states.length - 1)} (i64.lt_u (local.get $k) (i64.const ${states.length}))))
    (memory.copy ${i(CARS_AT)} (i32.add ${i(statesAt)} (i32.mul (local.get $at) ${i(CAR_BYTES * n)})) ${i(CAR_BYTES * n)})
    ${copyCarWrites(n)}
    ${callStep(DATA_AT)})
  (data ${i(QUERY_AT)} "${hex(queryBytes(query))}")
  (data ${i(DATA_AT)} "${hex(table)}")
  (data ${i(statesAt)} "${hex(block)}"))`;
  return assemble(`bench_${tag(module)}_${n}_${states.length}`, text, 'program');
}

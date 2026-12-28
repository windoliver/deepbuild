import { createHash } from 'node:crypto';
import type { Program } from '../190/helpers.ts';
import { assemble } from '../939/wat.ts';
import { GRAVITY, HEAD, JUMP_HEIGHT, JUMP_INDEX, KILL_LINE, LOOK_RATE, SPEED, STEP_UP, WALL_INDEX, WALL_REACH, WALL_SPEED, type V3 } from './fixtures.ts';

export const MEMORY_PAGES = 256;
export const READS_AT = 0;
export const DATA_AT = 1024;
export const OWN_AT = 8192;
export const WRITES_AT = 16384;
export const ASSETS_AT = 4 * 1024 * 1024;

export interface Slot { at: number; size: number }
export interface SpaceBox { min: V3; max: V3; climb: boolean }
export interface SpaceProgram {
  rate: number;
  boxes: SpaceBox[];
  start: V3;
  yaw: number;
  slots: Record<string, Slot>;
  pad: number;
  open: number[] | null;
  actions: number;
  ignoresStick: boolean;
  jumps: boolean;
  wallOpen: boolean;
  airJumps: number;
  edge: number;
  push: { step: number; by: V3 } | null;
  unlisted: [number, number] | null;
  listFrom: number;
}

const c = (v: number): string => `(f64.const ${Number.isInteger(v) ? v.toFixed(1) : String(v)})`;
const i = (v: number): string => `(i32.const ${v})`;
const BOX_BYTES = 56;
const SX = OWN_AT, SY = OWN_AT + 8, VY = OWN_AT + 16, X = OWN_AT + 24, Y = OWN_AT + 32, Z = OWN_AT + 40, YAW_AT = OWN_AT + 48;
const GROUNDED = OWN_AT + 56, AIR_LEFT = OWN_AT + 60, READY = OWN_AT + 64, JUMPED = OWN_AT + 68, ALIVE = OWN_AT + 72;

function boxData(boxes: SpaceBox[]): string {
  const b = Buffer.alloc(BOX_BYTES * boxes.length);
  boxes.forEach((x, k) => {
    [x.min[0], x.min[1], x.min[2], x.max[0], x.max[1], x.max[2], x.climb ? 1 : 0].forEach((v, j) => b.writeDoubleLE(v, BOX_BYTES * k + 8 * j));
  });
  return Array.from(b, (v) => `\\${v.toString(16).padStart(2, '0')}`).join('');
}

const SIN = `
  (func $sin (param $x f64) (result f64) (local $x2 f64) (local $s f64)
    (local.set $x (f64.sub (local.get $x) (f64.mul (f64.nearest (f64.div (local.get $x) (f64.const 6.283185307179586))) (f64.const 6.283185307179586))))
    (if (f64.gt (local.get $x) (f64.const 1.5707963267948966)) (then (local.set $x (f64.sub (f64.const 3.141592653589793) (local.get $x)))))
    (if (f64.lt (local.get $x) (f64.const -1.5707963267948966)) (then (local.set $x (f64.sub (f64.const -3.141592653589793) (local.get $x)))))
    (local.set $x2 (f64.mul (local.get $x) (local.get $x)))
    (local.set $s (f64.sub (f64.const 1) (f64.div (local.get $x2) (f64.const 156))))
    (local.set $s (f64.sub (f64.const 1) (f64.mul (f64.div (local.get $x2) (f64.const 110)) (local.get $s))))
    (local.set $s (f64.sub (f64.const 1) (f64.mul (f64.div (local.get $x2) (f64.const 72)) (local.get $s))))
    (local.set $s (f64.sub (f64.const 1) (f64.mul (f64.div (local.get $x2) (f64.const 42)) (local.get $s))))
    (local.set $s (f64.sub (f64.const 1) (f64.mul (f64.div (local.get $x2) (f64.const 20)) (local.get $s))))
    (local.set $s (f64.sub (f64.const 1) (f64.mul (f64.div (local.get $x2) (f64.const 6)) (local.get $s))))
    (f64.mul (local.get $x) (local.get $s)))`;

export function spaceProgram(s: SpaceProgram): Program {
  const n = s.boxes.length;
  const slot = (name: string): Slot => {
    const v = s.slots[name];
    if (!v) throw Error(`no write slot for ${name}`);
    return v;
  };
  const pos = slot('pos');
  const op = pos.size / 3 === 4 ? 'f32' : 'f64';
  const store = (at: number, v: string): string => (op === 'f32' ? `(f32.store (i32.const ${at}) (f32.demote_f64 ${v}))` : `(f64.store (i32.const ${at}) ${v})`);
  const yaw = slot('yaw');
  const yawStore = yaw.size === 4 ? `(f32.store (i32.const ${yaw.at}) (f32.demote_f64 (f64.load (i32.const ${YAW_AT}))))` : `(f64.store (i32.const ${yaw.at}) (f64.load (i32.const ${YAW_AT})))`;
  const field = (k: number): string => `(f64.load offset=${8 * k} (local.get $b))`;
  const eachBox = (body: string): string => `
    (local.set $j (i32.const 0))
    (block $done (loop $next
      (br_if $done (i32.ge_u (local.get $j) ${i(n)}))
      (local.set $b (i32.add ${i(DATA_AT)} (i32.mul (local.get $j) ${i(BOX_BYTES)})))
      ${body}
      (local.set $j (i32.add (local.get $j) (i32.const 1)))
      (br $next)))`;
  const insideFull = `(i32.and (i32.and (f64.gt (local.get $cx) ${field(0)}) (f64.lt (local.get $cx) ${field(3)})) (i32.and (f64.gt (local.get $cz) ${field(2)}) (f64.lt (local.get $cz) ${field(5)})))`;
  const insideSupport = `(i32.and (i32.and (f64.gt (local.get $cx) (f64.add ${field(0)} ${c(s.edge)})) (f64.lt (local.get $cx) (f64.sub ${field(3)} ${c(s.edge)}))) (i32.and (f64.gt (local.get $cz) (f64.add ${field(2)} ${c(s.edge)})) (f64.lt (local.get $cz) (f64.sub ${field(5)} ${c(s.edge)}))))`;
  const gapTo = (lo: number, hi: number, v: string): string => `(f64.max (f64.const 0) (f64.max (f64.sub ${field(lo)} ${v}) (f64.sub ${v} ${field(hi)})))`;
  const rows = slot('rows');
  const count = slot('count');
  const listed = (k: number): string => `(i32.and (i64.ge_s (local.get $k) (i64.const ${s.listFrom})) ${k === 0 && s.unlisted ? `(i32.or (i64.lt_s (local.get $k) (i64.const ${s.unlisted[0]})) (i64.gt_s (local.get $k) (i64.const ${s.unlisted[1]})))` : '(i32.const 1)'})`;
  const listing = Array.from({ length: s.actions }, (_, a) => `
    (if ${listed(a)} (then
      (i32.store (i32.add ${i(rows.at)} (i32.mul (local.get $listed) (i32.const 12))) ${i(a)})
      (i32.store (i32.add ${i(rows.at + 4)} (i32.mul (local.get $listed) (i32.const 12))) (i32.const 0))
      (i32.store (i32.add ${i(rows.at + 8)} (i32.mul (local.get $listed) (i32.const 12))) (i32.const 0))
      (local.set $listed (i32.add (local.get $listed) (i32.const 1)))))`).join('');
  const openInit = s.open && s.slots['open'] ? s.open.map((v, k) => (v ? `(i32.store (i32.const ${s.slots['open']!.at + 4 * k}) (i32.const 1))` : '')).filter(Boolean).join('\n    ') : '';
  const v0 = Math.sqrt(2 * GRAVITY * JUMP_HEIGHT);
  const h = 1 / s.rate;
  const push = s.push ? `(if (i64.eq (local.get $k) (i64.const ${s.push.step})) (then
      (f64.store (i32.const ${X}) (f64.add (f64.load (i32.const ${X})) ${c(s.push.by[0])}))
      (f64.store (i32.const ${Y}) (f64.add (f64.load (i32.const ${Y})) ${c(s.push.by[1])}))
      (f64.store (i32.const ${Z}) (f64.add (f64.load (i32.const ${Z})) ${c(s.push.by[2])}))))` : '';
  const text = `(module
  (memory (export "memory") ${MEMORY_PAGES} ${MEMORY_PAGES})
  (global (export "reads_at") i32 (i32.const ${READS_AT}))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "assets_at") i32 (i32.const ${ASSETS_AT}))
  ${SIN}
  (func $init (export "init") (param $seed i64))
  (func $setup
    (f64.store (i32.const ${X}) ${c(s.start[0])})
    (f64.store (i32.const ${Y}) ${c(s.start[1])})
    (f64.store (i32.const ${Z}) ${c(s.start[2])})
    (f64.store (i32.const ${YAW_AT}) ${c(s.yaw)})
    (i32.store (i32.const ${GROUNDED}) (i32.const 1))
    (i32.store (i32.const ${ALIVE}) (i32.const 1))
    ${openInit}
    (i32.store (i32.const ${READY}) (i32.const 1)))
  (func $step (export "step") (param $k i64)
    (local $e i32) (local $q i32) (local $j i32) (local $b i32) (local $jump i32) (local $wall i32) (local $climbing i32) (local $listed i32) (local $blocked i32)
    (local $sx f64) (local $sy f64) (local $len f64) (local $r f64) (local $sn f64) (local $cs f64) (local $vx f64) (local $vz f64)
    (local $cx f64) (local $cz f64) (local $y f64) (local $g f64) (local $top f64) (local $d f64)
    (if (i32.eqz (i32.load (i32.const ${READY}))) (then (call $setup)))
    (block $read (loop $each
      (br_if $read (i32.ge_u (local.get $q) (i32.load (i32.const ${s.pad}))))
      (local.set $e (i32.add (i32.const ${s.pad + 16}) (i32.mul (local.get $q) (i32.const 24))))
      (if (i32.and (i32.eq (i32.load (local.get $e)) (i32.const 1)) (i32.eqz (i32.load offset=4 (local.get $e))))
        (then
          (f64.store (i32.const ${SX}) (f64.div (f64.convert_i32_s (i32.load offset=8 (local.get $e))) (f64.const 64)))
          (f64.store (i32.const ${SY}) (f64.div (f64.convert_i32_s (i32.load offset=12 (local.get $e))) (f64.const 64)))))
      (if (i32.eq (i32.load (local.get $e)) (i32.const 2))
        (then (f64.store (i32.const ${YAW_AT}) (f64.sub (f64.load (i32.const ${YAW_AT})) (f64.mul (f64.convert_i32_s (i32.load offset=8 (local.get $e))) ${c(LOOK_RATE)})))))
      (if (i32.and (i32.eqz (i32.load (local.get $e))) (i32.eq (i32.load offset=4 (local.get $e)) (i32.const ${JUMP_INDEX}))) (then (local.set $jump (i32.const ${s.jumps ? 1 : 0}))))
      (if (i32.and (i32.eqz (i32.load (local.get $e))) (i32.eq (i32.load offset=4 (local.get $e)) (i32.const ${WALL_INDEX}))) (then (local.set $wall (i32.const 1))))
      (local.set $q (i32.add (local.get $q) (i32.const 1)))
      (br $each)))
    (if (f64.gt (f64.load (i32.const ${YAW_AT})) (f64.const 180)) (then (f64.store (i32.const ${YAW_AT}) (f64.sub (f64.load (i32.const ${YAW_AT})) (f64.const 360)))))
    (if (f64.le (f64.load (i32.const ${YAW_AT})) (f64.const -180)) (then (f64.store (i32.const ${YAW_AT}) (f64.add (f64.load (i32.const ${YAW_AT})) (f64.const 360)))))
    ${push}
    (if (i32.load (i32.const ${ALIVE}))
      (then
        (local.set $sx ${s.ignoresStick ? '(f64.const 0)' : `(f64.load (i32.const ${SX}))`})
        (local.set $sy ${s.ignoresStick ? '(f64.const 0)' : `(f64.load (i32.const ${SY}))`})
        (local.set $len (f64.sqrt (f64.add (f64.mul (local.get $sx) (local.get $sx)) (f64.mul (local.get $sy) (local.get $sy)))))
        (if (f64.gt (local.get $len) (f64.const 1)) (then
          (local.set $sx (f64.div (local.get $sx) (local.get $len)))
          (local.set $sy (f64.div (local.get $sy) (local.get $len)))))
        (local.set $r (f64.mul (f64.load (i32.const ${YAW_AT})) (f64.const 0.017453292519943295)))
        (local.set $sn (call $sin (local.get $r)))
        (local.set $cs (call $sin (f64.add (local.get $r) (f64.const 1.5707963267948966))))
        (local.set $vx (f64.mul ${c(SPEED)} (f64.sub (f64.mul (local.get $sy) (local.get $sn)) (f64.mul (local.get $sx) (local.get $cs)))))
        (local.set $vz (f64.mul ${c(SPEED)} (f64.add (f64.mul (local.get $sy) (local.get $cs)) (f64.mul (local.get $sx) (local.get $sn)))))
        (local.set $y (f64.load (i32.const ${Y})))
        (if (local.get $jump) (then
          (if (i32.load (i32.const ${GROUNDED}))
            (then
              (f64.store (i32.const ${VY}) ${c(v0)})
              (i32.store (i32.const ${GROUNDED}) (i32.const 0))
              (i32.store (i32.const ${JUMPED}) (i32.const 1))
              (i32.store (i32.const ${AIR_LEFT}) (i32.const ${s.airJumps})))
            (else (if (i32.and (i32.load (i32.const ${JUMPED})) (i32.gt_s (i32.load (i32.const ${AIR_LEFT})) (i32.const 0)))
              (then
                (f64.store (i32.const ${VY}) ${c(v0)})
                (i32.store (i32.const ${AIR_LEFT}) (i32.sub (i32.load (i32.const ${AIR_LEFT})) (i32.const 1)))))))))
        (local.set $cx (f64.load (i32.const ${X})))
        (local.set $cz (f64.load (i32.const ${Z})))
        ${s.wallOpen ? `(if (local.get $wall) (then ${eachBox(`
          (if (i32.and (f64.ne ${field(6)} (f64.const 0)) (f64.gt ${field(4)} (local.get $y)))
            (then
              (local.set $d (f64.max ${gapTo(0, 3, '(local.get $cx)')} ${gapTo(2, 5, '(local.get $cz)')}))
              (if (f64.le (local.get $d) ${c(WALL_REACH)}) (then (local.set $climbing (i32.const 1))))))`)}))` : ''}
        (local.set $cx (f64.add (local.get $cx) (f64.mul (local.get $vx) ${c(h)})))
        (local.set $cz (f64.add (local.get $cz) (f64.mul (local.get $vz) ${c(h)})))
        ${eachBox(`
          (if (i32.and ${insideFull}
                (i32.and (f64.gt ${field(4)} (f64.add (local.get $y) ${c(STEP_UP)})) (f64.lt ${field(1)} (f64.add (local.get $y) ${c(HEAD)}))))
            (then (if (i32.eqz (i32.and (local.get $climbing) (f64.ne ${field(6)} (f64.const 0)))) (then (local.set $blocked (i32.const 1))))))`)}
        (if (local.get $blocked) (then
          (local.set $cx (f64.load (i32.const ${X})))
          (local.set $cz (f64.load (i32.const ${Z})))))
        (local.set $g (f64.const -1e9))
        ${eachBox(`
          (local.set $top ${field(4)})
          (if (i32.and ${insideSupport} (f64.le (local.get $top) (f64.add (local.get $y) ${c(STEP_UP)})))
            (then (local.set $g (f64.max (local.get $g) (local.get $top)))))`)}
        (if (local.get $climbing)
          (then
            (local.set $y (f64.add (local.get $y) ${c(WALL_SPEED * h)}))
            (f64.store (i32.const ${VY}) (f64.const 0))
            (i32.store (i32.const ${GROUNDED}) (i32.const 0)))
          (else
            (if (i32.and (i32.load (i32.const ${GROUNDED})) (f64.le (f64.sub (local.get $y) (local.get $g)) ${c(STEP_UP)}))
              (then (local.set $y (local.get $g)))
              (else
                (f64.store (i32.const ${VY}) (f64.sub (f64.load (i32.const ${VY})) ${c(GRAVITY * h)}))
                (local.set $y (f64.add (local.get $y) (f64.mul (f64.load (i32.const ${VY})) ${c(h)})))
                (i32.store (i32.const ${GROUNDED}) (i32.const 0))))))
        (if (i32.and (f64.le (local.get $y) (local.get $g)) (f64.le (f64.load (i32.const ${VY})) (f64.const 0)))
          (then
            (local.set $y (local.get $g))
            (f64.store (i32.const ${VY}) (f64.const 0))
            (i32.store (i32.const ${GROUNDED}) (i32.const 1))
            (i32.store (i32.const ${JUMPED}) (i32.const 0))))
        (f64.store (i32.const ${X}) (local.get $cx))
        (f64.store (i32.const ${Y}) (local.get $y))
        (f64.store (i32.const ${Z}) (local.get $cz))
        (if (f64.lt (local.get $y) ${c(KILL_LINE)}) (then (i32.store (i32.const ${ALIVE}) (i32.const 0))))))
    ${store(pos.at, `(f64.load (i32.const ${X}))`)}
    ${store(pos.at + pos.size / 3, `(f64.load (i32.const ${Y}))`)}
    ${store(pos.at + (2 * pos.size) / 3, `(f64.load (i32.const ${Z}))`)}
    ${yawStore}
    (i32.store (i32.const ${slot('alive').at}) (i32.load (i32.const ${ALIVE})))
    (i32.store (i32.const ${slot('hp').at}) (i32.load (i32.const ${ALIVE})))
    (i32.store (i32.const ${slot('side').at}) (i32.const 0))
    ${listing}
    (i32.store (i32.const ${count.at}) (local.get $listed)))
  (data (i32.const ${DATA_AT}) "${boxData(s.boxes)}"))`;
  return assemble(`space273_${createHash('sha256').update(text).digest('hex').slice(0, 16)}`, text);
}

export const probeText = (): string => `(module
  (memory (export "memory") ${MEMORY_PAGES} ${MEMORY_PAGES})
  (global (export "reads_at") i32 (i32.const ${READS_AT}))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "assets_at") i32 (i32.const ${ASSETS_AT}))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)))`;

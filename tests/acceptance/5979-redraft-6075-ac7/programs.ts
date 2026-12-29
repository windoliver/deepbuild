import { ACTION_INDEX, ACTION_ROWS, BRAKE_N, DRIVE_N, FULL, LOOK_RATE, STEER_FULL, WALK_SPEED } from './fixtures.ts';

export const MEMORY_PAGES = 256;
export const READS_AT = 0;
export const OWN_AT = 8192;
export const FIRES_AT = 12288;
export const WRITES_AT = 16384;
export const ASSETS_AT = 4 * 1024 * 1024;
export const OWN_BYTES = 40;
export const PAD_HEADER = 8;
export const PAD_STRIDE = 24;
const PAD_VALUE = 8;

export interface Slot { at: number; size: number }
export interface RideProgram {
  reads: { pad: number; padEntries: number; heroPos: number; heroSeated: number; kartPos: number; kartYaw: number };
  fires: { board: number; brake: number; drive: number; leave: number; move: number; steer: number };
  writes: Record<string, Slot>;
}

const i = (v: number): string => `(i32.const ${v})`;
const c = (v: number): string => `(f64.const ${Number.isInteger(v) ? v.toFixed(1) : String(v)})`;
const THROTTLE = OWN_AT, BRAKE = OWN_AT + 4, MOVE_X = OWN_AT + 8, MOVE_Y = OWN_AT + 16, STEER_X = OWN_AT + 24, OWN_YAW = OWN_AT + 32;
const HALF_PI = 1.5707963267948966;
const PI = 3.141592653589793;
const RADIANS = 0.017453292519943295;

const header = (): string => `
  (memory (export "memory") ${MEMORY_PAGES} ${MEMORY_PAGES})
  (global (export "reads_at") i32 ${i(READS_AT)})
  (global (export "writes_at") i32 ${i(WRITES_AT)})
  (global (export "fires_at") i32 ${i(FIRES_AT)})
  (global (export "assets_at") i32 ${i(ASSETS_AT)})`;

export const probeText = (): string => `(module ${header()}
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)))`;

const SINE = `
  (func $sin (param $x f64) (result f64)
    (local $s f64)
    (local.set $x (f64.sub (local.get $x) (f64.mul ${c(2 * PI)} (f64.nearest (f64.div (local.get $x) ${c(2 * PI)})))))
    (if (f64.gt (local.get $x) ${c(HALF_PI)}) (then (local.set $x (f64.sub ${c(PI)} (local.get $x)))))
    (if (f64.lt (local.get $x) ${c(-HALF_PI)}) (then (local.set $x (f64.sub ${c(-PI)} (local.get $x)))))
    (local.set $s (f64.mul (local.get $x) (local.get $x)))
    (f64.mul (local.get $x)
      (f64.add ${c(1)} (f64.mul (local.get $s)
        (f64.add ${c(-1 / 6)} (f64.mul (local.get $s)
          (f64.add ${c(1 / 120)} (f64.mul (local.get $s)
            (f64.add ${c(-1 / 5040)} (f64.mul (local.get $s) ${c(1 / 362880)}))))))))))`;

export function rideProgram(p: RideProgram): string {
  const w = (name: string): Slot => {
    const s = p.writes[name];
    if (!s) throw Error(`no write slot for ${name}`);
    return s;
  };
  const [pos, yaw, alive, side, hp, seated, at, rows, count] = [w('pos'), w('yaw'), w('alive'), w('side'), w('hp'), w('seated'), w('at'), w('rows'), w('count')];
  const pressed = (tag: number, index: number): string => `(i32.and (i32.eq (local.get $tag) ${i(tag)}) (i32.eq (local.get $of) ${i(index)}))`;
  const stick = (which: number): string => `(i32.and (i32.eq (local.get $tag) (i32.const 1)) (i32.eq (local.get $of) ${i(which)}))`;
  const copy3 = (to: number, from: number): string => [0, 8, 16].map((o) => `(f64.store ${i(to + o)} (f64.load ${i(from + o)}))`).join('\n    ');
  const row = (k: number): string => `
    (i32.store ${i(rows.at + 12 * k)} ${i(k)})
    (i32.store ${i(rows.at + 12 * k + 4)} (i32.const 0))
    (i32.store ${i(rows.at + 12 * k + 8)} (i32.const 0))`;
  const f = p.fires;
  return `(module ${header()}
  ${SINE}
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)
    (local $q i32) (local $e i32) (local $tag i32) (local $of i32) (local $sits i32)
    (local $sx f64) (local $sy f64) (local $len f64) (local $r f64) (local $sn f64) (local $cs f64)
    (i32.store ${i(f.board)} (i32.const 0))
    (i32.store ${i(f.leave)} (i32.const 0))
    (block $read (loop $each
      (br_if $read (i32.ge_u (local.get $q) (i32.load ${i(p.reads.pad)})))
      (br_if $read (i32.ge_u (local.get $q) ${i(p.reads.padEntries)}))
      (local.set $e (i32.add ${i(p.reads.pad + PAD_HEADER + PAD_VALUE)} (i32.mul (local.get $q) ${i(PAD_STRIDE)})))
      (local.set $tag (i32.load (local.get $e)))
      (local.set $of (i32.load offset=4 (local.get $e)))
      (if ${pressed(0, ACTION_INDEX.board)} (then (i32.store ${i(f.board)} (i32.const 1))))
      (if ${pressed(0, ACTION_INDEX.leave)} (then (i32.store ${i(f.leave)} (i32.const 1))))
      (if ${pressed(0, ACTION_INDEX.throttle)} (then (i32.store ${i(THROTTLE)} (i32.const 1))))
      (if ${pressed(3, ACTION_INDEX.throttle)} (then (i32.store ${i(THROTTLE)} (i32.const 0))))
      (if ${pressed(0, ACTION_INDEX.brake)} (then (i32.store ${i(BRAKE)} (i32.const 1))))
      (if ${pressed(3, ACTION_INDEX.brake)} (then (i32.store ${i(BRAKE)} (i32.const 0))))
      (if ${stick(0)} (then
        (f64.store ${i(MOVE_X)} (f64.div (f64.convert_i32_s (i32.load offset=8 (local.get $e))) ${c(FULL)}))
        (f64.store ${i(MOVE_Y)} (f64.div (f64.convert_i32_s (i32.load offset=12 (local.get $e))) ${c(FULL)}))))
      (if ${stick(1)} (then
        (f64.store ${i(STEER_X)} (f64.div (f64.convert_i32_s (i32.load offset=8 (local.get $e))) ${c(FULL)}))))
      (if (i32.eq (local.get $tag) (i32.const 2)) (then
        (f64.store ${i(OWN_YAW)} (f64.sub (f64.load ${i(OWN_YAW)}) (f64.mul (f64.convert_i32_s (i32.load offset=8 (local.get $e))) ${c(LOOK_RATE)})))))
      (local.set $q (i32.add (local.get $q) (i32.const 1)))
      (br $each)))
    (if (f64.gt (f64.load ${i(OWN_YAW)}) (f64.const 180)) (then (f64.store ${i(OWN_YAW)} (f64.sub (f64.load ${i(OWN_YAW)}) (f64.const 360)))))
    (if (f64.le (f64.load ${i(OWN_YAW)}) (f64.const -180)) (then (f64.store ${i(OWN_YAW)} (f64.add (f64.load ${i(OWN_YAW)}) (f64.const 360)))))
    (local.set $sits (i32.ne (i32.load ${i(p.reads.heroSeated)}) (i32.const 0)))
    (local.set $sx (f64.load ${i(MOVE_X)}))
    (local.set $sy (f64.load ${i(MOVE_Y)}))
    (local.set $len (f64.sqrt (f64.add (f64.mul (local.get $sx) (local.get $sx)) (f64.mul (local.get $sy) (local.get $sy)))))
    (if (f64.gt (local.get $len) (f64.const 1)) (then
      (local.set $sx (f64.div (local.get $sx) (local.get $len)))
      (local.set $sy (f64.div (local.get $sy) (local.get $len)))))
    (local.set $r (f64.mul (f64.load ${i(OWN_YAW)}) ${c(RADIANS)}))
    (local.set $sn (call $sin (local.get $r)))
    (local.set $cs (call $sin (f64.add (local.get $r) ${c(HALF_PI)})))
    (i32.store ${i(f.move)} (i32.const 1))
    (f64.store ${i(f.move + 4)} (select ${c(0)} (f64.mul ${c(WALK_SPEED)} (f64.sub (f64.mul (local.get $sy) (local.get $sn)) (f64.mul (local.get $sx) (local.get $cs)))) (local.get $sits)))
    (f64.store ${i(f.move + 12)} ${c(0)})
    (f64.store ${i(f.move + 20)} (select ${c(0)} (f64.mul ${c(WALK_SPEED)} (f64.add (f64.mul (local.get $sy) (local.get $cs)) (f64.mul (local.get $sx) (local.get $sn)))) (local.get $sits)))
    (i32.store ${i(f.drive)} (i32.const 1))
    (f64.store ${i(f.drive + 4)} (select ${c(DRIVE_N)} ${c(0)} (i32.and (local.get $sits) (i32.load ${i(THROTTLE)}))))
    (i32.store ${i(f.brake)} (i32.const 1))
    (f64.store ${i(f.brake + 4)} (select ${c(BRAKE_N)} ${c(0)} (i32.or (i32.eqz (local.get $sits)) (i32.load ${i(BRAKE)}))))
    (i32.store ${i(f.steer)} (i32.const 1))
    (f64.store ${i(f.steer + 4)} (select (f64.mul (f64.load ${i(STEER_X)}) ${c(STEER_FULL)}) ${c(0)} (local.get $sits)))
    (if (local.get $sits)
      (then
        ${copy3(pos.at, p.reads.kartPos)}
        (f64.store ${i(yaw.at)} (f64.load ${i(p.reads.kartYaw)})))
      (else
        ${copy3(pos.at, p.reads.heroPos)}
        (f64.store ${i(yaw.at)} (f64.load ${i(OWN_YAW)}))))
    ${copy3(at.at, p.reads.kartPos)}
    (i32.store ${i(seated.at)} (local.get $sits))
    (i32.store ${i(alive.at)} (i32.const 1))
    (i32.store ${i(side.at)} (i32.const 0))
    (i32.store ${i(hp.at)} (i32.const 1))
    ${Array.from({ length: ACTION_ROWS }, (_, k) => row(k)).join('')}
    (i32.store ${i(count.at)} ${i(ACTION_ROWS)})))`;
}

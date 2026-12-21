import { BRAKE_N, DRIVE_N, FIRES, FIRE_FIELDS, FULL, LOOK_RATE, PAD_INDEX, ROW, SPEED, START_YAW, STEER_FULL } from './fixtures.ts';

export const MEMORY_PAGES = 256;
export const READS_AT = 0;
export const OWN_AT = 8192;
export const FIRES_AT = 12288;
export const WRITES_AT = 16384;
export const ASSETS_AT = 4 * 1024 * 1024;

export interface Slot { at: number; size: number }
export interface Reads { pad: number; walkerPos: number; seated: number; carPos: number; carYaw: number; carSpeed: number }

const i = (v: number): string => `(i32.const ${v})`;
const c = (v: number): string => `(f64.const ${Number.isInteger(v) ? v.toFixed(1) : String(v)})`;
const SX = OWN_AT, SY = OWN_AT + 8, YAW_AT = OWN_AT + 16, THROTTLE = OWN_AT + 24, BRAKE = OWN_AT + 28, READY = OWN_AT + 32;

export function fireSlots(): Record<string, number> {
  const out: Record<string, number> = {};
  let at = FIRES_AT;
  for (const name of FIRES) {
    out[name] = at;
    at += 4 + 8 * FIRE_FIELDS[name]!.length;
  }
  return out;
}

const header = (): string => `
  (memory (export "memory") ${MEMORY_PAGES} ${MEMORY_PAGES})
  (global (export "reads_at") i32 ${i(READS_AT)})
  (global (export "writes_at") i32 ${i(WRITES_AT)})
  (global (export "fires_at") i32 ${i(FIRES_AT)})
  (global (export "assets_at") i32 ${i(ASSETS_AT)})`;

export const probeText = (): string => `(module ${header()}
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)))`;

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

export function ridePiece(writes: Record<string, Slot>, r: Reads): string {
  const w = (name: string): Slot => {
    const s = writes[name];
    if (!s) throw Error(`no write slot for ${name}`);
    return s;
  };
  const f = fireSlots();
  const row = (k: number, action: number): string => `
    (i32.store ${i(w('rows').at + 12 * k)} ${i(action)})
    (i32.store ${i(w('rows').at + 12 * k + 4)} (i32.const 0))
    (i32.store ${i(w('rows').at + 12 * k + 8)} (i32.const 0))`;
  const pressed = (index: number): string => `(i32.and (i32.eqz (local.get $tag)) (i32.eq (local.get $of) ${i(index)}))`;
  const released = (index: number): string => `(i32.and (i32.eq (local.get $tag) (i32.const 3)) (i32.eq (local.get $of) ${i(index)}))`;
  return `(module ${header()}
  ${SIN}
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)
    (local $q i32) (local $e i32) (local $tag i32) (local $of i32) (local $seated i32) (local $board i32) (local $leave i32)
    (local $sx f64) (local $sy f64) (local $len f64) (local $r f64) (local $sn f64) (local $cs f64)
    (if (i32.eqz (i32.load ${i(READY)})) (then
      (f64.store ${i(YAW_AT)} ${c(START_YAW)})
      (i32.store ${i(READY)} (i32.const 1))))
    (block $read (loop $each
      (br_if $read (i32.ge_u (local.get $q) (i32.load ${i(r.pad)})))
      (local.set $e (i32.add ${i(r.pad + 16)} (i32.mul (local.get $q) (i32.const 24))))
      (local.set $tag (i32.load (local.get $e)))
      (local.set $of (i32.load offset=4 (local.get $e)))
      (if ${pressed(PAD_INDEX.board)} (then (local.set $board (i32.const 1))))
      (if ${pressed(PAD_INDEX.leave)} (then (local.set $leave (i32.const 1))))
      (if ${pressed(PAD_INDEX.throttle)} (then (i32.store ${i(THROTTLE)} (i32.const 1))))
      (if ${pressed(PAD_INDEX.brake)} (then (i32.store ${i(BRAKE)} (i32.const 1))))
      (if ${released(PAD_INDEX.throttle)} (then (i32.store ${i(THROTTLE)} (i32.const 0))))
      (if ${released(PAD_INDEX.brake)} (then (i32.store ${i(BRAKE)} (i32.const 0))))
      (if (i32.and (i32.eq (local.get $tag) (i32.const 1)) (i32.eqz (local.get $of))) (then
        (f64.store ${i(SX)} (f64.div (f64.convert_i32_s (i32.load offset=8 (local.get $e))) ${c(FULL)}))
        (f64.store ${i(SY)} (f64.div (f64.convert_i32_s (i32.load offset=12 (local.get $e))) ${c(FULL)}))))
      (if (i32.eq (local.get $tag) (i32.const 2))
        (then (f64.store ${i(YAW_AT)} (f64.sub (f64.load ${i(YAW_AT)}) (f64.mul (f64.convert_i32_s (i32.load offset=8 (local.get $e))) ${c(LOOK_RATE)})))))
      (local.set $q (i32.add (local.get $q) (i32.const 1)))
      (br $each)))
    (local.set $seated (i32.ne (i32.load ${i(r.seated)}) (i32.const 0)))
    (if (local.get $seated) (then (f64.store ${i(YAW_AT)} (f64.load ${i(r.carYaw)}))))
    (if (f64.gt (f64.load ${i(YAW_AT)}) (f64.const 180)) (then (f64.store ${i(YAW_AT)} (f64.sub (f64.load ${i(YAW_AT)}) (f64.const 360)))))
    (if (f64.le (f64.load ${i(YAW_AT)}) (f64.const -180)) (then (f64.store ${i(YAW_AT)} (f64.add (f64.load ${i(YAW_AT)}) (f64.const 360)))))
    (local.set $sx (f64.load ${i(SX)}))
    (local.set $sy (f64.load ${i(SY)}))
    (local.set $len (f64.sqrt (f64.add (f64.mul (local.get $sx) (local.get $sx)) (f64.mul (local.get $sy) (local.get $sy)))))
    (if (f64.gt (local.get $len) (f64.const 1)) (then
      (local.set $sx (f64.div (local.get $sx) (local.get $len)))
      (local.set $sy (f64.div (local.get $sy) (local.get $len)))))
    (local.set $r (f64.mul (f64.load ${i(YAW_AT)}) (f64.const 0.017453292519943295)))
    (local.set $sn (call $sin (local.get $r)))
    (local.set $cs (call $sin (f64.add (local.get $r) (f64.const 1.5707963267948966))))
    (i32.store ${i(f['brake']!)} (i32.const 1))
    (f64.store ${i(f['brake']! + 4)} (if (result f64) (local.get $seated) (then (select ${c(BRAKE_N)} ${c(0)} (i32.load ${i(BRAKE)}))) (else ${c(BRAKE_N)})))
    (i32.store ${i(f['drive']!)} (i32.const 1))
    (f64.store ${i(f['drive']! + 4)} (select ${c(DRIVE_N)} ${c(0)} (i32.and (local.get $seated) (i32.load ${i(THROTTLE)}))))
    (i32.store ${i(f['get_in']!)} (i32.and (i32.eqz (local.get $seated)) (local.get $board)))
    (i32.store ${i(f['get_out']!)} (i32.and (local.get $seated) (local.get $leave)))
    (i32.store ${i(f['steer']!)} (i32.const 1))
    (f64.store ${i(f['steer']! + 4)} (select (f64.mul (local.get $sx) ${c(STEER_FULL)}) ${c(0)} (local.get $seated)))
    (i32.store ${i(f['walk']!)} (i32.eqz (local.get $seated)))
    (f64.store ${i(f['walk']! + 4)} (f64.mul ${c(SPEED)} (f64.sub (f64.mul (local.get $sy) (local.get $sn)) (f64.mul (local.get $sx) (local.get $cs)))))
    (f64.store ${i(f['walk']! + 12)} (f64.const 0))
    (f64.store ${i(f['walk']! + 20)} (f64.mul ${c(SPEED)} (f64.add (f64.mul (local.get $sy) (local.get $cs)) (f64.mul (local.get $sx) (local.get $sn)))))
    (f64.store ${i(w('pos').at)} (f64.load ${i(r.walkerPos)}))
    (f64.store ${i(w('pos').at + 8)} (f64.load ${i(r.walkerPos + 8)}))
    (f64.store ${i(w('pos').at + 16)} (f64.load ${i(r.walkerPos + 16)}))
    (f64.store ${i(w('yaw').at)} (f64.load ${i(YAW_AT)}))
    (f64.store ${i(w('speed').at)} (f64.load ${i(r.carSpeed)}))
    (f64.store ${i(w('at').at)} (f64.load ${i(r.carPos)}))
    (f64.store ${i(w('at').at + 8)} (f64.load ${i(r.carPos + 8)}))
    (f64.store ${i(w('at').at + 16)} (f64.load ${i(r.carPos + 16)}))
    (i32.store ${i(w('seated').at)} (local.get $seated))
    (i32.store ${i(w('alive').at)} (i32.const 1))
    (i32.store ${i(w('hp').at)} (i32.const 1))
    (i32.store ${i(w('side').at)} (i32.const 0))
    (if (local.get $seated)
      (then ${row(0, ROW.leave)}${row(1, ROW.throttle)}${row(2, ROW.brake)}${row(3, ROW.steer)}
        (i32.store ${i(w('count').at)} (i32.const 4)))
      (else ${row(0, ROW.move)}${row(1, ROW.turn)}${row(2, ROW.board)}
        (i32.store ${i(w('count').at)} (i32.const 3))))))`;
}

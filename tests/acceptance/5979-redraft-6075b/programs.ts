import { BOARD_INDEX, BRAKE_INDEX, BRAKE_N, DRIVE_N, FULL, LEAVE_INDEX, LISTED_ROWS, LOOK_RATE, STEER_FULL, THROTTLE_INDEX, WALK_SPEED } from './fixtures.ts';

export const MEMORY_PAGES = 256;
export const READS_AT = 0;
export const OWN_AT = 8192;
export const FIRES_AT = 12288;
export const WRITES_AT = 16384;
export const ASSETS_AT = 4 * 1024 * 1024;

export const CONTROL_HEADER_BYTES = 8;
export const ENTRY_PLAYER_BYTES = 8;
export const ENTRY_VALUE_BYTES = 16;
const FIRST_VALUE = CONTROL_HEADER_BYTES + ENTRY_PLAYER_BYTES;
const ENTRY_STRIDE = ENTRY_PLAYER_BYTES + ENTRY_VALUE_BYTES;

export interface Slot { at: number; size: number }
export interface RideProgram {
  writes: Record<string, Slot>;
  reads: { pad: number; walkerPos: number; seated: number; carPos: number; carYaw: number };
}

const i = (v: number): string => `(i32.const ${v})`;
const c = (v: number): string => `(f64.const ${Number.isInteger(v) ? v.toFixed(1) : String(v)})`;
const THROTTLE = OWN_AT, BRAKE = OWN_AT + 4, BOARD = OWN_AT + 8, LEAVE = OWN_AT + 12, MX = OWN_AT + 16, MY = OWN_AT + 24, SX = OWN_AT + 32;
const YAW_DEG = OWN_AT + 40, HEADING_X = OWN_AT + 48, HEADING_Z_LESS_ONE = OWN_AT + 56;
const FIRE_MOVE = FIRES_AT, FIRE_BOARD = FIRES_AT + 28, FIRE_LEAVE = FIRES_AT + 32, FIRE_DRIVE = FIRES_AT + 36, FIRE_BRAKE = FIRES_AT + 48, FIRE_STEER = FIRES_AT + 60;
export const FIRED_IN_ORDER = ['move', 'board', 'leave', 'drive', 'brake', 'steer'];
const UNIT_TURN = (LOOK_RATE * Math.PI) / 180;
const COS_UNIT = Math.cos(UNIT_TURN);
const SIN_UNIT = Math.sin(UNIT_TURN);

const header = (): string => `
  (memory (export "memory") ${MEMORY_PAGES} ${MEMORY_PAGES})
  (global (export "reads_at") i32 ${i(READS_AT)})
  (global (export "writes_at") i32 ${i(WRITES_AT)})
  (global (export "fires_at") i32 ${i(FIRES_AT)})
  (global (export "assets_at") i32 ${i(ASSETS_AT)})`;

export const probeText = (): string => `(module ${header()}
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)))`;

export function rideProgram(p: RideProgram): string {
  const w = (name: string): Slot => {
    const s = p.writes[name];
    if (!s) throw Error(`no write slot for ${name}`);
    return s;
  };
  const [pos, yaw, alive, side, hp, seated, at, rows, count] = [w('pos'), w('yaw'), w('alive'), w('side'), w('hp'), w('seated'), w('at'), w('rows'), w('count')];
  const row = (k: number, action: number): string => `
    (i32.store ${i(rows.at + 12 * k)} ${i(action)})
    (i32.store ${i(rows.at + 12 * k + 4)} (i32.const 0))
    (i32.store ${i(rows.at + 12 * k + 8)} (i32.const 0))`;
  const pressed = (index: number, flag: number): string =>
    `(if (i32.and (i32.eqz (local.get $tag)) (i32.eq (local.get $of) ${i(index)})) (then (i32.store ${i(flag)} (i32.const 1))))`;
  const released = (index: number, flag: number): string =>
    `(if (i32.and (i32.eq (local.get $tag) (i32.const 3)) (i32.eq (local.get $of) ${i(index)})) (then (i32.store ${i(flag)} (i32.const 0))))`;
  const stick = (which: number, x: number, y: number | null): string =>
    `(if (i32.and (i32.eq (local.get $tag) (i32.const 1)) (i32.eq (local.get $of) ${i(which)})) (then
        (f64.store ${i(x)} (f64.convert_i32_s (i32.load offset=8 (local.get $e))))
        ${y === null ? '' : `(f64.store ${i(y)} (f64.convert_i32_s (i32.load offset=12 (local.get $e))))`}))`;
  const headingZ = `(f64.add (f64.load ${i(HEADING_Z_LESS_ONE)}) ${c(1)})`;
  const looked = `(if (i32.eq (local.get $tag) (i32.const 2)) (then
        (local.set $n (i32.load offset=8 (local.get $e)))
        (f64.store ${i(YAW_DEG)} (f64.sub (f64.load ${i(YAW_DEG)}) (f64.mul (f64.convert_i32_s (local.get $n)) ${c(LOOK_RATE)})))
        (local.set $s (select ${c(-SIN_UNIT)} ${c(SIN_UNIT)} (i32.gt_s (local.get $n) (i32.const 0))))
        (if (i32.lt_s (local.get $n) (i32.const 0)) (then (local.set $n (i32.sub (i32.const 0) (local.get $n)))))
        (block $turned (loop $turn
          (br_if $turned (i32.eqz (local.get $n)))
          (local.set $hx (f64.add (f64.mul (f64.load ${i(HEADING_X)}) ${c(COS_UNIT)}) (f64.mul ${headingZ} (local.get $s))))
          (local.set $hz (f64.sub (f64.mul ${headingZ} ${c(COS_UNIT)}) (f64.mul (f64.load ${i(HEADING_X)}) (local.get $s))))
          (f64.store ${i(HEADING_X)} (local.get $hx))
          (f64.store ${i(HEADING_Z_LESS_ONE)} (f64.sub (local.get $hz) ${c(1)}))
          (local.set $n (i32.sub (local.get $n) (i32.const 1)))
          (br $turn)))))`;
  const share = (at: number): string => `(f64.div (f64.load ${i(at)}) ${c(FULL)})`;
  const copy3 = (to: number, from: number): string => [0, 8, 16].map((o) => `(f64.store ${i(to + o)} (f64.load ${i(from + o)}))`).join('\n    ');
  return `(module ${header()}
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)
    (local $q i32) (local $e i32) (local $tag i32) (local $of i32) (local $sat i32) (local $n i32)
    (local $s f64) (local $hx f64) (local $hz f64)
    (i32.store ${i(BOARD)} (i32.const 0))
    (i32.store ${i(LEAVE)} (i32.const 0))
    (block $read (loop $each
      (br_if $read (i32.ge_u (local.get $q) (i32.load ${i(p.reads.pad)})))
      (local.set $e (i32.add ${i(p.reads.pad + FIRST_VALUE)} (i32.mul (local.get $q) ${i(ENTRY_STRIDE)})))
      (local.set $tag (i32.load (local.get $e)))
      (local.set $of (i32.load offset=4 (local.get $e)))
      ${pressed(BOARD_INDEX, BOARD)}
      ${pressed(LEAVE_INDEX, LEAVE)}
      ${pressed(THROTTLE_INDEX, THROTTLE)}
      ${pressed(BRAKE_INDEX, BRAKE)}
      ${released(THROTTLE_INDEX, THROTTLE)}
      ${released(BRAKE_INDEX, BRAKE)}
      ${stick(0, MX, MY)}
      ${stick(1, SX, null)}
      ${looked}
      (local.set $q (i32.add (local.get $q) (i32.const 1)))
      (br $each)))
    (local.set $sat (i32.ne (i32.load ${i(p.reads.seated)}) (i32.const 0)))
    (local.set $hx (f64.load ${i(HEADING_X)}))
    (local.set $hz ${headingZ})
    (i32.store ${i(FIRE_MOVE)} (i32.eqz (local.get $sat)))
    (f64.store ${i(FIRE_MOVE + 4)} (f64.mul ${c(WALK_SPEED)} (f64.sub (f64.mul ${share(MY)} (local.get $hx)) (f64.mul ${share(MX)} (local.get $hz)))))
    (f64.store ${i(FIRE_MOVE + 12)} ${c(0)})
    (f64.store ${i(FIRE_MOVE + 20)} (f64.mul ${c(WALK_SPEED)} (f64.add (f64.mul ${share(MY)} (local.get $hz)) (f64.mul ${share(MX)} (local.get $hx)))))
    (i32.store ${i(FIRE_BOARD)} (i32.load ${i(BOARD)}))
    (i32.store ${i(FIRE_LEAVE)} (i32.load ${i(LEAVE)}))
    (i32.store ${i(FIRE_DRIVE)} (i32.const 1))
    (f64.store ${i(FIRE_DRIVE + 4)} (select ${c(DRIVE_N)} ${c(0)} (i32.load ${i(THROTTLE)})))
    (i32.store ${i(FIRE_BRAKE)} (i32.const 1))
    (f64.store ${i(FIRE_BRAKE + 4)} (select ${c(BRAKE_N)} ${c(0)} (i32.load ${i(BRAKE)})))
    (i32.store ${i(FIRE_STEER)} (i32.const 1))
    (f64.store ${i(FIRE_STEER + 4)} (f64.mul ${share(SX)} ${c(STEER_FULL)}))
    ${copy3(pos.at, p.reads.walkerPos)}
    ${copy3(at.at, p.reads.carPos)}
    (f64.store ${i(yaw.at)} (select (f64.load ${i(p.reads.carYaw)}) (f64.load ${i(YAW_DEG)}) (local.get $sat)))
    (i32.store ${i(seated.at)} (local.get $sat))
    (i32.store ${i(alive.at)} (i32.const 1))
    (i32.store ${i(side.at)} (i32.const 0))
    (i32.store ${i(hp.at)} (i32.const 1))
    ${LISTED_ROWS.map((action, k) => row(k, action)).join('')}
    (i32.store ${i(count.at)} ${i(LISTED_ROWS.length)})))`;
}

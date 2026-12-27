import { ACTION_INDEX, BRAKE_N, DRIVE_N, FULL, ROW_NAMES, STEER_FULL, WALK_SPEED } from './fixtures.ts';

export const MEMORY_PAGES = 256;
export const READS_AT = 0;
export const OWN_AT = 8192;
export const FIRES_AT = 12288;
export const WRITES_AT = 16384;
export const ASSETS_AT = 4 * 1024 * 1024;

export interface Slot { at: number; size: number }
export interface Reads { pad: number; heroPos: number; carPos: number; heroSeated: Slot }
export const PAD_ENTRY_BYTES = 16;
export const ROW_I32S = 3;

const seatedFlag = (s: Slot): string => {
  if (s.size === 8) return `(f64.ne (f64.load ${i(s.at)}) ${c(0)})`;
  if (s.size === 4) return `(i32.ne (i32.load ${i(s.at)}) (i32.const 0))`;
  if (s.size === 1) return `(i32.ne (i32.load8_u ${i(s.at)}) (i32.const 0))`;
  throw Error(`the read of seated takes ${s.size} bytes, none of a bool, an i32 or an f64`);
};
export interface PlayProgram { writes: Record<string, Slot>; reads: Reads }

const i = (v: number): string => `(i32.const ${v})`;
const c = (v: number): string => `(f64.const ${Number.isInteger(v) ? v.toFixed(1) : String(v)})`;
const THROTTLE = OWN_AT, BRAKE = OWN_AT + 4, MX = OWN_AT + 8, MY = OWN_AT + 16, SX = OWN_AT + 24, BOARD = OWN_AT + 32, LEAVE = OWN_AT + 36;
export const FIRE = { board: FIRES_AT, brake: FIRES_AT + 4, drive: FIRES_AT + 16, leave: FIRES_AT + 28, steer: FIRES_AT + 32, walk: FIRES_AT + 44 } as const;

const header = (): string => `
  (memory (export "memory") ${MEMORY_PAGES} ${MEMORY_PAGES})
  (global (export "reads_at") i32 ${i(READS_AT)})
  (global (export "writes_at") i32 ${i(WRITES_AT)})
  (global (export "fires_at") i32 ${i(FIRES_AT)})
  (global (export "assets_at") i32 ${i(ASSETS_AT)})`;

export const probeText = (): string => `(module ${header()}
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)))`;

const copyVec = (to: number, from: number): string => [0, 8, 16].map((o) => `(f64.store ${i(to + o)} (f64.load ${i(from + o)}))`).join('\n    ');

export function playProgram(p: PlayProgram): string {
  const w = (name: string): Slot => {
    const s = p.writes[name];
    if (!s) throw Error(`no write slot for ${name}`);
    return s;
  };
  const [pos, yaw, alive, side, hp, seated, at, rows, count] = ['pos', 'yaw', 'alive', 'side', 'hp', 'seated', 'at', 'rows', 'count'].map(w) as Slot[];
  const press = (index: number, slot: number): string => `(if (i32.and (i32.eqz (local.get $tag)) (i32.eq (local.get $of) ${i(index)})) (then (i32.store ${i(slot)} (i32.const 1))))`;
  const release = (index: number, slot: number): string => `(if (i32.and (i32.eq (local.get $tag) (i32.const 3)) (i32.eq (local.get $of) ${i(index)})) (then (i32.store ${i(slot)} (i32.const 0))))`;
  if (rows!.size < 4 * ROW_I32S * ROW_NAMES.length) throw Error(`the rows write holds ${rows!.size} bytes, under ${ROW_NAMES.length} rows of ${ROW_I32S} i32`);
  const row = (k: number): string => `(i32.store ${i(rows!.at + 12 * k)} ${i(k)}) (i32.store ${i(rows!.at + 12 * k + 4)} (i32.const 0)) (i32.store ${i(rows!.at + 12 * k + 8)} (i32.const 0))`;
  return `(module ${header()}
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)
    (local $q i32) (local $e i32) (local $tag i32) (local $of i32)
    (i32.store ${i(BOARD)} (i32.const 0))
    (i32.store ${i(LEAVE)} (i32.const 0))
    (block $read (loop $each
      (br_if $read (i32.ge_u (local.get $q) (i32.load ${i(p.reads.pad)})))
      (local.set $e (i32.add ${i(p.reads.pad + 16)} (i32.mul (local.get $q) ${i(PAD_ENTRY_BYTES)})))
      (local.set $tag (i32.load (local.get $e)))
      (local.set $of (i32.load offset=4 (local.get $e)))
      ${press(ACTION_INDEX.board, BOARD)}
      ${press(ACTION_INDEX.leave, LEAVE)}
      ${press(ACTION_INDEX.throttle, THROTTLE)}
      ${press(ACTION_INDEX.brake, BRAKE)}
      ${release(ACTION_INDEX.throttle, THROTTLE)}
      ${release(ACTION_INDEX.brake, BRAKE)}
      (if (i32.and (i32.eq (local.get $tag) (i32.const 1)) (i32.eqz (local.get $of))) (then
        (f64.store ${i(MX)} (f64.convert_i32_s (i32.load offset=8 (local.get $e))))
        (f64.store ${i(MY)} (f64.convert_i32_s (i32.load offset=12 (local.get $e))))))
      (if (i32.and (i32.eq (local.get $tag) (i32.const 1)) (i32.eq (local.get $of) (i32.const 1))) (then
        (f64.store ${i(SX)} (f64.convert_i32_s (i32.load offset=8 (local.get $e))))))
      (local.set $q (i32.add (local.get $q) (i32.const 1)))
      (br $each)))
    (i32.store ${i(FIRE.board)} (i32.load ${i(BOARD)}))
    (i32.store ${i(FIRE.brake)} (i32.const 1))
    (f64.store ${i(FIRE.brake + 4)} (select ${c(BRAKE_N)} ${c(0)} (i32.load ${i(BRAKE)})))
    (i32.store ${i(FIRE.drive)} (i32.const 1))
    (f64.store ${i(FIRE.drive + 4)} (select ${c(DRIVE_N)} ${c(0)} (i32.load ${i(THROTTLE)})))
    (i32.store ${i(FIRE.leave)} (i32.load ${i(LEAVE)}))
    (i32.store ${i(FIRE.steer)} (i32.const 1))
    (f64.store ${i(FIRE.steer + 4)} (f64.mul (f64.div (f64.load ${i(SX)}) ${c(FULL)}) ${c(STEER_FULL)}))
    (i32.store ${i(FIRE.walk)} (i32.const 1))
    (f64.store ${i(FIRE.walk + 4)} (f64.mul (f64.div (f64.neg (f64.load ${i(MX)})) ${c(FULL)}) ${c(WALK_SPEED)}))
    (f64.store ${i(FIRE.walk + 12)} ${c(0)})
    (f64.store ${i(FIRE.walk + 20)} (f64.mul (f64.div (f64.load ${i(MY)}) ${c(FULL)}) ${c(WALK_SPEED)}))
    ${copyVec(pos!.at, p.reads.heroPos)}
    ${copyVec(at!.at, p.reads.carPos)}
    (f64.store ${i(yaw!.at)} ${c(0)})
    (i32.store ${i(alive!.at)} (i32.const 1))
    (i32.store ${i(side!.at)} (i32.const 0))
    (i32.store ${i(hp!.at)} (i32.const 1))
    (i32.store ${i(seated!.at)} ${seatedFlag(p.reads.heroSeated)})
    ${ROW_NAMES.map((_, k) => row(k)).join('\n    ')}
    (i32.store ${i(count!.at)} ${i(ROW_NAMES.length)})))`;
}

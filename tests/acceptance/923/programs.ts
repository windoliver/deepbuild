import { BRAKE_INDEX, BRAKE_N, DRIVE_N, FULL, GATE_NAMES, STEER_FULL, THROTTLE_INDEX, type Box3 } from './fixtures.ts';

export const MEMORY_PAGES = 256;
export const READS_AT = 0;
export const DATA_AT = 1024;
export const OWN_AT = 8192;
export const FIRES_AT = 12288;
export const WRITES_AT = 16384;
export const ASSETS_AT = 4 * 1024 * 1024;

export interface Slot { at: number; size: number }
export type LapRule = 'gates' | 'finish_only';
export interface RaceProgram {
  gates: Record<string, Box3>;
  writes: Record<string, Slot>;
  reads: { pad: number; pos: number; yaw: number; speed: number };
  ignoresSteer: boolean;
  lapRule: LapRule;
}

const i = (v: number): string => `(i32.const ${v})`;
const c = (v: number): string => `(f64.const ${Number.isInteger(v) ? v.toFixed(1) : String(v)})`;
const THROTTLE = OWN_AT, BRAKE = OWN_AT + 4, NEXT = OWN_AT + 8, IN_FINISH = OWN_AT + 12, LAPS = OWN_AT + 16, SX = OWN_AT + 24;
const GATE_BYTES = 32;
const FIRE_BRAKE = FIRES_AT, FIRE_DRIVE = FIRES_AT + 12, FIRE_STEER = FIRES_AT + 24;

function gateData(gates: Record<string, Box3>): string {
  const b = Buffer.alloc(GATE_BYTES * GATE_NAMES.length);
  GATE_NAMES.forEach((name, k) => {
    const g = gates[name]!;
    [g.min[0], g.min[2], g.max[0], g.max[2]].forEach((v, j) => b.writeDoubleLE(v, GATE_BYTES * k + 8 * j));
  });
  return Array.from(b, (v) => `\\${v.toString(16).padStart(2, '0')}`).join('');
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

export function raceProgram(p: RaceProgram): string {
  const w = (name: string): Slot => {
    const s = p.writes[name];
    if (!s) throw Error(`no write slot for ${name}`);
    return s;
  };
  const [pos, yaw, speed, alive, lap, rows, count] = [w('pos'), w('yaw'), w('speed'), w('alive'), w('lap'), w('rows'), w('count')];
  const inGate = (k: string): string => `(call $in (i32.add ${i(DATA_AT)} (i32.mul ${k} ${i(GATE_BYTES)})))`;
  const last = GATE_NAMES.length - 1;
  const lapStep = p.lapRule === 'gates'
    ? `(if ${inGate(`(i32.load ${i(NEXT)})`)} (then
         (i32.store ${i(NEXT)} (i32.add (i32.load ${i(NEXT)}) (i32.const 1)))
         (if (i32.eq (i32.load ${i(NEXT)}) ${i(GATE_NAMES.length)}) (then
           (i32.store ${i(NEXT)} (i32.const 0))
           (i32.store ${i(LAPS)} (i32.add (i32.load ${i(LAPS)}) (i32.const 1)))))))`
    : `(local.set $inside ${inGate(i(last))})
       (if (i32.and (local.get $inside) (i32.eqz (i32.load ${i(IN_FINISH)}))) (then
         (i32.store ${i(LAPS)} (i32.add (i32.load ${i(LAPS)}) (i32.const 1)))))
       (i32.store ${i(IN_FINISH)} (local.get $inside))`;
  const row = (k: number): string => `
    (i32.store ${i(rows.at + 12 * k)} ${i(k)})
    (i32.store ${i(rows.at + 12 * k + 4)} (i32.const 0))
    (i32.store ${i(rows.at + 12 * k + 8)} (i32.const 0))`;
  const steerAngle = p.ignoresSteer ? c(0) : `(f64.mul (f64.div (f64.load ${i(SX)}) ${c(FULL)}) ${c(STEER_FULL)})`;
  return `(module ${header()}
  (data (i32.const ${DATA_AT}) "${gateData(p.gates)}")
  (func (export "init") (param $seed i64))
  (func $in (param $b i32) (result i32)
    (local $x f64) (local $z f64)
    (local.set $x (f64.load ${i(p.reads.pos)}))
    (local.set $z (f64.load ${i(p.reads.pos + 16)}))
    (i32.and
      (i32.and (f64.ge (local.get $x) (f64.load offset=0 (local.get $b))) (f64.le (local.get $x) (f64.load offset=16 (local.get $b))))
      (i32.and (f64.ge (local.get $z) (f64.load offset=8 (local.get $b))) (f64.le (local.get $z) (f64.load offset=24 (local.get $b))))))
  (func (export "step") (param $k i64)
    (local $q i32) (local $e i32) (local $tag i32) (local $of i32) (local $inside i32)
    (block $read (loop $each
      (br_if $read (i32.ge_u (local.get $q) (i32.load ${i(p.reads.pad)})))
      (local.set $e (i32.add ${i(p.reads.pad + 16)} (i32.mul (local.get $q) (i32.const 24))))
      (local.set $tag (i32.load (local.get $e)))
      (local.set $of (i32.load offset=4 (local.get $e)))
      (if (i32.and (i32.eqz (local.get $tag)) (i32.eq (local.get $of) ${i(THROTTLE_INDEX)})) (then (i32.store ${i(THROTTLE)} (i32.const 1))))
      (if (i32.and (i32.eqz (local.get $tag)) (i32.eq (local.get $of) ${i(BRAKE_INDEX)})) (then (i32.store ${i(BRAKE)} (i32.const 1))))
      (if (i32.and (i32.eq (local.get $tag) (i32.const 3)) (i32.eq (local.get $of) ${i(THROTTLE_INDEX)})) (then (i32.store ${i(THROTTLE)} (i32.const 0))))
      (if (i32.and (i32.eq (local.get $tag) (i32.const 3)) (i32.eq (local.get $of) ${i(BRAKE_INDEX)})) (then (i32.store ${i(BRAKE)} (i32.const 0))))
      (if (i32.and (i32.eq (local.get $tag) (i32.const 1)) (i32.eqz (local.get $of)))
        (then (f64.store ${i(SX)} (f64.convert_i32_s (i32.load offset=8 (local.get $e))))))
      (local.set $q (i32.add (local.get $q) (i32.const 1)))
      (br $each)))
    (i32.store ${i(FIRE_BRAKE)} (i32.const 1))
    (f64.store ${i(FIRE_BRAKE + 4)} (select ${c(BRAKE_N)} ${c(0)} (i32.load ${i(BRAKE)})))
    (i32.store ${i(FIRE_DRIVE)} (i32.const 1))
    (f64.store ${i(FIRE_DRIVE + 4)} (select ${c(DRIVE_N)} ${c(0)} (i32.load ${i(THROTTLE)})))
    (i32.store ${i(FIRE_STEER)} (i32.const 1))
    (f64.store ${i(FIRE_STEER + 4)} ${steerAngle})
    (f64.store ${i(pos.at)} (f64.load ${i(p.reads.pos)}))
    (f64.store ${i(pos.at + 8)} (f64.load ${i(p.reads.pos + 8)}))
    (f64.store ${i(pos.at + 16)} (f64.load ${i(p.reads.pos + 16)}))
    (f64.store ${i(yaw.at)} (f64.load ${i(p.reads.yaw)}))
    (f64.store ${i(speed.at)} (f64.load ${i(p.reads.speed)}))
    (i32.store ${i(alive.at)} (i32.const 1))
    ${lapStep}
    (i32.store ${i(lap.at)} (i32.load ${i(LAPS)}))
    ${row(0)}${row(1)}${row(2)}
    (i32.store ${i(count.at)} (i32.const 3))))`;
}

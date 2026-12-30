import type { Program } from '../190/helpers.ts';
import { assemble } from '../416/interfaces/wat.ts';

const READS_AT = 1024;
const PAD_AT = READS_AT + 80;
const WRITES_AT = 8192;
const FIRES_AT = 16_384;
const PEDALS_AT = 20_480;
const WHEEL_AT = PEDALS_AT + 16;
const OUT_AT = 24_576;
const STATE_AT = 1 << 20;
const ASSETS_AT = 2 << 20;
const QUERY_AT = 3 << 20;
const FULL_AT = QUERY_AT + 64;
const ENTRY_BYTES = 24;
const FIRE_BYTES = 12;
const STICK_FULL = 64;

export const STEER_FULL = 35;
export const DRIVE = 2000;
export const BRAKE = 4000;
const LOOK_AHEAD = 6;
const GAP = 8;
const PASS = 2.5;
const LEAD = 60;
const EASE = 0.25;
const PUSH = 0.05;

const CARS = ['rival', 'player'];
export const READS = [...CARS.flatMap((car) => ['pos', 'yaw', 'speed'].map((read) => `track.${car}.${read}`)), 'pad'];
export const WRITES = {
  legal: { type: 'i32', count: 9 }, nlegal: { type: 'i32' }, places: { type: 'f64', count: 4 },
  player_pos: { type: 'vec3' }, player_speed: { type: 'f64' }, player_yaw: { type: 'f64' },
};
export const FIRES = ['player_brake', 'player_drive', 'player_steer', 'rival_brake', 'rival_drive', 'rival_steer'];

const RIVAL_AT = READS_AT;
const PLAYER_AT = READS_AT + 40;
const LEGAL_AT = WRITES_AT;
const NLEGAL_AT = WRITES_AT + 40;
const PLACES_AT = WRITES_AT + 48;
const POS_AT = WRITES_AT + 80;
const SPEED_AT = WRITES_AT + 104;
const YAW_AT = WRITES_AT + 112;
const FIRED_FROM = [PEDALS_AT, PEDALS_AT + 8, WHEEL_AT, OUT_AT + 256, OUT_AT, OUT_AT + 128];

function settings(): Buffer {
  const b = Buffer.alloc(80);
  b.writeInt32LE(CARS.indexOf('player'), 0);
  b.writeUInt32LE(1, 4);
  [LOOK_AHEAD, GAP, PASS, LEAD, EASE, PUSH].forEach((v, i) => b.writeDoubleLE(v, 8 + 8 * i));
  [BRAKE, DRIVE].forEach((v, i) => b.writeDoubleLE(v, FULL_AT - QUERY_AT + 8 * i));
  return b;
}

const escaped = (b: Buffer): string => Array.from(b, (x) => `\\${x.toString(16).padStart(2, '0')}`).join('');
const copy = (to: number, from: number): string => `    (f64.store (i32.const ${to}) (f64.load (i32.const ${from})))`;
const put = (to: number, v: number): string => `    (i32.store (i32.const ${to}) (i32.const ${v}))`;
const fire = (from: number, i: number): string => `${put(FIRES_AT + FIRE_BYTES * i, 1)}\n${copy(FIRES_AT + FIRE_BYTES * i + 4, from)}`;

export const raceProgram = (): Program => assemble('catch_up_race', `
(module
  (import "env" "__linear_memory" (memory 64 64))
  (import "lib:race.lib@1" "step" (func $race (param i32 i32 i32 i32 i32) (result i32)))
  (global (export "reads_at") i32 (i32.const ${READS_AT}))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "fires_at") i32 (i32.const ${FIRES_AT}))
  (global (export "assets_at") i32 (i32.const ${ASSETS_AT}))
  (data (i32.const ${QUERY_AT}) "${escaped(settings())}")
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64) (local $left i32) (local $entry i32) (local $tag i32) (local $pedal i32)
    (local.set $left (i32.load (i32.const ${PAD_AT})))
    (local.set $entry (i32.const ${PAD_AT + 8}))
    (block $read
      (loop $next
        (br_if $read (i32.eqz (local.get $left)))
        (local.set $tag (i32.load offset=8 (local.get $entry)))
        (local.set $pedal (i32.shl (i32.load offset=12 (local.get $entry)) (i32.const 3)))
        (if (i32.eq (local.get $tag) (i32.const 1))
          (then (f64.store (i32.const ${WHEEL_AT})
            (f64.div (f64.mul (f64.const ${STEER_FULL}) (f64.convert_i32_s (i32.load offset=16 (local.get $entry)))) (f64.const ${STICK_FULL}))))
          (else (f64.store (i32.add (i32.const ${PEDALS_AT}) (local.get $pedal))
            (select (f64.load (i32.add (i32.const ${FULL_AT}) (local.get $pedal))) (f64.const 0) (i32.eqz (local.get $tag))))))
        (local.set $entry (i32.add (local.get $entry) (i32.const ${ENTRY_BYTES})))
        (local.set $left (i32.sub (local.get $left) (i32.const 1)))
        (br $next)))
    (if (i32.ne (call $race (i32.const ${STATE_AT}) (i32.const ${ASSETS_AT + 4}) (i32.const ${QUERY_AT}) (i32.const ${READS_AT}) (i32.const ${OUT_AT})) (i32.const ${CARS.length}))
      (then (unreachable)))
${FIRED_FROM.map(fire).join('\n')}
${put(LEGAL_AT + 12, 1)}
${put(LEGAL_AT + 24, 2)}
${put(NLEGAL_AT, 3)}
${[copy(PLACES_AT, RIVAL_AT), copy(PLACES_AT + 8, RIVAL_AT + 16), copy(PLACES_AT + 16, PLAYER_AT), copy(PLACES_AT + 24, PLAYER_AT + 16)].join('\n')}
${[0, 8, 16].map((o) => copy(POS_AT + o, PLAYER_AT + o)).join('\n')}
${copy(YAW_AT, PLAYER_AT + 24)}
${copy(SPEED_AT, PLAYER_AT + 32)}))`, 'program');

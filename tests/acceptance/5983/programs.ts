import { createHash } from 'node:crypto';
import type { Program } from '../190/helpers.ts';
import { ASSETS_AT, DATA_AT, OWN_AT, STATE_AT, WRITES_AT } from '../939/programs.ts';
import { formRecord, type Form } from '../939/rules.ts';
import { assemble } from '../939/wat.ts';
import * as space from '../273/programs.ts';
import { JUMP_INDEX, LOOK_RATE, SPEED, SWITCH_INDEX, type Box, type Box3, type V2, type V3 } from './fixtures.ts';

export type Writes = Record<string, { type: string; count?: number }>;
export interface Force { step: number; self: number; kills: boolean }
export interface PartyProgram {
  rate: number; form: Form; starts: V2[]; half: number; regions: Record<string, Box>; flagged: number | null; hazards: Box[]; actions: number;
  switches: boolean; force: Force | null; pad: number;
}

export function partyWrites(units: number, actions: number, flags: string[]): Writes {
  return {
    pos: { type: 'vec2', count: units }, facing: { type: 'i32', count: units }, alive: { type: 'i32', count: units }, side: { type: 'i32', count: units },
    hp: { type: 'i32', count: units }, me: { type: 'i32' }, pair: { type: 'i32', count: 2 }, lean: { type: 'f64' },
    rows: { type: 'i32', count: 3 * actions }, count: { type: 'i32' },
    ...Object.fromEntries(flags.map((r) => [r, { type: 'i32' }])),
  };
}

const IMPORTS: Record<string, string> = {
  world: '(param i32 f64 i32 f64)',
  body: '(param i32 f64 f64 f64 f64 f64 f64 f64) (result i32)',
  step: '(param i32 f64)',
  x: '(param i32 i32) (result f64)',
  y: '(param i32 i32) (result f64)',
  one_way: '(param i32 f64 f64 f64 f64) (result i32)',
  ladder: '(param i32 f64 f64 f64 f64) (result i32)',
  'side.move': '(param i32 i32 i32 f64 f64 f64 i32)',
};
const call = (name: string): string => `$lib_${name.replace('.', '_')}`;
const c = (v: number): string => `(f64.const ${String(v)})`;
const i = (v: number): string => `(i32.const ${v})`;
const dataText = (b: Buffer): string => Array.from(b, (v) => `\\${v.toString(16).padStart(2, '0')}`).join('');
const f64le = (xs: number[]): Buffer => { const b = Buffer.alloc(8 * xs.length); xs.forEach((v, k) => b.writeDoubleLE(v, 8 * k)); return b; };
const range = (n: number): number[] => Array.from({ length: n }, (_, k) => k);
const all = (parts: string[]): string => parts.reduce((a, b) => `(i32.and ${a} ${b})`);
const any = (parts: string[]): string => parts.reduce((a, b) => `(i32.or ${a} ${b})`, i(0));
const listRows = (at: number, actions: number): string => range(actions).map((k) => `(i32.store ${i(at + 12 * k)} ${i(k)})`).join(' ');
const named = (name: string, text: string): string => `${name}_${createHash('sha256').update(text).digest('hex').slice(0, 16)}`;

export function partyProgram(o: Record<string, number>, module: string, s: PartyProgram): Program {
  const at = (name: string): number => {
    const v = o[name];
    if (v === undefined) throw Error(`no write offset for ${name}`);
    return WRITES_AT + v;
  };
  const units = range(s.starts.length);
  const [STICK_X, STICK_Y, READY] = [OWN_AT, OWN_AT + 8, OWN_AT + 16];
  const w = i(STATE_AT);
  const me = i(at('me'));
  const row = (k: number): string => `(f64.load offset=${k} align=1 (local.get $row))`;
  const box = `${row(0)} ${row(8)} ${row(16)} ${row(24)}`;
  const overlaps = (b: Box): string => all([
    `(f64.lt (f64.sub (local.get $x) ${c(s.half)}) ${c(b.x1)})`, `(f64.gt (f64.add (local.get $x) ${c(s.half)}) ${c(b.x0)})`,
    `(f64.lt (f64.sub (local.get $y) ${c(s.half)}) ${c(b.y1)})`, `(f64.gt (f64.add (local.get $y) ${c(s.half)}) ${c(b.y0)})`,
  ]);
  const inside = (b: Box): string => all([
    `(f64.gt (local.get $x) ${c(b.x0)})`, `(f64.lt (local.get $x) ${c(b.x1)})`, `(f64.gt (local.get $y) ${c(b.y0)})`, `(f64.lt (local.get $y) ${c(b.y1)})`,
  ]);
  const setup = units.map((u) => `
    (drop (call ${call('body')} ${w} ${c(s.starts[u]![0])} ${c(s.starts[u]![1])} ${c(s.half)} ${c(s.half)} (f64.const 0) (f64.const 0) (f64.const 0)))
    (i32.store ${i(at('facing') + 4 * u)} (i32.const 1))
    (i32.store ${i(at('alive') + 4 * u)} (i32.const 1))
    (i32.store ${i(at('hp') + 4 * u)} (i32.const 1))`).join('');
  const moves = units.map((u) => `
    (local.set $on (i32.eq (i32.load ${me}) ${i(u)}))
    (if (i32.load ${i(at('alive') + 4 * u)}) (then
      (call ${call('side.move')} ${w} ${i(u)} ${i(DATA_AT)} ${c(s.rate)}
        (select (f64.load ${i(STICK_X)}) (f64.const 0) (local.get $on))
        (select (f64.load ${i(STICK_Y)}) (f64.const 0) (local.get $on))
        (i32.and (local.get $jump) (local.get $on)))
      (if (i32.and (local.get $on) (f64.gt (f64.load ${i(STICK_X)}) (f64.const 0))) (then (i32.store ${i(at('facing') + 4 * u)} (i32.const 1))))
      (if (i32.and (local.get $on) (f64.lt (f64.load ${i(STICK_X)}) (f64.const 0))) (then (i32.store ${i(at('facing') + 4 * u)} (i32.const -1))))))`).join('');
  const reads = units.map((u) => `
    (local.set $x (call ${call('x')} ${w} ${i(u)}))
    (local.set $y (call ${call('y')} ${w} ${i(u)}))
    (f64.store ${i(at('pos') + 16 * u)} (local.get $x))
    (f64.store ${i(at('pos') + 16 * u + 8)} (local.get $y))
    (if ${any(s.hazards.map(overlaps))} (then
      (i32.store ${i(at('alive') + 4 * u)} (i32.const 0))
      (i32.store ${i(at('hp') + 4 * u)} (i32.const 0))))
    ${u === s.flagged ? Object.entries(s.regions).map(([name, b]) => `(if ${inside(b)} (then (i32.store ${i(at(name))} (i32.const 1))))`).join('\n    ') : ''}`).join('');
  const press = s.switches ? `(i32.store ${me} (i32.rem_u (i32.add (i32.load ${me}) (i32.const 1)) ${i(units.length)}))` : '(nop)';
  const force = s.force ? `(if (i64.eq (local.get $k) (i64.const ${s.force.step})) (then
      ${s.force.kills ? `(i32.store ${i(at('alive') + 4 * s.force.self)} (i32.const 0)) (i32.store ${i(at('hp') + 4 * s.force.self)} (i32.const 0))` : ''}
      (i32.store ${me} ${i(s.force.self)})))` : '';
  const pressed = (index: number): string => `(i32.and (i32.eqz (i32.load (local.get $e))) (i32.eq (i32.load offset=4 (local.get $e)) ${i(index)}))`;
  const text = `
(module
  (import "env" "__linear_memory" (memory 1 1))
${Object.entries(IMPORTS).map(([name, sig]) => `  (import "${module}" "${name}" (func ${call(name)} ${sig}))`).join('\n')}
  (global $reads_at (export "reads_at") i32 (i32.const 0))
  (global $writes_at (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global $assets_at (export "assets_at") i32 (i32.const ${ASSETS_AT}))
  (func $init (export "init") (param $seed i64))
  (func $setup (local $i i32) (local $row i32) (local $class i32)
    (call ${call('world')} ${w} (f64.const 9.81) (i32.const 1) (f64.const 0.5))
    (block $done
      (loop $each
        (br_if $done (i32.ge_u (local.get $i) (i32.load (i32.const ${ASSETS_AT + 8}))))
        (local.set $row (i32.add (i32.const ${ASSETS_AT + 12}) (i32.mul (local.get $i) (i32.const 40))))
        (local.set $class (i32.load offset=32 align=1 (local.get $row)))
        (if (i32.eq (local.get $class) (i32.const 1)) (then (drop (call ${call('one_way')} ${w} ${box}))))
        (if (i32.eq (local.get $class) (i32.const 2)) (then (drop (call ${call('ladder')} ${w} ${box}))))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $each)))
    ${setup}
    ${listRows(at('rows'), s.actions)}
    (i32.store ${i(at('count'))} ${i(s.actions)})
    (i32.store ${i(READY)} (i32.const 1)))
  (func $step (export "step") (param $k i64) (local $i i32) (local $e i32) (local $jump i32) (local $on i32) (local $x f64) (local $y f64)
    (if (i32.eqz (i32.load ${i(READY)})) (then (call $setup)))
    (block $read
      (loop $each
        (br_if $read (i32.ge_u (local.get $i) (i32.load ${i(s.pad)})))
        (local.set $e (i32.add ${i(s.pad + 16)} (i32.mul (local.get $i) (i32.const 24))))
        (if (i32.and (i32.eq (i32.load (local.get $e)) (i32.const 1)) (i32.eqz (i32.load offset=4 (local.get $e))))
          (then
            (f64.store ${i(STICK_X)} (f64.div (f64.convert_i32_s (i32.load offset=8 (local.get $e))) (f64.const 64)))
            (f64.store ${i(STICK_Y)} (f64.div (f64.convert_i32_s (i32.load offset=12 (local.get $e))) (f64.const 64)))))
        (if ${pressed(JUMP_INDEX)} (then (local.set $jump (i32.const 1))))
        (if ${pressed(SWITCH_INDEX)} (then ${press}))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $each)))
    ${force}
    ${moves}
    (call ${call('step')} ${w} (f64.div (f64.const 1) ${c(s.rate)}))
    ${reads})
  (data (i32.const ${DATA_AT}) "${dataText(f64le(formRecord(s.form)))}"))`;
  return assemble(named('party', text), text, 'program');
}

export const ROOM_ACTIONS = 3;
export const roomWrites = (units: number): Writes => ({
  pos: { type: 'vec3', count: units }, yaw: { type: 'f64', count: units }, alive: { type: 'i32', count: units }, side: { type: 'i32', count: units },
  hp: { type: 'i32', count: units }, me: { type: 'i32' }, rows: { type: 'i32', count: 3 * ROOM_ACTIONS }, count: { type: 'i32' },
});
export interface RoomProgram { rate: number; starts: V3[]; yaw: number; walls: Box3[]; slots: Record<string, space.Slot>; pad: number }

export function roomProgram(s: RoomProgram): Program {
  const at = (name: string): number => {
    const v = s.slots[name];
    if (!v) throw Error(`no write slot for ${name}`);
    return v.at;
  };
  const units = range(s.starts.length);
  if (s.slots['pos']?.size !== 24 * units.length) throw Error(`hero.pos takes ${s.slots['pos']?.size} bytes, not 24 a unit`);
  const [STICK_X, STICK_Y, READY] = [space.OWN_AT, space.OWN_AT + 8, space.OWN_AT + 16];
  const me = `(i32.load ${i(at('me'))})`;
  const yaw = `(i32.add ${i(at('yaw'))} (i32.mul ${me} (i32.const 8)))`;
  const blocked = any(s.walls.map((b) => all([
    `(f64.gt (local.get $x) ${c(b.min[0])})`, `(f64.lt (local.get $x) ${c(b.max[0])})`, `(f64.gt (local.get $z) ${c(b.min[2])})`, `(f64.lt (local.get $z) ${c(b.max[2])})`,
  ])));
  const setup = units.map((u) => `
    ${[0, 1, 2].map((k) => `(f64.store ${i(at('pos') + 24 * u + 8 * k)} ${c(s.starts[u]![k]!)})`).join(' ')}
    (f64.store ${i(at('yaw') + 8 * u)} ${c(s.yaw)})
    (i32.store ${i(at('alive') + 4 * u)} (i32.const 1))
    (i32.store ${i(at('hp') + 4 * u)} (i32.const 1))`).join('');
  const text = `(module
  (memory (export "memory") ${space.MEMORY_PAGES} ${space.MEMORY_PAGES})
  (global (export "reads_at") i32 (i32.const ${space.READS_AT}))
  (global (export "writes_at") i32 (i32.const ${space.WRITES_AT}))
  (global (export "assets_at") i32 (i32.const ${space.ASSETS_AT}))
  (func $sin (param $x f64) (result f64) (local $x2 f64) (local $s f64) (local $n i32)
    (local.set $x (f64.sub (local.get $x) (f64.mul (f64.nearest (f64.div (local.get $x) (f64.const 6.283185307179586))) (f64.const 6.283185307179586))))
    (if (f64.gt (local.get $x) (f64.const 1.5707963267948966)) (then (local.set $x (f64.sub (f64.const 3.141592653589793) (local.get $x)))))
    (if (f64.lt (local.get $x) (f64.const -1.5707963267948966)) (then (local.set $x (f64.sub (f64.const -3.141592653589793) (local.get $x)))))
    (local.set $x2 (f64.mul (local.get $x) (local.get $x)))
    (local.set $s (f64.const 1))
    (local.set $n (i32.const 12))
    (loop $terms
      (local.set $s (f64.sub (f64.const 1) (f64.mul (local.get $s)
        (f64.div (local.get $x2) (f64.convert_i32_s (i32.mul (local.get $n) (i32.add (local.get $n) (i32.const 1))))))))
      (local.set $n (i32.sub (local.get $n) (i32.const 2)))
      (br_if $terms (i32.gt_s (local.get $n) (i32.const 0))))
    (f64.mul (local.get $x) (local.get $s)))
  (func $init (export "init") (param $seed i64))
  (func $setup
    ${setup}
    ${listRows(at('rows'), ROOM_ACTIONS)}
    (i32.store ${i(at('count'))} ${i(ROOM_ACTIONS)})
    (i32.store ${i(READY)} (i32.const 1)))
  (func $step (export "step") (param $k i64)
    (local $q i32) (local $e i32) (local $p i32) (local $sx f64) (local $sy f64) (local $len f64) (local $r f64) (local $sn f64) (local $cs f64) (local $x f64) (local $z f64)
    (if (i32.eqz (i32.load ${i(READY)})) (then (call $setup)))
    (block $read (loop $each
      (br_if $read (i32.ge_u (local.get $q) (i32.load ${i(s.pad)})))
      (local.set $e (i32.add ${i(s.pad + 16)} (i32.mul (local.get $q) (i32.const 24))))
      (if (i32.and (i32.eq (i32.load (local.get $e)) (i32.const 1)) (i32.eqz (i32.load offset=4 (local.get $e))))
        (then
          (f64.store ${i(STICK_X)} (f64.div (f64.convert_i32_s (i32.load offset=8 (local.get $e))) (f64.const 64)))
          (f64.store ${i(STICK_Y)} (f64.div (f64.convert_i32_s (i32.load offset=12 (local.get $e))) (f64.const 64)))))
      (if (i32.eq (i32.load (local.get $e)) (i32.const 2))
        (then (f64.store ${yaw} (f64.sub (f64.load ${yaw}) (f64.mul (f64.convert_i32_s (i32.load offset=8 (local.get $e))) ${c(LOOK_RATE)})))))
      (if (i32.and (i32.eqz (i32.load (local.get $e))) (i32.eq (i32.load offset=4 (local.get $e)) ${i(SWITCH_INDEX)}))
        (then (i32.store ${i(at('me'))} (i32.rem_u (i32.add ${me} (i32.const 1)) ${i(units.length)}))))
      (local.set $q (i32.add (local.get $q) (i32.const 1)))
      (br $each)))
    (if (f64.gt (f64.load ${yaw}) (f64.const 180)) (then (f64.store ${yaw} (f64.sub (f64.load ${yaw}) (f64.const 360)))))
    (if (f64.le (f64.load ${yaw}) (f64.const -180)) (then (f64.store ${yaw} (f64.add (f64.load ${yaw}) (f64.const 360)))))
    (local.set $sx (f64.load ${i(STICK_X)}))
    (local.set $sy (f64.load ${i(STICK_Y)}))
    (local.set $len (f64.sqrt (f64.add (f64.mul (local.get $sx) (local.get $sx)) (f64.mul (local.get $sy) (local.get $sy)))))
    (if (f64.gt (local.get $len) (f64.const 1)) (then
      (local.set $sx (f64.div (local.get $sx) (local.get $len)))
      (local.set $sy (f64.div (local.get $sy) (local.get $len)))))
    (local.set $r (f64.mul (f64.load ${yaw}) (f64.const 0.017453292519943295)))
    (local.set $sn (call $sin (local.get $r)))
    (local.set $cs (call $sin (f64.add (local.get $r) (f64.const 1.5707963267948966))))
    (local.set $p (i32.add ${i(at('pos'))} (i32.mul ${me} (i32.const 24))))
    (local.set $x (f64.add (f64.load (local.get $p)) (f64.mul ${c(SPEED / s.rate)} (f64.sub (f64.mul (local.get $sy) (local.get $sn)) (f64.mul (local.get $sx) (local.get $cs))))))
    (local.set $z (f64.add (f64.load offset=16 (local.get $p)) (f64.mul ${c(SPEED / s.rate)} (f64.add (f64.mul (local.get $sy) (local.get $cs)) (f64.mul (local.get $sx) (local.get $sn))))))
    (if (i32.eqz ${blocked}) (then
      (f64.store (local.get $p) (local.get $x))
      (f64.store offset=16 (local.get $p) (local.get $z))))))`;
  return assemble(named('rooms', text), text);
}

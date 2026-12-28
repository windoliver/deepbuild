import { createHash } from 'node:crypto';
import type { Program } from '../190/helpers.ts';
import { ASSETS_AT, MEMORY_PAGES, READS_AT, WRITES_AT, type Slot } from '../273/programs.ts';
import { assemble } from '../939/wat.ts';
import {
  CONVEYOR, GRAVITY, HALF, HEADING, JUMP, JUMP_INDEX, LADDER, SIDE_CLIMB, SIDE_RUN, SIDE_START, SIDE_TO_RUN, SIDE_TO_STOP, SPEED, START, TURN_RATE,
} from './fixtures.ts';

export const OWN_AT = 8192;
const c = (v: number): string => `(f64.const ${Number.isInteger(v) ? v.toFixed(1) : String(v)})`;
const load = (at: number): string => `(f64.load (i32.const ${at}))`;
const put = (at: number, v: string): string => `(f64.store (i32.const ${at}) ${v})`;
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
const HEAD = `
  (memory (export "memory") ${MEMORY_PAGES} ${MEMORY_PAGES})
  (global (export "reads_at") i32 (i32.const ${READS_AT}))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "assets_at") i32 (i32.const ${ASSETS_AT}))
  (func (export "init") (param $seed i64))`;

const readEntries = (pad: number, body: string): string => `
    (block $read (loop $each
      (br_if $read (i32.ge_u (local.get $q) (i32.load (i32.const ${pad}))))
      (local.set $e (i32.add (i32.const ${pad + 16}) (i32.mul (local.get $q) (i32.const 24))))
      (local.set $tag (i32.load (local.get $e)))
      (local.set $idx (i32.load offset=4 (local.get $e)))
      (local.set $ex (f64.div (f64.convert_i32_s (i32.load offset=8 (local.get $e))) (f64.const 64)))
      (local.set $ey (f64.div (f64.convert_i32_s (i32.load offset=12 (local.get $e))) (f64.const 64)))
      ${body}
      (local.set $q (i32.add (local.get $q) (i32.const 1)))
      (br $each)))`;
const ENTRY_LOCALS = '(local $q i32) (local $e i32) (local $tag i32) (local $idx i32) (local $ex f64) (local $ey f64) (local $jump i32)';
const isStick = (index: number): string => `(i32.and (i32.eq (local.get $tag) (i32.const 1)) (i32.eq (local.get $idx) (i32.const ${index})))`;
const isPress = (index: number): string => `(i32.and (i32.eqz (local.get $tag)) (i32.eq (local.get $idx) (i32.const ${index})))`;
const storeVec = (s: Slot, n: number, values: string[]): string => {
  const each = s.size / n;
  return values.map((v, k) => (each === 4 ? `(f32.store (i32.const ${s.at + 4 * k}) (f32.demote_f64 ${v}))` : `(f64.store (i32.const ${s.at + 8 * k}) ${v})`)).join('\n    ');
};
const slotOf = (slots: Record<string, Slot>, name: string): Slot => {
  const s = slots[name];
  if (!s) throw Error(`no write slot for ${name}`);
  return s;
};
const named = (prefix: string, text: string): Program => assemble(`${prefix}_${createHash('sha256').update(text).digest('hex').slice(0, 16)}`, text);

export interface SpacePlant { swapsAxes?: boolean; jumpUnbound?: boolean; turnSign?: 1 | -1; conveyor?: boolean }
export function spaceProgram(slots: Record<string, Slot>, pad: number, o: SpacePlant = {}): Program {
  const SX = OWN_AT, SY = OWN_AT + 8, TX = OWN_AT + 16, X = OWN_AT + 24, Y = OWN_AT + 32, Z = OWN_AT + 40, VY = OWN_AT + 48, YAW = OWN_AT + 56;
  const GROUNDED = OWN_AT + 64, READY = OWN_AT + 68;
  const h = 1 / 60;
  const v0 = Math.sqrt(2 * GRAVITY * JUMP);
  const rows = slotOf(slots, 'rows');
  const listing = [0, 1, 2].map((a) => `
    (i32.store (i32.const ${rows.at + 12 * a}) (i32.const ${a}))
    (i32.store (i32.const ${rows.at + 12 * a + 4}) (i32.const 0))
    (i32.store (i32.const ${rows.at + 12 * a + 8}) (i32.const 0))`).join('');
  const [stickX, stickY] = o.swapsAxes ? ['$ey', '$ex'] : ['$ex', '$ey'];
  const conveyor = o.conveyor ? CONVEYOR : 0;
  const text = `(module${HEAD}
  ${SIN}
  (func $setup
    ${put(X, c(START[0]))} ${put(Y, c(START[1]))} ${put(Z, c(START[2]))} ${put(YAW, c(HEADING))}
    (i32.store (i32.const ${GROUNDED}) (i32.const 1))
    (i32.store (i32.const ${READY}) (i32.const 1)))
  (func (export "step") (param $k i64) ${ENTRY_LOCALS}
    (local $sx f64) (local $sy f64) (local $len f64) (local $r f64) (local $sn f64) (local $cs f64) (local $vx f64) (local $vz f64)
    (if (i32.eqz (i32.load (i32.const ${READY}))) (then (call $setup)))
    ${readEntries(pad, `
      (if ${isStick(0)} (then ${put(SX, `(local.get ${stickX})`)} ${put(SY, `(local.get ${stickY})`)}))
      (if ${isStick(1)} (then ${put(TX, '(local.get $ex)')}))
      (if ${isPress(JUMP_INDEX)} (then (local.set $jump (i32.const ${o.jumpUnbound ? 0 : 1}))))`)}
    ${put(YAW, `(f64.add ${load(YAW)} (f64.mul ${load(TX)} ${c(((o.turnSign ?? 1) * TURN_RATE) / 60)}))`)}
    (local.set $sx ${load(SX)})
    (local.set $sy ${load(SY)})
    (local.set $len (f64.sqrt (f64.add (f64.mul (local.get $sx) (local.get $sx)) (f64.mul (local.get $sy) (local.get $sy)))))
    (if (f64.gt (local.get $len) (f64.const 1)) (then
      (local.set $sx (f64.div (local.get $sx) (local.get $len)))
      (local.set $sy (f64.div (local.get $sy) (local.get $len)))))
    (local.set $r (f64.mul ${load(YAW)} (f64.const 0.017453292519943295)))
    (local.set $sn (call $sin (local.get $r)))
    (local.set $cs (call $sin (f64.add (local.get $r) (f64.const 1.5707963267948966))))
    (local.set $vx (f64.sub (f64.mul ${c(SPEED)} (f64.sub (f64.mul (local.get $sy) (local.get $sn)) (f64.mul (local.get $sx) (local.get $cs)))) (f64.mul ${c(conveyor)} (local.get $cs))))
    (local.set $vz (f64.add (f64.mul ${c(SPEED)} (f64.add (f64.mul (local.get $sy) (local.get $cs)) (f64.mul (local.get $sx) (local.get $sn)))) (f64.mul ${c(conveyor)} (local.get $sn))))
    ${put(X, `(f64.add ${load(X)} (f64.mul (local.get $vx) ${c(h)}))`)}
    ${put(Z, `(f64.add ${load(Z)} (f64.mul (local.get $vz) ${c(h)}))`)}
    (if (i32.and (local.get $jump) (i32.load (i32.const ${GROUNDED}))) (then
      ${put(VY, c(v0))}
      (i32.store (i32.const ${GROUNDED}) (i32.const 0))))
    (if (i32.eqz (i32.load (i32.const ${GROUNDED}))) (then
      ${put(Y, `(f64.add ${load(Y)} (f64.mul ${load(VY)} ${c(h)}))`)}
      ${put(VY, `(f64.sub ${load(VY)} ${c(GRAVITY * h)})`)}
      (if (f64.le ${load(Y)} (f64.const 0)) (then
        ${put(Y, '(f64.const 0)')} ${put(VY, '(f64.const 0)')}
        (i32.store (i32.const ${GROUNDED}) (i32.const 1))))))
    ${storeVec(slotOf(slots, 'pos'), 3, [load(X), load(Y), load(Z)])}
    ${storeVec(slotOf(slots, 'yaw'), 1, [load(YAW)])}
    (i32.store (i32.const ${slotOf(slots, 'alive').at}) (i32.const 1))
    (i32.store (i32.const ${slotOf(slots, 'hp').at}) (i32.const 1))
    (i32.store (i32.const ${slotOf(slots, 'side').at}) (i32.const 0))
    ${listing}
    (i32.store (i32.const ${slotOf(slots, 'count').at}) (i32.const 3))))`;
  return named('space940', text);
}

export interface SidePlant { runsFromY?: boolean }
export function sideProgram(slots: Record<string, Slot>, pad: number, o: SidePlant = {}): Program {
  const SX = OWN_AT, SY = OWN_AT + 8, X = OWN_AT + 16, Y = OWN_AT + 24, VX = OWN_AT + 32, VY = OWN_AT + 40;
  const GROUNDED = OWN_AT + 48, READY = OWN_AT + 52, FACING = OWN_AT + 56;
  const h = 1 / 60;
  const v0 = Math.sqrt(2 * GRAVITY * JUMP);
  const [toRun, toStop] = [SIDE_RUN / SIDE_TO_RUN, SIDE_RUN / SIDE_TO_STOP];
  const onLadder = `(i32.and (i32.and (f64.gt ${load(X)} ${c(LADDER.x0)}) (f64.lt ${load(X)} ${c(LADDER.x1)})) (i32.and (f64.lt (f64.sub ${load(Y)} ${c(HALF)}) ${c(LADDER.y1)}) (f64.ne ${load(SY)} (f64.const 0))))`;
  const text = `(module${HEAD}
  (func $setup
    ${put(X, c(SIDE_START[0]))} ${put(Y, c(SIDE_START[1]))}
    (i32.store (i32.const ${GROUNDED}) (i32.const 1))
    (i32.store (i32.const ${FACING}) (i32.const 1))
    (i32.store (i32.const ${READY}) (i32.const 1)))
  (func (export "step") (param $k i64) ${ENTRY_LOCALS} (local $target f64) (local $rate f64) (local $dv f64)
    (if (i32.eqz (i32.load (i32.const ${READY}))) (then (call $setup)))
    ${readEntries(pad, `
      (if ${isStick(0)} (then ${put(SX, '(local.get $ex)')} ${put(SY, '(local.get $ey)')}))
      (if ${isPress(JUMP_INDEX)} (then (local.set $jump (i32.const 1))))`)}
    (local.set $target (f64.mul ${load(o.runsFromY ? SY : SX)} ${c(SIDE_RUN)}))
    (local.set $rate ${c(toStop)})
    (if (i32.and (f64.ge (f64.mul (local.get $target) ${load(VX)}) (f64.const 0)) (f64.ge (f64.abs (local.get $target)) (f64.abs ${load(VX)})))
      (then (local.set $rate ${c(toRun)})))
    (local.set $dv (f64.sub (local.get $target) ${load(VX)}))
    (local.set $dv (f64.min (f64.max (local.get $dv) (f64.mul (f64.neg (local.get $rate)) ${c(h)})) (f64.mul (local.get $rate) ${c(h)})))
    ${put(VX, `(f64.add ${load(VX)} (local.get $dv))`)}
    (if ${onLadder}
      (then
        ${put(Y, `(f64.add ${load(Y)} (f64.mul (f64.mul ${load(SY)} ${c(SIDE_CLIMB)}) ${c(h)}))`)}
        ${put(VY, '(f64.const 0)')}
        (if (f64.lt ${load(Y)} ${c(HALF)}) (then ${put(Y, c(HALF))}))
        (i32.store (i32.const ${GROUNDED}) (f64.le ${load(Y)} ${c(HALF)})))
      (else
        (if (i32.and (local.get $jump) (i32.load (i32.const ${GROUNDED}))) (then
          ${put(VY, c(v0))}
          (i32.store (i32.const ${GROUNDED}) (i32.const 0))))
        (if (i32.eqz (i32.load (i32.const ${GROUNDED}))) (then
          ${put(Y, `(f64.add ${load(Y)} (f64.mul ${load(VY)} ${c(h)}))`)}
          ${put(VY, `(f64.sub ${load(VY)} ${c(GRAVITY * h)})`)}
          (if (f64.le ${load(Y)} ${c(HALF)}) (then
            ${put(Y, c(HALF))} ${put(VY, '(f64.const 0)')}
            (i32.store (i32.const ${GROUNDED}) (i32.const 1))))))))
    ${put(X, `(f64.add ${load(X)} (f64.mul ${load(VX)} ${c(h)}))`)}
    (if (f64.gt ${load(VX)} (f64.const 0)) (then (i32.store (i32.const ${FACING}) (i32.const 1))))
    (if (f64.lt ${load(VX)} (f64.const 0)) (then (i32.store (i32.const ${FACING}) (i32.const -1))))
    ${storeVec(slotOf(slots, 'pos'), 2, [load(X), load(Y)])}
    (i32.store (i32.const ${slotOf(slots, 'facing').at}) (i32.load (i32.const ${FACING})))
    (i32.store (i32.const ${slotOf(slots, 'alive').at}) (i32.const 1))
    (i32.store (i32.const ${slotOf(slots, 'hp').at}) (i32.const 1))
    (i32.store (i32.const ${slotOf(slots, 'side').at}) (i32.const 0))
    (i32.store (i32.const ${slotOf(slots, 'won').at}) (i32.const 0))))`;
  return named('side940', text);
}

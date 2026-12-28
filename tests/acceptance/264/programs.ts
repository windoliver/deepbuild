import { assemble, type Program } from './helpers.ts';

export const WRITES_AT = 4096;
export type ArrayType = 'bool' | 'i32' | 'f64' | 'vec2' | 'vec3' | 'quat';
const SIZE: Record<ArrayType, number> = { bool: 4, i32: 4, f64: 8, vec2: 16, vec3: 24, quat: 32 };
export type Writes = [string, ArrayType, number][];

export function offsets(writes: Writes): Record<string, number> {
  const out: Record<string, number> = {};
  let o = 0;
  for (const [name, type, count] of writes) {
    out[name] = WRITES_AT + o;
    o = Math.ceil((o + SIZE[type] * count) / 8) * 8;
  }
  return out;
}
function pagesFor(writes: Writes): number {
  const end = writes.reduce((o, [, type, count]) => Math.ceil((o + SIZE[type] * count) / 8) * 8, 0);
  return Math.ceil((WRITES_AT + end) / 65_536);
}
const head = (writes: Writes): string => `
  (memory (export "memory") ${pagesFor(writes)} ${pagesFor(writes)})
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (func (export "init") (param $seed i64))`;
const f64 = (v: number): string => (Number.isNaN(v) ? '(f64.const nan)' : `(f64.const ${v})`);

export const RIPPLES = 24;
export const COLS = 6;
export const CELL = 160;
export const RIPPLE_SIZE: [number, number] = [COLS * CELL, (RIPPLES / COLS) * CELL];
export const PERIOD = 120;
export const SPACING = 5;
export const R0 = 6;
export const GROWTH = 0.5;
export const HALF_WIDTH = 1.5;
export const RIPPLE_WRITES: Writes = [['centres', 'vec3', RIPPLES], ['starts', 'f64', RIPPLES]];
const posMod = (a: number, n: number): number => ((a % n) + n) % n;
export interface Ripple { centre: [number, number]; start: number; trigger: number }
export function rippleAt(i: number, k: number): Ripple {
  const d = k + PERIOD - SPACING * i;
  const m = posMod(d, PERIOD);
  const trigger = k - m;
  const n = (d - m) / PERIOD;
  return {
    centre: [CELL * (i % COLS) + CELL / 2 - 8 + posMod(7 * i + 13 * n, 17), CELL * Math.floor(i / COLS) + CELL / 2 - 8 + posMod(11 * i + 5 * n + 3, 17)],
    start: trigger / 60,
    trigger,
  };
}
export const radiusAt = (i: number, k: number): number => R0 + GROWTH * (k - rippleAt(i, k).trigger);
export function rippleProgram(): Program {
  const o = offsets(RIPPLE_WRITES);
  return assemble('ripples', `
(module${head(RIPPLE_WRITES)}
  (func (export "step") (param $k i64) (local $i i32) (local $d i64) (local $m i64) (local $n i32)
    (loop $each
      (local.set $d (i64.sub (i64.add (local.get $k) (i64.const ${PERIOD})) (i64.extend_i32_u (i32.mul (local.get $i) (i32.const ${SPACING})))))
      (local.set $m (i64.rem_u (local.get $d) (i64.const ${PERIOD})))
      (local.set $n (i32.wrap_i64 (i64.div_u (i64.sub (local.get $d) (local.get $m)) (i64.const ${PERIOD}))))
      (f64.store (i32.add (i32.const ${o['centres']!}) (i32.mul (local.get $i) (i32.const 24)))
        (f64.convert_i32_s (i32.add
          (i32.add (i32.mul (i32.const ${CELL}) (i32.rem_u (local.get $i) (i32.const ${COLS}))) (i32.const ${CELL / 2 - 8}))
          (i32.rem_u (i32.add (i32.mul (local.get $i) (i32.const 7)) (i32.mul (local.get $n) (i32.const 13))) (i32.const 17)))))
      (f64.store (i32.add (i32.const ${o['centres']! + 8}) (i32.mul (local.get $i) (i32.const 24)))
        (f64.convert_i32_s (i32.add
          (i32.add (i32.mul (i32.const ${CELL}) (i32.div_u (local.get $i) (i32.const ${COLS}))) (i32.const ${CELL / 2 - 8}))
          (i32.rem_u (i32.add (i32.add (i32.mul (local.get $i) (i32.const 11)) (i32.mul (local.get $n) (i32.const 5))) (i32.const 3)) (i32.const 17)))))
      (f64.store (i32.add (i32.const ${o['centres']! + 16}) (i32.mul (local.get $i) (i32.const 24))) (f64.const 0))
      (f64.store (i32.add (i32.const ${o['starts']!}) (i32.shl (local.get $i) (i32.const 3)))
        (f64.div (f64.convert_i64_s (i64.sub (local.get $k) (local.get $m))) (f64.const 60)))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br_if $each (i32.lt_u (local.get $i) (i32.const ${RIPPLES}))))))`);
}

export const NAN_ELEMENT = 2;
export const NAN_FROM = 10;
export const LEVELS_WRITES: Writes = [['levels', 'f64', 4]];
export const LEVEL = 0.25;
export function levelsProgram(): Program {
  const o = offsets(LEVELS_WRITES)['levels']!;
  return assemble('levels', `
(module${head(LEVELS_WRITES)}
  (func (export "step") (param $k i64)
    (f64.store (i32.const ${o}) (f64.const 0.5))
    (f64.store (i32.const ${o + 8}) (f64.const 0.5))
    (f64.store (i32.const ${o + 8 * NAN_ELEMENT}) (select ${f64(NaN)} ${f64(LEVEL)} (i64.ge_s (local.get $k) (i64.const ${NAN_FROM}))))
    (f64.store (i32.const ${o + 24}) (f64.const 0.5))))`);
}

export const REFUSAL_WRITES: Writes = [['four', 'f64', 4], ['big', 'f64', 257], ['points', 'vec3', 4]];
export const refusalProgram = (): Program => assemble('refusals', `
(module${head(REFUSAL_WRITES)}
  (func (export "step") (param $k i64)))`);

export const FIELD = 256;
export const CHANGE_AT = 30;
export const CHANGED = [17, 100, 255];
export const FIELD_WRITES: Writes = [['field', 'f64', FIELD]];
export const fieldAt = (j: number, k: number): number => (k >= CHANGE_AT && CHANGED.includes(j) ? 0.875 : 0.125 + (j % 8) / 16);
export function fieldProgram(): Program {
  const o = offsets(FIELD_WRITES)['field']!;
  const changes = CHANGED.map((j) => `(f64.store (i32.const ${o + 8 * j}) (f64.const 0.875))`).join('\n      ');
  return assemble('field', `
(module${head(FIELD_WRITES)}
  (func (export "step") (param $k i64) (local $j i32)
    (loop $each
      (f64.store (i32.add (i32.const ${o}) (i32.shl (local.get $j) (i32.const 3)))
        (f64.add (f64.const 0.125) (f64.div (f64.convert_i32_u (i32.and (local.get $j) (i32.const 7))) (f64.const 16))))
      (local.set $j (i32.add (local.get $j) (i32.const 1)))
      (br_if $each (i32.lt_u (local.get $j) (i32.const ${FIELD}))))
    (if (i64.ge_s (local.get $k) (i64.const ${CHANGE_AT}))
      (then
      ${changes}))))`);
}

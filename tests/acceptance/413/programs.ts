import { assemble, type Program } from './helpers.ts';

export const OPTIONS = 5;
export const ROWS = 200;
export const VISIBLE = 10;
export const LAST_FIRST = ROWS - VISIBLE;
export const ACTIONS = ['up', 'down', 'choose'] as const;

const READS_AT = 1024;
const WRITES_AT = 4096;
const head = `
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const ${READS_AT}))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))`;

export const MENU_WRITES = { highlight: { type: 'i32', count: 1 }, chosen: { type: 'i32', count: 1 } };
export function menuBrain(): Program {
  const action = READS_AT + 8 + 12;
  return assemble('menu_brain', `
(module${head}
  (func (export "init") (param $seed i64)
    (i32.store (i32.const 516) (i32.const -1)))
  (func (export "step") (param $k i64) (local $n i32) (local $j i32) (local $a i32) (local $h i32)
    (local.set $h (i32.load (i32.const 512)))
    (local.set $n (i32.load (i32.const ${READS_AT})))
    (if (i32.gt_u (local.get $n) (i32.const 16)) (then (local.set $n (i32.const 16))))
    (block $done
      (loop $each
        (br_if $done (i32.ge_u (local.get $j) (local.get $n)))
        (local.set $a (i32.load (i32.add (i32.const ${action}) (i32.mul (local.get $j) (i32.const 24)))))
        (if (i32.and (i32.eq (local.get $a) (i32.const 0)) (i32.gt_s (local.get $h) (i32.const 0)))
          (then (local.set $h (i32.sub (local.get $h) (i32.const 1)))))
        (if (i32.and (i32.eq (local.get $a) (i32.const 1)) (i32.lt_s (local.get $h) (i32.const ${OPTIONS - 1})))
          (then (local.set $h (i32.add (local.get $h) (i32.const 1)))))
        (if (i32.eq (local.get $a) (i32.const 2))
          (then (i32.store (i32.const 516) (local.get $h))))
        (local.set $j (i32.add (local.get $j) (i32.const 1)))
        (br $each)))
    (i32.store (i32.const 512) (local.get $h))
    (i32.store (i32.const ${WRITES_AT}) (local.get $h))
    (i32.store (i32.const ${WRITES_AT + 8}) (i32.load (i32.const 516)))))`);
}

export const LIST_WRITES = {
  first: { type: 'i32', count: 1 },
  alive: { type: 'bool', count: ROWS },
  top: { type: 'f64', count: ROWS },
  bottom: { type: 'f64', count: ROWS },
};
export interface ListBrain { clamp: boolean; burnAt30: number; burnAt31: number }
export const PLAIN_LIST: ListBrain = { clamp: true, burnAt30: 0, burnAt31: 0 };
export function listBrain(o: ListBrain): Program {
  const position = READS_AT + 8 + 8;
  const first = WRITES_AT;
  const alive = first + 8;
  const top = alive + 4 * ROWS;
  const bottom = top + 8 * ROWS;
  const clamp = o.clamp ? `
    (if (i32.gt_s (local.get $f) (i32.const ${LAST_FIRST})) (then (local.set $f (i32.const ${LAST_FIRST}))))` : '';
  return assemble(`list_brain_${o.clamp ? 'clamped' : 'unclamped'}_${o.burnAt30}_${o.burnAt31}`, `
(module${head}
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64) (local $n i32) (local $j i32) (local $p i32) (local $f i32) (local $i i32) (local $b i32) (local $x i32)
    (local.set $p (i32.load (i32.const 512)))
    (local.set $n (i32.load (i32.const ${READS_AT})))
    (if (i32.gt_u (local.get $n) (i32.const 16)) (then (local.set $n (i32.const 16))))
    (block $done
      (loop $each
        (br_if $done (i32.ge_u (local.get $j) (local.get $n)))
        (local.set $p (i32.load (i32.add (i32.const ${position}) (i32.shl (local.get $j) (i32.const 4)))))
        (local.set $j (i32.add (local.get $j) (i32.const 1)))
        (br $each)))
    (i32.store (i32.const 512) (local.get $p))
    (local.set $f (local.get $p))
    (if (i32.lt_s (local.get $f) (i32.const 0)) (then (local.set $f (i32.const 0))))${clamp}
    (i32.store (i32.const ${first}) (local.get $f))
    (loop $row
      (i32.store (i32.add (i32.const ${alive}) (i32.shl (local.get $i) (i32.const 2)))
        (i32.and (i32.ge_s (local.get $i) (local.get $f)) (i32.lt_s (local.get $i) (i32.add (local.get $f) (i32.const ${VISIBLE})))))
      (f64.store (i32.add (i32.const ${top}) (i32.shl (local.get $i) (i32.const 3)))
        (f64.convert_i32_s (i32.mul (i32.sub (local.get $i) (local.get $f)) (i32.const 24))))
      (f64.store (i32.add (i32.const ${bottom}) (i32.shl (local.get $i) (i32.const 3)))
        (f64.convert_i32_s (i32.add (i32.mul (i32.sub (local.get $i) (local.get $f)) (i32.const 24)) (i32.const 22))))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br_if $row (i32.lt_u (local.get $i) (i32.const ${ROWS}))))
    (if (i64.eq (local.get $k) (i64.const 30)) (then (local.set $b (i32.const ${o.burnAt30}))))
    (if (i64.eq (local.get $k) (i64.const 31)) (then (local.set $b (i32.const ${o.burnAt31}))))
    (block $burnt
      (loop $burn
        (br_if $burnt (i32.eqz (local.get $b)))
        (local.set $x (i32.add (i32.mul (local.get $x) (i32.const 31)) (local.get $b)))
        (local.set $b (i32.sub (local.get $b) (i32.const 1)))
        (br $burn)))
    (i32.store (i32.const 520) (local.get $x))))`);
}

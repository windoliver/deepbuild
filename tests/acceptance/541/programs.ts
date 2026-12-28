import { assemble, regionAt, type Program, type Region } from './helpers.ts';

export type Writes = [string, 'i32', number][];
export const writesOf = (writes: Writes): Record<string, { type: string; count: number }> => Object.fromEntries(writes.map(([n, type, count]) => [n, { type, count }]));

const WRITES_AT = 16384;
const head = `
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (func (export "init") (param $seed i64))`;

const ENTRY_AT = 16;
const echoFirstEntry = (slot: number, count: number, first: number): string => `
    (i32.store (i32.const ${count}) (i32.load (i32.const ${slot})))
    (i32.store (i32.const ${first}) (i32.load (i32.const ${slot + ENTRY_AT})))
    (i32.store (i32.const ${first + 4}) (i32.load (i32.const ${slot + ENTRY_AT + 4})))
    (i32.store (i32.const ${first + 8}) (i32.load (i32.const ${slot + ENTRY_AT + 8})))
    (i32.store (i32.const ${first + 12}) (i32.load (i32.const ${slot + ENTRY_AT + 12})))`;

export const MODE_WRITES: Writes = [['mode', 'i32', 1], ['count', 'i32', 1], ['first', 'i32', 4]];
export const MODE_FLIPS_AT = 150;
export function modeProgram(): Program {
  const mode = WRITES_AT;
  const count = WRITES_AT + 8;
  const first = WRITES_AT + 16;
  return assemble('mode', `
(module${head}
  (func (export "step") (param $k i64)
    (i32.store (i32.const ${mode}) (i64.ge_s (local.get $k) (i64.const ${MODE_FLIPS_AT})))${echoFirstEntry(0, count, first)}))`);
}

export const ACTIONS = 2;
export const SLOTS = 4;
export const BINDER_WRITES: Writes = [['bindings', 'i32', ACTIONS * SLOTS], ['request', 'i32', 1], ['count', 'i32', 1], ['first', 'i32', 4], ['presses', 'i32', 1]];
export const BINDER_PROFILE = { arrays: { bindings: { type: 'i32', count: ACTIONS * SLOTS } }, request: 'request' };
export const BINDER_READS = ['moves', 'bind_jump', 'bind_fire'];

export function stubProgram(): Program {
  return assemble('stub', `
(module${head}
  (func (export "step") (param $k i64)))`);
}

const NUMBER_AT = 16;
export function binderProgram(map: Region[]): Program {
  const read = (name: string): number => regionAt(map, 'reads', name);
  const write = (name: string): number => WRITES_AT + regionAt(map, 'writes', name);
  const moves = read('moves');
  const jump = read('bind_jump');
  const fire = read('bind_fire');
  const profile = read('profile');
  const bindings = write('bindings');
  const request = write('request');
  const presses = write('presses');
  const bound = (slot: number, action: number): string => `
    (if (i32.load (i32.const ${slot})) (then
      (i32.store (i32.const ${bindings + 4 * SLOTS * action}) (i32.trunc_f64_s (f64.load (i32.const ${slot + NUMBER_AT}))))
      (i32.store (i32.const ${request}) (i32.const 1))))`;
  return assemble(`binder_${moves}_${jump}_${fire}_${profile}_${bindings}_${request}_${presses}`, `
(module${head}
  (func (export "step") (param $k i64) (local $i i32)
    (if (i32.and (i64.eqz (local.get $k)) (i32.eq (i32.load (i32.const ${profile})) (i32.const 1))) (then
      (loop $each
        (i32.store (i32.add (i32.const ${bindings}) (i32.shl (local.get $i) (i32.const 2)))
          (i32.load (i32.add (i32.const ${profile + 4}) (i32.shl (local.get $i) (i32.const 2)))))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br_if $each (i32.lt_u (local.get $i) (i32.const ${ACTIONS * SLOTS}))))))
    (i32.store (i32.const ${request}) (i32.const 0))${bound(jump, 0)}${bound(fire, 1)}${echoFirstEntry(moves, write('count'), write('first'))}
    (i32.store (i32.const ${presses}) (i32.add (i32.load (i32.const ${presses})) (i32.load (i32.const ${moves}))))))`);
}

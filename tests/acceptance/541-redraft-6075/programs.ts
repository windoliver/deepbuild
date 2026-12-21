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

export const SLOTS = 4;
export const binderWrites = (actions: number): Writes => [['bindings', 'i32', actions * SLOTS], ['request', 'i32', 1], ['count', 'i32', 1], ['first', 'i32', 4], ['presses', 'i32', 1]];
export const binderProfile = (actions: number): { arrays: { bindings: { type: string; count: number } }; request: string } => ({ arrays: { bindings: { type: 'i32', count: actions * SLOTS } }, request: 'request' });

export function stubProgram(): Program {
  return assemble('stub', `
(module${head}
  (func (export "step") (param $k i64)))`);
}

const NUMBER_AT = 16;
export function binderProgram(map: Region[], slots: number, settings: { control: string; action: number }[]): Program {
  const read = (name: string): number => regionAt(map, 'reads', name);
  const write = (name: string): number => WRITES_AT + regionAt(map, 'writes', name);
  const moves = read('moves');
  const profile = read('profile');
  const bindings = write('bindings');
  const request = write('request');
  const presses = write('presses');
  const bound = ({ control, action }: { control: string; action: number }): string => {
    const slot = read(control);
    return `
    (if (i32.load (i32.const ${slot})) (then
      (i32.store (i32.const ${bindings + 4 * SLOTS * action}) (i32.trunc_f64_s (f64.load (i32.const ${slot + NUMBER_AT}))))
      (i32.store (i32.const ${request}) (i32.const 1))))`;
  };
  const tag = settings.map((s) => `${read(s.control)}a${s.action}`).join('_');
  return assemble(`binder_${moves}_${profile}_${bindings}_${request}_${presses}_${tag}`, `
(module${head}
  (func (export "step") (param $k i64) (local $i i32)
    (if (i32.and (i64.eqz (local.get $k)) (i32.eq (i32.load (i32.const ${profile})) (i32.const 1))) (then
      (loop $each
        (i32.store (i32.add (i32.const ${bindings}) (i32.shl (local.get $i) (i32.const 2)))
          (i32.load (i32.add (i32.const ${profile + 4}) (i32.shl (local.get $i) (i32.const 2)))))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br_if $each (i32.lt_u (local.get $i) (i32.const ${slots}))))))
    (i32.store (i32.const ${request}) (i32.const 0))${settings.map(bound).join('')}${echoFirstEntry(moves, write('count'), write('first'))}
    (i32.store (i32.const ${presses}) (i32.add (i32.load (i32.const ${presses})) (i32.load (i32.const ${moves}))))))`);
}

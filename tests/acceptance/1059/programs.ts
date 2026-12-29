import { assemble, type Program } from '../544/helpers.ts';

export type { Program };
export type Steps = readonly (readonly [number, number])[];

const WRITES_AT = 4096;
const EMITS_AT = 8192;

const piecewise = (local: string, type: 'i32' | 'f64', first: number, from: Steps): string =>
  [`(local.set ${local} (${type}.const ${first}))`, ...from.map(([k, v]) => `(if (i64.ge_s (local.get $k) (i64.const ${k})) (then (local.set ${local} (${type}.const ${v}))))`)].join('\n    ');

export interface Brain { name: string; state: number; states: Steps; speed: number; speeds: Steps; occurs: readonly number[] }

export function brainProgram(b: Brain): Program {
  const fires = b.occurs.map((k) => `(if (i64.eq (local.get $k) (i64.const ${k})) (then (local.set $n (i32.const 1))))`).join('\n    ');
  return assemble(b.name, `
(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "emits_at") i32 (i32.const ${EMITS_AT}))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64) (local $s i32) (local $v f64) (local $n i32)
    ${piecewise('$s', 'i32', b.state, b.states)}
    ${piecewise('$v', 'f64', b.speed, b.speeds)}
    ${fires}
    (f64.store (i32.const ${WRITES_AT}) (local.get $v))
    (i32.store (i32.const ${WRITES_AT + 8}) (local.get $s))
    (i32.store (i32.const ${EMITS_AT}) (local.get $n))
    (i32.store (i32.const ${EMITS_AT + 4}) (i32.wrap_i64 (local.get $k)))
    (i32.store (i32.const ${EMITS_AT + 8}) (i32.const 0))))`);
}

export const ATTACK_STEP = 400;
export const firstFixture = (): Program => brainProgram({ name: 'first', state: 1, states: [[300, 2], [306, 0]], speed: 2.1, speeds: [], occurs: [ATTACK_STEP] });
export const singleChange = (): Program => brainProgram({ name: 'single', state: 1, states: [[300, 2]], speed: 2.1, speeds: [], occurs: [ATTACK_STEP] });
export const stillLean = (): Program => brainProgram({ name: 'lean', state: 0, states: [], speed: 0, speeds: [], occurs: [ATTACK_STEP] });
export const tour = (): Program => brainProgram({ name: 'tour', state: 0, states: [[120, 1], [360, 2], [480, 0]], speed: 1.4, speeds: [[240, 2.8]], occurs: [540] });

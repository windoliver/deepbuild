import { assemble, type Program } from '../../533/helpers.ts';

export const READS_AT = 0;
export const WRITES_AT = 4096;
export const SERVICES_AT = 8192;
export const REQUEST_BYTES = 72;
export const MAX_PER_STEP = 1;
const align8 = (n: number): number => Math.ceil(n / 8) * 8;
export const RESULT_COUNT_AT = align8(SERVICES_AT + 8 + REQUEST_BYTES * MAX_PER_STEP);
export const RESULTS_AT = RESULT_COUNT_AT + 8;

export interface Imported { module: string; name: string; params: string; result?: string; call: string }
export const NET_FETCH: Imported = { module: 'net', name: 'fetch', params: 'i32 i32', result: 'i32', call: `(drop (call $imported (i32.const ${SERVICES_AT + 16}) (i32.const ${REQUEST_BYTES})))` };
export const GEN_ASK_QUERY: Imported = { module: 'gen.ask@1', name: 'query', params: 'i32 i32', call: `(call $imported (i32.const ${SERVICES_AT + 8}) (i32.const ${RESULTS_AT}))` };

export function asker(imported?: Imported): Program {
  const importLine = imported ? `(import "${imported.module}" "${imported.name}" (func $imported (param ${imported.params})${imported.result ? ` (result ${imported.result})` : ''}))` : '';
  return assemble(`asker${imported ? `_${imported.module}_${imported.name}`.replace(/[^a-z0-9_]/gi, '_') : ''}`, `
(module
  ${importLine}
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const ${READS_AT}))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "services_at") i32 (i32.const ${SERVICES_AT}))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)
    (if (i32.gt_u (i32.load (i32.const ${RESULT_COUNT_AT})) (i32.const 0))
      (then (i32.store (i32.const ${WRITES_AT}) (i32.load (i32.const ${RESULTS_AT})))))
    (if (i64.eqz (local.get $k))
      (then
        (i32.store (i32.const ${SERVICES_AT}) (i32.const 1))
        (i32.store (i32.const ${SERVICES_AT + 8}) (i32.const 0))
        (i32.store (i32.const ${SERVICES_AT + 12}) (i32.const 0))
        (f64.store (i32.const ${SERVICES_AT + 16}) (f64.const 1))
        (f64.store (i32.const ${SERVICES_AT + 24}) (f64.const 18))
        ${imported ? imported.call : ''})
      (else (i32.store (i32.const ${SERVICES_AT}) (i32.const 0))))))`);
}

export const PLAIN_WRITES = { n: { type: 'i32' }, level: { type: 'f64' }, mix: { type: 'i32' } } as const;
const STATE_AT = 2048;
export const plain = (): Program => assemble('plain', `
(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const ${READS_AT}))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (func (export "init") (param $seed i64)
    (i64.store (i32.const ${STATE_AT}) (local.get $seed)))
  (func (export "step") (param $k i64) (local $x i64) (local $i i32)
    (local.set $x (i64.load (i32.const ${STATE_AT})))
    (block $done (loop $mix
      (br_if $done (i32.ge_u (local.get $i) (i32.const 2000)))
      (local.set $x (i64.xor (local.get $x) (i64.shl (local.get $x) (i64.const 13))))
      (local.set $x (i64.xor (local.get $x) (i64.shr_u (local.get $x) (i64.const 7))))
      (local.set $x (i64.xor (local.get $x) (i64.shl (local.get $x) (i64.const 17))))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $mix)))
    (i64.store (i32.const ${STATE_AT}) (local.get $x))
    (i32.store (i32.const ${WRITES_AT}) (i32.wrap_i64 (local.get $k)))
    (f64.store (i32.const ${WRITES_AT + 8})
      (f64.add
        (f64.mul (f64.load (i32.const ${WRITES_AT + 8})) (f64.const 0.5))
        (f64.mul (f64.convert_i32_u (i32.load (i32.const ${READS_AT}))) (f64.load (i32.const ${READS_AT + 8})))))
    (i32.store (i32.const ${WRITES_AT + 16}) (i32.wrap_i64 (local.get $x)))))`);

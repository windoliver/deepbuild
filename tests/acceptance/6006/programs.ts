import { assemble, type Program } from '../213/helpers.ts';
import { RESULT_BYTES, requestAt, requestBytes, resultAt, resultCountAt, type Request } from './helpers.ts';

export const S = 65_536;
const W = 4096;
const TABLE = 32_768;
const PAGE = 65_536;

const head = (pages: number): string => `
  (memory (export "memory") ${pages} ${pages})
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${W}))
  (global (export "services_at") i32 (i32.const ${S}))
  (func (export "init") (param $seed i64))`;
const data = (b: Buffer): string => Array.from(b, (x) => `\\${x.toString(16).padStart(2, '0')}`).join('');
const pagesFor = (end: number): number => Math.ceil(end / PAGE);
const regionEnd = (m: number): number => resultAt(S, m, m);
const requestsAt = (m: number): number => pagesFor(regionEnd(m)) * PAGE;

function asking(batches: Request[][], at: number): string {
  let offset = 0;
  const lines = batches.map((batch, j) => {
    const line = batch.length === 0
      ? `(if (i64.eq (local.get $k) (i64.const ${j})) (then (i32.store (i32.const ${S}) (i32.const 0))))`
      : `(if (i64.eq (local.get $k) (i64.const ${j})) (then (memory.copy (i32.const ${requestAt(S, 0)}) (i32.const ${at + offset}) (i32.const ${batch.length * 64})) (i32.store (i32.const ${S}) (i32.const ${batch.length}))))`;
    offset += batch.length * 64;
    return line;
  });
  return `(i32.store (i32.const ${S}) (i32.const 0))
    ${lines.join('\n    ')}`;
}
const batchData = (batches: Request[][]): Buffer => Buffer.concat(batches.flat().map(requestBytes));

export function asker(name: string, batches: Request[][], m: number): Program {
  const at = requestsAt(m);
  const bytes = batchData(batches);
  return assemble(name, `
(module${head(pagesFor(at + Math.max(bytes.length, 1)))}
  ${bytes.length ? `(data (i32.const ${at}) "${data(bytes)}")` : ''}
  (func (export "step") (param $k i64)
    (i32.store (i32.const ${W}) (i32.wrap_i64 (local.get $k)))
    ${asking(batches, at)}))`);
}
export const ASKER_WRITES = { n: { type: 'i32' } } as const;

export function hasher(name: string, batches: Request[][], m: number): Program {
  const at = requestsAt(m);
  const bytes = batchData(batches);
  const bases: number[] = [];
  let sum = 0;
  for (const b of batches) { bases.push(sum); sum += b.length; }
  const table = Buffer.alloc(4 * bases.length);
  bases.forEach((v, i) => table.writeUInt32LE(v, 4 * i));
  return assemble(name, `
(module${head(pagesFor(at + bytes.length))}
  (data (i32.const ${at}) "${data(bytes)}")
  (data (i32.const ${TABLE}) "${data(table)}")
  (func (export "step") (param $k i64) (local $i i32) (local $n i32) (local $p i32) (local $end i32) (local $h i64) (local $slot i32)
    (if (i32.and (i64.ge_u (local.get $k) (i64.const 1)) (i64.le_u (local.get $k) (i64.const ${batches.length})))
      (then
        (local.set $n (i32.load (i32.const ${resultCountAt(S, m)})))
        (block $done (loop $each
          (br_if $done (i32.ge_u (local.get $i) (local.get $n)))
          (local.set $p (i32.add (i32.const ${resultAt(S, m, 0)}) (i32.mul (local.get $i) (i32.const ${RESULT_BYTES}))))
          (local.set $end (i32.add (local.get $p) (i32.const ${RESULT_BYTES})))
          (local.set $h (i64.const 0xcbf29ce484222325))
          (block $words (loop $word
            (br_if $words (i32.ge_u (local.get $p) (local.get $end)))
            (local.set $h (i64.mul (i64.xor (local.get $h) (i64.load (local.get $p))) (i64.const 0x100000001b3)))
            (local.set $p (i32.add (local.get $p) (i32.const 8)))
            (br $word)))
          (local.set $slot (i32.add (i32.load (i32.add (i32.const ${TABLE}) (i32.shl (i32.wrap_i64 (i64.sub (local.get $k) (i64.const 1))) (i32.const 2)))) (local.get $i)))
          (i64.store (i32.add (i32.const ${W}) (i32.shl (local.get $slot) (i32.const 3))) (local.get $h))
          (local.set $i (i32.add (local.get $i) (i32.const 1)))
          (br $each)))))
    ${asking(batches, at)}))`);
}
export const hasherWrites = (requests: number): Record<string, { type: 'i32'; count: number }> => ({ sums: { type: 'i32', count: 2 * requests } });

export function walker(sun: number): Program {
  const r = requestAt(S, 0);
  const a = resultAt(S, 1, 0);
  return assemble(`walker_${sun}`, `
(module${head(pagesFor(regionEnd(1)))}
  (func (export "step") (param $k i64) (local $x f64)
    (local.set $x (f64.add (f64.const 1.5) (f64.div (f64.convert_i64_s (local.get $k)) (f64.const 60))))
    (f64.store (i32.const ${W}) (local.get $x))
    (if (i32.ge_u (i32.load (i32.const ${resultCountAt(S, 1)})) (i32.const 1))
      (then
        (i32.store (i32.const ${W + 24}) (i32.add (i32.load (i32.const ${a})) (i32.const 1)))
        (i32.store (i32.const ${W + 32}) (i32.load (i32.const ${a + 4})))
        (if (i32.and (i32.eq (i32.load (i32.const ${a})) (i32.const 1)) (i32.eqz (i32.load (i32.const ${W + 8}))))
          (then
            (i32.store (i32.const ${W + 8}) (i32.const 1))
            (i32.store (i32.const ${W + 16}) (i32.wrap_i64 (i64.sub (local.get $k) (i64.const 1)))))))
      (else (i32.store (i32.const ${W + 24}) (i32.const 0))))
    (i32.store (i32.const ${S}) (i32.const 1))
    (i32.store (i32.const ${r}) (i32.const 0))
    (i32.store (i32.const ${r + 4}) (i32.const ${sun}))
    (i32.store (i32.const ${r + 8}) (i32.const 0))
    (f64.store (i32.const ${r + 16}) (local.get $x))
    (f64.store (i32.const ${r + 24}) (f64.const 0))
    (f64.store (i32.const ${r + 32}) (f64.const 0.5))))`);
}
export const WALKER_WRITES = { x: { type: 'f64' }, fallen: { type: 'i32' }, fell_from: { type: 'i32' }, answer: { type: 'i32' }, by: { type: 'i32' } } as const;

export function mover(sun: number, cube: number, moveAt: number): Program {
  const bytes = requestBytes({ kind: 'footprint', light: sun, caster: cube, receiver: { point: [0, 0, 0], normal: [0, 1, 0] } });
  const at = requestsAt(1);
  return assemble(`mover_${sun}_${cube}_${moveAt}`, `
(module${head(pagesFor(at + bytes.length))}
  (data (i32.const ${at}) "${data(bytes)}")
  (func (export "step") (param $k i64)
    (f64.store (i32.const ${W}) (select (f64.const 1) (f64.const 0.5) (i64.ge_u (local.get $k) (i64.const ${moveAt}))))
    (memory.copy (i32.const ${requestAt(S, 0)}) (i32.const ${at}) (i32.const ${bytes.length}))
    (i32.store (i32.const ${S}) (i32.const 1))))`);
}
export const MOVER_WRITES = { x: { type: 'f64' } } as const;

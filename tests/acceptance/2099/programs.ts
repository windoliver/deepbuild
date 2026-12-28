import { assemble, entryAt, type Layout, type Program } from './helpers.ts';

export const FIXTURE_HZ = 20;
export const CELLS = 256;
export const TEMPLATE = 'card';
export const FIXTURE_WRITES = {
  pos: { type: 'f64' as const, interpolate: 'linear' as const },
  found: { type: 'i32' as const }, seen: { type: 'i32' as const }, paged: { type: 'i32' as const },
  mirrored: { type: 'i32' as const }, request: { type: 'i32' as const },
};
export const CROWD_WRITES = { cells: { type: 'i32' as const, count: CELLS } };
export const fixtureFields = (fallback: string): Record<string, unknown> => ({
  pages: { max: 64, slots: 4, moves: 2, lead: 4, init: 'zero', written_max: 16, web_max: 16 },
  services: { 'gen.ask@1': { max_per_step: 1 } },
  live: { [TEMPLATE]: { template: 'a playing card numbered {n}', slots: { n: { min: 0, max: 1_000_000 } }, size: [64, 64], per_minute: 65_535, fallback } },
  mirrors: [{ array: 'crowd.cells', at: 'cells_at' }],
});

export const queuesMove = (k: number): boolean => k % 7 === 3;
export const midSearch = (k: number): boolean => k % 50 >= 11 && k % 50 <= 18;
export const asksService = (k: number): boolean => k % 5 === 0;

export const layoutProbe = (): Program => assemble('layout_probe', `
(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 32768))
  (func $init (export "init") (param $seed i64))
  (func $step (export "step") (param $k i64)))`);

const SV = 24_576;
const SV_RESULTS = SV + 80;
const PG = 65_536;
const SLOT_TABLE = PG + 16;
const SEARCH = 8192;
const SEEN = 8200;
export const fixture = (l: Layout): Program => {
  const save = entryAt(l, 'reads', 'save');
  const w = (n: string): number => 4096 + entryAt(l, 'writes', n);
  return assemble(`fixture_${save}_${w('pos')}_${w('request')}`, `
(module
  (memory (export "memory") 6 6)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 4096))
  (global (export "cells_at") i32 (i32.const 16384))
  (global (export "services_at") i32 (i32.const ${SV}))
  (global (export "pages_at") i32 (i32.const ${PG}))
  (func $init (export "init") (param $seed i64)
    (i32.store (i32.const ${PG}) (i32.const -1))
    (i32.store (i32.const ${PG + 8}) (i32.const -1)))
  (func $answer
    (if (i32.gt_u (i32.load (i32.const ${SV_RESULTS})) (i32.const 0))
      (then (i32.store (i32.const ${SEEN}) (i32.add (i32.load (i32.const ${SEEN})) (i32.load (i32.const ${SV_RESULTS + 8})))))))
  (func $ask (param $k i64)
    (if (i64.eqz (i64.rem_u (local.get $k) (i64.const 5)))
      (then
        (i32.store (i32.const ${SV}) (i32.const 1))
        (i32.store (i32.const ${SV + 8}) (i32.const 0))
        (i32.store (i32.const ${SV + 12}) (i32.const 0))
        (f64.store (i32.const ${SV + 16}) (f64.convert_i64_u (local.get $k))))
      (else (i32.store (i32.const ${SV}) (i32.const 0)))))
  (func $search (param $k i64) (local $i i32)
    (if (i64.eq (i64.rem_u (local.get $k) (i64.const 50)) (i64.const 10))
      (then (i32.store (i32.const ${SEARCH}) (i32.const 1)) (i32.store (i32.const ${SEARCH + 4}) (i32.wrap_i64 (local.get $k)))))
    (if (i32.ne (i32.load (i32.const ${SEARCH})) (i32.const 0))
      (then
        (loop $iter
          (i32.store (i32.const ${SEARCH + 4}) (i32.add (i32.mul (i32.load (i32.const ${SEARCH + 4})) (i32.const 31)) (i32.load (i32.const ${SEARCH}))))
          (i32.store (i32.const ${SEARCH}) (i32.add (i32.load (i32.const ${SEARCH})) (i32.const 1)))
          (local.set $i (i32.add (local.get $i) (i32.const 1)))
          (br_if $iter (i32.lt_u (local.get $i) (i32.const 2000))))
        (if (i32.gt_u (i32.load (i32.const ${SEARCH})) (i32.const 20000))
          (then (i32.store (i32.const ${w('found')}) (i32.load (i32.const ${SEARCH + 4}))) (i32.store (i32.const ${SEARCH}) (i32.const 0)))))))
  (func $page (param $k i64) (local $s i32)
    (if (i64.eq (i64.rem_u (local.get $k) (i64.const 7)) (i64.const 3))
      (then
        (i32.store (i32.const ${PG}) (i32.wrap_i64 (i64.rem_u (i64.div_u (local.get $k) (i64.const 7)) (i64.const 64))))
        (i32.store (i32.const ${PG + 4}) (i32.wrap_i64 (i64.rem_u (i64.div_u (local.get $k) (i64.const 7)) (i64.const 4)))))
      (else (i32.store (i32.const ${PG}) (i32.const -1))))
    (i32.store (i32.const ${PG + 8}) (i32.const -1))
    (local.set $s (i32.wrap_i64 (i64.rem_u (local.get $k) (i64.const 4))))
    (i32.store8
      (i32.add (i32.const ${PG + 65_536}) (i32.add (i32.shl (local.get $s) (i32.const 16)) (i32.wrap_i64 (i64.rem_u (i64.mul (local.get $k) (i64.const 13)) (i64.const 65000)))))
      (i32.wrap_i64 (local.get $k)))
    (i32.store (i32.const ${w('paged')}) (i32.load (i32.const ${SLOT_TABLE}))))
  (func $mirror (local $i i32) (local $sum i32)
    (loop $cell
      (local.set $sum (i32.add (local.get $sum)
        (i32.mul (i32.add (local.get $i) (i32.const 1)) (i32.load (i32.add (i32.const 16384) (i32.shl (local.get $i) (i32.const 2)))))))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br_if $cell (i32.lt_u (local.get $i) (i32.const ${CELLS}))))
    (i32.store (i32.const ${w('mirrored')}) (local.get $sum)))
  (func $step (export "step") (param $k i64)
    (call $answer)
    (call $ask (local.get $k))
    (call $search (local.get $k))
    (call $page (local.get $k))
    (call $mirror)
    (i32.store (i32.const ${w('seen')}) (i32.load (i32.const ${SEEN})))
    (f64.store (i32.const ${w('pos')}) (f64.add (f64.const 1) (f64.div (f64.convert_i64_u (local.get $k)) (f64.const 4))))
    (i32.store (i32.const ${w('request')}) (i32.ne (i32.load (i32.const ${save})) (i32.const 0)))))`);
};

export const crowd = (l: Layout): Program => {
  const cells = 4096 + entryAt(l, 'writes', 'cells');
  return assemble(`crowd_${cells}`, `
(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 4096))
  (func $init (export "init") (param $seed i64))
  (func $add (param $at i32) (param $n i32)
    (i32.store (local.get $at) (i32.add (i32.load (local.get $at)) (local.get $n))))
  (func $step (export "step") (param $k i64)
    (call $add (i32.add (i32.const 8192) (i32.shl (i32.wrap_i64 (i64.rem_u (i64.mul (local.get $k) (i64.const 37)) (i64.const ${CELLS}))) (i32.const 2))) (i32.const 1))
    (call $add (i32.add (i32.const 8192) (i32.shl (i32.wrap_i64 (i64.rem_u (i64.mul (local.get $k) (i64.const 101)) (i64.const ${CELLS}))) (i32.const 2))) (i32.const 3))
    (memory.copy (i32.const ${cells}) (i32.const 8192) (i32.const ${4 * CELLS}))))`);
};

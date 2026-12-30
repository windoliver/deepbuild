import { assemble, markBox, sceneDoc, type JsonObject, type Program } from '../213/helpers.ts';

export const SORTER = 'sorter';
export const TALLY = 'a_tally';
export const ROWS = 10_000;
export const STEP_RATE = 120;
export const CLASS = 'data_view';
const SEED = 0x5876;
const ROW_BYTES = 16;
const BYTES = ROWS * ROW_BYTES;
const W = 4096;
const A = 65_536;
const B = A + BYTES;
const PAGES = Math.ceil((B + BYTES) / 65_536);

const head = (pages: number): string => `
  (memory (export "memory") ${pages} ${pages})
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${W}))
  (func (export "init") (param $seed i64))`;

const copyRow = (from: string): string => `
                (i64.store (i32.add (local.get $dst) (local.get $o)) (i64.load (i32.add (local.get $src) (local.get ${from}))))
                (i64.store offset=8 (i32.add (local.get $dst) (local.get $o)) (i64.load offset=8 (i32.add (local.get $src) (local.get ${from}))))`;

const tail = (name: string, at: string, end: string): string => `
        (block $${name}_done
          (loop $${name}
            (br_if $${name}_done (i32.ge_u (local.get ${at}) (local.get ${end})))${copyRow(at)}
            (local.set ${at} (i32.add (local.get ${at}) (i32.const ${ROW_BYTES})))
            (local.set $o (i32.add (local.get $o) (i32.const ${ROW_BYTES})))
            (br $${name})))`;

const capped = (base: string): string =>
  `(select (i32.add (local.get ${base}) (local.get $w)) (i32.const ${BYTES}) (i32.lt_u (i32.add (local.get ${base}) (local.get $w)) (i32.const ${BYTES})))`;

export const sorter = (): Program => assemble('sorter', `
(module${head(PAGES)}
  (func (export "step") (param $k i64)
    (local $x i32) (local $n i32) (local $p i32) (local $w i32) (local $src i32) (local $dst i32) (local $t i32)
    (local $lo i32) (local $mid i32) (local $hi i32) (local $i i32) (local $j i32) (local $o i32)
    (local $a i64) (local $b i64) (local $bad i32)
    (local.set $x (i32.const ${SEED}))
    (local.set $p (i32.const ${A}))
    (loop $gen
      (local.set $x (i32.xor (local.get $x) (i32.shl (local.get $x) (i32.const 13))))
      (local.set $x (i32.xor (local.get $x) (i32.shr_u (local.get $x) (i32.const 17))))
      (local.set $x (i32.xor (local.get $x) (i32.shl (local.get $x) (i32.const 5))))
      (i64.store (local.get $p) (i64.or (i64.shl (i64.extend_i32_u (i32.shr_u (local.get $x) (i32.const 1))) (i64.const 32)) (i64.extend_i32_u (local.get $n))))
      (i64.store offset=8 (local.get $p) (i64.extend_i32_u (local.get $x)))
      (local.set $p (i32.add (local.get $p) (i32.const ${ROW_BYTES})))
      (local.set $n (i32.add (local.get $n) (i32.const 1)))
      (br_if $gen (i32.lt_u (local.get $n) (i32.const ${ROWS}))))
    (local.set $w (i32.const ${ROW_BYTES}))
    (local.set $src (i32.const ${A}))
    (local.set $dst (i32.const ${B}))
    (loop $pass
      (local.set $lo (i32.const 0))
      (loop $run
        (local.set $mid ${capped('$lo')})
        (local.set $hi ${capped('$mid')})
        (local.set $i (local.get $lo))
        (local.set $j (local.get $mid))
        (local.set $o (local.get $lo))
        (block $merged
          (loop $merge
            (br_if $merged (i32.ge_u (local.get $i) (local.get $mid)))
            (br_if $merged (i32.ge_u (local.get $j) (local.get $hi)))
            (local.set $a (i64.load (i32.add (local.get $src) (local.get $i))))
            (local.set $b (i64.load (i32.add (local.get $src) (local.get $j))))
            (if (i64.le_s (local.get $a) (local.get $b))
              (then${copyRow('$i')}
                (local.set $i (i32.add (local.get $i) (i32.const ${ROW_BYTES}))))
              (else${copyRow('$j')}
                (local.set $j (i32.add (local.get $j) (i32.const ${ROW_BYTES})))))
            (local.set $o (i32.add (local.get $o) (i32.const ${ROW_BYTES})))
            (br $merge)))${tail('left', '$i', '$mid')}${tail('right', '$j', '$hi')}
        (local.set $lo (local.get $hi))
        (br_if $run (i32.lt_u (local.get $lo) (i32.const ${BYTES}))))
      (local.set $t (local.get $src))
      (local.set $src (local.get $dst))
      (local.set $dst (local.get $t))
      (local.set $w (i32.shl (local.get $w) (i32.const 1)))
      (br_if $pass (i32.lt_u (local.get $w) (i32.const ${BYTES}))))
    (local.set $i (i32.const ${ROW_BYTES}))
    (loop $check
      (local.set $bad (i32.add (local.get $bad)
        (i64.gt_s (i64.load (i32.add (local.get $src) (i32.sub (local.get $i) (i32.const ${ROW_BYTES})))) (i64.load (i32.add (local.get $src) (local.get $i))))))
      (local.set $i (i32.add (local.get $i) (i32.const ${ROW_BYTES})))
      (br_if $check (i32.lt_u (local.get $i) (i32.const ${BYTES}))))
    (i32.store (i32.const ${W}) (i32.wrap_i64 (i64.shr_u (i64.load (local.get $src)) (i64.const 32))))
    (i32.store (i32.const ${W + 8}) (i32.wrap_i64 (i64.shr_u (i64.load (i32.add (local.get $src) (i32.const ${BYTES - ROW_BYTES}))) (i64.const 32))))
    (i32.store (i32.const ${W + 16}) (local.get $bad))))`);

export const tally = (): Program => assemble('tally', `
(module${head(1)}
  (func (export "step") (param $k i64)
    (i32.store (i32.const ${W}) (i32.wrap_i64 (local.get $k)))))`);

export function sortedKeyRange(): { lo: number; hi: number } {
  let x = SEED;
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  for (let n = 0; n < ROWS; n++) {
    x = (x ^ (x << 13)) >>> 0;
    x = (x ^ (x >>> 17)) >>> 0;
    x = (x ^ (x << 5)) >>> 0;
    const key = x >>> 1;
    lo = Math.min(lo, key);
    hi = Math.max(hi, key);
  }
  return { lo, hi };
}

export const sortGame = (evidence: string): JsonObject => sceneDoc(evidence, {
  title: 'Sort game',
  span: '4s',
  items: { floor: markBox([4, 0.2, 4]) },
  logic: {
    [TALLY]: { program: tally(), params: { step_rate: STEP_RATE, writes: { n: { type: 'i32' } } } },
    [SORTER]: {
      program: sorter(),
      params: { step_rate: STEP_RATE, budget: { fuel: 10_000_000 }, writes: { lo: { type: 'i32' }, hi: { type: 'i32' }, bad: { type: 'i32' } } },
    },
  },
  extra: { budget: { class: CLASS } },
});

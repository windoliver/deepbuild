import { STEP_60, assemble, type Emits, type Program } from './helpers.ts';

const READS_AT = 0;
const WRITES_AT = 4096;
const EMITS_AT = 8192;
const FIRST_ROW = EMITS_AT + 4;

const head = `
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const ${READS_AT}))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "emits_at") i32 (i32.const ${EMITS_AT}))
  (func $init (export "init") (param $seed i64))`;

const rowWithOffset = (at: number, a: string, offset: string, line: string): string => `
        (i32.store (i32.const ${at}) ${a})
        (i32.store (i32.const ${at + 4}) (i32.const 0))
        (i32.store (i32.const ${at + 8}) ${offset})
        (i32.store (i32.const ${at + 12}) (i32.const 0))
        (i32.store (i32.const ${at + 16}) ${line})`;

export const SIXTEENTH_AT_140 = 75_600_000;
export const NOTES = 128;
export const NOTE_EMITS: Emits = { note: { offset: true, fields: { line: 'i32' } } };
export const NOTE_EMITS_READ_AS_FIELDS: Emits = { note: { fields: { offset: 'i32', zero: 'i32', line: 'i32' } } };

export const sequencer = (): Program => assemble('sequencer', `
(module${head}
  (func $step (export "step") (param $k i64) (local $t i64) (local $n i64) (local $offset i64)
    (i32.store (i32.const ${EMITS_AT}) (i32.const 0))
    (local.set $t (i64.mul (local.get $k) (i64.const ${STEP_60})))
    (local.set $n (i64.div_u (i64.add (local.get $t) (i64.const ${SIXTEENTH_AT_140 - 1})) (i64.const ${SIXTEENTH_AT_140})))
    (local.set $offset (i64.sub (i64.mul (local.get $n) (i64.const ${SIXTEENTH_AT_140})) (local.get $t)))
    (if (i32.and (i64.lt_u (local.get $offset) (i64.const ${STEP_60})) (i64.lt_u (local.get $n) (i64.const ${NOTES})))
      (then${rowWithOffset(FIRST_ROW, '(i32.add (i32.wrap_i64 (local.get $n)) (i32.const 1))', '(i32.wrap_i64 (local.get $offset))', '(i32.wrap_i64 (local.get $n))')}
        (i32.store (i32.const ${EMITS_AT}) (i32.const 1))))))`);

export const LAST_FLICK_STEP = 30;
export const LATE_STEP = 60;
export const AFTER_STEP = 90;
export const late = (offset: number): Program => assemble(`late-${offset}`, `
(module${head}
  (func $step (export "step") (param $k i64)
    (i32.store (i32.const ${EMITS_AT}) (i32.const 0))
    (if (i64.eq (local.get $k) (i64.const ${LAST_FLICK_STEP}))
      (then${rowWithOffset(FIRST_ROW, '(i32.const 1)', `(i32.const ${STEP_60 - 1})`, `(i32.const ${LAST_FLICK_STEP})`)}
        (i32.store (i32.const ${EMITS_AT}) (i32.const 1))))
    (if (i64.eq (local.get $k) (i64.const ${LATE_STEP}))
      (then${rowWithOffset(FIRST_ROW, '(i32.const 2)', `(i32.const ${offset | 0})`, `(i32.const ${LATE_STEP})`)}
        (i32.store (i32.const ${EMITS_AT}) (i32.const 1))))
    (if (i64.eq (local.get $k) (i64.const ${AFTER_STEP}))
      (then${rowWithOffset(FIRST_ROW, '(i32.const 3)', '(i32.const 0)', `(i32.const ${AFTER_STEP})`)}
        (i32.store (i32.const ${EMITS_AT}) (i32.const 1))))))`);

export const CUE_STEP = 400;
export const CUE_EMITS: Emits = { cue: { fields: {} } };
export const cue = (): Program => assemble('cue', `
(module${head}
  (func $step (export "step") (param $k i64)
    (i32.store (i32.const ${EMITS_AT}) (i32.const 0))
    (if (i64.eq (local.get $k) (i64.const ${CUE_STEP}))
      (then
        (i32.store (i32.const ${FIRST_ROW}) (i32.const 1))
        (i32.store (i32.const ${FIRST_ROW + 4}) (i32.const 0))
        (i32.store (i32.const ${EMITS_AT}) (i32.const 1))))))`);

import { assemble } from '../939/wat.ts';
import { BONNET, CAR, LAB, RELAUNCH, SHELL, SPEED, crashItems, crashWorld, sceneOf, type Seat } from './fixtures.ts';
import type { JsonObject } from './helpers.ts';

export const READER = 'reader';
export const READING = `${LAB}.${CAR}#${BONNET}.dent`;
const ROWS = `${LAB}.occurrences`;
const LOGIC_HZ = 60;
export const LOGIC_STEPS = 330;
const RELAUNCHES = [120, 240];
const WRITES: JsonObject = { dent: { type: 'f64' }, hits: { type: 'i32' } };

const DENT_AT = 0;
const ROWS_AT = 8;
const FIRES_AT = 65536;
const WRITES_AT = 69632;
const HITS_KEPT_AT = 73728;
const HIT = 2;

const program = () => assemble('reader5993', `(module
  (memory (export "memory") 4 4)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "fires_at") i32 (i32.const ${FIRES_AT}))
  (func (export "init") (param i64))
  (func (export "step") (param $k i64) (local $j i32)
    (i32.store (i32.const ${FIRES_AT}) (i32.or ${RELAUNCHES.map((k) => `(i64.eq (local.get $k) (i64.const ${k}))`).join(' ')}))
    (f64.store (i32.const ${WRITES_AT}) (f64.load (i32.const ${DENT_AT})))
    (block $seen (loop $each
      (br_if $seen (i32.ge_u (local.get $j) (i32.load (i32.const ${ROWS_AT}))))
      (if (i32.eq (i32.load offset=${ROWS_AT + 12} (i32.shl (local.get $j) (i32.const 6))) (i32.const ${HIT}))
        (then (i32.store (i32.const ${HITS_KEPT_AT}) (i32.add (i32.load (i32.const ${HITS_KEPT_AT})) (i32.const 1)))))
      (local.set $j (i32.add (local.get $j) (i32.const 1)))
      (br $each)))
    (i32.store (i32.const ${WRITES_AT + 8}) (i32.load (i32.const ${HITS_KEPT_AT})))))`);

export function readerPlay(seat: Seat, reading = READING): JsonObject {
  const p = program();
  const plain = crashWorld({ speed: SPEED, dents: reading === READING });
  const inputs = { again: { kind: 'launch', targets: [CAR], on: { logic: READER }, ...RELAUNCH } };
  const world: JsonObject = {
    ...plain, inputs,
    outputs: {
      shell: { from: CAR, read: 'pose', to: `items/${SHELL}/at` },
      seen: reading === READING ? { from: `${CAR}#${BONNET}`, read: 'dent' } : { from: CAR, read: reading.split('.').at(-1)! },
    },
  };
  const document = sceneOf({
    title: 'A car hits a wall three times while its logic reads the dent', span: '6s', world,
    items: {
      ...crashItems(seat),
      [READER]: { kind: 'logic@1', params: { program: p.sha, step_rate: LOGIC_HZ, reads: [reading, ROWS], writes: WRITES, fires: { [LAB]: ['again'] } } },
    },
    extra: { seed: 5993, requires: { modules: { scene3d: '^1', logic: '^1', physics: '^1' } }, assets: { reader_program: { sha256: p.sha, license: { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #5993 acceptance tests.' } } } },
  });
  return { call: 'play', document, assets: { [p.sha]: p.b64 }, seed: 5993, span: { steps: LOGIC_STEPS }, values: [`${READER}.dent`, `${READER}.hits`] };
}

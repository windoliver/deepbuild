import { film, type Free, type Tiles } from '../2386/fixtures.ts';
import { assemble, type JsonObject, type Program, type Pt } from './helpers.ts';

export { rowsDoc, ROWS_PAGE } from '../2386/fixtures.ts';

export const HAND_CELL: Pt = [32, 48];
export const HAND_ROWS = 12;
export const PAGE: Pt = [400, 260];
export const handCentre = (k: number): Pt => [116 + 8 * k, 124];
export const handClick = (k: number): Pt => [104 + 8 * k, 124];
export const DEAD_CLICK: Pt = [192, 124];
export const PAST_HAND: Pt = [300, 124];
export const BACK_BOX = [80, 80, 300, 100] as const;
export const BACK_CELL: Pt = [BACK_BOX[2], BACK_BOX[3]];
export const BACK_CENTRE: Pt = [BACK_BOX[0] + BACK_BOX[2] / 2, BACK_BOX[1] + BACK_BOX[3] / 2];
export const PAIR_CELL: Pt = [32, 32];
export const PAIR_CLICK: Pt = [230, 230];

const handFree = (): Free[] => Array.from({ length: HAND_ROWS }, (_, k) => ({ x: handCentre(k)[0], y: handCentre(k)[1], tile: k % 2 }));
const handSet = (asset: string): Tiles => ({ id: 'hand', order: 'a2', atlas: { asset, cell: HAND_CELL }, grid: { shape: 'square', cell: HAND_CELL }, free: handFree() });
const backSet = (asset: string): Tiles => ({ id: 'back', order: 'a1', atlas: { asset, cell: BACK_CELL }, grid: { shape: 'square', cell: BACK_CELL }, free: [{ x: BACK_CENTRE[0], y: BACK_CENTRE[1], tile: 0 }] });

export const handDoc = (asset: string): JsonObject => film('hand', PAGE, [handSet(asset)], { hand_atlas: asset });
export const twoSetsDoc = (hand: string, back: string): JsonObject => film('two-sets', PAGE, [backSet(back), handSet(hand)], { hand_atlas: hand, back_atlas: back });

export function pairDoc(asset: string, exchanged: boolean): JsonObject {
  const [b, a]: Pt[] = exchanged ? [[224, 224], [216, 216]] : [[216, 216], [224, 224]];
  return film(exchanged ? 'pair-exchanged' : 'pair', PAGE.map((v) => v + 40) as Pt, [{
    id: 'pair', order: 'a2', atlas: { asset, cell: PAIR_CELL }, grid: { shape: 'square', cell: PAIR_CELL },
    free: [{ x: b![0], y: b![1], tile: 0 }, { x: a![0], y: a![1], tile: 1 }],
    columns: { name: { dtype: 'str', len: 2, data: ['b', 'a'] } }, params: { key: 'name' },
  }], { pair_atlas: asset });
}

const WRITES_AT = 4096;
const DEAD = 11;
const at = { alive: WRITES_AT, x: WRITES_AT + 48, y: WRITES_AT + 48 + 96 };
export const deadHandProgram = (): Program => assemble('dead-hand', `
(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64) (local $i i32)
    (loop $each
      (i32.store (i32.add (i32.const ${at.alive}) (i32.shl (local.get $i) (i32.const 2))) (i32.ne (local.get $i) (i32.const ${DEAD})))
      (f64.store (i32.add (i32.const ${at.x}) (i32.shl (local.get $i) (i32.const 3)))
        (f64.convert_i32_u (i32.add (i32.const 116) (i32.mul (i32.const 8) (local.get $i)))))
      (f64.store (i32.add (i32.const ${at.y}) (i32.shl (local.get $i) (i32.const 3))) (f64.const 124))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br_if $each (i32.lt_u (local.get $i) (i32.const ${HAND_ROWS}))))))`);

export function deadHandDoc(program: Program, asset: string): JsonObject {
  const doc = film('dead-hand', PAGE, [], { hand_atlas: asset, hand_program: program.sha });
  const items = doc['items'] as JsonObject;
  items['cards'] = {
    id: 'cards', kind: 'logic@1', name: 'Logic cards', order: 'a9',
    params: { program: program.sha, step_rate: 60, writes: { alive: { type: 'bool', count: HAND_ROWS }, x: { type: 'f64', count: HAND_ROWS }, y: { type: 'f64', count: HAND_ROWS } } },
  };
  items['hand'] = {
    id: 'hand', kind: 'marks@1', name: 'Set hand', order: 'a2',
    params: {
      mark: 'image', place: 'free', atlas: { asset, cell: HAND_CELL, padding: 1 }, grid: { shape: 'square', cell: HAND_CELL },
      alive: { array: 'cards.alive', as: 'bool' },
      columns: { x: { array: 'cards.x', as: 'f32' }, y: { array: 'cards.y', as: 'f32' }, tile: { const: 0 } },
    },
  };
  return doc;
}

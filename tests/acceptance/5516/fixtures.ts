import { assemble, type JsonObject, type Program } from './helpers.ts';
import type { Slot } from './web.ts';

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #5516 acceptance tests.' };
const PAGE: [number, number] = [480, 240];

export const JUMP = 0;
export const GUARD = 1;
export const WALK = 2;
export const LOST_AT = 30;
export const PRESSED_AT = 6;
export const BACK_AT = 60;
export const LAST_STEP = 90;
export const REPEAT_DELAY_STEPS = 9;
export const REPEAT_EVERY_STEPS = 6;
export const RATES = [30, 60, 120] as const;
export const FULL_TRIGGER = 32_767;
export const SOUTH = 0;
export const EAST = 1;
export const R2 = 7;

const LEVELS = 8;
const WRITES_AT = 16384;
const ENTRY_STRIDE = 24;
const FIRST_PAYLOAD = 16;

export function foldProgram(): Program {
  const at = (i: number): number => WRITES_AT + 4 * i;
  return assemble('fold_levels', `
(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64) (local $i i32) (local $n i32) (local $e i32) (local $tag i32) (local $idx i32)
    (local.set $n (i32.load (i32.const 0)))
    (block $done (loop $each
      (br_if $done (i32.ge_u (local.get $i) (local.get $n)))
      (local.set $e (i32.add (i32.const ${FIRST_PAYLOAD}) (i32.mul (local.get $i) (i32.const ${ENTRY_STRIDE}))))
      (local.set $tag (i32.load (local.get $e)))
      (local.set $idx (i32.load offset=4 (local.get $e)))
      (if (i32.and (i32.eqz (local.get $tag)) (i32.eqz (i32.load offset=8 (local.get $e))))
        (then (i32.store (i32.add (i32.const ${at(0)}) (i32.shl (local.get $idx) (i32.const 2))) (i32.const 1))))
      (if (i32.eq (local.get $tag) (i32.const 3))
        (then (i32.store (i32.add (i32.const ${at(0)}) (i32.shl (local.get $idx) (i32.const 2))) (i32.const 0))))
      (if (i32.eq (local.get $tag) (i32.const 1)) (then
        (i32.store (i32.add (i32.const ${at(3)}) (i32.shl (local.get $idx) (i32.const 3))) (i32.load offset=8 (local.get $e)))
        (i32.store (i32.add (i32.const ${at(4)}) (i32.shl (local.get $idx) (i32.const 3))) (i32.load offset=12 (local.get $e)))))
      (if (i32.eq (local.get $tag) (i32.const 5))
        (then (i32.store (i32.const ${at(7)}) (i32.load offset=8 (local.get $e)))))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $each)))))`);
}

const camera: JsonObject = { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [PAGE[0] / 2, PAGE[1] / 2, 0], view_width: PAGE[0] } };
const floor: JsonObject = { id: 'floor', kind: 'rect@1', name: 'Floor', role: 'part', order: 'a1', params: { box: [40, 160, 400, 40], paint: { fill: { role: 'muted' } } } };

export function heldPiece(program: Program): JsonObject {
  const rules: JsonObject = { id: 'rules', kind: 'logic@1', name: 'Rules', order: 'a9', params: { program: program.sha, step_rate: 60, reads: ['moves'], writes: { levels: { type: 'i32', count: LEVELS } } } };
  return {
    format: 1, id: 'held', profile: 'figure', title: '#5516 held', description: "The #5516 acceptance tests' document with held pad and key actions.", size: PAGE, seed: 5516, camera: 'cam',
    transport: { span: '12s', frame_rate: [60, 1] }, requires: { modules: { input: '^1', logic: '^1' } },
    items: Object.fromEntries([camera, floor, rules].map((i) => [String(i['id']), i])),
    assets: { [`${program.name}_program`]: { sha256: program.sha, license: LICENSE } },
    controls: {
      moves: {
        kind: 'actions', class: 'document', label: 'Moves', role: 'application',
        actions: {
          jump: { pad: ['south'], release: true, key_repeat: { delay: REPEAT_DELAY_STEPS / 60, rate: 60 / REPEAT_EVERY_STEPS } },
          guard: { pad: ['east'], release: true },
          walk: { keys: ['KeyW'], release: true },
        },
        contexts: { play: ['jump', 'guard', 'walk'] },
        sticks: { left: { dead_zone: 0.2 }, right: { dead_zone: 0.2 } },
        triggers: { l2: { dead_zone: 0.05 }, r2: { dead_zone: 0.05 } },
      },
    },
  };
}

export const PAD_0_ID = 'Fixture pad 5516 (STANDARD GAMEPAD Vendor: 5516 Product: 0001)';
export const PAD_1_ID = 'Fixture pad 5516 (STANDARD GAMEPAD Vendor: 5516 Product: 0002)';
export const PAD_2_ID = 'Fixture pad 5516 (STANDARD GAMEPAD Vendor: 5516 Product: 0003)';
export const REPLACEMENT_ID = 'Fixture pad 5516 (STANDARD GAMEPAD Vendor: 5516 Product: 0004)';

export const heldThenLost = (): Slot => [
  { step: 0, plug: PAD_0_ID },
  { step: PRESSED_AT, buttons: { [SOUTH]: 1, [R2]: 1 }, axes: { 0: 1 } },
  { step: LOST_AT, gone: true },
];
export const heldLostAndReplaced = (): Slot => [
  ...heldThenLost(),
  { step: BACK_AT, plug: REPLACEMENT_ID, buttons: { [SOUTH]: 1 }, axes: { 0: 1 } },
];

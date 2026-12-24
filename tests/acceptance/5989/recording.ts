import { assemble } from '../538/helpers.ts';
import { camera, markBox, sceneDoc, type JsonObject, type Program } from '../1834/helpers.ts';
import { SHOW_SKY } from '../428/helpers.ts';
import {
  AILERON, CLIFF, CRAFT, CRAFT_ANGLE, CRAFT_HALF, FLOOR, GLIDER, GLIDER_FIRES, GLIDER_THRUST, LEVEL_AT, PILOT, ROLL_AT, SKY, TAKEOFF_STEPS, TRIM, TURN_SECONDS,
  VISITOR, VISIT_SECONDS, WHEELS, WHEEL_RADIUS, gliderWorld, takeoffWorld, visitWorld, type V3,
} from './worlds.ts';

export const FPS = 15;
export const SIZE: [number, number] = [1280, 720];
const WRITES_AT = 4096;
const FIRES_AT = 4352;
const PUSH_SLOT = FIRES_AT;
const [LEFT_SLOT, RIGHT_SLOT, TRIM_SLOT] = [FIRES_AT + 52, FIRES_AT + 64, FIRES_AT + 76];

const fireAt = (slot: number, value: number): string => `(i32.store (i32.const ${slot}) (i32.const 1)) (f64.store (i32.const ${slot + 4}) (f64.const ${value}))`;
export function pilotProgram(): Program {
  return assemble('pilot_5989', `
(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "fires_at") i32 (i32.const ${FIRES_AT}))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)
    (i32.store (i32.const ${WRITES_AT}) (i32.wrap_i64 (local.get $k)))
    (i32.store (i32.const ${PUSH_SLOT}) (i32.const 0))
    (i32.store (i32.const ${LEFT_SLOT}) (i32.const 0))
    (i32.store (i32.const ${RIGHT_SLOT}) (i32.const 0))
    (i32.store (i32.const ${TRIM_SLOT}) (i32.const 0))
    (if (i64.eq (local.get $k) (i64.const 0)) (then
      (i32.store (i32.const ${PUSH_SLOT}) (i32.const 1))
      (f64.store (i32.const ${PUSH_SLOT + 20}) (f64.const ${GLIDER_THRUST}))))
    (if (i64.eq (local.get $k) (i64.const ${ROLL_AT})) (then ${fireAt(LEFT_SLOT, -AILERON)} ${fireAt(RIGHT_SLOT, AILERON)} ${fireAt(TRIM_SLOT, TRIM)}))
    (if (i64.eq (local.get $k) (i64.const ${LEVEL_AT})) (then ${fireAt(LEFT_SLOT, 0)} ${fireAt(RIGHT_SLOT, 0)}))))`);
}

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #5989 acceptance tests.' };
const REQUIRES: JsonObject = { modules: { scene3d: '^1', logic: '^1', physics: '^1' } };
export function pilotedScene(program: Program): JsonObject {
  return sceneDoc('A banked turn flown by a logic item', `${TURN_SECONDS}s`, {
    cam: camera([52, 10, -25], [42, 18, 105]),
    marker: markBox([0.2, 0.2, 0.2]),
    [PILOT]: { kind: 'logic@1', params: { program: program.sha, step_rate: 60, writes: { k: { type: 'i32' } }, fires: { [SKY]: GLIDER_FIRES } } },
  }, { seed: 5989, requires: REQUIRES, worlds: { [SKY]: gliderWorld(true) }, assets: { pilot_program: { sha256: program.sha, license: LICENSE } } });
}

const paint = (color: V3): JsonObject => ({ kind: 'material@1', params: { base_color: [...color, 1], roughness: 0.6 } });
const part = (size: V3, material: string, pos: V3 = [0, 0, 0], extra: JsonObject = {}): JsonObject =>
  ({ kind: 'mark.box@1', params: { size }, at: { pos }, material, ...extra });
const poseTo = (from: string, item: string): JsonObject => ({ from, read: 'pose', to: `items/${item}/at` });
const eye = (position: V3, target: V3, fov: number): JsonObject => ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov, near: 0.1, far: 1500 } });
const STAGE: Record<string, JsonObject> = {
  sky: SHOW_SKY,
  sun: { kind: 'light.sun@1', params: { illuminance: Math.PI, color: [1, 1, 1], shadow: true }, at: { rot: [-45, 30, 0] } },
  ground_paint: paint([0.3, 0.42, 0.28]), body_paint: paint([0.8, 0.2, 0.15]), wing_paint: paint([0.92, 0.92, 0.9]), dark_paint: paint([0.12, 0.12, 0.13]), stone_paint: paint([0.55, 0.52, 0.48]),
};
export interface Clip { name: string; doc: JsonObject; world: string; from: number; frames: number }
function clip(name: string, title: string, seconds: number, world: string, w: JsonObject, items: Record<string, JsonObject>, from: number, to: number): Clip {
  const doc = sceneDoc(title, `${seconds}s`, { ...STAGE, ...items }, { seed: 5989, size: SIZE, requires: { modules: { scene3d: '^1', physics: '^1' } }, worlds: { [world]: w } });
  return { name, doc, world, from: from * FPS, frames: (to - from) * FPS };
}
export function takeoffClip(): Clip {
  const wheels = Object.fromEntries(WHEELS.map((w) => [`wheel_${w}`, part([0.12, 2 * WHEEL_RADIUS, 2 * WHEEL_RADIUS], 'dark_paint')]));
  const stripes = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`stripe_${i}`, part([0.5, 0.02, 8], 'wing_paint', [0, 0.011, -580 + 20 * i])]));
  const outputs: JsonObject = { hull: poseTo(CRAFT, 'hull'), ...Object.fromEntries(WHEELS.map((w) => [`wheel_${w}`, poseTo(`${CRAFT}#${w}`, `wheel_${w}`)])) };
  return clip('takeoff', 'The takeoff', TAKEOFF_STEPS / 120, 'field', takeoffWorld(true, outputs), {
    cam: eye([14, 2.2, -350], [0, 2, -430], 32),
    ground: part([400, 1, 2000], 'ground_paint', [0, -0.52, 0]), strip: part([24, 1, 2000], 'stone_paint', [0, -0.5, 0]), ...stripes, ...wheels,
    hull: part([2 * CRAFT_HALF[0], 2 * CRAFT_HALF[1], 2 * CRAFT_HALF[2]], 'body_paint'),
    wing: part([9, 0.08, 1.33], 'wing_paint', [0, 0.15, 0], { parent: 'hull', at: { pos: [0, 0.15, 0], rot: [-CRAFT_ANGLE, 0, 0] } }),
  }, 20, 25);
}
export function turnClip(): Clip {
  const posts = Object.fromEntries(([[-20, 60], [20, 150], [70, 60], [90, 170], [130, 90]] as const).map(([x, z], i) => [`post_${i}`, part([3, 10, 3], 'stone_paint', [x, 5, z])]));
  return clip('banked-turn', 'The banked turn', TURN_SECONDS, SKY, gliderWorld(false, { hull: poseTo(GLIDER, 'hull') }), {
    cam: eye([52, 10, -25], [42, 18, 105], 50), ground: part([800, 1, 800], 'ground_paint', [0, -0.5, 100]), ...posts,
    hull: part([0.8, 0.8, 6], 'body_paint'),
    left_wing: part([4.2, 0.1, 1.45], 'wing_paint', [2.2, 0.15, 0.25], { parent: 'hull' }), right_wing: part([4.2, 0.1, 1.45], 'wing_paint', [-2.2, 0.15, 0.25], { parent: 'hull' }),
    tailplane: part([2.4, 0.08, 0.83], 'wing_paint', [0, 0, -4], { parent: 'hull' }), fin: part([0.08, 1.5, 1], 'body_paint', [0, 0.5, -4], { parent: 'hull' }),
  }, 1, TURN_SECONDS);
}
export function visitClip(): Clip {
  return clip('character-flight', 'The character body in flight', VISIT_SECONDS, 'yard', visitWorld({ visitor: poseTo(VISITOR, VISITOR) }), {
    cam: eye([-11, 3.5, 2], [1, 2, 6.5], 50), [FLOOR]: part([60, 1, 60], 'ground_paint', [0, -0.5, 0]), [CLIFF]: part([0.5, 6, 16], 'stone_paint', [2.25, 3, 6]),
    [VISITOR]: { kind: 'mark.cylinder@1', params: { size: [0.6, 1.8, 0.6] }, material: 'body_paint' },
  }, 0, VISIT_SECONDS);
}

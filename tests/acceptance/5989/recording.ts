import { assemble } from '../538/helpers.ts';
import { FLICKS, camera, markBox, sceneDoc, type JsonObject, type Program } from '../1834/helpers.ts';
import { walkingPerson } from '../526-redraft-ac15/person.ts';
import { sha256 } from '../284/helpers.ts';
import {
  AILERON, CRAFT, CRAFT_ANGLE, GLIDER, GLIDER_FIRES, GLIDER_THRUST, LEVEL_AT, PILOT, RATE, ROLL_AT, SKY, STANDING, TAKEOFF_STEPS, TAKEOFF_TRACK, TRIM, TURN_SECONDS,
  VISITOR, VISIT_SECONDS, VISIT_TRACK, WHEELS, WHEEL_RADIUS, gliderWorld, takeoffWorld, visitWorld, type V3,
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

const paint = (color: V3, roughness = 0.8): JsonObject => ({ kind: 'material@1', params: { base_color: [...color, 1], roughness } });
const solid = (kind: string) => (size: V3, material: string, pos: V3, extra: JsonObject = {}, rot: V3 = [0, 0, 0]): JsonObject =>
  ({ kind, params: { size }, at: { pos, rot }, material, ...extra });
const [box, ball, tube] = [solid('mark.box@1'), solid('mark.sphere@1'), solid('mark.cylinder@1')];
const poseTo = (from: string, item: string): JsonObject => ({ from, read: 'pose', to: `items/${item}/at` });
const STAGE: Record<string, JsonObject> = {
  sky: { kind: 'sky@1', params: { top: [0.05, 0.16, 0.46, 1], low: [0.36, 0.55, 0.78, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0], environment: { from: 'sky', intensity: 0.5 } } },
  grass: paint([0.075, 0.15, 0.035]), tarmac: paint([0.045, 0.047, 0.052]), chalk: paint([0.75, 0.75, 0.72]), leaf: paint([0.03, 0.09, 0.025]), bark: paint([0.09, 0.055, 0.03]),
  red: paint([0.62, 0.03, 0.02], 0.35), white: paint([0.82, 0.82, 0.8], 0.4), dark: paint([0.015, 0.017, 0.02], 0.3), rubber: paint([0.02, 0.02, 0.022]), orange: paint([0.85, 0.25, 0.01]),
  brick: paint([0.3, 0.12, 0.07]), mortar: paint([0.2, 0.12, 0.08]), slate: paint([0.09, 0.1, 0.12]),
};
const sunFrom = (rot: V3, reach: number): JsonObject => ({ kind: 'light.sun@1', params: { illuminance: 4, color: [1, 0.95, 0.88], shadow: true, cascades: 4, shadow_far: reach }, at: { rot } });
const tree = (id: string, x: number, z: number, tall: number): Record<string, JsonObject> => ({
  [`${id}_trunk`]: tube([0.09 * tall, 0.4 * tall, 0.09 * tall], 'bark', [x, 0.2 * tall, z]), [`${id}_crown`]: ball([0.6 * tall, 0.72 * tall, 0.6 * tall], 'leaf', [x, 0.64 * tall, z]),
});
const spread = (i: number, by: number): number => (i * by) % 1;

function aircraft(o: { long: number; middle: number; round: number; lift: number; tail: number; wing: (side: 1 | -1) => { size: V3; pos: V3; rot: V3 } }): Record<string, JsonObject> {
  const on = { parent: 'hull' };
  const wings = ([['left', 1], ['right', -1]] as const).flatMap(([name, side]) => {
    const { size, pos, rot } = o.wing(side);
    const inWing = { parent: `${name}_wing` };
    return [
      [`${name}_wing`, box(size, 'white', pos, on, rot)],
      [`${name}_tip`, box([0.5, size[1] + 0.02, size[2] + 0.02], 'red', [(side * (size[0] - 0.48)) / 2, 0, 0], inWing)],
      [`${name}_aileron`, box([0.45 * size[0], size[1] + 0.02, 0.24 * size[2]], 'orange', [side * 0.14 * size[0], 0, -0.4 * size[2]], inWing)],
    ] as [string, JsonObject][];
  });
  return {
    hull: box([0.04, 0.04, 0.04], 'red', [0, 0, 0]),
    fuselage: ball([o.round, 1.08 * o.round, o.long], 'red', [0, o.lift, o.middle], on),
    canopy: ball([0.68 * o.round, 0.72 * o.round, 0.22 * o.long], 'dark', [0, o.lift + 0.38 * o.round, o.middle + 0.2 * o.long], on),
    ...Object.fromEntries(wings),
    tailplane: box([3, 0.09, 0.85], 'white', [0, o.lift + 0.1, o.tail], on), fin: box([0.1, 1.5, 1], 'red', [0, o.lift + 0.8, o.tail - 0.1], on), fin_top: box([0.12, 0.3, 1.02], 'white', [0, o.lift + 1.45, o.tail - 0.1], on),
  };
}

export type Path = readonly { pos: readonly number[] }[];
interface View { eye: V3; aim: V3; follows: V3; fov: number }
const CALM = RATE / 2;
function followed(path: Path, view: View, from: number, to: number): JsonObject {
  const at = (k: number): number[] => {
    const wide = Math.min(CALM, k, path.length - 1 - k);
    const near = path.slice(k - wide, k + wide + 1);
    return view.follows.map((share, c) => (share * near.reduce((sum, { pos }) => sum + pos[c]!, 0)) / near.length);
  };
  const keyed = (offset: V3, field: string): JsonObject => ({
    target: `items/cam/params/${field}`, type: 'vec3',
    keys: Object.fromEntries(Array.from({ length: (to - from) * FPS + 1 }, (_, i) => from * FPS + i).map((n) => [`k${String(n).padStart(4, '0')}`, { t: (n * FLICKS) / FPS, value: at((n * RATE) / FPS).map((v, c) => v + offset[c]!), interp: 'linear' }])),
  });
  return { eye: keyed(view.eye, 'position'), aim: keyed(view.aim, 'target') };
}

export interface Film { name: string; world: string; body: string; steps: number; track?: JsonObject[]; made: (outputs?: JsonObject) => JsonObject; clip: (path: Path) => Clip }
export interface Clip { doc: JsonObject; from: number; frames: number; meshes: Buffer[] }
interface Shooting { title: string; from: number; to: number; view: View; items: Record<string, JsonObject>; outputs: JsonObject; meshes?: Record<string, Buffer> }
const film = (f: Omit<Film, 'clip'>, s: Shooting): Film => ({
  ...f,
  clip: (path) => ({
    from: s.from * FPS, frames: (s.to - s.from) * FPS, meshes: Object.values(s.meshes ?? {}),
    doc: sceneDoc(s.title, `${s.to}s`, { cam: { kind: 'camera@1', params: { projection: 'perspective', position: s.view.eye, target: s.view.aim, fov: s.view.fov, near: 0.1, far: 1500 } }, ...STAGE, ...s.items }, {
      seed: 5989, size: SIZE, requires: { modules: { scene3d: '^1', physics: '^1' } }, worlds: { [f.world]: f.made(s.outputs) }, channels: followed(path, s.view, s.from, s.to),
      ...(s.meshes ? { assets: Object.fromEntries(Object.entries(s.meshes).map(([id, glb]) => [id, { sha256: sha256(glb), kind: 'mesh', license: LICENSE }])) } : {}),
    }),
  }),
});

function takeoffFilm(): Film {
  const wheels = Object.fromEntries(WHEELS.flatMap((w) => {
    const [on, turned]: [JsonObject, V3] = [{ parent: `hub_${w}` }, [0, 0, 90]];
    return [
      [`hub_${w}`, box([0.2, 0.05, 0.05], 'dark', [0, 0, 0])], [`tyre_${w}`, tube([2 * WHEEL_RADIUS, 0.16, 2 * WHEEL_RADIUS], 'rubber', [0, 0, 0], on, turned)],
      [`rim_${w}`, tube([0.22, 0.18, 0.22], 'white', [0, 0, 0], on, turned)],
    ];
  })) as Record<string, JsonObject>;
  const legs = Object.fromEntries(([['front', 3.5], ['rear', -3.5]] as const).flatMap(([name, z]) => [
    [`${name}_leg`, box([0.12, 0.5, 0.16], 'white', [0, 0.12, z], { parent: 'hull' })], [`${name}_axle`, box([1.5, 0.07, 0.1], 'white', [0, -0.13, z], { parent: 'hull' })],
  ])) as Record<string, JsonObject>;
  const along = (count: number, every: number, laid: (z: number, i: number) => Record<string, JsonObject>): Record<string, JsonObject> => Object.assign({}, ...Array.from({ length: count }, (_, i) => laid(-600 + every * i, i)));
  return film({ name: 'takeoff', world: 'field', body: CRAFT, steps: TAKEOFF_STEPS, track: TAKEOFF_TRACK, made: (outputs) => takeoffWorld(true, outputs) }, {
    title: 'The takeoff', from: 20, to: TAKEOFF_STEPS / RATE, view: { eye: [-14, 1.9, 7], aim: [0, 1.7, 0.2], follows: [0, 0, 1], fov: 50 },
    outputs: { hull: poseTo(CRAFT, 'hull'), ...Object.fromEntries(WHEELS.map((w) => [`wheel_${w}`, poseTo(`${CRAFT}#${w}`, `hub_${w}`)])) },
    items: {
      sun: sunFrom([-52, -50, 0], 90), ground: box([1200, 1, 2000], 'grass', [0, -0.53, 0]), strip: box([24, 1, 2000], 'tarmac', [0, -0.5, 0]),
      near_edge: box([0.3, 0.02, 2000], 'chalk', [-11, 0, 0]), far_edge: box([0.3, 0.02, 2000], 'chalk', [11, 0, 0]),
      ...along(25, 12, (z, i) => ({ [`stripe_${i}`]: box([0.4, 0.02, 6], 'chalk', [0, 0, z]), [`marker_${i}`]: box([0.25, 1, 0.25], 'orange', [13, 0.5, z]) })),
      ...along(34, 9, (z, i) => tree(`tree_${i}`, 30 + 22 * spread(i, 0.618), z, 7 + 5 * spread(i, 0.382))),
      ...aircraft({ long: 9.2, middle: -0.4, round: 1.15, lift: 0.57, tail: -4.3, wing: (side) => ({ size: [4.4, 0.13, 1.33], pos: [2.35 * side, 0.4, 0], rot: [-CRAFT_ANGLE, 0, 0] }) }), ...wheels, ...legs,
    },
  });
}
function turnFilm(): Film {
  const wood = Object.assign({}, ...Array.from({ length: 70 }, (_, i) => tree(`tree_${i}`, -70 + 250 * spread(i, 0.618), -10 + 5 * i, 4 + 3 * spread(i, 0.382)))) as Record<string, JsonObject>;
  return film({ name: 'banked-turn', world: SKY, body: GLIDER, steps: TURN_SECONDS * RATE, made: (outputs) => gliderWorld(false, outputs) }, {
    title: 'The banked turn', from: 0, to: TURN_SECONDS, view: { eye: [-3.5, 1.6, -14], aim: [0, -0.6, 0], follows: [1, 1, 1], fov: 56 },
    outputs: { hull: poseTo(GLIDER, 'hull') },
    items: {
      sun: sunFrom([-27, -160, 0], 220), ground: box([3000, 1, 3000], 'grass', [0, -0.5, 0]), road: box([7, 0.04, 3000], 'tarmac', [-9, 0, 0]), road_line: box([0.25, 0.05, 3000], 'chalk', [-9, 0, 0]), ...wood,
      ...aircraft({ long: 8, middle: -0.9, round: 0.9, lift: 0.05, tail: -4, wing: (side) => ({ size: [4.2, 0.11, 1.45], pos: [2.2 * side, 0.15, 0.25], rot: [-3, 0, 4 * side] }) }),
    },
  });
}
function visitFilm(): Film {
  const person = walkingPerson();
  const rows = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`joint_${i}`, box([0.02, 0.04, 16], 'mortar', [2.006, 0.5 * (i + 1), 6])]));
  const piers = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`pier_${i}`, box([0.02, 6, 0.06], 'mortar', [2.005, 3, -2 + 2 * i])]));
  return film({ name: 'character-flight', world: 'yard', body: VISITOR, steps: VISIT_SECONDS * RATE, track: VISIT_TRACK, made: visitWorld }, {
    title: 'The character body in flight', from: 0, to: VISIT_SECONDS, view: { eye: [-10, 1.3, 5.5], aim: [0, 1.06, 0.4], follows: [1, 0.365, 1], fov: 41 },
    outputs: { [VISITOR]: poseTo(VISITOR, VISITOR) }, meshes: { person },
    items: {
      sun: sunFrom([-48, -60, 0], 40), ground: box([200, 1, 200], 'grass', [0, -0.53, 0]), yard: box([12, 1, 30], 'slate', [-3, -0.5, 6]), wall: box([0.5, 6, 16], 'brick', [2.25, 3, 6]), ...rows, ...piers,
      ...Object.fromEntries([1.5, 5.25, 9].map((z, i) => [`door_${i}`, box([0.04, 2.1, 1], 'dark', [1.99, 1.05, z])])),
      [VISITOR]: box([0.06, 0.06, 0.06], 'dark', [0, 0, 0]),
      person: { kind: 'mesh.asset@1', params: { sha256: sha256(person), node: { scene: 0 } }, parent: VISITOR, at: { pos: [0, -STANDING, 0] } },
    },
  });
}
export const films = (): Film[] => [takeoffFilm(), turnFilm(), visitFilm()];

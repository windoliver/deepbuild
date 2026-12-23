import { DARK_SKY, box, channel, material, ortho, perspective, sceneDoc, type JsonObject, type Size } from '../178/helpers.ts';
import { writeJson, type Drawn } from '../2773/helpers.ts';

const STEEL: JsonObject = { base_color: [0.8, 0.8, 0.82, 1], metallic: 1, roughness: 0.25 };
const RED_PAINT: JsonObject = { base_color: [0.6, 0.05, 0.04, 1], metallic: 0, roughness: 0.5 };
const coated = (under: JsonObject, coat_roughness: number): JsonObject => ({ ...under, coat: 1, coat_roughness });
const PARTS = {
  steel: STEEL,
  'steel under a coat of roughness 0.1': coated(STEEL, 0.1),
  'steel with a thin film': { ...STEEL, iridescence: { weight: 1, ior: 1.3, thickness: 400 } },
  'brushed steel': { ...STEEL, anisotropy: { strength: 0.85, rotation: 30 } },
  'dark cloth with sheen': { base_color: [0.05, 0.05, 0.05, 1], metallic: 0, roughness: 0.8, sheen: { weight: 1, color: [1, 1, 1], roughness: 0.4 } },
  'red paint without a coat': RED_PAINT,
  'red paint under a coat of roughness 0.03': coated(RED_PAINT, 0.03),
  'red paint under a coat of roughness 0.1': coated(RED_PAINT, 0.1),
  'red paint under a coat of roughness 0.3': coated(RED_PAINT, 0.3),
} satisfies Record<string, JsonObject>;
export type Part = keyof typeof PARTS;
export const EVERY_PART = Object.keys(PARTS) as Part[];

const lamp = (size: Size, at: JsonObject, shape: 'rect' | 'disk' = 'rect'): JsonObject =>
  ({ kind: 'light.area@1', params: { power: 3000, range: 40, color: [1, 1, 1], shadow: false, shape, size }, at: { rot: [0, 0, 0], ...at } });
const LAMPS = {
  'the 1 × 1 m lamp': lamp([1, 1], { pos: [0, 0, 4] }),
  'the 4 × 4 m lamp': lamp([4, 4], { pos: [0, 0, 4] }),
  'the 2 × 2 m lamp': lamp([2, 2], { pos: [0, 0, 1.6] }),
  'the 1 m disk': lamp([1, 1], { pos: [0, 0, 4] }, 'disk'),
} satisfies Record<string, JsonObject>;
const SMALL_LIGHTS = {
  'the sun': { kind: 'light.sun@1', params: { illuminance: Math.PI, color: [1, 1, 1], shadow: false, angle: 0.53 }, at: { rot: [0, 0, 0] } },
  'the point light': { kind: 'light.point@1', params: { power: 3000, range: 40, color: [1, 1, 1], shadow: false }, at: { pos: [0, 0, 4] } },
  'the spot': { kind: 'light.spot@1', params: { power: 3000, range: 40, color: [1, 1, 1], shadow: false, inner: 30, outer: 40 }, at: { pos: [0, 0, 4], rot: [0, 0, 0] } },
} satisfies Record<string, JsonObject>;
const LIGHTS = { ...LAMPS, ...SMALL_LIGHTS };
export type Light = keyof typeof LIGHTS;
export const FOUR_LAMPS = Object.keys(LAMPS) as Light[];
export const SUN_POINT_AND_SPOT = Object.keys(SMALL_LIGHTS) as Light[];

export interface Scene { what: string; drawn: Drawn }
const BALL_SIZE: Size = [128, 128];
const WHOLE_BALL = 2.2;
const ball = (x: number, mat: string): JsonObject => ({ kind: 'ball@1', params: { radius: 1, segments: 128 }, at: { pos: [x, 0, 0] }, material: mat });
function litBall(dir: string, part: Part, light: Light, viewWidth: number): Scene {
  const what = `${part} under ${light}`;
  const doc = sceneDoc('lit-ball', BALL_SIZE, {
    cam: ortho([0, 0, 6], [0, 0, 0], viewWidth), sky: DARK_SKY, light: LIGHTS[light], surface: material(PARTS[part]), ball: ball(0, 'surface'),
  });
  return { what, drawn: { doc: writeJson(dir, what.replaceAll(/[^a-z0-9]+/g, '-'), doc), size: BALL_SIZE, assets: {} } };
}
export const wholeBall = (dir: string, part: Part, light: Light): Scene => litBall(dir, part, light, WHOLE_BALL);
export function closeOnTheHighlightOfASmoothCoat(dir: string, part: Part, light: Light): Scene {
  const roughness = (PARTS[part] as JsonObject)['coat_roughness'];
  return litBall(dir, part, light, typeof roughness === 'number' ? Math.min(WHOLE_BALL, 32 * roughness ** 2) : WHOLE_BALL);
}

export function hallOfCoatedSteel(dir: string): Drawn {
  const size: Size = [1920, 1080];
  const doc = sceneDoc('hall-of-coated-steel', size, {
    cam: perspective([0, 1.6, 4], [0, 0.9, -2], 50), sky: DARK_SKY, lamp: lamp([1, 1], { pos: [0, 3, 1.5], rot: [-45, 0, 0] }),
    coated_steel: material(PARTS['steel under a coat of roughness 0.1']),
    floor: box([40, 0.1, 40], [0, -0.05, 0], 'coated_steel'), wall: box([40, 20, 0.1], [0, 10, -2.05], 'coated_steel'),
  }, { light_policy: { rays: 'off' }, channels: { pan: channel('items/cam/params/position/0', [[0, -0.3], [10, 0.3]]) } });
  return { doc: writeJson(dir, 'hall-of-coated-steel', doc), size, assets: {} };
}

const IN_A_ROW: Part[] = ['steel', 'red paint under a coat of roughness 0.03', 'steel with a thin film', 'dark cloth with sheen'];
export const LAMP_SLIDES_PAST = { left: -3.6, middle: 0, right: 3.6 };
export function fourBallsInARow(dir: string, lampX: number): Drawn {
  const size: Size = [1600, 450];
  const doc = sceneDoc('four-balls-in-a-row', size, {
    cam: ortho([0, 0, 6], [0, 0, 0], 9.6), sky: DARK_SKY, lamp: lamp([1, 1], { pos: [lampX, 0, 4] }),
    ...Object.fromEntries(IN_A_ROW.flatMap((part, k) => [[`surface_${k}`, material(PARTS[part])], [`ball_${k}`, ball((k - 1.5) * 2.4, `surface_${k}`)]])),
  }, { light_policy: { rays: 'off' } });
  return { doc: writeJson(dir, `four-balls-in-a-row-${lampX}`, doc), size, assets: {} };
}

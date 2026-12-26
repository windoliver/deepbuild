import { SHOW_SKY } from '../428/helpers.ts';
import { sceneOf } from '../944/helpers.ts';
import { CAR_BODY, CAR_OUTPUTS, CAR_SHAPES, carItems } from './car.ts';
import { HERO, obj, townWorld, type JsonObject, type V3 } from './helpers.ts';
import { PERSON_MAP, STAND } from './person.ts';

const paint = (base: V3, roughness: number): JsonObject => ({ kind: 'material@1', params: { base_color: [...base, 1], roughness } });
const slab = (x: [number, number], z: [number, number], top: number, material: string, tall = 0.1): JsonObject => ({
  kind: 'mark.box@1', params: { size: [x[1] - x[0], tall, z[1] - z[0]] }, at: { pos: [(x[0] + x[1]) / 2, top - tall / 2, (z[0] + z[1]) / 2] }, material,
});
const HOUSES: [number, number, string][] = [[-26, 5.5, 'brick'], [-17, 4.4, 'cream'], [-8, 6, 'slate'], [1, 4.8, 'brick'], [10, 5.6, 'cream'], [19, 4.6, 'slate'], [28, 5.8, 'brick']];
const STREET: Record<string, JsonObject> = {
  sky: SHOW_SKY,
  sun: { kind: 'light.sun@1', params: { illuminance: Math.PI, color: [1, 0.96, 0.9], shadow: true }, at: { rot: [-48, 52, 0] } },
  asphalt: paint([0.11, 0.115, 0.125], 0.9), paving: paint([0.42, 0.4, 0.37], 0.9), white: paint([0.8, 0.8, 0.78], 0.8),
  brick: paint([0.36, 0.17, 0.12], 0.9), cream: paint([0.62, 0.55, 0.42], 0.9), slate: paint([0.25, 0.3, 0.35], 0.9), window: paint([0.04, 0.06, 0.09], 0.3),
  ground: slab([-60, 60], [-60, 60], -0.004, 'paving'), road: slab([-2.6, 2.6], [-60, 60], 0, 'asphalt', 0.08),
  ...Object.fromEntries([-2, -1.2, -0.4, 0.4, 1.2, 2].map((x, k) => [`stripe_${k}`, slab([x - 0.2, x + 0.2], [-1.3, 1.3], 0.004, 'white', 0.01)])),
  ...Object.fromEntries(HOUSES.flatMap(([z, tall, wall], k) => [
    [`house_${k}`, slab([-14, -7], [z, z + 8.6], tall, wall, tall)],
    ...[1.2, 4.2].map((from, n): [string, JsonObject] => [`window_${k}_${n}`, slab([-7.1, -6.97], [z + from, z + from + 2], 2.6, 'window', 1.4)]),
  ])),
};

export interface Camera { position: V3; target: V3; fov: number }
export const CAMERA: Camera = { position: [15.5, 2.7, 6.2], target: [0, 1.9, 4.8], fov: 33 };
export interface Shown { person: string; car: string; step: number; seconds: number; camera: Camera }
export function streetScene(s: Shown): JsonObject {
  const world = townWorld({ step: s.step, speed: 10, map: PERSON_MAP, car: CAR_BODY, shapes: CAR_SHAPES });
  const cam: JsonObject = { kind: 'camera@1', params: { projection: 'perspective', ...s.camera, near: 0.1, far: 200 } };
  const scene = sceneOf({ title: 'A car knocks a person down', sha: s.person, at: [0, 0, 0], clip: STAND, span: `${s.seconds}s`, world: { ...world, outputs: CAR_OUTPUTS }, items: { cam, ...STREET, ...carItems(s.car) } });
  const [items, assets] = [obj(scene['items'], 'items'), obj(scene['assets'], 'assets')];
  return {
    ...scene, description: 'A car knocks a person down on a crossing: a #5994 acceptance fixture.',
    assets: { ...assets, car: { ...obj(assets['rig'], 'assets.rig'), sha256: s.car } },
    items: { ...items, [HERO]: { ...obj(items[HERO], HERO), at: { pos: [0, 0, 0], rot: [0, 90, 0] } } },
  };
}

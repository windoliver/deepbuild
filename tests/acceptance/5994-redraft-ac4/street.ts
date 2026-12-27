import type { JsonObject, V3 } from '../5994/helpers.ts';

const LANE = 3.6;
const NEAR_KERB = -LANE;
const FAR_KERB = LANE * 1.5;
const ROAD_LENGTH = 120;
const KERB_HEIGHT = 0.12;
const PAINT_TOP = 0.006;

const matte = (color: V3, roughness = 0.9): JsonObject => ({ kind: 'material@1', params: { base_color: [...color, 1], roughness } });
const box = (size: V3, pos: V3, material: string): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material });
const painted = (wide: number, long: number, x: number, z: number): JsonObject => box([wide, PAINT_TOP, long], [x, PAINT_TOP / 2, z], 'paint_mat');
const each = (count: number, make: (k: number) => [string, JsonObject]): Record<string, JsonObject> => Object.fromEntries(Array.from({ length: count }, (_, k) => make(k)));

const stripes = each(11, (k) => [`stripe_${k}`, painted(0.45, 3, NEAR_KERB + 0.4 + k * 0.8, 0)]);
const dashes = each(12, (k) => [`dash_${k}`, painted(0.14, 2.2, LANE / 2, (k < 6 ? -4.5 - k * 4.5 : 4.5 + (k - 6) * 4.5))]);
const edgeLine = { edge_back: painted(0.12, 50, -LANE / 2, -27), edge_ahead: painted(0.12, 50, -LANE / 2, 27) };
const slabs = each(40, (k) => [`slab_${k}`, box([3.4, PAINT_TOP, 0.03], [NEAR_KERB - 0.16 - 1.7, KERB_HEIGHT + PAINT_TOP / 2, -24 + k * 1.2], 'joint_mat')]);
const pavement = (side: -1 | 1, edge: number): Record<string, JsonObject> => {
  const wide = 3.4;
  const name = side < 0 ? 'near' : 'far';
  return {
    [`kerb_${name}`]: box([0.16, KERB_HEIGHT, ROAD_LENGTH], [edge + side * 0.08, KERB_HEIGHT / 2, 0], 'kerb_mat'),
    [`pavement_${name}`]: box([wide, KERB_HEIGHT, ROAD_LENGTH], [edge + side * (0.16 + wide / 2), KERB_HEIGHT / 2, 0], 'pavement_mat'),
  };
};

const HOUSES: { z: number; long: number; high: number; wall: string }[] = [
  { z: -27, long: 11, high: 7.6, wall: 'brick_mat' }, { z: -15.5, long: 10, high: 6.4, wall: 'cream_mat' }, { z: -4, long: 11, high: 8, wall: 'slate_mat' },
  { z: 7.5, long: 10, high: 6.6, wall: 'brick_mat' }, { z: 19, long: 11, high: 7.4, wall: 'cream_mat' },
];
const FRONT_X = FAR_KERB + 5.6;
const houses = Object.fromEntries(HOUSES.flatMap(({ z, long, high, wall }, h): [string, JsonObject][] => [
  [`house_${h}`, box([7, high, long], [FRONT_X + 3.5, high / 2, z], wall)],
  [`door_${h}`, box([0.08, 2.1, 1], [FRONT_X - 0.04, 1.05, z], 'door_mat')],
  ...[1.7, 4.6].flatMap((y, row) => [-3.4, 3.4, ...(row ? [0] : [])].map((dz, k): [string, JsonObject] => [`window_${h}_${row}_${k}`, box([0.08, 1.4, 1.5], [FRONT_X - 0.04, y, z + dz], 'window_mat')])),
]));
const trees = each(5, (k) => {
  const z = -21 + k * 11.5;
  return [`trunk_${k}`, { kind: 'mark.cylinder@1', params: { size: [0.24, 2.6, 0.24] }, at: { pos: [FAR_KERB + 2.6, 1.3, z] }, material: 'bark_mat' }];
});
const crowns = each(5, (k) => [`crown_${k}`, { kind: 'mark.sphere@1', params: { size: [2.6, 2.9, 2.6] }, at: { pos: [FAR_KERB + 2.6, 3.6, -21 + k * 11.5] }, material: 'leaf_mat' }]);

export const STREET: Record<string, JsonObject> = {
  sky: { kind: 'sky@1', params: { top: [0.34, 0.49, 0.76, 1], low: [0.66, 0.74, 0.82, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0], environment: { from: 'sky', intensity: 0.6 } } },
  sun: { kind: 'light.sun@1', params: { illuminance: 4, color: [1, 0.95, 0.88], shadow: true }, at: { rot: [-48, -52, 0] } },
  road_mat: matte([0.13, 0.13, 0.14]), paint_mat: matte([0.78, 0.78, 0.75]), kerb_mat: matte([0.5, 0.49, 0.47]), pavement_mat: matte([0.36, 0.345, 0.32]),
  joint_mat: matte([0.2, 0.19, 0.18]), grass_mat: matte([0.13, 0.22, 0.07]), brick_mat: matte([0.4, 0.2, 0.14]), cream_mat: matte([0.62, 0.56, 0.44]), slate_mat: matte([0.3, 0.36, 0.42]),
  window_mat: matte([0.06, 0.09, 0.13], 0.4), door_mat: matte([0.09, 0.16, 0.13]), bark_mat: matte([0.16, 0.1, 0.06]), leaf_mat: matte([0.12, 0.24, 0.06]),
  ground: box([200, 0.1, 200], [0, -0.062, 0], 'grass_mat'),
  road: box([FAR_KERB - NEAR_KERB, 0.1, ROAD_LENGTH], [(FAR_KERB + NEAR_KERB) / 2, -0.05, 0], 'road_mat'),
  ...stripes, ...dashes, ...edgeLine, ...slabs, ...pavement(-1, NEAR_KERB), ...pavement(1, FAR_KERB), ...houses, ...trees, ...crowns,
};

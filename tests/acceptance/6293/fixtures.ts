import { blackSky, box, camera, matte, sceneDoc, sun, volume, type JsonObject, type Size, type V3 } from './helpers.ts';

export const FRAME: Size = [96, 54];

export const WHOLE_CLOUD_LEAST_LOG2 = 0.85;
export const THICK = { id: 'thick-cloud', sigma_a: 0.0006, sigma_s: 0.0594 };
export const THIN = { id: 'thin-cloud', sigma_a: 0.000015, sigma_s: 0.001485 };
export function cloudDoc(cloud: typeof THICK): JsonObject {
  const gray = (v: number): V3 => [v, v, v];
  const medium: JsonObject = { sigma_a: gray(cloud.sigma_a), sigma_s: gray(cloud.sigma_s), density: 1, phase: 'hg', g: 0.6 };
  return sceneDoc(cloud.id, FRAME, {
    cam: camera([0, 2400, 0], [0, 1800, 1500], 50, 10_000), sky: blackSky(100), stone: matte(0.3), sun: sun(20, 50), mast: box([4, 10, 4], [0, 2385, 37], 'stone'),
    layer: volume({ kind: 'cloud', bottom: 1500, top: 1800, coverage: 1, noise: null, medium, majorant: 'procedural' }, [0, 0, 0]),
  });
}

export const roomDoc = (): JsonObject => sceneDoc('closed-room', FRAME, {
  cam: camera([0, 1.5, -2.7], [0, 1.1, 2], 55), sky: blackSky(20), white: matte(0.7), sun: sun(20, 60),
  floor: box([4.8, 0.2, 6.8], [0, -0.1, 0], 'white'),
  wall_left: box([0.2, 3.4, 6.8], [-2.1, 1.5, 0], 'white'), wall_right: box([0.2, 3.4, 6.8], [2.1, 1.5, 0], 'white'),
  wall_back: box([4.4, 3.4, 0.2], [0, 1.5, 3.1], 'white'), wall_front: box([4.4, 3.4, 0.2], [0, 1.5, -3.1], 'white'),
  ceiling_near: box([4.4, 0.2, 4.8], [0, 3.1, -0.8], 'white'), ceiling_far: box([4.4, 0.2, 0.6], [0, 3.1, 2.9], 'white'),
  ceiling_left: box([1.2, 0.2, 1], [-1.6, 3.1, 2.1], 'white'), ceiling_right: box([1.2, 0.2, 1], [1.6, 3.1, 2.1], 'white'),
  block: box([0.6, 0.9, 0.6], [-1.1, 0.45, 1.6], 'white'),
});

export const YARD_ITEMS = ['floor', 'slab'] as const;
export const yardDoc = (): JsonObject => sceneDoc('open-yard', FRAME, {
  cam: camera([0, 6, -6], [0, 0, 0], 40), sky: blackSky(40), gray: matte(0.2), sun: sun(20, 60),
  floor: box([40, 0.2, 40], [0, -0.1, 0], 'gray'), slab: box([4, 0.06, 4], [0, 0.03, 0], 'gray'),
});

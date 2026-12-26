import { ball, box, envSky, matte, perspective, sceneDoc, type JsonObject, type Size, type V3 } from '../178/helpers.ts';

export const FURNACE_SIZE: Size = [256, 256];

function hemisphereBowl(radius: number, wall: number): JsonObject {
  const arc = (r: number, from: number, to: number): [number, number, boolean][] =>
    Array.from({ length: 25 }, (_, k) => {
      const a = ((from + ((to - from) * k) / 24) * Math.PI) / 180;
      return [Math.max(0, r * Math.cos(a)), r * Math.sin(a), k > 0 && k < 24];
    });
  return { kind: 'lathe@1', params: { outline: [...arc(radius, -90, 0), ...arc(radius - wall, 0, -90)], segments: 256, caps: 'none' } };
}

export function whiteFurnaceDoc(env: string): JsonObject {
  return sceneDoc('redraft-b-white-furnace', FURNACE_SIZE, {
    cam: perspective([0, 1.5, 2.4], [0, 0.25, -0.1], 60),
    sky: envSky(env),
    white: matte([1, 1, 1]),
    ball: ball(0.25, [-0.9, 0.3, 0], 'white'),
    bowl: { ...hemisphereBowl(0.35, 0.03), at: { pos: [0, 0.4, 0] }, material: 'white' },
    corner_floor: box([0.8, 0.04, 0.8], [0.9, 0, 0], 'white'),
    corner_wall: box([0.8, 0.82, 0.04], [0.9, 0.41, -0.41], 'white'),
  });
}

export interface Slab { id: string; min: V3; max: V3; albedo: V3 }
export interface CornellBox { slabs: Slab[]; eye: V3; target: V3; fov: number; size: number }

const ALBEDOS: Record<'grey' | 'red' | 'green', V3> = { grey: [0.5, 0.5, 0.5], red: [0.5, 0.1, 0.1], green: [0.1, 0.5, 0.1] };
const CORNELL_PARTS: [string, V3, V3, keyof typeof ALBEDOS][] = [
  ['floor', [-1.1, -0.1, -1.1], [1.1, 0, 1], 'grey'],
  ['ceiling', [-1.1, 2, -1.1], [1.1, 2.1, 1], 'grey'],
  ['back', [-1.1, -0.1, -1.1], [1.1, 2.1, -1], 'grey'],
  ['left', [-1.1, -0.1, -1.1], [-1, 2.1, 1], 'red'],
  ['right', [1, -0.1, -1.1], [1.1, 2.1, 1], 'green'],
  ['tall', [-0.7, 0, -0.7], [-0.1, 1.2, -0.1], 'grey'],
  ['short', [0.1, 0, -0.1], [0.7, 0.6, 0.5], 'grey'],
];
export const CORNELL_SIZE: Size = [64, 64];

export function cornellBox(): CornellBox {
  return {
    slabs: CORNELL_PARTS.map(([id, min, max, mat]) => ({ id, min, max, albedo: ALBEDOS[mat] })),
    eye: [0, 1, 4.4], target: [0, 1, 0], fov: 34, size: CORNELL_SIZE[0],
  };
}

export function cornellDoc(env: string): JsonObject {
  const scene = cornellBox();
  const items: Record<string, JsonObject> = {
    cam: perspective(scene.eye, scene.target, scene.fov), sky: envSky(env),
    grey: matte(ALBEDOS.grey), red: matte(ALBEDOS.red), green: matte(ALBEDOS.green),
  };
  for (const [id, min, max, mat] of CORNELL_PARTS) {
    items[id] = box([max[0] - min[0], max[1] - min[1], max[2] - min[2]], [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2], mat);
  }
  return sceneDoc('redraft-b-cornell-box', CORNELL_SIZE, items);
}

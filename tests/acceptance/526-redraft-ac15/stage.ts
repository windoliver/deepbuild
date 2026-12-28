import type { JsonObject } from '../526/gpu/helpers.ts';

export const SIZE: [number, number] = [1280, 720];
const MIDDLE_Z = 0.15;
const TILE_M = 0.8;
const JOINT_M = 0.008;

const joint = (across: boolean, k: number): JsonObject => ({
  kind: 'plate@1', params: { grid: [1, 1], size: across ? [24, JOINT_M] : [JOINT_M, 24] }, at: { pos: across ? [3, 0.0015, (k + 0.5) * TILE_M] : [(k + 0.5) * TILE_M, 0.0015, 0] }, material: 'joint_mat',
});
const joints = (across: boolean, from: number, to: number): Record<string, JsonObject> => Object.fromEntries(Array.from({ length: to - from }, (_, i) => [`${across ? 'across' : 'along'}_${i}`, joint(across, from + i)]));

export const STAGE: Record<string, JsonObject> = {
  cam: { kind: 'camera@1', params: { projection: 'perspective', position: [-9.6, 1.25, MIDDLE_Z + 3.5], target: [0, 0.93, MIDDLE_Z], fov: 25.6, near: 0.1, far: 90 } },
  sky: { kind: 'sky@1', params: { top: [0.34, 0.49, 0.76, 1], low: [0.66, 0.74, 0.82, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0], environment: { from: 'sky', intensity: 0.5 } } },
  sun: { kind: 'light.sun@1', params: { illuminance: 4, color: [1, 0.95, 0.88], shadow: true }, at: { rot: [-45, -36, 0] } },
  floor_mat: { kind: 'material@1', params: { base_color: [0.36, 0.335, 0.295, 1], roughness: 0.95 } },
  joint_mat: { kind: 'material@1', params: { base_color: [0.23, 0.215, 0.19, 1], roughness: 0.95 } },
  floor: { kind: 'plate@1', params: { grid: [1, 1], size: [300, 300] }, at: { pos: [0, 0, 0], rot: [0, 20, 0] }, material: 'floor_mat' },
  ...joints(true, -10, 10), ...joints(false, -5, 10),
};

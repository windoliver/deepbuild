import type { JsonObject } from '../526/gpu/helpers.ts';

export const SIZE: [number, number] = [1280, 720];
const MIDDLE_Z = 0.5;
const LINE_M = 0.5;

const line = (k: number): JsonObject => ({ kind: 'plate@1', params: { grid: [1, 1], size: [2.4, k % 2 ? 0.015 : 0.04] }, at: { pos: [0, 0.002, MIDDLE_Z + k * LINE_M] }, material: 'line_mat' });

export const STAGE: Record<string, JsonObject> = {
  cam: { kind: 'camera@1', params: { projection: 'perspective', position: [-9, 1.6, MIDDLE_Z + 1.6], target: [0, 0.86, MIDDLE_Z], fov: 27, near: 0.1, far: 120 } },
  sky: { kind: 'sky@1', params: { top: [0.25, 0.4, 0.8, 1], low: [0.62, 0.74, 0.86, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0], environment: { from: 'sky', intensity: 0.7 } } },
  sun: { kind: 'light.sun@1', params: { illuminance: 3.2, color: [1, 0.96, 0.9], shadow: true }, at: { rot: [-50, -60, 0] } },
  floor_mat: { kind: 'material@1', params: { base_color: [0.2, 0.24, 0.19, 1], roughness: 0.9 } },
  line_mat: { kind: 'material@1', params: { base_color: [0.85, 0.82, 0.75, 1], roughness: 0.9 } },
  floor: { kind: 'plate@1', params: { grid: [1, 1], size: [80, 80] }, at: { pos: [0, 0, 0] }, material: 'floor_mat' },
  ...Object.fromEntries(Array.from({ length: 17 }, (_, i) => [`line_${i}`, line(i - 8)])),
};

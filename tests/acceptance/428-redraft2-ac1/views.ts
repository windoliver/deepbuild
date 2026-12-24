import { towardSun, type Ortho, type Pinhole, type V3 } from '../428/reference.ts';
import type { Light } from './samples.ts';

export interface SampleView { sample: 'SheenChair' | 'AnisotropyStrengthTest' | 'DiffuseTransmissionTest'; shows: string; camera: Pinhole; sun: V3 | null; materials: number[]; every: number }

const UNDER_THE_FILES_LIGHT: Light = { toward: [0, 0, -1], lux: 1 };
export const LUX = Math.PI;
export const SPHERES_SUN: V3 = [-25, 30, 0];
export const ROUGH_ONE_COLUMN: Ortho = { target: [3, 3, 0], viewWidth: 1, size: [160, 1120] };
export const lightOf = (view: SampleView): Light => (view.sun ? { toward: towardSun(view.sun), lux: LUX } : UNDER_THE_FILES_LIGHT);

export const VIEWS: SampleView[] = [
  { sample: 'SheenChair', shows: 'the backrest from the front', camera: { position: [0, 0.6, 0.2], target: [0, 0.6, -0.145], fov: 10, size: [480, 480] }, sun: [0, 0, 0], materials: [0], every: 12 },
  { sample: 'SheenChair', shows: 'the seat at a slant', camera: { position: [0, 0.657, 0.237], target: [0, 0.358, 0.064], fov: 10, size: [480, 480] }, sun: [-60, 0, 0], materials: [0], every: 12 },
  {
    sample: 'AnisotropyStrengthTest', shows: 'roughness 1/2, 2/3 and 5/6', camera: { position: [1, 3.5, 20], target: [1, 3.5, 0], fov: 17, size: [800, 1600] }, sun: SPHERES_SUN,
    materials: [22, 23, 24, 25, 26, 27, 29, 30, 31, 32, 33, 34, 36, 37, 38, 39, 40, 41], every: 8,
  },
  { sample: 'AnisotropyStrengthTest', shows: 'roughness 1/3', camera: { position: [-1, 3.5, 20], target: [-1, 3.5, 0], fov: 11.4, size: [420, 1600] }, sun: SPHERES_SUN, materials: [16, 17, 18, 19], every: 5 },
  { sample: 'DiffuseTransmissionTest', shows: 'the side away from the light', camera: { position: [5.5, 1.5, 11], target: [2.4, -0.6, 0], fov: 33, size: [1120, 560] }, sun: null, materials: [1, 2, 3, 4, 6, 7, 8, 9], every: 8 },
  { sample: 'DiffuseTransmissionTest', shows: 'the side toward the light', camera: { position: [7, 3, -10], target: [2.4, -0.6, 0], fov: 33, size: [1120, 560] }, sun: null, materials: [1, 2, 3, 6, 7, 8], every: 8 },
];

import { describe, expect, it } from 'vitest';
import { assembleGlb, boxMesh, boxSurfaceDistance, judgeTessellation, type Report, type Vec3 } from './judge.ts';

const BOX_MIN: Vec3 = [0, 0, 0];
const BOX_MAX: Vec3 = [0.1, 0.05, 0.02];
const ERROR_TARGET_M = 0.001;
const REPORT: Report = {
  units: 'm',
  up: 'y',
  parts: [{ id: 'box', name: 'box', solid: true, exact: { volume: 1e-4, area: 0.016, accuracy: 1e-6 } }],
};
const SURFACES = { box: boxSurfaceDistance(BOX_MIN, BOX_MAX) };

function boxGlbWithCornerSevenX(x: number): Uint8Array {
  const mesh = boxMesh('box', BOX_MIN, BOX_MAX);
  const positions = [...mesh.positions];
  positions[21] = x;
  return assembleGlb([{ ...mesh, positions }], [{ name: 'box', mesh: 0 }], [0]);
}

describe('AC2 #470.d36f8a60 every vertex of a tessellated body lies on its exact surface', () => {
  it('AC2 #470.d36f8a60 the exact box passes, and the planted box with one vertex 10 µm off its faces fails the on-surface rule', () => {
    expect(judgeTessellation(boxGlbWithCornerSevenX(0.1), REPORT, ERROR_TARGET_M, SURFACES)).toEqual([]);
    const planted = judgeTessellation(boxGlbWithCornerSevenX(0.10001), REPORT, ERROR_TARGET_M, SURFACES);
    expect(planted).toHaveLength(1);
    expect(planted[0]).toMatch(/^box: vertex 7 is 1\.00e-5 m off the exact surface/);
  });
});

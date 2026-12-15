import { describe, expect, it } from 'vitest';
import { AC, type ToolPlanted, type V3, failsNaming, none, nums, relOff, reportOf, runImportTool, str, vdbSphere } from './helpers.ts';

const ID = AC[4];
const ENTRY = 'vdb/vdb.mjs';
const SPHERE = { name: 'density', radius: 16, voxel: 0.25, translation: [12, 3, -7] as V3 };
const WANT_COUNT = (4 / 3) * Math.PI * 16 ** 3;

function sphereFailures(planted?: ToolPlanted): string[] {
  const answer = runImportTool(ENTRY, { from: 'vdb', grid: SPHERE.name }, vdbSphere(SPHERE), planted);
  const report = reportOf(answer, 'the OpenVDB density sphere');
  const failures: string[] = [];
  expect(str(report['grid'], 'report.grid'), 'the report names the grid it converted').toBe(SPHERE.name);
  expect(report['dtype'], 'the dense grid is f32').toBe('f32');
  const dims = nums(report['dims'], 3, 'report.dims');
  const size = nums(report['size'], 3, 'report.size');
  const center = nums(report['center'], 3, 'report.center');
  const grid = answer.outputs?.['grid'];
  expect(grid, 'the convert writes its dense grid').toBeDefined();
  expect(grid!.length, 'the dense grid holds dims f32 voxels').toBe(dims[0]! * dims[1]! * dims[2]! * 4);
  let count = 0; const sum = [0, 0, 0];
  for (let z = 0; z < dims[2]!; z++) for (let y = 0; y < dims[1]!; y++) for (let x = 0; x < dims[0]!; x++) {
    if (!(grid!.readFloatLE((x + dims[0]! * (y + dims[1]! * z)) * 4) > 0.5)) continue;
    count++;
    [x, y, z].forEach((i, k) => { sum[k]! += center[k]! + ((i + 0.5) / dims[k]! - 0.5) * size[k]!; });
  }
  if (!(relOff(count, WANT_COUNT) <= 0.01)) failures.push(`the grid ${SPHERE.name} has ${count} voxels above 0.5, not 4⁄3·π·16³ = ${WANT_COUNT.toFixed(1)} within 1%`);
  const centre = sum.map((s) => s / Math.max(count, 1));
  const off = Math.hypot(...centre.map((c, k) => c - SPHERE.translation[k]!));
  if (!(off <= SPHERE.voxel / 2)) failures.push(`the grid ${SPHERE.name} is centred at (${centre.map((c) => c.toFixed(4)).join(', ')}) m, ${off.toFixed(4)} m from its transform's world position (${SPHERE.translation.join(', ')}), past half a voxel (${SPHERE.voxel / 2} m)`);
  return failures;
}

describe(`${ID} an OpenVDB float grid converts to a dense grid over its active bounds`, () => {
  it(`${ID} a density sphere of radius 16 voxels converts to within 1% of 4⁄3·π·16³ voxels above 0.5, centred at the transform's world position within half a voxel, and a planted convert ignoring the transform fails naming the grid`, () => {
    none(sphereFailures(), 'the converted density sphere');
    failsNaming(sphereFailures('vdb_ignores_transform'), [/the grid density is centred at/], 'DEEP_479_PLANT=vdb_ignores_transform');
  }, 600_000);
});

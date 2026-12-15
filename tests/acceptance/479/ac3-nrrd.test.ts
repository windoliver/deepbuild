import { describe, expect, it } from 'vitest';
import { AC, type ToolPlanted, failsNaming, none, nrrd, nums, reportOf, runImportTool, str } from './helpers.ts';

const ID = AC[3];
const ENTRY = 'nrrd/nrrd.mjs';
const PARAMS = { from: 'nrrd' };
const N = 64;
const AT = [10, 20, 30] as const;
const valueAt = (x: number, y: number, z: number): number => (x * 7 + y * 131 + z * 1031 + 0x1234) & 0xffff;

function bigEndianScan(): Buffer {
  const data = Buffer.alloc(N * N * N * 2);
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) data.writeUInt16BE(valueAt(x, y, z), (x + N * (y + N * z)) * 2);
  return nrrd({
    type: 'unsigned short', dimension: '3', space: 'right-anterior-superior', sizes: '64 64 64',
    'space directions': '(0.5,0,0) (0,0.5,0) (0,0,1)', kinds: 'domain domain domain', endian: 'big', encoding: 'gzip', 'space origin': '(0,0,0)',
  }, data);
}

function scanFailures(planted?: ToolPlanted): string[] {
  const answer = runImportTool(ENTRY, PARAMS, bigEndianScan(), planted);
  const report = reportOf(answer, 'the gzip big-endian u16 NRRD');
  const failures: string[] = [];
  const dims = nums(report['dims'], 3, 'report.dims');
  if (dims.some((d) => d !== N)) failures.push(`the import's dims are [${dims.join(', ')}], not [64, 64, 64]`);
  if (str(report['dtype'], 'report.dtype') !== 'u16') failures.push(`the import's dtype is ${String(report['dtype'])}, not u16`);
  const size = nums(report['size'], 3, 'report.size');
  [0.032, 0.032, 0.064].forEach((want, k) => { if (Math.abs(size[k]! - want) > 1e-9) failures.push(`the import's box is [${size.join(', ')}] m, not 0.032 × 0.032 × 0.064 m`); });
  const grid = answer.outputs?.['grid'];
  expect(grid, 'the import writes its grid').toBeDefined();
  expect(grid!.length, 'the grid holds 64³ u16 voxels').toBe(N * N * N * 2);
  const got = grid!.readUInt16LE((AT[0] + N * (AT[1] + N * AT[2])) * 2);
  const want = valueAt(...AT);
  if (got !== want) failures.push(`the voxel (${AT.join(', ')}) reads ${got}, not the file's ${want}`);
  return failures;
}

describe(`${ID} an NRRD scan imports as a data volume's grid`, () => {
  it(`${ID} a gzip big-endian u16 NRRD of 64³ voxels at 0.5 × 0.5 × 1 mm imports with those dims, a 32 × 32 × 64 mm box and the file's value at (10, 20, 30), and a planted reader ignoring the byte order fails naming that voxel`, () => {
    none(scanFailures(), 'the gzip big-endian u16 NRRD');
    failsNaming(scanFailures('nrrd_ignores_byte_order'), ['voxel (10, 20, 30)'], `DEEP_479_PLANT=nrrd_ignores_byte_order`);
  }, 600_000);

  it(`${ID} an NRRD with an axis over 256 is refused naming the axis and its size`, () => {
    const file = nrrd({ type: 'uint8', dimension: '3', sizes: '64 257 64', 'space directions': '(1,0,0) (0,1,0) (0,0,1)', kinds: 'domain domain domain', encoding: 'gzip' }, Buffer.alloc(64 * 257 * 64));
    const answer = runImportTool(ENTRY, PARAMS, file);
    expect(answer.refused, `the NRRD with an axis of 257 is refused, got outputs ${Object.keys(answer.outputs ?? {}).join(', ')}`).toBeDefined();
    expect(answer.refused, 'the refusal names the axis').toMatch(/\baxis 1\b/);
    expect(answer.refused, 'the refusal names its size').toMatch(/\b257\b/);
  }, 600_000);
});

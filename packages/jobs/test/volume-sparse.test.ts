import { expect, it } from 'vitest';
import type { Tree } from '../import/vdb/read.mjs';
import { packSparse, readSparse } from '../import/vdb/sparse.mjs';

const treeOf = (nodes: Tree['nodes'], background = 0): Tree => ({ name: 'density', background, transform: { voxel: [1, 1, 1], toWorld: (p) => p }, nodes, fill: () => {} });
const leafWith = (value: number): Tree['nodes'] => ({ tiles: [], leaves: [{ origin: [8, -16, 0], mask: () => 1, values: new Float32Array(512).fill(1).with(83, value) }] });

it('a tile wider than a brick fills each brick it covers, and its bricks count against max_bytes', () => {
  const wide = treeOf({ tiles: [{ origin: [-128, 0, 128], span: 128, value: 0.75 }], leaves: [] });
  const { grid, report } = packSparse(wide, 2 ** 27);
  expect(report).toMatchObject({ dims: [128, 128, 128], brick_count: 4096, bytes: 32 + 512 + 4096 * 1032 });
  expect(readSparse(grid).report.brick_count).toBe(4096);
  expect(new Set(new Float16Array(grid.buffer, grid.byteOffset + 32 + 512, 4096 * 512))).toEqual(new Set([0.75]));
  expect(() => packSparse(wide, report.bytes - 1)).toThrow(`the asset takes ${report.bytes} bytes, over its max_bytes of ${report.bytes - 1}`);
});

it('a voxel no finite half float holds is refused naming it, and so is a background an absent brick would lose', () => {
  expect(packSparse(treeOf(leafWith(65504)), 2 ** 20).report.brick_count).toBe(1);
  for (const value of [NaN, -Infinity, 65520]) expect(() => packSparse(treeOf(leafWith(value)), 2 ** 20)).toThrow(`voxel (9, -14, 3) of the grid "density" is ${value}`);
  expect(() => packSparse(treeOf(leafWith(2), 3), 2 ** 20)).toThrow('reads 3 outside its voxels');
});

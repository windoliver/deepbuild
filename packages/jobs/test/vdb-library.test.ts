import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { openVdb, type Tree } from '../import/vdb/read.mjs';
import { packSparse } from '../import/vdb/sparse.mjs';

const fixture = (name: string): Buffer => readFileSync(new URL(`fixtures/${name}`, import.meta.url));

it.each(['heat', 'density'])('%s, one of two grids the OpenVDB library saved in one file with its own defaults, packs to the bytes of the voxels the library reads back', (name) => {
  expect(packSparse(openVdb(fixture('library.vdb'), name), 2 ** 27).grid.equals(fixture(`library-${name}.vol`))).toBe(true);
});

it('a Blosc chunk of another codec, or one cut short, is refused with vdb_blosc', () => {
  const bytes = fixture('library.vdb');
  const chunk = bytes.lastIndexOf(Buffer.from([2, 1, 33, 4]));
  const other = Buffer.from(bytes);
  other[chunk + 2] = 0x81;
  const cut = Buffer.from(bytes);
  cut.writeUInt32LE(1 << 20, chunk + 20);
  for (const [file, reason] of [[other, 'zstd'], [cut, 'runs past its chunk']] as const) {
    const tree: Tree = openVdb(file, 'density');
    expect(() => tree.fill()).toThrow(expect.objectContaining({ code: 'vdb_blosc', message: expect.stringContaining(reason) }));
  }
});

import { describe, expect, it } from 'vitest';
import { check, putAssets, useDir } from '../1653/helpers.ts';
import { built } from '../195/jobs/helpers.ts';
import { sha256 } from '../195/jobs/fixtures.ts';
import { GONE } from './fixtures.ts';
import { AC, TIMEOUT, packs } from './helpers.ts';
import { fieldOf, names, said, tileSetDoc } from './canvas.ts';

const dir = useDir();

describe(`${AC[4]} a tile set that names the index its numbers come from`, () => {
  it(`${AC[4]} a set whose atlas.asset is the first atlas and whose atlas.index is the second index is refused with atlas.index_mismatch, naming both hashes`, async () => {
    const [one, two] = await packs(2);
    const store = dir();
    putAssets(store, [one!.atlasPng, two!.atlasPng, one!.indexBytes, two!.indexBytes]);
    const bin = await built('deep-canvas-render');
    const [a1, a2, i2] = [sha256(one!.atlasPng), sha256(two!.atlasPng), sha256(two!.indexBytes)];
    const { answer, errors } = check(bin, tileSetDoc('mismatch', { asset: a1, index: i2, tiles: [0, 1] }), { store });
    const hit = errors.filter((e) => e.code === 'atlas.index_mismatch');
    expect([answer['ok'], hit.length > 0], `the set is refused with atlas.index_mismatch; errors:\n  ${said(errors)}`).toEqual([false, true]);
    expect(hit.some((e) => names(e, a1) && names(e, a2)), `atlas.index_mismatch names the set's atlas.asset ${a1} and the index's atlas ${a2}:\n  ${said(hit)}`).toBe(true);
    const control = check(bin, tileSetDoc('matched', { asset: a2, index: i2, tiles: [0, 1] }), { store });
    expect(control.answer['ok'], `the same set on the second atlas, the one the second index was packed with, passes:\n  ${said(control.errors)}`).toBe(true);
  }, TIMEOUT);

  it(`${AC[4]} a set on the third atlas and index with a row of tile: 10 is refused with atlas.retired_tile, naming the row, 10 and ${GONE}`, async () => {
    const [, , three] = await packs(3);
    const store = dir();
    putAssets(store, [three!.atlasPng, three!.indexBytes]);
    const bin = await built('deep-canvas-render');
    const [a3, i3] = [sha256(three!.atlasPng), sha256(three!.indexBytes)];
    const { answer, errors } = check(bin, tileSetDoc('retired', { asset: a3, index: i3, tiles: [0, 10, 11] }), { store });
    const hit = errors.filter((e) => e.code === 'atlas.retired_tile');
    expect([answer['ok'], hit.length > 0], `the set is refused with atlas.retired_tile; errors:\n  ${said(errors)}`).toEqual([false, true]);
    expect(hit.map((e) => [fieldOf(e, 'row'), fieldOf(e, 'tile'), fieldOf(e, 'name')]), `atlas.retired_tile names row 1, tile 10 and ${GONE}:\n  ${said(hit)}`).toEqual([[1, 10, GONE]]);
    const control = check(bin, tileSetDoc('live', { asset: a3, index: i3, tiles: [0, 9, 11] }), { store });
    expect(control.answer['ok'], `the same set with no retired number passes:\n  ${said(control.errors)}`).toBe(true);
  }, TIMEOUT);
});

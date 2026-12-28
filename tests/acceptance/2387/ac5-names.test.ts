import { describe, expect, it } from 'vitest';
import { check, putAssets, useDir } from '../1653/helpers.ts';
import { built } from '../195/jobs/helpers.ts';
import { sha256 } from '../195/jobs/fixtures.ts';
import { ADDED, NAMES } from './fixtures.ts';
import { AC, TIMEOUT, packs } from './helpers.ts';
import { drawnSprites, loweredTiles, names, namesRow, said, tileSetDoc } from './canvas.ts';

const dir = useDir();
const COLUMN = ['a06', ADDED, 'a39'];
const CELLS = [6, 40, 39];

describe(`${AC[5]} a tile column of names read through the index`, () => {
  it(`${AC[5]} a set with atlas.index the second index and the tile column [a06, ${ADDED}, a39] draws cells 6, 40 and 39, and its lowered form holds those numbers`, async () => {
    const [, two] = await packs(2);
    const store = dir();
    putAssets(store, [two!.atlasPng, two!.indexBytes]);
    const bin = await built('deep-canvas-render');
    const d = tileSetDoc('named', { asset: sha256(two!.atlasPng), index: sha256(two!.indexBytes), tiles: COLUMN });
    const atCell = (n: string): string => String(two!.index.numbers[n] ?? 'none');
    const seen = drawnSprites(bin, dir(), store, d, COLUMN.length, NAMES[2], 'the set named through the second index');
    const wrong = COLUMN.flatMap((n, r) => (seen[r] === n ? [] : [`row ${r} (${n}): draws ${seen[r]}'s tile, cell ${atCell(seen[r]!)}, not cell ${CELLS[r]}`]));
    expect(wrong, 'each row draws the cell its name has in the second index').toEqual([]);
    const { answer, errors } = check(bin, d, { store });
    expect(answer['ok'], `the set passes the check:\n  ${said(errors)}`).toBe(true);
    const lowered = loweredTiles(answer, 'the named set');
    expect(COLUMN.flatMap((n, r) => (lowered[r] === CELLS[r] ? [] : [`row ${r} (${n}): lowered tile ${lowered[r]}, not ${CELLS[r]}`])), 'the lowered set holds the numbers 6, 40 and 39').toEqual([]);
  }, TIMEOUT);

  it(`${AC[5]} the same column against the first atlas and index is refused, naming the second row and ${ADDED}`, async () => {
    const [one] = await packs(1);
    const store = dir();
    putAssets(store, [one!.atlasPng, one!.indexBytes]);
    const bin = await built('deep-canvas-render');
    const { answer, errors } = check(bin, tileSetDoc('unknown-name', { asset: sha256(one!.atlasPng), index: sha256(one!.indexBytes), tiles: COLUMN }), { store });
    expect(answer['ok'], `the set is refused: ${said(errors)}`).toBe(false);
    expect(errors.some((e) => namesRow(e, 1) && names(e, ADDED)), `an error names row 1 and ${ADDED}, the name the first index lacks:\n  ${said(errors)}`).toBe(true);
  }, TIMEOUT);
});

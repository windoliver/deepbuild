import { afterAll, describe, it } from 'vitest';
import { COVER, LOOK2D, cellCenter, coverFigure, importCover, insideCover, type LonLat } from './fixtures.ts';
import { AC, TIMEOUT, arr, none, num, plantedFails, putAsset, removeTemps, render, sha256, show, temp, type Planted } from './helpers.ts';

afterAll(removeTemps);

const pointText = ([lon, lat]: LonLat): string => `(${lon.toFixed(4)}, ${lat.toFixed(4)})`;

function missingFailures(planted?: Planted): string[] {
  const bytes = importCover(planted);
  const store = temp('store');
  putAsset(store, bytes);
  const [answer] = render('geometry', [{ doc: coverFigure(sha256(bytes)), item: 'cover', t: 0, look: LOOK2D, view: { zoom: 1 }, store }]);
  const listed = arr(answer!['missing'], 'the grid set\'s cells that take the missing key').map((p, i) => {
    const pair = arr(p, `missing[${i}]`);
    return [num(pair[0], `missing[${i}][0]`), num(pair[1], `missing[${i}][1]`)] as LonLat;
  });
  const want = cellCenter(...COVER.mask);
  const outside = listed.filter((p) => !insideCover(p));
  const inside = listed.filter(insideCover);
  const onlyTheMask = inside.length === 1 && Math.abs(inside[0]![0] - want[0]) <= 1e-9 && Math.abs(inside[0]![1] - want[1]) <= 1e-9;
  return [
    ...(outside.length ? [`${outside.length} cells outside the data's extent take the missing key; first at ${pointText(outside[0]!)}`] : []),
    ...(onlyTheMask ? [] : [`the cells inside the data's extent that take the missing key are ${show(inside.map(pointText))}, want only the mask cell at ${pointText(want)}`]),
  ];
}

describe(`${AC[2]} a view past the data's edge`, () => {
  it(`${AC[2]} only the mask cell takes the missing key, and a planted importer that fills outside cells fails, naming the count`, () => {
    none(missingFailures(), 'the cells that take the missing key in a view past the edge');
    plantedFails(missingFailures('fills_outside'), '18 cells outside the data\'s extent take the missing key', 'fills_outside');
  }, TIMEOUT);
});

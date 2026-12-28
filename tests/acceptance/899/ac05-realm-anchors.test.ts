import { describe, it } from 'vitest';
import { FOUR_PERIODS, PROVINCES, REALMS, provinceFiles, realmOf, square, type Province } from './fixtures.ts';
import { AC, TIMEOUT, importShapes, none, shapeImport, shapesOf } from './helpers.ts';
import { anchorOf, cell, decodeLayer, inside, pointText, regionAt, rowIn } from './shapes.ts';

describe(`${AC[5]} four provinces grouped into two realms in each of four periods`, () => {
  it(`${AC[5]} give one anchor per realm and period, inside that realm's union in that period`, () => {
    const layer = decodeLayer(shapesOf(importShapes(shapeImport('geojson', provinceFiles(), { key: 'name', group_by: ['realm'] })), 'the four provinces'), 'the four provinces');
    const failures: string[] = [];
    FOUR_PERIODS.forEach(({ from }, p) => {
      for (const realm of REALMS) {
        const members = (Object.keys(PROVINCES) as Province[]).filter((key) => realmOf(key, p) === realm);
        if (members.length === 0) continue;
        const rows = members.map((key) => rowIn(layer, regionAt(layer, key, from, 'the four provinces'), from)!);
        const found = rows.map((row) => anchorOf(layer, row, `${realm} in ${from}`, 'realm'));
        rows.forEach((row) => {
          const named = cell(layer, 'realm', row, `${realm} in ${from}`);
          if (named !== realm) failures.push(`a row of ${realm} in ${from} names the realm ${String(named)}`);
        });
        const distinct = [...new Set(found.map(pointText))];
        if (distinct.length !== 1) failures.push(`${realm} in ${from} has ${distinct.length} anchors, ${distinct.join(', ')}, not one`);
        if (!members.some((key) => inside([square(PROVINCES[key])], found[0]!))) failures.push(`${realm}'s anchor in ${from}, ${pointText(found[0]!)}, is outside its union of ${members.join(', ')}`);
      }
    });
    none(failures, 'the realm anchors');
  }, TIMEOUT);
});

import { availableParallelism, loadavg } from 'node:os';
import { describe, expect, it } from 'vitest';
import { COUNTRY, PLACE_ROWS, countRingPositions, countryFiles, countryPlaces, placesTable } from './fixtures.ts';
import { AC, TIMEOUT, geoCheck, importShapes, inconclusive, labels, none, shapeImport, shapesOf, topology, within, type Verdict } from './helpers.ts';

const IMPORT_LIMIT_MS = 10_000;
const CHECKS_LIMIT_MS = 2_000;
const verdictFailures = (name: string, v: Verdict): string[] => (v.passed ? [] : [`${name} fails the country: ${v.failures.slice(0, 5).join(' | ')}`]);

describe(`${AC[9]} one country's province-level units at 1:10m across four period files`, () => {
  it(`${AC[9]} import in under 10 s and the three checks on them run in under 2 s`, async () => {
    const files = countryFiles();
    const table = placesTable(countryPlaces());
    const positions = countRingPositions(files);
    const before = loadavg()[0]!;
    const answer = importShapes(shapeImport('geojson', files, { key: 'name', group_by: ['realm'] }));
    const layer = shapesOf(answer, 'the country');
    await geoCheck('geo.topology');
    const started = performance.now();
    const verdicts = [await topology(layer, { tiles: true }), await within(layer, table, PLACE_ROWS), await labels(layer)];
    const checksMs = performance.now() - started;
    const load = Math.max(before, loadavg()[0]!);
    const cores = availableParallelism();
    none(['geo.topology', 'geo.within', 'geo.labels'].flatMap((name, i) => verdictFailures(name, verdicts[i]!)), 'the three checks on the country');
    const reading = `import ${answer.ms.toFixed(0)} ms against ${IMPORT_LIMIT_MS} for ${COUNTRY.columns * COUNTRY.rows} units a period, ${positions} ring positions in 4 files; geo.topology, geo.within on ${COUNTRY.columns * COUNTRY.rows * 4} places and geo.labels ${checksMs.toFixed(0)} ms against ${CHECKS_LIMIT_MS}; one reading at load ${load.toFixed(2)} on ${cores} cores; the merge base has no geo import or geo checks, so it has no reading`;
    console.log(`${AC[9]}: ${reading}`);
    if (load > cores) inconclusive(`the machine was loaded: ${reading}`);
    expect(answer.ms < IMPORT_LIMIT_MS && checksMs < CHECKS_LIMIT_MS, reading).toBe(true);
  }, TIMEOUT);
});

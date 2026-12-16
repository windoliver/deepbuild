import { describe, expect, it } from 'vitest';
import { failsNaming, none } from '../945/helpers.ts';
import {
  PLANTED_CELLS_FEATURE, PLANTED_CELLS_KIND, availableCellsKinds, cellsCoverageOf, cellsExamples, cellsKindsOf, plantedCellsShow, world,
} from './helpers.ts';
import { KIND_REGISTRY, LEAST, MODULE, cellsUsesOf, partReportFailures, unusedFailures } from './judges.ts';

describe(`AC1 #1979.27ce26d3 coverage fails a kind of ${MODULE} no example uses`, () => {
  it(`AC1 #1979.27ce26d3 a planted kind added to ${MODULE} with no example fails coverage, naming the kind`, () => {
    const examples = cellsExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    const used = examples.map((e) => ({ name: e.name, uses: cellsUsesOf(e.document) }));
    const shipped = cellsKindsOf(world(), 'the build as shipped');
    expect(shipped.kinds.map((k) => k.name), `the build as shipped holds no ${PLANTED_CELLS_KIND}`).not.toContain(PLANTED_CELLS_KIND);
    const honest = cellsCoverageOf(world(), 'the installed ladder on the build as shipped');
    none(partReportFailures(availableCellsKinds(shipped), used, honest), `the ${MODULE} part's coverage on the build as shipped`);
    expect([honest.verdict, honest.uncovered], `the ${MODULE} part's coverage passes on the build as shipped`).toEqual(['PASS', []]);

    const bin = plantedCellsShow();
    const planted = cellsKindsOf(world({ bin }), `the build with ${PLANTED_CELLS_FEATURE}`);
    expect(planted.kinds.filter((k) => k.name === PLANTED_CELLS_KIND), `the build with ${PLANTED_CELLS_FEATURE} lists ${PLANTED_CELLS_KIND} once, an available ${KIND_REGISTRY} kind of the ${MODULE} module`).toEqual([{ name: PLANTED_CELLS_KIND, module: MODULE, available: true }]);
    expect(availableCellsKinds(planted), `the planted build's available kinds of ${MODULE} are the shipped build's and ${PLANTED_CELLS_KIND}`).toEqual([...availableCellsKinds(shipped), PLANTED_CELLS_KIND].sort());
    const report = cellsCoverageOf(world({ bin }), `the installed ladder on the build with ${PLANTED_CELLS_FEATURE}`);
    expect([report.verdict, report.uncovered], `the ${MODULE} part's coverage fails on that build, naming ${PLANTED_CELLS_KIND} and nothing else`).toEqual(['FAIL', [PLANTED_CELLS_KIND]]);
    none(partReportFailures(availableCellsKinds(planted), used, report), `the ${MODULE} part's coverage on the build with ${PLANTED_CELLS_FEATURE}`);
    failsNaming(unusedFailures(availableCellsKinds(planted), used), [PLANTED_CELLS_KIND, 'no cells example uses it'], `the build whose ${MODULE} module holds a kind no example uses`);
  });
});

import { describe, expect, it } from 'vitest';
import { failsNaming, none } from '../945/helpers.ts';
import {
  PLANTED_DATA_FEATURE, PLANTED_DATA_KIND, availableDataKinds, dataCoverageOf, dataExamples, dataKindsOf, plantedDataShow, world,
} from './helpers.ts';
import { KIND_REGISTRY, LEAST, MODULE, dataUsesOf, partReportFailures, unusedFailures } from './judges.ts';

describe(`AC1 #1978.b1284ad8 coverage fails a kind of ${MODULE} no example uses`, () => {
  it(`AC1 #1978.b1284ad8 a planted kind added to ${MODULE} with no example fails coverage, naming the kind`, () => {
    const examples = dataExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    const used = examples.map((e) => ({ name: e.name, uses: dataUsesOf(e.document) }));
    const shipped = dataKindsOf(world(), 'the build as shipped');
    expect(shipped.kinds.map((k) => k.name), `the build as shipped holds no ${PLANTED_DATA_KIND}`).not.toContain(PLANTED_DATA_KIND);
    const honest = dataCoverageOf(world(), 'the installed ladder on the build as shipped');
    none(partReportFailures(availableDataKinds(shipped), used, honest), `the ${MODULE} part's coverage on the build as shipped`);
    expect([honest.verdict, honest.uncovered], `the ${MODULE} part's coverage passes on the build as shipped`).toEqual(['PASS', []]);

    const bin = plantedDataShow();
    const planted = dataKindsOf(world({ bin }), `the build with ${PLANTED_DATA_FEATURE}`);
    expect(planted.kinds.filter((k) => k.name === PLANTED_DATA_KIND), `the build with ${PLANTED_DATA_FEATURE} lists ${PLANTED_DATA_KIND} once, an available ${KIND_REGISTRY} kind of the ${MODULE} module`).toEqual([{ name: PLANTED_DATA_KIND, module: MODULE, available: true }]);
    expect(availableDataKinds(planted), `the planted build's available kinds of ${MODULE} are the shipped build's and ${PLANTED_DATA_KIND}`).toEqual([...availableDataKinds(shipped), PLANTED_DATA_KIND].sort());
    const report = dataCoverageOf(world({ bin }), `the installed ladder on the build with ${PLANTED_DATA_FEATURE}`);
    expect([report.verdict, report.uncovered], `the ${MODULE} part's coverage fails on that build, naming ${PLANTED_DATA_KIND} and nothing else`).toEqual(['FAIL', [PLANTED_DATA_KIND]]);
    none(partReportFailures(availableDataKinds(planted), used, report), `the ${MODULE} part's coverage on the build with ${PLANTED_DATA_FEATURE}`);
    failsNaming(unusedFailures(availableDataKinds(planted), used), [PLANTED_DATA_KIND, 'no data example uses it'], `the build whose ${MODULE} module holds a kind no example uses`);
  });
});

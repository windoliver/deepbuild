import { describe, expect, it } from 'vitest';
import { none } from '../945/helpers.ts';
import { PLANTED_SKIN_BUILD, PLANTED_SKIN_FEATURE, plantedSkinShow, skinCoverageOf, skinUsers, world } from './helpers.ts';
import { FEATURES, LEAST, MODULE, partReportFailures } from './judges.ts';

describe(`AC1 #1078.ac05bff8 coverage fails a listed feature of ${MODULE} no example uses`, () => {
  it(`AC1 #1078.ac05bff8 a planted feature ${PLANTED_SKIN_FEATURE} added to the list with no example using it fails coverage, naming it`, () => {
    const used = skinUsers();
    expect(used.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    const shipped = skinCoverageOf(world(), 'the build as shipped');
    none(partReportFailures(FEATURES, used, shipped), `the ${MODULE} part's coverage on the build as shipped`);
    expect([shipped.verdict, shipped.uncovered], `the ${MODULE} part's coverage passes on the build as shipped`).toEqual(['PASS', []]);

    const report = skinCoverageOf(world({ bin: plantedSkinShow() }), `the build with ${PLANTED_SKIN_BUILD}`);
    expect([report.verdict, report.uncovered], `the ${MODULE} part's coverage fails on that build, naming ${PLANTED_SKIN_FEATURE} and nothing else`).toEqual(['FAIL', [PLANTED_SKIN_FEATURE]]);
    none(partReportFailures([...FEATURES, PLANTED_SKIN_FEATURE], used, report), `the ${MODULE} part's coverage on the build with ${PLANTED_SKIN_BUILD}`);
  });
});

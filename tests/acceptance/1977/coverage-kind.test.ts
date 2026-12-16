import { describe, expect, it } from 'vitest';
import { failsNaming, none } from '../945/helpers.ts';
import {
  PLANTED_MOTION_FEATURE, PLANTED_MOTION_KIND, availableMotionKinds, motionCoverageOf, motionExamples, motionKindsOf, plantedMotionShow, world,
} from './helpers.ts';
import { KIND_REGISTRY, LEAST, MODULE, motionUsesOf, partReportFailures, unusedFailures } from './judges.ts';

describe(`AC1 #1977.c644fdcb coverage fails a kind of ${MODULE} no example uses`, () => {
  it(`AC1 #1977.c644fdcb a planted kind added to ${MODULE} with no example fails coverage, naming the kind`, () => {
    const examples = motionExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    const used = examples.map((e) => ({ name: e.name, uses: motionUsesOf(e.document) }));
    const shipped = motionKindsOf(world(), 'the build as shipped');
    expect(shipped.kinds.map((k) => k.name), `the build as shipped holds no ${PLANTED_MOTION_KIND}`).not.toContain(PLANTED_MOTION_KIND);
    const honest = motionCoverageOf(world(), 'the installed ladder on the build as shipped');
    none(partReportFailures(availableMotionKinds(shipped), used, honest), `the ${MODULE} part's coverage on the build as shipped`);
    expect([honest.verdict, honest.uncovered], `the ${MODULE} part's coverage passes on the build as shipped`).toEqual(['PASS', []]);

    const bin = plantedMotionShow();
    const planted = motionKindsOf(world({ bin }), `the build with ${PLANTED_MOTION_FEATURE}`);
    expect(planted.kinds.filter((k) => k.name === PLANTED_MOTION_KIND), `the build with ${PLANTED_MOTION_FEATURE} lists ${PLANTED_MOTION_KIND} once, an available ${KIND_REGISTRY} kind of the ${MODULE} module`).toEqual([{ name: PLANTED_MOTION_KIND, module: MODULE, available: true }]);
    expect(availableMotionKinds(planted), `the planted build's available kinds of ${MODULE} are the shipped build's and ${PLANTED_MOTION_KIND}`).toEqual([...availableMotionKinds(shipped), PLANTED_MOTION_KIND].sort());
    const report = motionCoverageOf(world({ bin }), `the installed ladder on the build with ${PLANTED_MOTION_FEATURE}`);
    expect([report.verdict, report.uncovered], `the ${MODULE} part's coverage fails on that build, naming ${PLANTED_MOTION_KIND} and nothing else`).toEqual(['FAIL', [PLANTED_MOTION_KIND]]);
    none(partReportFailures(availableMotionKinds(planted), used, report), `the ${MODULE} part's coverage on the build with ${PLANTED_MOTION_FEATURE}`);
    failsNaming(unusedFailures(availableMotionKinds(planted), used), [PLANTED_MOTION_KIND, `no ${MODULE} example uses it`], `the build whose ${MODULE} module holds a kind no example uses`);
  });
});

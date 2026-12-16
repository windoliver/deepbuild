import { describe, expect, it } from 'vitest';
import { failsNaming, none } from '../945/helpers.ts';
import {
  PLANTED_PHYSICS_FEATURE, PLANTED_PHYSICS_KIND, availablePhysicsKinds, physicsCoverageOf, physicsExamples, physicsKindsOf, plantedPhysicsShow, world,
} from './helpers.ts';
import { KIND_REGISTRY, LEAST, MODULE, partReportFailures, physicsUsesOf, unusedFailures } from './judges.ts';

describe(`AC1 #1075.ca0f6985 coverage fails a kind of ${MODULE} no example uses`, () => {
  it(`AC1 #1075.ca0f6985 a planted kind added to ${MODULE} with no example fails coverage, naming the kind`, () => {
    const examples = physicsExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    const used = examples.map((e) => ({ name: e.name, uses: physicsUsesOf(e.document) }));
    const shipped = physicsKindsOf(world(), 'the build as shipped');
    expect(availablePhysicsKinds(shipped), `the build as shipped holds no ${PLANTED_PHYSICS_KIND}`).not.toContain(PLANTED_PHYSICS_KIND);
    const honest = physicsCoverageOf(world(), 'the installed ladder on the build as shipped');
    none(partReportFailures(availablePhysicsKinds(shipped), used, honest), `the ${MODULE} part's coverage on the build as shipped`);
    expect([honest.verdict, honest.uncovered], `the ${MODULE} part's coverage passes on the build as shipped`).toEqual(['PASS', []]);

    const bin = plantedPhysicsShow();
    const planted = physicsKindsOf(world({ bin }), `the build with ${PLANTED_PHYSICS_FEATURE}`);
    expect(planted.kinds.filter((k) => k.name === PLANTED_PHYSICS_KIND), `the build with ${PLANTED_PHYSICS_FEATURE} lists ${PLANTED_PHYSICS_KIND} once, an available ${KIND_REGISTRY} kind of the ${MODULE} module`).toEqual([{ name: PLANTED_PHYSICS_KIND, module: MODULE, available: true }]);
    expect(availablePhysicsKinds(planted), `the planted build's available kinds of ${MODULE} are the shipped build's and ${PLANTED_PHYSICS_KIND}`).toEqual([...availablePhysicsKinds(shipped), PLANTED_PHYSICS_KIND].sort());
    const report = physicsCoverageOf(world({ bin }), `the installed ladder on the build with ${PLANTED_PHYSICS_FEATURE}`);
    expect([report.verdict, report.uncovered], `the ${MODULE} part's coverage fails on that build, naming ${PLANTED_PHYSICS_KIND} and nothing else`).toEqual(['FAIL', [PLANTED_PHYSICS_KIND]]);
    none(partReportFailures(availablePhysicsKinds(planted), used, report), `the ${MODULE} part's coverage on the build with ${PLANTED_PHYSICS_FEATURE}`);
    failsNaming(unusedFailures(availablePhysicsKinds(planted), used), [PLANTED_PHYSICS_KIND, `no ${MODULE} example uses it`], `the build whose ${MODULE} module holds a kind no example uses`);
  });
});

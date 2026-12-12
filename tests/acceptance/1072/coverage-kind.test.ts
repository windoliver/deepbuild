import { describe, expect, it } from 'vitest';
import { failsNaming, none } from '../945/helpers.ts';
import {
  AC, PLANTED_INPUT_FEATURE, PLANTED_INPUT_KIND, availableInputKinds, inputCoverageOf, inputExamples, inputKindsOf, plantedInputShow, world,
} from './helpers.ts';
import { CONTROL_REGISTRY, LEAST, MODULE, inputUsesOf, partReportFailures, unusedFailures } from './judges.ts';

describe(`${AC[1]} coverage fails a kind of ${MODULE} no example uses`, () => {
  it(`${AC[1]} a planted kind added to ${MODULE} with no example fails coverage, naming the kind`, () => {
    const examples = inputExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    const used = examples.map((e) => ({ name: e.name, uses: inputUsesOf(e.document) }));
    const shipped = inputKindsOf(world(), 'the build as shipped');
    expect(shipped.kinds.map((k) => k.name), `the build as shipped holds no ${PLANTED_INPUT_KIND}`).not.toContain(PLANTED_INPUT_KIND);
    const honest = inputCoverageOf(world(), 'the installed ladder on the build as shipped');
    none(partReportFailures(availableInputKinds(shipped), used, honest), `the ${MODULE} part's coverage on the build as shipped`);
    expect([honest.verdict, honest.uncovered], `the ${MODULE} part's coverage passes on the build as shipped`).toEqual(['PASS', []]);

    const bin = plantedInputShow();
    const planted = inputKindsOf(world({ bin }), `the build with ${PLANTED_INPUT_FEATURE}`);
    expect(planted.kinds.filter((k) => k.name === PLANTED_INPUT_KIND), `the build with ${PLANTED_INPUT_FEATURE} lists ${PLANTED_INPUT_KIND} once, an available ${CONTROL_REGISTRY} kind of the ${MODULE} module`).toEqual([{ name: PLANTED_INPUT_KIND, registry: CONTROL_REGISTRY, module: MODULE, available: true }]);
    expect(availableInputKinds(planted), `the planted build's available kinds of ${MODULE} are the shipped build's and ${PLANTED_INPUT_KIND}`).toEqual([...availableInputKinds(shipped), PLANTED_INPUT_KIND].sort());
    const report = inputCoverageOf(world({ bin }), `the installed ladder on the build with ${PLANTED_INPUT_FEATURE}`);
    expect([report.verdict, report.uncovered], `the ${MODULE} part's coverage fails on that build, naming ${PLANTED_INPUT_KIND} and nothing else`).toEqual(['FAIL', [PLANTED_INPUT_KIND]]);
    none(partReportFailures(availableInputKinds(planted), used, report), `the ${MODULE} part's coverage on the build with ${PLANTED_INPUT_FEATURE}`);
    failsNaming(unusedFailures(availableInputKinds(planted), used), [PLANTED_INPUT_KIND, 'no input example uses it'], `the build whose ${MODULE} module holds a kind no example uses`);
  });
});

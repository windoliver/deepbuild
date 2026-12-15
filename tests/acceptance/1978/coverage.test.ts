import { describe, expect, it } from 'vitest';
import { coverageOf, failsNaming, none } from '../945/helpers.ts';
import { availableDataKinds, dataCoverageOf, dataExamples, dataKindsOf, world } from './helpers.ts';
import { LEAST, MODULE, PART_ISSUE, dataUsesOf, partReportFailures, unusedFailures } from './judges.ts';

describe(`AC1 #1978.b1284ad8 every available kind of ${MODULE} is used by at least one ${MODULE} example`, () => {
  it(`AC1 #1978.b1284ad8 every available kind of ${MODULE} this core lists is used by at least one ${MODULE} example, by its stored document, and the ${MODULE} part's coverage report says so`, () => {
    const users = [{ name: 'data_01_a', uses: ['scale@1', 'axis@1'] }, { name: 'data_02_b', uses: ['marks@1'] }];
    failsNaming(unusedFailures(['marks@1', 'scale@1', 'vector_field@1', 'axis@1'], users), ['vector_field@1', 'no data example uses it'], 'a planted kind no example uses');
    failsNaming(partReportFailures(['marks@1', 'scale@1', 'axis@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'marks@1', examples: ['data_02_b'] }, { entry: 'scale@1', examples: ['data_01_a'] }] }), ['axis@1', 'no entry'], 'a planted report that leaves a kind out');
    failsNaming(partReportFailures(['scale@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'scale@1', examples: ['data_01_a'] }, { entry: 'rect@1', examples: [] }] }), ['rect@1', 'no available kind'], 'a planted report that counts another module\'s kind');
    failsNaming(partReportFailures(['scale@1', 'vector_field@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'scale@1', examples: ['data_01_a'] }, { entry: 'vector_field@1', examples: [] }] }), ['vector_field@1', 'uncovered'], 'a planted report that passes with a kind uncovered');
    none(partReportFailures(['scale@1', 'axis@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'scale@1', examples: ['data_01_a'] }, { entry: 'axis@1', examples: ['data_01_a'] }] }), 'a planted honest report');
    expect(dataUsesOf({ controls: { go: { kind: 'press' } }, items: { cam: { kind: 'camera@1' }, y: { kind: 'scale@1' }, dots: { kind: 'marks@1' }, x: { kind: 'scale@1' } } }), 'a document uses each distinct kind of its items, and no control counts').toEqual(['camera@1', 'marks@1', 'scale@1']);

    const examples = dataExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    const listing = dataKindsOf(world(), 'the build as shipped');
    expect(listing.modules, `${MODULE} is a canvas module on this core's digest`).toContain(MODULE);
    const expected = availableDataKinds(listing);
    expect(expected.length, `this core lists available kinds of ${MODULE}`).toBeGreaterThan(0);
    const used = examples.map((e) => ({ name: e.name, uses: dataUsesOf(e.document) }));
    none(unusedFailures(expected, used), `each available kind of ${MODULE}, against the ${MODULE} examples that use it`);
    const report = dataCoverageOf(world(), 'the installed ladder on the build as shipped');
    expect([report.moduleSet, report.part, report.issue], `the report is the ${MODULE} part's (#${PART_ISSUE}) on this core's digest`).toEqual([listing.moduleSet, MODULE, PART_ISSUE]);
    none(partReportFailures(expected, used, report), `the ${MODULE} part's coverage report`);
    expect([report.verdict, report.uncovered], `the ${MODULE} part's coverage passes with nothing uncovered`).toEqual(['PASS', []]);
    const ladder = coverageOf(world(), 'the installed ladder on the build as shipped');
    expect(ladder.modules.find((m) => m.name === MODULE), `the ladder's coverage report still lists ${MODULE} as covered by its own part, #${PART_ISSUE}`).toEqual({ name: MODULE, state: 'part', issue: PART_ISSUE });
  });
});

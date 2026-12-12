import { describe, expect, it } from 'vitest';
import { coverageOf, failsNaming, none } from '../945/helpers.ts';
import { AC, availableInputKinds, inputCoverageOf, inputExamples, inputKindsOf, world } from './helpers.ts';
import { LEAST, MODULE, PART_ISSUE, inputUsesOf, partReportFailures, unusedFailures } from './judges.ts';

describe(`${AC[1]} every available kind of ${MODULE} is used by at least one ${MODULE} example`, () => {
  it(`${AC[1]} every available kind of ${MODULE} this core lists is used by at least one ${MODULE} example, by its stored document, and the ${MODULE} part's coverage report says so`, () => {
    const users = [{ name: 'input_01_a', uses: ['press', 'slider'] }, { name: 'input_02_b', uses: ['actions'] }];
    failsNaming(unusedFailures(['actions', 'press', 'scroll', 'slider'], users), ['scroll', 'no input example uses it'], 'a planted kind no example uses');
    failsNaming(partReportFailures(['actions', 'press', 'slider'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'actions', examples: ['input_02_b'] }, { entry: 'press', examples: ['input_01_a'] }] }), ['slider', 'no entry'], 'a planted report that leaves a kind out');
    failsNaming(partReportFailures(['press'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'press', examples: ['input_01_a'] }, { entry: 'rect@1', examples: [] }] }), ['rect@1', 'no available kind'], 'a planted report that counts another module\'s kind');
    failsNaming(partReportFailures(['press', 'scroll'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'press', examples: ['input_01_a'] }, { entry: 'scroll', examples: [] }] }), ['scroll', 'uncovered'], 'a planted report that passes with a kind uncovered');
    none(partReportFailures(['press', 'slider'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'press', examples: ['input_01_a'] }, { entry: 'slider', examples: ['input_01_a'] }] }), 'a planted honest report');
    expect(inputUsesOf({ controls: { go: { kind: 'press' }, aim: { kind: 'point' } }, items: { cam: { kind: 'camera@1' } } }), 'a document uses its controls\' kinds and its items\' kinds').toEqual(['camera@1', 'point', 'press']);

    const examples = inputExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    const listing = inputKindsOf(world(), 'the build as shipped');
    expect(listing.modules, `${MODULE} is a canvas module on this core's digest`).toContain(MODULE);
    const expected = availableInputKinds(listing);
    expect(expected.length, `this core lists available kinds of ${MODULE}`).toBeGreaterThan(0);
    const used = examples.map((e) => ({ name: e.name, uses: inputUsesOf(e.document) }));
    none(unusedFailures(expected, used), `each available kind of ${MODULE}, against the ${MODULE} examples that use it`);
    const report = inputCoverageOf(world(), 'the installed ladder on the build as shipped');
    expect([report.moduleSet, report.part, report.issue], `the report is the ${MODULE} part's (#${PART_ISSUE}) on this core's digest`).toEqual([listing.moduleSet, MODULE, PART_ISSUE]);
    none(partReportFailures(expected, used, report), `the ${MODULE} part's coverage report`);
    expect([report.verdict, report.uncovered], `the ${MODULE} part's coverage passes with nothing uncovered`).toEqual(['PASS', []]);
    const ladder = coverageOf(world(), 'the installed ladder on the build as shipped');
    expect(ladder.modules.find((m) => m.name === MODULE), `the ladder's coverage report still lists ${MODULE} as covered by its own part, #${PART_ISSUE}`).toEqual({ name: MODULE, state: 'part', issue: PART_ISSUE });
  });
});

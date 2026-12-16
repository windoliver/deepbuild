import { describe, expect, it } from 'vitest';
import { coverageOf, failsNaming, none } from '../945/helpers.ts';
import { availableCellsKinds, cellsCoverageOf, cellsExamples, cellsKindsOf, world } from './helpers.ts';
import { LEAST, MODULE, PART_ISSUE, cellsUsesOf, partReportFailures, unusedFailures } from './judges.ts';

describe(`AC1 #1979.27ce26d3 every available kind of ${MODULE} is used by at least one ${MODULE} example`, () => {
  it(`AC1 #1979.27ce26d3 every available kind of ${MODULE} this core lists is used by at least one ${MODULE} example, by its stored document, and the ${MODULE} part's coverage report says so`, () => {
    const users = [{ name: 'cells_01_a', uses: ['cells@1', 'logic@1'] }, { name: 'cells_02_b', uses: ['cells@1', 'text@1'] }];
    failsNaming(unusedFailures(['cells@1', 'cells.planted@1'], users), ['cells.planted@1', 'no cells example uses it'], 'a planted kind no example uses');
    failsNaming(partReportFailures(['cells@1'], users, { verdict: 'PASS', uncovered: [], entries: [] }), ['cells@1', 'no entry'], 'a planted report that leaves a kind out');
    failsNaming(partReportFailures(['cells@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'cells@1', examples: ['cells_01_a', 'cells_02_b'] }, { entry: 'rect@1', examples: [] }] }), ['rect@1', 'no available kind'], 'a planted report that counts another module\'s kind');
    failsNaming(partReportFailures(['cells@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'cells@1', examples: ['cells_01_a'] }] }), ['cells@1', 'use it'], 'a planted report that leaves a user out');
    failsNaming(partReportFailures(['cells@1', 'cells.planted@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'cells@1', examples: ['cells_01_a', 'cells_02_b'] }, { entry: 'cells.planted@1', examples: [] }] }), ['cells.planted@1', 'uncovered'], 'a planted report that passes with a kind uncovered');
    none(partReportFailures(['cells@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'cells@1', examples: ['cells_01_a', 'cells_02_b'] }] }), 'a planted honest report');
    expect(cellsUsesOf({ controls: { go: { kind: 'press' } }, items: { rules: { kind: 'logic@1' }, board: { kind: 'cells@1' }, score: { kind: 'text@1' }, log: { kind: 'cells@1' } } }), 'a document uses each distinct kind of its items, and no control counts').toEqual(['cells@1', 'logic@1', 'text@1']);

    const examples = cellsExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    const listing = cellsKindsOf(world(), 'the build as shipped');
    expect(listing.modules, `${MODULE} is a canvas module on this core's digest`).toContain(MODULE);
    const expected = availableCellsKinds(listing);
    expect(expected.length, `this core lists available kinds of ${MODULE}`).toBeGreaterThan(0);
    const used = examples.map((e) => ({ name: e.name, uses: cellsUsesOf(e.document) }));
    none(unusedFailures(expected, used), `each available kind of ${MODULE}, against the ${MODULE} examples that use it`);
    const report = cellsCoverageOf(world(), 'the installed ladder on the build as shipped');
    expect([report.moduleSet, report.part, report.issue], `the report is the ${MODULE} part's (#${PART_ISSUE}) on this core's digest`).toEqual([listing.moduleSet, MODULE, PART_ISSUE]);
    none(partReportFailures(expected, used, report), `the ${MODULE} part's coverage report`);
    expect([report.verdict, report.uncovered], `the ${MODULE} part's coverage passes with nothing uncovered`).toEqual(['PASS', []]);
    const ladder = coverageOf(world(), 'the installed ladder on the build as shipped');
    expect(ladder.modules.find((m) => m.name === MODULE), `the ladder's coverage report still lists ${MODULE} as covered by its own part, #${PART_ISSUE}`).toEqual({ name: MODULE, state: 'part', issue: PART_ISSUE });
  });
});

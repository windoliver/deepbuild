import { describe, expect, it } from 'vitest';
import { coverageOf, failsNaming, none } from '../945/helpers.ts';
import { availableMotionKinds, motionCoverageOf, motionExamples, motionKindsOf, world } from './helpers.ts';
import { LEAST, MODULE, PART_ISSUE, motionUsesOf, partReportFailures, unusedFailures } from './judges.ts';

describe(`AC1 #1977.c644fdcb every available kind of ${MODULE} is used by at least one ${MODULE} example`, () => {
  it(`AC1 #1977.c644fdcb every available kind of ${MODULE} this core lists is used by at least one ${MODULE} example, by its stored document, and the ${MODULE} part's coverage report says so`, () => {
    const users = [{ name: 'motion_01_a', uses: ['cues@1', 'arrange@1'] }, { name: 'motion_02_b', uses: ['motion.other@1'] }];
    failsNaming(unusedFailures(['motion.other@1', 'cues@1', 'motion.unused@1', 'arrange@1'], users), ['motion.unused@1', 'no motion example uses it'], 'a planted kind no example uses');
    failsNaming(partReportFailures(['motion.other@1', 'cues@1', 'arrange@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'motion.other@1', examples: ['motion_02_b'] }, { entry: 'cues@1', examples: ['motion_01_a'] }] }), ['arrange@1', 'no entry'], 'a planted report that leaves a kind out');
    failsNaming(partReportFailures(['cues@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'cues@1', examples: ['motion_01_a'] }, { entry: 'rect@1', examples: [] }] }), ['rect@1', 'no available kind'], 'a planted report that counts another module\'s kind');
    failsNaming(partReportFailures(['cues@1', 'motion.unused@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'cues@1', examples: ['motion_01_a'] }, { entry: 'motion.unused@1', examples: [] }] }), ['motion.unused@1', 'uncovered'], 'a planted report that passes with a kind uncovered');
    none(partReportFailures(['cues@1', 'arrange@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'cues@1', examples: ['motion_01_a'] }, { entry: 'arrange@1', examples: ['motion_01_a'] }] }), 'a planted honest report');
    expect(motionUsesOf({ controls: { go: { kind: 'press' } }, items: { cam: { kind: 'camera@1' }, y: { kind: 'cues@1' }, box: { kind: 'rect@1' }, x: { kind: 'cues@1' } } }), 'a document uses each distinct kind of its items, and no control counts').toEqual(['camera@1', 'cues@1', 'rect@1']);

    const examples = motionExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    const listing = motionKindsOf(world(), 'the build as shipped');
    expect(listing.modules, `${MODULE} is a canvas module on this core's digest`).toContain(MODULE);
    const expected = availableMotionKinds(listing);
    expect(expected.length, `this core lists available kinds of ${MODULE}`).toBeGreaterThan(0);
    const used = examples.map((e) => ({ name: e.name, uses: motionUsesOf(e.document) }));
    none(unusedFailures(expected, used), `each available kind of ${MODULE}, against the ${MODULE} examples that use it`);
    const report = motionCoverageOf(world(), 'the installed ladder on the build as shipped');
    expect([report.moduleSet, report.part, report.issue], `the report is the ${MODULE} part's (#${PART_ISSUE}) on this core's digest`).toEqual([listing.moduleSet, MODULE, PART_ISSUE]);
    none(partReportFailures(expected, used, report), `the ${MODULE} part's coverage report`);
    expect([report.verdict, report.uncovered], `the ${MODULE} part's coverage passes with nothing uncovered`).toEqual(['PASS', []]);
    const ladder = coverageOf(world(), 'the installed ladder on the build as shipped');
    expect(ladder.modules.find((m) => m.name === MODULE), `the ladder's coverage report still lists ${MODULE} as covered by its own part, #${PART_ISSUE}`).toEqual({ name: MODULE, state: 'part', issue: PART_ISSUE });
  });
});

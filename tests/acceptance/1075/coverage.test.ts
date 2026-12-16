import { describe, expect, it } from 'vitest';
import { coverageOf, failsNaming, none } from '../945/helpers.ts';
import { availablePhysicsKinds, physicsCoverageOf, physicsExamples, physicsKindsOf, world } from './helpers.ts';
import { LEAST, MODULE, PART_ISSUE, listedBodyKinds, partReportFailures, physicsUsesOf, unusedFailures } from './judges.ts';

describe(`AC1 #1075.ca0f6985 every available kind of ${MODULE} is used by at least one ${MODULE} example`, () => {
  it(`AC1 #1075.ca0f6985 every available kind of ${MODULE} this core lists is used by at least one ${MODULE} example, by its stored document, and the ${MODULE} part's coverage report says so`, () => {
    const users = [{ name: 'physics_01_a', uses: ['body@1.static', 'body@1.dynamic'] }, { name: 'physics_02_b', uses: ['body@1.character'] }];
    failsNaming(unusedFailures(['body@1.character', 'body@1.static', 'body@1.vehicle', 'body@1.dynamic'], users), ['body@1.vehicle', 'no physics example uses it'], 'a planted kind no example uses');
    failsNaming(partReportFailures(['body@1.character', 'body@1.static', 'body@1.dynamic'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'body@1.character', examples: ['physics_02_b'] }, { entry: 'body@1.static', examples: ['physics_01_a'] }] }), ['body@1.dynamic', 'no entry'], 'a planted report that leaves a kind out');
    failsNaming(partReportFailures(['body@1.static'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'body@1.static', examples: ['physics_01_a'] }, { entry: 'rect@1', examples: [] }] }), ['rect@1', 'no available kind'], 'a planted report that counts another module\'s kind');
    failsNaming(partReportFailures(['body@1.static', 'physics.unused@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'body@1.static', examples: ['physics_01_a'] }, { entry: 'physics.unused@1', examples: [] }] }), ['physics.unused@1', 'uncovered'], 'a planted report that passes with a kind uncovered');
    none(partReportFailures(['body@1.static', 'body@1.dynamic'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'body@1.static', examples: ['physics_01_a'] }, { entry: 'body@1.dynamic', examples: ['physics_01_a'] }] }), 'a planted honest report');
    expect(physicsUsesOf({
      controls: { go: { kind: 'press' } },
      items: { cam: { kind: 'camera@1' }, game: { kind: 'logic@1' }, box: { kind: 'rect@1' } },
      worlds: { pit: { kind: 'physics.world@1', bodies: { floor: { kind: 'static' }, ball: { kind: 'dynamic' }, puck: { kind: 'dynamic' } } } },
    }), 'a document uses each distinct kind of its items and each kind of body its worlds hold, and no control counts').toEqual(['body@1.dynamic', 'body@1.static', 'camera@1', 'logic@1', 'rect@1']);
    expect(listedBodyKinds([{ name: 'body@1.static', kind: 'static' }, { name: 'nav.reach', kind: 'check' }, { name: 'shape@1.from', kind: 'shape' }, { name: 'body@1.character', kind: 'character' }]), 'the kinds a module lists are its body kinds, not its checks or shape forms').toEqual(['body@1.character', 'body@1.static']);

    const examples = physicsExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    const listing = physicsKindsOf(world(), 'the build as shipped');
    expect(listing.modules, `${MODULE} is a canvas module on this core's digest`).toContain(MODULE);
    const expected = availablePhysicsKinds(listing);
    expect(expected.length, `this core lists available kinds of ${MODULE}`).toBeGreaterThan(0);
    const used = examples.map((e) => ({ name: e.name, uses: physicsUsesOf(e.document) }));
    none(unusedFailures(expected, used), `each available kind of ${MODULE}, against the ${MODULE} examples that use it`);
    const report = physicsCoverageOf(world(), 'the installed ladder on the build as shipped');
    expect([report.moduleSet, report.part, report.issue], `the report is the ${MODULE} part's (#${PART_ISSUE}) on this core's digest`).toEqual([listing.moduleSet, MODULE, PART_ISSUE]);
    none(partReportFailures(expected, used, report), `the ${MODULE} part's coverage report`);
    expect([report.verdict, report.uncovered], `the ${MODULE} part's coverage passes with nothing uncovered`).toEqual(['PASS', []]);
    const ladder = coverageOf(world(), 'the installed ladder on the build as shipped');
    expect(ladder.modules.find((m) => m.name === MODULE), `the ladder's coverage report still lists ${MODULE} as covered by its own part, #${PART_ISSUE}`).toEqual({ name: MODULE, state: 'part', issue: PART_ISSUE });
  });
});

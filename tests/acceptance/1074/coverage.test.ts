import { describe, expect, it } from 'vitest';
import { coverageOf, failsNaming, none } from '../945/helpers.ts';
import {
  PLANTED_NET_FEATURE, PLANTED_NET_KIND, availableNetKinds, netCoverageOf, netExamples, netKindsOf, plantedNetShow, world,
} from './helpers.ts';
import { KIND_REGISTRY, LEAST, MODULE, PART_ISSUE, netUsesOf, partReportFailures, unusedFailures } from './judges.ts';

describe(`AC1 #1074.e2eaefc2 every available kind of ${MODULE} is used by at least one ${MODULE} example, and coverage fails a kind no example uses`, () => {
  it(`AC1 #1074.e2eaefc2 every available kind of ${MODULE} this core lists is used by at least one ${MODULE} example, by its stored document, and the ${MODULE} part's coverage report says so`, () => {
    const users = [{ name: 'net_01_a', uses: ['logic@1', 'net@1'] }, { name: 'net_02_b', uses: ['logic@1', 'net.server@1'] }];
    failsNaming(unusedFailures(['net@1', 'net.server@1', 'net.planted@1'], users), ['net.planted@1', 'no net example uses it'], 'a planted kind no example uses');
    failsNaming(partReportFailures(['net@1', 'net.server@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'net@1', examples: ['net_01_a'] }] }), ['net.server@1', 'no entry'], 'a planted report that leaves a kind out');
    failsNaming(partReportFailures(['net@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'net@1', examples: ['net_01_a'] }, { entry: 'logic@1', examples: ['net_01_a', 'net_02_b'] }] }), ['logic@1', 'no available kind'], 'a planted report that counts another module\'s kind');
    failsNaming(partReportFailures(['net@1', 'net.planted@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'net@1', examples: ['net_01_a'] }, { entry: 'net.planted@1', examples: [] }] }), ['net.planted@1', 'uncovered'], 'a planted report that passes with a kind uncovered');
    failsNaming(partReportFailures(['net@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'net@1', examples: ['net_01_a', 'net_02_b'] }] }), ['net@1', 'net_02_b'], 'a planted report that names an example that doesn\'t use the kind');
    none(partReportFailures(['net@1', 'net.server@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'net@1', examples: ['net_01_a'] }, { entry: 'net.server@1', examples: ['net_02_b'] }] }), 'a planted honest report');
    expect(netUsesOf({ controls: { go: { kind: 'press' } }, items: { cam: { kind: 'camera@1' }, match: { kind: 'net@1' }, game: { kind: 'logic@1' }, rematch: { kind: 'net@1' } } }), 'a document uses each distinct kind of its items, and no control counts').toEqual(['camera@1', 'logic@1', 'net@1']);

    const examples = netExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    const listing = netKindsOf(world(), 'the build as shipped');
    expect(listing.modules, `${MODULE} is a canvas module on this core's digest`).toContain(MODULE);
    const expected = availableNetKinds(listing);
    expect(expected.length, `this core lists available kinds of ${MODULE}`).toBeGreaterThan(0);
    const used = examples.map((e) => ({ name: e.name, uses: netUsesOf(e.document) }));
    none(unusedFailures(expected, used), `each available kind of ${MODULE}, against the ${MODULE} examples that use it`);
    const report = netCoverageOf(world(), 'the installed ladder on the build as shipped');
    expect([report.moduleSet, report.part, report.issue], `the report is the ${MODULE} part's (#${PART_ISSUE}) on this core's digest`).toEqual([listing.moduleSet, MODULE, PART_ISSUE]);
    none(partReportFailures(expected, used, report), `the ${MODULE} part's coverage report`);
    expect([report.verdict, report.uncovered], `the ${MODULE} part's coverage passes with nothing uncovered`).toEqual(['PASS', []]);
    const ladder = coverageOf(world(), 'the installed ladder on the build as shipped');
    expect(ladder.modules.find((m) => m.name === MODULE), `the ladder's coverage report lists ${MODULE} as covered by its own part, #${PART_ISSUE}`).toEqual({ name: MODULE, state: 'part', issue: PART_ISSUE });
  });

  it(`AC1 #1074.e2eaefc2 a planted kind added to ${MODULE} with no example fails coverage, naming the kind`, () => {
    const examples = netExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    const used = examples.map((e) => ({ name: e.name, uses: netUsesOf(e.document) }));
    const shipped = netKindsOf(world(), 'the build as shipped');
    expect(shipped.kinds.map((k) => k.name), `the build as shipped holds no ${PLANTED_NET_KIND}`).not.toContain(PLANTED_NET_KIND);

    const bin = plantedNetShow();
    const planted = netKindsOf(world({ bin }), `the build with ${PLANTED_NET_FEATURE}`);
    expect(planted.kinds.filter((k) => k.name === PLANTED_NET_KIND), `the build with ${PLANTED_NET_FEATURE} lists ${PLANTED_NET_KIND} once, an available ${KIND_REGISTRY} kind of the ${MODULE} module`).toEqual([{ name: PLANTED_NET_KIND, module: MODULE, available: true }]);
    expect(availableNetKinds(planted), `the planted build's available kinds of ${MODULE} are the shipped build's and ${PLANTED_NET_KIND}`).toEqual([...availableNetKinds(shipped), PLANTED_NET_KIND].sort());
    const report = netCoverageOf(world({ bin }), `the installed ladder on the build with ${PLANTED_NET_FEATURE}`);
    expect([report.verdict, report.uncovered], `the ${MODULE} part's coverage fails on that build, naming ${PLANTED_NET_KIND} and nothing else`).toEqual(['FAIL', [PLANTED_NET_KIND]]);
    none(partReportFailures(availableNetKinds(planted), used, report), `the ${MODULE} part's coverage on the build with ${PLANTED_NET_FEATURE}`);
  });
});

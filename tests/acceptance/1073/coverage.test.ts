import { describe, expect, it } from 'vitest';
import { coverageOf, failsNaming, none } from '../945/helpers.ts';
import {
  PLANTED_MEDIA_FEATURE, PLANTED_MEDIA_KIND, availableMediaKinds, mediaCoverageOf, mediaExamples, mediaKindsOf, plantedMediaShow, world,
} from './helpers.ts';
import { KIND_REGISTRY, LEAST, MODULE, PART_ISSUE, mediaUsesOf, partReportFailures, unusedFailures } from './judges.ts';

describe(`AC1 #1073.64021e01 every available kind of ${MODULE} is used by at least one ${MODULE} example, and coverage fails a kind no example uses`, () => {
  it(`AC1 #1073.64021e01 every available kind of ${MODULE} this core lists is used by at least one ${MODULE} example, by its stored document, and the ${MODULE} part's coverage report says so`, () => {
    const users = [{ name: 'media_01_a', uses: ['logic@1', 'media.strip@1'] }, { name: 'media_02_b', uses: ['cut.words@1', 'logic@1'] }];
    failsNaming(unusedFailures(['cut.words@1', 'media.strip@1', 'media.planted@1'], users), ['media.planted@1', 'no media example uses it'], 'a planted kind no example uses');
    failsNaming(partReportFailures(['cut.words@1', 'media.strip@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'media.strip@1', examples: ['media_01_a'] }] }), ['cut.words@1', 'no entry'], 'a planted report that leaves a kind out');
    failsNaming(partReportFailures(['media.strip@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'media.strip@1', examples: ['media_01_a'] }, { entry: 'logic@1', examples: ['media_01_a', 'media_02_b'] }] }), ['logic@1', 'no available kind'], 'a planted report that counts another module\'s kind');
    failsNaming(partReportFailures(['media.strip@1', 'media.planted@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'media.strip@1', examples: ['media_01_a'] }, { entry: 'media.planted@1', examples: [] }] }), ['media.planted@1', 'uncovered'], 'a planted report that passes with a kind uncovered');
    failsNaming(partReportFailures(['media.strip@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'media.strip@1', examples: ['media_01_a', 'media_02_b'] }] }), ['media.strip@1', 'media_02_b'], 'a planted report that names an example that doesn\'t use the kind');
    none(partReportFailures(['cut.words@1', 'media.strip@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'cut.words@1', examples: ['media_02_b'] }, { entry: 'media.strip@1', examples: ['media_01_a'] }] }), 'a planted honest report');
    expect(mediaUsesOf({ strips: { bed: { kind: 'media.strip@1' } }, items: { cam: { kind: 'camera@1' }, bell: { kind: 'media.strip@1' }, game: { kind: 'logic@1' }, gong: { kind: 'media.strip@1' } } }), 'a document uses each distinct kind of its items, and nothing outside its items counts').toEqual(['camera@1', 'logic@1', 'media.strip@1']);

    const examples = mediaExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    const listing = mediaKindsOf(world(), 'the build as shipped');
    expect(listing.modules, `${MODULE} is a canvas module on this core's digest`).toContain(MODULE);
    const expected = availableMediaKinds(listing);
    expect(expected.length, `this core lists available kinds of ${MODULE}`).toBeGreaterThan(0);
    const used = examples.map((e) => ({ name: e.name, uses: mediaUsesOf(e.document) }));
    none(unusedFailures(expected, used), `each available kind of ${MODULE}, against the ${MODULE} examples that use it`);
    const report = mediaCoverageOf(world(), 'the installed ladder on the build as shipped');
    expect([report.moduleSet, report.part, report.issue], `the report is the ${MODULE} part's (#${PART_ISSUE}) on this core's digest`).toEqual([listing.moduleSet, MODULE, PART_ISSUE]);
    none(partReportFailures(expected, used, report), `the ${MODULE} part's coverage report`);
    expect([report.verdict, report.uncovered], `the ${MODULE} part's coverage passes with nothing uncovered`).toEqual(['PASS', []]);
    const ladder = coverageOf(world(), 'the installed ladder on the build as shipped');
    expect(ladder.modules.find((m) => m.name === MODULE), `the ladder's coverage report lists ${MODULE} as covered by its own part, #${PART_ISSUE}`).toEqual({ name: MODULE, state: 'part', issue: PART_ISSUE });
  });

  it(`AC1 #1073.64021e01 a planted kind added to ${MODULE} with no example fails coverage, naming the kind`, () => {
    const examples = mediaExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    const used = examples.map((e) => ({ name: e.name, uses: mediaUsesOf(e.document) }));
    const shipped = mediaKindsOf(world(), 'the build as shipped');
    expect(shipped.kinds.map((k) => k.name), `the build as shipped holds no ${PLANTED_MEDIA_KIND}`).not.toContain(PLANTED_MEDIA_KIND);

    const bin = plantedMediaShow();
    const planted = mediaKindsOf(world({ bin }), `the build with ${PLANTED_MEDIA_FEATURE}`);
    expect(planted.kinds.filter((k) => k.name === PLANTED_MEDIA_KIND), `the build with ${PLANTED_MEDIA_FEATURE} lists ${PLANTED_MEDIA_KIND} once, an available ${KIND_REGISTRY} kind of the ${MODULE} module`).toEqual([{ name: PLANTED_MEDIA_KIND, module: MODULE, available: true }]);
    expect(availableMediaKinds(planted), `the planted build's available kinds of ${MODULE} are the shipped build's and ${PLANTED_MEDIA_KIND}`).toEqual([...availableMediaKinds(shipped), PLANTED_MEDIA_KIND].sort());
    const report = mediaCoverageOf(world({ bin }), `the installed ladder on the build with ${PLANTED_MEDIA_FEATURE}`);
    expect([report.verdict, report.uncovered], `the ${MODULE} part's coverage fails on that build, naming ${PLANTED_MEDIA_KIND} and nothing else`).toEqual(['FAIL', [PLANTED_MEDIA_KIND]]);
    none(partReportFailures(availableMediaKinds(planted), used, report), `the ${MODULE} part's coverage on the build with ${PLANTED_MEDIA_FEATURE}`);
  });
});

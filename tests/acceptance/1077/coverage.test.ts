import { describe, expect, it } from 'vitest';
import { coverageOf, failsNaming, none } from '../945/helpers.ts';
import {
  PLANTED_SCENE3D_FEATURE, PLANTED_SCENE3D_KIND, availableScene3dKinds, plantedScene3dShow, scene3dCoverageOf, scene3dExamples, scene3dKindsOf, world,
} from './helpers.ts';
import { KIND_REGISTRY, LEAST, MODULE, PART_ISSUE, partReportFailures, scene3dUsesOf, unusedFailures } from './judges.ts';

describe(`AC1 #1077.ecc1bf8b every available kind of ${MODULE} is used by at least one ${MODULE} example, and coverage fails a kind no example uses`, () => {
  it(`AC1 #1077.ecc1bf8b every available kind of ${MODULE} this core lists is used by at least one ${MODULE} example, by its stored document, and the ${MODULE} part's coverage report says so`, () => {
    const users = [{ name: 'scene3d_01_a', uses: ['camera@1', 'mark.box@1', 'sky@1'] }, { name: 'scene3d_02_b', uses: ['logic@1', 'light.sun@1', 'mark.box@1'] }];
    failsNaming(unusedFailures(['mark.box@1', 'sky@1', 'light.sun@1', 'cutaway@1'], users), ['cutaway@1', 'no scene3d example uses it'], 'a planted kind no example uses');
    failsNaming(partReportFailures(['mark.box@1', 'sky@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'mark.box@1', examples: ['scene3d_01_a', 'scene3d_02_b'] }] }), ['sky@1', 'no entry'], 'a planted report that leaves a kind out');
    failsNaming(partReportFailures(['sky@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'sky@1', examples: ['scene3d_01_a'] }, { entry: 'logic@1', examples: ['scene3d_02_b'] }] }), ['logic@1', 'no available kind'], 'a planted report that counts another module\'s kind');
    failsNaming(partReportFailures(['sky@1', 'cutaway@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'sky@1', examples: ['scene3d_01_a'] }, { entry: 'cutaway@1', examples: [] }] }), ['cutaway@1', 'uncovered'], 'a planted report that passes with a kind uncovered');
    failsNaming(partReportFailures(['sky@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'sky@1', examples: ['scene3d_01_a', 'scene3d_02_b'] }] }), ['sky@1', 'scene3d_02_b'], 'a planted report that names an example that doesn\'t use the kind');
    none(partReportFailures(['mark.box@1', 'sky@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'mark.box@1', examples: ['scene3d_01_a', 'scene3d_02_b'] }, { entry: 'sky@1', examples: ['scene3d_01_a'] }] }), 'a planted honest report');
    expect(scene3dUsesOf({ controls: { go: { kind: 'press' } }, items: { cam: { kind: 'camera@1' }, crate: { kind: 'mark.box@1' }, game: { kind: 'logic@1' }, lid: { kind: 'mark.box@1' } } }), 'a document uses each distinct kind of its items, and no control counts').toEqual(['camera@1', 'logic@1', 'mark.box@1']);

    const examples = scene3dExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    const listing = scene3dKindsOf(world(), 'the build as shipped');
    expect(listing.modules, `${MODULE} is a canvas module on this core's digest`).toContain(MODULE);
    const expected = availableScene3dKinds(listing);
    expect(expected.length, `this core lists available kinds of ${MODULE}`).toBeGreaterThan(0);
    const used = examples.map((e) => ({ name: e.name, uses: scene3dUsesOf(e.document) }));
    none(unusedFailures(expected, used), `each available kind of ${MODULE}, against the ${MODULE} examples that use it`);
    const report = scene3dCoverageOf(world(), 'the installed ladder on the build as shipped');
    expect([report.moduleSet, report.part, report.issue], `the report is the ${MODULE} part's (#${PART_ISSUE}) on this core's digest`).toEqual([listing.moduleSet, MODULE, PART_ISSUE]);
    none(partReportFailures(expected, used, report), `the ${MODULE} part's coverage report`);
    expect([report.verdict, report.uncovered], `the ${MODULE} part's coverage passes with nothing uncovered`).toEqual(['PASS', []]);
    const ladder = coverageOf(world(), 'the installed ladder on the build as shipped');
    expect(ladder.modules.find((m) => m.name === MODULE), `the ladder's coverage report lists ${MODULE} as covered by its own part, #${PART_ISSUE}`).toEqual({ name: MODULE, state: 'part', issue: PART_ISSUE });
  });

  it(`AC1 #1077.ecc1bf8b a planted kind added to ${MODULE} with no example fails coverage, naming the kind`, () => {
    const examples = scene3dExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    const used = examples.map((e) => ({ name: e.name, uses: scene3dUsesOf(e.document) }));
    const shipped = scene3dKindsOf(world(), 'the build as shipped');
    expect(shipped.kinds.map((k) => k.name), `the build as shipped holds no ${PLANTED_SCENE3D_KIND}`).not.toContain(PLANTED_SCENE3D_KIND);

    const bin = plantedScene3dShow();
    const planted = scene3dKindsOf(world({ bin }), `the build with ${PLANTED_SCENE3D_FEATURE}`);
    expect(planted.kinds.filter((k) => k.name === PLANTED_SCENE3D_KIND), `the build with ${PLANTED_SCENE3D_FEATURE} lists ${PLANTED_SCENE3D_KIND} once, an available ${KIND_REGISTRY} kind of the ${MODULE} module`).toEqual([{ name: PLANTED_SCENE3D_KIND, module: MODULE, available: true }]);
    expect(availableScene3dKinds(planted), `the planted build's available kinds of ${MODULE} are the shipped build's and ${PLANTED_SCENE3D_KIND}`).toEqual([...availableScene3dKinds(shipped), PLANTED_SCENE3D_KIND].sort());
    const report = scene3dCoverageOf(world({ bin }), `the installed ladder on the build with ${PLANTED_SCENE3D_FEATURE}`);
    expect([report.verdict, report.uncovered], `the ${MODULE} part's coverage fails on that build, naming ${PLANTED_SCENE3D_KIND} and nothing else`).toEqual(['FAIL', [PLANTED_SCENE3D_KIND]]);
    none(partReportFailures(availableScene3dKinds(planted), used, report), `the ${MODULE} part's coverage on the build with ${PLANTED_SCENE3D_FEATURE}`);
  });
});

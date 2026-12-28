import { describe, expect, it } from 'vitest';
import { coverageOf, failsNaming, none } from '../945/helpers.ts';
import {
  PLANTED_EFFECTS_FEATURE, PLANTED_EFFECTS_KIND, availableEffectsKinds, effectsCoverageOf, effectsExamples, effectsKindsOf, plantedEffectsShow, world,
} from './helpers.ts';
import { KIND_REGISTRY, LEAST, MODULE, PART_ISSUE, effectsUsesOf, partReportFailures, unusedFailures } from './judges.ts';

describe(`AC1 #1071.8b4680d4 every available kind of ${MODULE} is used by at least one ${MODULE} example, and coverage fails a kind no example uses`, () => {
  it(`AC1 #1071.8b4680d4 every available kind of ${MODULE} this core lists is used by at least one ${MODULE} example, by its stored document, and the ${MODULE} part's coverage report says so`, () => {
    const users = [{ name: 'effects_01_a', uses: ['gpu.pass@1', 'logic@1'] }, { name: 'effects_02_b', uses: ['paint.layer@1'] }];
    failsNaming(unusedFailures(['gpu.pass@1', 'paint.layer@1', 'gpu.compute@1'], users), ['gpu.compute@1', 'no effects example uses it'], 'a planted kind no example uses');
    failsNaming(partReportFailures(['gpu.pass@1', 'paint.layer@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'gpu.pass@1', examples: ['effects_01_a'] }] }), ['paint.layer@1', 'no entry'], 'a planted report that leaves a kind out');
    failsNaming(partReportFailures(['gpu.pass@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'gpu.pass@1', examples: ['effects_01_a'] }, { entry: 'rect@1', examples: [] }] }), ['rect@1', 'no available kind'], 'a planted report that counts another module\'s kind');
    failsNaming(partReportFailures(['gpu.pass@1', 'gpu.compute@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'gpu.pass@1', examples: ['effects_01_a'] }, { entry: 'gpu.compute@1', examples: [] }] }), ['gpu.compute@1', 'uncovered'], 'a planted report that passes with a kind uncovered');
    failsNaming(partReportFailures(['gpu.pass@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'gpu.pass@1', examples: ['effects_01_a', 'effects_02_b'] }] }), ['gpu.pass@1', 'effects_02_b'], 'a planted report that names an example that doesn\'t use the kind');
    none(partReportFailures(['gpu.pass@1', 'paint.layer@1'], users, { verdict: 'PASS', uncovered: [], entries: [{ entry: 'gpu.pass@1', examples: ['effects_01_a'] }, { entry: 'paint.layer@1', examples: ['effects_02_b'] }] }), 'a planted honest report');
    expect(effectsUsesOf({ controls: { go: { kind: 'press' } }, items: { cam: { kind: 'camera@1' }, tint: { kind: 'gpu.pass@1' }, game: { kind: 'logic@1' }, glow: { kind: 'gpu.pass@1' } } }), 'a document uses each distinct kind of its items, and no control counts').toEqual(['camera@1', 'gpu.pass@1', 'logic@1']);

    const examples = effectsExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    const listing = effectsKindsOf(world(), 'the build as shipped');
    expect(listing.modules, `${MODULE} is a canvas module on this core's digest`).toContain(MODULE);
    const expected = availableEffectsKinds(listing);
    expect(expected.length, `this core lists available kinds of ${MODULE}`).toBeGreaterThan(0);
    const used = examples.map((e) => ({ name: e.name, uses: effectsUsesOf(e.document) }));
    none(unusedFailures(expected, used), `each available kind of ${MODULE}, against the ${MODULE} examples that use it`);
    const report = effectsCoverageOf(world(), 'the installed ladder on the build as shipped');
    expect([report.moduleSet, report.part, report.issue], `the report is the ${MODULE} part's (#${PART_ISSUE}) on this core's digest`).toEqual([listing.moduleSet, MODULE, PART_ISSUE]);
    none(partReportFailures(expected, used, report), `the ${MODULE} part's coverage report`);
    expect([report.verdict, report.uncovered], `the ${MODULE} part's coverage passes with nothing uncovered`).toEqual(['PASS', []]);
    const ladder = coverageOf(world(), 'the installed ladder on the build as shipped');
    expect(ladder.modules.find((m) => m.name === MODULE), `the ladder's coverage report lists ${MODULE} as covered by its own part, #${PART_ISSUE}`).toEqual({ name: MODULE, state: 'part', issue: PART_ISSUE });
  });

  it(`AC1 #1071.8b4680d4 a planted kind added to ${MODULE} with no example fails coverage, naming the kind`, () => {
    const examples = effectsExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    const used = examples.map((e) => ({ name: e.name, uses: effectsUsesOf(e.document) }));
    const shipped = effectsKindsOf(world(), 'the build as shipped');
    expect(shipped.kinds.map((k) => k.name), `the build as shipped holds no ${PLANTED_EFFECTS_KIND}`).not.toContain(PLANTED_EFFECTS_KIND);

    const bin = plantedEffectsShow();
    const planted = effectsKindsOf(world({ bin }), `the build with ${PLANTED_EFFECTS_FEATURE}`);
    expect(planted.kinds.filter((k) => k.name === PLANTED_EFFECTS_KIND), `the build with ${PLANTED_EFFECTS_FEATURE} lists ${PLANTED_EFFECTS_KIND} once, an available ${KIND_REGISTRY} kind of the ${MODULE} module`).toEqual([{ name: PLANTED_EFFECTS_KIND, module: MODULE, available: true }]);
    expect(availableEffectsKinds(planted), `the planted build's available kinds of ${MODULE} are the shipped build's and ${PLANTED_EFFECTS_KIND}`).toEqual([...availableEffectsKinds(shipped), PLANTED_EFFECTS_KIND].sort());
    const report = effectsCoverageOf(world({ bin }), `the installed ladder on the build with ${PLANTED_EFFECTS_FEATURE}`);
    expect([report.verdict, report.uncovered], `the ${MODULE} part's coverage fails on that build, naming ${PLANTED_EFFECTS_KIND} and nothing else`).toEqual(['FAIL', [PLANTED_EFFECTS_KIND]]);
    none(partReportFailures(availableEffectsKinds(planted), used, report), `the ${MODULE} part's coverage on the build with ${PLANTED_EFFECTS_FEATURE}`);
  });
});

import { describe, expect, it } from 'vitest';
import {
  AC, INSTALLED_GALLERY, PLANTED_KIND, PLANTED_KIND_FEATURE, batchesOf, coverageOf, examplesOf, expectedEntries, failsNaming, firstParty, listingOf, none,
  plantedKindShow, useTemp,
} from './helpers.ts';
import { firstTwelveFailures, usedFailures } from './judges.ts';

const temp = useTemp();

describe(`${AC[4]} coverage fails a kind no example uses`, () => {
  it(`${AC[4]} a planted kind added to the logic module with no example fails coverage, naming the kind`, () => {
    failsNaming(usedFailures([PLANTED_KIND], [], []), [PLANTED_KIND, 'no example uses it'], 'a planted kind and a ladder with no examples');
    const examples = examplesOf(INSTALLED_GALLERY, {}, 'the installed gallery');
    none(firstTwelveFailures(examples.map((e) => e.name)), 'the installed ladder');
    const batches = batchesOf(INSTALLED_GALLERY);
    const shipped = listingOf({}, 'the build as shipped');
    expect(shipped.kinds.map((k) => k.name), `the build as shipped holds no ${PLANTED_KIND}`).not.toContain(PLANTED_KIND);
    const honest = coverageOf({}, 'the installed ladder on the build as shipped');
    none(usedFailures(expectedEntries(shipped, batches, firstParty()).all, examples, honest.entries), 'coverage on the build as shipped');
    expect([honest.verdict, honest.uncovered], 'coverage passes on the build as shipped').toEqual(['PASS', []]);

    const bin = plantedKindShow(temp('bin'));
    const planted = listingOf({ bin }, `the build with ${PLANTED_KIND_FEATURE}`);
    expect(planted.kinds.find((k) => k.name === PLANTED_KIND), `the build with ${PLANTED_KIND_FEATURE} lists ${PLANTED_KIND} as an available kind of the logic module`).toEqual({ name: PLANTED_KIND, module: 'logic', available: true });
    const report = coverageOf({ bin }, `the installed ladder on the build with ${PLANTED_KIND_FEATURE}`);
    expect([report.verdict, report.uncovered], `coverage fails on that build, naming ${PLANTED_KIND} and nothing else`).toEqual(['FAIL', [PLANTED_KIND]]);
    const plantedExamples = examplesOf(INSTALLED_GALLERY, { bin }, `the installed gallery on the build with ${PLANTED_KIND_FEATURE}`);
    failsNaming(usedFailures(expectedEntries(planted, batches, firstParty()).all, plantedExamples, report.entries), [PLANTED_KIND, 'no example uses it'], 'the build whose logic module holds a kind no example uses');
  });
});

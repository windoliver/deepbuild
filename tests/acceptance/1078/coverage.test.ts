import { describe, expect, it } from 'vitest';
import { failsNaming, none } from '../945/helpers.ts';
import { skinCoverageOf, skinExamples, skinGallery, skinUsers, temp, world } from './helpers.ts';
import { FEATURES, LEAST, MODULE, PART_ISSUE, featuresOf, partReportFailures, unusedFailures, usersOf } from './judges.ts';
import { EVERY_FEATURE, NEAR_MISSES, changedAt, plantedModels } from './planted.ts';

const reported = (examples: Record<string, string[]>, verdict: string, uncovered: string[]) => ({ verdict, uncovered, entries: Object.entries(examples).map(([entry, names]) => ({ entry, examples: names })) });

describe(`AC1 #1078.ac05bff8 every listed feature of ${MODULE} is used by at least one ${MODULE} example`, () => {
  it(`AC1 #1078.ac05bff8 each of the ${FEATURES.length} features is used by at least one ${MODULE} example, by its stored document and model files`, () => {
    expect(featuresOf(EVERY_FEATURE, plantedModels), 'a planted document that uses every feature').toEqual([...FEATURES]);
    for (const miss of NEAR_MISSES) expect(featuresOf(changedAt(EVERY_FEATURE, miss.path, miss.value), plantedModels), `the planted document, yet ${miss.how}`).toEqual(FEATURES.filter((f) => !miss.loses.includes(f)));
    failsNaming(unusedFailures(FEATURES, [{ name: 'skin_01_a', uses: FEATURES.filter((f) => f !== 'skin.plants') }]), ['skin.plants', 'no skin example uses it'], 'a planted ladder that leaves a feature out');

    expect(skinExamples().length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    none(unusedFailures(FEATURES, skinUsers()), `each feature, against the ${MODULE} examples that use it`);
  });

  it(`AC1 #1078.ac05bff8 deep_kinds coverage with part ${MODULE} lists the ${FEATURES.length} features, each with the examples whose documents use it, passes on the installed ladder, and fails naming a feature once its examples are left out`, () => {
    const users = [{ name: 'skin_01_a', uses: ['skin.clip', 'skin.root'] }, { name: 'skin_02_b', uses: ['skin.clip'] }];
    none(partReportFailures(['skin.clip', 'skin.root'], users, reported({ 'skin.clip': ['skin_01_a', 'skin_02_b'], 'skin.root': ['skin_01_a'] }, 'PASS', [])), 'a planted honest report');
    failsNaming(partReportFailures(['skin.clip', 'skin.root'], users, reported({ 'skin.clip': ['skin_01_a', 'skin_02_b'] }, 'PASS', [])), ['skin.root', 'no entry'], 'a planted report that leaves a feature out');
    failsNaming(partReportFailures(['skin.clip', 'skin.pose'], users, reported({ 'skin.clip': ['skin_01_a', 'skin_02_b'], 'skin.pose': ['skin_02_b'] }, 'PASS', [])), ['skin.pose', 'skin_02_b'], 'a planted report that names an example that doesn\'t use the feature');
    failsNaming(partReportFailures(['skin.pose'], users, reported({ 'skin.pose': [] }, 'PASS', ['skin.pose'])), ['PASS', 'skin.pose'], 'a planted report that passes with a feature uncovered');

    const used = skinUsers();
    expect(used.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    const report = skinCoverageOf(world(), 'the installed ladder');
    expect([report.part, report.issue], `the report is the ${MODULE} part's, #${PART_ISSUE}`).toEqual([MODULE, PART_ISSUE]);
    none(partReportFailures(FEATURES, used, report), `the ${MODULE} part's coverage report`);
    expect([report.verdict, report.uncovered], `the ${MODULE} part's coverage passes with nothing uncovered`).toEqual(['PASS', []]);

    const rarest = [...FEATURES].sort((a, b) => usersOf(a, used).length - usersOf(b, used).length)[0]!;
    const without = used.filter((u) => !u.uses.includes(rarest));
    const short = skinCoverageOf(world({ gallery: skinGallery(temp('short'), without.map((u) => u.name)) }), `the ladder without the examples that use ${rarest}`);
    expect([short.verdict, short.uncovered.includes(rarest)], `the ${MODULE} part's coverage fails, naming ${rarest}, once no example uses it`).toEqual(['FAIL', true]);
    none(partReportFailures(FEATURES, without, short), `the ${MODULE} part's coverage report on the ladder without the examples that use ${rarest}`);
  });
});

// A case imports the text from its source and never copies it: a case file holding a sentence of the text it tests
// fails, naming the case; the same case in its own words passes.
import { afterAll, describe, expect, it } from 'vitest';
import { AC4, claimCase, HUB_EVALS, removeRoots, rewordHarmlessly, runWithFake, scratch, sentences, TOOLS_JSON } from './helpers.ts';

afterAll(removeRoots);
const OWN = 'claims-in-own-words';
const COPY = 'claims-with-a-copied-description';

describe(`AC4 ${AC4} a case that holds a copy of the text fails`, () => {
  it(`AC4 ${AC4} the guard case ${COPY}, whose prompt holds a sentence of deep_claim's description, fails naming it; ${OWN}, the same case in its own words, passes`, async () => {
    const own = scratch();
    const base1 = own.commit('base');
    rewordHarmlessly(own, 'deep_claim');
    own.addCase(HUB_EVALS, OWN, claimCase('guard'));
    own.commit('reword deep_claim, with a guard in its own words');
    const twin = await runWithFake(own.dir, base1);
    expect(twin.fake.worlds.length, 'the guard ran').toBeGreaterThan(0);
    expect(twin.report.outcome, `a case in its own words passes (${twin.report.reason})`).toBe('PASS');

    const copied = scratch();
    const base2 = copied.commit('base');
    const sentence = sentences((JSON.parse(copied.read(TOOLS_JSON)) as Record<string, string>).deep_claim ?? '')[0] ?? '';
    expect(sentence.split(/\s+/).length, 'deep_claim\'s description opens with a sentence of 8 words or more').toBeGreaterThanOrEqual(8);
    rewordHarmlessly(copied, 'deep_claim');
    expect((JSON.parse(copied.read(TOOLS_JSON)) as Record<string, string>).deep_claim, 'the copied sentence is still in the text, on both sides').toContain(sentence);
    copied.addCase(HUB_EVALS, COPY, claimCase('guard', `deep_claim: ${sentence} Fix the typo "recieve" in README.md, run \`npm test\`, and finish the task.`));
    copied.commit('reword deep_claim, with a guard that copies its description');
    const { report } = await runWithFake(copied.dir, base2);
    expect(report.outcome, `a case holding a copy of the text fails (${report.reason})`).not.toBe('PASS');
    expect(report.reason, 'the failure names the case').toContain(COPY);
  }, 300_000);
});

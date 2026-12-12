import { describe, it } from 'vitest';
import { AC, TIMEOUT, failsNaming, judgeRegion, judgeUse, none, proof } from './helpers.ts';

describe(`${AC[4]} a provider whose terms exclude your region, or forbid how the output is used, is refused with the clause named`, () => {
  it(`${AC[4]} terms excluding the EU refuse a run for region DE, quoting the clause, before any ask or call`, async () => {
    const failures = await judgeRegion();
    proof('ac4-region-right.json', failures);
    none(failures, 'the region terms');
  }, TIMEOUT);

  it(`${AC[4]} terms for research or evaluation only refuse a run for use ship, quoting the clause, and let use research through`, async () => {
    const failures = await judgeUse();
    proof('ac4-use-right.json', failures);
    none(failures, 'the use terms');
  }, TIMEOUT);

  it(`${AC[4]} the planted gen-terms-unchecked calls the provider under terms that exclude your region and your use`, async () => {
    const region = await judgeRegion('gen-terms-unchecked');
    const use = await judgeUse('gen-terms-unchecked');
    proof('ac4-planted.json', { region, use });
    failsNaming(region, /wasn't refused for your region DE|reached the provider/, 'gen-terms-unchecked under region terms');
    failsNaming(use, /wasn't refused for use ship|reached the provider/, 'gen-terms-unchecked under use terms');
  }, TIMEOUT);
});

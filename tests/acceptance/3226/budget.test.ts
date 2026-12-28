import { describe, expect, it } from 'vitest';
import { TIMEOUT, audited, checkMs, crowd, inconclusive, mergeBaseShow, notReferenceMac, sceneCheck, useBuild, useFolders } from './helpers.ts';

const ID = '#3226.5104c23d';
const bin = useBuild();
const folder = useFolders();

describe(`${ID} the audit's budget`, () => {
  it(`${ID} on the reference Mac, compared with the merge base, the scene audit of 1,000 parts takes at most 500 ms`, () => {
    const after = checkMs(audited(bin(), folder(), { doc: crowd(1000), check: sceneCheck() }, 'a thousand parts'));
    const before = checkMs(audited(mergeBaseShow(), folder(), { doc: crowd(1000), check: sceneCheck() }, 'a thousand parts on the merge base'));
    console.log(`#3226 budget: ${after} ms after, ${before} ms on the merge base, for 1,000 parts`);
    const off = notReferenceMac();
    if (off) inconclusive(`the budget is read on the reference Mac, and this machine is ${off}`);
    expect(after, 'the audit of 1,000 parts reads its time').not.toBeNaN();
    expect(after, 'the audit of 1,000 parts takes at most 500 ms').toBeLessThanOrEqual(500);
  }, TIMEOUT);
});

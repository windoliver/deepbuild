import { describe, it } from 'vitest';
import { AC, TIMEOUT, failsNaming, judgeCharacter, none, proof } from './helpers.ts';

describe(`${AC[1]} a generated character arrives as a mesh asset by hash with made_by and the paid-plan license, kept only once the Khronos validator passes`, () => {
  it(`${AC[1]} the character is kept by hash with made_by and LicenseRef-hosted-paid-plan, and an invalid delivery fails asset.validate naming its code and pointer, keeping nothing`, async () => {
    const failures = await judgeCharacter();
    proof('ac1-right.json', failures);
    none(failures, 'the generated character');
  }, TIMEOUT);

  it(`${AC[1]} the planted gen-keeps-invalid keeps a mesh the validator fails`, async () => {
    const failures = await judgeCharacter('gen-keeps-invalid');
    proof('ac1-planted.json', failures);
    failsNaming(failures, /fails the Khronos glTF Validator|was kept where an item could name it/, 'gen-keeps-invalid');
  }, TIMEOUT);
});

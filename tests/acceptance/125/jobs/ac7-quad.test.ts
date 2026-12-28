import { describe, it } from 'vitest';
import { AC, TIMEOUT, failsNaming, none, proof } from './helpers.ts';
import { judgeQuad } from './judges.ts';

describe(`${AC[7]} a rig job on a mesh with quad ratio under 0.85 is refused before the call, naming the ratio and remesh in quad mode, spending nothing; its quad twin goes ahead`, () => {
  it(`${AC[7]} the rig on a mesh with quad ratio 0.25 fails mesh.quad_ratio naming 0.25 and remesh quad with no call, reserve, charge or ask; the quad grid's rig is done`, async () => {
    const failures = await judgeQuad();
    proof('ac7-right.json', failures);
    none(failures, 'the rig input check');
  }, TIMEOUT);

  it(`${AC[7]} the planted gen-rig-unchecked rigs the low-quad mesh at the provider`, async () => {
    const failures = await judgeQuad('gen-rig-unchecked');
    proof('ac7-planted.json', failures);
    failsNaming(failures, /quad ratio 0\.25 reached the provider|isn't refused by the input check mesh\.quad_ratio/, 'gen-rig-unchecked');
  }, TIMEOUT);
});

import { describe, it } from 'vitest';
import { AC, TIMEOUT, none, proof } from './helpers.ts';
import { judgeKinds } from './judges.ts';

describe(`${AC[9]} deep_job lists every generation kind with its tools; a second mesh tool joins, a second mesh registration is refused naming the kind and its holder`, () => {
  it(`${AC[9]} mesh, texture, rig, animate and drawing are listed by deepbuild/meshgen with gen-hosted@1.0.0 at their prices, gen-second@1.0.0 joins mesh, and test/meshgen-rival is refused naming mesh and deepbuild/meshgen`, async () => {
    const failures = await judgeKinds();
    proof('ac9-right.json', failures);
    none(failures, 'the generation kinds');
  }, TIMEOUT);
});

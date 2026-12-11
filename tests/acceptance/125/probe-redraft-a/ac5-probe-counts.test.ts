import { join } from 'node:path';
import { describe, it } from 'vitest';
import { failsNaming, none, useDir, useGpu } from '../../423/helpers.ts';
import { AC5, PLANTED, SET, TIMEOUT, countFailures, fetchModel, probeEach, validatorInfo, type Fetched } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

async function sampleCountFailures(planted?: typeof PLANTED): Promise<string[]> {
  const fetched: Fetched[] = [];
  for (const [i, model] of SET.models.entries()) fetched.push(await fetchModel(model, join(dir(), 'samples', String(i))));
  const entries = probeEach(gpu(), join(dir(), 'out'), fetched, planted);
  const failures: string[] = [];
  for (const [i, f] of fetched.entries()) failures.push(...countFailures(f.model, await validatorInfo(f), entries[i]!));
  return failures;
}

describe(`${AC5} the mesh probe gives the Khronos glTF Validator's counts`, () => {
  it(`${AC5} the probe of each CC0 or CC BY Khronos sample at the pinned commit gives the validator's triangles, vertices, UV sets, materials and animations`, async () => {
    none(await sampleCountFailures(), `each of the ${SET.models.length} pinned samples' probe counts equal the validator's info`);
  }, TIMEOUT);

  it(`${AC5} a planted probe that counts a mesh once per node that places it fails on SimpleMeshes, whose two nodes place one mesh`, async () => {
    failsNaming(await sampleCountFailures(PLANTED), ['SimpleMeshes: probe.mesh.triangles'], `the probe under --planted ${PLANTED}`);
  }, TIMEOUT);
});

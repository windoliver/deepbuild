import { describe, expect, it } from 'vitest';
import { failsNaming, none } from '../../423/helpers.ts';
import { probeCall, runGpu, type Planted } from '../../435/import/helpers.ts';
import { AC, MODELS, TIMEOUT, countFailures, meshesPlacedTwice, placeModel, probeEntries, useDir, useGpu, validatorCounts, type Placed } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

async function probeAgainstValidator(placed: Placed[], planted?: string): Promise<string[]> {
  const replies = runGpu(gpu(), dir(), placed.map((p) => probeCall({ [p.sha]: p.path })), planted as Planted | undefined).replies;
  const entries = probeEntries(replies, placed);
  const failures: string[] = [];
  for (const p of placed) failures.push(...countFailures(p.model.name, entries.get(p.model.name)!, await validatorCounts(p)));
  return failures;
}

describe(`${AC[5]} the mesh probe's counts against the Khronos glTF Validator's on the CC0 and CC BY sample models`, () => {
  it(`${AC[5]} the probe of each of the ${MODELS.length} pinned CC0 or CC BY Khronos sample models gives the validator's triangles, vertices, UV sets, materials and animations`, async () => {
    const placed: Placed[] = [];
    for (const m of MODELS) placed.push(await placeModel(m, dir()));
    none(await probeAgainstValidator(placed), `the probe's counts equal the validator's info on all ${placed.length} models`);
  }, TIMEOUT);

  it(`${AC[5]} a planted probe that counts a mesh once per node that places it fails on the models that place a mesh twice, naming the triangles`, async () => {
    const placed: Placed[] = [];
    for (const m of MODELS) { const p = await placeModel(m, dir()); if (meshesPlacedTwice(p)) placed.push(p); }
    expect(placed.length, 'the pinned set holds models that place one mesh from more than one node').toBeGreaterThan(0);
    failsNaming(await probeAgainstValidator(placed, 'probe-counts-instances'), ['probe.mesh.triangles'], 'the probe under probe-counts-instances');
  }, TIMEOUT);
});

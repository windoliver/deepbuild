import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { failsNaming, none, useDir, useGpu } from '../../423/helpers.ts';
import { AC5, COUNTS_INSTANCES, SAMPLES, TIMEOUT, countFailures, layOut, placedMoreThanOnce, probeEach, validatorCounts, type Laid } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

async function laidOut(): Promise<Laid[]> {
  const laid: Laid[] = [];
  for (const [i, model] of SAMPLES.models.entries()) laid.push(await layOut(model, join(dir(), String(i))));
  return laid;
}

async function failuresOf(laid: Laid[], entries: ReturnType<typeof probeEach>): Promise<string[]> {
  const failures: string[] = [];
  for (const [i, l] of laid.entries()) failures.push(...countFailures(l.model.name, entries[i]!, await validatorCounts(l)));
  return failures;
}

describe(`${AC5} the mesh probe gives the counts the Khronos glTF Validator reports`, () => {
  it(`${AC5} the probe of each of the ${SAMPLES.models.length} CC0 or CC BY Khronos sample models gives the validator's triangles, vertices, UV sets, materials and animations`, async () => {
    const laid = await laidOut();
    none(await failuresOf(laid, probeEach(gpu(), dir(), laid)), `the probe's counts of the ${laid.length} models at ${SAMPLES.commit.slice(0, 10)}`);
  }, TIMEOUT);

  it(`${AC5} a planted probe that counts a mesh once per node that places it fails on each sample that places a mesh more than once, naming its triangles`, async () => {
    const twice = (await laidOut()).filter(placedMoreThanOnce);
    expect(twice.map((l) => l.model.name), 'the samples that place a mesh by more than one node').toContain('SimpleMeshes');
    const failures = await failuresOf(twice, probeEach(gpu(), dir(), twice, COUNTS_INSTANCES));
    for (const l of twice) failsNaming(failures.filter((f) => f.startsWith(`${l.model.name}:`)), ['probe.mesh.triangles'], `${l.model.name} under ${String(COUNTS_INSTANCES)}`);
  }, TIMEOUT);
});

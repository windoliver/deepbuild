import { describe, expect, it } from 'vitest';
import {
  AC, DOC, TIMEOUT, answersAt, binOf, failsNaming, footprint, handle, none, probeHandles, played, rectangleFailures, sceneDoc, shadeParams, useBuilds, useTemp,
  type Handles, type JsonObject, type ShowPlanted,
} from './helpers.ts';
import { CUBE_EXTRA, cubeItems } from './fixtures.ts';
import { ASKER_WRITES, asker } from './programs.ts';

const ID = AC[1];
useBuilds(['show']);
const temp = useTemp();

const COT60 = 1 / Math.sqrt(3);
const WANT = {
  sun45: { x0: 1, x1: 3, z0: 0, z1: 1, area: 2 },
  sun60: { x0: COT60, x1: 1 + 2 * COT60, z0: 0, z1: 1, area: 1 + COT60 },
};

function cubeDoc(evidence: string, program: { bytes: Buffer }): JsonObject {
  return sceneDoc(evidence, { title: 'Cube under two suns', span: '1s', items: cubeItems(), extra: CUBE_EXTRA, logic: { asker: { program, params: shadeParams(2, ASKER_WRITES) } } });
}
function footprints(planted?: ShowPlanted): string[] {
  const bin = binOf('show');
  const evidence = temp();
  const h: Handles = probeHandles(bin, evidence, cubeDoc(evidence, asker('cube_probe', [], 2)), 'the cube');
  const cube = handle(h, 'cube', 'the cube');
  const lights = ['sun45', 'sun60'] as const;
  const program = asker('cube_footprints', [lights.map((l) => footprint(handle(h, l, 'the cube'), cube))], 2);
  const run = played(bin, evidence, DOC(1), cubeDoc(evidence, program), 2, 'the cube under two suns', { regions: true, ...(planted ? { planted } : {}) });
  const answers = answersAt(run.steps, 1, 'asker', 2, 'the cube under two suns');
  expect(answers.length, 'step 1 reads the answers to both of step 0\'s footprints').toBe(2);
  return lights.flatMap((l, i) => rectangleFailures(answers[i]!, WANT[l], 1e-9, `light ${l}: the footprint of cube on the floor y = 0`));
}

describe(`${ID} a cube's shadow under a sun is its drawn triangles projected along the sun's rays onto the floor`, () => {
  it(`${ID} the 45° sun casts x 1 to 3, z 0 to 1, area 2.000 m², and the 60° sun x 0.577 to 2.155, area 1.577 m², within 1e-9 m`, () => {
    none(footprints(), 'the real service\'s footprints');
  }, TIMEOUT);

  it(`${ID} a planted service that projects straight down answers x 0 to 1 and fails, naming the light and the area`, () => {
    failsNaming(footprints('shade_projects_straight_down'), [/light sun45/, /area 1\.0+ m²/], 'shade_projects_straight_down');
  }, TIMEOUT);
});

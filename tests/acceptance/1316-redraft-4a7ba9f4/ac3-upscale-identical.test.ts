import { describe, expect, it } from 'vitest';
import { RUNS, khronos, requireReferenceMac, useDir, useGpu, type SampleName } from '../1316/helpers.ts';
import { sameEveryRunUnderUpscale } from './helpers.ts';

const ID = 'AC3 #1316.4a7ba9f4';
const bin = useGpu();
const dir = useDir();

describe(`${ID} environment-lit textured glTF frames under upscale frame history are byte-identical from run to run`, () => {
  it(`${ID} SheenChair and DispersionTest, drawn by a view3d call that is not an export under a look with history upscale, an environment-lit sky@1 and a sun, give the same final and linear bytes at frame 0 in ${RUNS} fresh deep-gpu run processes each`, async () => {
    const machine = requireReferenceMac();
    const out = dir();
    const problems: string[] = [];
    for (const name of ['SheenChair', 'DispersionTest'] as SampleName[]) {
      const f = await khronos(name, out);
      const problem = sameEveryRunUnderUpscale(bin(), out, f, RUNS);
      if (problem) problems.push(problem);
    }
    expect(problems, `on ${machine}:\n${problems.join('\n')}`).toEqual([]);
  }, 900_000);
});

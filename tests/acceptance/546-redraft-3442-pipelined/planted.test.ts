import { describe, expect, it } from 'vitest';
import { ARRAYS, TAG, TEST_MS, firstWrongDraw, isObject, live, logicBin, pipelinedByCheck, play, prebuild, show, unitsPiece, wrongText, type Frame } from './helpers.ts';

prebuild(() => { logicBin(); });

async function run(planted: boolean): Promise<Frame[]> {
  const l = live(logicBin(), planted ? ['pipeline_draws_before_step_ends'] : []);
  try {
    return await play(l, unitsPiece());
  } finally { l.stop(); }
}

const hashOf = (f: Frame, name: string): string | undefined => {
  const d = f.drawn[name];
  return isObject(d) && typeof d['hash'] === 'string' ? d['hash'] : undefined;
};

describe(`${TAG} a planted pipeline that draws a step's arrays before the step ends`, () => {
  it(`${TAG} every frame of the pipelined 600-unit item draws its arrays as the due step left them, and the planted pipeline that draws before the step ends fails, naming the first frame and the array`, async () => {
    expect(pipelinedByCheck(unitsPiece()), 'check says the 30 Hz item with only linear and hold writes runs pipelined').toBe(true);
    const honest = await run(false);
    const honestWrong = firstWrongDraw(honest);
    expect(honestWrong, `the pipelined run draws each step's arrays only once it ends: ${wrongText(honestWrong)}`).toBeNull();

    const planted = await run(true);
    const wrong = firstWrongDraw(planted);
    expect(wrong, 'the judgement fails the planted pipeline that draws a step\'s arrays before the step ends').not.toBeNull();
    const named = `${TAG}: ${wrongText(wrong)}`;
    console.log(named);
    expect(named, 'the failure names the first frame').toMatch(/frame \d+ /);
    expect(wrong!.arrays.length, `the failure names an array: ${named}`).toBeGreaterThan(0);
    expect(wrong!.arrays.every((a) => (ARRAYS as readonly string[]).includes(a)), `the arrays it names are the item's: ${named}`).toBe(true);
    const twin = honest.find((f) => f.frame === wrong!.frame);
    expect(twin?.t, `the honest run played frame ${wrong!.frame} at the same time`).toBe(wrong!.t);
    const plantedAt = planted.find((f) => f.frame === wrong!.frame)!;
    const differing = wrong!.arrays.filter((a) => hashOf(plantedAt, a) !== hashOf(twin!, a));
    expect(differing, `at frame ${wrong!.frame}, deep-logic's own hash of a named array differs from the honest run's: ${show(wrong!.arrays.map((a) => [a, hashOf(plantedAt, a), hashOf(twin!, a)]))}`).not.toEqual([]);
  // deadline: builds and two runs of 240 frames; this only turns a hang into a failure
  }, TEST_MS);
});

import { describe, expect, it } from 'vitest';
import { AC, DOORWAY, FURNACE, TIMEOUT, disagreementWithReference, failsNaming, meanSquaredError, none, useRenders } from './helpers.ts';

const render = useRenders();
const REFERENCE = { samples: 16_384, guided: false, frame: 1 };
const GUIDED_128 = { samples: 128, guided: true, frame: 0 };
const UNGUIDED_128 = { samples: 128, guided: false, frame: 0 };
const GUIDED_1024 = { samples: 1024, guided: true, frame: 0 };

function theGuideShapesTheFrame(): void {
  expect(render(DOORWAY, GUIDED_128).hash, 'at 128 samples path.guiding draws the doorway room from other directions than BSDF sampling does').not.toBe(render(DOORWAY, UNGUIDED_128).hash);
}

describe('guided sampling against a 16,384-sample unguided reference', () => {
  it(`${AC[1]} the mean linear radiance of a 1,024-sample guided render of the white furnace and of the doorway room is within 3 standard errors of the reference`, () => {
    theGuideShapesTheFrame();
    none([FURNACE, DOORWAY].flatMap((scene) => disagreementWithReference(scene.name, render(scene, GUIDED_1024), render(scene, REFERENCE))), 'guided means against the unguided references');
  }, TIMEOUT);

  it(`${AC[2]} at 128 samples, 16 of them training, the doorway room's guided mean squared error is at most 0.33 times the unguided one`, () => {
    theGuideShapesTheFrame();
    const reference = render(DOORWAY, REFERENCE);
    const guided = meanSquaredError(render(DOORWAY, GUIDED_128), reference); const unguided = meanSquaredError(render(DOORWAY, UNGUIDED_128), reference);
    expect(unguided, 'the unguided 128-sample frame is noisy').toBeGreaterThan(0);
    expect(guided / unguided, `guided mean squared error ${guided} over unguided ${unguided}`).toBeLessThanOrEqual(0.33);
  }, TIMEOUT);

  it(`${AC[4]} planted guided_weight_left_out fails criterion 1's check on the doorway room by drawing it brighter`, () => {
    const planted = render(DOORWAY, { ...GUIDED_1024, planted: 'guided_weight_left_out' });
    failsNaming(disagreementWithReference(DOORWAY.name, planted, render(DOORWAY, REFERENCE)), ['the doorway room is brighter'], 'a sampler that forgets the weight on guided directions');
  }, TIMEOUT);
});

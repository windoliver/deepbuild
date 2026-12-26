import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, expectLight, failsNaming, fmt, frameAt, framesOf, linearRed, look, none, requireMetal, runWithRays, useDir, useGpu, type JsonObject, type Planted,
} from '../475/helpers.ts';
import { PANE, paneOverFloor, type Scene } from './scenes.ts';

const gpu = useGpu();
const dir = useDir();
const [W, H] = PANE.view.size;

function meanTransmittance(planted?: Planted): number {
  const out = dir();
  const call = (scene: Scene): JsonObject => ({ call: 'view3d', doc: scene.doc, assets: scene.assets, look: look(), size: PANE.view.size, class: 'export', frames: 1, capture: [0], targets: ['linear'], receipt: true });
  const [through, open] = runWithRays(gpu(), out, [call(paneOverFloor(out, true)), call(paneOverFloor(out, false))], planted);
  expectLight(through!, 'rays', 'the floor under the pane');
  expectLight(open!, 'rays', 'the floor with the pane removed');
  const under = linearRed(out, frameAt(framesOf(through!, 'the pane'), 0, 'the pane'), PANE.view.size, 'the floor under the pane');
  const bare = linearRed(out, frameAt(framesOf(open!, 'no pane'), 0, 'no pane'), PANE.view.size, 'the floor with the pane removed');
  let sum = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) sum += under.at(x, y) / bare.at(x, y);
  return sum / (W * H);
}

function transmittanceFailures(mean: number): string[] {
  return Math.abs(mean - PANE.transmittance) <= 0.01 * PANE.transmittance ? [] : [`the mean transmittance of ${W * H} shadow rays through the pane is ${fmt(mean)}, 0.5 within 1% wanted`];
}

describe(`${AC[9]} the candidate loop applies each colored candidate once per ray`, () => {
  it(`${AC[9]} 100,000 shadow rays through a pane of transmittance 0.5 crossed by 10,000 small triangles read a mean transmittance of 0.5 within 1%`, () => {
    requireMetal();
    none(transmittanceFailures(meanTransmittance()), 'the pane\'s transmittance with rays');
  }, TIMEOUT);

  it(`${AC[9]} a planted candidate loop that applies a candidate twice reads about 0.25 and fails`, () => {
    requireMetal();
    const mean = meanTransmittance('candidate_applied_twice');
    expect(Math.abs(mean - 0.25) <= 0.025, `the loop applying each candidate twice reads about 0.25: ${fmt(mean)}`).toBe(true);
    failsNaming(transmittanceFailures(mean), ['the mean transmittance'], 'candidate_applied_twice');
  }, TIMEOUT);
});

import { describe, it } from 'vitest';
import { TIMEOUT, failsNaming, none, useDir, useGpu } from '../2773/helpers.ts';
import { SUN_BEHIND_THE_CAMERA, whiteMetalBall } from './fixtures.ts';
import { AC, ballMean, realtimeAndFinal, within, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

function ballOff(planted?: Planted): string[] {
  const out = dir();
  const [realtime, final] = realtimeAndFinal(gpu(), out, whiteMetalBall(out, 'brushed_ball_r025', SUN_BEHIND_THE_CAMERA), 'brushed_ball_r025 under one sun', planted).map(ballMean);
  if (within(0.05, realtime!, final!)) return [];
  return [`brushed_ball_r025 under one sun reads ${realtime!.toFixed(2)} in the real-time frame and ${final!.toFixed(2)} in a final, more than 5% apart`];
}

describe(`${AC[2]} a white metal ball of roughness 0.25 and anisotropy 0.85 under one sun of π lx behind the camera`, () => {
  it(`${AC[2]} the ball in the real-time frame averages within 5% of a final`, () => {
    none(ballOff(), 'the brushed ball under one sun');
  }, TIMEOUT);

  it(`${AC[2]} a planted program that reads the table as if the highlight were round reads 0.42 and fails, naming the ball`, () => {
    failsNaming(ballOff('compensates_stretched_as_round'), 'brushed_ball_r025 under one sun reads 0.42 in the real-time frame', '--planted compensates_stretched_as_round');
  }, TIMEOUT);
});

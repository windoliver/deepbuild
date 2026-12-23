import { describe, it } from 'vitest';
import { TIMEOUT, failsNaming, linearOf, none, realtimeCall, useDir, useGpu } from '../2773/helpers.ts';
import { BALL_SIZE, SUNS_ALL_ROUND, whiteMetalBall, type Ball } from './fixtures.ts';
import { AC, ballMean, runPlanted, within, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const READ_AS_IF_ROUND = { brushed_ball_r010: 0.69, brushed_ball_r025: 0.69, brushed_ball_r040: 0.65 };
const BRUSHED = Object.keys(READ_AS_IF_ROUND) as (keyof typeof READ_AS_IF_ROUND)[];

function ballsOff(planted?: Planted): string[] {
  const out = dir(); const balls: Ball[] = ['round_ball', ...BRUSHED];
  const replies = runPlanted(gpu(), out, balls.map((ball) => realtimeCall(whiteMetalBall(out, ball, SUNS_ALL_ROUND))), planted);
  const [round, ...brushed] = replies.map((reply, k) => ballMean(linearOf(out, reply, BALL_SIZE, `${balls[k]!} under the 24 suns`)));
  return BRUSHED.flatMap((ball, k) => (within(0.03, brushed[k]!, round!) ? [] : [`${ball} reads ${brushed[k]!.toFixed(2)} and round_ball ${round!.toFixed(2)}, more than 3% apart`]));
}

describe(`${AC[1]} white metal balls in the real-time frame, under 24 suns spread evenly round them`, () => {
  it(`${AC[1]} each of the three brushed balls averages within 3% of the round one`, () => {
    none(ballsOff(), 'the brushed balls beside the round one');
  }, TIMEOUT);

  it(`${AC[1]} a planted program that reads the table as if the highlight were round reads 0.69, 0.69 and 0.65 and fails, naming each brushed ball`, () => {
    const failures = ballsOff('compensates_stretched_as_round');
    for (const ball of BRUSHED) failsNaming(failures, `${ball} reads ${READ_AS_IF_ROUND[ball]}`, '--planted compensates_stretched_as_round');
  }, TIMEOUT);
});

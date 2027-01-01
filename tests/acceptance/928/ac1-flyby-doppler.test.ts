import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, asset, emitterBlocks, failsNaming, mediaMixCall, mixOf, none, once, prebuildShow, runShow, secs, useTemp, type BlockRow, type ShowPlanted } from './helpers.ts';
import { CLOSING_AT_100_M, CLOSING_RATIO, FLYBY_SECONDS, KART, LEAVING_AT_100_M, LEAVING_RATIO, engineTone, flybyDoc, flybyFailures } from './fixtures.ts';

prebuildShow();
const temp = useTemp();

const FRAME_DELTA = 'doppler_from_frame_delta';
const FRAME_RATES = [30, 144] as const;

function flybyBlocks(planted?: ShowPlanted): Record<number, BlockRow[]> {
  const evidence = temp();
  const sha = asset(evidence, engineTone(FLYBY_SECONDS));
  const whole = [{ from: 0, to: secs(FLYBY_SECONDS) }];
  const what = (fps: number): string => `media_mix of the fly-by at ${fps} frames a second${planted ? ` (planted ${planted})` : ''}`;
  const replies = runShow(evidence, FRAME_RATES.map((fps) => mediaMixCall(flybyDoc(sha, fps), whole)), 'the fly-by at 30 and 144 frames a second', planted);
  return Object.fromEntries(FRAME_RATES.map((fps, i) => [fps, emitterBlocks(mixOf(replies[i]!, whole, what(fps)), KART, what(fps))]));
}
const failuresAt = (blocks: Record<number, BlockRow[]>, fps: number, planted?: ShowPlanted): string[] =>
  flybyFailures(blocks[fps]!, `the fly-by at ${fps} frames a second${planted ? ` (planted ${planted})` : ''}`);

const own = once(() => flybyBlocks());

describe(`${AC[1]} doppler from evaluated positions a block apart, on a fly-by 5 m from a still listener at 30 m/s`, () => {
  it(`${AC[1]} the analysis bake reads 343 ÷ 313 within 0.5% at 100 m closing and 343 ÷ 373 within 0.5% at 100 m leaving, the same at 30 and 144 frames a second`, () => {
    expect([CLOSING_RATIO, LEAVING_RATIO].map((r) => Number(r.toFixed(4))), 'the issue\'s ratios').toEqual([1.0958, 0.9196]);
    expect(CLOSING_AT_100_M < LEAVING_AT_100_M, 'the kart closes before it leaves').toBe(true);
    const blocks = own();
    for (const fps of FRAME_RATES) none(failuresAt(blocks, fps), `the fly-by's pitch ratios at ${fps} frames a second`);
    expect(blocks[144]!.map((r) => [r.t, r.pitch]), 'every block reads the same pitch ratio at 144 frames a second as at 30').toEqual(blocks[30]!.map((r) => [r.t, r.pitch]));
  }, TIMEOUT);

  it(`${AC[1]} a planted doppler from the frame-to-frame delta (${FRAME_DELTA}) reads other ratios at 30 and at 144 frames a second and fails, naming the block`, () => {
    for (const fps of FRAME_RATES) none(failuresAt(own(), fps), `the real doppler at ${fps} frames a second passes`);
    const planted = flybyBlocks(FRAME_DELTA);
    for (const fps of FRAME_RATES) failsNaming(failuresAt(planted, fps, FRAME_DELTA), /emitter kart, 100 m away and (closing|leaving), block \d+ \(t [\d,]+ flicks/, `the scenario's planted ${FRAME_DELTA} at ${fps} frames a second`);
  }, TIMEOUT);
});

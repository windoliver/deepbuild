import { describe, expect, it } from 'vitest';
import { YAWING_ON_THE_CLIMB } from './craft.ts';
import { COURSE_SPAN, RUNS, TIMEOUT, WANDER, median, pilot, playtest, shown, stageOf, word, type Result, type Stage } from './helpers.ts';

const SHARE = [0.8, 1.0];
interface Level { goal: string; turn_use: number; best: [number, number] }
const HIGH: Level = { goal: 'the_course_at_high_turn_use', turn_use: 0.8, best: [15.5, 19] };
const LOW: Level = { goal: 'the_course_at_low_turn_use', turn_use: 0.5, best: [19, 24] };

const raceAt = (stage: Stage, { goal, turn_use, best }: Level): Promise<Result> =>
  playtest(stage, {
    bots: [pilot({ turn_use, wander: WANDER }, { laps: { [goal]: { best, share: SHARE } } })],
    laps: 3, runs: RUNS, span: COURSE_SPAN, goal,
  });

function medianBestLap(result: Result, { goal }: Level): number {
  const best = (result.runs ?? []).map((r) => r['laps']?.[goal]?.['best'] as number | null | undefined);
  expect(best.length, `${goal} is played at least ${RUNS} times: ${shown(result)}`).toBeGreaterThanOrEqual(RUNS);
  expect(best.every((s) => typeof s === 'number'), `each run of ${goal} has a best lap: ${best.join(', ')}`).toBe(true);
  return median(best as number[]);
}

const failsItsBand = (result: Result, { goal }: Level): boolean =>
  result.outcome === 'failed' && result.failures.some((f) => f.test === 'bot 0' && f.message.includes('playtest.band') && word(goal).test(f.message));

describe('#5992.7ef0f1a4 two pilots with different turn_use are two skill levels', () => {
  it('#5992.7ef0f1a4 with wander 0.5 m, 20 runs at turn_use 0.8 and at 0.5 put their best laps in [15.5, 19] s and [19, 24] s with share [0.8, 1.0], and the 0.8 pilot\'s median is lower', async () => {
    const stage = await stageOf(YAWING_ON_THE_CLIMB);
    const high = await raceAt(stage, HIGH);
    const low = await raceAt(stage, LOW);
    expect(high.outcome, `the band at 0.8 holds: ${shown(high)}`).toBe('passed');
    expect(low.outcome, `the band at 0.5 holds: ${shown(low)}`).toBe('passed');
    expect(medianBestLap(high, HIGH), 'the 0.8 pilot\'s median best lap is lower').toBeLessThan(medianBestLap(low, LOW));
  }, TIMEOUT);

  it('#5992.7ef0f1a4 planted pilot-ignores-turn-use gives both levels one median and fails a band, naming it', async () => {
    const stage = await stageOf(YAWING_ON_THE_CLIMB, 'pilot-ignores-turn-use');
    const high = await raceAt(stage, HIGH);
    const low = await raceAt(stage, LOW);
    expect(medianBestLap(high, HIGH), 'both levels have one median').toBe(medianBestLap(low, LOW));
    expect(failsItsBand(high, HIGH) || failsItsBand(low, LOW), `a level fails playtest.band, naming its bot and its goal: ${shown(high)}; ${shown(low)}`).toBe(true);
  }, TIMEOUT);
});

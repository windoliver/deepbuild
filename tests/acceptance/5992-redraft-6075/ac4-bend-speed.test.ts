import { describe, expect, it } from 'vitest';
import { openPool } from '../4285/helpers.ts';
import { bendInMiddleThird, type V3 } from './course.ts';
import { PATH, RIDER_ON_THE_CLIMB, YAWING_ON_THE_CLIMB } from './craft.ts';
import { COURSE_SPAN, TIMEOUT, fly, listOf, missesGate, pilot, playtest, stageOf } from './helpers.ts';

const OVER = 0.3;
const LEVELS = [{ turn_use: 0.8, bend_speed: 16.58 }, { turn_use: 0.5, bend_speed: 13.11 }];

describe('#5992.6f1aec22 the pilot takes its bend speed from the line\'s curvature in 3D and turn_use', () => {
  it('#5992.6f1aec22 through the middle third of each half turn, turn_use 0.8 keeps to 16.58 m/s and 0.5 to 13.11 m/s, plus 0.3 m/s, on the yawing craft and on a line rider', async () => {
    const pool = await openPool();
    for (const fixture of [YAWING_ON_THE_CLIMB, RIDER_ON_THE_CLIMB]) {
      for (const { turn_use, bend_speed } of LEVELS) {
        const reply = await fly(pool, fixture, pilot({ turn_use }), COURSE_SPAN);
        const speeds = listOf<number>(reply, PATH.speed);
        const bends = listOf<V3>(reply, PATH.pos).map((p) => bendInMiddleThird(p));
        for (const bend of [1, 2]) {
          const taken = speeds.filter((_, k) => bends[k] === bend);
          const what = `${fixture.name} at turn_use ${turn_use} through half turn ${bend}`;
          expect(taken.length, `${what} is flown`).toBeGreaterThan(0);
          expect(taken.reduce((a, b) => Math.max(a, b)), `${what}: its fastest step`).toBeLessThanOrEqual(bend_speed + OVER);
        }
      }
    }
  }, TIMEOUT);

  it('#5992.6f1aec22 planted pilot-ignores-curvature reaches the first turn too fast to hold it, misses its gate and fails, naming it', async () => {
    const stage = await stageOf(YAWING_ON_THE_CLIMB, 'pilot-ignores-curvature');
    missesGate(stage, await playtest(stage, { bots: [pilot()], laps: 3, runs: 1, span: COURSE_SPAN }), 'gate_3');
  }, TIMEOUT);
});

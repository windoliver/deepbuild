import { describe, it } from 'vitest';
import { IGNORES_THE_PITCH_STICK, YAWING_ON_THE_CLIMB } from './craft.ts';
import { COURSE_SPAN, RUNS, TIMEOUT, WANDER, finishesEveryRun, missesGate, pilot, playtest, stageOf, type Flight } from './helpers.ts';

const flight = (runs: number): Flight => ({ bots: [pilot({ wander: WANDER })], laps: 3, runs, span: COURSE_SPAN });

describe('#5992.d8dcea15 the pilot flies a yawing and pitching craft round a course that climbs and falls 30 m', () => {
  it('#5992.d8dcea15 finishes 3 laps of the 8 gates in 20 of 20 seeded runs within a 150 s span', async () => {
    const stage = await stageOf(YAWING_ON_THE_CLIMB);
    finishesEveryRun(await playtest(stage, flight(RUNS)), RUNS);
  }, TIMEOUT);

  it('#5992.d8dcea15 planted piece that ignores the pitch stick misses gate 3 and fails playtest.goal_missed, naming it', async () => {
    const stage = await stageOf(IGNORES_THE_PITCH_STICK);
    missesGate(stage, await playtest(stage, flight(1)), 'gate_3');
  }, TIMEOUT);
});

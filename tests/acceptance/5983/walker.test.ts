import { describe, expect, it } from 'vitest';
import { walker } from '../273/fixtures.ts';
import { AC, GOAL, PLANTS, ROOM_HOMES, RUNS, SPACE_SPAN, SWITCH_INDEX, everyGoal, spaceIface } from './fixtures.ts';
import {
  TIMEOUT, allPlayed, check, driveBin, failureIn, firstDiffering, goalStep, keepRooms, logicBin, prebuild, pressesOf, shown, stage, word, type Checked, type Stage,
} from './stage.ts';

prebuild(() => { logicBin(); driveBin('debug'); });

async function rooms(s: Stage, runs: number): Promise<Checked> {
  const { at, nav } = await keepRooms();
  return check(s, at, spaceIface(nav), walker(ROOM_HOMES.map((h) => h.region)), { goals: [everyGoal(ROOM_HOMES)], runs, span: SPACE_SPAN });
}
let kept: Promise<Checked> | undefined;
const twoRooms = (): Promise<Checked> => (kept ??= stage().then((s) => rooms(s, RUNS)));

describe(`${AC[5]} the walker plans for each unit in turn`, () => {
  it(`${AC[5]} on the two-room fixture walkers reach an every goal for two units in 20 of 20 runs`, async () => {
    const c = await twoRooms();
    expect([c.r.outcome, c.r.testsRun], shown(c.r)).toEqual(['passed', RUNS]);
    allPlayed(c, RUNS, 'the two rooms');
    for (const x of c.runs) expect(goalStep(c.r, x.i, GOAL), `run ${x.i} reaches ${GOAL}`).toBeGreaterThan(0);
  }, TIMEOUT);

  it(`${AC[5]} planted ${PLANTS.walkerUnit0}: a walker that plans for unit 0 alone fails playtest.goal_missed, naming the second unit's region`, async () => {
    const c = await rooms(await stage(PLANTS.walkerUnit0), 2);
    allPlayed(c, 2, 'the planted walker');
    for (const x of c.runs) {
      expect(failureIn(c.r, x.i, 'playtest.goal_missed').some((m) => word('blue_spot').test(m)), `run ${x.i} fails playtest.goal_missed, naming blue_spot: ${shown(c.r)}`).toBe(true);
    }
  }, TIMEOUT);
});

describe(`${AC[6]} a walker's run replays without its bot`, () => {
  it(`${AC[6]} every walker run replays to the same full-state hash at every checkpoint`, async () => {
    const c = await twoRooms();
    allPlayed(c, RUNS, 'the two rooms');
    for (const x of c.runs) {
      expect((x.run['checkpoints'] as unknown[]).length, `run ${x.i} keeps checkpoints`).toBeGreaterThan(0);
      expect(x.replay, `run ${x.i} is replayed from its track`).toBeDefined();
      expect(pressesOf(x.run, SWITCH_INDEX).length, `run ${x.i} switches through the listed row: ${shown(c.r)}`).toBeGreaterThan(0);
      expect(firstDiffering(x.run, x.replay!), `run ${x.i}: the first checkpoint that differs`).toBeUndefined();
    }
  }, TIMEOUT);
});

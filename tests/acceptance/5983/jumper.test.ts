import { describe, expect, it } from 'vitest';
import { jumper } from '../1069/fixtures.ts';
import { stuckOf } from '../1069/judges.ts';
import {
  AC, BLUE_START, GOAL, PLANTS, RATE, RUNS, SPAN, STUCK, SWITCH_INDEX, THREE, THREE_HOMES, TWO, TWO_HOMES, everyGoal, sideIface, stepOfEntry, type Home, type SideLevel,
} from './fixtures.ts';
import { arrival, everyStep, goalFaults, plantedClamp, plantedControlledOnly, selfFaults, selfRead } from './judges.ts';
import {
  TIMEOUT, allPlayed, check, driveBin, failureIn, firstDiffering, goalStep, keepParty, logicBin, prebuild, pressesOf, seriesOf, shown, stage, word,
  type Bend, type Checked, type Series, type Stage,
} from './stage.ts';

prebuild(() => { logicBin(); driveBin('debug'); });

const party = (s: Stage, l: SideLevel, homes: Home[], runs: number, o: Bend & { stuck?: boolean } = {}): Promise<Checked> => {
  const { stuck, ...bend } = o;
  return check(s, keepParty(l, bend), sideIface(l), jumper(0, homes.map((h) => h.region)), { goals: [everyGoal(homes)], runs, span: SPAN, ...(stuck ? { stuck: STUCK } : {}) });
};
let kept: Promise<Checked & { series: Series[] }> | undefined;
const twoUnits = (): Promise<Checked & { series: Series[] }> => (kept ??= (async () => {
  const s = await stage();
  const c = await party(s, TWO, TWO_HOMES, RUNS);
  const series: Series[] = [];
  for (const x of c.runs) series.push(await seriesOf(s, c.at, SPAN, x));
  return { ...c, series };
})());

describe(`${AC[2]} an every goal is reached at the first step both units are home`, () => {
  it(`${AC[2]} on the 40 m level the goal is reached at the first step red and blue are both home, and a planted judge that reads only the controlled unit reports it when red arrives and fails, naming the goal and blue`, async () => {
    const { r, runs, series } = await twoUnits();
    allPlayed({ r, runs, at: '' }, RUNS, 'the two-unit level');
    for (const [k, x] of runs.entries()) {
      const { pos, me } = series[k]!;
      const red = arrival(pos, TWO.regions['red_exit']!, 0);
      expect(red, `run ${x.i}: red reaches its exit: ${shown(r)}`).toBeGreaterThan(0);
      expect(pos[red]![1]![0], `run ${x.i}: blue still stands at its start when red arrives`).toBe(BLUE_START[0]);
      expect(everyStep(pos, TWO_HOMES, TWO.regions), `run ${x.i}: both are home at some step after red arrives`).toBeGreaterThan(red);
      expect(goalFaults(GOAL, goalStep(r, x.i, GOAL), pos, TWO_HOMES, TWO.regions), `run ${x.i}: ${shown(r)}`).toEqual([]);
      const early = plantedControlledOnly(pos, me, TWO_HOMES, TWO.regions);
      expect(early, 'the planted judge reports the goal when red arrives').toBe(red);
      const fault = goalFaults(GOAL, early, pos, TWO_HOMES, TWO.regions).join(' | ');
      expect([word(GOAL).test(fault), word('blue').test(fault)], `the planted judge fails, naming the goal and blue: ${fault}`).toEqual([true, true]);
    }
  }, TIMEOUT);
});

describe(`${AC[3]} the jumper plans for each unit in turn`, () => {
  it(`${AC[3]} jumpers at jitter 0 reach the every goal in 20 of 20 runs, each with one switch entry on the step after red enters its region`, async () => {
    const { r, runs, series } = await twoUnits();
    expect([r.outcome, r.testsRun], shown(r)).toEqual(['passed', RUNS]);
    allPlayed({ r, runs, at: '' }, RUNS, 'the two-unit level');
    for (const [k, x] of runs.entries()) {
      expect(goalStep(r, x.i, GOAL), `run ${x.i} reaches ${GOAL}`).toBeGreaterThan(0);
      const red = arrival(series[k]!.pos, TWO.regions['red_exit']!, 0);
      expect(pressesOf(x.run, SWITCH_INDEX).map(stepOfEntry), `run ${x.i}: one switch entry, on the step after red enters at step ${red}`).toEqual([red + 1]);
    }
  }, TIMEOUT);

  it(`${AC[3]} planted ${PLANTS.jumperUnit0}: a jumper that plans for unit 0 alone never moves blue and fails playtest.goal_missed, naming blue's region`, async () => {
    const s = await stage(PLANTS.jumperUnit0);
    const c = await party(s, TWO, TWO_HOMES, 2);
    allPlayed(c, 2, 'the planted jumper');
    for (const x of c.runs) {
      const { pos } = await seriesOf(s, c.at, SPAN, x);
      expect([...new Set(pos.map((p) => p[1]![0]))], `run ${x.i}: blue never moves`).toEqual([BLUE_START[0]]);
      expect(failureIn(c.r, x.i, 'playtest.goal_missed').some((m) => word('blue_exit').test(m)), `run ${x.i} fails playtest.goal_missed, naming blue_exit: ${shown(c.r)}`).toBe(true);
    }
  }, TIMEOUT);
});

describe(`${AC[4]} the jumper presses the switch until self names its unit`, () => {
  it(`${AC[4]} on a three-unit level the jumper presses twice to reach blue`, async () => {
    const s = await stage();
    const c = await party(s, THREE, THREE_HOMES, 2, { stuck: true });
    expect(c.r.outcome, shown(c.r)).toBe('passed');
    allPlayed(c, 2, 'the three-unit level');
    for (const x of c.runs) {
      const { me } = await seriesOf(s, c.at, SPAN, x);
      const presses = pressesOf(x.run, SWITCH_INDEX).map(stepOfEntry);
      expect(presses.length, `run ${x.i}: two presses, at ${presses.join(', ')}`).toBe(2);
      expect(presses.map((k) => me[k]), `run ${x.i}: the presses select green, then blue`).toEqual([1, 2]);
    }
  }, TIMEOUT);

  it(`${AC[4]} planted piece whose switch changes nothing: the jumper stops after three presses and the run fails playtest.stuck, naming the step and self`, async () => {
    const s = await stage();
    const c = await party(s, THREE, THREE_HOMES, 2, { stuck: true, deadSwitch: true });
    allPlayed(c, 2, 'the dead switch');
    for (const x of c.runs) {
      const presses = pressesOf(x.run, SWITCH_INDEX).map(stepOfEntry);
      expect(presses.length, `run ${x.i}: three presses, at ${presses.join(', ')}: ${shown(c.r)}`).toBe(3);
      const { pos } = await seriesOf(s, c.at, SPAN, x);
      const still = stuckOf(pos.map((p) => p[0]!), STUCK.by, STUCK.within * RATE);
      expect(still, `run ${x.i}: the controlled unit stops`).toBeDefined();
      const steps = [still!.from, still!.at, presses[2]!, presses[2]! + 1];
      const said = failureIn(c.r, x.i, 'playtest.stuck');
      expect(said.some((m) => word('self').test(m) && steps.some((k) => word(`step ${k}`).test(m))), `run ${x.i} fails playtest.stuck, naming self and one of steps ${steps.join(', ')}: ${shown(c.r)}`).toBe(true);
    }
  }, TIMEOUT);
});

describe(`${AC[6]} a jumper's run replays without its bot`, () => {
  it(`${AC[6]} every jumper run replays to the same full-state hash at every checkpoint`, async () => {
    const { r, runs } = await twoUnits();
    allPlayed({ r, runs, at: '' }, RUNS, 'the two-unit level');
    for (const x of runs) {
      expect((x.run['checkpoints'] as unknown[]).length, `run ${x.i} keeps checkpoints`).toBeGreaterThan(0);
      expect(x.replay, `run ${x.i} is replayed from its track`).toBeDefined();
      expect(pressesOf(x.run, SWITCH_INDEX).length, `run ${x.i} switches through the listed row: ${shown(r)}`).toBe(1);
      expect(firstDiffering(x.run, x.replay!), `run ${x.i}: the first checkpoint that differs`).toBeUndefined();
    }
  }, TIMEOUT);

  it(`${AC[6]} planted ${PLANTS.writesSelf}: a bot that writes self outside the listed row fails playtest.replay, naming the run and the step`, async () => {
    const c = await party(await stage(PLANTS.writesSelf), TWO, TWO_HOMES, 2);
    allPlayed(c, 2, 'the planted bot');
    for (const x of c.runs) {
      const step = firstDiffering(x.run, x.replay!);
      expect(step, `run ${x.i}: its replay ends in another state`).toBeDefined();
      expect(failureIn(c.r, x.i, 'playtest.replay').some((m) => word(`run ${x.i}`).test(m) && word(`step ${step}`).test(m)), `playtest.replay names run ${x.i} and step ${step}: ${shown(c.r)}`).toBe(true);
    }
  }, TIMEOUT);
});

describe(`${AC[7]} a self that names no living unit fails the run`, () => {
  const AT = 60;
  it(`${AC[7]} a piece that writes self = 2 on a two-unit level fails play.self, naming the step and 2, and a planted judge that clamps the value plays on and fails, naming the step`, async () => {
    const s = await stage();
    const c = await party(s, TWO, TWO_HOMES, 1, { force: { step: AT, self: 2, kills: false } });
    const want = { step: AT, value: 2 };
    expect(selfFaults(failureIn(c.r, 0, 'play.self'), want), shown(c.r)).toEqual([]);
    const { me, alive } = await seriesOf(s, c.at, 2 * AT);
    expect(selfRead(me, alive), 'the piece writes 2 at the step').toEqual(want);
    expect(plantedClamp(me, alive), 'the planted judge clamps 2 to 1 and plays on').toBeUndefined();
    expect(selfFaults([], want).join(' | '), 'the planted judge fails, naming the step').toMatch(word(`step ${AT}`));
  }, TIMEOUT);

  it(`${AC[7]} a piece that points self at a unit whose alive is 0 fails play.self, naming the step and the value`, async () => {
    const c = await party(await stage(), TWO, TWO_HOMES, 1, { force: { step: AT, self: 1, kills: true } });
    expect(selfFaults(failureIn(c.r, 0, 'play.self'), { step: AT, value: 1 }), shown(c.r)).toEqual([]);
  }, TIMEOUT);
});

import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { canon } from '../184/helpers.ts';
import { PLAYTEST_DIR } from '../556/helpers.ts';
import { AC, GATE_NAMES, OVAL_GATES, OVAL_START, PAD, RACE, RUNS, SEED, driver, gateGoal, vehicleIface } from './fixtures.ts';
import { TIMEOUT, botEntries, keep, lockPlay, logicBin, playtest, prebuild, refusedBeforeAnyRun, runsOf, shown, stage, word, type Obj } from './helpers.ts';

prebuild(() => { logicBin(); });

const GOAL = 'three_laps';
const goals = [gateGoal(GOAL, GATE_NAMES, 3)];
const SPACE = {
  space: { units: { pos: 'hero.pos', yaw: 'hero.yaw', self: 0 }, nav: '0'.repeat(64), regions: { end: { min: [0, 0, 0], max: [1, 1, 1] } }, move: 'move', turn: 'turn', rate: 1 },
  actions: { move: { control: PAD, action: 'left', args: 'stick' }, turn: { control: PAD, action: 'look', args: 'look' } },
  legal: { rows: 'hero.rows', count: 'hero.count' },
};
const GRID = {
  grid: { cells: 'maze.cells', size: [3, 3], classes: { open: [0], blocked: [1], exit: [2] } },
  units: { cell: 'maze.pos' },
  actions: { step: { control: 'arrow', args: 'option' } },
  legal: { rows: 'maze.rows', count: 'maze.count' },
};
const input = (play: Obj, bots: Obj[]): Obj => ({ piece: 'piece@1', bots, runs: 2, seed: SEED, span: { steps: 60 }, goals, play });

interface Played { calls: unknown[]; play: (piece: string, run: Obj) => Promise<Obj> }
function recording(): Played {
  const calls: unknown[] = [];
  return { calls, play: async (piece, run) => { calls.push({ piece, run }); throw Error('deep.canvas.play: refused: this test hands the check no replica'); } };
}
function refusedNaming(r: Obj, calls: unknown[], names: RegExp[], what: string): void {
  const said = ((r['failures'] ?? []) as Obj[]).map((f) => String(f['message'])).join(' | ');
  expect([r['outcome'] === 'passed', r['testsRun'], calls.length], `${what} is refused at check before any run, with no replica call: ${said}`).toEqual([false, 0, 0]);
  expect(names.some((n) => n.test(said)), `${what}'s refusal names ${names.map(String).join(' or ')}: ${said}`).toBe(true);
}

describe(`${AC[6]} driver runs replay from their tracks alone, and the vehicle form's refusals are raised at check`, () => {
  it(`${AC[6]} every driver run replays without the bot to the same full-state hashes at every checkpoint`, async () => {
    const s = await stage();
    const at = keep({ start: OVAL_START, gates: OVAL_GATES });
    const from = s.plays.length;
    const r = await playtest(s, { piece: at, bots: [driver({ grip_use: 0.8, wander: 0.5 })], runs: RUNS, seed: SEED, span: 120, goals, play: await lockPlay(vehicleIface(OVAL_GATES)) });
    expect([r.testsRun, r.failures.filter((f) => f.message.startsWith('playtest.replay')).map((f) => f.message)], `the playtest counts ${RUNS} runs and no replay differs: ${shown(r)}`).toEqual([RUNS, []]);
    const runs = runsOf(s, at, from, RUNS);
    expect(runs.length, `the replica played all ${RUNS} driver runs`).toBe(RUNS);
    for (const x of runs) {
      expect(botEntries(x.run.reply).length, `run ${x.i} holds the driver's entries`).toBeGreaterThan(0);
      expect(x.replay, `run ${x.i} is played again from its track with no bot`).toBeDefined();
      const [ours, theirs] = [x.run.reply['checkpoints'] as Obj[], x.replay!.reply['checkpoints'] as Obj[]];
      expect(ours.length, `run ${x.i} records checkpoints`).toBeGreaterThan(0);
      expect([canon(theirs), x.replay!.reply['final']], `run ${x.i}'s replay reaches the same full-state hash at every checkpoint and at the end`).toEqual([canon(ours), x.run.reply['final']]);
    }
  }, TIMEOUT);

  it(`${AC[6]} a driver on a grid or space interface and a walker or fighter on a vehicle interface are refused at check, naming the form or the bot`, async () => {
    const { runPlaytest } = (await import(join(PLAYTEST_DIR, 'run.ts'))) as Obj;
    const vehicle = vehicleIface(OVAL_GATES);
    const cases: [string, Obj, Obj, RegExp[]][] = [
      ['the driver on a grid interface', GRID, driver(), [/grid (form|interface)/, word('driver')]],
      ['the driver on a space interface', SPACE, driver(), [/space (form|interface)/, word('driver')]],
      ['the walker on a vehicle interface', vehicle, { walker: { to: ['g1'] } }, [/vehicle (form|interface)/, word('walker')]],
      ['the fighter on a vehicle interface', vehicle, { fighter: {} }, [/vehicle (form|interface)/, word('fighter')]],
    ];
    for (const [what, play, bot, names] of cases) {
      const p = recording();
      refusedNaming(await runPlaytest(input(play, [bot]), p.play), p.calls, names, what);
    }
  });

  it(`${AC[6]} a vehicle form whose body isn't a vehicle body and a driver whose line isn't a curve@1 are refused at check, naming the field`, async () => {
    const s = await stage();
    const at = keep({ start: OVAL_START, gates: OVAL_GATES });
    const from = s.plays.length;
    const notVehicle = await playtest(s, { ...input(await lockPlay(vehicleIface(OVAL_GATES, { body: 'wall_n' })), [driver()]), piece: at, span: 10 });
    expect(word('body').test(refusedBeforeAnyRun(notVehicle, s, from, 'a vehicle form whose body is a static wall')), `the refusal names the field body: ${shown(notVehicle)}`).toBe(true);
    const again = s.plays.length;
    const notCurve = await playtest(s, { ...input(await lockPlay(vehicleIface(OVAL_GATES)), [driver({ line: RACE })]), piece: at, span: 10 });
    expect(word('line').test(refusedBeforeAnyRun(notCurve, s, again, 'a driver whose line is a logic item')), `the refusal names the field line: ${shown(notCurve)}`).toBe(true);
  }, TIMEOUT);
});

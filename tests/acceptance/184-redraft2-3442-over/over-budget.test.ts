import { describe, expect, it } from 'vitest';
import {
  ARROW_POLICY, FLICKS, ROUTE_BOT, Replica, TAG, designStepCeiling, fuelOf, onMac, runPlaytest, show, startOf, type Obj, type PlaytestResult,
} from './helpers.ts';

const BUSY_INPUT = { piece: 'busy-240@1', bots: [ARROW_POLICY], runs: 2, seed: 184, span: { steps: 8 } };
const CLEAN_INPUT = {
  piece: 'maze@1', bots: [ROUTE_BOT, ARROW_POLICY], runs: 2, seed: 184, span: 120,
  stuck: { measure: 'maze.pos', by: 1, within: 10 }, goals: [{ name: 'won', when: 'maze.won' }],
};

const overBudget = (r: PlaytestResult): { test: string; seed: number; step: number; fuel: number; ceiling: number }[] =>
  (r.runs ?? []).filter((run) => run.outcome['kind'] === 'over_budget').map((run) => ({
    test: run.test, seed: run.seed, step: Number(run.outcome['step']), fuel: Number(run.outcome['fuel']), ceiling: Number(run.outcome['ceiling']),
  }));
const digitsOf = (message: string): string => message.replace(/(\d),(?=\d{3})/g, '$1');

describe(`${TAG} the 240 Hz twin with 9,000,000 fuel of work a step`, () => {
  // deadline: a cold debug build of deep-drive takes minutes; the plays take seconds
  it(`${TAG} fails with playtest.over_budget, naming the first step whose fuel passed the ceiling, its fuel and the ceiling`, async () => {
    onMac();
    const ceiling = designStepCeiling(240);
    expect(ceiling).toBe(3_000_000);
    const replica = await Replica.start('busy');
    const result = await runPlaytest(replica, BUSY_INPUT);
    expect(result.outcome, `the twin's playtest fails: ${show(result)}`).toBe('failed');
    expect(result.testsRun, `every run counts: ${show(result)}`).toBe(2);
    const runs = overBudget(result);
    expect(runs.length, `every run of the twin ends over budget: ${show(result.runs)}`).toBe(2);
    for (const run of runs) {
      const own = await replica.play('busy-240@1', { seed: run.seed, bot: ARROW_POLICY, span: { steps: 8 }, values: [], frames: [] });
      expect(own['step'], 'the twin steps its logic at 240 Hz').toBe(FLICKS / 240);
      const fuel = fuelOf(own, 'maze');
      const k = fuel.findIndex((f) => f > ceiling);
      expect(k, `some step's fuel passes ${ceiling}: ${show(fuel)}`).toBeGreaterThanOrEqual(0);
      const step = startOf(own) + k;
      expect(fuel[k], 'that step does 9,000,000 fuel of work').toBeGreaterThanOrEqual(9_000_000);
      expect(run, `${run.test} names the first step past the ceiling, its fuel and the ceiling`).toMatchObject({ step, fuel: fuel[k], ceiling });
      const said = result.failures.filter((f) => f.message.startsWith('playtest.over_budget') && f.message.includes(String(run.seed)));
      expect(said.length, `one playtest.over_budget failure names ${run.test}: ${show(result.failures)}`).toBe(1);
      const message = digitsOf(said[0]!.message);
      expect(message, 'it names the step').toMatch(new RegExp(`\\bstep\\s+${step}\\b`));
      expect(message, 'it names the fuel').toMatch(new RegExp(`\\b${fuel[k]}\\b`));
      expect(message, 'it names the ceiling').toMatch(new RegExp(`\\b${ceiling}\\b`));
    }
  }, 1_080_000);

  // deadline: a cold debug build of deep-drive takes minutes; the plays take seconds
  it(`${TAG} fails at the same step with the same fuel and ceiling on two replicas, the ceiling the record's and not this machine's timing`, async () => {
    onMac();
    const ceiling = designStepCeiling(240);
    const [first, second] = [await Replica.start('first'), await Replica.start('second')];
    const a = overBudget(await runPlaytest(first, BUSY_INPUT));
    const b = overBudget(await runPlaytest(second, BUSY_INPUT));
    expect(a.length, `every run of the twin ends over budget: ${show(a)}`).toBe(2);
    expect(b, 'the second replica names the same runs, steps, fuel and ceilings').toEqual(a);
    expect(new Set([...a, ...b].map((r) => r.step)).size, `every run names one step: ${show(a)}`).toBe(1);
    expect(new Set([...a, ...b].map((r) => r.ceiling)), 'every run names the ceiling from the reference reading').toEqual(new Set([ceiling]));
  }, 1_080_000);
});

describe(`${TAG} the clean maze`, () => {
  // deadline: a cold debug build of deep-drive takes minutes; four runs of 120 s and their replays take more
  it(`${TAG} keeps its busiest step within its ceiling`, async () => {
    onMac();
    const ceiling = designStepCeiling(60);
    expect(ceiling).toBe(10_000_000);
    const replica = await Replica.start('clean');
    const result = await runPlaytest(replica, CLEAN_INPUT);
    expect(result.testsRun, `every run counts: ${show(result)}`).toBe(4);
    expect(result.failures.filter((f) => f.message.includes('playtest.over_budget')), 'no run of the clean maze is over budget').toEqual([]);
    expect(overBudget(result)).toEqual([]);
    const seeds = [...new Set((result.runs ?? []).map((r) => r.seed))];
    expect(seeds.length, `the runs name their seeds: ${show(result.runs)}`).toBe(2);
    for (const seed of seeds) {
      for (const bot of [ROUTE_BOT, ARROW_POLICY] as Obj[]) {
        const own = await replica.play('maze@1', { seed, bot, span: 120, values: [], frames: [] });
        expect(own['step'], 'the maze steps its logic at 60 Hz').toBe(FLICKS / 60);
        const fuel = fuelOf(own, 'maze');
        expect(fuel.length, 'every step of 120 s is metered').toBe(7200);
        const busiest = Math.max(...fuel);
        const held = Number((own['ceilings'] as Obj | undefined)?.['maze']);
        expect(busiest, 'the maze does work each run').toBeGreaterThan(0);
        expect(busiest, `the busiest step stays within the class's ceiling ${ceiling}`).toBeLessThanOrEqual(ceiling);
        expect(busiest, `the busiest step stays within the ceiling the replica holds it to, ${held}`).toBeLessThanOrEqual(held);
      }
    }
  }, 1_080_000);
});

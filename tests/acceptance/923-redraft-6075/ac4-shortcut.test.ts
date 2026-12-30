import { describe, expect, test } from 'vitest';
import { AC, CUT_POLICY, GAP, GAP_GATES, GATE_NAMES, GAP_START, SEED, SPAN_S, gateGoal, vehicleIface } from './fixtures.ts';
import { TIMEOUT, buildAll, failureOf, inBox, isPolicy, keep, lapsOf, playtest, positions, prebuild, runsOf, shown, stage, word } from './helpers.ts';

prebuild(buildAll);

const GATES = 'lap';
const OWN = 'lap_1';
const RUNS_HERE = 4;
const input = (at: string) => ({
  piece: at, seed: SEED, runs: RUNS_HERE, span: SPAN_S, play: vehicleIface(GAP_GATES),
  goals: [gateGoal(GATES, 1), { name: OWN, when: 'lap >= 1' }],
  bots: [{ ...CUT_POLICY, expect: { [OWN]: 'miss' } }],
});
const cutsAcross = (p: readonly number[]): boolean => p[0]! < -5 && p[0]! > -35 && p[2]! > GAP.z0 && p[2]! < GAP.z1;

describe('#923 the gates stop a shortcut', () => {
  test(`AC4 ${AC[4]} a policy that cuts through the infield gap after gate 2 crosses the finish yet never reaches the gate goal, and expect lap_1 miss passes`, async () => {
    const s = await stage();
    const at = keep({ start: GAP_START, gates: GAP_GATES, infield: true });
    const from = s.plays.length;
    const r = await playtest(s, input(at));
    const runs = runsOf(s, at, from, RUNS_HERE, isPolicy);
    expect(runs.length, 'every seeded run played in a replica').toBe(RUNS_HERE);
    for (const run of runs) {
      const pos = positions(run.reply);
      const laps = lapsOf(pos, GAP_GATES);
      expect(GATE_NAMES.indexOf(laps.last ?? ''), `run ${run.i} passes gates 1 and 2 in order`).toBeGreaterThanOrEqual(1);
      expect(pos.some(cutsAcross), `run ${run.i} cuts across the infield gap`).toBe(true);
      expect(pos.some((p) => inBox(p, GAP_GATES.g8!)), `run ${run.i} crosses the finish line g8`).toBe(true);
      expect(laps.ends, `run ${run.i} passes no lap of gates in order`).toEqual([]);
    }
    failureOf(r, 'playtest.goal_missed', [GATES], 'the gate goal, unreached in every run,');
    expect(r.failures.filter((f) => f.message.startsWith('playtest.expect')), `expect {${OWN}: miss} passes: ${shown(r)}`).toEqual([]);
  }, TIMEOUT);

  test(`AC4 ${AC[4]} a planted piece that counts a lap at the finish line without its gates reaches lap >= 1 and fails the expectation, naming the run`, async () => {
    const s = await stage();
    const at = keep({ start: GAP_START, gates: GAP_GATES, infield: true, lapRule: 'finish_only' });
    const from = s.plays.length;
    const r = await playtest(s, input(at));
    expect(r.outcome, shown(r)).toBe('failed');
    const runs = runsOf(s, at, from, RUNS_HERE, isPolicy);
    expect(runs.length, 'every seeded run played in a replica').toBe(RUNS_HERE);
    const f = failureOf(r, 'playtest.expect', [OWN], 'the planted piece');
    expect(word(f.test).test(f.message), `the expectation's failure names its run ${f.test}: ${f.message}`).toBe(true);
    expect(runs.some((run) => word(`seed ${run.seed}`).test(f.message)), `and that run's seed: ${f.message}`).toBe(true);
  }, TIMEOUT);
});

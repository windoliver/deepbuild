import { describe, expect, it } from 'vitest';
import { AC, CUT_POLICY, FINISH, GAP_GATES, GAP_START, LAP, RATE, SEED, STUCK, gateGoal, vehicleIface } from './fixtures.ts';
import { TIMEOUT, expectFailed, inBox, keep, lapsOf, playtest, positions, prebuild, runsOf, shown, stage, valuesAt, word } from './helpers.ts';

prebuild();

const RUNS_HERE = 5;
const SPAN = { steps: 20 * RATE };
const GATED = 'gated_lap';
const input = (piece: string): Record<string, unknown> => ({
  piece, play: vehicleIface(GAP_GATES), seed: SEED, runs: RUNS_HERE, span: SPAN, stuck: STUCK,
  bots: [{ ...CUT_POLICY, expect: { [GATED]: 'miss', lap_1: 'miss' } }],
  goals: [gateGoal(GATED, 1), { name: 'lap_1', when: 'lap >= 1' }],
});
const cutsAfterGate2 = (pos: readonly (readonly number[])[]): boolean => {
  const laps = lapsOf(pos as [number, number, number][], GAP_GATES);
  return laps.last === 'g2' && laps.ends.length === 0 && pos.some((p) => inBox(p, GAP_GATES[FINISH]!));
};

describe('#923 criterion 4: the gates stop a shortcut through the infield', () => {
  it(`AC4 ${AC[4]} a policy bot that cuts across after gate 2 crosses the finish line, the gate goal stays unreached in every run and expect lap_1 miss passes`, async () => {
    const s = await stage();
    const at = keep({ start: GAP_START, gates: GAP_GATES, infield: true });
    const from = s.pool.log.length;
    const r = await playtest(s, input(at));
    expect(r.outcome, `the shortcut playtest passes with both goals expected missed: ${shown(r)}`).toBe('passed');
    expect(r.failures.filter((f) => f.message.startsWith('playtest.expect')), shown(r)).toEqual([]);
    const runs = runsOf(s, at, from, RUNS_HERE);
    expect(runs.length, 'every run was played by the policy').toBe(RUNS_HERE);
    for (const run of runs) {
      const pos = positions(run.reply);
      expect(cutsAfterGate2(pos), `run ${run.i} passes g1 and g2, then crosses the finish ${FINISH} through the infield gap with no lap`).toBe(true);
      expect(Math.max(0, ...valuesAt(run.reply, LAP)), `run ${run.i}: the piece's own lap stays 0`).toBe(0);
    }
  }, TIMEOUT);

  it(`AC4 ${AC[4]} a planted piece that counts a lap at the finish line without its gates reaches lap >= 1 and fails the expectation, naming the run`, async () => {
    const s = await stage();
    const at = keep({ start: GAP_START, gates: GAP_GATES, infield: true, lapRule: 'finish_only' });
    const from = s.pool.log.length;
    const r = await playtest(s, input(at));
    expectFailed(r, 'the finish-only piece');
    const runs = runsOf(s, at, from, RUNS_HERE);
    expect(runs.length, 'every run was played by the policy').toBe(RUNS_HERE);
    for (const run of runs) expect(Math.max(0, ...valuesAt(run.reply, LAP)), `run ${run.i}: the planted piece's lap reaches 1`).toBeGreaterThanOrEqual(1);
    const named = r.failures.filter((f) => f.message.startsWith('playtest.expect') && runs.some((run) => f.test === `bot 0 run ${run.i}` || word(`run ${run.i}`).test(f.message)));
    expect(named.length, `the expectation on lap_1 fails, naming a run: ${shown(r)}`).toBeGreaterThan(0);
  }, TIMEOUT);
});

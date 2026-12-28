import { describe, expect, it } from 'vitest';
import { AC, CUT_POLICY, GAP_GATES, GAP_START, GATE_NAMES, SEED, gateGoal, vehicleIface } from './fixtures.ts';
import { TIMEOUT, failureOf, inBox, keep, lapsOf, lockPlay, logicBin, playtest, positions, prebuild, runsOf, shown, stage } from './helpers.ts';

prebuild(() => { logicBin(); });

const GATES = 'gate_lap';
const LAP_1 = 'lap_1';
const RUNS = 2;
const inputOf = (at: string, play: object) => ({
  piece: at, bots: [{ ...CUT_POLICY, expect: { [GATES]: 'miss', [LAP_1]: 'miss' } }], runs: RUNS, seed: SEED, span: 20,
  goals: [gateGoal(GATES, GATE_NAMES, 1), { name: LAP_1, when: 'lap >= 1' }], play,
});
const before = (pos: readonly number[][], gate: string): number => pos.findIndex((q) => inBox(q, GAP_GATES[gate]!));

describe(`${AC[4]} the gate goal stops a shortcut through the infield`, () => {
  it(`${AC[4]} a policy bot that cuts across after gate 2 crosses the finish line, yet the gate goal stays unreached and expect lap_1 miss passes`, async () => {
    const s = await stage();
    const at = keep({ start: GAP_START, gates: GAP_GATES, infield: true });
    const from = s.plays.length;
    const r = await playtest(s, inputOf(at, await lockPlay(vehicleIface(GAP_GATES))));
    expect(r.failures.filter((f) => f.message.startsWith('playtest.expect')).map((f) => f.message), `no run reaches lap_1 or the gate goal: ${shown(r)}`).toEqual([]);
    const runs = runsOf(s, at, from, RUNS);
    expect(runs.length, 'the replica played both runs').toBe(RUNS);
    for (const x of runs) {
      const pos = positions(x.run.reply);
      const [g2, finish, g3] = [before(pos, 'g2'), before(pos, 'g8'), before(pos, 'g3')];
      expect(g2, `run ${x.i}: the unit passes gate 2`).toBeGreaterThanOrEqual(0);
      expect(finish, `run ${x.i}: the unit crosses the finish line after gate 2`).toBeGreaterThan(g2);
      expect(g3, `run ${x.i}: the unit cuts across without gate 3`).toBe(-1);
      expect(lapsOf(pos, GAP_GATES).ends, `run ${x.i}: the gates are never passed in order`).toEqual([]);
    }
  }, TIMEOUT);

  it(`${AC[4]} a planted piece that counts a lap at the finish line without its gates reaches lap >= 1 and fails the expectation, naming the run`, async () => {
    const s = await stage();
    const at = keep({ start: GAP_START, gates: GAP_GATES, infield: true, lapRule: 'finish_only' });
    const r = await playtest(s, inputOf(at, await lockPlay(vehicleIface(GAP_GATES))));
    expect(r.outcome, `the playtest fails: ${shown(r)}`).toBe('failed');
    failureOf(r, 'playtest.expect', undefined, [LAP_1, 'run 0'], 'the piece that counts a lap at the finish line alone');
    expect(r.failures.some((f) => f.message.startsWith('playtest.expect') && new RegExp(`\\b${GATES}\\b`).test(f.message)), `the gate goal is still unreached: ${shown(r)}`).toBe(false);
  }, TIMEOUT);
});

import { describe, expect, it } from 'vitest';
import { AC, BANDS, GATE_NAMES, OVAL_GATES, OVAL_START, RUNS, SEED, STUCK, driver, gateGoal, vehicleIface } from './fixtures.ts';
import { DRIVE_PLANTS, TIMEOUT, bestLap, keep, lapsOf, lockPlay, logicBin, median, planted, playtest, positions, prebuild, runsOf, shown, stage, type Result, type Stage } from './helpers.ts';

prebuild(() => { logicBin(); });

const GOAL = 'three_laps';
const WANDER = 0.5;
const level = (b: { grip_use: number; best: [number, number] }) => driver({ grip_use: b.grip_use, wander: WANDER }, { laps: { [GOAL]: { best: b.best, share: BANDS.share } } });
const inputOf = (at: string, play: object) => ({ piece: at, bots: [level(BANDS.fast), level(BANDS.slow)], runs: RUNS, seed: SEED, span: 120, stuck: STUCK, goals: [gateGoal(GOAL, GATE_NAMES, 3)], play });

interface Level { bests: number[]; share: number; median: number }
async function levels(s: Stage, at: string): Promise<{ r: Result; fast: Level; slow: Level }> {
  const from = s.plays.length;
  const r = await playtest(s, inputOf(at, await lockPlay(vehicleIface(OVAL_GATES))));
  const read = (b: { grip_use: number; best: [number, number] }): Level => {
    const runs = runsOf(s, at, from, RUNS, b.grip_use);
    expect(runs.length, `the replica played all ${RUNS} runs of the driver at grip_use ${b.grip_use}: ${shown(r)}`).toBe(RUNS);
    const bests = runs.map((x) => lapsOf(positions(x.run.reply), OVAL_GATES).ends).map((ends) => (ends.length ? bestLap(ends) : Infinity));
    return { bests, share: bests.filter((x) => x >= b.best[0] && x <= b.best[1]).length / RUNS, median: median(bests) };
  };
  return { r, fast: read(BANDS.fast), slow: read(BANDS.slow) };
}

describe(`${AC[5]} lap bands at two skill levels`, () => {
  it(`${AC[5]} with wander 0.5 m, 20 runs at grip_use 0.8 and at 0.5 put their best laps in their bands, and the 0.8 driver's median best lap is lower`, async () => {
    const s = await stage();
    const at = keep({ start: OVAL_START, gates: OVAL_GATES });
    const { r, fast, slow } = await levels(s, at);
    expect([r.outcome, r.failures.map((f) => f.message)], `the playtest passes with both bands: ${shown(r)}`).toEqual(['passed', []]);
    expect(fast.share, `grip_use 0.8: the share of best laps in [${BANDS.fast.best.join(', ')}] s, ${fast.bests.map((b) => b.toFixed(2)).join(' ')}`).toBeGreaterThanOrEqual(BANDS.share[0]);
    expect(slow.share, `grip_use 0.5: the share of best laps in [${BANDS.slow.best.join(', ')}] s, ${slow.bests.map((b) => b.toFixed(2)).join(' ')}`).toBeGreaterThanOrEqual(BANDS.share[0]);
    expect(fast.median, `the 0.8 driver's median best lap is lower than the 0.5 driver's ${slow.median.toFixed(2)} s`).toBeLessThan(slow.median);
  }, TIMEOUT);

  it(`${AC[5]} a planted driver that ignores grip_use gives both levels one median and fails a band, naming it`, async () => {
    const p = await planted(DRIVE_PLANTS.ignoresGripUse);
    const at = keep({ start: OVAL_START, gates: OVAL_GATES });
    const { r, fast, slow } = await levels(p, at);
    expect(Math.abs(fast.median - slow.median), `both levels' median best laps are one: ${fast.median.toFixed(2)} and ${slow.median.toFixed(2)} s`).toBeLessThanOrEqual(0.05);
    expect(r.outcome, `the playtest fails: ${shown(r)}`).toBe('failed');
    const bands = r.failures.filter((f) => f.message.startsWith('playtest.band') && new RegExp(`\\b${GOAL}\\b`).test(f.message));
    expect(bands.map((f) => f.test), `a playtest.band failure names the goal and its bot: ${shown(r)}`).toEqual(expect.arrayContaining([expect.stringMatching(/^bot [01]$/)]));
  }, TIMEOUT);
});

import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { BANDS, BEND_CAP, CUT_POLICY, GAP, GAP_GATES, GAP_START, GATE_NAMES, OVAL_GATES, OVAL_START, RUNS, SEED, STUCK, TURNED_START, driver, gateGoal, ovalLine, vehicleIface } from '../../tests/acceptance/923/fixtures.ts';
import { DRIVE_PLANTS, TIMEOUT, bestLap, botEntries, isSteer, keep, lapTimes, lapsOf, lockPlay, logicBin, planted, playtest, positions, prebuild, runsOf, speedsOf, stage, type Obj, type Stage } from '../../tests/acceptance/923/helpers.ts';
import { NEAR_GATES } from '../../tests/acceptance/923-redraft/fixtures.ts';

prebuild(() => { logicBin(); });

type V3 = [number, number, number];
const r3 = (p: readonly number[]): V3 => [Number(p[0]!.toFixed(3)), Number(p[1]!.toFixed(3)), Number(p[2]!.toFixed(3))];
const out: Record<string, unknown> = { line: ovalLine(), oval: OVAL_GATES, gap: GAP_GATES, infield: GAP, near: NEAR_GATES, caps: BEND_CAP, bands: BANDS };
const save = () => writeFileSync(new URL('./scenes.json', import.meta.url), JSON.stringify(out));
const outcome = (r: { outcome: string; testsRun: number; failures: { message: string }[] }) => ({ outcome: r.outcome, testsRun: r.testsRun, failures: r.failures.map((f) => f.message) });
const firstSteer = (reply: Obj): number | null => {
  const e = botEntries(reply).find(isSteer);
  return e ? Number(e['value']['x']) : null;
};
const GOAL = 'three_laps';

async function levels(s: Stage) {
  const at = keep({ start: OVAL_START, gates: OVAL_GATES });
  const from = s.plays.length;
  const level = (b: { grip_use: number; best: [number, number] }) => driver({ grip_use: b.grip_use, wander: 0.5 }, { laps: { [GOAL]: { best: b.best, share: BANDS.share } } });
  const r = await playtest(s, { piece: at, bots: [level(BANDS.fast), level(BANDS.slow)], runs: RUNS, seed: SEED, span: 120, stuck: STUCK, goals: [gateGoal(GOAL, GATE_NAMES, 3)], play: await lockPlay(vehicleIface(OVAL_GATES)) });
  const read = (grip: number) => runsOf(s, at, from, RUNS, grip).map((x) => {
    const pos = positions(x.run.reply);
    const ends = lapsOf(pos, OVAL_GATES).ends;
    return { seed: x.seed, ends, laps: lapTimes(ends), best: ends.length ? bestLap(ends) : null, ...(x.i === 0 ? { pos: pos.map(r3) } : {}) };
  });
  return { result: outcome(r), fast: read(BANDS.fast.grip_use), slow: read(BANDS.slow.grip_use) };
}

async function bends(s: Stage) {
  const at = keep({ start: OVAL_START, gates: OVAL_GATES });
  const from = s.plays.length;
  const r = await playtest(s, { piece: at, bots: [driver({ grip_use: 0.8 }), driver({ grip_use: 0.5 })], runs: 1, seed: SEED, span: 120, goals: [gateGoal(GOAL, GATE_NAMES, 3, { each: true })], play: await lockPlay(vehicleIface(OVAL_GATES)) });
  const read = (grip: number) => {
    const x = runsOf(s, at, from, 1, grip)[0]!;
    const pos = positions(x.run.reply);
    return { pos: pos.map(r3), v: speedsOf(pos).map((v) => Number(v.toFixed(3))) };
  };
  return { result: outcome(r), fast: read(0.8), slow: read(0.5) };
}

it('driver scenes', async () => {
  const s = await stage();
  out['levels'] = await levels(s);
  out['bends'] = await bends(s);
  save();
  const p = await planted(DRIVE_PLANTS.ignoresCurvature);
  const at = keep({ start: OVAL_START, gates: OVAL_GATES });
  const from = p.plays.length;
  const r = await playtest(p, { piece: at, bots: [driver({ grip_use: 0.8 })], runs: 1, seed: SEED, span: 120, goals: [gateGoal(GOAL, GATE_NAMES, 3, { each: true })], play: await lockPlay(vehicleIface(OVAL_GATES)) });
  const run = runsOf(p, at, from, 1)[0]!;
  const pos = positions(run.run.reply);
  out['curvature'] = { result: outcome(r), pos: pos.map(r3), v: speedsOf(pos).map((v) => Number(v.toFixed(3))) };
  save();
  const turned = async (st: Stage) => {
    const t = keep({ start: TURNED_START, gates: NEAR_GATES });
    const f = st.plays.length;
    const rr = await playtest(st, { piece: t, bots: [driver({ grip_use: 0.8 })], runs: 1, seed: SEED, span: 6, goals: [gateGoal('gate_1', ['g1'], 1)], play: await lockPlay(vehicleIface(NEAR_GATES)) });
    const x = runsOf(st, t, f, 1)[0]!;
    return { result: outcome(rr), first: firstSteer(x.run.reply), pos: positions(x.run.reply).map(r3) };
  };
  out['frame'] = { own: await turned(s), world: await turned(await planted(DRIVE_PLANTS.worldSteer)) };
  save();
  const g = keep({ start: GAP_START, gates: GAP_GATES, infield: true });
  const gf = s.plays.length;
  const cut = await playtest(s, { piece: g, bots: [{ ...CUT_POLICY, expect: { gate_lap: 'miss', lap_1: 'miss' } }], runs: 1, seed: SEED, span: 20, goals: [gateGoal('gate_lap', GATE_NAMES, 1), { name: 'lap_1', when: 'lap >= 1' }], play: await lockPlay(vehicleIface(GAP_GATES)) });
  out['cut'] = { result: outcome(cut), pos: positions(runsOf(s, g, gf, 1)[0]!.run.reply).map(r3) };
  save();
}, TIMEOUT);

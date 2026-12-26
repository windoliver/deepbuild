import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { BANDS, BANKING_START, BANK_HELD, CAP, CLIMB_GATES, COURSE_START, GATE_NAMES, LEVEL_GATES, RAMP_GATES, RUNS, SEED, SPAN, TURNED_START, craftIface, gateGoal, lineOf, pilot } from '../../tests/acceptance/5992/fixtures.ts';
import { PILOT_PLANTS, TIMEOUT, banks, bestLap, firstStick, keep, lapTimes, lapsOf, lockPlay, logicBin, planted, playtest, positions, prebuild, runsOf, speedsOf, stage, type Stage } from '../../tests/acceptance/5992/helpers.ts';

prebuild(() => { logicBin(); });

type V3 = [number, number, number];
const r3 = (p: readonly number[]): V3 => [Number(p[0]!.toFixed(3)), Number(p[1]!.toFixed(3)), Number(p[2]!.toFixed(3))];
const r2 = (x: number) => Number(x.toFixed(2));
const out: Record<string, unknown> = { climb: lineOf('climb').filter((_, k) => k % 8 === 0), level: lineOf('level').filter((_, k) => k % 8 === 0), ramp: lineOf('ramp').filter((_, k) => k % 8 === 0), gates: CLIMB_GATES, levelGates: LEVEL_GATES, rampGates: RAMP_GATES, caps: CAP, bands: BANDS, bank: BANK_HELD };
const save = () => writeFileSync(new URL('./scenes.json', import.meta.url), JSON.stringify(out));
const outcome = (r: { outcome: string; testsRun: number; failures: { message: string }[] }) => ({ outcome: r.outcome, testsRun: r.testsRun, failures: r.failures.map((f) => f.message) });
const GOAL = 'three_laps';
const climbing = { kind: 'yawing', course: 'climb', start: COURSE_START } as const;

async function levels(s: Stage) {
  const at = keep(climbing);
  const from = s.plays.length;
  const level = (b: { turn_use: number; best: [number, number] }) => pilot({ turn_use: b.turn_use, wander: 0.5 }, { laps: { [GOAL]: { best: b.best, share: BANDS.share } } });
  const r = await playtest(s, { piece: at, bots: [level(BANDS.fast), level(BANDS.slow)], runs: RUNS, seed: SEED, span: SPAN, goals: [gateGoal(GOAL, GATE_NAMES, 3)], play: await lockPlay(craftIface('yawing', CLIMB_GATES)) });
  const read = (use: number) => runsOf(s, at, from, RUNS, use).map((x) => {
    const pos = positions(x.run.reply);
    const ends = lapsOf(pos, CLIMB_GATES).ends;
    return { seed: x.seed, laps: lapTimes(ends).map(r2), best: ends.length ? r2(bestLap(ends)) : null, replayed: !!x.replay, ...(x.i === 0 ? { pos: pos.filter((_, k) => k % 3 === 0).map(r3) } : {}) };
  });
  return { result: outcome(r), fast: read(0.8), slow: read(0.5) };
}

async function speeds(s: Stage, kind: 'yawing' | 'rider', use: number) {
  const at = keep({ kind, course: 'climb', start: COURSE_START });
  const from = s.plays.length;
  const r = await playtest(s, { piece: at, bots: [pilot({ turn_use: use })], runs: 1, seed: SEED, span: 90, goals: [gateGoal(GOAL, GATE_NAMES, 3)], play: await lockPlay(craftIface(kind, CLIMB_GATES)) });
  const pos = positions(runsOf(s, at, from, 1)[0]!.run.reply);
  return { result: outcome(r), pos: pos.filter((_, k) => k % 3 === 0).map(r3), v: speedsOf(pos).map(r2) };
}

it('pilot scenes', async () => {
  const s = await stage();
  out['levels'] = await levels(s);
  save();
  out['speeds'] = { yawing8: await speeds(s, 'yawing', 0.8), yawing5: await speeds(s, 'yawing', 0.5), rider8: await speeds(s, 'rider', 0.8), rider5: await speeds(s, 'rider', 0.5) };
  save();
  const blind = keep({ ...climbing, pitchBlind: true });
  const bf = s.plays.length;
  const br = await playtest(s, { piece: blind, bots: [pilot()], runs: 1, seed: SEED, span: 30, goals: [gateGoal(GOAL, GATE_NAMES, 3, { each: true })], play: await lockPlay(craftIface('yawing', CLIMB_GATES)) });
  out['pitchBlind'] = { result: outcome(br), pos: positions(runsOf(s, blind, bf, 1)[0]!.run.reply).filter((_, k) => k % 3 === 0).map(r3) };
  save();
  const c = await planted(PILOT_PLANTS.ignoresCurvature);
  const ca = keep(climbing);
  const cf = c.plays.length;
  const cr = await playtest(c, { piece: ca, bots: [pilot()], runs: 1, seed: SEED, span: 20, goals: [gateGoal(GOAL, GATE_NAMES, 3, { each: true })], play: await lockPlay(craftIface('yawing', CLIMB_GATES)) });
  const cpos = positions(runsOf(c, ca, cf, 1)[0]!.run.reply);
  out['curvature'] = { result: outcome(cr), pos: cpos.filter((_, k) => k % 3 === 0).map(r3), v: speedsOf(cpos).map(r2) };
  save();
  const turned = async (st: Stage) => {
    const at = keep({ kind: 'yawing', course: 'ramp', start: TURNED_START });
    const f = st.plays.length;
    const rr = await playtest(st, { piece: at, bots: [pilot()], runs: 1, seed: SEED, span: 6, goals: [gateGoal('gate_1', ['g1'], 1)], play: await lockPlay(craftIface('yawing', RAMP_GATES)) });
    const x = runsOf(st, at, f, 1)[0]!;
    return { result: outcome(rr), yaw: firstStick(x.run.reply, 'left'), pitch: firstStick(x.run.reply, 'right'), pos: positions(x.run.reply).map(r3) };
  };
  out['frame'] = { own: await turned(s), world: await turned(await planted(PILOT_PLANTS.worldAxes)) };
  save();
  const banked = async (st: Stage) => {
    const at = keep({ kind: 'banking', course: 'level', start: BANKING_START });
    const f = st.plays.length;
    const rr = await playtest(st, { piece: at, bots: [pilot()], runs: 1, seed: SEED, span: 60, goals: [gateGoal(GOAL, GATE_NAMES, 3, { each: true })], play: await lockPlay(craftIface('banking', LEVEL_GATES)) });
    const reply = runsOf(st, at, f, 1)[0]!.run.reply;
    return { result: outcome(rr), pos: positions(reply).map(r3), bank: banks(reply).map(r2) };
  };
  out['banking'] = { own: await banked(s), level: await banked(await planted(PILOT_PLANTS.wingsLevel)) };
  save();
}, TIMEOUT);

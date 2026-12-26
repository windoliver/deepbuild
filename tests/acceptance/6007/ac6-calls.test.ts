import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, none, prebuild, type JsonObject } from '../190/helpers.ts';
import { judgeRule } from '../1805/helpers.ts';
import { Pool, driveBin, macOnly, runSeed } from '../184/helpers.ts';
import { AC } from './helpers.ts';
import { ITEM, PLAY, RATE, RECORDED_PATHS, RUNS, SEED, STEPS, matchPiece, playmaker, recordingOf, type Match, type Variant } from './match.ts';
import { CALL, callsOf } from './reference.ts';

prebuild(() => { logicBin(); });

let pool: Promise<Pool> | undefined;
interface Fail { run: number; step: number; call: number; expected: number; pass?: number }
interface Judged { match: Match; fails: Fail[]; called: Set<number> }
async function twentyMatches(v: Variant): Promise<Judged> {
  macOnly();
  const match = matchPiece(v), fails: Fail[] = [], called = new Set<number>();
  const replica = (await (pool ??= Pool.open([{ bin: driveBin('debug') }]))).replicas[0]!;
  for (let run = 0; run < RUNS; run++) {
    const reply = await replica.call({ call: 'play', piece: match.piece, play: PLAY, bot: playmaker(), seed: runSeed(SEED, run), piece_seed: 'run', span: { steps: STEPS }, values: RECORDED_PATHS, frames: [] });
    expect(reply['ok'], `the replica plays run ${run}: ${JSON.stringify(reply).slice(0, 1500)}`).toBe(true);
    const { frames, calls } = recordingOf(reply as JsonObject), expected = callsOf(match.rules, RATE, frames);
    calls.forEach((c) => called.add(c));
    const step = calls.findIndex((c, k) => c !== expected[k]!.code);
    if (step >= 0) {
      const [call, want] = [calls[step]!, expected[step]!.code];
      fails.push({ run, step, call, expected: want, ...(want === CALL.offside ? { pass: expected[step]!.pass } : {}) });
    }
  }
  return { match, fails, called };
}
const teamCalls = (m: Match) => judgeRule(m.piece, STEPS, 'team.calls', { runs: RUNS, seed: SEED, play: PLAY, bot: playmaker() }, ITEM);

describe(`${AC[6]} team.calls recomputes every call a match reports`, () => {
  it(`${AC[6]} over 20 seeded matches, every call the match reports is the one recomputed from its recorded positions, by this suite's reference and by team.calls`, async () => {
    const { match, fails, called } = await twentyMatches({});
    none(fails.map((f) => `run ${f.run}, step ${f.step}: the match calls ${f.call}, its positions give ${f.expected}`), 'a call the positions don\'t give');
    expect([...called], 'the matches call goals and the ends of periods').toEqual(expect.arrayContaining([CALL.goal, CALL.period]));
    const judged = teamCalls(match);
    expect([judged.verdict, judged.fails, judged.raw['runs']], `team.calls on the match: ${JSON.stringify(judged.raw).slice(0, 1500)}`).toEqual(['PASS', [], RUNS]);
  }, TIMEOUT);

  it(`${AC[6]} a planted piece that gives a goal off the outside of a post fails, naming the run, the step and the call`, async () => {
    const { match, fails } = await twentyMatches({ givesOffPost: true });
    expect(fails.length, 'some match gives a goal off the outside of a post').toBeGreaterThan(0);
    none(fails.filter((f) => f.call !== CALL.goal || (f.expected !== CALL.corner && f.expected !== CALL.goalKick)).map((f) => JSON.stringify(f)), 'a first wrong call that is not a goal given for a corner or a goal kick');
    const judged = teamCalls(match);
    expect([judged.verdict, judged.fails], `team.calls on the planted match: ${JSON.stringify(judged.raw).slice(0, 1500)}`).toEqual(['FAIL', fails]);
  }, TIMEOUT);
});

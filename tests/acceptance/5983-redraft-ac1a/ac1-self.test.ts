import { describe, expect, it } from 'vitest';
import { RUNS, SEED } from '../1069/fixtures.ts';
import {
  TIMEOUT, baseDrive, baseStage, canon, driveBin, keepPiece, logicBin, playtestSpec, prebuild, runCheck, runsOf, shown, stage, stepped, word,
  type Obj, type Result, type RunPlay, type Stage,
} from '../6001/stage.ts';
import { PLANT, SELF_NAME, SELF_PATH, TAG, checksThatReadSelf, gapCourseInput, pieceWhoseSecondUnitRuns, pieceWithSelfArray, type SelfArray } from './course.ts';

prebuild(() => { logicBin(); driveBin('debug'); baseDrive(); });

const WRONG_ARRAYS: { what: string; self: SelfArray }[] = [
  { what: 'an f64 array', self: { type: 'f64' } },
  { what: 'an i32 array of count 2', self: { type: 'i32', count: 2 } },
];
const keepWrong = (w: (typeof WRONG_ARRAYS)[number]): string => keepPiece(`self is ${w.what}`, () => pieceWithSelfArray(w.self));

function gateFailures(r: Result, plays: readonly Obj[], what: string): string[] {
  const out: string[] = [];
  if (!r.failures.some((f) => f.message.startsWith('play.missing') && word(SELF_NAME).test(f.message))) out.push(`${SELF_NAME} names ${what} and no play.missing failure names ${SELF_NAME}: ${shown(r)}`);
  if (r.testsRun !== 0) out.push(`${SELF_NAME} names ${what} and the check counted ${r.testsRun} runs`);
  if (plays.length) out.push(`${SELF_NAME} names ${what} and ${plays.length} replica calls played steps`);
  return out;
}

async function playedByTheJumper(s: Stage, input: Obj): Promise<{ r: Result; runs: RunPlay[] }> {
  const from = s.pool.log.length;
  const r = await runCheck(s.hub, playtestSpec(input));
  return { r, runs: runsOf(s, String(input['piece']), from, RUNS, SEED) };
}

describe(`${TAG} a side interface's self is a number or an i32 array of count 1`, () => {
  it(`${TAG} a side interface whose self is the number 1 plays #1069's gap course with the merge base's tracks, and one whose self names an f64 array or an i32 array of count 2 fails every check that reads it with play.missing before any run, naming ${SELF_NAME}`, async () => {
    const head = await stage();
    const second = await gapCourseInput(keepPiece('the second unit runs', pieceWhoseSecondUnitRuns), 1);
    const now = await playedByTheJumper(head, second);
    const then = await playedByTheJumper(await baseStage(), second);
    expect([now.r.outcome, now.runs.length, then.r.outcome, then.runs.length], `self 1: the jumper takes the second unit through the course in ${RUNS} of ${RUNS} runs, now and at the merge base: ${shown(now.r)} || ${shown(then.r)}`).toEqual(['passed', RUNS, 'passed', RUNS]);
    for (const [k, x] of now.runs.entries()) {
      const y = then.runs[k]!;
      expect([x.seed, x.run['track'], canon(x.run['entries'])], `self 1, run ${x.i}: its track by hash and its entries equal the merge base's`).toEqual([y.seed, y.run['track'], canon(y.run['entries'])]);
    }
    for (const w of WRONG_ARRAYS) {
      for (const [kind, spec] of checksThatReadSelf(await gapCourseInput(keepWrong(w), SELF_PATH, 2))) {
        const from = head.pool.log.length;
        const r = await runCheck(head.hub, spec);
        expect(gateFailures(r, stepped(head, from), w.what), `${kind} fails play.missing before any run, naming ${SELF_NAME}: ${shown(r)}`).toEqual([]);
      }
    }
  }, TIMEOUT);

  it(`${TAG} planted ${PLANT}: a gate that takes any number array and reads its first element lets the runs start on an f64 array and on an i32 array of count 2, and fails, naming ${SELF_NAME}`, async () => {
    const loose = await stage(PLANT);
    for (const w of WRONG_ARRAYS) {
      const from = loose.pool.log.length;
      const r = await runCheck(loose.hub, playtestSpec(await gapCourseInput(keepWrong(w), SELF_PATH, 2)));
      const plays = stepped(loose, from);
      expect(plays.length, `the planted gate lets the runs start on ${w.what}: ${shown(r)}`).toBeGreaterThan(0);
      expect(gateFailures(r, plays, w.what).join(' | '), 'the judge of the test above fails the planted gate, naming the name').toContain(`${SELF_NAME} names ${w.what} and ${plays.length} replica calls played steps`);
    }
  }, TIMEOUT);
});
